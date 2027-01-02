// The drawings of the Research Workbench. Each takes numbers from analyse.js and gives back a Figure, for the screen or for paper.

import { Figure, wrap, widthOf } from "./figure.js";
import { shareInterval } from "./stats.js";

const say = (v, digits = 3) => v === 0 ? "0" : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : String(+v.toPrecision(digits));
/** A short name for large numbers on an axis: 2.5M */
const brief = v => { const a = Math.abs(v), [k, w] = a >= 1e9 ? [1e9, " B"] : a >= 1e6 ? [1e6, " M"] : a >= 1e4 ? [1e3, "k"] : [1, ""]; return (v / k).toLocaleString("en-US", { maximumSignificantDigits: 4 }) + w; };
export { say, brief, frame, grid, below, room, steps, most };

function steps(lo, hi, want = 5) {
  if (!(hi > lo)) hi = lo + 1; const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(m => m * p >= raw * 0.999) * p, out = [];
  for (let k = Math.ceil(lo / s - 1e-9); k * s <= hi + s * 1e-9; k++) out.push(+(k * s).toPrecision(12)); return out;
}
const decades = (lo, hi) => { const out = [], a = Math.floor(Math.log10(lo) + 1e-9), b = Math.ceil(Math.log10(hi) - 1e-9), all = b - a <= 2; for (let k = a; k <= b; k++) for (const m of all ? [1, 2, 5] : [1]) { const v = m * 10 ** k; if (v >= lo * 0.999 && v <= hi * 1.001) out.push(+v.toPrecision(6)); } return out; };

/** An axis: at(value) gives the place, ticks the marks. */
export function scale(lo, hi, a, b, log = false) {
  if (log) { const p = Math.log10(lo), q = Math.log10(hi); return { at: v => a + (Math.log10(v) - p) / (q - p || 1) * (b - a), ticks: decades(lo, hi), lo, hi, log }; }
  return { at: v => a + (v - lo) / (hi - lo || 1) * (b - a), ticks: steps(lo, hi), lo, hi };
}

/**
 * The frame of a figure. On paper it has a title above and the source below; on the screen the page says both.
 * Returns the figure and the box for the drawing.
 */
function frame({ w, h, theme = "screen", title, caption, legend, size = theme === "paper" ? 8.5 : 13, left = 46, x = "", y = "" }) {
  const F = new Figure(w, h, theme), L = size * 1.32; let top = size * 0.9;
  if (title) for (const t of wrap(title, size * 1.15, w - 8)) { F.text(t, 0, top + size * 0.35, { size: size * 1.15, bold: true }); top += L * 1.15; }
  if (legend?.length > 1) { let at = left; top += size * 0.5; for (const k of legend) { const wide = widthOf(k.name, size) + size * 2.6; if (at > left && at + wide > w) { at = left; top += L; } F.rect(at, top - size * 0.72, size * 0.85, size * 0.85, k.color).text(k.name, at + size * 1.2, top, { size }); at += wide; } top += L * 0.9; }
  const said = caption ? caption.flatMap(c => wrap(c, size * 0.86, w - 4)) : [], foot = said.length ? said.length * size * 1.16 + size * 0.8 : 0;
  if (y) { F.text(y, left, top + size * 0.25, { size, fill: F.ink.soft }); top += L; }
  const box = { l: left, t: top + size * 0.35, r: w - size * 0.9, b: h - foot - size * (x ? 3.1 : 1.8) };
  if (x) F.text(x, (box.l + box.r) / 2, box.b + size * 2.75, { size, anchor: "middle", fill: F.ink.soft });
  said.forEach((t, i) => F.text(t, 0, h - foot + size * 1.5 + i * size * 1.16, { size: size * 0.86, fill: F.ink.soft }));
  return { F, box, size };
}
function grid(F, box, size, Y, name = brief) {
  for (const v of Y.ticks) { const y = Y.at(v); F.line([[box.l, y], [box.r, y]], F.ink.grid, { alpha: v === Y.lo && !Y.log ? 0.6 : F.ink.gridAlpha }); F.text(name(v), box.l - size * 0.5, y + size * 0.34, { size, anchor: "end" }); }
}
function below(F, box, size, X, name = brief) { for (const v of X.ticks) { const x = X.at(v); const t = name(v), half = widthOf(t, size) / 2; F.line([[x, box.b], [x, box.b + size * 0.3]], F.ink.ink, { alpha: 0.6 }); F.text(t, Math.min(x, F.w - half - 1), box.b + size * 1.45, { size, anchor: "middle" }); } }
const room = (Y, size, name = brief) => Math.max(...Y.map(v => widthOf(name(v), size))) + size * 0.9;
const most = list => list.reduce((a, v) => v > a ? v : a, 0);

/** Columns for one selection, lines for two. d: [{ name, color, r: byYear(...) }] */
export function yearChart(d, o) {
  const size = o.theme === "paper" ? 8.5 : 13, r0 = d[0].r, all = r0.years, hi = (most(d.flatMap(s => s.r.value.filter(v => v === v))) || 1) * 1.05, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size), legend: d.length > 1 ? d : null });
  const Y = scale(0, hi, box.b, box.t), n = all.length, slot = (box.r - box.l) / n, x = i => box.l + i * slot, whole = v => r0.value.every(Number.isInteger) ? Y.ticks.filter(Number.isInteger) : v; Y.ticks = whole(Y.ticks); grid(F, box, size, Y);
  (o.breaks ?? []).forEach((b, k) => { const i = all.indexOf(b[0]); if (i > 0) F.line([[x(i), box.t], [x(i), box.b]], F.ink.ink, { dash: [2, 3], alpha: 0.55 }).text(String(k + 1), x(i) + size * 0.25, box.t + size * 0.6, { size: size * 0.9, fill: F.ink.soft }); });
  d.forEach(({ r, color, name }, k) => {
    const part = new Set(r.partial);
    if (d.length === 1) r.value.forEach((v, i) => { if (v > 0) F.rect(x(i) + Math.min(1, slot * 0.12), Y.at(v), slot - Math.min(2, slot * 0.24), box.b - Y.at(v), color, { alpha: part.has(all[i]) ? 0.4 : 1 }); });
    else { const p = r.value.map((v, i) => [x(r.years[i] - all[0]) + slot / 2, Y.at(v), v, part.has(r.years[i])]).filter(q => q[2] === q[2] && !q[3]); F.line(p, color, { width: size * 0.15 }); for (const q of p) F.dot(q[0], q[1], Math.min(size * 0.2, slot * 0.3), color); }
    if (o.mean !== false && r.used >= 5 && r.lo === r.lo) { const a = x(r.t[0] - all[0]), b = x(r.t.at(-1) - all[0]) + slot; F.rect(a, Y.at(r.hi), b - a, Math.max(0.5, Y.at(r.lo) - Y.at(r.hi)), d.length > 1 ? color : F.ink.ink, { alpha: 0.16 }).line([[a, Y.at(r.mean)], [b, Y.at(r.mean)]], d.length > 1 ? color : F.ink.ink, { width: size * 0.1 }); }
    if (o.trend && r.trend) { const q = r.trend, at = v => Y.at(Math.max(0, q.start + q.slope * v)); F.line([[x(r.t[0] - all[0]) + slot / 2, at(r.t[0])], [x(r.t.at(-1) - all[0]) + slot / 2, at(r.t.at(-1))]], d.length > 1 ? color : F.ink.b, { width: size * 0.16, dash: [size * 0.5, size * 0.3] }); }
  });
  const every = [1, 2, 5, 10, 20, 50, 100].find(s => s * slot >= widthOf("2000", size) * 1.35) ?? 200; all.forEach((y, i) => { if (y % every === 0) F.text(y, x(i) + slot / 2, box.b + size * 1.45, { size, anchor: "middle" }); });
  all.forEach((y, i) => F.spot(x(i), box.t, slot, box.b - box.t, [String(y), ...d.map(s => { const k = s.r.years.indexOf(y), v = s.r.value[k]; return `${d.length > 1 ? s.name + ": " : ""}${v === v && v !== undefined ? (o.name ?? say)(v) : "none"}${s.r.partial.includes(y) ? ", not the whole year" : ""}`; })]));
  return F;
}

/** Twelve groups of columns with their intervals. d: [{ name, color, r: byMonth(...) }] */
export function monthChart(d, o) {
  const size = o.theme === "paper" ? 8.5 : 13, names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], hi = (most(d.flatMap(s => s.r.months.flatMap(m => [m.mean, m.hi]).filter(v => v === v))) || 1) * 1.04, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size), legend: d.length > 1 ? d : null });
  const Y = scale(0, hi, box.b, box.t), slot = (box.r - box.l) / 12, wide = Math.min(size * 3, slot * 0.72) / d.length; grid(F, box, size, Y);
  names.forEach((m, i) => {
    F.text(slot < size * 2.4 ? m[0] : m, box.l + (i + 0.5) * slot, box.b + size * 1.45, { size, anchor: "middle" });
    d.forEach(({ r, color }, k) => { const q = r.months[i], a = box.l + (i + 0.5) * slot + (k - d.length / 2) * wide, mid = a + wide / 2; if (!q.asked || !(q.mean > 0)) return; F.rect(a + 1, Y.at(q.mean), wide - 2, box.b - Y.at(q.mean), color); if (q.lo === q.lo) { const e = Math.min(wide * 0.22, size * 0.3); F.line([[mid, Y.at(q.lo)], [mid, Y.at(q.hi)]], F.ink.ink, { width: size * 0.09 }).line([[mid - e, Y.at(q.hi)], [mid + e, Y.at(q.hi)]], F.ink.ink, { width: size * 0.09 }).line([[mid - e, Y.at(q.lo)], [mid + e, Y.at(q.lo)]], F.ink.ink, { width: size * 0.09 }); } });
    F.spot(box.l + i * slot, box.t, slot, box.b - box.t, [m, ...d.flatMap(s => { const q = s.r.months[i]; return q.asked ? [`${d.length > 1 ? s.name + ": " : ""}${say(q.mean)} a year${q.lo === q.lo ? ` (${say(q.lo)} to ${say(q.hi)})` : ""}`, `${q.count.toLocaleString("en-US")} in ${s.r.years} years`] : ["not asked for"]; })]);
  });
  return F;
}

/** Share of the events in each hour. d: [{ name, color, r: byHour(...) }] */
export function hourChart(d, o) {
  const size = o.theme === "paper" ? 8.5 : 13, share = d.map(s => s.r.hours.map(v => 100 * v / (s.r.known || 1))), hi = (most(share.flat()) || 1) * 1.05, pct = v => `${say(v)}%`, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size, pct), legend: d.length > 1 ? d : null });
  const Y = scale(0, hi, box.b, box.t), slot = (box.r - box.l) / 24, wide = (slot * 0.84) / d.length; grid(F, box, size, Y, pct);
  for (let h = 0; h < 24; h++) { share.forEach((s, k) => F.rect(box.l + h * slot + slot * 0.08 + k * wide, Y.at(s[h]), wide - (d.length > 1 ? 0.6 : 0), box.b - Y.at(s[h]), d[k].color)); F.spot(box.l + h * slot, box.t, slot, box.b - box.t, [`${h}:00 to ${h}:59`, ...d.map((s, k) => `${d.length > 1 ? s.name + ": " : ""}${share[k][h].toFixed(1)}%, ${s.r.hours[h].toLocaleString("en-US")}`)]); }
  for (let h = 0; h <= 24; h += box.r - box.l < size * 34 ? 6 : 3) F.text(h, box.l + h * slot, box.b + size * 1.45, { size, anchor: "middle" }); return F;
}

/** Histogram: share of the values in each class. d: [{ name, color, r: spread(...) }], all with the same limits. */
export function spreadChart(d, o) {
  const size = o.theme === "paper" ? 8.5 : 13, e = d[0].r.edges, share = d.map(s => s.r.counts.map(v => 100 * v / (s.r.n || 1))), hi = (most(share.flat()) || 1) * 1.05, pct = v => `${say(v)}%`, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size, pct), legend: d.length > 1 ? d : null });
  const Y = scale(0, hi, box.b, box.t); grid(F, box, size, Y, pct);
  const named = o.classes, n = e.length - 1, X = named ? null : scale(e[0], e[n], box.l, box.r, o.log), a = k => named ? box.l + k * (box.r - box.l) / n : X.at(e[k]), label = k => named ? named(k) : `${say(e[k])} to ${say(e[k + 1])}${o.unit ? " " + o.unit : ""}`;
  for (let k = 0; k < n; k++) {
    const l = a(k), w = a(k + 1) - l, gap = named ? Math.max(2, w * 0.14) : Math.min(1, w * 0.1);
    share.forEach((s, j) => { const one = (w - gap) / (named || d.length === 1 ? d.length : 1); if (d.length === 1 || named) F.rect(l + gap / 2 + j * one, Y.at(s[k]), one - (d.length > 1 ? 1 : 0), box.b - Y.at(s[k]), d[j].color); });
    if (named) F.text(named(k), l + w / 2, box.b + size * 1.45, { size, anchor: "middle" });
    F.spot(l, box.t, w, box.b - box.t, [label(k), ...d.map((s, j) => `${d.length > 1 ? s.name + ": " : ""}${share[j][k].toFixed(share[j][k] < 1 ? 2 : 1)}%, ${s.r.counts[k].toLocaleString("en-US")}`)]);
  }
  if (d.length > 1 && !named) share.forEach((s, j) => { const p = [[a(0), box.b]]; for (let k = 0; k < n; k++) p.push([a(k), Y.at(s[k])], [a(k + 1), Y.at(s[k])]); p.push([a(n), box.b]); F.area(p, d[j].color, { alpha: 0.18 }).line(p, d[j].color, { width: size * 0.15 }); });
  if (X) below(F, box, size, X); return F;
}

/** Share of the values that reach at least x, with its 95% interval at each x. */
export function curveChart(d, o) {
  const size = o.theme === "paper" ? 8.5 : 13, lo = Math.min(...d.map(s => s.r.sorted[0])), hi = most(d.map(s => s.r.sorted.at(-1))), biggest = most(d.map(s => s.r.n)), low = o.logy ? Math.max(0.5 / biggest, 1e-5) * 100 : 0, pct = v => `${say(v)}%`, { F, box } = frame({ ...o, size, left: widthOf(o.logy ? "0.001%" : "100%", size) + size * 0.9, legend: d.length > 1 ? d : null });
  const X = scale(lo, hi > lo ? hi : lo + 1, box.l, box.r, o.log), Y = scale(o.logy ? low : 0, 100, box.b, box.t, o.logy); grid(F, box, size, Y, pct); below(F, box, size, X);
  for (const { r, color } of d) {
    const s = r.sorted, n = s.length, p = [], every = Math.max(1, Math.floor(n / 1500)), y = v => Y.at(Math.max(low || 0, Math.min(100, 100 * v))); let last;
    for (let i = 0; i < n; i++) { if (s[i] === last || (i % every && n - i > 300 && !(i && s[i] !== s[i - 1] && n < 20000))) continue; last = s[i]; p.push([X.at(s[i]), (n - i) / n, ...shareInterval(n - i, n)]); }
    const stair = k => p.flatMap((q, i) => i ? [[q[0], y(p[i - 1][k])], [q[0], y(q[k])]] : [[q[0], y(q[k])]]);
    F.area([...stair(3), ...stair(2).reverse()], color, { alpha: 0.2 }).line(stair(1), color, { width: size * 0.15 });
  }
  const N = 48; for (let k = 0; k < N; k++) { const px = box.l + (k + 0.5) * (box.r - box.l) / N, f = (px - box.l) / (box.r - box.l), v = o.log ? 10 ** (Math.log10(X.lo) + f * (Math.log10(X.hi) - Math.log10(X.lo))) : X.lo + f * (X.hi - X.lo); F.spot(px - (box.r - box.l) / N / 2, box.t, (box.r - box.l) / N, box.b - box.t, [`${say(v)}${o.unit ? " " + o.unit : ""} or more`, ...d.map(s => { let a = 0, b = s.r.n; while (a < b) { const m = (a + b) >> 1; s.r.sorted[m] < v ? a = m + 1 : b = m; } const k = s.r.n - a, [lo, hi] = shareInterval(k, s.r.n); return `${d.length > 1 ? s.name + ": " : ""}${say(100 * k / s.r.n)}% (${say(100 * lo, 2)} to ${say(100 * hi, 2)}%)`; })]); }
  return F;
}

/** Two columns against each other: dots when they are few, else a raster; on top the median in each class with its interval. */
export function jointChart({ name, color, r }, o) {
  const size = o.theme === "paper" ? 8.5 : 13, min = v => v.reduce((a, b) => Math.min(a, b), Infinity), max = v => v.reduce((a, b) => Math.max(a, b), -Infinity), y0 = min(r.y), y1 = max(r.y), { F, box } = frame({ ...o, size, left: room(o.logy ? decades(y0, y1) : steps(y0, y1), size) });
  const pad = (a, b, log) => log ? [a / 1.15, b * 1.15] : [a - (b - a) * 0.03, b + (b - a) * 0.03], [xa, xb] = pad(min(r.x), max(r.x), o.logx), [ya, yb] = pad(y0, y1, o.logy), X = scale(xa, xb, box.l, box.r, o.logx), Y = scale(ya, yb, box.b, box.t, o.logy); if (o.classed) X.ticks = r.edges.filter(v => v >= min(r.x) && v <= max(r.x)); grid(F, box, size, Y); below(F, box, size, X, o.xname ?? brief);
  if (r.n <= 2500) for (let i = 0; i < r.n; i++) F.dot(X.at(r.x[i]), Y.at(r.y[i]), size * 0.19, color, { alpha: r.n > 600 ? 0.35 : 0.6 });
  else if (o.classed) {                                                 // one column of cells for each class
    const c = size * 0.5, wide = Math.min(size * 4, 0.55 * (box.r - box.l) / X.ticks.length); for (const v of X.ticks) { const n = new Map(); for (let i = 0; i < r.n; i++) if (r.x[i] === v) { const b = Math.floor((Y.at(r.y[i]) - box.t) / c); n.set(b, (n.get(b) ?? 0) + 1); } const top = Math.max(...n.values()); for (const [b, k] of n) { const w = Math.max(size * 0.12, wide * k / top); F.rect(X.at(v) - w / 2, box.t + b * c, w, c * 0.9, color, { alpha: 0.75 }); } }
  } else { const c = size * 0.62, nx = Math.ceil((box.r - box.l) / c), ny = Math.ceil((box.b - box.t) / c), n = new Uint32Array(nx * ny); for (let i = 0; i < r.n; i++) { const a = Math.min(nx - 1, Math.floor((X.at(r.x[i]) - box.l) / c)), b = Math.min(ny - 1, Math.floor((Y.at(r.y[i]) - box.t) / c)); n[b * nx + a]++; } const top = Math.log1p(most([...n])); for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) { const v = n[b * nx + a]; if (v) F.rect(box.l + a * c, box.t + b * c, c * 0.94, c * 0.94, color, { alpha: +(0.12 + 0.88 * Math.log1p(v) / top).toFixed(2) }); } }
  const M = (r.medians ?? []).filter(m => m.n >= 10), mid = m => X.at(m.to === Infinity || o.classed ? m.from : o.logx ? Math.sqrt(m.from * m.to) : (m.from + m.to) / 2); F.line(M.map(m => [mid(m), Y.at(m.median)]), F.ink.ink, { width: size * 0.14 });
  for (const m of M) { const x = mid(m); if (m.ci[0] === m.ci[0] && m.ci[1] === m.ci[1]) F.line([[x, Y.at(m.ci[0])], [x, Y.at(m.ci[1])]], F.ink.ink, { width: size * 0.12 }); F.dot(x, Y.at(m.median), size * 0.27, F.ink.ink, { stroke: F.ink.ground ?? "#0b1b18", width: size * 0.08 }); F.spot(x - size * 0.8, box.t, size * 1.6, box.b - box.t, [`${say(m.from)}${m.to === Infinity || o.classed ? "" : ` to ${say(m.to)}`}${o.xunit ? " " + o.xunit : ""}`, `median ${say(m.median)}${o.yunit ? " " + o.yunit : ""}`, m.ci[0] === m.ci[0] ? `95%: ${say(m.ci[0])} to ${say(m.ci[1])}` : "", `half of them ${say(m.low)} to ${say(m.high)}`, `${m.n.toLocaleString("en-US")} events`].filter(Boolean)); }
  return F;
}

/** Limits of the classes of a map: tidy numbers that split the positive cells evenly. */
export function mapClasses(values, n = 6) {
  const s = Float64Array.from(values.filter(v => v > 0)).sort(); if (!s.length) return [0, 1]; const tidy = v => { const p = 10 ** Math.floor(Math.log10(v)); return +([1, 1.5, 2, 3, 4, 5, 6, 8, 10].reduce((a, m) => Math.abs(m * p - v) < Math.abs(a - v) ? m * p : a, p)).toPrecision(3); };
  return [...new Set(Array.from({ length: n - 1 }, (_, k) => tidy(s[Math.floor((0.25 + 0.72 * (k + 0.5) / (n - 1)) * (s.length - 1))])))].sort((a, b) => a - b);
}
const mix = (a, b, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
/** One hue, from the ground of the page to full strength. */
export const ramp = (theme, color, n) => Array.from({ length: n }, (_, k) => { const t = (k + 1) / n; return theme === "paper" ? t < 0.72 ? mix("#ffffff", color, 0.16 + t * 1.16) : mix(color, "#0a1c33", (t - 0.72) * 1.9) : t < 0.66 ? mix("#15302c", color, 0.22 + t * 1.18) : mix(color, "#f2fbff", (t - 0.66) * 2.1); });

/** g: density(...); lines: rings in km on the same grid, for coasts and borders. mark: the outline of the place that was asked for. */
export function mapChart(g, { lines = [], mark = [], limits, unit = "", color, ...o }) {
  const size = o.theme === "paper" ? 8.5 : 13, { F, box } = frame({ ...o, size, left: 0, h: o.h }), wide = g.nx * g.cell, high = g.ny * g.cell, key = size * 2.9, k = Math.min((box.r - box.l) / wide, (box.b - box.t - key + size * 1.8) / high), ox = (box.l + box.r - wide * k) / 2, oy = box.t + high * k, X = x => ox + (x - g.x0) * k, Y = y => oy - (y - g.y0) * k, tone = ramp(o.theme, color ?? F.ink.a, limits.length + 1), inBox = ([x, y]) => x >= g.x0 && x <= g.x0 + wide && y >= g.y0 && y <= g.y0 + high;
  for (let b = 0; b < g.ny; b++) for (let a = 0; a < g.nx;) { const v = g.value[b * g.nx + a]; if (!(v > 0)) { a++; continue; } const c = limits.filter(l => v >= l).length; let e = a + 1; while (e < g.nx && g.value[b * g.nx + e] > 0 && limits.filter(l => g.value[b * g.nx + e] >= l).length === c) e++; F.rect(X(g.x0 + a * g.cell), Y(g.y0 + (b + 1) * g.cell), (e - a) * g.cell * k + 0.1, g.cell * k + (b ? 0.8 : 0), tone[c]); a = e; }
  for (const l of lines) { let run = []; for (const p of l) { if (inBox(p)) run.push([X(p[0]), Y(p[1])]); else { if (run.length > 1) F.line(run, F.ink.edge, { width: size * 0.055 }); run = []; } } if (run.length > 1) F.line(run, F.ink.edge, { width: size * 0.055 }); }
  for (const l of mark) F.line(l.map(([x, y]) => [X(x), Y(y)]), F.ink.ink, { width: size * 0.16 });
  const kw = Math.min(size * 4.6, (box.r - box.l) / (limits.length + 2)), kx = box.l, ky = oy + size * 1.1; tone.forEach((t, i) => F.rect(kx + i * kw, ky, kw - 1, size * 0.8, t)); limits.forEach((v, i) => F.text(say(v), kx + (i + 1) * kw - 0.5, ky + size * 1.95, { size, anchor: "middle" })); const beside = kx + tone.length * kw + size * 0.6, fits = beside + widthOf(unit, size) <= F.w; F.text(unit, fits ? beside : kx, ky + size * (fits ? 0.72 : 3.3), { size, fill: F.ink.soft });
  F.place = { X, Y, k, ox, oy }; return F;
}
