// What came near a place. Plain functions without a page, so that tests can run them (tests/near.mjs against tests/test_near.py).

import { distanceKm, bearing } from "../vortex.js";
import { yearInterval } from "./stats.js";

const KM = 111.195, RAD = Math.PI / 180;
export { distanceKm };

/** The straight path of a tornado from (a, o) to (b, p): closest distance to the place, km of it within `radius`, share of the path where it is closest. Null if it stays outside. */
export function crossing(lat, lon, radius, a, o, b, p) {
  const c = Math.cos(lat * RAD) * KM, x = (o - lon) * c, y = (a - lat) * KM, dx = (p - o) * c, dy = (b - a) * KM, A = dx * dx + dy * dy, B = x * dx + y * dy, f = A ? Math.max(0, Math.min(1, -B / A)) : 0, near = Math.hypot(x + f * dx, y + f * dy); if (near > radius) return null;
  const root = A ? Math.sqrt(Math.max(0, B * B - A * (x * x + y * y - radius * radius))) : 0, f0 = A ? Math.max(0, (-B - root) / A) : 0, f1 = A ? Math.min(1, (-B + root) / A) : 1; return { near, share: Math.max(0, f1 - f0), at: f, heading: A > 0.05 ? (Math.atan2(dx, dy) / RAD + 360) % 360 : null };
}

/** Tracks of tropical cyclones as packed by pipeline/tracks.py: storms in the order of storms.json. */
export function unpack(bytes) { const d = new DataView(bytes), n = d.getUint32(0, true), m = d.getUint32(4, true), base = 8 + 4 * (n + 1); return { n, first: new Uint32Array(bytes, 8, n + 1), lat: new Int16Array(bytes.slice(base, base + 2 * m)), lon: new Int16Array(bytes.slice(base + 2 * m, base + 4 * m)), hour: new Uint16Array(bytes.slice(base + 4 * m, base + 6 * m)), kt: new Uint8Array(bytes, base + 6 * m, m) }; }
/** Cyclones whose center came within `radius` km: closest distance, strongest wind on record while inside (knots, null if unknown), hours after the start of the track, direction of motion. */
export function cyclones(T, lat0, lon0, radius, use = () => true) {
  const R = radius / KM, cosl = Math.max(0.2, Math.cos(lat0 * RAD)), { first, lat, lon, hour, kt } = T, hits = [];
  for (let i = 0; i < T.n; i++) {
    if (!use(i)) continue; let near = 1e9, w = null, h = 0, dir = 0;
    for (let k = first[i]; k < first[i + 1] - 1; k++) {
      const a = lat[k] / 100, b = lat[k + 1] / 100; if (Math.min(a, b) > lat0 + R || Math.max(a, b) < lat0 - R) continue;
      const o = lon[k] / 100; let e = o - lon0, step = lon[k + 1] / 100 - o; e -= 360 * Math.round(e / 360); step -= 360 * Math.round(step / 360);
      const x = e * cosl, y = a - lat0, dx = step * cosl, dy = b - a, A = dx * dx + dy * dy, B = x * dx + y * dy, C = x * x + y * y - R * R, f = A ? Math.max(0, Math.min(1, -B / A)) : 0; if (Math.hypot(x + f * dx, y + f * dy) > R) continue;
      // the part of the leg inside the circle, and the stronger wind at its two ends
      const root = A ? Math.sqrt(Math.max(0, B * B - A * C)) : 0, f0 = A ? Math.max(0, (-B - root) / A) : 0, f1 = A ? Math.min(1, (-B + root) / A) : 1, p = kt[k], q = kt[k + 1], v = p === 255 && q === 255 ? null : p === 255 ? q : q === 255 ? p : Math.max(p + f0 * (q - p), p + f1 * (q - p)); if (v != null && v > (w ?? -1)) w = v;
      const km = distanceKm(lat0, lon0, a + f * dy, o + f * step); if (km < near) { near = km; h = (hour[k] + f * (hour[k + 1] - hour[k])) / 10; dir = A ? bearing(a, o, b, o + step) : dir; }
    }
    if (near < 1e9) hits.push({ i, near, w, h, dir });
  }
  return hits;
}

/** Mean intensity (Modified Mercalli) at a distance from the focus, km: Allen, Wald and Worden (2012), active regions, average ground. */
export function shaking(mag, km) { const m = -0.209 + 2.042 * Math.exp(mag - 5); return 2.085 + 1.428 * mag - 1.402 * Math.log(Math.hypot(km, m)) + (km > 50 ? 0.078 * Math.log(km / 50) : 0); }

/** Is a place inside an outline of rings [[lon, lat], ...]? */
export function inside(rings, lat, lon) { let yes = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x, y] = r[i], [u, v] = r[j]; if (y > lat !== v > lat && lon < (u - x) * (lat - y) / (v - y) + x) yes = !yes; } return yes; }

/** How often, from the year of each event: { n, all, mean, lo, hi } a year. The interval draws whole years again, because events come in clusters; with fewer than ten events there is none. */
export function rate(years, from, to) { const all = to - from + 1, c = Array(all).fill(0); for (const y of years) if (y >= from && y <= to) c[y - from]++; const n = c.reduce((a, b) => a + b, 0), [lo, hi] = n >= 10 ? yearInterval(c) : [NaN, NaN]; return { n, all, mean: n / all, lo, hi }; }
/** Sums of steps, as the compact files keep them. */
export const unstep = v => { let s = 0; return v.map(x => s += x); };
/** Expected hits a year on a point, for each class: area of all damage paths inside the circle over its area (Thom 1963). paths: [{ km, width_km, rating }], share[rating][class]: part of the width with a gust of that class. */
export function hits(paths, share, radius, years) { const sum = Array(6).fill(0); for (const h of paths) { const r = Math.max(0, h.rating); for (let k = 0; k < 6; k++) sum[k] += h.km * h.width * share[r][k]; } return sum.map(v => v / (Math.PI * radius * radius * years)); }
