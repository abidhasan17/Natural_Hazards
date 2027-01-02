// What a weather balloon says about storms: cloud base (LCL), buoyancy (CAPE, CIN), wind shear, storm-relative helicity.
// Plain functions, so that tests can run them; compared with MetPy in tests/test_thermo.py.
//
// A sounding is a list of levels from the ground up: { p: hPa, z: m above sea level, t: °C, d: dewpoint °C, u, v: m/s }, null where not measured.

const Rd = 287.04749, Cp = 1004.66639, Lv = 2.50084e6, EPS = 0.62195691, K = 273.15, KAPPA = Rd / Cp;
/** Saturation vapor pressure in hPa (Bolton 1980, eq. 10), and grams of water per gram of dry air. */
export const vapor = t => 6.112 * Math.exp(17.67 * t / (t + 243.5));
export const mixing = (p, d) => { const e = vapor(d); return EPS * e / (p - e); };
const virtual = (tk, w) => tk * (w + EPS) / (EPS * (1 + w)), dewOf = (p, w) => { const e = p * w / (EPS + w), l = Math.log(e / 6.112); return 243.5 * l / (17.67 - l); };
const theta = (p, tk) => tk * (1000 / p) ** KAPPA;
/** Lifting condensation level of a parcel (Bolton 1980, eq. 15): pressure in hPa, temperature in K. */
export function lcl(p, t, d) { const tk = t + K, dk = d + K, tl = 1 / (1 / (dk - 56) + Math.log(tk / dk) / 800) + 56; return { p: p * (tl / tk) ** (1 / KAPPA), t: tl }; }
/** Equivalent potential temperature (Bolton 1980, eq. 39). */
export function thetaE(p, t, d) { const w = mixing(p, d), c = lcl(p, t, d), dl = (t + K) * (1000 / (p - vapor(d))) ** KAPPA * ((t + K) / c.t) ** (0.28 * w); return dl * Math.exp((3036 / c.t - 1.78) * w * (1 + 0.448 * w)); }
/** Temperature of saturated air that rises from p0 to p1 and loses its water at once: Runge-Kutta in steps of 2 hPa or less. */
export function moist(tk, p0, p1) {
  const n = Math.max(1, Math.ceil(Math.abs(p1 - p0) / 2)), h = (p1 - p0) / n, f = (p, t) => { const r = mixing(p, t - K); return (Rd * t + Lv * r) / (Cp + Lv * Lv * r * EPS / (Rd * t * t)) / p; }; let t = tk, p = p0;
  for (let i = 0; i < n; i++) { const a = f(p, t), b = f(p + h / 2, t + h * a / 2), c = f(p + h / 2, t + h * b / 2), d = f(p + h, t + h * c); t += h * (a + 2 * b + 2 * c + d) / 6; p += h; } return t;
}

/** Values of one quantity at other heights or pressures, in a straight line between the levels. */
export function at(levels, key, x, by = "z") {
  const f = by === "p" ? Math.log : v => v, s = levels.filter(l => l[key] != null && l[by] != null); if (!s.length) return null; const g = f(x);
  for (let i = 1; i < s.length; i++) { const a = f(s[i - 1][by]), b = f(s[i][by]); if ((g - a) * (g - b) <= 0 && a !== b) return s[i - 1][key] + (s[i][key] - s[i - 1][key]) * (g - a) / (b - a); } return null;
}

/** The levels from the ground up, without those below it and without doubles. The first one is the ground. */
export function clean(levels) {
  const ground = levels.find(l => l.ground) ?? levels.filter(l => l.t != null && l.d != null).reduce((a, l) => l.p > a.p ? l : a, { p: 0 }); if (!ground.p) return [];
  const seen = new Set(), rest = levels.filter(l => l !== ground && l.p != null && l.p < ground.p && (ground.z == null || l.z == null || l.z > ground.z)).sort((a, b) => b.p - a.p).filter(l => !seen.has(l.p) && seen.add(l.p)); return [ground, ...rest];
}

/** The parcel that is lifted: from the ground, the mean of the lowest 100 hPa, or the one with the most energy in the lowest 300 hPa. */
export function parcelOf(s, kind = "surface") {
  const wet = s.filter(l => l.t != null && l.d != null), g = wet[0]; if (!g) return null; if (kind === "surface") return { p: g.p, t: g.t, d: g.d };
  if (kind === "unstable") { const b = wet.filter(l => l.p >= g.p - 300).reduce((a, l) => { const e = thetaE(l.p, l.t, l.d); return e > a.e ? { l, e } : a; }, { e: -1 }).l; return { p: b.p, t: b.t, d: b.d }; }
  const top = g.p - 100, t1 = at(wet, "t", top, "p"), d1 = at(wet, "d", top, "p"); if (t1 == null || d1 == null) return null;
  const layer = [...wet.filter(l => l.p > top), { p: top, t: t1, d: d1 }]; let th = 0, w = 0; for (let i = 1; i < layer.length; i++) { const a = layer[i - 1], b = layer[i], dp = a.p - b.p; th += dp * (theta(a.p, a.t + K) + theta(b.p, b.t + K)) / 2; w += dp * (mixing(a.p, a.d) + mixing(b.p, b.d)) / 2; }
  th /= 100; w /= 100; return { p: g.p, t: th * (g.p / 1000) ** KAPPA - K, d: dewOf(g.p, w) };
}

/**
 * Buoyancy of a parcel: CAPE, the energy between the level of free convection and the top of the storm, and CIN, what has to be overcome
 * below it, in J/kg, with the virtual temperature (Doswell and Rasmussen 1994). path: the parcel's temperature in °C on the way up.
 */
export function buoyancy(s, parcel) {
  const wet = s.filter(l => l.t != null && l.p <= parcel.p + 1e-6), c = lcl(parcel.p, parcel.t, parcel.d), w0 = mixing(parcel.p, parcel.d), end = wet.at(-1).p, grid = new Set([parcel.p, ...wet.map(l => l.p)]); if (c.p > end) grid.add(c.p); for (let p = Math.floor(parcel.p / 10) * 10; p > end; p -= 10) if (p < parcel.p) grid.add(p);
  const P = [...grid].sort((a, b) => b - a), path = []; let tk = c.t, last = c.p; const env = [];
  for (const p of P) {
    const T = at(s, "t", p, "p"), D = at(s, "d", p, "p"); if (T == null) continue; let t, w; if (p >= c.p) { t = (parcel.t + K) * (p / parcel.p) ** KAPPA; w = w0; } else { tk = moist(tk, last, p); last = p; t = tk; w = mixing(p, t - K); }
    path.push({ p, t: t - K }); env.push({ p, b: virtual(t, w) - virtual(T + K, D == null ? 0 : mixing(p, D)) });
  }
  // pieces of one sign, cut where the buoyancy changes it, and at the cloud base: warm air below it does not count as CAPE
  const piece = []; const add = (sign, area, from, to) => { const l = piece.at(-1); if (l && l.sign === sign && !(l.to >= c.p && to < c.p)) { l.area += area; l.to = to; } else piece.push({ sign, area, from, to }); };
  for (let i = 1; i < env.length; i++) { const a = env[i - 1], b = env[i], la = Math.log(a.p), lb = Math.log(b.p); if (a.b * b.b < 0) { const m = la + (lb - la) * a.b / (a.b - b.b); add(Math.sign(a.b), Rd * a.b * (la - m) / 2, a.p, Math.exp(m)); add(Math.sign(b.b), Rd * b.b * (m - lb) / 2, Math.exp(m), b.p); } else if (a.b + b.b) add(Math.sign(a.b + b.b), Rd * (a.b + b.b) / 2 * (la - lb), a.p, b.p); }
  // free convection begins below the warm layer with the most energy; a thin one under the cap does not count
  const up = piece.filter(q => q.sign > 0 && q.to < c.p), main = up.reduce((a, q) => !a || q.area > a.area ? q : a, null), lfc = main ? Math.min(main.from, c.p) : null; let cape = 0, cin = 0;
  for (const q of piece) { if (main && q.sign > 0 && q.from <= lfc + 1e-9) cape += q.area; if (main && q.sign < 0 && q.to >= lfc - 1e-9) cin += q.area; }
  return { lcl: c, lclHeight: heightOf(s, c.p), lfc, lfcHeight: lfc == null ? null : heightOf(s, lfc), el: up.length ? up.at(-1).to : null, cape, cin, path };
}
/** Meters above the ground at a pressure. */
export const heightOf = (s, p) => { const z = at(s, "z", p, "p"), g = s.find(l => l.z != null)?.z; return z == null || g == null ? null : z - g; };

// --- wind ---------------------------------------------------------------------------------------------------------------
/** Wind from the ground up to `top` meters, with both ends. */
export function windLayer(s, from, top) {
  const g = s[0].z, w = s.filter(l => l.u != null && l.z != null), one = h => { const u = at(w, "u", g + h), v = at(w, "v", g + h); return u == null ? null : { h, u, v }; }, a = one(from), b = one(top); if (!a || !b) return null; return [a, ...w.map(l => ({ h: l.z - g, u: l.u, v: l.v })).filter(l => l.h > from && l.h < top), b];
}
export function shear(s, top) { const w = windLayer(s, 0, top); if (!w) return null; const u = w.at(-1).u - w[0].u, v = w.at(-1).v - w[0].v; return { u, v, speed: Math.hypot(u, v) }; }
/** Mean wind of a layer, each meter counted alike. */
export function meanWind(s, from, top) { const w = windLayer(s, from, top); if (!w) return null; let u = 0, v = 0; for (let i = 1; i < w.length; i++) { const d = w[i].h - w[i - 1].h; u += d * (w[i].u + w[i - 1].u) / 2; v += d * (w[i].v + w[i - 1].v) / 2; } return { u: u / (top - from), v: v / (top - from) }; }
/** Where a supercell that turns right would move (Bunkers and others 2000): 7.5 m/s to the right of the shear from the mean wind up to 6 km. */
export function bunkers(s) { const m = meanWind(s, 0, 6000), a = meanWind(s, 0, 500), b = meanWind(s, 5500, 6000); if (!m || !a || !b) return null; const u = b.u - a.u, v = b.v - a.v, n = Math.hypot(u, v) || 1; return { right: { u: m.u + 7.5 * v / n, v: m.v - 7.5 * u / n }, left: { u: m.u - 7.5 * v / n, v: m.v + 7.5 * u / n }, mean: m }; }
/** Storm-relative helicity from the ground to `top` meters, in m²/s². */
export function helicity(s, top, c) { const w = windLayer(s, 0, top); if (!w || !c) return null; let h = 0; for (let i = 1; i < w.length; i++) h += (w[i].u - c.u) * (w[i - 1].v - c.v) - (w[i - 1].u - c.u) * (w[i].v - c.v); return h; }

/** Everything at once. levels as they come; null where the balloon did not reach. */
export function judge(levels) {
  const s = clean(levels), wet = s.filter(l => l.t != null && l.d != null), high = wet.length > 9 && wet.at(-1).p <= 300, c = s.length ? bunkers(s) : null, out = { s, ground: s[0] ?? null, high, storm: c, parcels: {} };
  if (high) for (const k of ["surface", "mixed", "unstable"]) { const q = parcelOf(s, k); if (q) out.parcels[k] = { ...q, ...buoyancy(s, q) }; }
  out.shear1 = s.length ? shear(s, 1000) : null; out.shear6 = s.length ? shear(s, 6000) : null; out.srh1 = c ? helicity(s, 1000, c.right) : null; out.srh3 = c ? helicity(s, 3000, c.right) : null; return out;
}
