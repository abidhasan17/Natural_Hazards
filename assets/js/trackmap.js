// Many tornado tracks on one chart.

import { efInk, ink } from "./state.js";
import { ChartMap } from "./map.js";

export const COUNTRY = { w: -125.2, e: -66.4, s: 23.6, n: 49.8 };

/** Draws tornadoes i of list as lines, weakest first. A track shorter than a dot is a dot. */
export function drawTracks(g, map, T, list, { width = 1.8, alpha = 1, halo = false } = {}) {
  const paths = Array.from({ length: 7 }, () => new Path2D()), kx = map.k * map.c, s = map.seen, pad = 1.5;
  for (const i of list) {
    if (T.a[i] < s.s - pad || T.a[i] > s.n + pad || T.o[i] < s.w - pad || T.o[i] > s.e + pad) continue;
    const x = map.cx + (T.o[i] - map.lon) * kx, y = map.cy + (map.lat - T.a[i]) * map.k, q = paths[T.r[i] + 1];
    q.moveTo(x, y); q.lineTo(map.cx + (T.p[i] - map.lon) * kx + 0.01, map.cy + (map.lat - T.b[i]) * map.k);
  }
  g.lineCap = "round";
  if (halo) { g.strokeStyle = ink("land", 0.9); for (let r = 3; r < 7; r++) { g.lineWidth = width * (0.75 + 0.2 * r) + 2.5; g.stroke(paths[r]); } }
  paths.forEach((p, k) => { g.strokeStyle = efInk(k - 1, alpha); g.lineWidth = width * (0.6 + 0.2 * k); g.stroke(p); });
}

/** Small boxes along the stronger tracks, for names to stay clear of. */
export function clearOf(map, T, list, least = 2) {
  const out = [];
  for (const i of list) {
    if (T.r[i] < least) continue;
    const x = map.x(T.o[i]), y = map.y(T.a[i]), dx = map.x(T.p[i]) - x, dy = map.y(T.b[i]) - y, n = Math.min(80, Math.ceil(Math.hypot(dx, dy) / 12));
    for (let k = 0; k <= n; k++) out.push([x + dx * k / (n || 1) - 4, y + dy * k / (n || 1) - 4, x + dx * k / (n || 1) + 4, y + dy * k / (n || 1) + 4]);
  }
  return out;
}

/** Index of the track nearest to a point on the map, stronger ones winning ties. -1 when none is close. */
export function nearestTrack(map, T, list, [px, py], reach = 11) {
  let best = -1, near = reach; const kx = map.k * map.c;
  for (const i of list) {
    const x = map.cx + (T.o[i] - map.lon) * kx, y = map.cy + (map.lat - T.a[i]) * map.k; if (Math.abs(x - px) > 900 || Math.abs(y - py) > 900) continue;
    const dx = (T.p[i] - T.o[i]) * kx, dy = (T.a[i] - T.b[i]) * map.k, f = Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(px - x - f * dx, py - y - f * dy) - 0.8 * Math.max(0, T.r[i]);
    if (d < near) { near = d; best = i; }
  }
  return best;
}

/** Room around a set of tracks, never tighter than `least` degrees. */
export function boxOf(T, list, least = 2) {
  let w = 999, e = -999, s = 99, n = -99;
  for (const i of list) { w = Math.min(w, T.o[i], T.p[i]); e = Math.max(e, T.o[i], T.p[i]); s = Math.min(s, T.a[i], T.b[i]); n = Math.max(n, T.a[i], T.b[i]); }
  const px = Math.max(least / 2, (e - w) * 0.06), py = Math.max(least / 2, (n - s) * 0.06);
  return { w: w - px, e: e + px, s: s - py, n: n + py };
}
export { ChartMap };
