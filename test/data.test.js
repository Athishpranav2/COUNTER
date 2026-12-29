import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../lib/clean.js';
import { load, flagVisits } from '../lib/data.js';
import { history, planBeat, isPrimary, assess, whatChanged } from '../lib/beat.js';

const data = load();
const facts = (over = {}) => ({ lastVisit: (x) => data.outlets.get(x).log[0]?.date, metWithin: () => false, dueToday: () => false, skipped: new Set(), ...over });

test('cleaning', () => {
  assert.equal(c.phone('+91 62606 11554'), '6260611554');
  assert.equal(c.phone('917204082411'), '7204082411');
  assert.equal(c.phone('0'), null);
  assert.equal(c.date('05/06/2026'), '2026-06-05'); // day first
  assert.equal(c.date('20-Mar-22'), '2022-03-20');
  assert.equal(c.creditDays('COD'), 0);
  assert.equal(c.creditDays('30 days'), 30);
  assert.equal(c.creditDays(''), null);
});

test('every town spelling lands in one of the twelve territories', () => {
  const territories = new Set(data.bdms.map((b) => b.territory));
  assert.equal(territories.size, 12);
  for (const o of data.outlets.values()) assert.ok(territories.has(o.town), o.town);
});

test('every date in the visit log is read, and falls inside the three months', () => {
  for (const v of data.visits) assert.ok(v.date >= '2026-05-01' && v.date <= '2026-07-31', v.id);
});

test('a shop entered twice shows its billing from either code', () => {
  const a = data.outlets.get('OA0284'), b = data.outlets.get('OA0798');
  assert.deepEqual(a.twins, ['OA0798']);
  assert.deepEqual(history(a, data), history(b, data));
  assert.equal(Object.keys(a.bills).length, 0);
  assert.ok(history(a, data).some((m) => m.value > 0));
  assert.notEqual(isPrimary(a, data), isPrimary(b, data));
});

test('flags', () => {
  const outlets = new Map([['A', { town: 'Salem' }], ['B', { town: 'Erode' }]]);
  const v = (o) => ({ bdm: 'X', date: '2026-05-04', outlet: 'A', at: 600, duration: 10, remarks: '', flags: [], ...o });
  const list = [v({ duration: 45, remarks: 'shop closed' }), v({ at: 630, outlet: 'B' }), v({ at: 1380, duration: null })];
  flagVisits(list, outlets, { X: 'Salem' });
  assert.deepEqual(list.map((x) => x.flags.sort()), [['notMet', 'overlap', 'repeat'], ['territory'], ['hours', 'missing', 'repeat']]);
});

test('each beat is short, in territory and has no shop twice', () => {
  for (const b of data.bdms) {
    const beat = planBeat(b, data, '2026-08-03', facts());
    assert.equal(beat.length, 6);
    const codes = new Set(beat.map((p) => p.outlet.code));
    for (const p of beat) {
      assert.equal(p.outlet.town, b.territory);
      assert.ok(!p.outlet.twins.some((t) => codes.has(t)));
    }
  }
});

test('a due promise goes first, and a skipped shop is replaced', () => {
  const b = data.bdms[1], before = planBeat(b, data, '2026-08-03', facts());
  const quiet = [...data.outlets.values()].find((o) => o.town === b.territory && isPrimary(o, data) && !before.some((p) => p.outlet === o));
  assert.equal(planBeat(b, data, '2026-08-03', facts({ dueToday: (x) => x === quiet.code }))[0].outlet, quiet);
  const after = planBeat(b, data, '2026-08-03', facts({ skipped: new Set([before[0].outlet.code]) }));
  assert.equal(after.length, 6);
  assert.ok(!after.some((p) => p.outlet === before[0].outlet));
});

test('the reason shown matches the numbers', () => {
  const o = { twins: [], bills: { '2026-04': { units: 9, value: 900000 }, '2026-05': { units: 9, value: 900000 }, '2026-06': { units: 9, value: 900000 }, '2026-07': { units: 3, value: 300000 } } };
  const a = assess(o, data, '2026-08-03', '2026-08-03');
  assert.equal(a.state, 'slipping');
  assert.equal(a.score, 600000);
  assert.match(a.why, /₹6\.0 lakh below its usual ₹9\.0 lakh/);
});

test('cheaper phones and fewer phones are told apart', () => {
  const shop = (a, b) => ({ code: 'T', twins: [], type: 'none', town: 'none', bills: { '2026-06': a, '2026-07': b } });
  const cheaper = whatChanged(shop({ units: 20, value: 2000000 }, { units: 19, value: 1140000 }), data);
  assert.match(cheaper[0], /^Mostly cheaper phones/);
  const fewer = whatChanged(shop({ units: 20, value: 2000000 }, { units: 8, value: 800000 }), data);
  assert.match(fewer[0], /^Mostly fewer phones: 20 units became 8/);
  assert.deepEqual(whatChanged(shop({ units: 20, value: 2000000 }, { units: 20, value: 1950000 }), data), []);
});
