// A tornado chamber, solved while you watch.
//
// Air comes in through the side of a drum, turning, and leaves through a honeycomb at the top, as in
// the chamber Ward built in 1972 and the large ones used today. The flow is taken as round (nothing
// changes around the axis), so two dimensions are enough: r outward, z up. Solved are the momentum
// equations with drag at the floor and the condition that no air is created or lost.
//
// The honeycomb takes a pressure of `comb` times the square of the wind through it. That number decides
// at which swirl air starts to sink down the middle: with 3 it comes from the top at a swirl ratio of
// about 0.42, as Jing and others measured in 2025. Nothing else here is tuned to a measurement.
//
// Units: the radius of the updraft is 1 and its mean speed is 1. The swirl ratio is then simply the
// circulation of the inflow, S = G / (r0 w), and the floor is described by its roughness length over
// that radius. The page turns this into meters and meters per second afterwards.
//
// Method: semi-Lagrangian advection with limited cubic interpolation; implicit mixing in the vertical
// (mixing length); log-law drag at the lowest cell; exact pressure solve by eigenvectors in z and a
// tridiagonal system in r. Grid lines crowd toward the axis and the floor.

const KARMAN = 0.4, { sqrt, abs, min, max, log } = Math;

export class Chamber {
  constructor({ nr = 64, nz = 44, top = 1.8, inlet = 1, nu = 1.2e-3, mix = 0.03, comb = 3 } = {}) {
    Object.assign(this, { nr, nz, top, inlet, nu, mix, comb, swirl: 0.4, rough: 3e-5, time: 0 });
    const a = this.a = 2.2, b = this.b = 7, R = x => (x + a * x * x) / (1 + a), Z = x => top * (x + b * x * x) / (1 + b), line = (n, f) => Float64Array.from({ length: n }, (_, i) => f(i));
    this.rf = line(nr + 1, i => R(i / nr)); this.rc = line(nr, i => R((i + .5) / nr)); this.zf = line(nz + 1, j => Z(j / nz)); this.zc = line(nz, j => Z((j + .5) / nz));
    this.dr = line(nr, i => this.rf[i + 1] - this.rf[i]); this.dz = line(nz, j => this.zf[j + 1] - this.zf[j]);
    const f = n => new Float64Array(n); this.u = f((nr + 1) * nz); this.w = f(nr * (nz + 1)); this.g = f(nr * nz); this.p = f(nr * nz);
    this.u2 = f((nr + 1) * nz); this.w2 = f(nr * (nz + 1)); this.g2 = f(nr * nz); this.vt = f((nr + 1) * (nz + 1)); this.q = f(nr * nz); this.h = f(nr * nz); this.c = f(max(nr, nz) + 1); this.d = f(max(nr, nz) + 1); this.pad = f((nr + 5) * (nz + 5)); this.lid = f(nr);
    this.modes(); this.still();
  }
  /** Start: plain flow toward the axis and up, with the swirl of the inflow everywhere outside the core. */
  still() {
    const { nr, nz, rf, rc, zc, zf, inlet } = this;
    for (let j = 0; j < nz; j++) for (let i = 0; i <= nr; i++) this.u[j * (nr + 1) + i] = zc[j] < inlet ? -rf[i] / (2 * inlet) : 0;
    this.side(); for (let i = 0; i < nr; i++) { this.w[i] = 0; for (let j = 0; j < nz; j++) this.w[(j + 1) * nr + i] = this.w[j * nr + i] - this.dz[j] * (rf[i + 1] * this.u[j * (nr + 1) + i + 1] - rf[i] * this.u[j * (nr + 1) + i]) / (rc[i] * this.dr[i]); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) this.g[j * nr + i] = this.swirl * (1 - Math.exp(-((rc[i] / .22) ** 2)));
  }
  /** Inflow through the side. It leaves through the honeycomb at the top. */
  side() {
    const { nr, nz, zc, dz, inlet, u, w } = this; let q = 0;
    for (let j = 0; j < nz; j++) { const s = zc[j] < inlet ? 1 : 0; u[j * (nr + 1) + nr] = -s; u[j * (nr + 1)] = 0; q += s * dz[j]; }
    const k = .5 / q; for (let j = 0; j < nz; j++) u[j * (nr + 1) + nr] *= k;
    for (let i = 0; i < nr; i++) w[i] = 0;
  }
  /** Eigenvectors of the vertical part of the Laplacian (Jacobi rotations). */
  modes() {
    const { nz, dz, zc } = this, n = nz, A = Array.from({ length: n }, () => new Float64Array(n)), V = A.map((_, i) => { const v = new Float64Array(n); v[i] = 1; return v; });
    for (let j = 0; j < n - 1; j++) { const k = 1 / (zc[j + 1] - zc[j]); A[j][j] -= k / dz[j]; A[j + 1][j + 1] -= k / dz[j + 1]; A[j][j + 1] = A[j + 1][j] = k / sqrt(dz[j] * dz[j + 1]); }
    A[n - 1][n - 1] -= 1 / ((this.top - zc[n - 1]) * dz[n - 1]);
    for (let sweep = 0; sweep < 14; sweep++) for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const x = A[p][q]; if (abs(x) < 1e-13) continue;
      const th = (A[q][q] - A[p][p]) / (2 * x), t = Math.sign(th || 1) / (abs(th) + sqrt(th * th + 1)), c = 1 / sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
    }
    this.lam = Float64Array.from({ length: n }, (_, k) => A[k][k]); this.to = new Float64Array(n * n); this.back = new Float64Array(n * n);
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) { this.to[k * n + j] = V[j][k] * sqrt(dz[j]); this.back[j * n + k] = V[j][k] / sqrt(dz[j]); }
  }
  /** Take the divergence out of the flow. The pressure that does it is the pressure of the air. */
  project(dt) {
    const { nr, nz, rf, rc, dr, dz, zc, u, w, q, h, p, lam, to, back, c, d, lid } = this, gap = this.top - zc[nz - 1];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) q[j * nr + i] = ((rf[i + 1] * u[j * (nr + 1) + i + 1] - rf[i] * u[j * (nr + 1) + i]) / (rc[i] * dr[i]) + (w[(j + 1) * nr + i] - w[j * nr + i]) / dz[j]) / dt;
    // the honeycomb: the pressure under it is the loss of the air going through, up or down
    for (let i = 0; i < nr; i++) { const t = w[nz * nr + i]; lid[i] += .4 * (this.comb * t * abs(t) - lid[i]); q[(nz - 1) * nr + i] -= lid[i] / (gap * dz[nz - 1]); }
    h.fill(0); for (let k = 0; k < nz; k++) for (let j = 0; j < nz; j++) { const t = to[k * nz + j]; for (let i = 0, a = k * nr, b = j * nr; i < nr; i++) h[a + i] += t * q[b + i]; }
    for (let k = 0; k < nz; k++) {
      const s = k * nr;
      for (let i = 0; i < nr; i++) {
        const lo = i ? rf[i] / (rc[i] * dr[i] * (rc[i] - rc[i - 1])) : 0, hi = i < nr - 1 ? rf[i + 1] / (rc[i] * dr[i] * (rc[i + 1] - rc[i])) : 0; const m = -lo - hi + lam[k];
        const e = m - lo * (i ? c[i - 1] : 0); c[i] = hi / e; d[i] = (h[s + i] - lo * (i ? d[i - 1] : 0)) / e;
      }
      for (let i = nr - 1; i >= 0; i--) h[s + i] = d[i] - (i < nr - 1 ? c[i] * h[s + i + 1] : 0);
    }
    p.fill(0); for (let j = 0; j < nz; j++) for (let k = 0; k < nz; k++) { const t = back[j * nz + k]; for (let i = 0, a = j * nr, b = k * nr; i < nr; i++) p[a + i] += t * h[b + i]; }
    for (let j = 0; j < nz; j++) for (let i = 1; i < nr; i++) u[j * (nr + 1) + i] -= dt * (p[j * nr + i] - p[j * nr + i - 1]) / (rc[i] - rc[i - 1]);
    for (let j = 1; j < nz; j++) for (let i = 0; i < nr; i++) w[j * nr + i] -= dt * (p[j * nr + i] - p[(j - 1) * nr + i]) / (zc[j] - zc[j - 1]);
    for (let i = 0; i < nr; i++) w[nz * nr + i] -= dt * (lid[i] - p[(nz - 1) * nr + i]) / gap;
  }
  /** A copy of a field with two extra columns and rows on every side, so the interpolation needs no special cases. */
  frame(f, nx, ny, ox, odd, still) {
    const W = nx + 4, P = this.pad, sign = odd ? -1 : 1;
    for (let j = 0; j < ny; j++) { const a = j * nx, b = (j + 2) * W + 2; for (let i = 0; i < nx; i++) P[b + i] = f[a + i]; P[b - 1] = sign * f[a + (ox ? 0 : 1)]; P[b - 2] = sign * f[a + (ox ? 1 : 2)]; P[b + nx] = P[b + nx + 1] = f[a + nx - 1]; }
    P.copyWithin(0, 2 * W, 3 * W); P.copyWithin(W, 2 * W, 3 * W); P.copyWithin((ny + 2) * W, (ny + 1) * W, (ny + 2) * W); P.copyWithin((ny + 3) * W, (ny + 1) * W, (ny + 2) * W);
    if (still) for (let i = 0; i < nx; i++) if (this.w[this.nz * nx + i] < 0) P[(ny + 2) * W + 2 + i] = P[(ny + 3) * W + 2 + i] = 0;                  // air that comes down through the honeycomb does not turn
  }
  /** Carry a field along the flow. ox, oz: where its points sit in a cell; odd: it changes sign across the axis. */
  carry(from, into, nx, ny, ox, oz, odd, dt, i0, i1, j0, j1, still = false) {
    this.frame(from, nx, ny, ox, odd, still);
    const { nr, nz, a, b, top, u, w } = this, P = this.pad, ka = 4 * a * (1 + a), kb = 4 * b * (1 + b) / top, ia = nr / (2 * a), ib = nz / (2 * b), R = ox ? this.rc : this.rf, Z = oz ? this.zc : this.zf, U = nr + 1, W = nx + 4;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const r = R[i], z = Z[j]; let rr = r, zz = z, vu = 0, vw = 0;
      for (let pass = 0; pass < 2; pass++) {                                         // the wind here, then the wind half a step back
        const x = (sqrt(1 + ka * rr) - 1) * ia, y = (sqrt(1 + kb * zz) - 1) * ib; let m = x < nr - 1 ? x | 0 : nr - 1, yy = y > .5 ? y - .5 : 0, n = yy < nz - 2 ? yy | 0 : nz - 2, s = x - m, t = yy - n < 1 ? yy - n : 1, k = n * U + m;
        vu = (u[k] * (1 - s) + u[k + 1] * s) * (1 - t) + (u[k + U] * (1 - s) + u[k + U + 1] * s) * t;
        const xx = x > .5 ? x - .5 : 0; m = xx < nr - 2 ? xx | 0 : nr - 2; n = y < nz - 1 ? y | 0 : nz - 1; s = xx - m < 1 ? xx - m : 1; t = y - n; k = n * nr + m;
        vw = (w[k] * (1 - s) + w[k + 1] * s) * (1 - t) + (w[k + nr] * (1 - s) + w[k + nr + 1] * s) * t;
        const h = pass ? dt : .5 * dt; rr = r - h * vu; zz = z - h * vw; if (!pass && rr < 0) rr = -rr; if (rr > 1) rr = 1; if (zz < 0) zz = 0; else if (zz > top) zz = top;
      }
      const flip = rr < 0; if (flip) rr = -rr;
      const x = (sqrt(1 + ka * rr) - 1) * ia - ox, y = (sqrt(1 + kb * zz) - 1) * ib - oz; let m = Math.floor(x), n = Math.floor(y); if (m > nx - 2) m = nx - 2; if (n > ny - 2) n = ny - 2; else if (n < 0) n = 0;
      const s = x - m < 1 ? x - m : 1, t = y < 0 ? 0 : y - n < 1 ? y - n : 1, s2 = s * s, s3 = s2 * s, t2 = t * t, t3 = t2 * t, A = -.5 * s3 + s2 - .5 * s, B = 1.5 * s3 - 2.5 * s2 + 1, C = -1.5 * s3 + 2 * s2 + .5 * s, D = .5 * s3 - .5 * s2;
      const k = (n + 2) * W + m + 2, l = k + W, o = k - W, q = l + W, f0 = P[k], f1 = P[k + 1], f2 = P[l], f3 = P[l + 1];
      let v = (-.5 * t3 + t2 - .5 * t) * (A * P[o - 1] + B * P[o] + C * P[o + 1] + D * P[o + 2]) + (1.5 * t3 - 2.5 * t2 + 1) * (A * P[k - 1] + B * f0 + C * f1 + D * P[k + 2]) + (-1.5 * t3 + 2 * t2 + .5 * t) * (A * P[l - 1] + B * f2 + C * f3 + D * P[l + 2]) + (.5 * t3 - .5 * t2) * (A * P[q - 1] + B * P[q] + C * P[q + 1] + D * P[q + 2]);
      let lo = f0 < f1 ? f0 : f1, hi = f0 < f1 ? f1 : f0; if (f2 < lo) lo = f2; else if (f2 > hi) hi = f2; if (f3 < lo) lo = f3; else if (f3 > hi) hi = f3;
      v = v < lo ? lo : v > hi ? hi : v; into[j * nx + i] = flip && odd ? -v : v;
    }
  }
  /** Coefficients of the mixing along r for u, for the circulation and for w. They change only with the time step. */
  across(k) {
    if (this.mixed?.k === k) return this.mixed;
    const { nr, rf, rc, dr } = this, f = () => new Float64Array(nr + 1), o = { k, Lu: f(), Du: f(), Hu: f(), Lg: f(), Dg: f(), Hg: f(), Lw: f(), Dw: f(), Hw: f() };
    for (let i = 1; i < nr; i++) { const e = k / (rc[i] - rc[i - 1]); o.Lu[i] = e * rf[i - 1] / (rc[i - 1] * dr[i - 1]); o.Hu[i] = e * rf[i + 1] / (rc[i] * dr[i]); o.Du[i] = 1 + e * rf[i] * (1 / (rc[i] * dr[i]) + 1 / (rc[i - 1] * dr[i - 1])); }
    for (let i = 0; i < nr; i++) {
      const e = k / dr[i], out = i < nr - 1 ? 1 / (rc[i + 1] - rc[i]) : 0, inn = i ? 1 / (rc[i] - rc[i - 1]) : 0;
      o.Lg[i] = i ? e * rc[i] * inn / rf[i] : 0; o.Hg[i] = e * rc[i] * out / rf[i + 1]; o.Dg[i] = 1 + o.Lg[i] + o.Hg[i] + (i ? 0 : 2 * e / rc[0]); o.Lw[i] = e * rf[i] * inn / rc[i]; o.Hw[i] = e * rf[i + 1] * out / rc[i]; o.Dw[i] = 1 + o.Lw[i] + o.Hw[i];
    }
    return this.mixed = o;
  }
  /** One step. Returns the largest number of cells the air crossed, to steer the time step. */
  step(dt) {
    const { nr, nz, rf, rc, zc, zf, dz, dr, nu, mix, vt, c, d } = this, U = nr + 1; this.side();
    // turbulent mixing in the vertical, from the shear of the horizontal wind
    for (let j = 1; j < nz; j++) { const l = KARMAN * (zf[j] + this.rough), len = l / (1 + l / mix), k = 1 / (zc[j] - zc[j - 1]); for (let i = 0; i <= nr; i++) { const m = min(i, nr - 1), du = (this.u[j * U + i] - this.u[(j - 1) * U + i]) * k, dv = (this.g[j * nr + m] - this.g[(j - 1) * nr + m]) / rc[m] * k; vt[j * U + i] = nu + len * len * sqrt(du * du + dv * dv); } }
    this.carry(this.g, this.g2, nr, nz, .5, .5, false, dt, 0, nr, 0, nz, true); this.carry(this.u, this.u2, U, nz, 0, .5, true, dt, 1, nr, 0, nz); this.carry(this.w, this.w2, nr, nz + 1, .5, 0, false, dt, 0, nr, 1, nz + 1);
    // the pull outward of the turning air, then mixing along r (implicit)
    const { u2, w2, g2 } = this; for (let j = 0; j < nz; j++) for (let i = 1; i < nr; i++) { const g = .5 * (g2[j * nr + i] + g2[j * nr + i - 1]), r = rf[i]; u2[j * U + i] += dt * g * g / (r * r * r); }
    const row = (f, at, i0, n, L, D, H) => {                                         // L, D, H: the three diagonals; the last point is held
      for (let i = i0; i < n; i++) { const m = D[i] - (i > i0 ? L[i] * c[i - 1] : 0); c[i] = H[i] / m; d[i] = (f[at + i] + (i > i0 ? L[i] * d[i - 1] : 0)) / m; }
      for (let i = n - 1; i >= i0; i--) f[at + i] = d[i] + c[i] * f[at + i + 1];
    };
    const { Lu, Du, Hu, Lg, Dg, Hg, Lw, Dw, Hw } = this.across(dt * nu);
    for (let j = 0; j < nz; j++) { row(u2, j * U, 1, nr, Lu, Du, Hu); row(g2, j * nr, 0, nr - 1, Lg, Dg, Hg); if (j) row(w2, j * nr, 0, nr - 1, Lw, Dw, Hw); }
    for (let j = 0; j < nz; j++) if (zc[j] < this.inlet) this.g2[j * nr + nr - 1] += (this.swirl - this.g2[j * nr + nr - 1]) * min(1, dt * 20);
    // drag at the floor and mixing up through the column, implicit
    const cd = (KARMAN / log(1 + zc[0] / this.rough)) ** 2; this.cd = cd;
    const column = (f, n, i, speed) => {
      for (let j = 0; j < nz; j++) { const lo = j ? dt * vt[j * U + i] / (dz[j] * (zc[j] - zc[j - 1])) : 0, hi = j < nz - 1 ? dt * vt[(j + 1) * U + i] / (dz[j] * (zc[j + 1] - zc[j])) : 0, m = 1 + lo + hi + (j ? 0 : dt * cd * speed / dz[0]) + lo * (j ? c[j - 1] : 0); c[j] = -hi / m; d[j] = (f[j * n + i] + lo * (j ? d[j - 1] : 0)) / m; }
      for (let j = nz - 1; j >= 0; j--) f[j * n + i] = d[j] - (j < nz - 1 ? c[j] * f[(j + 1) * n + i] : 0);
    };
    for (let i = 0; i <= nr; i++) { const m = min(i, nr - 1), v = this.g2[m] / rc[m]; if (i && i < nr) column(this.u2, U, i, sqrt(this.u2[i] ** 2 + v * v)); }
    for (let i = 0; i < nr; i++) column(this.g2, nr, i, sqrt((.5 * (this.u2[i] + this.u2[i + 1])) ** 2 + (this.g2[i] / rc[i]) ** 2));
    // near the top the flow is straightened, as by the honeycomb under the fans
    for (let j = 0; j < nz; j++) { const s = max(0, (zc[j] / this.top - .82) / .18), k = 1 / (1 + dt * 12 * s * s); for (let i = 1; i < nr; i++) this.u2[j * U + i] *= k; }
    [this.u, this.u2] = [this.u2, this.u]; [this.w, this.w2] = [this.w2, this.w]; [this.g, this.g2] = [this.g2, this.g]; this.side(); this.project(dt); this.time += dt;
    let fast = 0; for (let j = 1; j < nz; j += 2) for (let i = 1; i < nr; i++) fast = max(fast, abs(this.u[j * U + i]) / dr[i], abs(this.w[j * nr + i]) / dz[j]); return fast * dt;
  }
}
