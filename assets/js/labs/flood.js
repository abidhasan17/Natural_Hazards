// Flood a valley: a river, a town behind a levee, and water that goes where the ground lets it.

import { el, fit, ink, count, metric } from "../state.js";
import { cells, figure } from "../parts.js";
import { World, hills } from "./world.js";
import { Shallow } from "./shallow.js";
import { bench, slider, nice, inch, gust, FONT } from "./bench.js";
import { blend } from "./gl.js";

const { min, max, abs, hypot, sin, exp, round, floor, PI, random } = Math, N = 129, R = 600, DX = 2 * R / (N - 1), LIFT = 2.6, LAPSE = 24;
const flow = q => metric() ? `${count(q)} m³/s` : `${count(q * 35.3147)} cubic ft/s`, ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// Hazard classes of the Australian Institute for Disaster Resilience, Guideline 7-3: depth times speed, depth, speed.
const DANGER = [[0.3, 0.3, 2], [0.6, 0.5, 2], [0.6, 1.2, 2], [1, 2, 2], [4, 4, 4]], WORD = ["Safe for people, cars and buildings", "Unsafe for small cars", "Unsafe for cars, children and the elderly", "Unsafe for people and cars", "Unsafe, and buildings may be damaged", "Unsafe, and any building may fail"], TONE = ["ts", "c1", "c2", "c3", "c4", "c5"];
const classOf = (d, v) => { for (let i = 0; i < 5; i++) if (d * v <= DANGER[i][0] && d <= DANGER[i][1] && v <= DANGER[i][2]) return i; return 5; };

/** y of the river at x, and the ground at a spot. */
const bend = x => 60 + 74 * sin(x / R * 2.3 + 0.5) + 22 * sin(x / R * 5.1 + 2), rough = hills(3, 1 / 260), fine = hills(8, 1 / 70, 4);
function ground(x, y) {
  const d = y - bend(x), far = abs(d), fall = -0.0024 * (x + R), bed = -4.6 * (1 - ease(17, 36, far)); let z = fall + bed;
  if (d < 0) { z += 0.7 * exp(-(((far - 48) / 40) ** 2)) - 1.1 * ease(60, 190, far) + 17 * ease(300, 640, far) * (0.55 + 0.9 * rough(x, y)); if (far > 30) z += 0.5 * (fine(x, y) - 0.5) * ease(40, 90, far); }
  else z += 0.5 * exp(-(((far - 48) / 40) ** 2)) + 62 * ease(95, 560, far) * (0.35 + 1.15 * rough(x + 900, y)) + 0.6 * (fine(x, y) - 0.5) * ease(40, 90, far);
  return z;
}
const LEVEE = -66, crest = (x, y) => { const d = y - bend(x) - LEVEE; return exp(-((d / 10.5) ** 4)); };

export function floodLab(room) {
  const w = new Shallow(N, DX), base = new Float32Array(N * N), houses = [], trees = []; w.walls = false; let view = null, tool = "look", danger = false, Q = 700, surge = 0, gaugeAt = [60, -60], past = [], clock = 0, B, said = {};
  const X = i => i * DX - R, at = (x, y) => min(N - 1, max(0, round((y + R) / DX))) * N + min(N - 1, max(0, round((x + R) / DX)));
  const seed = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = X(i), y = X(j), z = ground(x, y); base[k] = z; w.b[k] = z + 3.1 * crest(x, y); w.rough[k] = abs(y - bend(x)) < 30 ? 0.03 : y > bend(x) + 160 ? 0.09 : 0.045; w.h[k] = max(0, -0.0024 * (x + R) - 2.2 - w.b[k]) * (abs(y - bend(x)) < 40 ? 1 : 0); }
  for (let a = 0; a < 13; a++) for (let b = 0; b < 6; b++) { const x = -236 + a * 45 + 7 * (seed() - 0.5), y = bend(x * 0.4 + 40) - 128 - b * 44 + 6 * (seed() - 0.5); if (a === 6 || seed() < 0.1 || hypot(x, y) > R * 0.93 || y > bend(x) - 98) continue; houses.push({ x, y, size: 25 + 5 * seed(), seed: seed(), kind: 2, fall: 0, k: at(x, y), wet: 0 }); }
  while (trees.length < 520) { const x = (seed() * 2 - 1) * R, y = (seed() * 2 - 1) * R, d = y - bend(x); if (hypot(x, y) > R * 0.97 || abs(d) < 42 || d < 0 && d > -400 && seed() < 0.93 || d > 0 && d < 120 && seed() < 0.8 || houses.some(h => hypot(h.x - x, h.y - y) < 26)) continue; trees.push({ x, y, size: 26 + 22 * seed(), seed: seed(), kind: 1 }); }
  for (const h of houses) { h.cells = [h.k]; const x = round((h.x + R) / DX), y = round((h.y + R) / DX); for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) h.cells.push((y + b) * N + x + a); for (const k of h.cells) w.b[k] = max(w.b[k], base[k] + 5); }
  const pole = { x: gaugeAt[0], y: gaugeAt[1], size: 5, tall: 46, seed: 0, kind: 3, way: 0, dye: [0.75, 0.1, 0.5, 1] }, shown = new Float32Array(N * N);

  // --- controls ---------------------------------------------------------------------------------------------
  const river = slider("fl-q", "River", 150, 4500, 10, () => Q, v => { Q = v; B?.once(20); }, flow);
  const tools = cells("fl-tool", "What the pointer does", [["look", "Look around"], ["raise", "Raise ground"], ["dig", "Dig"], ["gauge", "Move the gauge"]], "look", v => { tool = v; B.stage.style.cursor = v === "look" ? "" : "crosshair"; });
  const paintBy = cells("fl-show", "Color of the water", [[0, "Water"], [1, "Danger"]], 0, v => { danger = !!+v; B.once(); });
  const dam = el("button", { class: "burgee", type: "button", onclick: () => { surge = 26; } }, "Let a dam go upstream"), again = el("button", { class: "burgee plain", type: "button", onclick: () => reset() }, "Start over");
  function reset() { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = X(i), y = X(j); w.b[k] = base[k] + 3.1 * crest(x, y); w.h[k] = max(0, -0.0024 * (x + R) - 2.2 - w.b[k]) * (abs(y - bend(x)) < 40 ? 1 : 0); w.u[k] = w.v[k] = 0; } for (const h of houses) { h.fall = 0; h.gone = false; h.wet = 0; for (const k of h.cells) w.b[k] = max(w.b[k], base[k] + 5); } surge = 0; past = []; B.once(30); }
  function work(px, py, phase) {
    if (tool === "look" || !view) return false; const p = view.pick(px, py); if (!p) return phase !== "down"; if (tool === "gauge") { gaugeAt = p; pole.x = p[0]; pole.y = p[1]; past = []; return true; }
    const reach = 2; const ci = round((p[0] + R) / DX), cj = round((p[1] + R) / DX), up = tool === "raise"; for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) { const i = ci + a, j = cj + b; if (i < 0 || j < 0 || i >= N || j >= N) continue; const k = j * N + i, f = exp(-(a * a + b * b) / 1.6), t = w.b[k] + w.h[k], z = up ? max(w.b[k], base[k] + 4 * f) : min(w.b[k], base[k] - 1.6 * f); w.b[k] = z; if (up) w.h[k] = max(0, t - z); } return true;
  }

  // --- physics and picture --------------------------------------------------------------------------------------
  const inlet = []; for (let j = 0; j < N; j++) if (abs(X(j) - bend(-R)) < 30) for (let i = 0; i < 2; i++) inlet.push(j * N + i);
  function step(dt, _, slow) {
    let left = dt * LAPSE, n = 0; if (surge > 0) surge = max(0, surge - dt); const q = Q + 9000 * ease(0, 5, surge) * ease(26, 22, surge) * (surge / 26);
    while (left > 1e-4 && n < (slow ? 2 : 6)) { const h = min(w.limit(), left, 0.9), add = q * h / (inlet.length * DX * DX); for (const k of inlet) { w.h[k] += add; w.u[k] = max(w.u[k], 1.5); } w.step(h); left -= h; n++; } said.q = q;
    for (const h of houses) { let d = 0, v = 0; for (const c of h.cells) for (const e of [c - 1, c + 1, c - N, c + N]) if (!h.cells.includes(e) && w.h[e] > d) { d = w.h[e]; v = max(v, w.speed(e)); } h.d = d; h.v = v; h.wet = max(h.wet, d); if (!h.gone && classOf(d, v) === 5) { h.gone = true; for (const k of h.cells) { const t = w.b[k] + w.h[k]; w.b[k] = base[k]; w.h[k] = max(0, min(d, t - base[k])); } } if (h.gone) h.fall = min(1, h.fall + dt * 1.5); }
  }
  const C0 = {}; function picture(v, dt, W, H) {
    view = v; if (!v.brush) prepare(v); const { land, foam, stain } = v; for (let k = 0; k < N * N; k++) { land[k] = w.b[k]; shown[k] = w.h[k]; } for (const h of houses) if (!h.gone) for (const k of h.cells) land[k] = base[k]; const inside = new Set(houses.filter(h => !h.gone).flatMap(h => h.cells)); for (const h of houses) if (!h.gone) for (const k of h.cells) shown[k] = h.d > 0.03 ? h.d : 0;
    v.pour(shown, 0.02); const C = v.colors(), scale = danger ? TONE.map((_, i) => C.scale.slice(3 * i, 3 * i + 3)) : null; for (let k = 0; k < N * N; k++) { const s = w.speed(k), d = shown[k], e = 4 * k, worked = w.b[k] - base[k]; foam[k] = d > 0.05 && !danger ? min(0.8, max(0, s * s / (9.81 * max(d, 0.4)) * 0.8 - 0.2)) : 0; let r = C.brown, al = 0; if (!inside.has(k)) { if (worked > 0.4) { r = blend(C.brown, C.land, 0.45); al = min(1, worked); } else if (worked < -0.4) { r = blend(C.brown, C.dark, 0.3); al = 0.9; } } if (danger && d > 0.05) { r = scale[classOf(d, s)]; al = 1; } stain[e] = 255 * r[0]; stain[e + 1] = 255 * r[1]; stain[e + 2] = 255 * r[2]; stain[e + 3] = 255 * al; }
    for (const t of trees) t.z = v.height(t.x, t.y); for (const h of houses) { h.z = v.height(h.x, h.y); h.way = 0; h.dye = h.d > 0.05 ? [...C.dark, 0.12] : null; } pole.z = v.height(pole.x, pole.y); v.things = [...houses, ...trees, pole]; const mud = blend(C.sea, C.brown, 0.34); v.draw(dt, W, H, danger ? { sea: mud, look: [v.time ?? 0, 60, 1, 9] } : { sea: mud });
  }
  function prepare(v) {
    v.every = 5; v.look = [2.4, 0.5, 9]; v.paint((g, x, y, k, C) => {
      g.fillStyle = C.css("land"); g.fillRect(0, 0, 9999, 9999); const r = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
      for (let a = -7; a < 8; a++) for (let b = -7; b < 8; b++) { const X0 = a * 96 + (b & 1) * 40, Y0 = b * 84; g.fillStyle = C.css(r() < 0.45 ? "wood" : r() < 0.6 ? "brown" : "paper", 0.08 + 0.2 * r()); g.fillRect(x(X0), y(Y0), 92 * k, 80 * k); }
      const band = (from, to, tone, al) => { g.fillStyle = C.css(tone, al); g.beginPath(); for (let i = -60; i <= 60; i++) g.lineTo(x(i * 11), y(bend(i * 11) + from)); for (let i = 60; i >= -60; i--) g.lineTo(x(i * 11), y(bend(i * 11) + to)); g.fill(); };
      band(150, 900, "wood", 0.55); band(-34, 34, "brown", 0.8); band(-48, -34, "wood", 0.3); band(34, 60, "wood", 0.3); band(-430, -900, "wood", 0.35);
      g.strokeStyle = C.css("road"); g.lineCap = "round"; const road = (pts, wide) => { g.lineWidth = wide * k; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(x(a), y(b)) : g.moveTo(x(a), y(b))); g.stroke(); }; for (let b = 0; b <= 6; b++) road(Array.from({ length: 14 }, (_, i) => { const q = -258 + i * 44; return [q, bend(q * 0.4 + 40) - 106 - b * 44]; }), 8); for (const a of [-258, -80, 11, 56, 190, 322]) road([[a, bend(a * 0.4 + 40) - 100], [a, bend(a * 0.4 + 40) - 376]], 8); road([[33.5, bend(33) - 100], [33.5, -700]], 13); road([[-700, bend(-700) - 420], [-258, bend(-63) - 370], [322, bend(170) - 370], [700, bend(700) - 330]], 11);
    });
  }

  // --- numbers and charts ---------------------------------------------------------------------------------------------
  const strip = el("dl", { class: "block" }), trace = el("canvas", { role: "img", "aria-label": "Depth and speed of the water at the gauge over the last two minutes" }); let dial = [];
  function charts(dt, now) {
    const k = at(...gaugeAt), d = w.h[k], v = d > 0.05 ? w.speed(k) : 0, wet = houses.filter(h => h.d > 0.05), gone = houses.filter(h => h.gone).length, deep = max(0, ...houses.map(h => h.d || 0)), fast = max(0, ...houses.map(h => h.v || 0)), c = d > 0.05 ? classOf(d, v) : -1; clock = now;
    if (dt || !past.length) past.push({ t: now, d, v, q: said.q ?? Q }); while (past.length && now - past[0].t > 122) past.shift();
    dial = [d < 0.05 ? "Dry" : inch(d), d < 0.05 ? "at the gauge" : `deep at the gauge, moving at ${gust(v)}`, `time runs ${LAPSE} times faster than life`];
    strip.replaceChildren(figure("River now", flow(said.q ?? Q), wet.length ? "In the town" : w.h[at(40, bend(40) - 47)] > 0.05 ? "Over its banks, held by the levee" : "Within its banks"), figure("Houses in water", `${wet.length} of ${houses.length}`, deep > 0.05 ? `Up to ${inch(deep)} deep` : "All dry"), figure("Houses lost", count(gone), "Depth and speed of class 6"), figure("Fastest water at a house", gust(fast)), figure("At the gauge", c < 0 ? "Dry" : `Class ${c + 1}`, c < 0 ? "Move it with the pointer" : WORD[c]));
    const [g, W, H] = fit(trace); if (!W) return; const L = 48, Rr = 48, T = 8, hh = H - T - 24, ww = W - L - Rr, SPAN = 120, x = t => L + ww - (now - t) / SPAN * ww, top = max(1, ...past.map(p => p.d)) * 1.15, fastest = max(1, ...past.map(p => p.v)) * 1.15; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, ww, hh);
    g.fillStyle = ink("ts", 0.35); g.beginPath(); g.moveTo(x(past[0].t), T + hh); past.forEach(p => g.lineTo(x(p.t), T + hh - p.d / top * hh)); g.lineTo(x(past.at(-1).t), T + hh); g.fill(); g.strokeStyle = ink("ts"); g.lineWidth = 2; g.beginPath(); past.forEach((p, i) => i ? g.lineTo(x(p.t), T + hh - p.d / top * hh) : g.moveTo(x(p.t), T + hh - p.d / top * hh)); g.stroke(); g.strokeStyle = ink("flag"); g.beginPath(); past.forEach((p, i) => i ? g.lineTo(x(p.t), T + hh - p.v / fastest * hh) : g.moveTo(x(p.t), T + hh - p.v / fastest * hh)); g.stroke();
    g.font = `500 13px ${FONT}`; g.fillStyle = ink("ts"); g.textAlign = "right"; g.fillText(inch(top / 1.15), L - 5, T + 12); g.fillStyle = ink("flag"); g.textAlign = "left"; g.fillText(gust(fastest / 1.15), L + ww + 5, T + 12); g.fillStyle = ink("muted"); g.fillText("Depth (blue) and speed (red) at the gauge, last two minutes", L, H - 6); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.strokeRect(L, T, ww, hh);
  }
  B = bench(room, {
    title: "Flood a valley", lead: "Turn the river up until it leaves its bed, or let a dam go upstream. Raise a levee by drawing it on the ground, or cut one open and watch the town fill. Put the gauge where you would stand.", View: World, args: [{ n: N, R, lift: LIFT, up: 130, things: 800 }], label: "A valley with a river, a levee and a town", tilt: 0.5, turn: -1.3, near: [0.25, 1.6], start: 60, hold: work, more: [paintBy],
    panels: [["River", river.node, el("div", { class: "actions" }, dam, again)], ["Pointer", tools]], below: [el("div", { class: "trace" }, trace), el("div", { style: { "margin-top": "22px" } }, strip)], step, paint: picture, charts, dial: () => dial, every: 6,
    how: [
      ["The water", "The shallow-water equations are solved on 129 by 129 cells of 9 m, with the scheme of Stelling and Duinmeijer. In tests against exact solutions it leaves a lake at rest alone, gets the height of a dam-break wave to three digits and its speed to 1%. The ground slows the water by Manning's law."],
      ["The danger", "The classes come from the Australian guideline on flood hazard. They set depth against speed: knee-deep water that runs fast can be worse than waist-deep water that stands. A house here is lost when the water around it reaches the highest class."],
      ["What it leaves out", "The levee does not wash out by itself; you have to cut it. The ground does not soak up water, and nothing floats in it. Houses are closed boxes that water runs around. The valley is made up, and houses and trees are drawn about twice too large. Heights are drawn 2.6 times too tall."]], refs: ["stelling", "aidr"],
  }); Object.assign(B.lab, { w, houses, set: q => { Q = q; }, burst: () => { surge = 26; }, work, tool: t => { tool = t; } }); return B.section;
}
