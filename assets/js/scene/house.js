// A wood-frame house that comes apart in the order of the EF scale, and its pieces in flight.
//
// Every piece gets a failure wind drawn between the lower and upper bound of its degree of
// damage. Once loose it flies as a flat plate: drag from the wind relative to the plate, some
// lift while it tumbles, and gravity (after Holmes, Letchford and Lin 2006, much simplified).

import { ink } from "../state.js";
import { MPH, RHO } from "../twister.js";

/**
 * One- and two-family residences (damage indicator 2, FR12): expected wind, lower and upper bound, mph.
 * After the EF scale report, Texas Tech University 2006. NOT YET compared with the printed table: only degrees 4, 7 and 8 are confirmed.
 */
export const FR12 = [
  ["Threshold of visible damage", 65, 53, 80], ["Some roof cover, gutters and siding lost", 79, 63, 97], ["Glass broken in doors and windows", 96, 79, 114],
  ["Roof deck lifted, much roof cover lost, garage door in", 97, 81, 116], ["House shifts off its foundation", 121, 103, 141], ["Large parts of the roof gone, most walls stand", 122, 104, 142],
  ["Outside walls collapse", 132, 113, 153], ["Most walls down, small inside rooms left", 152, 127, 178], ["All walls down", 170, 142, 198], ["Well-built house swept away, slab clean", 200, 165, 220]];

const L = 6.6, B = 4.6, WALL = 2.7, RISE = 2.3, EAVE = 0.5;            // half length, half width, wall and roof height, overhang, m
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

export class House {
  constructor(seed = 5) { this.build(seed); }
  build(seed) {
    let s = seed * 7919 % 2147483647 || 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; this.rnd = rnd; this.parts = [];
    /** Wind at which a piece of degree d goes, mph: near the expected value, inside the bounds. */
    const goes = (d, shift = 0) => { const [, e, lo, hi] = FR12[d - 1], g = (rnd() + rnd() + rnd()) / 1.5 - 1; return Math.min(hi, Math.max(lo, e + shift + g * (hi - lo) * 0.42)); };
    const add = (kind, pts, wind, weight, extra = {}) => this.parts.push({ kind, pts, wind, weight, ...extra });
    const wall = (x0, y0, x1, y1, wind, weight, kind = "wall") => {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 2.2), a = [x0, y0], b = [x1, y1], group = this.parts.length;
      for (let i = 0; i < n; i++) { const p = mix(a, b, i / n), q = mix(a, b, (i + 1) / n); add(kind, [[...p, 0], [...q, 0], [...q, WALL], [...p, WALL]], wind + 3 * rnd(), weight, { group }); }
    };
    // slab, then inside walls, outside walls, openings, roof
    add("slab", [[-L, -B, 0.02], [L, -B, 0.02], [L, B, 0.02], [-L, B, 0.02]], 999, 999);
    const seven = goes(7), eight = goes(8), nine = goes(9);
    wall(-1.2, -1.2, 1.2, -1.2, nine, 28, "inner"); wall(1.2, -1.2, 1.2, 1.2, nine + 2, 28, "inner"); wall(1.2, 1.2, -1.2, 1.2, nine + 1, 28, "inner"); wall(-1.2, 1.2, -1.2, -1.2, nine + 4, 28, "inner"); wall(1.2, 0, L, 0, eight - 4, 28, "inner");
    wall(-L, -B, L, -B, seven, 40); wall(L, -B, L, B, eight, 40); wall(L, B, -L, B, eight + 4, 40); wall(-L, B, -L, -B, seven + 5, 40);
    for (const x of [-4.4, 0.2, 3.6]) for (const y of [-B, B]) this.opening(add, [x, y], [x + 1.5, y], 0.9, 2.1, goes(3)); for (const [x, y] of [[-L, -1.9], [-L, 1.1], [L, -0.6]]) this.opening(add, [x, y], [x, y + 1.3], 0.9, 2.1, goes(3));
    this.opening(add, [-2.2, -B], [-1.2, -B], 0, 2.1, goes(3) + 8, "door");
    for (const sx of [-1, 1]) add("gable", [[sx * L, -B, WALL], [sx * L, B, WALL], [sx * L, 0, WALL + RISE]], goes(6), 14);
    const nx = 8, ny = 4, top = (x, v, side) => [x, side * (B + EAVE) * (1 - v), WALL + RISE * v - (1 - v) * EAVE * RISE / B];
    for (let i = 0; i <= 11; i++) { const x = -L + 2 * L * i / 11, w = goes(6, 2); for (const side of [-1, 1]) add("rafter", [top(x, 0, side), top(x, 1, side)], w, 20); }
    for (const side of [-1, 1]) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x0 = -L - EAVE + (2 * L + 2 * EAVE) * i / nx, x1 = -L - EAVE + (2 * L + 2 * EAVE) * (i + 1) / nx, p = [top(x0, j / ny, side), top(x1, j / ny, side), top(x1, (j + 1) / ny, side), top(x0, (j + 1) / ny, side)], edge = i === 0 || i === nx - 1 || j === 0 || j === ny - 1;
      const deck = edge && rnd() < 0.55 ? goes(4) : goes(6, -5), cover = rnd() < (edge ? 0.32 : 0.1) ? goes(2) : goes(4, edge ? -2 : 4);
      add("deck", p, deck, 9); add("cover", p.map(([x, y, z]) => [x, y, z + 0.05]), Math.min(cover, deck), 5);
    }
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { const x0 = -L + i * 2 * L / 3; add("gutter", [top(x0, 0, side), top(x0 + 2 * L / 3, 0, side)], goes(2), 4); }
    this.reset();
  }
  opening(add, a, b, z0, z1, wind, kind = "glass") { const out = Math.abs(a[0]) === L && a[0] === b[0] ? [Math.sign(a[0]) * 0.03, 0] : [0, Math.sign(a[1]) * 0.03], p = [a[0] + out[0], a[1] + out[1]], q = [b[0] + out[0], b[1] + out[1]]; add(kind, [[...p, z0], [...q, z0], [...q, z1], [...p, z1]], wind, 10); }
  reset() { this.worst = 0; for (const p of this.parts) { p.loose = false; p.rest = false; p.off = [0, 0, 0]; p.vel = [0, 0, 0]; p.turn = 0; p.mid = p.pts.reduce((a, q) => a.map((v, i) => v + q[i] / p.pts.length), [0, 0, 0]); p.axis = null; } this.slab = 1; }
  /** v: gust at the house, m/s. wind(x, y): [u, v] at a place; lift(x, y): upward wind, m/s. */
  step(dt, v, wind, lift) {
    const mph = v / MPH; this.worst = Math.max(this.worst, mph);
    for (const p of this.parts) {
      if (!p.loose) { if (p.wind > mph) continue; p.loose = true; const a = this.rnd() * 6.28, b = this.rnd() - 0.5; p.axis = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; p.rate = (this.rnd() < 0.5 ? -1 : 1) * (4 + 9 * this.rnd()); p.lift = 0.35 + 0.5 * this.rnd(); if (p.kind === "glass") p.gone = true; }
      if (p.gone || p.rest) continue;
      const at = [p.mid[0] + p.off[0], p.mid[1] + p.off[1], p.mid[2] + p.off[2]], w = wind(at[0], at[1]), prof = Math.max(0.55, Math.min(1.25, (Math.max(at[2], 1) / 10) ** 0.11)), up = at[2] > 2 ? lift(at[0], at[1]) : 0;
      for (let left = dt; left > 0; left -= 0.02) {
        const h = Math.min(0.02, left), r = [w[0] * prof - p.vel[0], w[1] * prof - p.vel[1], up - p.vel[2]], s = Math.hypot(...r), k = 0.5 * RHO * 1.1 / p.weight * s;       // weight: mass per area, kg/m2
        p.vel[0] += k * r[0] * h; p.vel[1] += k * r[1] * h; p.vel[2] += (k * r[2] + p.lift * k * s * 0.42 * Math.max(0, 1 - at[2] / 60) - 9.81) * h;
        for (let i = 0; i < 3; i++) p.off[i] += p.vel[i] * h;
        if (p.mid[2] + p.off[2] < 0.15) { p.off[2] = 0.15 - p.mid[2]; if (Math.hypot(w[0], w[1]) * prof < 28 + p.weight * 0.6) { p.rest = true; p.vel = [0, 0, 0]; } else { p.vel[2] = Math.abs(p.vel[2]) * 0.35; p.vel[0] *= 0.82; p.vel[1] *= 0.82; } }
      }
      p.turn += p.rate * dt * Math.min(1, Math.hypot(...p.vel) / 12);
      if (Math.abs(p.off[0]) > 900 || Math.abs(p.off[1]) > 900) p.gone = true;
    }
  }
  /** Highest degree of damage whose expected wind has been reached, 0 to 10. */
  get degree() { let d = 0; FR12.forEach((r, i) => { if (this.worst >= r[1]) d = i + 1; }); return d; }
  draw(g, cam) {
    const o = [0, 0, 0], list = [];
    for (const p of this.parts) {
      if (p.gone) continue; let pts = p.pts;
      if (p.loose) { const c = Math.cos(p.turn), s = Math.sin(p.turn), [ax, ay, az] = p.axis; pts = pts.map(q => { const x = q[0] - p.mid[0], y = q[1] - p.mid[1], z = q[2] - p.mid[2], d = (ax * x + ay * y + az * z) * (1 - c); return [p.mid[0] + p.off[0] + x * c + (ay * z - az * y) * s + ax * d, p.mid[1] + p.off[1] + y * c + (az * x - ax * z) * s + ay * d, Math.max(0.03, p.mid[2] + p.off[2] + z * c + (ax * y - ay * x) * s + az * d)]; }); }
      let far = 0, ok = true; const s = pts.map(q => { cam.put(q[0], q[1], q[2], o); if (o[2] < 1) ok = false; far += o[2] / pts.length; return [o[0], o[1]]; }); if (!ok) continue;
      list.push({ p, s, far: far + (p.kind === "slab" ? 1e3 : 0) - (p.kind === "cover" ? 0.12 : p.kind === "glass" || p.kind === "door" ? 1.05 : p.kind === "gutter" ? 0.25 : 0) });
    }
    list.sort((a, b) => b.far - a.far); g.lineJoin = "round";
    const face = { slab: ["hair", 1], wall: ["water", 1], inner: ["shoal", 1], gable: ["water", 1], deck: ["land", 1], cover: ["line", 1], glass: ["ts", 0.75], door: ["flag", 1] }, thin = Math.max(0.7, Math.min(1.6, 60 / Math.max(20, list[0]?.far ?? 60)));
    for (const { p, s } of list) {
      g.beginPath(); s.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); const f = face[p.kind];
      if (f) { g.closePath(); g.fillStyle = ink(...f); g.fill();
        if (p.kind === "wall") { g.save(); g.strokeStyle = ink("ink", 0.22); g.lineWidth = thin * 0.6; g.beginPath(); for (let k = 1; k < 7; k++) { g.moveTo(...mix(s[0], s[3], k / 7)); g.lineTo(...mix(s[1], s[2], k / 7)); } g.stroke(); g.restore(); g.beginPath(); s.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); } g.strokeStyle = ink("ink", p.kind === "cover" ? 0.7 : 1); g.lineWidth = thin; g.stroke(); if (p.kind === "cover" && !p.loose) { g.beginPath(); for (const k of [1 / 3, 2 / 3]) { const a = mix(s[0], s[3], k), b = mix(s[1], s[2], k); g.moveTo(...a); g.lineTo(...b); } g.strokeStyle = ink("ink", 0.4); g.lineWidth = thin * 0.7; g.stroke(); } }
      else { g.strokeStyle = ink("ink"); g.lineWidth = p.kind === "gutter" ? thin * 2 : thin * 1.6; g.stroke(); }
    }
  }
}
