// Run a tsunami ashore: a coast with a town, a seawall and a belt of trees, and the wave you send.

import { el, fit, ink, count } from "../state.js";
import { cells, figure } from "../parts.js";
import { World, hills } from "./world.js";
import { Shallow } from "./shallow.js";
import { bench, slider, nice, inch, tall, flat, gust, FONT } from "./bench.js";
import { blend } from "./gl.js";

const { min, max, abs, hypot, sin, cos, exp, round, sqrt, PI, cbrt } = Math, N = 129, R = 1500, DX = 2 * R / (N - 1), LIFT = 9, LAPSE = 20, DEEP = 30;
const ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, long = s => `${s / 60 < 9.5 ? (s / 60).toFixed(1).replace(".0", "") : round(s / 60)} min`;
/** x of the shore at y, and the ground: sea floor, beach, plain, hills. */
const shore = y => -180 + 120 * sin(y / R * 2.1 + 0.8) + 45 * sin(y / R * 5.3), lumps = hills(4, 1 / 700), small = hills(12, 1 / 160, 3);
function ground(x, y) { const d = x - shore(y); if (d < 0) return max(-DEEP, d * 0.034 - 6 * ease(-150, -900, d)); const plain = 5.2 * ease(0, 130, d) + 0.0032 * max(0, d - 130); return plain + 34 * ease(560, 1500, d) * (0.35 + 1.1 * lumps(x, y)) + 20 * ease(500, 1300, abs(y)) * ease(60, 700, d) * lumps(x + 3000, y) + 0.9 * (small(x, y) - 0.5) * ease(60, 200, d); }

export function surfLab(room) {
  const w = new Shallow(N, DX), base = new Float32Array(N * N), houses = [], trees = [], belt = []; let view = null, high = 4, span = 300, first = "up", wall = 0, woods = 0, sent = -1, gaugeAt = [250, 40], past = [], tool = "look", B, clock = 0, sim = 0, top = {}; w.dry = 0.01;
  const X = i => i * DX - R, idx = v => min(N - 1, max(0, round((v + R) / DX))), at = (x, y) => idx(y) * N + idx(x), seed = (() => { let s = 31; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) base[j * N + i] = ground(X(i), X(j));
  for (let a = 0; a < 9; a++) for (let b = -8; b <= 8; b++) { const y = b * 78 + 14 * (seed() - 0.5), x = shore(y) + 215 + a * 74 + 12 * (seed() - 0.5); if (seed() < 0.13 || hypot(x, y) > R * 0.95 || ground(x, y) > 24 || b === 0) continue; houses.push({ x, y, size: 46 + 9 * seed(), seed: seed(), kind: 2, fall: 0, k: at(x, y) }); }
  while (trees.length < 420) { const x = (seed() * 2 - 1) * R, y = (seed() * 2 - 1) * R, d = x - shore(y); if (hypot(x, y) > R * 0.97 || d < 260 || d < 900 && abs(y) < 720 || houses.some(h => hypot(h.x - x, h.y - y) < 60)) continue; trees.push({ x, y, size: 58 + 44 * seed(), seed: seed(), kind: 1 }); }
  for (let y = -R; y < R; y += 27) for (let r = 0; r < 4; r++) { const Y = y + 14 * (seed() - 0.5), Xx = shore(Y) + 78 + r * 26 + 10 * (seed() - 0.5); if (hypot(Xx, Y) < R * 0.97) belt.push({ x: Xx, y: Y, size: 44 + 22 * seed(), seed: seed(), kind: 1, fall: 0, way: 0, row: r }); }
  const pole = { x: 0, y: 0, size: 9, tall: 210, seed: 0, kind: 3, way: 0, dye: [0.75, 0.1, 0.5, 1] };
  /** Ground with the wall and the houses on it, friction with the trees. */
  function lay() { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, d = X(i) - shore(X(j)); w.b[k] = base[k]; if (wall && abs(d - 52) < DX * 0.6) w.b[k] = max(base[k], wall); w.rough[k] = d < 0 ? 0.025 : d > 70 && d < 170 ? 0.03 + 0.14 * woods : 0.035; } for (const h of houses) if (!h.gone) w.b[h.k] = max(w.b[h.k], base[h.k] + 7); }
  function reset() { for (const h of houses) { h.gone = false; h.fall = 0; h.d = h.v = 0; } for (const t of belt) t.fall = 0; lay(); for (let k = 0; k < N * N; k++) { w.h[k] = max(0, -w.b[k]); w.u[k] = w.v[k] = 0; } sent = -1; sim = 0; top = { run: 0, reach: 0, at: null }; past = []; }
  reset(); pole.x = gaugeAt[0]; pole.y = gaugeAt[1];
  const send = () => { reset(); sent = 0; B?.once(30); };

  // --- the wave at the open side --------------------------------------------------------------------------------
  const shape = t => { const s = t / span; if (s < 0 || s > 1.5) return 0; const a = sin(PI * min(1, s)) ** 2; return first === "up" ? (s < 1 ? a : 0) : s < 0.5 ? -0.62 * sin(2 * PI * s) ** 2 : s < 1.5 ? sin(PI * (s - 0.5)) ** 2 : 0; };
  function edge(dt) {
    const z = sent >= 0 ? high * shape(sent) : 0; for (let j = 0; j < N; j++) { const k = j * N, d = -w.b[k]; if (d <= 0) continue; const now = w.b[k] + w.h[k], out = 0.5 * (now - w.u[k] * sqrt(d / 9.81)); w.h[k] = max(0.05, d + z + out * 0.96); }      // the wave comes in, what runs back goes out
    if (sent >= 0) sent += dt;
  }
  function step(dt, _, slow) {
    let left = dt * LAPSE, n = 0; while (left > 1e-4 && n < (slow ? 1 : 4)) { const h = min(w.limit(), left, 1.2); edge(h); w.step(h); left -= h; sim += h; n++; }
    for (const h of houses) { let d = 0, v = 0; for (const e of [h.k - 1, h.k + 1, h.k - N, h.k + N]) if (w.h[e] > d) { d = w.h[e]; v = max(v, w.speed(e)); } h.d = d; h.v = v; if (!h.gone && (d * v > 4 || d > 4 || v > 4 && d > 0.5)) { h.gone = true; w.b[h.k] = base[h.k]; w.h[h.k] = d * 0.8; } if (h.gone) h.fall = min(1, h.fall + dt * 1.5); }
    if (woods) for (const t of belt) { const k = at(t.x, t.y), d = w.h[k], v = w.speed(k); if (!t.fall && d * v * v > 60 + 90 * t.seed) { t.fall = 0.01; t.way = Math.atan2(w.v[k], w.u[k]); } if (t.fall) t.fall = min(1, t.fall + dt * 2); }
    if (sent >= 0) for (let j = 8; j < N - 8; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (w.h[k] > 0.1 && base[k] > 0 && hypot(X(i), X(j)) < R * 0.96) { const d = X(i) - shore(X(j)); if (base[k] + w.h[k] > top.run && base[k] > 0.4) { top.run = base[k] + w.h[k]; } if (d > top.reach) { top.reach = d; } } }
  }
  function picture(v, dt, W, H) {
    view = v; if (!v.brush) prepare(v); const { land, foam, stain } = v; const wet = new Float32Array(w.h); for (let k = 0; k < N * N; k++) land[k] = w.b[k]; for (const h of houses) if (!h.gone) { land[h.k] = base[h.k]; wet[h.k] = h.d > 0.05 ? h.d : 0; } v.pour(wet, 0.05); const C = v.colors(), wallTone = blend(C.road, C.dark, 0.25);
    for (let k = 0; k < N * N; k++) { const d = wet[k], s = w.speed(k), e = 4 * k; let f = d > 0.05 ? max(0, s / sqrt(9.81 * max(d, 0.6)) - 0.42) * 1.2 : 0; if (d > 0.3 && k % N && (k + 1) % N) { const st = abs(w.b[k + 1] + w.h[k + 1] - w.b[k - 1] - w.h[k - 1]) / (2 * DX); if (w.h[k + 1] > 0.05) f += ease(0.012, 0.05, st); } foam[k] = min(0.9, f); const d0 = X(k % N) - shore(X(k / N | 0)), isWall = wall && abs(d0 - 52) < DX * 0.6, wetted = base[k] > 0 && (this_[k] = max(this_[k] * 0.999, d > 0.05 ? 1 : 0)) > 0.05; const r = isWall ? wallTone : C.dark; stain[e] = 255 * r[0]; stain[e + 1] = 255 * r[1]; stain[e + 2] = 255 * r[2]; stain[e + 3] = isWall ? 240 : wetted ? 46 * this_[k] : 0; }
    for (const t of [...trees, ...belt, ...houses]) t.z = v.height(t.x, t.y); pole.z = v.height(pole.x, pole.y); v.tide = [0, max(1.5, high * 1.3)]; v.things = [...houses, ...trees, ...(woods ? belt.filter(t => t.row < 1 + 3 * woods) : []), pole]; v.draw(dt, W, H);
  }
  const this_ = new Float32Array(N * N);
  function prepare(v) {
    v.every = 5; v.look = [9, 0.9, 34]; v.paint((g, x, y, k, C) => {
      g.fillStyle = C.css("land"); g.fillRect(0, 0, 9999, 9999); const band = (a, b, tone, al) => { g.fillStyle = C.css(tone, al); g.beginPath(); for (let i = -30; i <= 30; i++) g.lineTo(x(shore(i * 55) + a), y(i * 55)); for (let i = 30; i >= -30; i--) g.lineTo(x(shore(i * 55) + b), y(i * 55)); g.fill(); };
      band(-2600, -40, "sea", 0.55); band(-2600, -300, "dark", 0.18); band(-40, 70, "paper", 0.55); band(150, 900, "wood", 0.2); band(880, 3200, "wood", 0.62); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let a = 0; a < 20; a++) for (let b = -20; b < 20; b++) { const yy = b * 150, xx = shore(yy) + 180 + a * 130; g.fillStyle = C.css(r() < 0.5 ? "wood" : "brown", 0.1 * r()); g.fillRect(x(xx), y(yy), 124 * k, 144 * k); }
      g.strokeStyle = C.css("road"); g.lineCap = "round"; g.lineJoin = "round"; const road = (p, wide) => { g.lineWidth = wide * k; g.beginPath(); p.forEach(([a, b], i) => i ? g.lineTo(x(a), y(b)) : g.moveTo(x(a), y(b))); g.stroke(); }; for (let a = 0; a <= 9; a += 2) road(Array.from({ length: 35 }, (_, i) => { const q = -680 + i * 40; return [shore(q) + 178 + a * 74, q]; }), 16); for (const b of [-8.5, -4.5, 0, 4.5, 8.5]) road([[shore(b * 78) + 175, b * 78], [shore(b * 78) + 860, b * 78]], b ? 14 : 26); road([[shore(0) + 850, 0], [R, 60]], 26);
    });
  }

  // --- controls -----------------------------------------------------------------------------------------------------
  const rows = [slider("ts-high", "Height of the wave offshore", 0.3, 12, 0.1, () => high, v => { high = v; }, inch), slider("ts-span", "Time it takes to pass", 60, 1500, 10, () => span, v => { span = v; }, long)], wallRow = slider("ts-wall", "Seawall, above the sea", 0, 14, 0.5, () => wall, v => { wall = v; reset(); B?.once(8); }, v => v ? inch(v) : "none"), woodRow = slider("ts-wood", "Belt of trees behind the beach", 0, 1, 0.25, () => woods, v => { woods = v; reset(); B?.once(8); }, v => ["none", "thin", "open", "dense", "very dense"][round(v * 4)]);
  const lead = cells("ts-first", "What comes first", [["up", "Crest first"], ["down", "Trough first"]], "up", v => { first = v; }), tools = cells("ts-tool", "What the pointer does", [["look", "Look around"], ["gauge", "Move the gauge"]], "look", v => { tool = v; B.stage.style.cursor = v === "look" ? "" : "crosshair"; });
  const work = (px, py, phase) => { if (tool === "look" || !view) return false; const p = view.pick(px, py); if (p) { gaugeAt = p; pole.x = p[0]; pole.y = p[1]; past = []; } return true; };

  // --- numbers ----------------------------------------------------------------------------------------------------------
  const strip = el("dl", { class: "block" }), trace = el("canvas", { role: "img", "aria-label": "Height of the water at the gauge and of the wave offshore" }); let dial = [];
  function charts(dt, now) {
    clock = now; const k = at(...gaugeAt), d = w.h[k], on = base[k] > 0, z = w.b[k] + d, v = d > 0.05 ? w.speed(k) : 0, off = at(-1290, gaugeAt[1]), wet = houses.filter(h => h.d > 0.05).length, gone = houses.filter(h => h.gone).length; if (dt || !past.length) past.push({ t: sim, z: on ? (d > 0.05 ? d : 0) : z, o: w.b[off] + w.h[off], v }); while (past.length > 900) past.shift();
    dial = [sent < 0 ? "Calm" : on ? (d < 0.05 ? "Dry" : inch(d)) : inch(abs(z)) + (z < 0 ? " below" : " above"), sent < 0 ? "press Send the wave" : on ? (d < 0.05 ? "at the gauge" : `deep at the gauge, moving at ${gust(v)}`) : "calm sea, at the gauge", sent < 0 ? "" : `${long(sim)} after it entered, ${LAPSE} times faster than life`];
    strip.replaceChildren(figure("Highest water on land", top.run ? inch(top.run) : "None yet", top.run ? `Above the calm sea, ${(top.run / high).toFixed(1)} times the wave offshore` : "Send a wave"), figure("Farthest inland", top.reach > 10 ? flat(top.reach) : "Nothing yet", "From the shoreline"), figure("Houses in water", `${wet} of ${houses.length}`, "Now"), figure("Houses lost", count(gone), "Where depth and speed are too much"), figure("At the gauge", on ? (d < 0.05 ? "Dry" : gust(v)) : gust(v), on ? "Speed of the water" : "Speed of the current"));
    const [g, W, H] = fit(trace); if (!W) return; const L = 48, T = 8, hh = H - T - 24, ww = W - L - 8, t0 = past[0].t, SPAN = max(300, past.at(-1).t - t0), hi = max(1, ...past.map(p => max(p.z, p.o))) * 1.12, lo = min(-0.3, ...past.map(p => min(p.z, p.o))) * 1.1, x = t => L + (t - t0) / SPAN * ww, y = q => T + (hi - q) / (hi - lo) * hh; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, ww, hh); g.strokeStyle = ink("hair"); g.beginPath(); g.moveTo(L, y(0)); g.lineTo(L + ww, y(0)); g.stroke();
    for (const [f, tone, wide] of [[p => p.o, "muted", 1.5], [p => p.z, "ts", 2.4]]) { g.strokeStyle = ink(tone); g.lineWidth = wide; g.lineJoin = "round"; g.beginPath(); past.forEach((p, i) => i ? g.lineTo(x(p.t), y(f(p))) : g.moveTo(x(p.t), y(f(p)))); g.stroke(); } g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "right"; g.fillText(inch(hi / 1.12), L - 5, T + 12); g.fillText("0", L - 5, y(0) + 4); g.textAlign = "left"; g.fillText(`Water at the gauge (blue) and offshore (gray), ${long(SPAN)}`, L, H - 6); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.strokeRect(L, T, ww, hh);
  }
  B = bench(room, {
    title: "Run a wave ashore", lead: "Choose how high the wave is out at sea and how long it takes to pass, then send it. Build a seawall, plant trees behind the beach, and send the same wave again.", View: World, args: [{ n: N, R, lift: LIFT, up: 420, things: 1400 }], label: "A coast with a town and an incoming tsunami", tilt: 0.42, turn: -1.9, near: [0.25, 1.6], start: 1, hold: work,
    panels: [["Wave", el("div", { style: { margin: "0 0 10px" } }, lead), rows.map(r => r.node), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: send }, "Send the wave"))], ["Coast", wallRow.node, woodRow.node], ["Pointer", tools]], below: [el("div", { class: "trace" }, trace), el("div", { style: { "margin-top": "22px" } }, strip)], step, paint: picture, charts, dial: () => dial, every: 6,
    how: [
      ["The water", "The same shallow-water solver as in the flood valley, on cells of 23 m. For waves that do not break it gives the run-up of Synolakis' law on a plane beach within 14%. The wave comes in through the left side, and what runs back leaves there."],
      ["Wall and trees", "The wall is ground that the water has to climb over; it does not break. The trees slow the water with up to six times the friction of bare ground, and go over where the push of the water is too strong. How strong that is, is a choice made here, not a measurement."],
      ["What it leaves out", "Only the last kilometer is here, 30 m deep at the edge. A real tsunami has crossed an ocean and grown on the way in. Nothing floats, no sand moves, and houses are closed boxes until depth and speed reach the highest class of the Australian flood hazard scale. The coast is made up and drawn 9 times too tall."]], refs: ["stelling", "synolakis", "aidr"],
  }); Object.assign(B.lab, { w, send, set: q => { if (q.high) high = q.high; if (q.span) span = q.span; if (q.wall !== undefined) { wall = q.wall; reset(); } if (q.woods !== undefined) { woods = q.woods; reset(); } if (q.first) first = q.first; }, top: () => top }); return B.section;
}
