import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from '../lib/app.js';
import { loadChecklists, summary, tamil } from '../lib/visit.js';

const app = createApp({ dbFile: ':memory:', today: '2026-08-03' });
await new Promise((r) => app.listen(0, r));
test.after(() => app.close());
const base = `http://localhost:${app.address().port}`;
const call = async (path, body, bdm = 'BDM010') => {
  const r = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: bdm ? { cookie: `bdm=${bdm}` } : {} });
  return { status: r.status, ...(await r.json().then((j) => ({ json: j }))) };
};
const answers = () => ({
  review: { choice: 'Ran out of stock' }, blocker: { choice: 'Cash tied up' },
  help: { what: 'Send price list', due: '2026-08-05' },
  collect: { amount: 50000, owed: 120000, due: '2026-08-10' }, order: { units: 4 },
});
const first = async () => (await call('/beat')).json.beat[0].code;

test('a full visit: start, finish, retry, owner replies, promise comes back', async () => {
  const code = await first(), id = 'visit-aaaa-0001';
  await call('/visits/start', { id, code });
  const done = await call('/visits/finish', { id, code, outcome: 'met', answers: answers(), phone: '9876543210' });
  assert.equal(done.status, 200);
  assert.match(done.json.whatsapp.en, /^https:\/\/wa\.me\/919876543210\?text=/);

  const again = await call('/visits/finish', { id, code, outcome: 'met', answers: answers() });
  assert.equal(again.json.link, done.json.link);

  const beat = (await call('/beat')).json;
  assert.equal(beat.done.length, 1);
  assert.ok(!beat.beat.some((o) => o.code === code));
  assert.equal((await call('/outlet/' + code)).json.promises.length, 2);

  const token = done.json.link.split('/').pop();
  assert.equal((await call('/confirm/' + token, { reply: 'right' }, null)).status, 200);
  assert.equal((await call('/confirm/' + token, { reply: 'wrong' }, null)).status, 409);
  const m = (await call('/manager')).json;
  assert.equal(m.visits.length, 1);
  assert.equal(m.visits[0].evidence.level, 'strong');
  assert.equal(m.promises.length, 2);
});

test("a confirmation made on the BDM's device is marked as weaker", async () => {
  const code = await first();
  const done = await call('/visits/finish', { id: 'visit-aaaa-0002', code, outcome: 'met', answers: answers() });
  await call('/confirm/' + done.json.link.split('/').pop(), { reply: 'right' });
  assert.equal((await call('/manager')).json.visits[0].evidence.level, 'medium');
});

test('gaps are refused, zeros are not', async () => {
  const code = await first();
  const bad = async (change) => {
    const a = answers(); change(a);
    return (await call('/visits/finish', { id: 'visit-aaaa-0003', code, outcome: 'met', answers: a })).status;
  };
  assert.equal(await bad((a) => { delete a.blocker; }), 400);
  assert.equal(await bad((a) => { delete a.help.due; }), 400);
  assert.equal(await bad((a) => { a.help.due = '2026-08-01'; }), 400);
  assert.equal(await bad((a) => { delete a.collect.due; }), 400);
  assert.equal(await bad((a) => { a.order = { units: 0 }; }), 400);
  assert.equal(await bad((a) => { a.order = { units: 0, reason: 'Has enough stock' }; a.collect = { amount: 0, owed: 0 }; }), 200);
});

test('not meeting the owner is a valid, quick answer', async () => {
  const code = await first();
  const r = await call('/visits/finish', { id: 'visit-aaaa-0004', code, outcome: 'not_met', reason: 'Shop closed' });
  assert.equal(r.status, 200);
  assert.equal((await call('/manager')).json.visits[0].evidence.text, 'Owner not met');
});

test("a BDM cannot open another territory's outlet or another BDM's visit", async () => {
  const code = await first();
  assert.equal((await call('/outlet/' + code, null, 'BDM001')).status, 403);
  assert.equal((await call('/receipt/visit-aaaa-0001', null, 'BDM001')).status, 404);
  assert.equal((await call('/beat', null, null)).status, 401);
});

test('only listed files are served', async () => {
  for (const p of ['/server.js', '/..%2fserver.js', '/data/outlets.csv']) assert.equal((await fetch(base + p)).status, 404);
  assert.equal((await fetch(base + '/')).status, 200);
});

test('any row of the old log can be traced', async () => {
  const t = (await call('/trace/v01279')).json;
  assert.equal(t.raw['Visit ID'], 'V01279');
  assert.equal(t.flags.length, 2);
  assert.equal((await call('/trace/V99999')).status, 404);
});

test('a sixth checklist item stops the app from starting', () => {
  assert.equal(Object.keys(loadChecklists()).length, 4);
  const f = join(mkdtempSync(join(tmpdir(), 'counter-')), 'x.json');
  writeFileSync(f, JSON.stringify({ 'General Trade': Array(6).fill({ kind: 'review', ask: 'x' }) }));
  assert.throws(() => loadChecklists(pathToFileURL(f)), /Five is the limit/);
});

test('every checklist option has Tamil for the owner, and typed words are left alone', () => {
  for (const items of Object.values(loadChecklists())) for (const i of items) for (const o of i.options ?? []) assert.match(tamil(o), /[\u0B80-\u0BFF]/, o);
  const a = { ...answers(), help: { what: 'Bring the blue 256', due: '2026-08-05' } };
  assert.equal(summary(a, 'ta').length, summary(a).length);
  assert.match(summary(a, 'ta')[2].text, /Bring the blue 256/);
});

test('territory money adds up, and meeting a shop moves it', async () => {
  const t = (await call('/manager')).json.territories;
  assert.equal(t.length, 12);
  const mine = t.find((x) => x.bdm === 'Praveen K');
  assert.ok(mine.met > 0 && mine.met < mine.shops && mine.metGap > 0 && mine.metGap < mine.gap);
  assert.ok(t.filter((x) => x !== mine).every((x) => x.met === 0));
});

test('a promise made today heads the list when it falls due, and closing it clears it', async () => {
  const app2 = createApp({ dbFile: ':memory:', today: '2026-08-07' }); // a Friday
  await new Promise((r) => app2.listen(0, r));
  const go = (p, body) => fetch(`http://localhost:${app2.address().port}/api${p}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { cookie: 'bdm=BDM002' } }).then((r) => r.json());
  try {
    const code = (await go('/beat')).beat[3].code;
    const a = { ...answers(), help: { what: 'Send price list', due: '2026-08-10' }, collect: { amount: 0, owed: 0 } };
    await go('/visits/finish', { id: 'visit-bbbb-0001', code, outcome: 'met', answers: a });
    assert.equal((await go('/demo/next-day', {})).day, '2026-08-08');
    assert.ok(!(await go('/beat')).beat.some((o) => o.code === code));
    assert.equal((await go('/demo/next-day', {})).day, '2026-08-10'); // Sunday is skipped
    const top = (await go('/beat')).beat[0];
    assert.equal(top.code, code);
    assert.equal(top.promise.what, 'Send price list');
    const id = (await go('/outlet/' + code)).promises[0].id;
    await go('/visits/finish', { id: 'visit-bbbb-0002', code, outcome: 'met', answers: { ...a, help: { none: true } }, kept: [{ id, kept: 'yes' }] });
    const m = await go('/manager');
    assert.deepEqual([m.totals.kept, m.totals.closed, m.promises.length], [1, 1, 0]);
  } finally { app2.close(); }
});

test('the calendar cannot be moved outside the demo', async () => {
  const live = createApp({ dbFile: ':memory:', today: 'live' });
  await new Promise((r) => live.listen(0, r));
  const r = await fetch(`http://localhost:${live.address().port}/api/demo/next-day`, { method: 'POST', body: '{}', headers: { cookie: 'bdm=BDM002' } });
  live.close();
  assert.equal(r.status, 403);
});

test('example visits are labelled, leave the README walkthrough alone, and clear away', async () => {
  const a3 = createApp({ dbFile: ':memory:', today: '2026-08-03' });
  await new Promise((r) => a3.listen(0, r));
  const go = (p, body) => fetch(`http://localhost:${a3.address().port}/api${p}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { cookie: 'bdm=BDM010' } }).then((r) => r.json());
  try {
    const first = await go('/beat'), before = first.beat.map((o) => o.code);
    assert.equal((await go('/beat')).run, first.run);
    const { added } = await go('/demo/examples', {});
    assert.ok(added >= 15);
    await go('/demo/examples', {}); // twice does nothing more
    const m = await go('/manager');
    assert.equal(m.visits.length, added);
    assert.ok(m.visits.every((v) => v.example));
    assert.deepEqual([...new Set(m.visits.map((v) => v.evidence.level))].sort(), ['disputed', 'medium', 'none', 'strong', 'weak']);
    assert.ok(m.promises.some((p) => p.late) && m.totals.kept > 0 && m.totals.closed > m.totals.kept);
    assert.deepEqual((await go('/beat')).beat.map((o) => o.code), before);
    await go('/demo/start-over', {});
    assert.equal((await go('/manager')).visits.length, 0);
    assert.notEqual((await go('/beat')).run, first.run); // phones drop half-filled visits
  } finally { a3.close(); }
});
