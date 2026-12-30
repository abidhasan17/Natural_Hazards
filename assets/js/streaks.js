// The moving wind field: short streaks carried by the parametric wind.

import { el, fit, classInk, classOf } from "./state.js";
import { windAt, KT } from "./vortex.js";

const M_PER_DEG = 111195;

export class Streaks {
  constructor(map, count = 1500) {
    this.map = map; this.uv = [0, 0]; this.on = true;
    this.canvas = el("canvas", { "aria-hidden": "true" });
    map.top.before(this.canvas);
    this.p = Array.from({ length: count }, () => ({ x: 0, y: 0, left: 0 }));
  }
  /** Radius of the cloud of streaks, from what the map shows. */
  get reach() { const m = this.map; return Math.min(620e3, Math.max(120e3, Math.hypot(m.W, m.H) / 2 / m.k * M_PER_DEG)); }
  born(p, first) {
    const r = this.reach * Math.pow(Math.random(), 0.72), a = Math.random() * 2 * Math.PI;
    p.x = r * Math.cos(a); p.y = r * Math.sin(a); p.left = 30 + Math.random() * 90 * (first ? Math.random() : 1);
  }
  clear() { const [g, W, H] = fit(this.canvas); g.clearRect(0, 0, W, H); }
  /** One frame. o: vortex at this moment. */
  step(o, seconds) {
    const m = this.map, [g, W, H] = fit(this.canvas), box = m.inner;
    g.globalCompositeOperation = "destination-out"; g.fillStyle = "rgba(0,0,0,0.085)"; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "source-over";
    if (!this.on || !o) return;
    g.save(); g.beginPath(); g.rect(box.l + 6, box.t + 6, W - box.l - box.r - 12, H - box.t - box.b - 12); g.clip();
    const cx = m.x(o.lon), cy = m.y(o.lat), k = m.k / M_PER_DEG, kx = k * m.c / o.coslat;
    const pace = 105 / (45 * k) * Math.min(0.05, seconds);          // 45 m/s moves 105 px a second at any zoom
    const paths = [0, 1, 2, 3, 4, 5, 6].map(() => new Path2D());
    for (const p of this.p) {
      if (p.left-- <= 0) this.born(p);
      windAt(o, p.x, p.y, this.uv);
      const [u, v] = this.uv, c = Math.max(0, classOf(Math.hypot(u, v) / KT));
      const nx = p.x + u * pace, ny = p.y + v * pace;
      if (p.x * p.x + p.y * p.y < o.rm * o.rm * 0.02) { p.left = 0; continue; }
      paths[c].moveTo(cx + p.x * kx, cy - p.y * k); paths[c].lineTo(cx + nx * kx, cy - ny * k);
      p.x = nx; p.y = ny;
    }
    g.lineCap = "round";
    paths.forEach((path, c) => { g.strokeStyle = classInk(c, c ? 0.95 : 0.6); g.lineWidth = c > 1 ? 1.7 : 1.15; g.stroke(path); });
    g.restore();
  }
}
