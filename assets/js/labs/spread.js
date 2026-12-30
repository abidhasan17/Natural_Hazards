// How a fire moves over a grid of cells, by travel time from neighbor to neighbor (after Finney 2002).
//
// With the wind a front runs at a tenth of its speed in forest and at a fifth in grass (Cruz and
// Alexander 2019; Cruz and others 2022). In other directions it follows the ellipse of Alexander (1985).
// Uphill the speed doubles every 10 degrees, McArthur's rule as written by Noble and others (1980);
// downhill it drops to half at most. Dryness below 1 slows everything: that scale is a choice made here.

const { min, max, sqrt, exp, atan, PI, cos, sin } = Math;
// Thirty-two ways to go, down to 14 degrees off the wind: with fewer, a long narrow fire comes out too narrow.
// over: the cells a link passes, so that no fire jumps a break.
export const WAYS = [[1, 0], [1, 1], [2, 1], [3, 1], [4, 1]].flatMap(([a, b]) => { const out = new Map(); for (const [p, q] of [[a, b], [b, a]]) for (const s of [1, -1]) for (const t of [1, -1]) out.set(`${p * s},${q * t}`, [p * s, q * t]); return [...out.values()]; }).map(([a, b]) => { const l = Math.hypot(a, b), m = Math.max(Math.abs(a), Math.abs(b)), over = []; for (let s = 1; s < m; s++) for (const f of [Math.floor, Math.ceil]) over.push([f(a * s / m), f(b * s / m)]); return { a, b, l, x: a / l, y: b / l, over: m > 1 ? [...over, [Math.sign(a) * (Math.abs(a) >= Math.abs(b)), Math.sign(b) * (Math.abs(b) >= Math.abs(a))]] : over }; });
const MANY = WAYS.length;
export const FLAMES = [0, 150, 700];                                       // how long a cell of grass and of forest burns with flames, s

export class Spread {
  /** z: heights, fuel: 0 nothing, 1 grass, 2 forest. */
  constructor(n, dx, z, fuel) {
    Object.assign(this, { n, dx, fuel, time: 0, wind: 10, toward: 0, dry: 1, live: [] }); const K = n * n; for (const k of ["since", "heat", "wet"]) this[k] = new Float32Array(K); this.cut = new Uint8Array(K); this.way = new Float32Array(K * MANY); this.over = WAYS.map(w => w.over.map(([a, b]) => b * n + a));
    this.hill = WAYS.map(w => { const f = new Float32Array(K).fill(1); for (let j = 4; j < n - 4; j++) for (let i = 4; i < n - 4; i++) { const k = j * n + i; f[k] = min(6, max(0.5, exp(0.069 * atan((z[(j + w.b) * n + i + w.a] - z[k]) / (w.l * dx)) * 180 / PI))); } return f; }); this.clear();
  }
  clear() { this.since.fill(-1); this.heat.fill(0); this.wet.fill(0); this.cut.fill(0); this.way.fill(0); this.live = []; this.time = 0; }
  light(k, t = this.time) { if (this.since[k] >= 0 || this.cut[k] || !this.fuel[k]) return false; this.since[k] = t; this.live.push(k); return true; }
  /** Speed of a front that runs with the wind on level ground, m/s. */
  front(f) { return (f === 2 ? 0.1 : 0.2) * this.wind * this.dry ** 1.6 + (f === 2 ? 0.01 : 0.03); }
  /** Length over width of the ellipse. Alexander's formula ends at 50 km/h. */
  get slim() { return 1 + 0.0012 * min(50, this.wind * 3.6) ** 2.154; }
  /** Go on by T seconds. each(k): called for every cell of forest in flames. */
  step(T, each) {
    this.time += T; const { n, dx, fuel, since, heat, wet, cut, way, time } = this, LB = this.slim, e = sqrt(1 - 1 / LB / LB), wx = cos(this.toward), wy = sin(this.toward), go = WAYS.map(w => (1 - e) / (1 - e * (w.x * wx + w.y * wy))), pace = [0, this.front(1), this.front(2)], still = [];
    const count = this.live.length; for (let c = 0; c < count; c++) {
      const k = this.live[c];
      const age = time - since[k], f = fuel[k], long = FLAMES[f]; if (since[k] < 0) continue; heat[k] = age < long ? min(1, age / 40) * (1 - 0.35 * age / long) : max(0, 0.6 * (1 - (age - long) / (long * 2.5))); const spent = age > long * 3.5; if (spent) heat[k] = 0; let busy = false;               // out, but a slow front may still be on its way across the cell
      const i = k % n, j = k / n | 0; if (i < 4 || j < 4 || i > n - 5 || j > n - 5) { if (!spent) still.push(k); continue; }
      for (let q = 0; q < MANY; q++) {
        const w = WAYS[q], m = k + w.b * n + w.a; if (since[m] >= 0 || cut[m] || !fuel[m]) continue; if (q > 7) { let shut = false; for (const o of this.over[q]) if (cut[k + o] || !fuel[k + o]) { shut = true; break; } if (shut) continue; }
        const v = 0.5 * (pace[f] + pace[fuel[m]]) * go[q] * this.hill[q][k] * (1 - 0.95 * wet[m]), p = way[MANY * k + q] += T * v / (w.l * dx); if (p >= 1) this.light(m, time - (p - 1) * w.l * dx / v); else busy = true;
      }
      if (busy && spent) heat[k] = 0.12; if (!spent || busy && age < 43200) still.push(k); if (f === 2 && age < long) each?.(k);
    }
    this.live = still.concat(this.live.slice(count)); for (let k = 0; k < wet.length; k++) if (wet[k]) wet[k] = max(0, wet[k] - T / 3000);
  }
}
