// A window that travels with the tornado: the model wind as moving streaks over its speed.

import { el, fit, ink, efInk, EF_LIMITS, keepDrawn, metric, count } from "./state.js";
import { windAt, MPH } from "./twister.js";

const PACE = 4;                                                         // times real speed
export const ratingOf = ms => { const v = ms / MPH; let r = -1; while (r < 5 && v >= EF_LIMITS[r + 1]) r++; return r; };

export class Closeup {
  constructor(n = 900) {
    this.back = el("canvas", { "aria-hidden": "true" }); this.front = el("canvas", { role: "img", "aria-label": "Wind field around the tornado" });
    this.box = el("div", { class: "closeup" }, this.back, this.front); this.p = Array.from({ length: n }, () => ({ x: 0, y: 0, left: 0 })); this.w = [0, 0]; this.site = null;
    keepDrawn(this.box, () => this.paint(), { unit: true });
  }
  /** o: vortex; heading in radians from east; site: [ahead, left] of the center in m, or null. */
  set(o, heading, site) {
    const key = [o.s, o.move, o.r, o.ca, o.decay, heading.toFixed(3), o.f === this.o?.f].join(); this.o = o; this.heading = heading; this.site = site; this.half = 5.2 * o.r;
    if (key !== this.key) { this.key = key; this.paint(); }
  }
  paint() {
    if (!this.o || !this.box.clientWidth) return;
    const [g, W, H] = fit(this.back), n = 110, c = el("canvas", { width: n, height: n }), q = c.getContext("2d"), img = q.createImageData(n, n), ch = Math.cos(this.heading), sh = Math.sin(this.heading), tone = [0, 1, 2, 3, 4, 5].map(r => efInk(r).match(/[\d.]+/g).map(Number));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const east = ((i + 0.5) / n * 2 - 1) * this.half, north = (1 - (j + 0.5) / n * 2) * this.half; windAt(this.o, east * ch + north * sh, -east * sh + north * ch, this.w);
      const r = ratingOf(Math.hypot(...this.w)); if (r >= 0) img.data.set([tone[r][0], tone[r][1], tone[r][2], 88], 4 * (j * n + i));
    }
    q.putImageData(img, 0, 0); g.fillStyle = ink("land"); g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, W, H);
    // way of the tornado, core radius, ruler
    const k = W / 2 / this.half, x = W / 2, y = H / 2; g.strokeStyle = ink("ink", 0.55); g.lineWidth = 1.2; g.setLineDash([5, 4]); g.beginPath(); g.arc(x, y, this.o.r * k, 0, 7); g.stroke(); g.setLineDash([]);
    const a = this.half * 0.93 * k, tx = x + ch * a, ty = y - sh * a; g.lineWidth = 1.6; g.strokeStyle = g.fillStyle = ink("ink"); g.beginPath(); g.moveTo(x - ch * a, y + sh * a); g.lineTo(tx, ty); g.stroke(); g.beginPath(); g.moveTo(tx + ch * 7, ty - sh * 7); g.lineTo(tx - sh * 5, ty - ch * 5); g.lineTo(tx + sh * 5, ty + ch * 5); g.fill();
    const unit = metric() ? 1 : 0.9144, want = this.half * 0.55 / unit, p = 10 ** Math.floor(Math.log10(want)), v = [5, 2, 1].find(m => m * p <= want) * p, w = v * unit * k;
    g.fillRect(12, H - 16, w, 4); g.font = `600 12px "National Park", sans-serif`; g.textAlign = "left"; g.fillText(`${count(v)} ${metric() ? "m" : "yd"}`, 12, H - 22);
    if (this.site) { const sx = x + (this.site[0] * ch - this.site[1] * sh) * k, sy = y - (this.site[0] * sh + this.site[1] * ch) * k; if (Math.abs(sx - x) < W / 2 && Math.abs(sy - y) < H / 2) { g.strokeStyle = ink("magenta"); g.lineWidth = 2.2; g.beginPath(); g.moveTo(sx - 8, sy); g.lineTo(sx + 8, sy); g.moveTo(sx, sy - 8); g.lineTo(sx, sy + 8); g.stroke(); } }
  }
  step(seconds) {
    if (!this.o) return; const [g, W, H] = fit(this.front), k = W / 2 / this.half, dt = Math.min(0.05, seconds) * PACE, ch = Math.cos(this.heading), sh = Math.sin(this.heading), paths = [0, 1, 2, 3, 4, 5, 6].map(() => new Path2D());
    g.globalCompositeOperation = "destination-out"; g.fillStyle = "rgba(0,0,0,0.1)"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over";
    for (const p of this.p) {
      if (p.left-- <= 0 || Math.abs(p.x) > this.half * 1.1 || Math.abs(p.y) > this.half * 1.1) { p.x = (Math.random() * 2 - 1) * this.half; p.y = (Math.random() * 2 - 1) * this.half; p.left = 20 + Math.random() * 60; }
      windAt(this.o, p.x * ch + p.y * sh, -p.x * sh + p.y * ch, this.w); const u = this.w[0] * ch - this.w[1] * sh, v = this.w[0] * sh + this.w[1] * ch, nx = p.x + u * dt, ny = p.y + v * dt, q = paths[ratingOf(Math.hypot(u, v)) + 1];
      q.moveTo(W / 2 + p.x * k, H / 2 - p.y * k); q.lineTo(W / 2 + nx * k, H / 2 - ny * k); p.x = nx; p.y = ny;
    }
    g.lineCap = "round"; g.lineWidth = 1.5; paths.forEach((q, r) => { g.strokeStyle = r ? efInk(r - 1, 0.95) : ink("muted", 0.7); g.stroke(q); });
  }
}
export { PACE };
