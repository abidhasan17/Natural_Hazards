// The scene: one tornado passes one house. Holds the clock, the camera and the physics; pages add their controls.

import { el, fit, ink, wind, metric, count, calm, scrolling, keepDrawn, pageSignal } from "../state.js";
import { vortex, windAt, history, MPH, YARD } from "../twister.js";
import { Camera } from "./camera.js";
import { Funnel } from "./funnel.js";
import { House } from "./house.js";

const KT = 0.514444, TAU = 2 * Math.PI, near = a => a - TAU * Math.round(a / TAU);
/** gust, move: mph; r: core radius, m; off: m the house stands to the right of the way of the center; base: cloud base, m. */
export const DEFAULTS = { gust: 183, move: 40, r: 150, off: 130, inflow: 30, decay: 0.6, shape: "rankine", base: 550 };

export class Passing {
  /** stage: a box to fill. onframe(this) after each step while playing, onend() when it is over. */
  constructor(stage, q = {}, { onframe, onend, dist = 50, turnable = true } = {}) {
    Object.assign(this, { stage, onframe, onend, dist, q: { ...DEFAULTS, ...q }, playing: false, slow: 1, yaw: 0, high: 8, turned: null, at: [0, 0] });
    this.canvas = el("canvas", { role: "img", "aria-label": "A tornado passing a house, drawn at true scale" }); stage.append(this.canvas); this.cam = new Camera(); this.funnel = new Funnel(); this.house = new House(5); this.seed = 5;
    this.make(); keepDrawn(stage, () => this.draw()); if (turnable) this.listen(); this.run();
  }
  get center() { return [this.o.move * this.t, this.q.off]; }
  /** Gust at the house now, m/s. */
  here() { const [x, y] = this.center; windAt(this.o, -x, -y, this.at); return Math.hypot(this.at[0], this.at[1]); }
  make() {
    const q = this.q, o = this.o = vortex({ gust: q.gust * MPH, move: q.move * MPH, r: q.r, inflow: q.inflow, decay: q.decay, shape: q.shape }); this.funnel.base = q.base; this.funnel.shape(o);
    this.from = -1000 / o.move; this.to = Math.max(350, 4 * q.r) / o.move; const span = Math.min(120, Math.max(10, (Math.abs(q.off) + 5 * q.r) / o.move)); this.rows = history(o, -q.off, { step: span / 300, span }); this.span = span; this.rewind();
  }
  change(q) { Object.assign(this.q, q); this.make(); this.draw(); }
  rebuild() { this.house.build(++this.seed); this.rewind(); this.draw(); }
  rewind() { this.t = this.from; this.house.reset(); this.turned = null; for (let k = 0; k < 80; k++) this.funnel.step(0.06); }
  play() { if (this.t >= this.to - 0.05) this.rewind(); this.playing = true; }
  pause() { this.playing = false; }
  /** Go to a moment. Pieces that have failed by then are gone, not caught in flight. */
  jump(t) { this.playing = false; this.t = t; this.turned = null; const h = this.house, w = this.at; h.reset(); let top = 0; for (let s = this.from; s <= t; s += 0.05) { windAt(this.o, -this.o.move * s, -this.q.off, w); top = Math.max(top, Math.hypot(w[0], w[1])); } h.worst = top / MPH; for (const p of h.parts) if (p.wind <= h.worst) p.loose = p.gone = true; this.draw(); }
  /** Faster than life while the tornado is far. */
  get pace() { const d = Math.hypot(...this.center); return Math.max(1, Math.min(7, d / 150)) * (d < 260 ? this.slow : 1); }
  step(dt) {
    const o = this.o, field = (x, y) => { const c = this.center; return windAt(o, x - c[0], y - c[1], [0, 0]); }, lift = (x, y) => { const c = this.center; return 0.38 * o.s * Math.exp(-((Math.hypot(x - c[0], y - c[1]) / o.r) ** 2)); };
    this.t += dt; this.funnel.step(dt); this.house.step(dt, this.here(), field, lift);
  }
  aim(W, H, ease) {
    const c = this.center, want = Math.atan2(c[1], c[0]) + Math.PI + 0.42; this.turned = this.turned == null ? want : this.turned + near(want - this.turned) * ease;      // the house stays between the eye and the tornado
    const a = this.turned + this.yaw, back = W < 700 ? this.dist * 1.25 : this.dist, cam = this.cam, h = this.high; cam.eye = [back * Math.cos(a), back * Math.sin(a), h]; cam.look = [-1.4 * back * Math.cos(a), -1.4 * back * Math.sin(a), h + 2.4 * back * Math.tan((11 - 0.35 * h) * Math.PI / 180)]; cam.aim(W, H);
  }
  draw(ease = 0.03) {
    const [g, W, H] = fit(this.canvas); if (!W || !H) return; this.aim(W, H, ease); const { cam, funnel, q, t } = this, c = this.center, sky = Math.min(H, Math.max(0, cam.horizon)), p = [0, 0, 0];
    g.fillStyle = ink("water"); g.fillRect(0, 0, W, sky); g.fillStyle = ink("land"); g.fillRect(0, sky, W, H - sky);
    const line = (x0, y0, x1, y1) => { let was = false; for (let i = 0; i <= 14; i++) { cam.put(x0 + (x1 - x0) * i / 14, y0 + (y1 - y0) * i / 14, 0, p); if (p[2] < 1) { was = false; continue; } was ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); was = true; } };
    funnel.drawCloud(g, cam, c, t); g.save(); g.beginPath(); g.rect(0, sky, W, H - sky); g.clip();
    for (const [far, step, tone] of [[1000, 100, 0.28], [100, 20, 0.32]]) { g.strokeStyle = ink("land-edge", tone); g.lineWidth = 1; g.beginPath(); for (let v = -far; v <= far; v += step) { line(v, -far, v, far); line(-far, v, far, v); } g.stroke(); }
    g.strokeStyle = ink("aurora", 0.9); g.lineWidth = 1.6; g.setLineDash([9, 6]); g.beginPath(); line(-1300, q.off, 900, q.off); g.stroke(); g.setLineDash([]); g.restore();
    g.strokeStyle = ink("ink", 0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(0, sky + 0.5); g.lineTo(W, sky + 0.5); g.stroke();
    const beyond = Math.hypot(c[0] - cam.eye[0], c[1] - cam.eye[1]) > Math.hypot(cam.eye[0], cam.eye[1]), all = () => { funnel.draw(g, cam, c, t); funnel.drawSheath(g, cam, c, t); funnel.drawDust(g, cam, c); };
    if (beyond) all(); this.house.draw(g, cam); if (!beyond) all(); this.dial(g, W);
  }
  dial(g, W) {
    const slim = W < 700, far = Math.hypot(...this.center), rate = this.pace, say = (s, y, font) => { g.font = font; g.strokeText(s, 20, y); g.fillText(s, 20, y); }, small = `500 15px "Sofia Sans", sans-serif`;
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.lineWidth = 5; g.lineJoin = "round"; g.strokeStyle = ink("water", 0.9); g.fillStyle = ink("ink");
    say(wind(this.here() / KT), slim ? 38 : 48, `700 ${slim ? 26 : 34}px "Sofia Sans", sans-serif`); say(`gust at the house, tornado ${metric() ? count(far) + " m" : count(far / YARD) + " yd"} away`, slim ? 58 : 70, small);
    say(this.playing ? rate > 1.05 ? `${rate.toFixed(0)} times real speed` : this.slow < 1 ? "quarter speed" : "real speed" : this.t <= this.from + 0.01 ? "press play" : "paused", slim ? 77 : 90, small);
  }
  listen() {
    const s = this.stage; let grab = null; s.addEventListener("pointerdown", e => { grab = [e.clientX, e.clientY, this.yaw, this.high]; s.setPointerCapture(e.pointerId); });
    s.addEventListener("pointermove", e => { if (!grab) return; this.yaw = grab[2] - (e.clientX - grab[0]) * 0.006; this.high = Math.min(45, Math.max(1.8, grab[3] + (e.clientY - grab[1]) * 0.08)); if (!this.playing) this.draw(); }); for (const k of ["pointerup", "pointercancel"]) s.addEventListener(k, () => { grab = null; });
    s.addEventListener("keydown", e => { const d = { ArrowLeft: 0.12, ArrowRight: -0.12 }[e.key]; if (d) { e.preventDefault(); this.yaw += d; this.draw(); } });
  }
  zoom(f) { this.dist = Math.min(160, Math.max(22, this.dist * f)); this.draw(); }
  run() {
    const gone = pageSignal(); let last = performance.now(), away = true; const watch = new IntersectionObserver(e => { away = !e[0].isIntersecting; }); watch.observe(this.stage); gone.addEventListener("abort", () => watch.disconnect());
    const frame = now => {
      if (gone.aborted) return; requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (away || document.hidden || scrolling()) return;
      if (!this.playing) { if (!calm()) { this.funnel.step(dt); this.draw(); } return; }
      for (let left = dt * this.pace; left > 0; left -= 0.05) this.step(Math.min(0.05, left));
      this.draw(); this.onframe?.(this); if (this.t >= this.to) { this.t = this.to; this.playing = false; this.onend?.(this); }
    }; requestAnimationFrame(frame);
  }
  /** For tests: run the physics up to a moment. */
  runTo(t) { this.rewind(); while (this.t < t) { this.step(0.05); this.aim(1280, 700, 0.06); } this.draw(0); this.onframe?.(this); }
}
