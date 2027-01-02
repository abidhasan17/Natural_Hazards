// What the Research Workbench computes from a selection. No drawing here. Twin: science/workbench.py.

import * as S from "./stats.js";
import { calendar, years, circleArea, ringArea } from "./query.js";

/** Units of wind for the eye. Limits of a question always stay in the unit of the table. */
export const WIND = { kt: 1, mph: 1.150779, "m/s": 0.514444, "km/h": 1.852 };
export const factor = (column, unit) => column.wind && unit && unit !== column.unit ? WIND[unit] / WIND[column.unit] : 1;

const pick = (v, rows, k = 1) => { const out = new Float64Array(rows.length); let n = 0; for (const i of rows) if (v[i] === v[i]) out[n++] = v[i] * k; return out.slice(0, n); };
/** Years that the question covers as a whole: not the running one, and not one that a date cuts. */
function whole(info, q, all) {
  const cut = v => typeof v === "string" ? +v.slice(0, 4) : null, a = q.from?.slice?.(5) === "01-01" ? null : cut(q.from), b = q.to?.slice?.(5) === "12-31" ? null : cut(q.to);
  return all.filter(y => y <= info.last && y !== a && y !== b);
}

/** One number for each year. measure: "count", or a column and how: { column, how: "sum" | "max" | "median" } */
export function byYear(T, rows, q, measure = "count", unit) {
  const C = calendar(T), all = years(T.info, q), at = new Map(all.map((y, i) => [y, i])), full = new Set(whole(T.info, q, all));
  let value = new Float64Array(all.length), have = new Float64Array(all.length);
  for (const i of rows) { const k = at.get(C.year[i]); if (k !== undefined) have[k]++; }
  if (measure === "count") value = Float64Array.from(have);
  else {
    const v = T.num(measure.column), f = factor(T.kind.get(measure.column), unit), box = all.map(() => []);
    for (const i of rows) { const k = at.get(C.year[i]); if (k !== undefined && v[i] === v[i]) box[k].push(v[i] * f); }
    value = Float64Array.from(box, b => measure.how === "sum" ? S.sum(b) : !b.length ? NaN : measure.how === "max" ? b.reduce((a, c) => Math.max(a, c), -Infinity) : S.quantile(S.sorted(b), 0.5)); have = Float64Array.from(box, b => b.length);
  }
  const use = all.map((y, i) => i).filter(i => full.has(all[i]) && value[i] === value[i]), x = use.map(i => value[i]), t = use.map(i => all[i]), out = { years: all, value: [...value], n: [...have], partial: all.filter(y => !full.has(y)), used: t.length, total: rows.length };
  if (x.length) { out.mean = S.mean(x); [out.lo, out.hi] = S.yearInterval(x); }
  if (measure === "count" && x.length) { const k = S.sum(x); out.poisson = S.poissonInterval(k).map(v => v / x.length); out.dispersion = S.dispersion(x); }
  if (x.length >= 10) out.trend = S.trend(t, x);
  out.x = x; out.t = t; return out;
}

/** Mean number in each month of a year, with an interval from whole years drawn again. */
export function byMonth(T, rows, q) {
  const C = calendar(T), all = whole(T.info, q, years(T.info, q)), at = new Map(all.map((y, i) => [y, i])), n = all.length, grid = Array.from({ length: 12 }, () => new Float64Array(n)); let unknown = 0;
  // A season of the southern hemisphere spans two years, so months are counted in the year of the date, not of the season.
  for (const i of rows) { const y = T.info.season ? new Date(C.local[i]).getUTCFullYear() : C.year[i], k = at.get(y); if (k === undefined) continue; C.month[i] < 0 ? unknown++ : grid[C.month[i]][k]++; }
  const draws = n >= 5 ? S.resample(n) : null, ask = new Set(q.months?.length ? q.months : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  return { years: n, unknown, months: grid.map((x, m) => { const [lo, hi] = draws ? S.yearInterval(x, { draws }) : [NaN, NaN]; return { asked: ask.has(m + 1), count: S.sum(x), mean: n ? S.mean(x) : NaN, lo, hi }; }) };
}

/** Number in each hour. clock "standard": local standard time; "sun": 12 is when the sun is highest, from the longitude alone. */
export function byHour(T, rows, clock = "standard") {
  const C = calendar(T), t = T.num(T.info.time), lo = clock === "sun" ? T.num("lon") : null, n = new Float64Array(24); let unknown = 0;
  for (const i of rows) { if (C.hour[i] < 0 || (lo && lo[i] !== lo[i])) { unknown++; continue; } n[lo ? Math.floor((((t[i] / 36e5 + lo[i] / 15) % 24) + 24) % 24) : C.hour[i]]++; }
  return { hours: [...n], known: S.sum(n), unknown };
}

const STEP = [1, 2, 2.5, 5, 10];
/** Limits of classes: tidy steps from the lowest to the highest, or a third of a decade each on a logarithmic axis. */
export function classes(sorted, { log = false, step, whole = false } = {}) {
  const lo = sorted[0], hi = sorted[sorted.length - 1];
  if (log) { const per = step ?? 5, a = Math.floor(Math.log10(lo) * per + 1e-9), b = Math.ceil(Math.log10(hi) * per - 1e-9), e = []; for (let k = a; k <= Math.max(b, a + 1); k++) e.push(+(10 ** (k / per)).toPrecision(6)); return e; }
  if (!step) { const wide = Math.max(S.quantile(sorted, 0.995) - S.quantile(sorted, 0.005), whole ? 1 : 1e-9) / 24, p = 10 ** Math.floor(Math.log10(wide)); step = STEP.find(m => m * p >= wide * 0.999) * p; if (whole) step = Math.max(1, Math.round(step)); }
  const e = [], a = Math.floor(lo / step + 1e-9), b = Math.ceil(hi / step - 1e-9); for (let k = a; k <= Math.max(b, a + 1); k++) e.push(+(k * step).toPrecision(10)); return e;
}
export const SHARES = [0.05, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99];
/** Histogram, quantiles with intervals, and the values in order for the curve. Zeros have no place on a logarithmic axis and are counted apart. */
export function spread(T, rows, column, { log = false, step, unit, edges } = {}) {
  const c = T.kind.get(column), x = S.sorted(pick(T.num(column), rows, factor(c, unit))), zero = log ? x.filter(v => v <= 0).length : 0, s = log ? x.slice(zero) : x, out = { n: s.length, zero, empty: rows.length - x.length, sorted: s };
  if (!s.length) return { ...out, edges: [], counts: [], quantiles: [] };
  let same = true; for (let i = 0; i < s.length && same; i += Math.ceil(s.length / 500)) same = Number.isInteger(s[i]);
  out.edges = edges ?? (c.classes ? c.classes.map(Number).concat(Infinity) : classes(s, { log, step, whole: same }));
  out.counts = [...S.histogram(s, out.edges)]; out.mean = S.mean(s); out.sd = s.length > 1 ? Math.sqrt(S.variance(s)) : NaN;
  out.quantiles = SHARES.map(p => ({ p, v: S.quantile(s, p), ci: S.quantileInterval(s, p) })); return out;
}

/** Two columns against each other: rank correlation, and the median of the second in classes of the first. */
export function joint(T, rows, cx, cy, { logx = false, logy = false, unit } = {}) {
  const a = T.num(cx), b = T.num(cy), kx = factor(T.kind.get(cx), unit), ky = factor(T.kind.get(cy), unit), x = [], y = [], at = [];
  for (const i of rows) { const u = a[i] * kx, v = b[i] * ky; if (u === u && v === v && (!logx || u > 0) && (!logy || v > 0)) { x.push(u); y.push(v); at.push(i); } }
  const out = { n: x.length, left: rows.length - x.length, x, y, rows: at }; if (x.length < 10) return out;
  out.rank = S.spearman(x, y); const sx = S.sorted(x), list = T.kind.get(cx).classes, same = sx.every(Number.isInteger), e = list ? [...list.map(Number), Infinity] : classes(sx, { log: logx, step: logx ? 3 : undefined, whole: same });
  const box = Array.from({ length: e.length - 1 }, () => []); for (let i = 0; i < x.length; i++) { let k = e.length - 2; while (k > 0 && x[i] < e[k]) k--; box[k].push(y[i]); }
  out.edges = e; out.medians = box.map((v, k) => { const s = S.sorted(v); return { from: e[k], to: e[k + 1], n: s.length, median: S.quantile(s, 0.5), ci: s.length ? S.quantileInterval(s, 0.5) : [NaN, NaN], low: S.quantile(s, 0.25), high: S.quantile(s, 0.75) }; }); return out;
}

// --- map ------------------------------------------------------------------------------------------------------------

const RAD = Math.PI / 180, R = 6371.0088;
/** Albers' equal-area cone: every cell of the grid stands for the same area on the ground. */
export function albers(p1, p2, lat0, lon0) {
  const n = (Math.sin(p1 * RAD) + Math.sin(p2 * RAD)) / 2, c = Math.cos(p1 * RAD) ** 2 + 2 * n * Math.sin(p1 * RAD), r0 = R * Math.sqrt(c - 2 * n * Math.sin(lat0 * RAD)) / n;
  return (lat, lon) => { const r = R * Math.sqrt(c - 2 * n * Math.sin(lat * RAD)) / n, a = n * (((lon - lon0 + 540) % 360 + 360) % 360 - 180) * RAD; return [r * Math.sin(a), r0 - r * Math.cos(a)]; };
}
/** Equal-area cylinder, true to scale at 35 degrees, for the world. */
export const cylinder = (lat, lon) => [R * lon * RAD * Math.cos(35 * RAD), R * Math.sin(lat * RAD) / Math.cos(35 * RAD)];
const GRIDS = { "United States": { project: albers(29.5, 45.5, 37.5, -96), x0: -2400, y0: -1440, nx: 120, ny: 75, cell: 40, land: true }, Canada: { project: albers(50, 70, 55, -95), x0: -2800, y0: -1600, nx: 140, ny: 90, cell: 40 }, World: { project: cylinder, x0: -16400, y0: -7800, nx: 164, ny: 78, cell: 200 } };
export const gridOf = region => GRIDS[region] ?? GRIDS.World;

/** Smooths with a Gaussian of sigma cells, in both directions; what would fall outside the grid is lost, and the land grid loses the same. */
function blur(v, nx, ny, sigma) {
  if (!sigma) return v; const r = Math.ceil(3 * sigma), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), a = new Float64Array(v.length), b = new Float64Array(v.length), t = S.sum(k);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let i = -r; i <= r; i++) if (x + i >= 0 && x + i < nx) s += k[i + r] * v[y * nx + x + i]; a[y * nx + x] = s / t; }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let i = -r; i <= r; i++) if (y + i >= 0 && y + i < ny) s += k[i + r] * a[(y + i) * nx + x]; b[y * nx + x] = s / t; }
  return b;
}
/** Events per 10,000 km2 and year on a grid of equal cells. land: share of land in each cell; the coast and the border then do not look emptier than they are. */
export function density(T, rows, q, { smooth = 1.5, land } = {}) {
  const g = gridOf(T.info.region), la = T.num("lat"), lo = T.num("lon"), n = new Float64Array(g.nx * g.ny), span = whole(T.info, q, years(T.info, q)), ok = new Set(span), C = calendar(T); let used = 0, off = 0, without = 0;
  for (const i of rows) { if (!ok.has(C.year[i])) continue; if (la[i] !== la[i]) { without++; continue; } const [x, y] = g.project(la[i], lo[i]), a = Math.floor((x - g.x0) / g.cell), b = Math.floor((y - g.y0) / g.cell); if (a < 0 || b < 0 || a >= g.nx || b >= g.ny || (land && !land[b * g.nx + a])) { off++; continue; } n[b * g.nx + a]++; used++; }
  const s = blur(n, g.nx, g.ny, smooth), w = land ? blur(land, g.nx, g.ny, smooth) : null, per = 1e4 / (g.cell * g.cell) / span.length;
  return { ...g, value: Float64Array.from(s, (v, i) => land ? land[i] >= 0.1 ? v / w[i] * per : NaN : v * per), used, off, without, years: span.length, smooth };
}

/** Area of a place in km2, where it is known. */
export function areaOf(place, places) {
  if (!place) return null; if (place.circle) return circleArea(place.circle[2]); if (place.polygon) return ringArea(place.polygon); if (!places) return null;
  const c = places.counties; if (place.counties) { const s = new Set(place.counties); return c.filter(r => s.has(r[0])).reduce((a, r) => a + r[3], 0) || null; }
  const s = new Set(place.in ?? []); return c.filter(r => s.has(r[2])).reduce((a, r) => a + r[3], 0) || null;
}
