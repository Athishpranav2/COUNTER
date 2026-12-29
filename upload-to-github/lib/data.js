import { readFileSync } from 'node:fs';
import * as c from './clean.js';

const read = (name) => c.csv(readFileSync(new URL(`../data/${name}.csv`, import.meta.url), 'utf8'));

export function load() {
  const bdms = read('bdms').map((r) => ({
    code: r['BDM Code'], name: r.Name, territory: c.town(r.Territory), phone: c.phone(r.Phone),
  }));

  const outlets = new Map(read('outlets').map((r) => {
    const hasPin = r.Latitude !== '' && r.Longitude !== '';
    return [r['Outlet Code'], {
      code: r['Outlet Code'],
      name: r['Outlet Name'].trim() || `Unnamed shop (${r['Owner Name'].trim()})`,
      type: r.Type, town: c.town(r.Town), owner: r['Owner Name'].trim(),
      phone: c.phone(r.Phone), onboarded: c.date(r.Onboarded),
      creditDays: c.creditDays(r['Credit Days']), status: c.status(r.Status),
      pin: hasPin ? { lat: +r.Latitude, lng: +r.Longitude } : null,
      bills: {}, twins: [], neighbours: [], log: [],
    }];
  }));

  const months = new Set();
  for (const r of read('billing-monthly')) {
    months.add(r.Month);
    outlets.get(r['Outlet Code']).bills[r.Month] = { units: +r.Units, value: +r.Value };
  }

  linkTwins([...outlets.values()]);
  linkNeighbours([...outlets.values()]);

  const territoryOf = Object.fromEntries(bdms.map((b) => [b.code, b.territory]));
  const visits = read('visit-log').map((r) => ({
    id: r['Visit ID'], bdm: r['BDM Code'], outlet: r['Outlet Code'], date: c.date(r['Visit Date']),
    checkIn: r['Check In'], at: c.minutes(r['Check In']),
    duration: r['Duration (mins)'] === '' ? null : +r['Duration (mins)'],
    purpose: r.Purpose, remarks: r.Remarks, raw: r, flags: [],
  }));
  flagVisits(visits, outlets, territoryOf);
  for (const v of visits) outlets.get(v.outlet).log.push(v);
  for (const o of outlets.values()) o.log.sort((a, b) => (a.date < b.date ? 1 : -1));

  return { bdms, outlets, visits, months: [...months].sort() };
}

// Same name, owner, town, type and onboarding date: one shop entered twice, or a real branch.
// We link the codes and ask the BDM. We never merge on our own.
function linkTwins(outlets) {
  const groups = Map.groupBy(outlets, (o) =>
    [c.nameKey(o.name), o.owner.toLowerCase(), o.town, o.type, o.onboarded].join('|'));
  for (const g of groups.values()) {
    if (g.length > 1) for (const o of g) o.twins = g.filter((x) => x !== o).map((x) => x.code);
  }
}

export const NEAR_METRES = 100;
function linkNeighbours(outlets) {
  const pinned = outlets.filter((o) => o.pin);
  for (const a of pinned) for (const b of pinned) {
    if (a === b || a.town !== b.town || a.twins.includes(b.code)) continue;
    const m = c.metres(a.pin, b.pin);
    if (m <= NEAR_METRES) a.neighbours.push({ code: b.code, metres: m });
  }
}

export const FLAGS = {
  overlap: 'Next check-in starts before this visit ends',
  notMet: 'Owner not met or shop closed, but 15+ minutes recorded',
  territory: "Outlet is outside this BDM's territory",
  repeat: 'Same outlet logged more than once that day',
  hours: 'Checked in between 9 pm and 8 am',
  missing: 'No check-in time or no duration',
};

export function flagVisits(visits, outlets, territoryOf) {
  for (const day of Map.groupBy(visits, (v) => `${v.bdm}|${v.date}`).values()) {
    const timed = day.filter((v) => v.at !== null).sort((a, b) => a.at - b.at);
    timed.forEach((v, i) => {
      const next = timed[i + 1];
      if (next && v.duration !== null && v.at + v.duration > next.at) v.flags.push('overlap');
      if (v.at < 8 * 60 || v.at >= 21 * 60) v.flags.push('hours');
    });
    for (const same of Map.groupBy(day, (v) => v.outlet).values()) {
      if (same.length > 1) same.forEach((v) => v.flags.push('repeat'));
    }
  }
  for (const v of visits) {
    if (/closed|not available/.test(v.remarks) && v.duration >= 15) v.flags.push('notMet');
    if (outlets.get(v.outlet).town !== territoryOf[v.bdm]) v.flags.push('territory');
    if (v.at === null || v.duration === null) v.flags.push('missing');
  }
}
