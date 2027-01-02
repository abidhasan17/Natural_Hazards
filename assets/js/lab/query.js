// A question to a table, as plain data: it can be saved, sent as a link, and asked again in Python or MATLAB with the same answer.
//
//   { data: "us-tornado", from: 1995, to: 2025, months: [4, 5, 6],
//     place: { in: ["Oklahoma", "Kansas"] } | { counties: [40109] } | { circle: [35.2, -97.4, 100] } | { polygon: [[lat, lon], ...] },
//     where: [{ column: "rating", min: 1, max: 3, empty: false }, { column: "speed_kind", in: ["measured gust"] }],
//     without: ["T3", "P3"] }
//
// Limits are included. from and to are years, or days as "2011-04-27". Year, month and hour are those of local standard time where
// the table knows the zone, else of the table's own clock. Cyclones are counted by season.

export const EARTH = 6371.0088;                      // mean radius, km
const DAY = 864e5, RAD = Math.PI / 180;

export function distance(lat, lon, a, o) {
  const p = Math.sin((a - lat) * RAD / 2), q = Math.sin((o - lon) * RAD / 2);
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(p * p + Math.cos(lat * RAD) * Math.cos(a * RAD) * q * q)));
}
/** Inside a ring of [lat, lon], by counting crossings. Lines between corners are straight in latitude and longitude. */
export function inside(ring, lat, lon) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, o] = ring[i], [b, p] = ring[j]; if (a > lat !== b > lat && lon < (p - o) * (lat - a) / (b - a) + o) yes = !yes; }
  return yes;
}
/** Area of such a ring on the sphere, km2. */
export function ringArea(ring) {
  let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[i][1] - ring[j][1]) * RAD * (2 + Math.sin(ring[i][0] * RAD) + Math.sin(ring[j][0] * RAD));
  return Math.abs(s) * EARTH * EARTH / 2;
}
export const circleArea = km => 2 * Math.PI * EARTH * EARTH * (1 - Math.cos(km / EARTH));

/** Columns a question needs, besides those of the drawing. */
export function columnsOf(info, q) {
  const has = n => info.columns.some(c => c.name === n), out = [info.time]; if (has("utc_offset_h")) out.push("utc_offset_h"); if (info.season) out.push(info.season); if (has("time_precision")) out.push("time_precision");
  if (q.place?.in) out.push(info.place); if (q.place?.counties) out.push(info.county); if (q.place?.circle || q.place?.polygon) out.push("lat", "lon");
  for (const w of q.where ?? []) out.push(w.column); if (q.without?.length) out.push("flags");
  return out;
}

/** Year, month (0 to 11) and hour of every row; month and hour are -1 where the date is not known that well. Kept with the table. */
export function calendar(T) {
  if (T.calendar) return T.calendar;
  const t = T.num(T.info.time), off = T.kept.get("utc_offset_h")?.v, known = T.kept.get("time_precision"), n = T.n, local = new Float64Array(n), year = new Int16Array(n), month = new Int8Array(n), hour = new Int8Array(n), d = new Date(0);
  const depth = known ? known.words.map(w => ({ year: 0, month: 1, day: 2 })[w] ?? 3) : null, season = T.info.season && T.num(T.info.season);
  for (let i = 0; i < n; i++) { local[i] = t[i] + (off ? off[i] * 36e5 : 0); d.setTime(local[i]); const k = depth ? depth[known.code[i]] : 3; year[i] = season ? season[i] : d.getUTCFullYear(); month[i] = k > 0 ? d.getUTCMonth() : -1; hour[i] = k > 2 ? d.getUTCHours() : -1; }
  return T.calendar = { local, year, month, hour };
}
const limit = (v, end) => typeof v === "string" ? Date.parse(v + "T00:00Z") + (end ? DAY - 1 : 0) : null;

/** Numbers of the rows that fit, in the order of the table. */
export function select(T, q) {
  const C = calendar(T), n = T.n, info = T.info, tests = [];
  const a = limit(q.from), b = limit(q.to, true), ya = a == null ? q.from ?? -1e9 : null, yb = b == null ? q.to ?? 1e9 : null;
  tests.push(i => (a == null ? C.year[i] >= ya : C.local[i] >= a) && (b == null ? C.year[i] <= yb : C.local[i] <= b));
  if (q.months?.length && q.months.length < 12) { const m = new Set(q.months.map(v => v - 1)); tests.push(i => m.has(C.month[i])); }
  const p = q.place ?? {}, oneOf = (name, list) => { const c = T.words(name), ok = new Set(list); if (c.text) return i => ok.has(c.text[i]); const yes = Uint8Array.from(c.words, w => ok.has(w)); return i => yes[c.code[i]]; };
  if (p.in) tests.push(oneOf(info.place, p.in));
  if (p.counties) { const f = T.num(info.county), ok = new Set(p.counties); tests.push(i => ok.has(f[i])); }
  if (p.circle) { const la = T.num("lat"), lo = T.num("lon"), [y, x, r] = p.circle, dy = r / 111 + 0.01; tests.push(i => Math.abs(la[i] - y) <= dy && distance(y, x, la[i], lo[i]) <= r); }
  if (p.polygon) { const la = T.num("lat"), lo = T.num("lon"), A = p.polygon.map(c => c[0]), s = Math.min(...A), e = Math.max(...A); tests.push(i => la[i] >= s && la[i] <= e && inside(p.polygon, la[i], lo[i])); }
  for (const w of q.where ?? []) {
    if (w.in) { tests.push(oneOf(w.column, w.in)); continue; }
    const v = T.num(w.column), lo = w.min ?? -Infinity, hi = w.max ?? Infinity; tests.push(i => v[i] !== v[i] ? !!w.empty : v[i] >= lo && v[i] <= hi);
  }
  if (q.without?.length) { const f = T.words("flags"), bad = new Set(q.without), no = w => w.split(" ").some(k => bad.has(k)); if (f.text) tests.push(i => !no(f.text[i])); else { const yes = Uint8Array.from(f.words, w => !no(w)); tests.push(i => yes[f.code[i]]); } }
  const out = new Uint32Array(n); let k = 0;
  rows: for (let i = 0; i < n; i++) { for (const t of tests) if (!t(i)) continue rows; out[k++] = i; }
  return out.slice(0, k);
}

/** The years a question covers, without those for which there is no record. */
export function years(info, q) {
  const y = v => typeof v === "string" ? +v.slice(0, 4) : v, a = Math.max(y(q.from) ?? -1e9, +info.first.slice(0, 4)), b = Math.min(y(q.to) ?? 1e9, +info.through.slice(0, 4)), out = [];
  for (let v = a; v <= b; v++) if (!info.gap || v < info.gap[0] || v > info.gap[1]) out.push(v);
  return out;
}

// --- links ------------------------------------------------------------------------------------------------------

/** A question as a short piece of an address, and back. Marks that addresses allow stand for the brackets and quotes of JSON. */
const MARK = { 22: "'", "2C": ",", "3A": ":", "5B": "(", "5D": ")", "7B": "*", "7D": "!", 20: "+" }, BACK = { "'": "%22", "(": "%5B", ")": "%5D", "*": "%7B", "!": "%7D", "+": "%20" };
export const pack = q => encodeURIComponent(JSON.stringify(q)).replace(/['()*!]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%(22|2C|3A|5B|5D|7B|7D|20)/g, (m, h) => MARK[h]);
export const unpack = s => JSON.parse(decodeURIComponent(s.replace(/['()*!+]/g, c => BACK[c])));
