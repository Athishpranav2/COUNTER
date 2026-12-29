// Made-up visits, so the manager view can be judged without typing in a week of them.
// They go through the same checks as real ones, and are labelled "Example" wherever they show.
import { addDays } from './clean.js';
import { planBeat } from './beat.js';
import { checkVisit } from './visit.js';

export const PREFIX = 'example-';
const LEFT_ALONE = 'BDM010'; // the README walks through this BDM with a clean list

export function addExamples(db, data, lists, today) {
  const facts = { lastVisit: (c) => data.outlets.get(c).log[0]?.date, metWithin: () => false, dueToday: () => false, skipped: new Set() };
  const visit = db.prepare(`INSERT OR IGNORE INTO visits
    (id, bdm, outlet, day, started_at, finished_at, minutes, clock, outcome, answers, distance, accuracy, phone, token, owner_reply, owner_note, owner_device)
    VALUES (?,?,?,?,?,?,?,'server',?,?,?,?,?,?,?,?,?)`);
  const promise = db.prepare('INSERT INTO promises (visit, outlet, bdm, side, what, due, kept, closed_by) VALUES (?,?,?,?,?,?,?,?)');
  // What the owner did with the link, in rotation.
  const replies = [['right', null, 'other'], ['right', null, 'other'], [null, null, null], ['right', null, 'bdm'],
    ['right', null, 'other'], ['wrong', 'I said 5 units, not 8', 'other'], [null, null, null]];

  let n = 0, fell = 0;
  for (const [b, bdm] of data.bdms.filter((x) => x.code !== LEFT_ALONE).entries()) {
    for (const { outlet } of planBeat(bdm, data, today, facts).slice(0, 1 + (b % 3))) {
      const i = n++, id = `${PREFIX}${String(i).padStart(3, '0')}`, day = addDays(today, -2 - (i % 4));
      const pick = (kind, k) => { const o = lists[outlet.type].find((x) => x.kind === kind).options; return o[k % o.length]; };
      const units = [6, 0, 8, 12, 3][i % 5], owed = [120000, 0, 45000, 0][i % 4];
      const sent = i % 9 === 4 ? { outcome: 'not_met', reason: 'Owner not there' } : {
        outcome: 'met', answers: {
          review: { choice: pick('review', i) }, blocker: { choice: pick('blocker', i * 2 + (i % 3)) },
          help: i % 6 === 5 ? { none: true } : { what: pick('help', i), due: addDays(day, 1 + (i % 5)) },
          collect: { amount: [50000, 0, 80000][i % 3], owed, due: owed ? addDays(day, 7) : undefined },
          order: units ? { units } : { units, reason: pick('order', i) },
        },
      };
      const v = checkVisit(sent, lists[outlet.type], day);
      if (v.error) throw new Error(`Example ${id}: ${v.error}`);
      const met = v.outcome === 'met', [reply, note, device] = met ? replies[i % replies.length] : [];
      const at = `${day}T0${5 + (i % 4)}:15:00.000Z`;
      visit.run(id, bdm.code, outlet.code, day, at, at, met ? 9 + ((i * 7) % 17) : 1, v.outcome, JSON.stringify(v.answers),
        outlet.pin ? 8 + ((i * 13) % 60) : null, outlet.pin ? 12 : null, outlet.phone, id, reply ?? null, note ?? null, device ?? null);
      for (const p of v.promises) {
        const kept = p.side === 'us' && p.due < today ? ['yes', 'yes', 'no', 'yes', null][fell++ % 5] : null;
        promise.run(id, outlet.code, bdm.code, p.side, p.what, p.due, kept, kept && id);
      }
    }
  }
  return n;
}
