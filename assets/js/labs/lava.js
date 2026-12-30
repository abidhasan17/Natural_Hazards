// Lava: a thick fluid that needs a push before it moves, runs downhill under its own weight, and stiffens as it cools.
//
// Flow through the side of a cell follows the thin-layer solution for a Bingham fluid, as in the cell models
// used for Etna (Vicari and others 2007). Viscosity and strength grow with cooling as exp(0.04 dT) and
// exp(0.08 dT) (Dragoni 1989). The surface loses heat by radiation; most of it is under a crust.
//
// b: ground, h: thickness of lava, m; t: temperature, K. All SI.

const { min, max, abs, exp } = Math, G = 9.81, SIGMA = 5.67e-8, AIR = 290;
export const MAGMA = {
  basalt: { name: "Runny, as in Hawaii", eta: 3e3, strength: 100, hot: 1413, open: 0.12, rho: 2600, rate: [5, 600], start: 200, lapse: 500 },
  andesite: { name: "Sticky", eta: 1e6, strength: 5e3, hot: 1273, open: 0.05, rho: 2500, rate: [1, 100], start: 25, lapse: 12000 },
  dacite: { name: "Very sticky", eta: 1e9, strength: 1.5e5, hot: 1123, open: 0.03, rho: 2400, rate: [0.5, 30], start: 6, lapse: 400000 },
};
export class Lava {
  constructor(n, dx, kind = "basalt", m = n) { Object.assign(this, { n, m, dx, time: 0, out: 0 }); const K = n * m; for (const k of ["b", "h", "t", "dh", "de"]) this[k] = new Float64Array(K); this.be(kind); }
  be(kind) { this.kind = MAGMA[kind]; this.t.fill(this.kind.hot); }
  clear() { this.h.fill(0); this.t.fill(this.kind.hot); this.time = 0; this.out = 0; }
  /** Add lava at a cell, m3. */
  feed(k, volume) { const d = volume / (this.dx * this.dx), h = this.h[k] + d; this.t[k] = (this.t[k] * this.h[k] + this.kind.hot * d) / h; this.h[k] = h; this.out += volume; }
  /** One step of dt seconds. No side passes on more than a fifth of what lies there, or of the difference in height, so any step is stable; with long ones only deep ponds level out too slowly. */
  step(dt) {
    const { n, m, dx, b, h, t, dh, de, kind } = this, { eta, strength, hot, rho, open } = kind, w = rho * G; dh.fill(0); de.fill(0); this.time += dt;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; for (let side = 0; side < 2; side++) {
        const e = side ? k + n : k + 1; if (side ? j === m - 1 : i === n - 1) continue; if (h[k] < 1e-6 && h[e] < 1e-6) continue;
        const s = b[k] + h[k] - b[e] - h[e], p = s > 0 ? k : e, d = min(h[p], abs(s)); if (d < 1e-6) continue; const cold = hot - t[p], S = abs(s) / dx, need = strength * exp(min(60, 0.08 * cold)) / (w * S), H = h[p]; if (H <= need) continue;
        const a = H / need, q = w * S * H * H * H / (3 * eta * exp(min(60, 0.04 * cold))) * (1 - 1.5 / a + 0.5 / (a * a * a)), move = min(q * dt / dx, 0.2 * H, 0.2 * abs(s)), o = p === k ? e : k; dh[p] -= move; dh[o] += move; de[p] -= move * t[p]; de[o] += move * t[p];
      }
    }
    for (let k = 0; k < n * m; k++) if (h[k] > 0 || dh[k] > 0) { const was = h[k], now = max(0, was + dh[k]); if (now < 1e-9) { h[k] = 0; t[k] = hot; continue; } let q = (was * t[k] + de[k]) / now; q -= dt * open * 0.9 * SIGMA * (q ** 4 - AIR ** 4) / (rho * 1150 * max(now, 0.3)); h[k] = now; t[k] = max(AIR, q); }
  }
}
