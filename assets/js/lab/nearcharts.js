// The one figure of the report for an address: events by year, the strong ones on top of the weak ones.

import { frame, grid, room, steps, most, scale } from "./charts.js";

const COLOR = { screen: ["#338ced", "#e76624"], paper: ["#338ced", "#e76624"] };
/** years: [{ year, weak, strong, lines }]; names: [weak, strong]; out: [first, last] years that are not complete or not counted, drawn pale */
export function yearBars(years, o) {
  const size = o.theme === "paper" ? 8.5 : 13, hi = Math.max(1, most(years.map(y => y.weak + y.strong))) * 1.06, [a, b] = COLOR[o.theme] ?? COLOR.screen, both = years.some(y => y.weak) && years.some(y => y.strong), { F, box } = frame({ ...o, size, left: room(steps(0, hi, 4), size), legend: both ? [{ name: o.names[0], color: a }, { name: o.names[1], color: b }] : [] }), Y = scale(0, hi, box.b, box.t); Y.ticks = steps(0, hi, 4).filter(v => v % 1 === 0);
  const slot = (box.r - box.l) / years.length, wide = Math.max(1, slot * 0.8), step = slot * 10 > size * 3.2 ? 10 : 20; grid(F, box, size, Y);
  years.forEach((y, i) => { const x = box.l + i * slot + (slot - wide) / 2, w = box.b - Y.at(y.weak), s = Y.at(0) - Y.at(y.strong), pale = y.year < o.full[0] || y.year > o.full[1] ? 0.45 : 1; if (y.weak) F.rect(x, box.b - w, wide, w, a, { alpha: pale }); if (y.strong) F.rect(x, box.b - w - s - (y.weak ? 1 : 0), wide, s, b, { alpha: pale }); if (y.year % step === 0) F.text(y.year, x + wide / 2, box.b + size * 1.45, { size, anchor: "middle" }); F.spot(box.l + i * slot, box.t, slot, box.b - box.t, [String(y.year), ...y.lines]); }); return F;
}
