import { h, api, day, rupees, bars } from './ui.js';

const app = document.getElementById('app');
const n = (x) => x.toLocaleString('en-IN');
const GROUP = { billing: 'Billed in July', lapsed: 'Billed before, not in July', never: 'No billing in six months' };
const table = (head, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))),
  h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x)))))));

function place(v) {
  if (v.distance === null) return v.hasPin ? 'Phone gave no location' : 'No pin in the master';
  return `${n(v.distance)} m from pin${v.accuracy ? `, ±${v.accuracy} m` : ''}${v.crowd ? '. Other outlets next door' : ''}`;
}

function trace() {
  const out = h('div', {});
  const input = h('input', { type: 'text', value: 'V01279', 'aria-label': 'Visit ID', size: 10 });
  const run = async (e) => {
    e?.preventDefault();
    try {
      const t = await api('/trace/' + encodeURIComponent(input.value.trim()));
      out.replaceChildren(
        h('div', { class: 'cols' },
          h('div', {}, h('h3', {}, 'As supplied'), h('dl', { class: 'tight' }, Object.entries(t.raw).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v || '(blank)')]))),
          h('div', {}, h('h3', {}, 'What we make of it'),
            t.flags.length ? h('ul', {}, t.flags.map((f) => h('li', {}, f))) : h('p', {}, 'Nothing contradicts this row. That is not proof it happened.'),
            h('p', {}, `Read as ${day(t.clean.date, { day: 'numeric', month: 'long', year: 'numeric' })}. ${t.clean.shop} is in ${t.clean.town}, ${t.clean.bdm} covers ${t.clean.territory}.`),
            t.clean.twins.length > 0 && h('p', {}, `The same shop is also listed as ${t.clean.twins.join(', ')}. Billing below adds both.`),
            !t.clean.hasPin && h('p', {}, 'The master has no location for this outlet.'),
            h('h3', {}, 'The outlet today'), bars(t.history), h('p', {}, t.now.why + '.'),
            h('p', {}, t.now.inBeat ? "It is on this BDM's list today." : "It is not on this BDM's list today."))),
        h('h3', {}, "The BDM's whole day"),
        table(['Visit', 'Check in', 'Minutes', 'Outlet'], t.day.map((d) => [d.me ? h('b', {}, d.id) : d.id, d.checkIn || '–', d.duration ?? '–', d.shop])));
    } catch (x) { out.replaceChildren(h('p', { class: 'note bad' }, x.message)); }
  };
  run();
  return h('section', {}, h('h2', {}, 'Look up one row of the old log'),
    h('form', { class: 'inline', onsubmit: run }, input, h('button', { class: 'small' }, 'Show')), out);
}

const m = await api('/manager');
app.replaceChildren(
  h('header', { class: 'top' }, h('h1', {}, 'Did the conversation happen?'), h('p', {}, day(m.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))),
  h('div', { class: 'stats' }, [
    [m.totals.met, 'owners met'], [`${m.totals.confirmed} of ${m.totals.met}`, 'confirmed by the owner'],
    [m.totals.closed ? `${m.totals.kept} of ${m.totals.closed}` : '–', 'promises kept'], [rupees(m.territories.reduce((s, t) => s + t.gap - t.metGap, 0)), 'below usual, not yet looked at'],
  ].map(([v, t]) => h('div', {}, h('div', { class: 'big' }, v), h('p', { class: 'dim' }, t)))),
  h('section', {}, h('h2', {}, 'Visits'),
    m.visits.length ? table(['Outlet', 'BDM', 'How we know', 'Time and place', 'What was agreed'], m.visits.map((v) => [
      [h('b', {}, v.shop), h('div', { class: 'dim' }, `${v.code} · ${day(v.day)}`)], v.bdm,
      [h('span', { class: `tag ev-${v.evidence.level}` }, v.evidence.text), v.note && h('div', {}, `"${v.note}"`)],
      [v.minutes === null ? 'Time unknown' : `${v.minutes} min${v.clock === 'phone' ? " by the phone's clock" : ''}`, h('div', { class: 'dim' }, place(v))],
      [v.lines.map((l) => h('div', {}, h('span', { class: 'dim' }, l.label + ': '), l.text)), v.twin && h('div', { class: 'dim' }, v.twin === 'same' ? 'BDM says the two codes are one shop' : 'BDM says the two codes are separate shops')],
    ])) : h('p', {}, 'No visits yet. Open the BDM app and finish one.')),
  h('section', {}, h('h2', {}, 'Is the time going where the money is?'),
    h('p', { class: 'dim' }, 'Shops that billed well below their usual in July, or stopped. "Met" means in this app, in the last seven days.'),
    table(['BDM', 'Territory', 'Shops below usual', 'Money below usual', 'Met', 'Money not yet looked at'], m.territories.map((t) =>
      [t.bdm, t.town, t.shops, rupees(t.gap), `${t.met} of ${t.shops}`, rupees(t.gap - t.metGap)]))),
  Object.keys(m.blockers).length > 0 && h('section', {}, h('h2', {}, 'What is holding shops back'),
    h('ul', {}, Object.entries(m.blockers).sort((a, b) => b[1] - a[1]).map(([k, c]) => h('li', {}, `${k}: ${c}`)))),
  m.promises.length > 0 && h('section', {}, h('h2', {}, 'Open promises'),
    table(['By', 'Who owes it', 'What', 'Outlet', 'BDM'], m.promises.map((p) => [[day(p.due), p.late && h('span', { class: 'tag due' }, 'Late')], p.side === 'us' ? 'Us' : 'Owner', p.what, p.shop, p.bdm]))),
  h('section', {}, h('h2', {}, 'The old log, May to July'),
    h('p', {}, `${n(m.old.flagged)} of ${n(m.old.total)} visits contradict themselves, break a territory line or miss a time. A flag is a question to ask, not proof of anything.`),
    h('div', { class: 'cols' },
      h('div', {}, table(['What is odd', 'Visits'], m.old.flags.map((f) => [f.text, n(f.n)]))),
      h('div', {}, table(['Outlets', 'How many', 'Visits each'], m.old.effort.map((e) => [GROUP[e.group], n(e.outlets), e.each.toFixed(1)])),
        h('p', {}, 'Shops that buy get no more visits than shops that never have.')))),
  trace());
