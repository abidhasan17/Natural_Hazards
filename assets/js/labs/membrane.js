// Waves along the ground: one kind of motion, sideways, on a grid whose stiffness changes from place to place.
//
//     r d2u/dt2 = div(m grad u) - damping,   m = r c^2
//
// c is the speed of shear waves. In soft ground waves slow down, get shorter and grow, and part of
// them cannot get out again. That is all it takes for a basin to shake harder and longer than rock.
// This is a sheet, not a block of earth: no depth, no compression waves, no layers.

const { min, max, hypot, sqrt, PI, exp } = Math;

export class Membrane {
  constructor(n, dx, m = n) { Object.assign(this, { n, m, dx, time: 0, pushes: [] }); const K = n * m; this.c = new Float32Array(K).fill(2000); this.u = new Float32Array(K); this.was = new Float32Array(K); this.next = new Float32Array(K); this.loss = new Float32Array(K); this.mu = new Float32Array(K); this.ready(); }
  /** After c has changed. */
  ready() { let top = 0; for (let k = 0; k < this.c.length; k++) { this.mu[k] = this.c[k] ** 2; top = max(top, this.c[k]); } this.dt = 0.62 * this.dx / top; }
  still() { this.u.fill(0); this.was.fill(0); this.time = 0; this.pushes = []; }
  /** A source at a cell: a short pulse of this period. */
  push(i, j, period, size = 1) { this.pushes.push({ i, j, period, size, t0: this.time + 1.1 * period }); }
  step() {
    const { n, m, dx, dt, u, was, next, mu, loss } = this, r = dt * dt / (dx * dx); this.time += dt;
    for (let j = 1; j < m - 1; j++) for (let k = j * n + 1, e = j * n + n - 1; k < e; k++) { const a = u[k], M = mu[k], E = mu[k + 1], W = mu[k - 1], S = mu[k - n], O = mu[k + n], f = 2 * r * (M * E / (M + E) * (u[k + 1] - a) + M * W / (M + W) * (u[k - 1] - a) + M * O / (M + O) * (u[k + n] - a) + M * S / (M + S) * (u[k - n] - a)), d = loss[k] * dt; next[k] = (2 * a - (1 - d) * was[k] + f) / (1 + d); }
    for (const p of this.pushes) { const s = PI * (this.time - p.t0) / p.period, w = (1 - 2 * s * s) * exp(-s * s) * p.size * dt * dt; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const i = p.i + a, j = p.j + b; if (i > 0 && j > 0 && i < n - 1 && j < m - 1) next[j * n + i] += w * exp(-(a * a + b * b) / 2); } }
    this.pushes = this.pushes.filter(p => this.time < p.t0 + 3 * p.period); [this.was, this.u, this.next] = [u, next, was];
  }
}
/** A building as one mass on a spring: how far its top moves against the ground, for ground movement g. */
export class Tower { constructor(period, damp = 0.05) { this.w = 2 * PI / period; this.z = damp; this.x = 0; this.v = 0; this.g = [0, 0]; } step(g, dt) { const a = (g - 2 * this.g[0] + this.g[1]) / (dt * dt), { w, z } = this; this.g = [g, this.g[0]]; this.v = (this.v - dt * (a + w * w * this.x)) / (1 + 2 * z * w * dt); this.x += this.v * dt; return this.x; } }
