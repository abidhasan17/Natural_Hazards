// Drawings of the page on compound hazards.

import { widthOf } from "./figure.js";
import { frame, grid, below, room, steps, most, scale, say } from "./charts.js";
import { shareInterval } from "./stats.js";

const sizeOf = o => o.theme === "paper" ? 8.5 : 13;
/** Less often than usual: blue. As usual: gray. More often: orange. Limits of the classes, the same everywhere on the page. */
export const LIMITS = [0.5, 0.8, 1.25, 2, 5, 10];
export const tones = theme => theme === "paper" ? ["#338ced", "#a9cdf6", "#e3e3df", "#f8d3bd", "#f0a073", "#e76624", "#a8400c"] : ["#338ced", "#2a5f8f", "#3a4b46", "#7a4a30", "#b55728", "#e76624", "#ffb187"];
export const classOf = r => LIMITS.filter(l => r >= l).length;
const SAID = ["less than half as often", "less often", "about as usual", "more often", "2 to 5 times", "5 to 10 times", "over 10 times"];

/** Each hazard against each other one. cell(a, b) -> { n, seen, usual, ratio, lo, hi } or null; pick(a, b) when a field is chosen; now: [a, b] */
export function matrixChart(names, cell, o) {
  const size = sizeOf(o), N = names.length, left = Math.max(...names.map(n => widthOf(n, size))) + size, { F, box } = frame({ ...o, size, left }), top = box.t + Math.max(...names.map(n => widthOf(n, size))) * 0.72 + size, key = size * (F.w < 520 ? 6.2 : 3.6), W = (box.r - box.l) / N, H = (box.b + size * 1.4 - top - key) / N, tone = tones(o.theme);
  names.forEach((n, i) => { F.text(n, box.l - size * 0.6, top + (i + 0.5) * H + size * 0.34, { size, anchor: "end" }); F.text(n, box.l + (i + 0.5) * W + size * 0.2, top - size * 0.6, { size, turn: -50 }); });
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const x = box.l + b * W, y = top + a * H; if (a === b) { F.rect(x, y, W - 1, H - 1, F.ink.ink, { alpha: 0.05 }); continue; } const c = cell(a, b); if (!c || c.seen < 20) { F.rect(x, y, W - 1, H - 1, F.ink.ink, { alpha: 0.05 }); if (c) F.spot(x, y, W, H, [`${names[a]}, and ${names[b]}`, `only ${c.seen} cases together`], o.pick && (() => o.pick(a, b))); continue; } F.rect(x, y, W - 1, H - 1, tone[classOf(c.ratio)]); if (c.lo <= 1 && c.hi >= 1) F.dot(x + W / 2, y + H / 2, Math.min(W, H) * 0.1, F.ink.ink, { alpha: 0.8 }); if (o.now && o.now[0] === a && o.now[1] === b) F.line([[x, y], [x + W - 1, y], [x + W - 1, y + H - 1], [x, y + H - 1], [x, y]], F.ink.ink, { width: size * 0.17 }); F.spot(x, y, W, H, [`${names[a]}, and ${names[b]} within a day`, `${say(c.ratio)} times as often as usual (95%: ${say(c.lo)} to ${say(c.hi)})`, `${c.seen.toLocaleString("en-US")} of ${c.n.toLocaleString("en-US")} cases, usual ${Math.round(c.usual).toLocaleString("en-US")}`], o.pick && (() => o.pick(a, b))); }
  let x = 0, y = top + N * H + size * 1.9; for (let k = 0; k < tone.length; k++) { const w = widthOf(SAID[k], size) + size * 2.4; if (x + w > F.w) { x = 0; y += size * 1.45; } F.rect(x, y - size * 0.75, size * 0.9, size * 0.9, tone[k]).text(SAID[k], x + size * 1.25, y, { size }); x += w; } return F;
}

/** Seen beside usual in groups. groups: [{ name, seen, usual, lines }], in the unit that is drawn; pct: with a percent sign */
export function besideChart(groups, o) {
  const size = sizeOf(o), hi = most(groups.flatMap(g => [g.seen, g.usual, g.hi ?? 0])) * 1.06 || 1, name = v => o.pct ? `${say(v)}%` : say(v), { F, box } = frame({ ...o, size, left: room(steps(0, hi), size, name), legend: [{ name: o.seenName ?? "seen", color: o.theme === "paper" ? "#e76624" : "#e76624" }, { name: o.usualName ?? "usual for place and season", color: o.theme === "paper" ? "#9a9a94" : "#8fa399" }] }), Y = scale(0, hi, box.b, box.t), slot = (box.r - box.l) / groups.length, w = Math.min(size * 3.2, slot * 0.36); grid(F, box, size, Y, name);
  groups.forEach((g, i) => { const m = box.l + (i + 0.5) * slot; F.rect(m - w - 1, Y.at(g.seen), w, box.b - Y.at(g.seen), F.ink.b).rect(m + 1, Y.at(g.usual), w, box.b - Y.at(g.usual), o.theme === "paper" ? "#9a9a94" : "#8fa399"); if (g.name) F.text(slot < widthOf(g.name, size) * 1.1 ? g.name[0] : g.name, m, box.b + size * 1.45, { size, anchor: "middle" }); F.spot(box.l + i * slot, box.t, slot, box.b - box.t, g.lines); }); return F;
}
/** Shares of groups with their 95% intervals (Wilson). rows: [{ name, k, n, lines }] */
export function shareChart(rows, o) {
  const size = sizeOf(o), { F, box } = frame({ ...o, size, left: widthOf("100%", size) + size * 0.9 }), Y = scale(0, 100, box.b, box.t), slot = (box.r - box.l) / rows.length, w = Math.min(size * 5, slot * 0.6); grid(F, box, size, Y, v => `${v}%`);
  rows.forEach((r, i) => { const m = box.l + (i + 0.5) * slot, p = 100 * r.k / r.n, [lo, hi] = shareInterval(r.k, r.n); F.rect(m - w / 2, Y.at(p), w, box.b - Y.at(p), F.ink.a); F.line([[m, Y.at(100 * lo)], [m, Y.at(100 * hi)]], F.ink.ink, { width: size * 0.11 }); for (const v of [lo, hi]) F.line([[m - size * 0.3, Y.at(100 * v)], [m + size * 0.3, Y.at(100 * v)]], F.ink.ink, { width: size * 0.11 }); F.text(r.name, m, box.b + size * 1.45, { size, anchor: "middle" }); F.spot(box.l + i * slot, box.t, slot, box.b - box.t, [...r.lines, `95%: ${say(100 * lo, 2)} to ${say(100 * hi, 2)}%`]); }); return F;
}
/** Ratio of each year to the usual number, as columns from 0; years that lie near zero cases stay empty. years: [{ year, n, seen, usual }] */
export function yearsChart(years, o) {
  const size = sizeOf(o), hi = most(years.flatMap(y => [y.seen, y.usual])) * 1.06 || 1, { F, box } = frame({ ...o, size, left: room(steps(0, hi), size), legend: [{ name: "seen", color: "#e76624" }, { name: "usual", color: o.theme === "paper" ? "#9a9a94" : "#8fa399" }] }), Y = scale(0, hi, box.b, box.t), slot = (box.r - box.l) / years.length; grid(F, box, size, Y);
  years.forEach((y, i) => { const x = box.l + i * slot; F.rect(x + slot * 0.1, Y.at(y.seen), slot * 0.8, box.b - Y.at(y.seen), F.ink.b); if (y.year % (slot < size * 1.6 ? 10 : 5) === 0) F.text(y.year, x + slot / 2, box.b + size * 1.45, { size, anchor: "middle" }); F.spot(x, box.t, slot, box.b - box.t, [String(y.year), `${y.seen} together, usual ${y.usual.toFixed(1)}`, `${y.n.toLocaleString("en-US")} cases`]); });
  F.line(years.map((y, i) => [box.l + (i + 0.5) * slot, Y.at(y.usual)]), o.theme === "paper" ? "#6f6f6a" : "#c9d6cc", { width: size * 0.16 }); return F;
}
