import { readFileSync } from 'node:fs';
import { addDays } from './clean.js';

export const KINDS = ['review', 'blocker', 'help', 'collect', 'order'];
export const NOT_MET = ['Shop closed', 'Owner not there', 'Owner too busy'];

export function loadChecklists(file = new URL('../config/checklists.json', import.meta.url)) {
  const { _note, ...lists } = JSON.parse(readFileSync(file, 'utf8'));
  for (const [type, items] of Object.entries(lists)) {
    if (items.length > 5) throw new Error(`Checklist for ${type} has ${items.length} items. Five is the limit.`);
    const kinds = items.map((i) => i.kind);
    if (new Set(kinds).size !== kinds.length || kinds.some((k) => !KINDS.includes(k))) {
      throw new Error(`Checklist for ${type}: each item needs a different kind from ${KINDS.join(', ')}`);
    }
  }
  return lists;
}

const text = (s, max = 200) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

// Checks what the phone sent. Returns { error } or a tidy visit.
export function checkVisit(p, checklist, today) {
  if (p.outcome === 'not_met') {
    return NOT_MET.includes(p.reason)
      ? { outcome: 'not_met', answers: { reason: p.reason }, promises: [], kept: [] } : { error: 'Say why you could not meet the owner' };
  }
  if (p.outcome !== 'met') return { error: 'Did you meet the owner?' };

  const a = p.answers ?? {}, out = {}, promises = [];
  const dueOk = (d) => isDay(d) && d >= today && d <= addDays(today, 90);

  for (const { kind } of checklist) {
    const x = a[kind] ?? {};
    if (kind === 'review' || kind === 'blocker') {
      out[kind] = { choice: text(x.choice, 80), note: text(x.note) };
      if (!out[kind].choice) return { error: kind === 'review' ? 'Pick what drove last month' : 'Pick what is holding the shop back' };
    } else if (kind === 'help') {
      if (x.none === true) { out.help = { none: true }; continue; }
      out.help = { what: text(x.what), due: x.due };
      if (!out.help.what) return { error: 'Say what we will do, or choose "Nothing needed"' };
      if (!dueOk(x.due)) return { error: 'Pick a date for what we promised, within 90 days' };
      promises.push({ side: 'us', what: out.help.what, due: x.due });
    } else if (kind === 'collect') {
      if (!whole(x.amount, 1e8) || !whole(x.owed, 1e9)) return { error: 'Enter what was collected and what is still owed. Zero is fine' };
      out.collect = { amount: x.amount, owed: x.owed };
      if (x.owed > 0) {
        if (!dueOk(x.due)) return { error: 'Pick the date the owner will pay by, within 90 days' };
        out.collect.due = x.due;
        promises.push({ side: 'owner', what: `Pay ₹${x.owed.toLocaleString('en-IN')}`, due: x.due });
      }
    } else if (kind === 'order') {
      if (!whole(x.units, 5000)) return { error: 'Enter the units ordered. Zero is fine' };
      out.order = { units: x.units };
      if (x.units === 0) {
        out.order.reason = text(x.reason, 80);
        if (!out.order.reason) return { error: 'Pick why there is no order' };
      } else out.order.note = text(x.note);
    }
  }
  const kept = (Array.isArray(p.kept) ? p.kept : [])
    .filter((k) => Number.isInteger(k?.id) && ['yes', 'no'].includes(k.kept)).slice(0, 50);
  return { outcome: 'met', answers: out, promises, kept };
}

const nice = (d, locale = 'en-IN') => new Date(d + 'T00:00Z').toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const money = (n) => `₹${n.toLocaleString('en-IN')}`;

const { _note, ...TAMIL } = JSON.parse(readFileSync(new URL('../config/tamil.json', import.meta.url), 'utf8'));
export const tamil = (s) => TAMIL[s] ?? s; // anything the BDM typed stays as typed

function summaryTamil(a) {
  const lines = [], by = (d) => `${nice(d, 'ta-IN')}-க்குள்`;
  const said = (x) => tamil(x.choice) + (x.note ? `. ${x.note}` : '');
  if (a.review) lines.push({ label: 'கடந்த மாதம்', text: said(a.review) });
  if (a.blocker) lines.push({ label: 'கடையின் முக்கியத் தடை', text: said(a.blocker) });
  if (a.help) lines.push({ label: 'நாங்கள் செய்வது', text: a.help.none ? 'இந்த முறை எதுவும் தேவையில்லை' : `${tamil(a.help.what)} (${by(a.help.due)})` });
  if (a.collect) lines.push({ label: 'பணம்', text: `${a.collect.amount ? `${money(a.collect.amount)} பெறப்பட்டது` : 'எதுவும் பெறப்படவில்லை'}, ${a.collect.owed ? `${money(a.collect.owed)} ${by(a.collect.due)} செலுத்த வேண்டும்` : 'பாக்கி இல்லை'}` });
  if (a.order) lines.push({ label: 'ஆர்டர்', text: a.order.units ? `${a.order.units} யூனிட்${a.order.note ? ` (${a.order.note})` : ''}` : `ஆர்டர் இல்லை. ${tamil(a.order.reason)}` });
  return lines;
}

// The same words go to the owner, the BDM and the manager.
export function summary(a, lang = 'en') {
  if (lang === 'ta') return summaryTamil(a);
  const lines = [];
  if (a.review) lines.push({ label: 'Last month', text: a.review.choice + (a.review.note ? `. ${a.review.note}` : '') });
  if (a.blocker) lines.push({ label: 'Holding the shop back', text: a.blocker.choice + (a.blocker.note ? `. ${a.blocker.note}` : '') });
  if (a.help) lines.push({ label: 'We will', text: a.help.none ? 'Nothing needed this time' : `${a.help.what} by ${nice(a.help.due)}` });
  if (a.collect) lines.push({ label: 'Payment', text: `${a.collect.amount ? `${money(a.collect.amount)} collected` : 'Nothing collected'}, ${a.collect.owed ? `${money(a.collect.owed)} to be paid by ${nice(a.collect.due)}` : 'nothing owed'}` });
  if (a.order) lines.push({ label: 'Order', text: a.order.units ? `${a.order.units} units${a.order.note ? ` (${a.order.note})` : ''}` : `No order. ${a.order.reason}` });
  return lines;
}
