// Paints a radar sweep onto a map, gate by gate, and measures rotation in it.

const EARTH = 6371000, BEND = 4 / 3 * EARTH, rad = Math.PI / 180;      // 4/3 earth: the usual allowance for the bending of the beam

/** Slant range (m) and beam height above the radar (m) at a ground distance (m). */
export function beam(ground, elev) { const a = ground / BEND, e = elev * rad; return { range: BEND * Math.sin(a) / Math.cos(e + a), height: BEND * (Math.cos(e) / Math.cos(e + a) - 1) }; }
/** Ground distance (m) and azimuth (degrees) of a place from the radar. */
export function polar(lat0, lon0, lat, lon) {
  const a = lat0 * rad, b = lat * rad, d = (lon - lon0) * rad, y = Math.sin(d) * Math.cos(b), x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d);
  return { ground: EARTH * Math.atan2(Math.hypot(x, y), Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)), az: (Math.atan2(y, x) / rad + 360) % 360 };
}

/** For each tenth of a degree the ray that covers it, or -1. */
function compass(m) {
  if (m.look) return m.look;
  const n = m.az.length, t = new Int16Array(3600).fill(-1), wide = Math.min(1.3, 0.75 * 360 / Math.min(n, 720) * 1.35);
  for (let i = 0; i < 3600; i++) { const a = i / 10 + 0.05; let lo = 0, hi = n; while (lo < hi) { const k = (lo + hi) >> 1; m.az[k] < a ? lo = k + 1 : hi = k; } let best = -1, near = wide; for (const k of [(lo - 1 + n) % n, lo % n]) { const d = Math.abs(((m.az[k] - a + 540) % 360) - 180); if (d <= near) { near = d; best = k; } } t[i] = best; }
  return m.look = t;
}
/** Value at a place: {v, fold, height} or null. */
export function valueAt(scan, name, lat, lon) {
  const m = scan[name]; if (!m) return null;
  const { ground, az } = polar(scan.lat, scan.lon, lat, lon), { range, height } = beam(ground, m.elev), g = Math.floor((range - m.first) / m.space + 0.5), r = compass(m)[Math.min(3599, Math.floor(az * 10))];
  if (r < 0 || g < 0 || g >= m.gates) return null;
  const i = r * m.gates + g, c = m.data[i]; if (c < 2) return { v: null, folded: c === 1, height, ground };
  return { v: m.v ? m.v[i] : (c - m.offset) / m.scale, height, ground };
}

/** Color ramps as [value, r, g, b]. Reflectivity runs through the site's own scale; velocity is blue toward, red away, gray at zero. */
export const RAMP = {
  ref: [[5, 214, 222, 226], [15, 168, 204, 219], [25, 110, 172, 203], [35, 46, 130, 182], [42, 231, 160, 20], [50, 228, 109, 0], [57, 206, 56, 32], [64, 154, 21, 47], [72, 60, 6, 32]],
  vel: [[-75, 4, 20, 50], [-55, 14, 52, 104], [-35, 38, 110, 168], [-18, 128, 180, 213], [-3, 214, 222, 226], [0, 222, 222, 219], [3, 234, 220, 210], [18, 236, 158, 120], [35, 206, 56, 32], [55, 130, 14, 36], [75, 52, 4, 24]],
  rho: [[0.2, 60, 6, 32], [0.5, 154, 21, 47], [0.7, 228, 109, 0], [0.82, 240, 190, 80], [0.92, 190, 214, 224], [0.97, 218, 226, 229], [1.05, 236, 240, 241]],
};
export function color(name, v) { const r = RAMP[name]; let i = 0; while (i < r.length - 2 && v > r[i + 1][0]) i++; const a = r[i], b = r[i + 1], f = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * f)); }
const FOLDED = [150, 120, 160];

/**
 * Picture of one product for a lat/lon box, W x H pixels, as {canvas, w, e, s, n}.
 * Every pixel looks up its own gate, so the true size of the gates shows at any zoom.
 */
export function paint(scan, name, box, W, H) {
  const m = scan[name], canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  if (!m) return null;
  const g = canvas.getContext("2d"), img = g.createImageData(W, H), px = new Uint32Array(img.data.buffer), look = compass(m), lo = RAMP[name][0][0], hi = RAMP[name].at(-1)[0], STEP = 512;
  const lut = Uint32Array.from({ length: STEP + 1 }, (_, i) => { const [r, q, b] = color(name, lo + (hi - lo) * i / STEP); return 0xf0000000 | b << 16 | q << 8 | r; }), fold = 0x90000000 | FOLDED[2] << 16 | FOLDED[1] << 8 | FOLDED[0];
  const a = scan.lat * rad, sa = Math.sin(a), ca = Math.cos(a), sd = new Float64Array(W), cd = new Float64Array(W), e = m.elev * rad, floor = name === "ref" ? 5 : -Infinity;
  for (let i = 0; i < W; i++) { const d = (box.w + (i + 0.5) / W * (box.e - box.w) - scan.lon) * rad; sd[i] = Math.sin(d); cd[i] = Math.cos(d); }
  for (let j = 0; j < H; j++) {
    const b = (box.n - (j + 0.5) / H * (box.n - box.s)) * rad, sb = Math.sin(b), cb = Math.cos(b);
    for (let i = 0; i < W; i++) {
      const y = sd[i] * cb, x = ca * sb - sa * cb * cd[i], c = Math.atan2(Math.sqrt(x * x + y * y), sa * sb + ca * cb * cd[i]) * 0.75;         // ground distance / (4/3 earth)
      const gate = Math.floor((BEND * Math.sin(c) / Math.cos(e + c) - m.first) / m.space + 0.5); if (gate < 0 || gate >= m.gates) continue;
      let az = Math.atan2(y, x) / rad; if (az < 0) az += 360;
      const ray = look[Math.min(3599, (az * 10) | 0)]; if (ray < 0) continue;
      const k = ray * m.gates + gate, code = m.data[k]; if (code < 2) { if (code === 1 && name === "vel") px[j * W + i] = fold; continue; }
      const v = m.v ? m.v[k] : (code - m.offset) / m.scale; if (v < floor) continue;
      px[j * W + i] = lut[Math.max(0, Math.min(STEP, Math.round((v - lo) / (hi - lo) * STEP)))];
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas, ...box };
}

/**
 * Strongest wind toward and away from the radar within `near` m of a place.
 * Each value is the middle of three gates in a row, so a single bad gate does not count.
 */
export function couplet(scan, lat, lon, near = 3000) {
  const m = scan.vel; if (!m?.v) return null;
  const { ground, az } = polar(scan.lat, scan.lon, lat, lon), { range, height } = beam(ground, m.elev); if (range < 2000) return null;
  const g0 = Math.max(1, Math.floor((range - near - m.first) / m.space)), g1 = Math.min(m.gates - 2, Math.ceil((range + near - m.first) / m.space)), half = near / range / rad; let lo = null, hi = null;
  for (let r = 0; r < m.az.length; r++) {
    const da = ((m.az[r] - az + 540) % 360) - 180; if (Math.abs(da) > half) continue;
    for (let g = g0; g <= g1; g++) {
      const i = r * m.gates + g, a = m.v[i - 1], b = m.v[i], c = m.v[i + 1]; if (!(a === a && b === b && c === c)) continue;
      const R = m.first + g * m.space, x = R * Math.sin(da * rad), y = R * Math.cos(da * rad) - range; if (x * x + y * y > near * near) continue;
      const v = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)), p = { v, az: m.az[r], range: R, x, y };
      if (!lo || v < lo.v) lo = p; if (!hi || v > hi.v) hi = p;
    }
  }
  return lo && hi && { toward: lo.v, away: hi.v, rotation: (hi.v - lo.v) / 2, apart: Math.hypot(hi.x - lo.x, hi.y - lo.y), height, ground, at: [lo, hi] };
}
/** Lat/lon of a gate, for marking it on the map. */
export function placeOf(scan, az, range, elev) {
  const c = Math.asin(Math.min(1, range * Math.cos(elev * rad) / (BEND + range * Math.sin(elev * rad)))) * 4 / 3, a = scan.lat * rad, b = az * rad, la = Math.asin(Math.sin(a) * Math.cos(c) + Math.cos(a) * Math.sin(c) * Math.cos(b));
  return [la / rad, scan.lon + Math.atan2(Math.sin(b) * Math.sin(c) * Math.cos(a), Math.cos(c) - Math.sin(a) * Math.sin(la)) / rad];
}
