// Water running over land: the shallow-water equations on a square grid.
//
// Depth sits in the middle of the cells, the speeds on their sides. Water moves with the depth it comes
// from (upwind), momentum is carried in the conservative form of Stelling and Duinmeijer (2003), so
// bores and flooding fronts move at the right speed, and the ground slows it by Manning's law.
//
// b: ground, h: depth, u: speed through the right side of a cell, v: through its upper side, all SI.

const G = 9.81, { min, max, abs, sqrt } = Math;

export class Shallow {
  constructor(n, dx, m = n) { Object.assign(this, { n, m, dx, time: 0, dry: 0.003 }); for (const k of ["b", "h", "u", "v", "qx", "qy", "un", "vn", "top"]) this[k] = new Float32Array(n * m); this.rough = new Float32Array(n * m).fill(0.03); this.walls = true; }
  /** The longest step that is still safe, s. */
  limit() { const { h, u, v, n, m, dx } = this; let c = 0.5; for (let k = 0; k < n * m; k++) if (h[k] > this.dry) { const s = sqrt(G * h[k]) + max(abs(u[k]), abs(v[k])); if (s > c) c = s; } return 0.45 * dx / c; }
  step(dt) {
    const { n, m, dx, b, h, u, v, qx, qy, un, vn, top, rough, dry } = this, r = dt / dx, K = n * m;
    // flow through the sides, with the depth of the side it comes from above the higher of the two grounds
    for (let k = 0; k < K; k++) top[k] = b[k] + h[k];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; let s = u[k]; if (i === n - 1) qx[k] = this.walls ? 0 : max(0, s) * h[k]; else { const e = k + 1, w = s > 0 ? top[k] : s < 0 ? top[e] : max(top[k], top[e]), d = w - max(b[k], b[e]); qx[k] = d > dry ? s * d : 0; }
      s = v[k]; if (j === m - 1) qy[k] = this.walls ? 0 : max(0, s) * h[k]; else { const e = k + n, w = s > 0 ? top[k] : s < 0 ? top[e] : max(top[k], top[e]), d = w - max(b[k], b[e]); qy[k] = d > dry ? s * d : 0; }
    }
    // no cell gives away more than it holds
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, a = qx[k], c = qy[k], l = i ? qx[k - 1] : 0, d = j ? qy[k - n] : 0, out = r * (max(a, 0) + max(c, 0) - min(l, 0) - min(d, 0)); if (out > h[k] && out > 0) { const f = h[k] / out; if (a > 0) qx[k] *= f; if (c > 0) qy[k] *= f; if (l < 0) qx[k - 1] *= f; if (d < 0) qy[k - n] *= f; }
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; let d = h[k] - r * (qx[k] - (i ? qx[k - 1] : 0) + qy[k] - (j ? qy[k - n] : 0)); if (d < 0) d = 0; h[k] = d; top[k] = b[k] + d; }
    // speeds
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (i < n - 1) {
        const e = k + 1, d = max(top[k], top[e]) - max(b[k], b[e]); if (d <= dry) un[k] = 0; else {
          const s = u[k], mean = max(.5 * (h[k] + h[e]), dry), qe = .5 * (qx[k] + (i < n - 2 ? qx[e] : qx[k])), qw = .5 * (qx[k] + (i ? qx[k - 1] : 0)), ue = qe > 0 ? s : i < n - 2 ? u[e] : s, uw = qw > 0 ? (i ? u[k - 1] : s) : s;
          const qn = .5 * (qy[k] + qy[e]), qs = j ? .5 * (qy[k - n] + qy[e - n]) : 0, uu = qn > 0 ? s : j < m - 1 ? u[k + n] : s, ud = qs > 0 ? (j ? u[k - n] : s) : s, carry = ((qe * ue - qw * uw) - s * (qe - qw) + (qn * uu - qs * ud) - s * (qn - qs)) / (dx * mean);
          const t = s - dt * (carry + G * (top[e] - top[k]) / dx), vv = .25 * (v[k] + v[e] + (j ? v[k - n] + v[e - n] : 0)), f = G * (.5 * (rough[k] + rough[e])) ** 2 * sqrt(t * t + vv * vv) / Math.cbrt(d) ** 4; un[k] = t / (1 + dt * f);
        }
      } else un[k] = this.walls ? 0 : un[k - 1];
      if (j < m - 1) {
        const e = k + n, d = max(top[k], top[e]) - max(b[k], b[e]); if (d <= dry) vn[k] = 0; else {
          const s = v[k], mean = max(.5 * (h[k] + h[e]), dry), qe = .5 * (qy[k] + (j < m - 2 ? qy[e] : qy[k])), qw = .5 * (qy[k] + (j ? qy[k - n] : 0)), ue = qe > 0 ? s : j < m - 2 ? v[e] : s, uw = qw > 0 ? (j ? v[k - n] : s) : s;
          const qn = .5 * (qx[k] + qx[e]), qs = i ? .5 * (qx[k - 1] + qx[e - 1]) : 0, uu = qn > 0 ? s : i < n - 1 ? v[k + 1] : s, ud = qs > 0 ? (i ? v[k - 1] : s) : s, carry = ((qe * ue - qw * uw) - s * (qe - qw) + (qn * uu - qs * ud) - s * (qn - qs)) / (dx * mean);
          const t = s - dt * (carry + G * (top[e] - top[k]) / dx), uv = .25 * (u[k] + u[e] + (i ? u[k - 1] + u[e - 1] : 0)), f = G * (.5 * (rough[k] + rough[e])) ** 2 * sqrt(t * t + uv * uv) / Math.cbrt(d) ** 4; vn[k] = t / (1 + dt * f);
        }
      } else vn[k] = this.walls ? 0 : (j ? vn[k - n] : 0);
    }
    [this.u, this.un] = [un, u]; [this.v, this.vn] = [vn, v]; this.time += dt;
  }
  /** Speed in the middle of a cell, m/s. */
  speed(k) { const { n, u, v } = this, i = k % n; return Math.hypot(.5 * (u[k] + (i ? u[k - 1] : 0)), .5 * (v[k] + (k >= n ? v[k - n] : 0))); }
  volume() { let s = 0; for (const d of this.h) s += d; return s * this.dx * this.dx; }
}
