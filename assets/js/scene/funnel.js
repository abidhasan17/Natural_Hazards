// The tornado as an engraving: short strokes that turn with the model wind.
//
// The visible funnel is a cloud. It forms where the pressure has fallen enough to bring air to
// its condensation level: at height z where drop(r) = rho g (LCL - z). A weak tornado therefore
// shows only a stub under the cloud while its damaging wind already reaches the ground.

import { windAt, drop } from "../twister.js";
import { ink } from "../state.js";

const G = 9.81, AIR = 1.1, TAU = 2 * Math.PI, frac = v => v - Math.floor(v);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = 2600, D = 4200, C = 1100, S = 1500, A = Float32Array.from({ length: Math.max(N, D, C, S) * 4 }, rnd);

export class Funnel {
  /** base: height of the cloud base, m. */
  constructor(base = 550) { this.base = base; this.turn = new Float64Array(64); this.sweep = 0; this.dust = Array.from({ length: D }, (_, i) => ({ x: 0, y: 0, z: 0, left: 0, i })); this.w = [0, 0]; }
  /** Radius of the cloud funnel at 64 heights. 0 where there is none. */
  shape(o) {
    const LCL = this.base; this.o = o; this.rad = new Float64Array(64); this.spin = new Float64Array(64); const wide = 7 * o.r;
    for (let k = 0; k < 64; k++) {
      const z = (k + 0.5) / 64 * LCL, want = AIR * G * (LCL - z); if (drop(o, 0) <= want) continue;
      let a = 0, b = wide; if (drop(o, wide) < want) for (let j = 0; j < 30; j++) { const m = (a + b) / 2; drop(o, m) > want ? a = m : b = m; } else a = wide;
      this.rad[k] = a; this.spin[k] = o.s * o.f(Math.max(a, 1) / o.r, o.decay) / Math.max(a, 4);
    }
    this.foot = this.rad.findIndex(r => r > 0) / 64 * LCL; if (this.foot < 0) this.foot = LCL;
  }
  lean(z, t) { const q = z / this.base; return [this.o.r * (0.9 * q ** 1.5 + 0.16 * q * Math.sin(3.1 * q + 0.55 * t)), this.o.r * 0.2 * q * Math.sin(2.3 * q + 0.4 * t + 1.3)]; }
  /** Advance by dt seconds of real time. gone: center position [x, y]. */
  step(dt, center) {
    for (let k = 0; k < 64; k++) this.turn[k] += this.spin[k] * dt;
    const o = this.o, near = 3.2 * o.r, LCL = this.base; this.sweep += o.s / (1.1 * o.r) * dt;
    for (const p of this.dust) {
      if ((p.left -= dt) <= 0 || p.z > 0.6 * LCL) {                      // lifted only where the wind is strong enough to raise dust
        const a = rnd() * TAU, r = rnd() < 0.62 ? 1.35 * o.r * Math.sqrt(rnd()) : near * Math.sqrt(rnd()); p.x = r * Math.cos(a); p.y = r * Math.sin(a); p.z = 0.5; windAt(o, p.x, p.y, this.w); p.live = Math.hypot(...this.w) > 26 + 18 * rnd(); p.left = p.live ? 2 + 5 * rnd() : 0.3 * rnd();
        continue;
      }
      if (!p.live) continue;
      const r = Math.hypot(p.x, p.y), z = p.z; windAt(o, p.x, p.y, this.w); const u = this.w[0] - o.move, v = this.w[1], up = 0.42 * o.s * Math.exp(-((r / (1.15 * o.r)) ** 2)) * Math.min(1, 0.25 + z / 40) - 1.5;
      const out = z > 30 ? 0.22 * o.s * Math.min(1, z / 150) * Math.exp(-((r / (1.6 * o.r)) ** 2)) : 0;    // the column widens with height
      p.x += (u + out * p.x / (r || 1)) * dt; p.y += (v + out * p.y / (r || 1)) * dt; p.z = Math.max(0.3, z + up * dt); p.u = u; p.v = v; p.up = up;
    }
  }
  drawCloud(g, cam, center, t) {
    const o = [0, 0, 0], q = [0, 0, 0], LCL = this.base;
    // the deck itself: everything above its far edge
    g.beginPath(); let open = false; const n = 64, away = Math.atan2(cam.f[1], cam.f[0]); for (let i = 0; i <= n; i++) { const a = away + (i / n - 0.5) * 2.6; cam.put(cam.eye[0] + 7000 * Math.cos(a), cam.eye[1] + 7000 * Math.sin(a), LCL, o); if (o[2] < 50) continue; open ? g.lineTo(o[0], o[1]) : g.moveTo(o[0], o[1]); open = true; }
    g.lineTo(-50, -4000); g.lineTo(cam.W + 50, -4000); g.closePath(); g.fillStyle = ink("shoal", 0.75); g.fill();
    const a = new Path2D(), b = new Path2D();
    for (let i = 0; i < C; i++) { const r = 260 + 4200 * A[4 * i] ** 1.4, th = TAU * A[4 * i + 1] + t * 14 / (140 + r), z = LCL + 60 * A[4 * i + 2] - 90 * Math.exp(-r / 500), d = Math.min(0.9, 26 / Math.sqrt(r)), w = i % 3 ? a : b;
      cam.put(center[0] + r * Math.cos(th), center[1] + r * Math.sin(th), z, o); cam.put(center[0] + r * Math.cos(th - d), center[1] + r * Math.sin(th - d), z, q); if (o[2] < 60 || q[2] < 60 || o[1] < -40 && q[1] < -40) continue;
      const parts = Math.ceil(d / 0.16); w.moveTo(q[0], q[1]); for (let j = parts - 1; j > 0; j--) { const e = th - d * j / parts; cam.put(center[0] + r * Math.cos(e), center[1] + r * Math.sin(e), z, q); w.lineTo(q[0], q[1]); } w.lineTo(o[0], o[1]); }
    g.lineCap = "round"; g.strokeStyle = ink("muted", 0.45); g.lineWidth = 1.3; g.stroke(a); g.strokeStyle = ink("ink", 0.55); g.lineWidth = 1.6; g.stroke(b);
  }
  draw(g, cam, center, t) {
    const LCL = this.base, o = [0, 0, 0], L = [], R = [], vx = center[0] - cam.eye[0], vy = center[1] - cam.eye[1], dist = Math.hypot(vx, vy) || 1, nx = -vy / dist, ny = vx / dist;
    // paper behind the strokes, so the funnel hides what is behind it
    for (let k = 63; k >= 0; k--) { const r = this.rad[k]; if (!r || r > 3 * this.o.r) continue; const z = (k + 0.5) / 64 * LCL, [lx, ly] = this.lean(z, t); cam.put(center[0] + lx - nx * r, center[1] + ly - ny * r, z, o); if (o[2] < 1) continue; L.push([o[0], o[1]]); cam.put(center[0] + lx + nx * r, center[1] + ly + ny * r, z, o); R.push([o[0], o[1]]); }
    if (L.length > 1) { g.beginPath(); L.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); R.reverse().forEach(p => g.lineTo(...p)); g.closePath(); g.fillStyle = ink("water", 0.96); g.fill(); g.strokeStyle = ink("ink", 0.3); g.lineWidth = 1; g.beginPath(); R.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
    const dark = new Path2D(), pale = new Path2D(), light = [nx * 0.9 - vx / dist * 0.35, ny * 0.9 - vy / dist * 0.35], q = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const u = A[4 * i], k = Math.min(63, Math.floor(u * 64)), r = this.rad[k]; if (!r) continue;
      const z = u * LCL, th = TAU * A[4 * i + 1] + this.turn[k], c = Math.cos(th), s = Math.sin(th); if (c * vx + s * vy > 0.12 * dist) continue;       // far side
      const shade = 0.5 + 0.5 * (c * light[0] + s * light[1]); if (A[4 * i + 2] > 0.16 + 0.95 * shade ** 1.5) continue;
      const [lx, ly] = this.lean(z, t), d = Math.min(0.42, 60 / (r + 30)) * (0.6 + 0.8 * A[4 * i + 3]), rr = r * (1 + 0.05 * (A[4 * i + 3] - 0.5)); let first = true; const path = shade > 0.55 ? dark : pale;
      for (let j = 0; j <= 4; j++) { const a = th - d * j / 4; cam.put(center[0] + lx + rr * Math.cos(a), center[1] + ly + rr * Math.sin(a), z - 7 * j / 4 * (1 + z / LCL), q); if (q[2] < 1) { first = true; continue; } first ? path.moveTo(q[0], q[1]) : path.lineTo(q[0], q[1]); first = false; }
    }
    g.lineCap = g.lineJoin = "round"; g.strokeStyle = ink("muted", 0.75); g.lineWidth = 1.1; g.stroke(pale); g.strokeStyle = ink("ink", 0.85); g.lineWidth = 1.35; g.stroke(dark);
  }
  /** The sheath of dust between the ground and the end of the cloud funnel. */
  drawSheath(g, cam, center, t) {
    const o = this.o, top = Math.max(120, Math.min(this.base * 0.8, this.foot + 90)), strong = Math.min(1, Math.max(0, (o.s + o.move - 34) / 30)); if (!strong) return;
    const tip = this.rad[Math.min(63, Math.floor((this.foot + 40) / this.base * 64))] || 0.5 * o.r, q = [0, 0, 0], a = new Path2D(), b = new Path2D(), vx = center[0] - cam.eye[0], vy = center[1] - cam.eye[1];
    for (let i = 0; i < S * strong; i++) {
      const u = A[4 * i] ** 1.5, z = u * top, r = (o.r * (0.85 + 0.75 * Math.exp(-z / (0.12 * top)) + 0.25 * A[4 * i + 2]) * (1 - u) + Math.max(tip, 0.35 * o.r) * u) * (0.9 + 0.2 * A[4 * i + 3]), th = TAU * A[4 * i + 1] + this.sweep * o.r * 1.1 / Math.max(r, 0.3 * o.r) * (0.8 + 0.4 * A[4 * i + 3]);
      if (Math.cos(th) * vx + Math.sin(th) * vy > 0 && i % 2) continue;                                  // thinner on the far side
      const [lx, ly] = this.lean(z, t), d = Math.min(0.5, 34 / (r + 20)); let first = true; const w = i % 5 < 3 ? a : b;
      for (let j = 0; j <= 3; j++) { const e = th - d * j / 3; cam.put(center[0] + lx + r * Math.cos(e), center[1] + ly + r * Math.sin(e), Math.max(0.5, z - 5 * j / 3), q); if (q[2] < 2) { first = true; continue; } first ? w.moveTo(q[0], q[1]) : w.lineTo(q[0], q[1]); first = false; }
    }
    g.lineCap = g.lineJoin = "round"; g.strokeStyle = ink("land-edge", 0.6); g.lineWidth = 1.7; g.stroke(a); g.strokeStyle = ink("ink", 0.5); g.lineWidth = 1.2; g.stroke(b);
  }
  drawDust(g, cam, center) {
    const o = [0, 0, 0], q = [0, 0, 0], a = new Path2D(), b = new Path2D(), lag = 0.075;
    for (const p of this.dust) { if (!p.live) continue; cam.put(center[0] + p.x, center[1] + p.y, p.z, o); if (o[2] < 2) continue; cam.put(center[0] + p.x - (p.u || 0) * lag, center[1] + p.y - (p.v || 0) * lag, p.z - (p.up || 0) * lag, q); if (q[2] < 2) continue; const w = p.i % 3 ? a : b; w.moveTo(q[0], q[1]); w.lineTo(o[0], o[1]); }
    g.lineCap = "round"; g.strokeStyle = ink("land-edge", 0.62); g.lineWidth = 1.5; g.stroke(a); g.strokeStyle = ink("ink", 0.6); g.lineWidth = 1.2; g.stroke(b);
  }
}
