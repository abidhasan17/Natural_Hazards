// Do two hazards come together more often than by chance? Plain functions, so that tests can run them. Twins: science/compound.py, science/together.py.
//
// A case is a county and a day with hazard A. Seen: how many cases have B in the same county from `first` to `last` days after that day.
// Usual: how many would have, by the same county and calendar day in the other years. Their ratio says how much more often than place
// and season alone would bring them together. The interval draws whole years again, because storms come in clusters.

import { resample, quantile } from "./stats.js";

const DAY = 864e5, leap = y => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0), START = Date.UTC(1996, 0, 1) / DAY;
/** Day number of 1 January of each year, and the calendar day (0 to 364, 29 February counted as the 28th) and year of each day. */
export function calendar(first, last) {
  const jan = [], n = Date.UTC(last + 1, 0, 1) / DAY - START, year = new Uint8Array(n), day = new Uint16Array(n); for (let y = first; y <= last; y++) { const a = Date.UTC(y, 0, 1) / DAY - START, len = leap(y) ? 366 : 365; jan.push(a); for (let k = 0; k < len; k++) { year[a + k] = y - first; day[a + k] = leap(y) && k > 58 ? k - 1 : k; } }
  return { first, last, jan, year, day, days: n, spot: (y, k) => jan[y] + (leap(first + y) && k > 58 ? k + 1 : k) };
}
/** rows sorted by county and day: fips, day (since 1996-01-01), hazards (bits). Gives the place of each row and one bitmap of days for each hazard, made when needed. */
export function index(fips, day, hazards, cal) {
  const codes = [], place = new Uint16Array(fips.length); for (let i = 0, c = -1; i < fips.length; i++) { if (i === 0 || fips[i] !== fips[i - 1]) { codes.push(fips[i]); c++; } place[i] = c; }
  const wide = Math.ceil(cal.days / 32) + 1, maps = new Map(); return { codes, place, day, hazards, cal, wide, map(b) { if (!maps.has(b)) { const m = new Uint32Array(codes.length * wide); for (let i = 0; i < day.length; i++) if (hazards[i] >> b & 1) m[place[i] * wide + (day[i] >> 5)] |= 1 << (day[i] & 31); maps.set(b, m); } return maps.get(b); } };
}
/** Is a bit set from day a to day b, both included? */
function any(m, at, a, b) { const i = a >> 5, j = b >> 5; if (i === j) return (m[at + i] >>> (a & 31) & (b - a === 31 ? -1 : (1 << (b - a + 1)) - 1)) !== 0; if (m[at + i] >>> (a & 31)) return true; for (let k = i + 1; k < j; k++) if (m[at + k]) return true; return (m[at + j] & ((b & 31) === 31 ? -1 : (1 << ((b & 31) + 1)) - 1)) !== 0; }

/** q: { a, b: numbers of hazards, first, last: days, from, to: years, months: [1..12] or none, where(fips) or none } */
export function together(D, q) {
  const { cal, wide } = D, m = D.map(q.b), y0 = (q.from ?? cal.first) - cal.first, y1 = (q.to ?? cal.last) - cal.first, Y = y1 - y0 + 1, others = Y - 1, seen = new Float64Array(Y), usual = new Float64Array(Y), n = new Float64Array(Y), month = { seen: new Float64Array(12), usual: new Float64Array(12), n: new Float64Array(12) }, hits = [], by = new Map(), end = cal.days - 1, ok = q.where ? D.codes.map(q.where) : null, months = q.months?.length ? new Set(q.months) : null;
  const look = (p, d) => { const a = Math.max(0, d + q.first), b = Math.min(end, d + q.last); return b >= a && any(m, p * wide, a, b); }, monthOf = new Uint8Array(365); for (let k = 0; k < 365; k++) monthOf[k] = new Date(Date.UTC(2001, 0, 1 + k)).getUTCMonth();
  for (let i = 0; i < D.day.length; i++) {
    if (!(D.hazards[i] >> q.a & 1)) continue; const d = D.day[i], y = cal.year[d] - y0; if (y < 0 || y >= Y) continue; const p = D.place[i], k = cal.day[d], mo = monthOf[k]; if ((ok && !ok[p]) || (months && !months.has(mo + 1))) continue; let c = 0; for (let z = 0; z < Y; z++) if (z !== y && look(p, cal.spot(z + y0, k))) c++;
    const s = look(p, d), u = others > 0 ? c / others : 0; n[y]++; month.n[mo]++; usual[y] += u; month.usual[mo] += u; if (s) { seen[y]++; month.seen[mo]++; hits.push(i); by.set(p, (by.get(p) ?? 0) + 1); }
  }
  const sum = v => v.reduce((a, b) => a + b, 0), S = sum(seen), U = sum(usual), N = sum(n); let lo = NaN, hi = NaN; if (Y >= 5 && U > 0) { const pick = resample(Y, 2000), r = []; for (let k = 0; k < 2000; k++) { let a = 0, b = 0; for (let j = 0; j < Y; j++) { const z = pick[k * Y + j]; a += seen[z]; b += usual[z]; } if (b > 0) r.push(a / b); } const s = Float64Array.from(r).sort(); lo = quantile(s, 0.025); hi = quantile(s, 0.975); }
  return { n: N, seen: S, usual: U, ratio: U > 0 ? S / U : NaN, lo, hi, years: Array.from({ length: Y }, (_, k) => ({ year: k + y0 + cal.first, n: n[k], seen: seen[k], usual: usual[k] })), months: Array.from({ length: 12 }, (_, k) => ({ n: month.n[k], seen: month.seen[k], usual: month.usual[k] })), hits, by: new Map([...by].map(([p, v]) => [D.codes[p], v])) };
}
export const dateOf = d => new Date((START + d) * DAY).toISOString().slice(0, 10);
