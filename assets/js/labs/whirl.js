// A tornado you can set: the chamber of chamber.js in meters and seconds, moving over the ground.
//
// The size and the wind speed are those it would have over open country. Its updraft and its
// circulation then stay as they are when the ground below changes, so what the ground does to the
// wind comes out of the solver.
//
// Meters, m/s, Pa. x points the way the tornado moves, y to its left, z up; the tornado is at 0, 0
// and the ground slides by. `gone` is how far it has come.

import { Chamber } from "./chamber.js";

export const AIR = 1.15, GRAV = 9.81, HIGH = 10;
const { sqrt, hypot, log, exp, min, max, abs, sin } = Math, mix = (a, b, f) => a + (b - a) * f, ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// Roughness lengths: open country, town and forest after the Davenport classes. Water: the drag coefficient of
// 0.0026 at which Curcic and Haus (2020) found that it stops rising in strong wind.
// lift, from: how much is picked up, and the wind at 10 m where that starts, m/s. fall: how fast it settles, m/s.
export const SURFACES = {
  water: { name: "Open water", z0: 0.0039, lift: 0.8, from: 24, fall: 3 },
  farm: { name: "Farmland", z0: 0.03, lift: 1, from: 22, fall: 2 },
  town: { name: "Town", z0: 0.5, lift: 1.7, from: 30, fall: 3.5 },
  forest: { name: "Forest", z0: 1, lift: 1.1, from: 30, fall: 3 },
};
export const KINDS = Object.keys(SURFACES);

// Strongest mean wind at 10 m and its radius over open country, in the units of the chamber, for swirl ratios (rows)
// and updraft radii of 100, 300, 1000 and 3000 m. Made with chamber.js, averaged over 2.5 time units.
const SW = [0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.65, 0.8, 1], LS = [100, 300, 1000, 3000];
const Q = [[1.029, 1.199, 1.216, 1.2], [1.343, 1.512, 1.521, 1.488], [1.569, 1.759, 1.764, 1.723], [1.745, 1.94, 1.938, 1.891], [1.969, 2.125, 2.11, 2.074], [2.087, 2.215, 2.208, 2.186], [2.24, 2.335, 2.313, 2.309], [2.39, 2.448, 2.418, 2.434], [2.584, 2.607, 2.56, 2.578]];
const RM = [[.0644, .0666, .0739, .0809], [.0708, .0732, .0816, .0899], [.0811, .0813, .09, .0992], [.0924, .0905, .0997, .1097], [.1206, .1154, .1255, .1368], [.1536, .1418, .1517, .1632], [.2034, .1839, .1898, .2009], [.25, .2239, .2267, .2385], [.3059, .2749, .2744, .2818]];
function known(T, s, L) {
  let i = 0; while (i < SW.length - 2 && SW[i + 1] < s) i++; const a = min(1, max(0, (s - SW[i]) / (SW[i + 1] - SW[i]))), l = min(LS.at(-1), max(LS[0], L)); let j = 0; while (j < 2 && LS[j + 1] < l) j++;
  const b = log(l / LS[j]) / log(LS[j + 1] / LS[j]); return mix(mix(T[i][j], T[i][j + 1], b), mix(T[i + 1][j], T[i + 1][j + 1], b), a);
}

export class Whirl {
  constructor(q = {}) {
    this.air = new Chamber(); this.q = { size: 110, gust: 70, move: 15, swirl: 0.35, base: 700, ...q }; this.gone = 0; this.kind = this.next = q.kind ?? "farm"; this.edge = -1e9; this.time = 0;
    const n = this.air.nr; this.vt = new Float64Array(n); this.vr = new Float64Array(n); this.dust = new Float64Array(n * this.air.nz); this.dust2 = new Float64Array(n * this.air.nz); this.scale(); this.air.swirl = this.q.swirl; this.air.rough = this.z0() / this.L; this.air.still(); this.low();
  }
  /** Lengths and speeds of the chamber in meters and m/s. */
  scale() {
    const { size, gust, move, swirl } = this.q; let L = size / 0.13; for (let k = 0; k < 6; k++) L = size / known(RM, swirl, L);
    this.spin = gust - move; this.L = L; this.W = this.spin / known(Q, swirl, L); this.rim = max(380, 3.5 * size, 0.9 * this.q.base);
    this.lapse = min(9, max(1, size / 32));                                          // a wide tornado turns slowly, so its time runs faster here
  }
  /** The forward speed stays under 0.6 of the strongest wind: whichever of the two is not being set gives way. */
  set(q) { Object.assign(this.q, q); if (q.move !== undefined && q.gust === undefined) this.q.gust = max(this.q.gust, q.move / 0.6); else this.q.move = min(this.q.move, 0.6 * this.q.gust); this.scale(); }
  /** Another surface. It comes in from ahead; under a tornado that stands still it sweeps past by itself. */
  lay(kind) {
    if (kind === this.next) return; const cut = this.edge - this.gone; if (cut < -this.rim * 1.05 || cut > this.rim * 1.05) this.kind = this.next; else if (cut <= 0) this.kind = this.next;
    this.next = kind; this.edge = this.gone + (this.q.move * this.lapse < 12 ? this.rim : min(this.rim, max(0.5 * this.rim, 2.2 * this.q.size)));
  }
  /** Share of the updraft that is over the new surface. */
  get over() { return ease(-0.45, 0.45, (this.gone - this.edge) / min(this.L, this.rim)); }
  get under() { return this.over > 0.5 ? this.next : this.kind; }
  z0() { const f = this.over; return exp(mix(log(SURFACES[this.kind].z0), log(SURFACES[this.next].z0), f)); }
  kindAt(x) { return x + this.gone > this.edge ? this.next : this.kind; }
  /** Go on by dt seconds of the reader's time. steps: how many steps of the solver may be spent on it. */
  step(dt, steps = 3) {
    const { q, air } = this, real = dt * this.lapse; this.time += real; this.gone += q.move * real; if (q.move * this.lapse < 12) { const c = this.edge - this.gone; if (c > -this.rim * 1.1 && this.edge > -1e8) this.edge -= this.rim * 0.42 * dt; }
    air.swirl += (q.swirl - air.swirl) * min(1, dt * 4); air.rough = this.z0() / this.L; const h = 0.012, pace = min(1.3, max(0.55, this.lapse * this.W / this.L)); this.owed = min(steps * h, (this.owed ?? 0) + pace * dt);
    while (this.owed >= h) { air.step(h); this.blow(h); this.owed -= h; } this.low();
  }
  /** Settle on the present settings at once. */
  settle(units = 7) { const h = 0.012; this.air.swirl = this.q.swirl; this.air.rough = this.z0() / this.L; for (let t = 0; t < units; t += h) { this.air.step(h); if (t > units - 1.5) { this.low(); this.blow(h); } } this.low(); }
  /** What the wind lifts: raised at the floor where it is strong, carried, thrown outward, and falling back. */
  blow(h) {
    const { air, dust, dust2, L, W } = this, { nr, nz, rc, rf, dr, dz, zc } = air, f = this.over, A = SURFACES[this.kind], B = SURFACES[this.next], lift = mix(A.lift, B.lift, f), from = mix(A.from, B.from, f), fall = mix(A.fall, B.fall, f) / W, g = GRAV * L / (W * W);
    air.carry(dust, dust2, nr, nz, .5, .5, false, h, 0, nr, 0, nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {                       // settling and the throw outward, upwind
      const k = j * nr + i, up = j < nz - 1 ? dust2[k + nr] : 0, inn = i ? dust2[k - 1] : 0, v = air.g[k] / rc[i], out = min(3, fall * v * v / (rc[i] * g)), low = i ? min(3, fall * (air.g[k - 1] / rc[i - 1]) ** 2 / (rc[i - 1] * g)) : 0;
      dust[k] = max(0, dust2[k] + h * (min(fall, .4 * dz[j] / h) * (up - dust2[k]) / dz[j] + min(1, .3 * dr[i] / h) * (i ? rf[i] * low * inn / (rc[i] * dr[i]) : 0) - min(1, .3 * dr[i] / h) * rf[i + 1] * out * dust2[k] / (rc[i] * dr[i]) - .25 * dust2[k]));
    }
    for (let i = 0; i < nr; i++) { const v = hypot(this.vt[i], this.vr[i]) + .5 * this.q.move, s = max(0, v / from - 1), t = lift * min(2.2, s * (1 + .5 * s)); for (let j = 0; j < 3; j++) dust[j * nr + i] += (max(dust[j * nr + i], t) - dust[j * nr + i]) * min(1, h * 30); }
  }
  /** Wind 10 m up, by the log law below the lowest cell. */
  low() {
    const { air, L, W } = this, { nr, zc, rc, g, u } = air, U = nr + 1, h = HIGH / L, z0 = air.rough; let j = 0; while (j < zc.length - 2 && zc[j + 1] < h) j++;
    const below = h < zc[0], k = below ? log(1 + h / z0) / log(1 + zc[0] / z0) : 1, f = below ? 0 : min(1, log(h / zc[j]) / log(zc[j + 1] / zc[j])); this.dip = k; let top = 0, at = 0;
    for (let i = 0; i < nr; i++) { const v = j => g[j * nr + i] / rc[i], r = j => .5 * (u[j * U + i] + u[j * U + i + 1]); this.vt[i] = W * k * mix(v(j), v(j + 1), f); this.vr[i] = W * k * mix(r(j), r(j + 1), f); const s = hypot(this.vt[i], this.vr[i]); if (s > top && rc[i] < .6) { top = s; at = i; } }     // the vortex itself, not the air streaming in at the edge
    this.top = top; this.at = rc[at] * L; this.iAt = at;
  }
  /** Wind over the ground at 10 m: rotation and inflow, plus the forward speed inside the core, fading outside. */
  wind(x, y, o) {
    const { rc, nr, a } = this.air, d = hypot(x, y) || 1e-6, r = d / this.L; let t, n;
    if (r >= 1) { t = this.vt[nr - 1] / r; n = this.vr[nr - 1] / r; } else { const q = max(0, (sqrt(1 + 4 * a * (1 + a) * r) - 1) / (2 * a) * nr - .5), i = min(nr - 2, q | 0), f = q - i; t = q <= 0 ? this.vt[0] * r / rc[0] : mix(this.vt[i], this.vt[i + 1], f); n = q <= 0 ? this.vr[0] * r / rc[0] : mix(this.vr[i], this.vr[i + 1], f); }
    const c = this.q.move * (d < this.at ? 1 : min(1, hypot(t, n) / this.top)); o[0] = (-y * t + x * n) / d + c; o[1] = (x * t + y * n) / d; return o;
  }
  /** Rotating wind, inflow, rising wind (m/s) and pressure drop (Pa) at radius r and height z, in m. */
  at3(r, z, o) {
    const { nr, nz, rc, zc, g, u, w, p, a, b, top } = this.air, x = r / this.L, y = min(z / this.L, 1.25), q = min(nr - 1.001, max(0, (sqrt(1 + 4 * a * (1 + a) * min(1, x)) - 1) / (2 * a) * nr - .5)), s = min(nz - 1.001, max(0, (sqrt(1 + 4 * b * (1 + b) * y / top) - 1) / (2 * b) * nz - .5));
    const i = q | 0, j = s | 0, e = q - i, f = s - j, k = j * nr + i, U = nr + 1, l = j * U + i, c = (F, k, n) => mix(mix(F[k], F[k + 1], e), mix(F[k + n], F[k + n + 1], e), f), near = min(1, x / rc[0]);
    o[0] = this.W * c(g, k, nr) / max(x, rc[0]) * (x < rc[0] ? near * near : 1); o[1] = this.W * c(u, l, U) * near; o[2] = this.W * c(w, k, nr); o[3] = AIR * this.W * this.W * c(p, k, nr); return o;
  }
  /** Numbers for the page. */
  facts() {
    const { air, L, W } = this, { nr, nz, rc, zc, g, u, p } = air, U = nr + 1; let best = 0, bi = 0, bj = 0, low = 0; const J = zc.findIndex(z => z > .6), far = p[J * nr + nr - 1];
    for (let j = 0; j < nz && zc[j] < 1.2; j++) for (let i = 0; i < nr; i++) { const k = j * nr + i, v = hypot(g[k] / rc[i], .5 * (u[j * U + i] + u[j * U + i + 1])); if (v > best) { best = v; bi = i; bj = j; } low = min(low, p[k] - far); }
    // the funnel ends where the pressure drop is just enough to cool the air to its dew point
    let foot = this.q.base; for (let z = this.q.base; z > 0; z -= this.q.base / 60) { const o = this.at3(0, z, [0, 0, 0, 0]); if (far * AIR * W * W - o[3] < AIR * GRAV * (this.q.base - z)) break; foot = z; }
    const deep = J * nr, sink = air.w[deep] * W, o = [0, 0]; let wide = 0; for (const s of [-1, 1]) { let y = 0; for (let d = this.at; d < 6 * L; d += L / 60) { let v = 0; for (let k = -6; k <= 6; k++) { this.wind(k / 6 * d, s * d, o); v = max(v, hypot(o[0], o[1])); } if (v < 29.06) break; y = d; } wide += y; }
    return { gust: this.top + this.q.move, radius: this.at, high: { v: best * W, z: zc[bj] * L, r: rc[bi] * L }, drop: -low * AIR * W * W, foot: foot < this.q.base / 40 ? 0 : foot, sink, wide };
  }
}
