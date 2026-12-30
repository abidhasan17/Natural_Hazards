// The lowest two kilometers of a round storm over the sea, solved in full: the air spirals in under
// the balanced wind, carries its own momentum with it, and turns up near the eye. The pressure is
// given; wind, mixing and drag are not. Height by height and ring by ring, marched until it settles,
// each ring with the time step it can take.
//
// This is the part that linear equations leave out: air that comes in fast enough overshoots, so the
// wind has a maximum a few hundred meters up, and it is stronger at the ground.

const { sqrt, hypot, log, exp, min, max, abs, sin, PI } = Math, VON = 0.4, TWIST = 2 * 7.2921e-5 * sin(28 * PI / 180);

export class Inflow {
  /** r: the rings, m; low: top of the layer with the log law, m; rough(v): roughness length of the sea for a wind at 10 m. */
  constructor(r, low, rough) {
    const nz = 22, n = r.length * nz; Object.assign(this, { r, low, rough, nr: r.length, nz, z: Float64Array.from({ length: nz }, (_, k) => low + 48 * (1.085 ** k - 1) / 0.085), full: 1 });
    for (const k of ["u", "v", "u2", "v2", "w"]) this[k] = new Float64Array(n); this.k = new Float64Array(r.length).fill(50); this.v10 = new Float64Array(r.length).fill(20); for (const k of ["A", "B", "C", "P", "Q"]) this[k] = new Float64Array(nz);
  }
  scale(f) { for (let n = 0; n < this.u.length; n++) { this.u[n] *= f; this.v[n] *= f; } }
  /** One step toward the settled wind. vg: balanced wind at each ring. pace: 0 for steps of 20 s everywhere, 1 for the longest each ring can take. */
  step(vg, pace = 1) {
    const { r, z, nr, nz, u, v, u2, v2, w, low, full, A, B, C, P, Q } = this, at = (F, i, k, dir) => {                        // slope along r, taken from where the air comes
      const n = i * nz + k; if (dir < 0) { const a = r[i + 1] - r[i], d1 = (F[n + nz] - F[n]) / a; if (i + 2 >= nr) return d1; const b = r[i + 2] - r[i + 1], d2 = (F[n + 2 * nz] - F[n + nz]) / b, g = d1 - (d2 - d1) * a / (a + b); return d1 * d2 <= 0 ? d1 : d1 > 0 ? min(2 * d1, max(0, g)) : max(2 * d1, min(0, g)); }
      const a = r[i] - r[i - 1], d1 = (F[n] - F[n - nz]) / a; if (i < 2) return d1; const b = r[i - 1] - r[i - 2], d2 = (F[n - nz] - F[n - 2 * nz]) / b, g = d1 - (d2 - d1) * a / (a + b); return d1 * d2 <= 0 ? d1 : d1 > 0 ? min(2 * d1, max(0, g)) : max(2 * d1, min(0, g)); };
    const bottom = (full ? 0.9 * low : 0) + (z[1] - z[0]) / 2;                                                                                       // the lowest level stands for all the air below it, too
    // rising air, between the levels: what flows together below has to go up
    for (let i = 1; i < nr - 1; i++) { let up = 0; for (let k = 0; k < nz; k++) { const n = i * nz + k, div = (r[i + 1] * u[n + nz] - r[i - 1] * u[n - nz]) / (r[i] * (r[i + 1] - r[i - 1])), h = k ? k < nz - 1 ? (z[k + 1] - z[k - 1]) / 2 : (z[k] - z[k - 1]) / 2 : bottom; up -= h * div; w[n] = full * up; } }
    for (let i = 1; i < nr - 1; i++) {
      const o = i * nz, sp = hypot(u[o], v[o]), l = log(low / this.rough(this.v10[i])), z0 = low / exp(l), cd = (VON / l) ** 2; this.v10[i] = sp * log(10 / z0) / l; const K = this.k[i] += 0.1 * (max(5, VON * low * VON * sp / l) - this.k[i]), dr = r[i + 1] - r[i - 1], wide = 1500, spin = sqrt(max(TWIST * TWIST / 4, (2 * vg[i] / r[i] + TWIST) * (vg[i] / r[i] + (vg[i + 1] - vg[i - 1]) / dr + TWIST))); let quick = 1; for (let k = 0; k < nz; k++) quick = max(quick, abs(u[o + k])); const dt = pace ? min(0.3 / spin, 0.25 * dr / quick) : 20;
      // rows of the implicit part: mixing, rising air and drag
      for (let k = 0; k < nz; k++) {
        const h = k ? k < nz - 1 ? (z[k + 1] - z[k - 1]) / 2 : (z[k] - z[k - 1]) / 2 : bottom, a = k ? z[k] - z[k - 1] : 1, b = k < nz - 1 ? z[k + 1] - z[k] : 1, wa = k ? w[o + k - 1] : 0, wb = k < nz - 1 ? w[o + k] : min(0, w[o + k]), ka = k ? K / a / h : 0, kb = k < nz - 1 ? K / b / h : 0;
        // half of each slope from above and below, all from upwind where the air rises faster than it mixes
        const fa = k ? abs(wa) * a > 2 * K ? wa > 0 ? 1 : 0 : 0.5 : 0, fb = k < nz - 1 ? abs(wb) * b > 2 * K ? wb < 0 ? 1 : 0 : 0.5 : 0; A[k] = k ? -ka - fa * wa / a : 0; C[k] = k < nz - 1 ? -kb + fb * wb / b : 0; B[k] = 1 / dt - A[k] - C[k] + (k ? 0 : cd * sp / h) + (k === nz - 1 ? max(0, -wb) / 200 : 0);
      }
      for (let k = 0; k < nz; k++) { const n = o + k, U = u[n], V = v[n], turn = V / r[i] + TWIST, side = (F, n) => 2 * wide * ((F[n + nz] - F[n]) / (r[i + 1] - r[i]) - (F[n] - F[n - nz]) / (r[i] - r[i - 1])) / dr; P[k] = U / dt + (full ? -U * at(u, i, k, U) + side(u, n) : 0); Q[k] = V / dt - (full ? U * (at(v, i, k, U) + turn) - side(v, n) : U * (vg[i] / r[i] + (vg[i + 1] - vg[i - 1]) / dr + TWIST)); if (k === nz - 1) Q[k] += max(0, -w[n]) / 200 * vg[i]; }
      const solve = (R, out) => { const c = this.c ??= new Float64Array(nz); let m = B[0]; out[o] = R[0] / m; for (let k = 1; k < nz; k++) { c[k] = C[k - 1] / m; m = B[k] - A[k] * c[k]; out[o + k] = (R[k] - A[k] * out[o + k - 1]) / m; } for (let k = nz - 2; k >= 0; k--) out[o + k] -= c[k + 1] * out[o + k + 1]; };
      solve(Q, v2); for (let k = 0; k < nz; k++) { const V = v2[o + k], G = vg[i]; P[k] += full ? (V * V - G * G) / r[i] + TWIST * (V - G) : (2 * G / r[i] + TWIST) * (V - G); } solve(P, u2);
    }
    for (let k = 0; k < nz; k++) { u2[k] = 0; v2[k] = vg[0]; const o = (nr - 1) * nz; u2[o + k] = u[o + k]; v2[o + k] = v[o + k]; } [this.u, this.u2] = [u2, u]; [this.v, this.v2] = [v2, v];
  }
  /** Outward and around at ring i and height z: fills p[0], p[1]. */
  get(i, height, p) { const { z, nz } = this, o = i * nz; let k = 0; while (k < nz - 2 && z[k + 1] < height) k++; const f = min(1, max(0, (height - z[k]) / (z[k + 1] - z[k]))); p[0] = this.u[o + k] * (1 - f) + this.u[o + k + 1] * f; p[1] = this.v[o + k] * (1 - f) + this.v[o + k + 1] * f; return p; }
}
