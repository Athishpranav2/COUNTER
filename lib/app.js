import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { load, FLAGS } from './data.js';
import { open, run, newRun } from './db.js';
import { planBeat, history, assess, isPrimary, whatChanged, opener } from './beat.js';
import { metres, phone as cleanPhone, addDays } from './clean.js';
import { addExamples, PREFIX } from './example.js';
import { checkVisit, loadChecklists, summary } from './visit.js';

const PAGES = { '/': 'index.html', '/manager': 'manager.html' };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const FILES = new Set(['index.html', 'manager.html', 'confirm.html', 'app.js', 'manager.js', 'confirm.js', 'ui.js', 'sw.js', 'style.css']);

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp({ dbFile, today: fixedDay, publicUrl }) {
  const data = load();
  const lists = loadChecklists();
  const db = open(dbFile);
  const q = (sql) => db.prepare(sql);
  const bdmBy = new Map(data.bdms.map((b) => [b.code, b]));
  const visitBy = new Map(data.visits.map((v) => [v.id, v]));
  const today = () => fixedDay === 'live'
    ? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : q('SELECT day FROM demo').get()?.day ?? fixedDay;

  const codesOf = (o) => [o.code, ...o.twins];
  const outletOr404 = (code) => data.outlets.get(code) ?? (() => { throw new Refuse(404, 'No such outlet'); })();
  const lastVisit = (code) => {
    const codes = codesOf(data.outlets.get(code));
    const marks = codes.map(() => '?').join();
    const mine = q(`SELECT max(day) d FROM visits WHERE outcome='met' AND outlet IN (${marks})`).get(...codes).d;
    return [mine, ...codes.map((c) => data.outlets.get(c).log[0]?.date)].filter(Boolean).sort().at(-1);
  };

  function facts(bdm) {
    const day = today();
    return {
      lastVisit,
      skipped: new Set(q('SELECT outlet FROM skips WHERE bdm=? AND day=?').all(bdm, day).map((r) => r.outlet)),
      // Today's own visits are ignored so the list does not reshuffle as the BDM works through it.
      metWithin: (code, days) => !!q(`SELECT 1 FROM visits WHERE outlet=? AND outcome='met' AND day>? AND day<?`)
        .get(code, addDays(day, -days), day),
      dueToday: (code) => !!q(`SELECT 1 FROM promises p JOIN visits v ON v.id=p.visit
        WHERE p.outlet=? AND p.kept IS NULL AND p.due<=? AND v.day<?`).get(code, day, day),
    };
  }

  const duePromise = (code) => q(`SELECT side, what, due FROM promises WHERE outlet=? AND kept IS NULL AND due<=? ORDER BY due LIMIT 1`).get(code, today());

  const card = (o, extra = {}) => ({
    bars: history(o, data).map((m) => m.value),
    code: o.code, name: o.name, type: o.type, owner: o.owner, town: o.town,
    ...(({ state, why }) => ({ state, why }))(assess(o, data, today(), lastVisit(o.code))), ...extra,
  });

  function brief(o) {
    const h = history(o, data);
    const usual = h.filter((m) => m.units > 0).map((m) => m.units).sort((a, b) => a - b);
    const log = o.log[0];
    const mine = q(`SELECT day, answers FROM visits WHERE outlet=? AND outcome='met' ORDER BY finished_at DESC LIMIT 1`).get(o.code);
    return {
      ...card(o), phone: o.phone, status: o.status, creditDays: o.creditDays, hasPin: !!o.pin,
      changed: whatChanged(o, data), opener: opener(o, data, assess(o, data, today(), lastVisit(o.code)).state),
      history: h, usualUnits: usual.length ? usual[Math.floor(usual.length / 2)] : null,
      twins: o.twins.map((c) => {
        const t = data.outlets.get(c);
        return { code: c, name: t.name, billed: Object.values(t.bills).reduce((s, b) => s + b.value, 0) };
      }),
      twinAnswer: q('SELECT twin_answer a FROM visits WHERE outlet=? AND twin_answer IS NOT NULL ORDER BY finished_at DESC LIMIT 1').get(o.code)?.a ?? null,
      neighbours: o.neighbours.map((n) => {
        const x = data.outlets.get(n.code);
        return { ...n, name: x.name, owner: x.owner };
      }),
      promises: q('SELECT id, side, what, due FROM promises WHERE outlet=? AND kept IS NULL ORDER BY due').all(o.code),
      last: mine ? { day: mine.day, blocker: JSON.parse(mine.answers).blocker?.choice }
        : log ? { day: log.date, purpose: log.purpose, remarks: log.remarks, old: true } : null,
      checklist: lists[o.type],
    };
  }

  const distance = (o, gps) =>
    o.pin && Number.isFinite(gps?.lat) && Number.isFinite(gps?.lng) ? metres(o.pin, gps) : null;

  // How strongly do we believe the visit happened? Said in words, never as a score.
  function evidence(v) {
    if (v.outcome !== 'met') return { level: 'none', text: 'Owner not met' };
    if (v.owner_reply === 'wrong') return { level: 'disputed', text: 'Owner says this is wrong' };
    if (v.owner_reply === 'right' && v.owner_device === 'other') return { level: 'strong', text: 'Owner confirmed from the link' };
    if (v.owner_reply === 'right') return { level: 'medium', text: "Confirmed on the BDM's own device" };
    return { level: 'weak', text: "BDM's word only" };
  }

  const need = (ctx) => bdmBy.get(ctx.bdm) ?? (() => { throw new Refuse(401, 'Choose your name first'); })();
  const own = (bdm, o) => { if (o.town !== bdm.territory) throw new Refuse(403, `${o.name} is in ${o.town}, outside your territory`); };

  const routes = {
    'GET /api/bdms': () => data.bdms.map(({ code, name, territory }) => ({ code, name, territory })),

    'POST /api/login': (ctx) => {
      const b = bdmBy.get(ctx.body.code);
      if (!b) throw new Refuse(400, 'Unknown BDM');
      ctx.cookie = `bdm=${b.code}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`;
      return b;
    },

    'GET /api/beat': (ctx) => {
      const b = need(ctx), day = today();
      const visits = q('SELECT id, outlet, outcome, answers FROM visits WHERE bdm=? AND day=? AND outcome IS NOT NULL ORDER BY finished_at').all(b.code, day);
      const doneBy = new Map(visits.map((v) => [v.outlet, v]));
      const done = visits.map((v) => {
        const a = v.answers ? JSON.parse(v.answers) : {};
        return { ...card(data.outlets.get(v.outlet)), visit: v.id, outcome: v.outcome, units: a.order?.units ?? 0, collected: a.collect?.amount ?? 0 };
      });
      const beat = planBeat(b, data, day, facts(b.code)).filter((p) => !doneBy.has(p.outlet.code))
        .map((p) => card(p.outlet, { due: p.due, promise: p.due ? duePromise(p.outlet.code) : null }));
      return { bdm: b, day, beat, done, run: run(db), demo: fixedDay !== 'live', patch: territories().find((t) => t.code === b.code) };
    },

    // Demo only: moves the calendar on, so a promise made today can be seen falling due.
    'POST /api/demo/next-day': (ctx) => {
      need(ctx);
      demoOnly();
      let next = addDays(today(), 1);
      if (new Date(next + 'T00:00Z').getUTCDay() === 0) next = addDays(next, 1); // no beat on Sunday
      q('INSERT OR REPLACE INTO demo VALUES (1, ?)').run(next);
      return { day: next };
    },

    'GET /api/demo': () => ({ demo: fixedDay !== 'live' }),

    'POST /api/demo/examples': () => {
      demoOnly();
      if (q('SELECT 1 FROM visits WHERE id LIKE ?').get(PREFIX + '%')) return {};
      return inOneGo(() => ({ added: addExamples(db, data, lists, today()) }));
    },

    'POST /api/demo/start-over': () => {
      demoOnly();
      return inOneGo(() => { db.exec('DELETE FROM promises; DELETE FROM visits; DELETE FROM skips; DELETE FROM demo'); newRun(db); return {}; });
    },

    'POST /api/skip': (ctx) => {
      const b = need(ctx), o = outletOr404(ctx.body.code);
      own(b, o);
      q('INSERT OR REPLACE INTO skips VALUES (?,?,?,?)').run(b.code, today(), o.code, String(ctx.body.reason ?? '').slice(0, 100));
      return {};
    },

    'GET /api/search': (ctx) => {
      const b = need(ctx), term = (ctx.query.get('q') ?? '').trim().toLowerCase();
      if (term.length < 2) return [];
      return [...data.outlets.values()]
        .filter((o) => o.town === b.territory && `${o.code} ${o.name} ${o.owner}`.toLowerCase().includes(term))
        .slice(0, 20).map((o) => card(o, { twin: o.twins.length > 0 && !isPrimary(o, data) }));
    },

    'GET /api/outlet/:id': (ctx) => { const o = outletOr404(ctx.id); own(need(ctx), o); return brief(o); },

    'POST /api/visits/start': (ctx) => {
      const b = need(ctx), o = outletOr404(ctx.body.code);
      own(b, o);
      if (!/^[\w-]{10,64}$/.test(ctx.body.id ?? '')) throw new Refuse(400, 'Bad visit id');
      q('INSERT OR IGNORE INTO visits (id, bdm, outlet, day, started_at) VALUES (?,?,?,?,?)')
        .run(ctx.body.id, b.code, o.code, today(), new Date().toISOString());
      return {};
    },

    'POST /api/visits/finish': (ctx) => {
      const b = need(ctx), p = ctx.body, o = outletOr404(p.code);
      own(b, o);
      if (!/^[\w-]{10,64}$/.test(p.id ?? '')) throw new Refuse(400, 'Bad visit id');
      const known = q('SELECT * FROM visits WHERE id=?').get(p.id);
      if (known && (known.bdm !== b.code || known.outlet !== o.code)) throw new Refuse(409, 'That visit belongs to someone else');
      if (known?.outcome) return receipt(known, ctx); // a retry after a dropped connection

      const visit = checkVisit(p, lists[o.type], today());
      if (visit.error) throw new Refuse(400, visit.error);

      const now = new Date();
      // Server clock when we saw both ends. Otherwise the phone's clock, and we say so.
      const serverSawStart = known?.started_at && !p.queued;
      const from = Date.parse(serverSawStart ? known.started_at : p.startedAt);
      const to = serverSawStart ? now.getTime() : Date.parse(p.finishedAt);
      const mins = to >= from ? Math.round((to - from) / 6000) / 10 : null;
      const token = randomBytes(12).toString('base64url');
      const number = cleanPhone(p.phone) ?? o.phone;

      db.exec('BEGIN');
      try {
        q('INSERT OR IGNORE INTO visits (id, bdm, outlet, day) VALUES (?,?,?,?)').run(p.id, b.code, o.code, today());
        q(`UPDATE visits SET finished_at=?, minutes=?, clock=?, outcome=?, answers=?, distance=?, accuracy=?, phone=?, twin_answer=?, token=? WHERE id=?`)
          .run(now.toISOString(), mins, serverSawStart ? 'server' : 'phone', visit.outcome, JSON.stringify(visit.answers),
            distance(o, p.gps), Number.isFinite(p.gps?.accuracy) ? Math.round(p.gps.accuracy) : null,
            number, ['same', 'separate'].includes(p.twin) ? p.twin : null, token, p.id);
        for (const k of visit.kept) {
          q('UPDATE promises SET kept=?, closed_by=? WHERE id=? AND outlet=? AND kept IS NULL').run(k.kept, p.id, k.id, o.code);
        }
        for (const pr of visit.promises) {
          q('INSERT INTO promises (visit, outlet, bdm, side, what, due) VALUES (?,?,?,?,?,?)').run(p.id, o.code, b.code, pr.side, pr.what, pr.due);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return receipt(q('SELECT * FROM visits WHERE id=?').get(p.id), ctx);
    },

    'GET /api/receipt/:id': (ctx) => {
      const b = need(ctx), v = q('SELECT * FROM visits WHERE id=? AND bdm=?').get(ctx.id, b.code);
      if (!v?.outcome) throw new Refuse(404, 'No such visit');
      return receipt(v, ctx);
    },

    'GET /api/confirm/:id': (ctx) => {
      const v = byToken(ctx.id), o = data.outlets.get(v.outlet);
      return { shop: o.name, owner: o.owner, bdm: bdmBy.get(v.bdm).name, day: v.day,
        lines: { en: summary(JSON.parse(v.answers)), ta: summary(JSON.parse(v.answers), 'ta') }, reply: v.owner_reply };
    },

    'POST /api/confirm/:id': (ctx) => {
      const v = byToken(ctx.id);
      if (!['right', 'wrong'].includes(ctx.body.reply)) throw new Refuse(400, 'Choose one');
      if (v.owner_reply) throw new Refuse(409, 'You have already replied');
      q('UPDATE visits SET owner_reply=?, owner_note=?, owner_device=?, owner_at=? WHERE id=?')
        .run(ctx.body.reply, String(ctx.body.note ?? '').slice(0, 500), bdmBy.has(ctx.bdm) ? 'bdm' : 'other', new Date().toISOString(), v.id);
      return {};
    },

    'GET /api/manager': () => {
      const rows = q('SELECT * FROM visits WHERE outcome IS NOT NULL ORDER BY finished_at DESC').all();
      const latest = data.months.at(-1);
      const visits = rows.slice(0, 100).map((v) => {
        const o = data.outlets.get(v.outlet), a = JSON.parse(v.answers);
        return {
          example: v.id.startsWith(PREFIX), bdm: bdmBy.get(v.bdm).name, shop: o.name, code: o.code, day: v.day, minutes: v.minutes, clock: v.clock,
          distance: v.distance, accuracy: v.accuracy, hasPin: !!o.pin, crowd: o.neighbours.length,
          evidence: evidence(v), note: v.owner_note, twin: v.twin_answer,
          lines: v.outcome === 'met' ? summary(a) : [{ label: 'Reason', text: a.reason }],
        };
      });
      const blockers = {};
      for (const v of rows) {
        const c = v.outcome === 'met' && JSON.parse(v.answers).blocker?.choice;
        if (c) blockers[c] = (blockers[c] ?? 0) + 1;
      }
      return {
        demo: fixedDay !== 'live', day: today(), visits, blockers,
        promises: q(`SELECT p.*, v.day made FROM promises p JOIN visits v ON v.id=p.visit WHERE p.kept IS NULL ORDER BY p.due LIMIT 50`).all()
          .map((p) => ({ side: p.side, what: p.what, due: p.due, late: p.due < today(), bdm: bdmBy.get(p.bdm).name, shop: data.outlets.get(p.outlet).name })),
        territories: territories(),
        totals: {
          met: rows.filter((v) => v.outcome === 'met').length,
          confirmed: rows.filter((v) => evidence(v).level === 'strong').length,
          kept: q("SELECT count(*) n FROM promises WHERE kept='yes'").get().n,
          closed: q('SELECT count(*) n FROM promises WHERE kept IS NOT NULL').get().n,
        },
        old: oldLog(data, latest),
      };
    },

    'GET /api/trace/:id': (ctx) => {
      const v = visitBy.get(ctx.id.toUpperCase());
      if (!v) throw new Refuse(404, 'No visit with that ID. They run from V00001 to V05904');
      const o = data.outlets.get(v.outlet), b = bdmBy.get(v.bdm);
      const day = data.visits.filter((x) => x.bdm === v.bdm && x.date === v.date)
        .sort((x, y) => (x.at ?? 1e4) - (y.at ?? 1e4));
      const a = assess(o, data, today(), lastVisit(o.code));
      const inBeat = planBeat(b, data, today(), facts(b.code)).some((p) => p.outlet === o);
      return {
        raw: v.raw, flags: v.flags.map((f) => FLAGS[f]),
        clean: { date: v.date, shop: o.name, town: o.town, territory: b.territory, bdm: b.name, twins: o.twins, neighbours: o.neighbours.length, hasPin: !!o.pin, phone: !!o.phone },
        day: day.map((x) => ({ id: x.id, checkIn: x.checkIn, duration: x.duration, shop: data.outlets.get(x.outlet).name, me: x === v })),
        history: history(o, data), now: { ...a, inBeat },
      };
    },
  };

  // Is the time going to the outlets that matter? Money below usual, and whether anyone has been since.
  function territories() {
    const since = addDays(today(), -7);
    const met = new Set(q(`SELECT DISTINCT outlet FROM visits WHERE outcome='met' AND day>?`).all(since).map((r) => r.outlet));
    return data.bdms.map((b) => {
      const risk = [...data.outlets.values()].filter((o) => o.town === b.territory && isPrimary(o, data))
        .map((o) => ({ o, ...assess(o, data, today(), lastVisit(o.code)) })).filter((x) => ['slipping', 'stopped'].includes(x.state));
      const seen = risk.filter((x) => codesOf(x.o).some((c) => met.has(c)));
      const sum = (l) => l.reduce((s, x) => s + x.gap, 0);
      return { code: b.code, bdm: b.name, town: b.territory, shops: risk.length, gap: sum(risk), met: seen.length, metGap: sum(seen) };
    }).sort((x, y) => y.gap - x.gap);
  }

  function demoOnly() { if (fixedDay === 'live') throw new Refuse(403, 'Only in the demo'); }

  function inOneGo(work) {
    db.exec('BEGIN');
    try { const out = work(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function byToken(token) {
    const v = q(`SELECT * FROM visits WHERE token=? AND outcome='met'`).get(token);
    if (!v) throw new Refuse(404, 'This link is not valid');
    return v;
  }

  function receipt(v, ctx) {
    const o = data.outlets.get(v.outlet);
    if (v.outcome !== 'met') return { outcome: v.outcome, shop: o.name };
    const a = JSON.parse(v.answers), lines = { en: summary(a), ta: summary(a, 'ta') };
    const link = `${publicUrl ?? `${ctx.proto}://${ctx.host}`}/c/${v.token}`;
    const say = {
      en: [`Vanakkam ${o.owner}, this is what we agreed today at ${o.name}:`, 'Please check it and tap Yes or No:', link],
      ta: [`வணக்கம் ${o.owner}, இன்று ${o.name} கடையில் நாம் பேசி முடிவு செய்தவை:`, 'சரிபார்த்து ஆம் அல்லது இல்லை என்பதைத் தொடவும்:', `${link}?l=ta`],
    };
    const wa = (l) => `https://wa.me/91${v.phone}?text=${encodeURIComponent([say[l][0], '', ...lines[l].map((x) => `• ${x.label}: ${x.text}`), '', `${say[l][1]} ${say[l][2]}`].join('\n'))}`;
    return { outcome: 'met', shop: o.name, owner: o.owner, lines, link, phone: v.phone, reply: v.owner_reply,
      whatsapp: v.phone ? { en: wa('en'), ta: wa('ta') } : null };
  }

  return createServer(async (req, res) => {
    const send = (status, type, body, headers = {}) =>
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers }).end(body);
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = decodeURIComponent(url.pathname);
      if (!path.startsWith('/api/')) {
        const file = PAGES[path] ?? (path.startsWith('/c/') ? 'confirm.html' : path.slice(1));
        if (!FILES.has(file)) return send(404, 'text/plain', 'Not found');
        return send(200, TYPES[file.split('.').pop()], readFileSync(new URL(`../public/${file}`, import.meta.url)), { 'cache-control': 'no-cache' });
      }
      const parts = path.split('/');
      const handler = routes[`${req.method} ${path}`] ?? routes[`${req.method} ${parts.slice(0, -1).join('/')}/:id`];
      if (!handler) throw new Refuse(404, 'Not found');
      const ctx = {
        id: parts.at(-1), query: url.searchParams,
        // Behind a tunnel or a hosted preview, the address the person sees is in these headers.
        host: req.headers['x-forwarded-host'] ?? req.headers.host,
        proto: req.headers['x-forwarded-proto']?.split(',')[0] === 'https' ? 'https' : 'http',
        bdm: /(?:^|;\s*)bdm=(\w+)/.exec(req.headers.cookie ?? '')?.[1],
        body: req.method === 'POST' ? await readBody(req) : {},
      };
      const out = handler(ctx);
      send(200, 'application/json', JSON.stringify(out), ctx.cookie ? { 'set-cookie': ctx.cookie } : {});
    } catch (e) {
      if (!e.status) console.error(e);
      send(e.status ?? 500, 'application/json', JSON.stringify({ error: e.status ? e.message : 'Something broke on our side' }));
    }
  });
}

async function readBody(req) {
  let s = '';
  for await (const chunk of req) {
    s += chunk;
    if (s.length > 50_000) throw new Refuse(413, 'Too large');
  }
  try {
    const v = JSON.parse(s || '{}');
    if (v && typeof v === 'object') return v;
  } catch { /* falls through */ }
  throw new Refuse(400, 'Bad request');
}

// What three months of the old log can and cannot say.
export function oldLog(data, latest) {
  const count = Object.fromEntries(Object.keys(FLAGS).map((f) => [f, 0]));
  for (const v of data.visits) for (const f of v.flags) count[f]++;
  const groups = { billing: [], lapsed: [], never: [] };
  for (const o of data.outlets.values()) {
    const g = o.bills[latest]?.value > 0 ? 'billing' : Object.keys(o.bills).length ? 'lapsed' : 'never';
    groups[g].push(o.log.length);
  }
  return {
    total: data.visits.length, flagged: data.visits.filter((v) => v.flags.length).length,
    flags: Object.entries(count).map(([f, n]) => ({ text: FLAGS[f], n })).sort((a, b) => b.n - a.n),
    effort: Object.entries(groups).map(([group, v]) => ({ group, outlets: v.length, each: v.reduce((a, b) => a + b, 0) / v.length })),
  };
}
