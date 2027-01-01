// Everything around one of the pictures you can play with: the stage with its drag and zoom, the play
// button, panels of controls, figures, charts, and the words on how it works. A lab brings the physics.

import { el, on, calm, keepDrawn, pageSignal, metric, count, wind, fit, ink, painting, scrolling } from "../state.js";
import { REFS, cite } from "../refs.js";

const { min, max, round } = Math, YARD = 0.9144;
export const KT = 0.514444, FONT = `"Sofia Sans", sans-serif`;
export const flat = m => metric() ? `${count(m)} m` : `${count(m / YARD)} yd`, tall = m => metric() ? `${count(m)} m` : `${count(m / 0.3048)} ft`, gust = v => wind(v / KT), miles = m => metric() ? `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km` : `${(m / 1609.344).toFixed(m < 1.6e4 ? 1 : 0)} mi`;
export const inch = m => metric() ? (m < 1 ? `${count(m * 100)} cm` : `${m.toFixed(1)} m`) : m < 0.6 ? `${(m / 0.0254).toFixed(m < 0.05 ? 1 : 0)} in` : `${(m / 0.3048).toFixed(1)} ft`;
/** A round step for an axis: about n of them in a span. */
export const nice = (span, n) => { const p = 10 ** Math.floor(Math.log10(span / n)), m = span / n / p; return p * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10); };

/** A slider with its value beside its name. get and set work on the lab's own number; up and down turn it into the slider's. */
export function slider(id, name, lo, hi, step, get, set, say, { up = v => v, down = v => v } = {}) {
  const i = el("input", { type: "range", id, min: down(lo), max: down(hi), step }), v = el("output", { for: id }), show = () => { i.value = down(get()); v.value = say(get()); };
  i.addEventListener("input", () => { set(up(+i.value)); show(); }); show(); on(window, "unit", show); return { show, node: el("label", { class: "slide", for: id }, el("span", {}, name + ", ", v), i) };
}

/** Wind at one place over time, with arrows that blow with it; ahead is to the right. past: [{ t, v, d: [ahead, to the left] }]. span: time shown at least, line: one across every so many, end: name of the end,
    said: the caption, long and short, limits: [[speed, color]]. */
export function windTrace(canvas, past, { span, line, end, said, limits = [] }) {
  const [g, W, H] = fit(canvas); if (!W) return; const L = 48, T = 8, h = H - T - 24, w = W - L - 8, SPAN = max(span, past.at(-1)?.t ?? 0), most = max(20, ...past.map(p => p.v)), hi = most * 1.14, x = t => L + t / SPAN * w, y = v => T + h - v / hi * h, run = (f, tone, wide) => { g.strokeStyle = tone; g.lineWidth = wide; g.beginPath(); f(); g.stroke(); };
  g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, w, h); g.lineJoin = "round"; run(() => { for (let q = line; q < SPAN; q += line) { g.moveTo(x(q), T); g.lineTo(x(q), T + h); } }, ink("hair"), 1); for (const [v, tone] of limits) if (v < hi) run(() => { g.moveTo(L, y(v)); g.lineTo(L + w, y(v)); }, tone, 1.5);
  run(() => past.forEach((p, i) => i ? g.lineTo(x(p.t), y(p.v)) : g.moveTo(x(p.t), y(p.v))), ink("flag"), 2.4); const every = max(1, round(past.length / (w / 32)));
  run(() => past.forEach((p, i) => { if (i % every) return; const [a, b] = p.d, X = x(p.t), Y = T + 13; g.moveTo(X - 7 * a, Y + 7 * b); g.lineTo(X + 7 * a, Y - 7 * b); g.lineTo(X + 7 * a - 4 * (a * 0.8 - b * 0.6), Y - 7 * b + 4 * (b * 0.8 + a * 0.6)); }), ink("ink", 0.7), 1.2); run(() => g.rect(L, T, w, h), ink("ink", 0.8), 1);
  g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "right"; g.fillText(wind(most / KT, true), L - 6, y(most) + 4); g.fillText("0", L - 6, T + h); const name = end(SPAN); g.fillText(name, L + w, H - 6); g.textAlign = "left"; g.fillText(g.measureText(said[0]).width + g.measureText(name).width + 16 < w ? said[0] : said[1], L, H - 6);
}

export function bench(room, { title, lead, look = "buff", View, args = [], label, start = 0, panels, more = [], below = [], how = [], refs = [], step, paint, charts, every = 5, dial, tap, hold, tilt, turn, near = [0.3, 1.7] }) {
  const canvas = el("canvas", { role: "img", "aria-label": label }), lines = [el("b"), el("span"), el("span")], stage = el("div", { class: "stage make", tabindex: "0", title: hold || tap ? null : "Drag to look around" }, canvas, el("p", { class: "dial" }, lines));
  let view = null, why = ""; try { view = View.on(canvas, ...args); } catch (e) { why = e.message; console.error(e); } if (!view) stage.replaceChildren(el("p", { class: "note", style: { padding: "20px" } }, "This browser cannot draw the picture in three dimensions. The numbers below work all the same."));
  if (view) { if (tilt !== undefined) view.tilt = tilt; if (turn !== undefined) view.turn = turn; }
  let playing = !calm(), stale = 0, clock = 0; const once = (n = 3) => { stale = max(stale, n); };           // while paused: go on for a moment and draw
  const play = el("button", { class: "burgee", type: "button", onclick: () => { playing = !playing; play.textContent = playing ? "Pause" : "Play"; } }, playing ? "Pause" : "Play");
  const key = (text, name, f) => el("button", { class: "key", type: "button", "aria-label": name, title: name, onclick: f }, text), zoom = f => { if (view) { view.near = min(near[1], max(near[0], view.near * f)); once(); } };
  const section = el("section", { class: `band ${look}` }, el("h2", {}, title), el("p", { class: "prose", style: { margin: "8px 0 16px" } }, lead),
    el("div", { class: "bench" }, el("div", {}, stage, el("div", { class: "player" }, play, more, view && key("+", "Closer", () => zoom(1 / 1.25)), view && key("−", "Further away", () => zoom(1.25)), view && document.fullscreenEnabled && key("Full screen", "Full screen", () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()))),
      el("div", { class: "panels" }, panels.map(([h, ...kids]) => el("div", { class: "panel" }, h && el("h3", {}, h), kids.flat(3))))), below,
    how.length ? el("details", { style: { "margin-top": "20px" } }, el("summary", {}, "How it works, and what it leaves out"), el("div", { class: "plots", style: { "margin-top": "14px" } }, how.map(([h, x]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, x)))), refs.length ? el("ol", { class: "refs", style: { "margin-top": "16px" } }, refs.map(k => el("li", {}, cite(REFS[k])))) : null) : null);
  room.append(section);

  // --- pointer: turn the picture, or work in it --------------------------------------------------------------
  const at = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  if (view) {
    let grab = null; stage.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; const work = hold?.(...at(e), "down"); grab = { x: e.clientX, y: e.clientY, turn: view.turn, tilt: view.tilt, work, far: 0 }; stage.setPointerCapture(e.pointerId); if (work) { e.preventDefault(); once(); } });
    stage.addEventListener("pointermove", e => { if (!grab) return; grab.far = max(grab.far, Math.hypot(e.clientX - grab.x, e.clientY - grab.y)); if (grab.work) { hold(...at(e), "move"); once(); return; } if (grab.far < 5) return; view.turn = grab.turn - (e.clientX - grab.x) * 0.006; view.tilt = min(1.35, max(0.02, grab.tilt + (e.clientY - grab.y) * 0.004)); once(); });
    stage.addEventListener("pointerup", e => { if (grab?.work) hold(...at(e), "up"); else if (grab && grab.far < 5) tap?.(...at(e)); grab = null; once(); }); stage.addEventListener("pointercancel", () => { grab = null; });
    stage.addEventListener("keydown", e => { const d = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key]; if (d) { e.preventDefault(); view.turn += d[0]; view.tilt = min(1.35, max(0.02, view.tilt + d[1])); once(); } });
  }

  // --- the clock ------------------------------------------------------------------------------------------------
  const size = () => { const r = min(devicePixelRatio || 1, 2) * coarse, w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== round(w * r) || canvas.height !== round(h * r)) { canvas.width = round(w * r); canvas.height = round(h * r); } return w > 0 && h > 0; };
  const show = dt => { painting.at = performance.now(); if (view && size()) paint(view, dt, canvas.width, canvas.height); }, say = () => { const t = dial?.() ?? []; lines.forEach((l, i) => { l.textContent = t[i] ?? ""; }); }, all = dt => { charts?.(dt, clock); say(); };
  const gone = pageSignal(); let last = performance.now(), away = true, mean = 24, n = 0, since = 0, slow = 0, coarse = 1, ups = 0, falls = 0; const full = view?.fine ?? 1, watch = new IntersectionObserver(e => { away = !e.some(x => x.isIntersecting); last = performance.now(); slow = 0; }); watch.observe(section); gone.addEventListener("abort", () => { watch.disconnect(); view?.gl.getExtension("WEBGL_lose_context")?.loseContext(); });      // a browser keeps only so many of these pictures alive
  const tick = now => {
    if (gone.aborted) return; requestAnimationFrame(tick); const raw = max(0, now - last), dt = min(0.05, raw / 1000); last = now; if (away || document.hidden || !playing && stale <= 0 || scrolling() && !document.fullscreenElement) { mean += (18 - mean) * 0.1; return; }
    if (raw < 400) { mean += (raw - mean) * 0.08; if (view && ++since > 24 && mean > 27 && (view.fine > 0.2 || coarse > 0.5)) { since = 0; falls++; if (view.fine > 0.2) view.fine = max(0.2, view.fine * 0.6); else coarse *= 0.75; } }        // a slow machine gets a coarser mist, then a coarser picture
    slow = raw > 90 ? slow + 1 : 0; if (view && slow > 2 && (view.fine > 0.2 || coarse > 0.5)) { slow = since = 0; mean = max(mean, 60); if (view.fine > 0.2) view.fine = max(0.2, view.fine * 0.45); else coarse *= 0.7; }        // a very slow one gets it at once, and then a coarser picture
    if (view && mean < 19 && since > (falls ? 240 : 40) && ups < 8 && falls < 3 && (coarse < 1 || view.fine < full)) { ups++; since = 0; if (coarse < 1) coarse = min(1, coarse / 0.75); else view.fine = min(full, view.fine / 0.6); }        // every picture in time: finer again
    stale--; step(playing ? dt : 0, clock, mean > 30); if (playing) clock += dt; show(playing ? dt : 0); if (++n % every === 0 || !playing) all(playing ? dt * every : 0);
  };
  if (view && !calm()) { view.fine = max(0.2, full * 0.36); if (devicePixelRatio > 1.2) coarse = 0.75; }        // begin light
  if (calm()) { for (let i = 0; i < start; i++) step(1 / 30, clock, false); once(4); } requestAnimationFrame(tick);
  on(window, "theme", () => { once(); all(0); }); on(window, "unit", () => { once(); all(0); }); keepDrawn(stage, () => once(), { unit: false }); for (const c of section.querySelectorAll(".cut, .trace")) keepDrawn(c, () => all(0), { unit: false }); all(0);
  const lab = { view, why, once, go(k, dt = 1 / 30, pictures = 45) { for (let i = 0; i < k; i++) { step(dt, clock, false); clock += dt; if (i >= k - pictures) show(dt); } all(dt); }, stop() { playing = false; stale = 0; } }; stage.lab = lab;
  return { section, stage, view, once, all, lab, playing: () => playing };
}
