// The wind of a hurricane, from the pressure down to the ground.
//
// High up the wind goes around the center the way the pressure wants it: Holland's profile. Below,
// friction holds it back and turns it inward. For a storm that is round and stands still over the sea
// that part is solved in full (inflow.js). What the forward motion and the ground change is added with
// the equations of Kepert (2001), linear in the departure from the wind above, and with the drag law
// for whatever lies there. So a coast under the storm is felt: the wind changes as the air crosses it.
// The lowest 60 m follow the log law, and above them the mixing stays what it is at 60 m.
//
// Meters, m/s. The storm sits at 0, 0 and moves along x; y is to its left. It turns against the
// clock, so the strong side is the right one. `gone` is how far it has come over the ground.

import { SURFACES } from "./whirl.js";
import { Inflow } from "./inflow.js";

const { sqrt, hypot, log, exp, min, max, abs, sin, cos, atan2, PI, floor } = Math, mix = (a, b, f) => a + (b - a) * f;
export const NR = 56, NA = 64, KT = 0.514444, LOW = 60, HIGH = 10;
const VON = 0.4, TWIST = 2 * 7.2921e-5 * sin(28 * PI / 180), A0 = 2e4, FAR = 6e5, B0 = log(FAR / A0 + 1);
export const place = s => A0 * (exp(B0 * s) - 1), index = r => log(r / A0 + 1) / B0 * (NR - 1);
const COS = Float64Array.from({ length: NA }, (_, j) => cos(2 * PI * j / NA)), SIN = Float64Array.from({ length: NA }, (_, j) => sin(2 * PI * j / NA));
// Weakening over land: Kaplan and DeMaria (1995), toward 26.7 kt, by 0.095 an hour. Drag of the sea: Wu (1982), up to
// the 0.0026 at which Curcic and Haus (2020) saw it stop rising.
const LAST = 26.7 * KT, FADE = 0.095 / 3600, seaDrag = v => min(0.0026, 0.0008 + 0.000065 * v), seaRough = v => HIGH * exp(-VON / sqrt(seaDrag(v)));

/** Fourier transform of 64 complex numbers, in place. way: -1 there, 1 back. */
const REV = Uint8Array.from({ length: NA }, (_, i) => { let r = 0; for (let b = 0; b < 6; b++) r |= (i >> b & 1) << (5 - b); return r; });
function turn(x, y, way) {
  for (let i = 0; i < NA; i++) { const j = REV[i]; if (j > i) { let t = x[i]; x[i] = x[j]; x[j] = t; t = y[i]; y[i] = y[j]; y[j] = t; } }
  for (let n = 2; n <= NA; n *= 2) { const h = n / 2, q = NA / n; for (let i = 0; i < NA; i += n) for (let k = 0; k < h; k++) { const c = COS[k * q], s = way * SIN[k * q], a = i + k, b = a + h, u = x[b] * c - y[b] * s, v = x[b] * s + y[b] * c; x[b] = x[a] - u; y[b] = y[a] - v; x[a] += u; y[a] += v; } }
}
const F = [0, 1, 2, 3].map(() => new Float64Array(NA));

export class Cyclone {
  constructor(q = {}) {
    const n = NR * NA, state = () => ({ x: new Float64Array(n), y: new Float64Array(n), k: new Float64Array(NR).fill(50), u: new Float32Array(n), v: new Float32Array(n), s: new Float32Array(n).fill(20) });
    // x, y: the departure from the wind above at 60 m, by wave number; k: mixing, m2/s; u, v: wind over the ground at 60 m, outward and around; s: speed at 10 m
    // now: over the ground that is there, sea: over open sea, still: a storm that stands still at sea. All three linear; out: the wind at 10 m after the full solution is joined in.
    const at10 = () => ({ u: new Float32Array(n), v: new Float32Array(n), s: new Float32Array(n), top: 0, ring: 0, side: 0 });
    Object.assign(this, { q: { wind: 60, size: 4e4, tight: 1.35, move: 6, ...q }, land: "farm", ashore: true, gone: 0, edge: 2e5, inland: 0, time: 0, lapse: 1200, part: 1, vm: 75, now: state(), sea: state(), still: state(), out: at10(), clear: at10(), soil: new Float32Array(n).fill(-1), busy: 0, shape: "" });
    for (const k of ["r", "vg", "a", "b", "i", "o"]) this[k] = new Float64Array(NR); for (let i = 0; i < NR; i++) this.r[i] = max(300, place(i / (NR - 1))); this.deep = new Inflow(this.r, LOW, seaRough); this.set({}); while (this.busy) this.work(); this.begin();
  }
  get top() { return this.out.top; } get ring() { return this.out.ring; } get side() { return this.out.side; }
  /** Wind that balances the pressure at radius r, m/s. */
  above(r) { const x = (this.q.size / r) ** this.q.tight, c = this.vm * this.part, h = r * TWIST / 2; return sqrt(c * c * x * exp(1 - x) + h * h) - h; }
  profile() { for (let i = 0; i < NR; i++) { const r = this.r[i], v = this.vg[i] = this.above(r), d = (this.above(r * 1.01) - this.above(r * 0.99)) / (0.02 * r); this.o[i] = v / r; const a = 2 * v / r + TWIST, b = max(0.25 * TWIST, v / r + d + TWIST); this.a[i] = sqrt(a); this.b[i] = sqrt(b); this.i[i] = sqrt(a * b); } }
  /** Set strength (strongest wind at 10 m over open sea, forward motion included), size, reach and forward speed. The wind settles over the next calls of work(). */
  set(q) { Object.assign(this.q, q); this.busy = 420; }
  /** A share of the settling: march the round storm on by some steps, then turn its pressure up or down until the wind at 10 m is the one asked for. */
  work(steps = 30) {
    if (!this.busy) return false; const { sea, still, deep, q } = this, was = this.part, shape = `${q.size}/${q.tight}`; this.part = 1; this.profile(); const fresh = shape !== this.shape; this.solve(still, null, fresh ? 14 : 2, 0);
    if (fresh) { this.shape = shape; const U = new Float64Array(120), V = new Float64Array(120); for (let i = 0; i < NR; i++) { this.lift(still, i, 0, 20, U.fill(0), V.fill(0), 1); deep.k[i] = still.k[i]; deep.v10[i] = still.s[i * NA]; for (let k = 0; k < deep.nz; k++) { const n = min(119, Math.round((deep.z[k] - LOW) / 20)); deep.u[i * deep.nz + k] = U[n]; deep.v[i * deep.nz + k] = V[n] + this.vg[i]; } } }
    for (let n = 0; n < steps; n++) deep.step(this.vg); this.solve(sea, null, fresh ? 14 : 2); const top = this.join(sea, null, this.clear).top, f = min(1.3, max(0.75, (q.wind / top) ** (this.busy > 330 ? 1 : 0.35 * steps / 30))); this.vm *= f;                    // gently: at full strength each correction overshoots
     deep.scale(f); for (const S of [sea, still]) for (let n = 0; n < S.x.length; n++) { S.x[n] *= f; S.y[n] *= f; }
    this.reach = this.gales(this.clear); this.busy = max(0, this.busy - steps); this.part = was; this.profile(); this.ground(); this.settle(3, 1); return true;
  }
  shore(y) { return this.edge + 14e3 * sin(y * 21e-6) + 7e3 * sin(y * 63e-6 + 1.3) + 3e3 * sin(y * 17e-5 + 0.4); }
  /** True where there is land, in meters from the storm. */
  dry(x, y) { return this.ashore && x + this.gone > this.shore(y); }
  /** What lies under each point of the grid. True if that has changed. */
  ground() { const z = SURFACES[this.land].z0, { soil } = this; let k = 0, any = false; for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++, k++) { const n = this.dry(this.r[i] * COS[j], this.r[i] * SIN[j]) ? Math.fround(z) : -1; if (n !== soil[k]) { soil[k] = n; any = true; } } return any; }
  settle(times, again = 0) { if (again) this.solve(this.still, null, again, 0); this.solve(this.now, this.soil, times); this.join(this.now, this.soil, this.out); }
  /** Drag and mixing brought into balance, radius by radius. soil: roughness length, below 0 over the sea; c: forward speed. */
  solve(S, soil, times = 3, c = this.q.move) {
    const { x, y, k: mixing, u, v, s } = S, [fx, fy, gx, gy] = F;
    for (let i = 0; i < NR; i++) {
      const o = i * NA, sa = this.a[i], sb = this.b[i], vg = this.vg[i], I = this.i[i], om = this.o[i];
      for (let t = 0; t <= times; t++) {
        for (let n = 0; n < NA; n++) { fx[n] = x[o + n]; fy[n] = y[o + n]; } turn(fx, fy, 1); let most = 0, pull = 0;
        for (let j = 0; j < NA; j++) {
          const k = o + j, U = fx[j] / sb + c * COS[j], V = fy[j] / sa + vg - c * SIN[j], w = hypot(U, V), z0 = soil && soil[k] > 0 ? soil[k] : seaRough(s[k]), l = log(LOW / z0), cd = (VON / l) ** 2, D = cd * w; u[k] = U; v[k] = V; s[k] = w * log(HIGH / z0) / l; if (D > most) most = D; pull += VON * w / l; gx[j] = D * sb * U; gy[j] = D * sa * V;
        }
        if (t === times) break; turn(gx, gy, -1); const st = most * 1.2, K = mixing[i] = max(5, 0.5 * (mixing[i] + VON * LOW * pull / NA));
        for (let n = 0; n < NA; n++) { const g = (n < NA / 2 ? n : n - NA) * om + I, q = K * max(4e-4, sqrt(abs(g) / (2 * K))), kr = q + st, ki = g < 0 ? -q : q, d = kr * kr + ki * ki, a = st * x[o + n] - gx[n] / NA, b = st * y[o + n] - gy[n] / NA; x[o + n] = (a * kr + b * ki) / d; y[o + n] = (b * kr - a * ki) / d; }
      }
    }
  }
  /** The full solution of the round storm, plus what motion and ground change in the linear one, brought down to 10 m over the ground at each place. */
  join(S, soil, out) {
    const { deep, still, part } = this, nz = deep.nz; let top = 0, ring = 0, side = 0;
    for (let i = 0; i < NR; i++) { const o = i * NA, du = part * deep.u[i * nz] - still.u[o], dv = part * deep.v[i * nz] - still.v[o]; for (let j = 0; j < NA; j++) { const k = o + j, U = S.u[k] + du, V = S.v[k] + dv, w = hypot(U, V), z0 = soil && soil[k] > 0 ? soil[k] : seaRough(out.s[k] || S.s[k]), f = log(HIGH / z0) / log(LOW / z0); out.u[k] = U * f; out.v[k] = V * f; out.s[k] = w * f; if (out.s[k] > top) { top = out.s[k]; ring = this.r[i]; side = j; } } }
    return Object.assign(out, { top, ring, side });
  }
  /** How far the gales, 34 kt at 10 m, reach to the right and to the left. */
  gales(S = this.out, limit = 34 * KT) { const one = j => { for (let i = NR - 2; i > 0; i--) if (S.s[i * NA + j] >= limit) return this.r[i]; return 0; }; return [one(NA * 3 / 4), one(NA / 4)]; }
  /** Put the storm out at sea again. */
  begin() { this.gone = 0; this.inland = 0; this.part = 1; this.edge = this.ashore ? min(17e4, max(6e4, 22 * this.q.move * this.lapse)) : 1e9; this.profile(); this.ground(); this.settle(12, 6); }
  lay(kind) { this.ashore = kind !== "water"; if (this.ashore) this.land = kind; this.begin(); }
  step(dt) {
    const T = dt * this.lapse; this.time += dt; this.gone += this.q.move * T; if (!this.ashore) return; const over = this.dry(0, 0);
    if (over) { this.inland += T; this.part = min(1, (LAST + max(0, this.q.wind - LAST) * exp(-FADE * this.inland)) / max(LAST, this.q.wind)); this.profile(); } if (this.ground() || over) this.settle(2, over ? 1 : 0);
  }
  /** Wind over the ground at 10 m: [x, y] in m/s. */
  wind(x, y, w) { const { u, v } = this.out, r = hypot(x, y) || 1, p = min(NR - 1.001, max(0, index(r))), i = floor(p), e = p - i, q = ((atan2(y, x) / (2 * PI) + 1) % 1) * NA, j = floor(q) % NA, f = q - floor(q), J = (j + 1) % NA, at = G => mix(mix(G[i * NA + j], G[i * NA + J], f), mix(G[(i + 1) * NA + j], G[(i + 1) * NA + J], f), e), a = at(u), b = at(v); w[0] = (x * a - y * b) / r; w[1] = (y * a + x * b) / r; return w; }
  /** Add the departure from the wind above, from the linear solution S, at 60 m and every dz over it. waves: 1 for the round part alone. */
  lift({ x, y, k: mixing }, i, angle, dz, U, V, part, waves = 1) {
    const o = i * NA, I = this.i[i], om = this.o[i], sa = this.a[i], sb = this.b[i], K = mixing[i], m = U.length;
    for (let n = 0; n < waves; n++) { const w = n < NA / 2 ? n : n - NA, g = w * om + I, q = max(4e-4, sqrt(abs(g) / (2 * K))), t = q * dz * (g < 0 ? -1 : 1), E = exp(-q * dz), cr = E * cos(t), ci = -E * sin(t), ca = cos(w * angle), sn = sin(w * angle); let X = x[o + n] * ca - y[o + n] * sn, Y = x[o + n] * sn + y[o + n] * ca; for (let k = 0; k < m; k++) { U[k] += part * X / sb; V[k] += part * Y / sa; const z = X * cr - Y * ci; Y = X * ci + Y * cr; X = z; } }
  }
  /** Wind over the ground at one place, 60 m up and every dz above that: fills U (outward) and V (around). */
  column(r, angle, dz, U, V) {
    const p = min(NR - 1.001, max(0, index(r))), i0 = floor(p), e = p - i0, c = this.q.move, two = [0, 0]; U.fill(0); V.fill(0);
    for (const [i, part] of [[i0, 1 - e], [i0 + 1, e]]) { this.lift(this.now, i, angle, dz, U, V, part, NA); this.lift(this.still, i, angle, dz, U, V, -part); for (let k = 0; k < U.length; k++) { this.deep.get(i, LOW + k * dz, two); U[k] += part * (this.part * two[0] + c * cos(angle)); V[k] += part * (this.part * two[1] - c * sin(angle)); } }
  }
  /** Roughness length under a place, given the wind at 10 m there. */
  under(x, y, v) { return this.dry(x, y) ? SURFACES[this.land].z0 : seaRough(v); }
}
