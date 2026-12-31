// Snow in the wind: how much of it moves, and where it stays.
//
// Dry snow starts to move at 7.7 m/s 10 m up, the mean of what Li and Pomeroy (1997) found on the Canadian prairies;
// most cases lay between 4 and 11. How much the wind can carry grows with its 3.8th power (Tabler). Where something shelters the ground it can carry less, and drops the rest.
//
// The final shape of a drift is not worked out here. Behind a half-open fence of height H it is the one
// Tabler (1980) measured: 30 H long, 1.2 H deep at most, 19.3 H2 in the cross-section. As the drift
// comes near that shape the shelter fades, and the snow goes over it. The shapes around houses, solid
// walls and trees are choices made here, in the manner of what one sees.

const { min, max, floor, hypot, cos, sin, exp, sqrt, abs } = Math;
export const START = 7.7, DENSE = 350;                                      // m/s; kg/m3 of drifted snow
/** Snow that a wind can carry over open ground, kg per meter of width and second. */
export const carry = u => u > START ? u ** 3.8 / 233847 : 0;

const bump = (x, top, len, peak) => x <= 0 || x >= len ? 0 : x < peak ? top * (1 - (1 - x / peak) ** 2) : top * (1 - ((x - peak) / (len - peak))) ** 1.35;
/** Height of the full drift at a distance behind (x > 0) or in front (x < 0) of a thing of height 1. */
export const SHAPE = {
  fence: x => x >= 0 ? (x < 0.4 ? 0.5 : max(bump(x, 1.2, 30, 5.6), 0.5 * (1 - x / 3))) : bump(-x, 0.5, 12, 2),
  wall: x => x >= 0 ? bump(x, 1, 13, 2.5) : -x < 0.6 ? 0.12 : bump(-x - 0.6, 0.75, 7, 1.4),
  tree: x => x >= 0 ? bump(x, 0.42, 14, 4) : bump(-x, 0.2, 5, 1.5),
};
const REACH = { fence: 30, wall: 13, tree: 14 }, FRONT = { fence: 12, wall: 8, tree: 5 };

export class Drift {
  constructor(n, dx) { Object.assign(this, { n, dx, wind: 14, toward: 0, falling: 0, time: 0, lost: 0 }); const K = n * n; for (const k of ["snow", "full", "q", "solid"]) this[k] = new Float32Array(K); this.things = []; this.order = []; this.lay(); }
  /** Where drifts can grow, for the things that stand there and the way the wind blows. thing: { i, j, high, kind }. */
  lay() {
    const { n, full, solid, toward, dx } = this, c = cos(toward), s = sin(toward), K = n * n; full.fill(0); solid.fill(0); for (const t of this.things) if (t.kind === "wall") solid[t.j * n + t.i] = 1;
    for (const t of this.things) { const f = SHAPE[t.kind], from = -FRONT[t.kind] * t.high, to = REACH[t.kind] * t.high; for (let x = from; x <= to; x += dx * 0.6) for (let y = -1; y <= 1; y++) { const wide = 1 + 0.02 * abs(x) / dx, i = Math.round(t.i + (x * c - y * dx * wide * s * 0.6) / dx), j = Math.round(t.j + (x * s + y * dx * wide * c * 0.6) / dx); if (i < 0 || j < 0 || i >= n || j >= n) continue; const k = j * n + i, z = t.high * f(x / t.high); if (z > full[k]) full[k] = z; } }
    for (let pass = 0; pass < 2; pass++) { const w = Float32Array.from(full); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; full[k] = 0.4 * w[k] + 0.15 * (w[k - 1] + w[k + 1] + w[k - n] + w[k + n]); } }
    this.order = Array.from({ length: K }, (_, k) => k).sort((a, b) => (a % n) * c + floor(a / n) * s - (b % n) * c - floor(b / n) * s);
  }
  /** Go on by T seconds. */
  step(T) {
    const { n, dx, snow, full, q, solid, wind, toward, order } = this, c = cos(toward), s = sin(toward), open = carry(wind), hold = 1 - exp(-dx / 5), sx = c > 0 ? 1 : -1, sy = s > 0 ? 1 : -1, ax = abs(c) / (abs(c) + abs(s)), ay = 1 - ax, path = dx * hypot(ax, ay) , fall = this.falling * T; this.time += T;
    for (const k of order) {
      const i = k % n, j = floor(k / n), a = i - sx, b = j - sy, inx = a >= 0 && a < n ? q[j * n + a] : open, iny = b >= 0 && b < n ? q[b * n + i] : open, came = ax * inx + ay * iny; if (solid[k]) { q[k] = came; continue; }
      const room = full[k] > 0.02 ? max(0, (full[k] - snow[k]) / full[k]) : 0, u = wind * (1 - 0.72 * sqrt(room)), can = carry(u) * (snow[k] > 0.01 || came > 0 ? 1 : 0); let go = came + (can - came) * hold, down = (came - go) * T / (path * DENSE); if (down < 0 && -down > snow[k]) { down = -snow[k]; go = came - down * path * DENSE / T; } q[k] = go; snow[k] = max(0, snow[k] + down + fall);
    }
    // steep faces slide
    const lim = dx * 0.62; for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; for (const e of [k + 1, k + n]) { if (solid[k] || solid[e]) continue; const d = snow[k] - snow[e]; if (d > lim) { snow[k] -= 0.25 * (d - lim); snow[e] += 0.25 * (d - lim); } else if (d < -lim) { snow[k] += 0.25 * (-d - lim); snow[e] -= 0.25 * (-d - lim); } } }
  }
}
