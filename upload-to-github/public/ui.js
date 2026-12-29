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
