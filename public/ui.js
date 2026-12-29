// Small helpers shared by the three pages. Text always goes in as text, never as HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export async function api(path, body) {
  let res;
  try {
    res = await fetch('/api' + path, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {});
  } catch { throw Object.assign(new Error('No signal'), { offline: true }); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error ?? 'Something went wrong'), { status: res.status });
  return out;
}

export const day = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Date(d + 'T00:00Z').toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
export const month = (m) => day(m + '-01', { month: 'short' });
export const rupees = (n) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} lakh` : `₹${Math.round(n).toLocaleString('en-IN')}`;

export function bars(history) {
  const top = Math.max(...history.map((m) => m.value), 1);
  return h('div', { class: 'bars', role: 'img', 'aria-label': history.map((m) => `${month(m.month)} ${rupees(m.value)}`).join(', ') },
    history.map((m, i) => h('div', { class: i === history.length - 1 ? 'bar now' : 'bar' },
      h('span', { class: 'n' }, m.units || '–'),
      h('i', { style: `height:${Math.max(2, Math.round((m.value / top) * 64))}px` }),
      h('span', {}, month(m.month)))));
}

// Fixed drawings, so this is the one place markup is written directly.
const DRAW = {
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.7L16 9.5"/>',
  promise: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4M16 3v4M4 10h16m-11 5 2 2 4-4"/>',
  rupee: '<path d="M7 4h10M7 9h10M8 4c6 0 6 9 0 9H7l7 7"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="m5.8 5.8 12.4 12.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="3"/><path d="M11 18.5h2"/>',
};
export function icon(name) {
  const el = h('span', { class: 'ic', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${DRAW[name]}</svg>`;
  return el;
}
export const tiles = (list) => h('div', { class: 'stats' }, list.map(([value, label, pic], i) =>
  h('div', { class: `t${i + 1}` }, pic && h('span', { class: 'chip' }, icon(pic)), h('div', {}, h('div', { class: 'big' }, value), h('p', { class: 'dim' }, label)))));
export const face = (name) => h('span', { class: 'face', 'aria-hidden': 'true' }, name[0]);
