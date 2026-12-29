import { daysBetween } from './clean.js';

export const BEAT_SIZE = 6;          // the old log averages 6.5 visits per BDM per day
const REVISIT_AFTER_DAYS = 7;

// Billing across a shop's codes, so a shop entered twice is not mistaken for a lapsed one.
export function history(outlet, data) {
  const codes = [outlet, ...outlet.twins.map((t) => data.outlets.get(t))];
  return data.months.map((month) => ({
    month,
    units: codes.reduce((s, o) => s + (o.bills[month]?.units ?? 0), 0),
    value: codes.reduce((s, o) => s + (o.bills[month]?.value ?? 0), 0),
  }));
}

export const isPrimary = (o, data) => {
  const total = (x) => Object.values(x.bills).reduce((s, b) => s + b.value, 0);
  return o.twins.every((t) => {
    const twin = data.outlets.get(t);
    return total(o) > total(twin) || (total(o) === total(twin) && o.code < twin.code);
  });
};

export const rupees = (n) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} lakh` : `₹${Math.round(n).toLocaleString('en-IN')}`;

const label = (month) => new Date(month + '-01T00:00Z').toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' });

// One score, in rupees, so the BDM can argue with it.
//   gap   = what the shop averaged over the previous three months, minus the latest month
//   stale = up to a quarter of the latest month, growing over 60 days without a visit
export function assess(outlet, data, today, lastVisit) {
  const h = history(outlet, data);
  const latest = h.at(-1), prior = h.slice(-4, -1);
  const average = prior.reduce((s, m) => s + m.value, 0) / prior.length;
  const gap = Math.max(0, average - latest.value);
  const days = lastVisit ? daysBetween(lastVisit, today) : 60;
  const stale = 0.25 * latest.value * (Math.min(days, 60) / 60);
  const past = h.reduce((s, m) => s + m.value, 0);
  const lastBilled = h.findLast((m) => m.value > 0);
  const m = label(latest.month);

  let state, why;
  if (!past) { state = 'never'; why = `No billing since ${label(h[0].month)}`; }
  else if (!latest.value && !average) { state = 'lapsed'; why = `Last billed in ${label(lastBilled.month)}. Worth ${rupees(past)} before it stopped`; }
  else if (!latest.value) { state = 'stopped'; why = `Nothing billed in ${m}. Usually ${rupees(average)} a month`; }
  else if (gap > 0.25 * average) { state = 'slipping'; why = `${m} was ${rupees(gap)} below its usual ${rupees(average)}`; }
  else { state = 'steady'; why = `Billed ${rupees(latest.value)} in ${m}. Logged visit ${days} days ago`; }
  if (state === 'steady' && !lastVisit) why = `Billed ${rupees(latest.value)} in ${m}. No visit on record`;
  return { state, why, score: Math.round(gap + stale), gap: Math.round(gap), past };
}

const pct = (now, then) => Math.round(((now - then) / then) * 100);

// Splits the month's change into units sold and price per unit. Null when it moved by under 10%.
function driver(then, now) {
  if (!then.units || !now.units) return null;
  const change = pct(now.value, then.value);
  if (Math.abs(change) < 10) return null;
  const p0 = then.value / then.units, p1 = now.value / now.units;
  const volume = (now.units - then.units) * p0, mix = (p1 - p0) * now.units;
  return { change, p0, p1, by: Math.abs(mix) > Math.abs(volume) ? 'price' : 'count' };
}

// One question to open with, picked from what the numbers say.
export function opener(outlet, data, state) {
  const d = driver(...history(outlet, data).slice(-2));
  if (state === 'never') return 'Which brands sell best here, and who supplies them?';
  if (state === 'lapsed') return 'What made you stop ordering from us?';
  if (state === 'stopped') return 'What would it take to get one iPhone back on your shelf this week?';
  if (d?.change < 0) return d.by === 'price' ? 'Which costlier models stopped moving, and why?' : 'What did customers ask for last month that you could not sell them?';
  if (state === 'slipping') return 'What was different in your better months?';
  if (d?.change > 0) return 'What worked last month, and is there enough stock to repeat it?';
  return 'What one thing would make next month bigger?';
}

// Two things a BDM cannot see from a total: did they buy fewer phones or cheaper ones,
// and is it this shop or everyone like it?
export function whatChanged(outlet, data) {
  const [then, now] = history(outlet, data).slice(-2);
  const out = [];
  const d = driver(then, now);
  if (d?.by === 'price') out.push(`Mostly ${d.change < 0 ? 'cheaper' : 'costlier'} phones: the average went from ${rupees(d.p0)} to ${rupees(d.p1)}, while ${then.units} units became ${now.units}`);
  if (d?.by === 'count') out.push(`Mostly ${d.change < 0 ? 'fewer' : 'more'} phones: ${then.units} units became ${now.units}`);
  const peers = [...data.outlets.values()]
    .filter((o) => o !== outlet && !outlet.twins.includes(o.code) && o.type === outlet.type && o.town === outlet.town && isPrimary(o, data))
    .map((o) => history(o, data).slice(-2)).filter(([a]) => a.value > 0);
  if (peers.length >= 4 && then.value) {
    const p = pct(peers.reduce((s, [, b]) => s + b.value, 0), peers.reduce((s, [a]) => s + a.value, 0));
    const own = pct(now.value, then.value);
    const who = `The ${peers.length} other ${outlet.type} shops in ${outlet.town} that billed in ${label(then.month)}`;
    const moved = p === 0 ? 'were flat' : `were ${p < 0 ? 'down' : 'up'} ${Math.abs(p)}% together`;
    const so = own <= -10 && p > -5 ? '. So this is about this shop' : own <= -10 && p <= -10 ? '. So it is not only this shop' : '';
    out.push(`${who} ${moved}${so}`);
  }
  return out;
}

// facts: { lastVisit(code), metWithin(code, days), dueToday(code), skipped:Set }
export function planBeat(bdm, data, today, facts, size = BEAT_SIZE) {
  const pool = [...data.outlets.values()]
    .filter((o) => o.town === bdm.territory && isPrimary(o, data) && !facts.skipped.has(o.code))
    .map((o) => ({ outlet: o, due: facts.dueToday(o.code), ...assess(o, data, today, facts.lastVisit(o.code)) }));

  const due = pool.filter((p) => p.due);
  const fresh = pool.filter((p) => !p.due && !facts.metWithin(p.outlet.code, REVISIT_AFTER_DAYS));
  const byScore = fresh.filter((p) => p.score > 0).sort((a, b) => b.score - a.score);
  const quiet = fresh.filter((p) => p.state === 'lapsed').sort((a, b) => b.past - a.past);

  // Promises first. Keep one slot for winning back a quiet outlet, the rest go to money at stake.
  const beat = due.slice(0, size);
  const room = size - beat.length;
  const win = room > 1 ? quiet.slice(0, 1) : [];
  beat.push(...byScore.slice(0, room - win.length), ...win);
  return beat;
}
