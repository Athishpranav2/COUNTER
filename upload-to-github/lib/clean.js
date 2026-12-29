// Turns the messy source values into something usable. Pure functions only.

const TOWNS = {
  madras: 'Chennai', mdu: 'Madurai', cbe: 'Coimbatore', nellai: 'Tirunelveli',
  tanjore: 'Thanjavur', tiruppur: 'Tirupur', tiruchirappalli: 'Trichy',
};

export function town(raw) {
  const key = raw.trim().toLowerCase();
  return TOWNS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

// Indian mobile: ten digits starting 6-9, with an optional 91 in front.
export function phone(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Slashed dates are day first. Returns yyyy-mm-dd or null.
export function date(raw) {
  const s = raw.trim();
  let m;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if ((m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return `${m[3]}-${m[2]}-${m[1]}`;
  if ((m = s.match(/^(\d{2})-([A-Za-z]{3})-(\d{2})$/))) {
    const i = MONTHS.indexOf(m[2].toLowerCase());
    return i < 0 ? null : `20${m[3]}-${String(i + 1).padStart(2, '0')}-${m[1]}`;
  }
  return null;
}

// null = the master does not say. 0 = cash on delivery.
export function creditDays(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (s.toUpperCase() === 'COD') return 0;
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? null : n;
}

export function status(raw) {
  const s = raw.trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Blank';
}

export const nameKey = (raw) =>
  raw.toLowerCase().replace(/\s*-\s*branch\s*$/, '').replace(/\s+/g, ' ').trim();

export function metres(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lng - b.lng) * r) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(h)));
}

export const minutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  return m ? +m[1] * 60 + +m[2] : null;
};

export const daysBetween = (from, to) =>
  Math.round((Date.parse(to + 'T00:00Z') - Date.parse(from + 'T00:00Z')) / 864e5);

export const addDays = (d, n) =>
  new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);

// The supplied files are plain, but quoted fields are handled in case a real export is dropped in.
export function csv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
