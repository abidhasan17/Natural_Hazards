// A downburst: the solver of the tornado chamber without spin, open at the top, closed at the side.
// A lump of cold air under the cloud is heavy, falls, hits the ground and spreads, with a roll at its front.
//
// Same names as in whirl.js, so the same drawing can show it. Meters, m/s. The unit of length is the
// radius of the piece of air that is solved, the unit of speed the square root of that times the pull on the cold air.

import { Chamber } from "./chamber.js";
import { SURFACES } from "./whirl.js";

const { sqrt, hypot, log, exp, min, max } = Math, mix = (a, b, f) => a + (b - a) * f, ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const HIGH = 10;

export class Pour extends Chamber {
  constructor() { super({ top: 0.62, nu: 2.5e-4, mix: 0.012, comb: 0 }); const n = this.nr * this.nz; this.cold = new Float64Array(n); this.cold2 = new Float64Array(n); this.swirl = 0; this.rest(); }
  side() { const { nr, nz, u, w } = this; for (let j = 0; j < nz; j++) u[j * (nr + 1) + nr] = u[j * (nr + 1)] = 0; for (let i = 0; i < nr; i++) w[i] = 0; }
  rest() { this.u.fill(0); this.w.fill(0); this.g.fill(0); this.cold.fill(0); this.lid.fill(0); this.time = 0; }
  /** A lump of cold air: radius a, height of its middle, half its height, how cold (1 is the scale). */
  drop(a, high, tall, much = 1) { const { nr, nz, rc, zc, cold } = this; for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { const d = hypot(rc[i] / a, (zc[j] - high) / tall), f = d < 1 ? (1 - d * d) ** 0.5 : 0; cold[j * nr + i] = max(cold[j * nr + i], much * f); } }
  step(dt) {
    const { nr, nz, zc, zf, dz } = this; this.carry(this.cold, this.cold2, nr, nz, .5, .5, false, dt, 0, nr, 0, nz); [this.cold, this.cold2] = [this.cold2, this.cold];
    for (let j = 1; j <= nz; j++) for (let i = 0; i < nr; i++) { const a = this.cold[min(nz - 1, j) * nr + i], b = this.cold[(j - 1) * nr + i], f = j < nz ? (zf[j] - zc[j - 1]) / (zc[j] - zc[j - 1]) : 0; this.w[j * nr + i] -= dt * mix(b, a, f); }
    return super.step(dt);
  }
}

export class Burst {
  constructor(q = {}) {
    this.air = new Pour(); this.q = { size: 700, cold: 14, move: 6, base: 2200, long: 240, swirl: 0, ...q }; this.gone = 0; this.kind = this.next = q.kind ?? "farm"; this.edge = -1e9; this.time = 0; this.lapse = 9; const n = this.air.nr; this.vt = new Float64Array(n); this.vr = new Float64Array(n); this.dust = new Float64Array(n * this.air.nz); this.dust2 = new Float64Array(n * this.air.nz); this.since = -1; this.set({}); this.low();
  }
  /** Lengths and speeds in meters and m/s. The lump is as deep as it is wide, up to the cloud base. */
  set(q) { Object.assign(this.q, q); const { size, cold, base } = this.q; this.L = max(4200, 5.5 * size); this.pull = 9.81 * cold / 300; this.W = sqrt(this.pull * this.L); this.rim = max(1700, 3.1 * size); this.spin = 1; this.at = size; this.tall = min(size * 0.8, base * 0.3); }
  fall() { const { L, q, tall } = this; this.air.rest(); this.dust.fill(0); this.air.rough = this.z0() / L; this.since = 0; this.feed(); this.peak = 0; this.low(); }
  /** Rain keeps cooling the air under the cloud for a while, so the lump is filled up again. */
  feed() { const { L, q, tall } = this; this.air.drop(q.size / L, (q.base - tall * 1.02) / L, tall / L, min(1, this.since / 40 + 0.25) * min(1, (q.long - this.since) / 40)); }
  lay(kind) { if (kind === this.next) return; this.kind = this.next; this.next = kind; this.edge = this.gone + (this.q.move * this.lapse < 30 ? this.rim : 0.8 * this.rim); }
  get over() { return ease(-0.45, 0.45, (this.gone - this.edge) / this.rim); }
  get under() { return this.over > 0.5 ? this.next : this.kind; }
  z0() { const f = this.over; return exp(mix(log(SURFACES[this.kind].z0), log(SURFACES[this.next].z0), f)); }
  kindAt(x) { return x + this.gone > this.edge ? this.next : this.kind; }
  step(dt) {
    const real = dt * this.lapse, { air, q } = this; this.time += real; this.gone += q.move * real; if (q.move * this.lapse < 30 && this.edge > -1e8 && this.edge - this.gone > -this.rim * 1.1) this.edge -= this.rim * 0.42 * dt; if (this.since < 0) return; this.since += real; air.rough = this.z0() / this.L;
    let left = real * this.W / this.L; while (left > 1e-6) { const h = min(left, 0.012); if (this.since < this.q.long) this.feed(); air.step(h); this.blow(h); left -= h; } this.low(); this.peak = max(this.peak, this.top);
  }
  /** Dust: raised where the wind at the ground is strong, carried along, falling back. */
  blow(h) {
    const { air, dust, dust2, W } = this, { nr, nz, dz } = air, f = this.over, A = SURFACES[this.kind], B = SURFACES[this.next], lift = mix(A.lift, B.lift, f), from = mix(A.from, B.from, f) * 0.62, fall = mix(A.fall, B.fall, f) / W; air.carry(dust, dust2, nr, nz, .5, .5, false, h, 0, nr, 0, nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { const k = j * nr + i; dust[k] = max(0, dust2[k] + h * (min(fall, .4 * dz[j] / h) * ((j < nz - 1 ? dust2[k + nr] : 0) - dust2[k]) / dz[j] - .5 * dust2[k])); } for (let i = 0; i < nr; i++) { const s = max(0, (Math.abs(this.vr[i]) + 0.5 * this.q.move) / from - 1), t = lift * min(1.6, s * 1.4); for (let j = 0; j < 4; j++) dust[j * nr + i] += (max(dust[j * nr + i], t) - dust[j * nr + i]) * min(1, h * 40); }
  }
  /** Outward wind 10 m up, by the log law below the lowest cell. */
  low() {
    const { air, L, W } = this, { nr, zc, rc, u } = air, U = nr + 1, h = HIGH / L, z0 = air.rough; let j = 0; while (j < zc.length - 2 && zc[j + 1] < h) j++; const below = h < zc[0], k = below ? log(1 + h / z0) / log(1 + zc[0] / z0) : 1, f = below ? 0 : min(1, log(h / zc[j]) / log(zc[j + 1] / zc[j])); this.dip = k; let top = 0, at = 0;
    for (let i = 0; i < nr; i++) { const r = j => .5 * (u[j * U + i] + u[j * U + i + 1]); this.vr[i] = W * k * mix(r(j), r(j + 1), f); if (this.vr[i] > top) { top = this.vr[i]; at = i; } } this.top = top; this.ring = rc[at] * L;
  }
  /** Wind over the ground at 10 m: outflow plus the wind the storm moves with. */
  wind(x, y, o) { const { rc, nr, a } = this.air, d = hypot(x, y) || 1e-6, r = d / this.L, q = max(0, (sqrt(1 + 4 * a * (1 + a) * min(1, r)) - 1) / (2 * a) * nr - .5), i = min(nr - 2, q | 0), f = q - i, n = r >= 1 ? 0 : q <= 0 ? this.vr[0] * r / rc[0] : mix(this.vr[i], this.vr[i + 1], f); o[0] = x * n / d + this.q.move; o[1] = y * n / d; return o; }
  at3(r, z, o) {
    const { nr, nz, u, w, cold, a, b, top } = this.air, x = r / this.L, y = min(z / this.L, top * 0.98), q = min(nr - 1.001, max(0, (sqrt(1 + 4 * a * (1 + a) * min(1, x)) - 1) / (2 * a) * nr - .5)), s = min(nz - 1.001, max(0, (sqrt(1 + 4 * b * (1 + b) * y / top) - 1) / (2 * b) * nz - .5)), i = q | 0, j = s | 0, e = q - i, f = s - j, k = j * nr + i, U = nr + 1, l = j * U + i, c = (F, k, n) => mix(mix(F[k], F[k + 1], e), mix(F[k + n], F[k + n + 1], e), f);
    o[0] = 0; o[1] = this.W * c(u, l, U) * min(1, x / this.air.rc[0]); o[2] = this.W * c(w, k, nr); o[3] = c(cold, k, nr); return o;
  }
}
