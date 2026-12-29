import { h, api, day, month, rupees, bars, tiles, face } from './ui.js';

const app = document.getElementById('app');
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(k),
};
const uuid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const go = (hash) => { location.hash = hash; };
const show = (...kids) => { app.replaceChildren(...kids.flat().filter(Boolean)); window.scrollTo(0, 0); };
const plus = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ---- Outbox: a finished visit is saved on the phone first, then sent.
async function flush() {
  for (const item of store.get('outbox', [])) {
    try { await api('/visits/finish', item); } catch (e) {
      if (e.offline || e.status >= 500 || e.status === 401) return;
      store.set('rejected', [...store.get('rejected', []), { code: item.code, why: e.message }]);
    }
    store.set('outbox', store.get('outbox', []).filter((x) => x.id !== item.id));
  }
}
window.addEventListener('online', () => flush().then(route));

const waiting = () => {
  const n = store.get('outbox', []).length, bad = store.get('rejected', []);
  return [
    n > 0 && h('p', { class: 'note warn' }, `${n} visit${n > 1 ? 's' : ''} saved on this phone, waiting for signal.`),
    bad.map((b) => h('p', { class: 'note bad' }, `${b.code} was not accepted: ${b.why}. `,
      h('button', { class: 'link', onclick: () => { store.set('rejected', store.get('rejected', []).filter((x) => x.code !== b.code)); route(); } }, 'Dismiss'))),
  ];
};

// ---- Screens
async function login() {
  const [list, { demo }] = await Promise.all([api('/bdms'), api('/demo')]);
  show(h('header', { class: 'top' }, h('h1', {}, 'Who are you?'),
    demo && h('p', {}, 'This is a demo with made-up data. Pick any BDM. Praveen K is a good one to start with.')),
    h('div', { class: 'stack' }, list.map((b) => h('button', { class: 'row', onclick: async () => {
      await api('/login', { code: b.code }); store.set('me', b); go('#/'); route();
    } }, face(b.name), h('b', {}, b.name), h('span', {}, b.territory)))),
    demo && h('div', { class: 'foot demo' }, h('a', { class: 'alt', href: '/manager' }, 'Open the manager view instead')));
}

const TAG = { slipping: 'Slipping', stopped: 'Stopped', steady: 'Steady', lapsed: 'Quiet', never: 'Never billed' };
const card = (o, tail) => h('div', { class: 'card' },
  h('a', { href: `#/o/${o.code}`, class: 'cardlink' },
    h('div', { class: 'split' }, h('b', { class: 'shop' }, o.name), h('span', { class: `tag ${o.due ? 'due' : o.state}` }, o.due ? 'Promise due' : TAG[o.state])),
    h('div', { class: 'split' }, h('p', { class: 'dim' }, `${o.owner} · ${o.type}`), spark(o.bars)),
    o.promise ? h('p', {}, h('b', {}, o.promise.side === 'us' ? 'We promised: ' : 'Owner promised: '), `${o.promise.what}, by ${day(o.promise.due)}`) : h('p', {}, o.why)), tail);
const spark = (v) => h('span', { class: 'spark', 'aria-hidden': 'true' }, v.map((x) => h('i', { style: `height:${Math.max(2, Math.round((x / Math.max(...v, 1)) * 26))}px` })));

async function beat() {
  const b = await api('/beat');
  if (store.get('run') !== b.run) { // the records were cleared, so half-filled visits belong to nothing
    Object.keys(localStorage).filter((k) => k.startsWith('draft:')).forEach((k) => localStorage.removeItem(k));
    store.set('run', b.run);
  }
  store.set('beat', b);
  drawBeat(b);
  // Put today's shops on the phone now, while there is signal.
  for (const o of b.beat) api('/outlet/' + o.code).then((x) => store.set('o:' + o.code, x)).catch(() => {});
}

function drawBeat(b, stale) {
  const queued = new Set(store.get('outbox', []).map((x) => x.code));
  const left = b.beat.filter((o) => !queued.has(o.code));
  const units = b.done.reduce((s, d) => s + d.units, 0), cash = b.done.reduce((s, d) => s + d.collected, 0);
  const results = h('div', { class: 'stack' });
  let timer;
  const search = h('input', { type: 'search', placeholder: 'Shop, owner or code', 'aria-label': 'Find another outlet', oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const found = await api('/search?q=' + encodeURIComponent(search.value));
        results.replaceChildren(...found.map((o) => card(o, o.twin && h('p', { class: 'dim' }, 'Listed twice. The other code has the billing.'))),
          ...(search.value.trim().length > 1 && !found.length ? [h('p', { class: 'dim' }, `Nothing in ${b.bdm.territory} matches.`)] : []));
      } catch (e) { results.replaceChildren(h('p', { class: 'note warn' }, e.message)); }
    }, 200);
  } });
  show(
    h('header', { class: 'top' }, h('div', { class: 'split' }, h('div', { class: 'who' }, face(b.bdm.name), h('span', {}, b.bdm.name, h('small', {}, b.bdm.territory))), h('a', { class: 'swap', href: '#/login' }, 'Switch')),
      h('h1', {}, day(b.day, { weekday: 'long', day: 'numeric', month: 'long' })),
      b.patch && h('div', { class: 'patch' },
        h('div', { class: 'big' }, rupees(b.patch.gap)), h('p', {}, `below usual across ${b.patch.shops} shops in ${b.bdm.territory}`),
        h('div', { class: 'meter' }, h('i', { style: `width:${b.patch.gap ? Math.round((b.patch.metGap / b.patch.gap) * 100) : 0}%` })),
        h('p', {}, b.patch.met ? `You have sat with ${b.patch.met} of them this week, covering ${rupees(b.patch.metGap)}` : 'You have not sat with any of them this week')),
      b.done.length > 0 && tiles([[b.done.length, 'done today'], [units, 'units ordered'], [rupees(cash), 'collected']])),
    stale && h('p', { class: 'note warn' }, 'No signal. Showing the last list this phone loaded.'),
    waiting(),
    h('h2', {}, left.length ? 'Go here today' : 'List finished'),
    h('div', { class: 'stack' }, left.map((o) => card(o, h('button', { class: 'link quiet', onclick: async (e) => {
      e.target.disabled = true;
      try { await api('/skip', { code: o.code }); await beat(); } catch (x) { alert(x.message); e.target.disabled = false; }
    } }, 'Not today, show another')))),
    b.done.length > 0 && [h('h2', {}, 'Done'), h('div', { class: 'stack' }, b.done.map((d) =>
      h('a', { class: 'row', href: d.outcome === 'met' ? `#/r/${d.visit}` : `#/o/${d.code}` }, h('b', {}, d.name),
        h('span', {}, d.outcome === 'met' ? (d.units ? `${d.units} units` : 'No order') : 'Not met'))))],
    h('h2', {}, 'Somewhere else?'), search, results,
    b.demo && !stale && h('div', { class: 'foot demo' }, h('button', { class: 'alt', onclick: async (e) => {
      e.target.disabled = true;
      try { await api('/demo/next-day', {}); await beat(); window.scrollTo(0, 0); } catch (x) { alert(x.message); e.target.disabled = false; }
    } }, 'Demo: go to the next day')));
}

async function outlet(code) {
  let o;
  try { o = await api('/outlet/' + code); store.set('o:' + code, o); }
  catch (e) { o = e.offline && store.get('o:' + code); if (!o) throw e; }
  const draft = store.get('draft:' + code);
  if (draft) return visit(o, draft);

  const [prev, last] = o.history.slice(-2);
  const diff = last.value - prev.value;
  const start = () => {
    const d = { id: uuid(), code, startedAt: new Date().toISOString(), answers: {}, kept: {} };
    store.set('draft:' + code, d);
    api('/visits/start', { id: d.id, code }).catch(() => {});
    navigator.geolocation?.getCurrentPosition((p) => {
      const now = store.get('draft:' + code);
      if (now?.id !== d.id) return;
      d.gps = now.gps = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
      store.set('draft:' + code, now);
    }, () => {}, { enableHighAccuracy: true, timeout: 20000 });
    visit(o, d);
  };
  show(
    h('header', { class: 'top' }, h('a', { href: '#/' }, '‹ Today'), h('h1', {}, o.name), h('p', {}, `${o.owner} · ${o.type} · ${o.code}`)),
    o.neighbours.length > 0 && h('p', { class: 'note warn' }, `Check the board. ${o.neighbours.map((n) => `${n.name} (${n.owner})`).join(' and ')} is within ${o.neighbours[0].metres} m.`),
    o.status === 'Hold' && h('p', { class: 'note warn' }, 'Marked Hold in the outlet master. Check with the office before you promise stock.'),
    h('section', {}, h('div', { class: 'split' }, h('div', {}, h('span', { class: 'dim' }, month(last.month)), h('div', { class: 'big' }, rupees(last.value))),
      h('div', { class: 'right' }, h('span', { class: 'dim' }, `against ${month(prev.month)}`), h('div', { class: `big ${diff < 0 ? 'down' : 'up'}` }, `${diff < 0 ? '−' : '+'}${rupees(Math.abs(diff))}`))),
      bars(o.history), h('p', { class: 'dim small' }, 'Units billed each month. Bar height is value.')),
    h('section', { class: 'opener' }, h('span', { class: 'dim' }, 'Open with'), h('p', {}, `“${o.opener}”`)),
    h('section', {}, h('h2', {}, 'Before you walk in'), h('ul', { class: 'facts' },
      h('li', {}, o.why),
      o.changed.map((c) => h('li', {}, c)),
      o.promises.map((p) => h('li', {}, h('b', {}, p.side === 'us' ? 'We promised: ' : 'Owner promised: '), `${p.what}, by ${day(p.due)}`)),
      o.last && h('li', {}, o.last.old ? `Old log, ${day(o.last.day)}: ${[o.last.purpose, o.last.remarks].filter(Boolean).join(', ') || 'nothing written'}`
        : `Last time, ${day(o.last.day)}: "${o.last.blocker}" was holding them back`),
      h('li', {}, o.creditDays === null ? 'Credit terms are not on file. Ask.' : o.creditDays === 0 ? 'Cash on delivery' : `${o.creditDays} days credit`),
      o.usualUnits && h('li', {}, `Usually takes about ${o.usualUnits} units in a month it orders`))),
    h('div', { class: 'foot' }, h('button', { class: 'main', onclick: start }, "I'm at the counter"),
      o.phone && h('a', { class: 'alt', href: `tel:+91${o.phone}` }, `Call ${o.owner}`)));
}

function visit(o, d) {
  const code = o.code, a = d.answers;
  const progress = h('div', { class: 'progress', role: 'status' });
  const track = () => {
    const done = o.checklist.filter(({ kind }) => !gap(kind, a[kind] ?? {})).length;
    progress.replaceChildren(h('div', { class: 'pips' }, o.checklist.map(({ kind }) => h('i', { class: gap(kind, a[kind] ?? {}) ? '' : 'on' }))),
      h('span', {}, done === o.checklist.length ? 'All covered' : `${done} of ${o.checklist.length} covered`));
  };
  const save = () => { store.set('draft:' + code, { ...d, gps: d.gps ?? store.get('draft:' + code)?.gps }); track(); };
  const total = o.checklist.length;
  const today = store.get('beat')?.day ?? new Date().toISOString().slice(0, 10);
  const err = h('p', { class: 'note bad', role: 'alert', hidden: true });

  const chips = (options, get, set) => {
    const box = h('div', { class: 'chips' });
    const draw = () => box.replaceChildren(...options.map((x) =>
      h('button', { type: 'button', 'aria-pressed': String(get() === x), onclick: () => { set(x); save(); draw(); } }, x)));
    draw();
    return box;
  };
  const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
  const number = (x, k, after) => h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: x[k] ?? '', oninput: (e) => {
    x[k] = e.target.value === '' ? undefined : Number(e.target.value); save(); after?.();
  } });
  const words = (x, k, placeholder) => h('input', { type: 'text', maxlength: 200, placeholder, value: x[k] ?? '', oninput: (e) => { x[k] = e.target.value; save(); } });
  const when = (x) => {
    const pick = h('input', { type: 'date', min: today, max: plus(today, 90), value: x.due ?? '', onchange: (e) => { x.due = e.target.value; save(); sync(); } });
    const quick = [['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14]];
    const row = h('div', { class: 'chips' });
    const sync = () => row.replaceChildren(...quick.map(([t, n]) => h('button', { type: 'button', 'aria-pressed': String(x.due === plus(today, n)), onclick: () => { x.due = plus(today, n); pick.value = x.due; save(); sync(); } }, t)));
    sync();
    return h('div', {}, row, field('Or pick a date', pick));
  };

  const body = {
    review: (it, x) => [bars(o.history), chips(it.options, () => x.choice, (v) => { x.choice = v; }), field('In their words (optional)', words(x, 'note'))],
    blocker: (it, x) => [chips(it.options, () => x.choice, (v) => { x.choice = v; }), field('Detail (optional)', words(x, 'note'))],
    help: (it, x) => {
      const what = words(x, 'what', 'Or type it');
      const rest = h('div', {}, field('We will', what), when(x));
      const none = 'Nothing needed';
      rest.hidden = x.none === true;
      return [chips([...it.options, none], () => (x.none ? none : x.what), (v) => {
        x.none = v === none; if (!x.none) { x.what = v; what.value = v; } rest.hidden = x.none;
      }), rest];
    },
    collect: (it, x) => {
      const promise = h('div', {}, h('p', { class: 'label' }, 'Owner will pay by'), when(x));
      const sync = () => { promise.hidden = !(x.owed > 0); };
      sync();
      return [field('Collected today (₹)', number(x, 'amount')), field('Still owed, as the owner says it (₹)', number(x, 'owed', sync)), promise];
    },
    order: (it, x) => {
      const why = h('div', {}, h('p', { class: 'label' }, 'Why not?'), chips(it.options, () => x.reason, (v) => { x.reason = v; }));
      const which = field('Models (optional)', words(x, 'note'));
      const sync = () => { why.hidden = x.units !== 0; which.hidden = !(x.units > 0); };
      const units = number(x, 'units', sync);
      const set = (n) => { x.units = n; units.value = n; save(); sync(); };
      sync();
      return [field('Units', units), h('div', { class: 'chips' }, o.usualUnits > 0 && h('button', { type: 'button', onclick: () => set(o.usualUnits) }, `Usual: ${o.usualUnits}`),
        h('button', { type: 'button', onclick: () => set(0) }, 'No order')), which, why];
    },
  };

  const finish = async (extra, button) => {
    const kept = Object.entries(d.kept).map(([id, v]) => ({ id: +id, kept: v }));
    const now = store.get('draft:' + code);
    const item = { ...d, gps: d.gps ?? now?.gps, ...extra, kept, finishedAt: new Date().toISOString() };
    button.disabled = true;
    try {
      await api('/visits/finish', item);
      store.del('draft:' + code);
      go(item.outcome === 'met' ? `#/r/${item.id}` : '#/');
    } catch (e) {
      button.disabled = false;
      if (e.offline || e.status >= 500) {
        const missing = item.outcome === 'met' && gaps(o, a);
        if (missing) { err.textContent = missing; err.hidden = false; return; }
        store.set('outbox', [...store.get('outbox', []), { ...item, queued: true }]);
        store.del('draft:' + code);
        go('#/');
      } else { err.textContent = e.message; err.hidden = false; err.scrollIntoView({ block: 'center' }); }
    }
  };

  show(
    h('header', { class: 'top' }, h('a', { href: '#/' }, '‹ Today'), h('h1', {}, o.name), h('p', {}, `With ${o.owner} · ${total} things to cover`)),
    progress,
    h('details', { class: 'notmet' }, h('summary', {}, "Couldn't meet the owner?"),
      h('p', { class: 'dim' }, 'That happens. Pick one and move on.'),
      h('div', { class: 'chips' }, ['Shop closed', 'Owner not there', 'Owner too busy'].map((r) =>
        h('button', { type: 'button', onclick: (e) => finish({ outcome: 'not_met', reason: r }, e.target) }, r)))),
    o.promises.length > 0 && h('section', { class: 'step' }, h('h2', {}, 'From last time'), o.promises.map((p) =>
      h('div', { class: 'promise' }, h('p', {}, h('b', {}, p.side === 'us' ? 'We said: ' : 'Owner said: '), `${p.what}, by ${day(p.due)}`),
        p.due <= today // it can only have been broken once it was due
        ? chips(['Done', 'Did not happen'], () => ({ yes: 'Done', no: 'Did not happen' })[d.kept[p.id]], (v) => { d.kept[p.id] = v === 'Done' ? 'yes' : 'no'; })
        : chips(['Done early', 'Not due yet'], () => (d.kept[p.id] ? 'Done early' : 'Not due yet'), (v) => { if (v === 'Done early') d.kept[p.id] = 'yes'; else delete d.kept[p.id]; })))),
    o.checklist.map((it, i) => h('section', { class: 'step' }, h('span', { class: 'dim' }, `${i + 1} of ${total}`), h('h2', {}, it.ask), body[it.kind](it, (a[it.kind] ??= {})))),
    o.twins.length > 0 && !o.twinAnswer && h('section', { class: 'step' }, h('h2', {}, `This shop is on our books twice (${[o.code, ...o.twins.map((t) => t.code)].join(' and ')}). Is it one shop?`),
      chips(['One shop', 'Two shops'], () => ({ same: 'One shop', separate: 'Two shops' })[d.twin], (v) => { d.twin = v === 'One shop' ? 'same' : 'separate'; })),
    !o.phone && h('section', { class: 'step' }, h('h2', {}, `No working number for ${o.owner}. Where should the summary go?`),
      field('Mobile number', h('input', { type: 'tel', inputmode: 'tel', value: d.phone ?? '', oninput: (e) => { d.phone = e.target.value; save(); } }))),
    err,
    h('div', { class: 'foot' }, h('button', { class: 'main', onclick: (e) => finish({ outcome: 'met' }, e.target) }, 'Finish visit')));
  track();
}

// Same rules as the server. Drives the progress bar, and stands in for the server when there is no signal.
const gaps = (o, a) => o.checklist.map(({ kind }) => gap(kind, a[kind] ?? {})).find(Boolean) ?? null;

function gap(kind, x) {
  if ((kind === 'review' || kind === 'blocker') && !x.choice) return 'Pick an answer for the first two questions';
  if (kind === 'help' && !x.none && !(x.what?.trim() && x.due)) return 'Say what we will do and by when';
  if (kind === 'collect' && !(x.amount >= 0 && x.owed >= 0 && (x.owed === 0 || x.due))) return 'Fill in the payment. Zero is fine';
  if (kind === 'order' && !(x.units > 0 || (x.units === 0 && x.reason))) return 'Fill in the order. Zero needs a reason';
  return null;
}

async function receipt(id) {
  const r = await api('/receipt/' + id);
  const status = { right: 'The owner confirmed this.', wrong: 'The owner says something here is wrong. Call them.' }[r.reply];
  const words = h('section', {}), send = h('a', { class: 'main', target: '_blank', rel: 'noopener' }, `Send to ${r.owner} on WhatsApp`);
  const speak = (lang) => {
    store.set('lang', lang);
    words.replaceChildren(h('div', { class: 'chips' }, [['en', 'English'], ['ta', 'தமிழ்']].map(([l, t]) =>
      h('button', { type: 'button', 'aria-pressed': String(l === lang), onclick: () => speak(l) }, t))),
    h('dl', { lang }, r.lines[lang].map((l) => [h('dt', {}, l.label), h('dd', {}, l.text)])));
  if (r.whatsapp) send.href = r.whatsapp[lang];
  };
  if (r.lines) speak(store.get('lang', 'en'));
  show(h('header', { class: 'top' }, h('a', { href: '#/' }, '‹ Today'), h('h1', {}, r.shop), h('p', {}, 'What you agreed')),
    status && h('p', { class: `note ${r.reply === 'right' ? 'good' : 'bad'}` }, status),
    words,
    !r.reply && h('div', { class: 'foot' },
      r.whatsapp ? send
        : h('p', { class: 'note warn' }, `No mobile number for ${r.owner}, so this cannot be sent.`),
      h('p', { class: 'dim' }, 'They get the same words you see here, so nobody argues later about what was promised.'),
      h('a', { class: 'alt', href: r.link, target: '_blank' }, 'Open the owner page')),
    r.reply && h('div', { class: 'foot' }, h('a', { class: 'main', href: '#/' }, 'Next shop')));
}

async function route() {
  const [, page, id] = location.hash.split('/');
  try {
  if (page === 'login' || !store.get('me')) return await login();
  if (page === 'o') return await outlet(id);
    await flush();
  if (page === 'r') return await receipt(id);
    await beat();
  } catch (e) {
  if (e.status === 401) { store.del('me'); return login(); }
    const old = store.get('beat');
  if (e.offline && !page && old) return drawBeat(old, true);
    show(h('header', { class: 'top' }, h('a', { href: '#/' }, '‹ Today'), h('h1', {}, 'That did not load')), h('p', { class: 'note bad' }, e.message),
      h('div', { class: 'foot' }, h('button', { class: 'main', onclick: route }, 'Try again')));
  }
}
navigator.serviceWorker?.register('/sw.js').catch(() => {}); // needs https or localhost
window.addEventListener('hashchange', route);
route();
