import { h, api } from './ui.js';

const app = document.getElementById('app');
const token = location.pathname.split('/').pop();
let lang = new URLSearchParams(location.search).get('l') === 'ta' ? 'ta' : 'en';

const SAY = {
  en: { ask: (n) => `${n}, is this right?`, says: (b, d) => `${b} says you agreed this on ${d}.`, yes: "Yes, that's right", no: 'No, something is wrong',
    what: 'What is wrong? (optional)', send: 'Send', thanks: 'Thank you', right: 'Noted. We will keep to it.', wrong: 'Noted. Someone will call you to put it right.', locale: 'en-IN' },
  ta: { ask: (n) => `${n}, இது சரியா?`, says: (b, d) => `${d} அன்று நீங்கள் இதை ஒப்புக்கொண்டதாக ${b} கூறுகிறார்.`, yes: 'ஆம், சரி', no: 'இல்லை, தவறு உள்ளது',
    what: 'என்ன தவறு? (விருப்பம்)', send: 'அனுப்பு', thanks: 'நன்றி', right: 'பதிவு செய்தோம். சொன்னபடி செய்வோம்.', wrong: 'பதிவு செய்தோம். சரிசெய்ய உங்களை அழைப்போம்.', locale: 'ta-IN' },
};

function thanks(reply) {
  const s = SAY[lang];
  app.replaceChildren(h('header', { class: 'top' }, h('h1', {}, s.thanks)), h('p', { class: 'note good' }, s[reply]));
}

function draw(v) {
  const s = SAY[lang];
  document.documentElement.lang = lang;
  const date = new Date(v.day + 'T00:00Z').toLocaleDateString(s.locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const note = h('input', { type: 'text', maxlength: 500 });
  const err = h('p', { class: 'note bad', hidden: true });
  const send = async (reply) => {
    try { await api('/confirm/' + token, { reply, note: note.value }); thanks(reply); } catch (e) { err.textContent = e.message; err.hidden = false; }
  };
  const fix = h('div', { hidden: true }, h('label', { class: 'field' }, h('span', {}, s.what), note), h('button', { class: 'main', onclick: () => send('wrong') }, s.send));
  app.replaceChildren(
    h('header', { class: 'top' }, h('div', { class: 'split' }, h('span', {}, v.shop),
      h('button', { class: 'swap', onclick: () => { lang = lang === 'en' ? 'ta' : 'en'; draw(v); } }, lang === 'en' ? 'தமிழ்' : 'English')),
    h('h1', {}, s.ask(v.owner)), h('p', {}, s.says(v.bdm, date))),
    h('section', {}, h('dl', {}, v.lines[lang].map((l) => [h('dt', {}, l.label), h('dd', {}, l.text)]))), err,
    h('div', { class: 'foot' }, h('button', { class: 'main', onclick: () => send('right') }, s.yes),
      h('button', { class: 'alt', onclick: () => { fix.hidden = false; note.focus(); } }, s.no), fix));
}

try {
  const v = await api('/confirm/' + token);
  if (v.reply) thanks(v.reply); else draw(v);
} catch (e) {
  app.replaceChildren(h('header', { class: 'top' }, h('h1', {}, 'Link not found')), h('p', { class: 'note bad' }, e.message));
}
