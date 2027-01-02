// Drawings of the wind engineering page. Like charts.js: numbers in, a Figure out, for the screen or for paper.

import { INK, widthOf } from "./figure.js";
import { frame, grid, below, room, steps, most, scale, say, brief, ramp } from "./charts.js";

const sizeOf = o => o.theme === "paper" ? 8.5 : 13, tone = (o, k) => INK[o.theme ?? "screen"]["abc"[k]], clip = (v, a, b) => Math.max(a, Math.min(b, v));
/** Kinds of storm in fixed order and fixed color: blue, orange, green. */
export const STORMS = ["large-scale", "thunderstorm", "tropical cyclone"];
const keyOf = (o, kinds) => kinds.map(k => ({ name: STORMS[k], color: tone(o, k) }));

/** Strongest gust of each year, colored by the kind of storm. rows: [{ year, v, kind, lines }] */
export function maximaChart(rows, o) {
  const size = sizeOf(o), all = [], hi = most(rows.map(r => r.v)) * 1.05, kinds = [0, 1, 2].filter(k => rows.some(r => r.kind === k)), { F, box } = frame({ ...o, size, left: room(steps(0, hi), size), legend: keyOf(o, kinds) }), by = new Map(rows.map(r => [r.year, r]));
  for (let y = o.first; y <= o.last; y++) all.push(y); const Y = scale(0, hi, box.b, box.t), slot = (box.r - box.l) / all.length; grid(F, box, size, Y);
  all.forEach((y, i) => { const r = by.get(y), x = box.l + i * slot; if (r) F.rect(x + Math.min(1, slot * 0.1), Y.at(r.v), slot - Math.min(2, slot * 0.2), box.b - Y.at(r.v), tone(o, r.kind)); F.spot(x, box.t, slot, box.b - box.t, r ? [String(y), ...r.lines] : [String(y), "not a complete year"]); });
  const every = [1, 2, 5, 10].find(s => s * slot >= widthOf("2000", size) * 1.35) ?? 20; all.forEach((y, i) => { if (y % every === 0) F.text(y, box.l + (i + 0.5) * slot, box.b + size * 1.45, { size, anchor: "middle" }); }); return F;
}

const gumbel = T => -Math.log(-Math.log(1 - 1 / T));
/** Return levels on Gumbel paper: a Gumbel distribution is a straight line. o: { curve: [{ T, v, lo, hi }], points: [{ T, v, kind, lines }], single: [{ kind, curve }], ticks } */
export function returnChart(o) {
  const size = sizeOf(o), vals = [...o.curve.flatMap(c => [c.lo, c.hi, c.v]), ...o.points.map(p => p.v)].filter(Number.isFinite), lo = vals.reduce((a, v) => Math.min(a, v), Infinity), hi = most(vals), kinds = [0, 1, 2].filter(k => o.points.some(p => p.kind === k));
  const pad = (hi - lo) * 0.06, { F, box } = frame({ ...o, size, left: room(steps(lo - pad, hi + pad), size), legend: keyOf(o, kinds) }), Y = scale(lo - pad, hi + pad, box.b, box.t), g0 = gumbel(Math.min(1.05, ...o.points.map(p => p.T))), g1 = gumbel(o.curve.at(-1).T), X = T => box.l + (gumbel(T) - g0) / (g1 - g0) * (box.r - box.l);
  grid(F, box, size, Y); for (const T of o.ticks) { F.line([[X(T), box.b], [X(T), box.t]], F.ink.grid, { alpha: F.ink.gridAlpha }); F.text(T.toLocaleString("en-US"), Math.min(X(T), F.w - widthOf(T.toLocaleString("en-US"), size) / 2 - 1), box.b + size * 1.45, { size, anchor: "middle" }); }
  const c = o.curve.filter(q => Number.isFinite(q.v) && X(q.T) >= box.l), b = c.filter(q => Number.isFinite(q.lo) && Number.isFinite(q.hi)); if (b.length > 1) F.area([...b.map(q => [X(q.T), Y.at(q.hi)]), ...b.toReversed().map(q => [X(q.T), Y.at(q.lo)])], F.ink.ink, { alpha: 0.15 });
  for (const s of o.single ?? []) { const p = s.curve.filter(q => q.v === q.v && q.v >= Y.lo && X(q.T) >= box.l).map(q => [X(q.T), Y.at(q.v)]); F.line(p, tone(o, s.kind), { width: size * 0.13, dash: [size * 0.4, size * 0.28] }); }
  F.line(c.map(q => [X(q.T), Y.at(q.v)]), F.ink.ink, { width: size * 0.17 });
  const N = 40; for (let i = 0; i < N; i++) { const a = box.l + i * (box.r - box.l) / N, mid = a + (box.r - box.l) / N / 2, q = c.reduce((m, q) => Math.abs(X(q.T) - mid) < Math.abs(X(m.T) - mid) ? q : m, c[0]); if (q) F.spot(a, box.t, (box.r - box.l) / N, box.b - box.t, [`Once in ${say(q.T)} years`, `${say(q.v)} ${o.unit}`, q.lo === q.lo && q.hi === q.hi ? `95%: ${say(q.lo)} to ${say(q.hi)}` : "no interval"]); }
  for (const p of o.points) { F.dot(X(p.T), Y.at(p.v), size * 0.3, tone(o, p.kind), { stroke: F.ink.ground ?? "#0b1b18", width: size * 0.07 }); F.spot(X(p.T) - size * 0.45, Y.at(p.v) - size * 0.45, size * 0.9, size * 0.9, p.lines); } return F;
}

/**
 * Ranges side by side: box from the lower to the upper quarter, line to 5% and 95%, tick at the middle. rows: [{ label, color: 0-2 | null, q: [5 marks], text }]
 * A mark that is null lies beyond the end of the axis and is drawn as an arrow. Rows with the same label stand together and share it.
 */
export function boxChart(rows, o) {
  const size = sizeOf(o), left = Math.max(...rows.map(r => widthOf(r.label, size))) + size * 1.1, { F, box } = frame({ ...o, size, left: Math.min(left, o.w * 0.44) }), known = rows.flatMap(r => r.q).filter(v => v != null), lo = o.lo ?? Math.min(...known), hi = o.hi ?? most(known), X = scale(lo, hi, box.l, box.r - (rows.some(r => r.q.includes(null)) ? size * 1.4 : 0), o.log), set = rows.reduce((a, r, i) => [...a, i && r.label !== rows[i - 1].label ? a.at(-1) + 1 : a.at(-1) ?? 0], []), many = new Set(rows.map(r => r.label)).size < rows.length, slot = (box.b - box.t) / (rows.length + (many ? set.at(-1) * 0.7 : 0)), name = o.name ?? brief; if (o.marks) X.ticks = o.marks;
  for (const v of X.ticks) { F.line([[X.at(v), box.t], [X.at(v), box.b]], F.ink.grid, { alpha: F.ink.gridAlpha }); F.text(name(v), clip(X.at(v), 0, F.w - widthOf(name(v), size) / 2 - 1), box.b + size * 1.45, { size, anchor: "middle" }); }
  rows.forEach((r, i) => {
    const y = box.t + (i + 0.5 + (many ? set[i] * 0.7 : 0)) * slot, h = Math.min(slot * 0.56, size * 1.25), end = box.r, at = v => v == null ? end : clip(X.at(Math.max(v, lo)), box.l, end), [a, b, m, c, d] = r.q, color = r.color == null ? F.ink.soft : tone(o, r.color);
    const same = set.filter(v => v === set[i]).length, first = set.indexOf(set[i]); if (i === first) F.text(r.label, box.l - size * 0.7, y + (same - 1) / 2 * slot + size * 0.35, { size, anchor: "end" });
    F.line([[at(a), y], [at(d), y]], color, { width: size * 0.13 }); if (b != null) F.rect(at(b), y - h / 2, Math.max(1, at(c) - at(b)), h, color, { alpha: 0.9 });
    if (d == null) F.area([[end, y - size * 0.42], [end + size * 0.75, y], [end, y + size * 0.42]], color); else F.line([[at(d), y - h * 0.3], [at(d), y + h * 0.3]], color, { width: size * 0.13 }); if (a != null) F.line([[at(a), y - h * 0.3], [at(a), y + h * 0.3]], color, { width: size * 0.13 });
    if (m != null) F.rect(at(m) - size * 0.11, y - h / 2 - size * 0.18, size * 0.22, h + size * 0.36, F.ink.ink);
    F.spot(0, y - slot / 2, F.w, slot, [r.who ? `${r.label}: ${r.who}` : r.label, ...r.lines]);
  }); return F;
}

/** Values with their intervals, one below the other. rows: [{ label, v, lo, hi, color, lines }] */
export function pointChart(rows, o) {
  const size = sizeOf(o), left = Math.max(...rows.map(r => widthOf(r.label, size))) + size * 1.1, { F, box } = frame({ ...o, size, left: Math.min(left, o.w * 0.5) }), v = rows.flatMap(r => [r.v, r.lo, r.hi]).filter(Number.isFinite), lo = Math.min(...v), hi = most(v), X = scale(lo - (hi - lo) * 0.05, hi + (hi - lo) * 0.05, box.l, box.r), slot = (box.b - box.t) / rows.length;
  for (const t of X.ticks) { F.line([[X.at(t), box.t], [X.at(t), box.b]], F.ink.grid, { alpha: F.ink.gridAlpha }); F.text(brief(t), Math.min(X.at(t), F.w - widthOf(brief(t), size) / 2 - 1), box.b + size * 1.45, { size, anchor: "middle" }); }
  rows.forEach((r, i) => { const y = box.t + (i + 0.5) * slot, color = r.color == null ? F.ink.ink : tone(o, r.color); F.text(r.label, box.l - size * 0.7, y + size * 0.35, { size, anchor: "end", bold: r.now }); if (r.lo === r.lo && r.hi === r.hi) F.line([[X.at(r.lo), y], [X.at(r.hi), y]], color, { width: size * 0.16 }); if (r.v === r.v) F.dot(X.at(r.v), y, size * (r.now ? 0.42 : 0.32), r.now ? F.ink.b : color, { stroke: F.ink.ground ?? "#0b1b18", width: size * 0.08 }); F.spot(0, y - slot / 2, F.w, slot, [r.label, ...r.lines]); }); return F;
}

/** A wind rose. part: [36][classes] hours or days; names: the classes in words; whole: the number that is 100%. */
export function roseChart(part, o) {
  const size = sizeOf(o), { F, box } = frame({ ...o, size, left: 0 }), n = part[0].length, sum = part.map(r => r.reduce((a, b) => a + b, 0)), top = most(sum) / o.whole * 100 || 1, rings = steps(0, top, 4).filter(v => v > 0), limit = Math.max(top, rings.at(-1) ?? 1), rows = Math.ceil(n / Math.max(1, Math.floor((box.r - box.l) / (size * 7)))), key = size * (1.5 * rows + 1.6), R = Math.min((box.r - box.l) / 2 - size * 1.4, (box.b + size * 1.6 - box.t - key) / 2 - size * 1.5), cx = (box.l + box.r) / 2, cy = box.t + R + size * 1.5;
  const at = (r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)], shade = o.color == null ? ramp(o.theme, INK[o.theme].a, n) : ramp(o.theme, tone(o, o.color), n), wide = 360 / part.length;
  for (const v of rings) F.line(Array.from({ length: 91 }, (_, i) => at(R * v / limit, i * 4)), F.ink.grid, { alpha: F.ink.gridAlpha * 1.5 }); for (let d = 0; d < 360; d += 45) F.line([at(0, d), at(R, d)], F.ink.grid, { alpha: F.ink.gridAlpha }); ["N", "E", "S", "W"].forEach((t, k) => { const [x, y] = at(R + size * 0.85, k * 90); F.text(t, x, y + size * 0.35, { size, anchor: "middle", bold: true }); });
  part.forEach((r, k) => { let from = 0; const a = k * wide - wide * 0.46, b = k * wide + wide * 0.46, arc = (q, back) => { const p = Array.from({ length: 5 }, (_, i) => at(q, a + (b - a) * i / 4)); return back ? p.reverse() : p; }; r.forEach((v, c) => { if (!v) return; const to = from + v / o.whole * 100; F.area([...arc(R * to / limit), ...(from ? arc(R * from / limit, true) : [[cx, cy]])], shade[c]); from = to; }); });
  for (const v of rings) { const [x, y] = at(R * v / limit, 22.5); F.text(`${say(v)}%`, x + 2, y, { size: size * 0.86, fill: F.ink.soft }); }
  const each = Math.ceil(n / rows), kw = (box.r - box.l) / each; o.names.forEach((t, c) => { const x = box.l + (c % each) * kw, y = cy + R + size * (3.1 + 1.5 * Math.floor(c / each)); F.rect(x, y - size * 0.72, size * 0.85, size * 0.85, shade[c]).text(t, x + size * 1.15, y, { size: size * 0.92 }); });
  for (let k = 0; k < part.length; k++) { const [x, y] = at(R * 0.68, k * wide), e = Math.max(size, R * 0.1); F.spot(x - e, y - e, 2 * e, 2 * e, [`From ${compass(k * wide)} (${k * wide || 360}\u00b0)`, `${(100 * sum[k] / o.whole).toFixed(1)}% of ${o.what}`, ...part[k].map((v, c) => v ? `${o.names[c]}: ${(100 * v / o.whole).toFixed(v / o.whole < 0.001 ? 2 : 1)}%` : "").filter(Boolean)]); } return F;
}
const POINTS = ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast", "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest"]; export const compass = d => POINTS[Math.round(d / 22.5) % 16];

/** Hours at each speed, with a Weibull distribution over them. bars: [{ from, to, v }] shares in percent; line: [[x, share of a bar]] */
export function speedChart(bars, line, o) {
  const size = sizeOf(o), hi = Math.max(most(bars.map(b => b.v)), most(line.map(p => p[1]))) * 1.06, pct = v => `${say(v)}%`, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size, pct) }), X = scale(0, bars.at(-1).to, box.l, box.r), Y = scale(0, hi, box.b, box.t); grid(F, box, size, Y, pct); below(F, box, size, X);
  for (const b of bars) { const w = X.at(b.to) - X.at(b.from); F.rect(X.at(b.from) + w * 0.06, Y.at(b.v), w * 0.88, box.b - Y.at(b.v), F.ink.a); F.spot(X.at(b.from), box.t, w, box.b - box.t, b.lines); } F.line(line.map(([x, y]) => [X.at(x), Y.at(y)]), F.ink.b, { width: size * 0.17 }); return F;
}

/** Months against hours. table: [12][24] */
export function clockChart(table, o) {
  const size = sizeOf(o), names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], { F, box } = frame({ ...o, size, left: widthOf("May", size) + size }), key = size * 2.9, cw = (box.r - box.l) / 24, ch = (box.b - box.t - key) / 12, all = table.flat(), lo = Math.min(...all), hi = most(all), n = 6, limits = Array.from({ length: n - 1 }, (_, k) => +(lo + (hi - lo) * (k + 1) / n).toPrecision(2)), shade = ramp(o.theme, F.ink.a, n);
  table.forEach((r, m) => { F.text(names[m], box.l - size * 0.5, box.t + (m + 0.5) * ch + size * 0.35, { size, anchor: "end" }); r.forEach((v, h) => { F.rect(box.l + h * cw, box.t + m * ch, cw - 1, ch - 1, shade[limits.filter(l => v >= l).length]); F.spot(box.l + h * cw, box.t + m * ch, cw, ch, [`${names[m]}, ${h}:00 to ${h}:59`, `mean wind ${say(v, 2)} ${o.unit}`]); }); });
  const under = box.b - key; for (let h = 0; h <= 24; h += 6) F.text(h, box.l + h * cw, under + size * 1.35, { size, anchor: "middle" }); const kw = Math.min(size * 4, (box.r - box.l) / (n + 1)); shade.forEach((c, i) => F.rect(box.l + i * kw, under + size * 2.2, kw - 1, size * 0.75, c)); limits.forEach((v, i) => F.text(say(v, 2), box.l + (i + 1) * kw - 0.5, under + size * 4, { size, anchor: "middle" })); F.text(o.unit, box.l + n * kw + size * 0.4, under + size * 2.9, { size, fill: F.ink.soft }); return F;
}

/** What gusts look like: middle and middle half at each minute. sets: [{ kind, n, q: [5][121] }] */
export function shapeChart(sets, o) {
  const size = sizeOf(o), pct = v => `${Math.round(v)}%`, { F, box } = frame({ ...o, size, left: widthOf("100%", size) + size * 0.9, legend: keyOf(o, sets.map(s => s.kind)) }), X = scale(-60, 60, box.l, box.r), Y = scale(0, 100, box.b, box.t); X.ticks = [-60, -45, -30, -15, 0, 15, 30, 45, 60]; if (F.w < 420) X.ticks = [-60, -30, 0, 30, 60]; grid(F, box, size, Y, pct); below(F, box, size, X, v => v > 0 ? `+${v}` : String(v).replace("-", "\u2212"));
  for (const s of sets) { const p = (k, i) => [X.at(i - 60), Y.at(100 * s.q[k][i])], all = s.q[2].map((_, i) => i).filter(i => s.q[2][i] != null); F.area([...all.map(i => p(3, i)), ...all.toReversed().map(i => p(1, i))], tone(o, s.kind), { alpha: 0.17 }); } for (const s of sets) F.line(s.q[2].map((v, i) => v == null ? null : [X.at(i - 60), Y.at(100 * v)]).filter(Boolean), tone(o, s.kind), { width: size * 0.17 });
  const w = (box.r - box.l) / 60; for (let i = 0; i <= 120; i += 2) F.spot(X.at(i - 60) - w / 2, box.t, w, box.b - box.t, [i === 60 ? "The gust" : `${Math.abs(i - 60)} minutes ${i < 60 ? "before" : "after"}`, ...sets.map(s => `${STORMS[s.kind]}: ${pct(100 * s.q[2][i])} (half of them ${pct(100 * s.q[1][i])} to ${pct(100 * s.q[3][i])})`)]); return F;
}

/** One gust, minute by minute: strongest seconds, two-minute mean, and below it the direction. */
export function momentChart(q, o) {
  const size = sizeOf(o), N = q.gust.length, half = (N - 1) / 2, val = l => l.map(v => v < 0 ? NaN : v * o.k), g = val(q.gust), m = val(q.mean), hi = most([...g].filter(v => v === v)) * 1.06, legend = [{ name: "strongest seconds of each minute", color: tone(o, q.storm) }, { name: "two-minute mean", color: INK[o.theme].soft }, { name: "direction", color: INK[o.theme].ink }], { F, box } = frame({ ...o, size, left: Math.max(room(steps(0, hi), size), widthOf("W", size) + size), legend });
  const low = (box.b - box.t) * 0.26, mid = box.b - low - size * 1.3, X = scale(-half, half, box.l, box.r), Y = scale(0, hi, mid, box.t), D = scale(0, 360, box.b, box.b - low); X.ticks = F.w < 420 ? [-60, -30, 0, 30, 60] : [-60, -45, -30, -15, 0, 15, 30, 45, 60]; grid(F, { ...box, b: mid }, size, Y); below(F, box, size, X, v => v > 0 ? `+${v}` : String(v).replace("-", "\u2212"));
  ["N", "E", "S", "W", "N"].forEach((t, k) => { F.line([[box.l, D.at(k * 90)], [box.r, D.at(k * 90)]], F.ink.grid, { alpha: F.ink.gridAlpha }); if (k % 2 === 0) F.text(t, box.l - size * 0.5, D.at(k * 90) + size * 0.35, { size, anchor: "end" }); });
  const runs = (v, draw) => { let run = []; v.forEach((y, i) => { if (y === y) run.push([X.at(i - half), Y.at(y)]); if ((y !== y || i === N - 1) && run.length) { draw(run); run = []; } }); };
  runs(g, r => { F.area([[r[0][0], mid], ...r, [r.at(-1)[0], mid]], tone(o, q.storm), { alpha: 0.2 }); }); runs(m, r => F.line(r, F.ink.soft, { width: size * 0.15 })); runs(g, r => F.line(r, tone(o, q.storm), { width: size * 0.15 })); q.from.forEach((d, i) => { if (d >= 0 && q.mean[i] > 0) F.dot(X.at(i - half), D.at(d), size * 0.12, F.ink.ink); });
  const w = (box.r - box.l) / (N - 1); for (let i = 0; i < N; i++) F.spot(X.at(i - half) - w / 2, box.t, w, box.b - box.t, [clock(q.time, i - half), g[i] === g[i] ? `strongest ${say(g[i])} ${o.unit}` : "no value", m[i] === m[i] ? `mean ${say(m[i])} ${o.unit}` : "", q.from[i] >= 0 && q.mean[i] > 0 ? `from ${compass(q.from[i])} (${q.from[i]}\u00b0)` : ""].filter(Boolean)); return F;
}
const clock = (t, add) => new Date(Date.parse(t + "Z") + add * 6e4).toISOString().slice(11, 16) + " standard time";

/** Lines over years. series: [{ name, color: 0-2 | null, v: [] }] */
export function linesChart(x, series, o) {
  const size = sizeOf(o), all = series.flatMap(s => s.v).filter(v => v === v && v != null), pad = (most(all) - Math.min(...all)) * 0.08, lo = o.lo ?? Math.min(...all) - pad, hi = most(all) + pad, paint = s => s.color == null ? INK[o.theme].soft : tone(o, s.color), { F, box } = frame({ ...o, size, left: room(steps(lo, hi), size), legend: series.map(s => ({ name: s.name, color: paint(s) })) }), Y = scale(lo, hi, box.b, box.t), X = scale(x[0], x.at(-1), box.l + size * 0.4, box.r - size * 0.4); grid(F, box, size, Y); X.ticks = x.filter(v => v % (F.w < 480 ? 10 : 5) === 0); below(F, box, size, X, String);
  for (const s of series) { const p = s.v.map((v, i) => v == null || v !== v ? null : [X.at(x[i]), Y.at(v)]).filter(Boolean); if (o.bars === s.name) for (const q of p) F.rect(q[0] - size * 0.3, q[1], size * 0.6, box.b - q[1], paint(s)); else { F.line(p, paint(s), { width: size * 0.16 }); for (const q of p) F.dot(q[0], q[1], size * 0.17, paint(s)); } }
  const w = (box.r - box.l) / x.length; x.forEach((v, i) => F.spot(X.at(v) - w / 2, box.t, w, box.b - box.t, [String(v), ...series.map(s => `${s.name}: ${s.v[i] == null ? "none" : say(s.v[i])}${o.unit ? " " + o.unit : ""}`)])); return F;
}
