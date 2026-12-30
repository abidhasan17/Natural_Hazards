// County outlines of the United States as shapes to fill, from the Census map in TopoJSON form.

import { load } from "./state.js";

let kept;
/** Map from county code to rings [[lon, lat], ...]. */
export const countyShapes = () => kept ??= load("data/map-county-shapes.json").then(t => {
  const { scale: [kx, ky], translate: [tx, ty] } = t.transform, arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * kx + tx, (y += dy) * ky + ty]); });
  const ring = list => { const out = []; for (const i of list) { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; out.push(...(out.length ? a.slice(1) : a)); } return out; };
  return new Map(t.objects.counties.geometries.map(g => [+g.id, (g.type === "Polygon" ? [g.arcs] : g.arcs ?? []).flatMap(p => p.map(ring))]));
});
/** Fills counties on a chart map. color(code) gives a style or null. */
export function fillCounties(g, m, shapes, codes, color) {
  for (const c of codes) {
    const rings = shapes.get(c), style = rings && color(c); if (!style) continue;
    g.beginPath(); for (const r of rings) { r.forEach(([o, a], k) => k ? g.lineTo(m.x(o), m.y(a)) : g.moveTo(m.x(o), m.y(a))); g.closePath(); }
    g.fillStyle = style; g.fill("evenodd");
  }
}
export function countyBox(shapes, codes, least = 1) {
  let w = 999, e = -999, s = 99, n = -99; for (const c of codes) for (const r of shapes.get(c) ?? []) for (const [o, a] of r) { w = Math.min(w, o); e = Math.max(e, o); s = Math.min(s, a); n = Math.max(n, a); }
  const px = Math.max(least / 2, (e - w) * 0.08), py = Math.max(least / 2, (n - s) * 0.08); return w > e ? null : { w: w - px, e: e + px, s: s - py, n: n + py };
}
