import { h, api, day, rupees, bars, icon, tiles } from './ui.js';

const app = document.getElementById('app');
const n = (x) => x.toLocaleString('en-IN');
const GROUP = { billing: 'Billed in July', lapsed: 'Billed before, not in July', never: 'No billing in six months' };
const table = (head, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))),
  h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x)))))));

function place(v) {
  if (v.distance === null) return v.hasPin ? 'Phone gave no location' : 'No pin in the master';
  return `${n(v.distance)} m from pin${v.accuracy ? `, ±${v.accuracy}\u00a0m` : ''}${v.crowd ? '. Other outlets next door' : ''}`;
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
  return h('section', { id: 'row' }, h('h2', {}, 'Look up one row of the old log'),
    h('form', { class: 'inline', onsubmit: run }, input, h('button', { class: 'small' }, 'Show')), out);
}

function demoBar(m) {
  const act = (path) => async (e) => { e.target.disabled = true; try { await api(path, {}); await draw(); } catch (x) { alert(x.message); e.target.disabled = false; } };
  let sure = false;
  const examples = m.visits.some((v) => v.example);
  return h('div', { class: 'demobar' },
    h('p', {}, examples ? 'Showing made-up example visits, each marked Example. Visits you enter yourself appear beside them.' : 'This is a demo. Enter a visit in the BDM app, or fill this page with made-up ones to see how it reads.'),
    h('div', {},
      !examples && h('button', { class: 'small', onclick: act('/demo/examples') }, 'Show example visits'),
      m.visits.length > 0 && h('button', { class: 'small plain', onclick: (e) => {
        if (!sure) { sure = true; e.target.textContent = 'Clear every visit?'; return; }
        act('/demo/start-over')(e);
      } }, 'Start over')));
}

// The sidebar lists the sections that are on the page right now.
function rail(page) {
  const go = (id) => (e) => { e.preventDefault(); document.getElementById(id).scrollIntoView(); };
  return h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('div', { class: 'brand' }, h('span', { class: 'face' }, icon('check')), h('span', {}, 'Counter')),
    [['visits', 'list', 'Visits'], ['money', 'rupee', 'Time and money'], ['blockers', 'block', 'Holding shops back'], ['promises', 'promise', 'Open promises'], ['old', 'clock', 'The old log'], ['row', 'find', 'Look up a row']]
      .filter(([id]) => page.querySelector('#' + id)).map(([id, pic, text]) => h('a', { href: '#' + id, title: text, onclick: go(id) }, icon(pic), h('span', {}, text))),
    h('a', { href: '/', title: 'BDM app' }, icon('phone'), h('span', {}, 'BDM app')));
}

async function draw() {
const m = await api('/manager');
const page = h('div', { class: 'page' },
  h('header', { class: 'hero' }, h('div', {}, h('h1', {}, 'Did the conversation happen?'), h('p', {}, day(m.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))),
    h('a', { class: 'small', href: '/' }, icon('phone'), 'Open the BDM app')),
  m.demo ? demoBar(m) : '',
  tiles([
    [m.totals.met, 'owners met', 'people'], [`${m.totals.confirmed} of ${m.totals.met}`, 'confirmed by the owner', 'check'],
    [m.totals.closed ? `${m.totals.kept} of ${m.totals.closed}` : '–', 'promises kept', 'promise'], [rupees(m.territories.reduce((s, t) => s + t.gap - t.metGap, 0)), 'below usual, not yet looked at', 'rupee'],
  ]),
  h('section', { id: 'visits' }, h('h2', {}, 'Visits'),
    m.visits.length ? table(['Outlet', 'BDM', 'How we know', 'Time and place', 'What was agreed'], m.visits.map((v) => [
      [h('b', {}, v.shop), v.example && h('span', { class: 'tag ex' }, 'Example'), h('div', { class: 'dim' }, `${v.code} · ${day(v.day)}`)], v.bdm,
      [h('span', { class: `tag ev-${v.evidence.level}` }, v.evidence.text), v.note && h('div', {}, `"${v.note}"`)],
      [v.minutes === null ? 'Time unknown' : `${v.minutes} min${v.clock === 'phone' ? " by the phone's clock" : ''}`, h('div', { class: 'dim' }, place(v))],
      [v.lines.map((l) => h('div', {}, h('span', { class: 'dim' }, l.label + ': '), l.text)), v.twin && h('div', { class: 'dim' }, v.twin === 'same' ? 'BDM says the two codes are one shop' : 'BDM says the two codes are separate shops')],
    ])) : h('p', {}, 'No visits yet. Open the BDM app and finish one.')),
  h('section', { id: 'money' }, h('h2', {}, 'Is the time going where the money is?'),
    h('p', { class: 'dim' }, 'Shops that billed well below their usual in July, or stopped. "Met" means in this app, in the last seven days.'),
    table(['BDM', 'Territory', 'Shops below usual', 'Money below usual', 'Met', 'Money not yet looked at'], m.territories.map((t) =>
      [t.bdm, t.town, t.shops, rupees(t.gap), `${t.met} of ${t.shops}`, rupees(t.gap - t.metGap)]))),
  Object.keys(m.blockers).length > 0 && h('section', { id: 'blockers' }, h('h2', {}, 'What is holding shops back'),
    h('ul', { class: 'share' }, Object.entries(m.blockers).sort((a, b) => b[1] - a[1]).map(([k, c]) =>
      h('li', {}, h('span', {}, k), h('b', {}, c), h('i', { style: `width:${(c / Math.max(...Object.values(m.blockers))) * 100}%` }))))),
  m.promises.length > 0 && h('section', { id: 'promises' }, h('h2', {}, 'Open promises'),
    table(['By', 'Who owes it', 'What', 'Outlet', 'BDM'], m.promises.map((p) => [[day(p.due), p.late && h('span', { class: 'tag due' }, 'Late')], p.side === 'us' ? 'Us' : 'Owner', p.what, p.shop, p.bdm]))),
  h('section', { id: 'old' }, h('h2', {}, 'The old log, May to July'),
    h('p', {}, `${n(m.old.flagged)} of ${n(m.old.total)} visits contradict themselves, break a territory line or miss a time. A flag is a question to ask, not proof of anything.`),
    h('div', { class: 'cols' },
      h('div', {}, table(['What is odd', 'Visits'], m.old.flags.map((f) => [f.text, n(f.n)]))),
      h('div', {}, table(['Outlets', 'How many', 'Visits each'], m.old.effort.map((e) => [GROUP[e.group], n(e.outlets), e.each.toFixed(1)])),
        h('p', {}, 'Shops that buy get no more visits than shops that never have.')))),
  trace());
app.replaceChildren(rail(page), page);
}
draw();
