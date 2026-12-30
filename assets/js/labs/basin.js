// Shake a basin: a town half on rock and half on an old lake bed, and an earthquake wherever you click.

import { el, fit, ink, count, metric } from "../state.js";
import { cells, figure } from "../parts.js";
import { World, hills } from "./world.js";
import { bench, slider, FONT } from "./bench.js";
import { blend, seeded } from "./gl.js";
import { Membrane, Tower } from "./membrane.js";

const { min, max, abs, hypot, sin, cos, exp, round, floor, sqrt, PI, atan2 } = Math, N = 129, R = 5000, DX = 2 * R / (N - 1), LIFT = 2, ROCK = 2000;
const ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, pace = v => metric() ? `${count(v)} m/s` : `${count(v / 0.3048)} ft/s`, rough = hills(17, 1 / 2600), edge = hills(29, 1 / 1500, 3);
/** How much of the lake bed there is at a place, 0 to 1, and the height of the land. */
const LAKE = [500, -350], soft = (x, y) => { const d = hypot((x - LAKE[0]) / 1.25, y - LAKE[1]) / (1750 + 900 * (edge(x, y) - 0.5)); return 1 - ease(0.82, 1.08, d); };
const ground = (x, y) => { const d = hypot((x - LAKE[0]) / 1.25, y - LAKE[1]) / 1750; return 430 * ease(0.95, 2.4, d) * (0.25 + 1.2 * rough(x, y)); };

export function basinLab(room) {
  const rnd = seeded(53), K = N * N, X = i => i * DX - R, at = (x, y) => min(N - 2, max(1, round((y + R) / DX))) * N + min(N - 2, max(1, round((x + R) / DX))), s0 = new Float32Array(K), base = new Float32Array(K), sheet = new Membrane(N, DX);
  let view = null, speed = 400, swing = 2.4, tool = "quake", B, src = null, clock = 0, seen = [], peakA = 0, peakB = 0, first = 0, scale = 1; const A = { x: 900, y: -500, name: "soft" }, C2 = { x: -2500, y: 1200, name: "rock" };
  for (let k = 0; k < K; k++) { const x = X(k % N), y = X(k / N | 0), r = hypot(x, y) / R; s0[k] = soft(x, y); base[k] = ground(x, y); sheet.loss[k] = 0.02 + 0.035 * s0[k] + 5 * ease(0.86, 1.02, r); }
  const lay = () => { for (let k = 0; k < K; k++) sheet.c[k] = ROCK * (speed / ROCK) ** s0[k]; sheet.ready(); };
  const towers = []; for (let a = -10; a <= 10; a++) for (let b = -8; b <= 8; b++) { const x = 100 + a * 300 + 60 * (rnd() - 0.5), y = -300 + b * 300 + 60 * (rnd() - 0.5), d = hypot(x - 300, y + 300); if (d > 2900 || rnd() < 0.25 + 0.4 * ease(1200, 2900, d)) continue; const floors = max(2, round(2 + 40 * rnd() ** 1.7 * (1 - 0.55 * d / 2900))); towers.push({ x, y, k: at(x, y), kind: 4, size: 125 + 25 * rnd(), floors, tall: 40 + floors * 23, seed: 0, z: ground(x, y), on: soft(x, y), t: new Tower(max(0.2, 0.1 * floors)), most: 0, fall: 0, way: 0, dye: null }); }
  const trees = []; while (trees.length < 460) { const x = (rnd() * 2 - 1) * R, y = (rnd() * 2 - 1) * R; if (hypot(x, y) > R * 0.96 || soft(x, y) > 0.05 || hypot(x - 300, y + 300) < 2700 && rnd() < 0.96) continue; trees.push({ x, y, z: ground(x, y), kind: 1, size: 190 + 130 * rnd(), seed: rnd() }); }
  const pole = (p, dye) => ({ get x() { return p.x; }, get y() { return p.y; }, get z() { return ground(p.x, p.y); }, kind: 3, size: 34, tall: 900, way: 0, fall: 0, dye }), poles = [pole(A, [0.75, 0.1, 0.5, 1]), pole(C2, [0.35, 0.42, 0.46, 1])]; lay();
  function still() { sheet.still(); for (const t of towers) { t.t.x = t.t.v = 0; t.t.g = [0, 0]; t.most = 0; t.way = 0; t.dye = null; } seen = []; peakA = peakB = 0; }
  /** The gauge on rock stands as far from the source as the other one. */
  function pair() { const d = hypot(A.x - src.x, A.y - src.y); let best = null; for (let i = 0; i < 72; i++) { const a = i / 72 * 2 * PI, x = src.x + d * cos(a), y = src.y + d * sin(a); if (hypot(x, y) > R * 0.84 || soft(x, y) > 0.01) continue; let clear = 0; for (let s = 0; s <= 20; s++) clear += soft(src.x + (x - src.x) * s / 20, src.y + (y - src.y) * s / 20); const q = clear * 10 + hypot(x, y) / R; if (!best || q < best.q) best = { x, y, q }; } if (best) { C2.x = best.x; C2.y = best.y; } }
  function quake(x, y) { still(); src = { x, y }; pair(); const k = at(x, y); sheet.push(k % N, k / N | 0, swing); scale = 0; first = 0; B?.once(20); }

  let owed = 0; function step(dt, _, slow) {
    if (!dt || !src) return; owed = min(owed + dt * 1.6, slow ? 0.04 : 0.12); while (owed >= sheet.dt) {
      owed -= sheet.dt; sheet.step(); const { u, time } = sheet, a = u[at(A.x, A.y)], b = u[at(C2.x, C2.y)]; peakA = max(peakA, abs(a)); peakB = max(peakB, abs(b)); if (!scale) { let m = 0; for (const q of [at(src.x + 1500, src.y), at(src.x - 1500, src.y), at(src.x, src.y + 1500), at(src.x, src.y - 1500)]) m = max(m, abs(u[q])); first = max(first, m); }
      for (const t of towers) { const x = t.t.step(u[t.k], sheet.dt); t.most = max(t.most, abs(x)); } if ((seen.length ? time - seen.at(-1)[0] : 1) > 0.06) seen.push([time, a, b]);
    }
  }
  function picture(v, dt, W, H) {
    view = v; if (!v.brush) prepare(v); const { land, stain } = v, C = v.colors(), u = sheet.u, up = C.scale.slice(6, 9), down = C.scale.slice(0, 3); let top = 1e-9; for (let k = 0; k < K; k++) if (abs(u[k]) > top) top = abs(u[k]); const unit = max(peakB || 0, first * 0.5, top * 0.16) || 1;
    for (let k = 0; k < K; k++) { const q = src ? u[k] / unit : 0, e = 4 * k, r = q > 0 ? up : down; land[k] = base[k] + 62 * max(-3.2, min(3.2, q)); stain[e] = 255 * r[0]; stain[e + 1] = 255 * r[1]; stain[e + 2] = 255 * r[2]; stain[e + 3] = min(190, 105 * abs(q)); }
    const worst = max(1e-9, ...towers.map(t => t.most)), hot = C.scale.slice(9, 12); for (const t of towers) { t.z = v.height(t.x, t.y); t.way = src ? max(-1, min(1, t.t.x / unit / 14)) * t.tall * 0.55 : 0; const q = t.most / worst; t.dye = src && q > 0.45 ? [...hot, 0.85 * ease(0.45, 0.8, q)] : null; } v.things = [...towers, ...trees, ...poles]; v.draw(dt, W, H);
  }
  function prepare(v) {
    v.sea = false; v.every = 50; v.paint((g, x, y, k, C) => {
      const S = g.canvas.width, im = g.createImageData(S, S), rock = blend(C.land, C.wood, 0.3), bed = blend(C.paper, C.sea, 0.16); for (let q = 0; q < S; q++) for (let p = 0; p < S; p++) { const a = (p / S * 2 - 1) * R, b = (q / S * 2 - 1) * R, s = soft(a, b); let c = blend(rock, bed, s); if (s > 0.5 && (p % 14 === 0 && (q + (p / 14 & 1) * 7) % 14 < 2)) c = blend(c, C.sea, 0.75); if (s > 0.42 && s < 0.58) c = blend(c, C.sea, 0.7); const m = 4 * (q * S + p); for (let i = 0; i < 3; i++) im.data[m + i] = 255 * c[i]; im.data[m + 3] = 255; } g.putImageData(im, 0, 0);
      g.strokeStyle = C.css("road"); g.lineWidth = 60 * k; for (let a = -9; a <= 9; a += 3) { const q = 250 + a * 300, l = sqrt(max(0, 2900 ** 2 - (q - 300) ** 2)); g.beginPath(); g.moveTo(x(q), y(-300 - l)); g.lineTo(x(q), y(-300 + l)); g.stroke(); } for (let b = -8; b <= 8; b += 3) { const q = -150 + b * 300, l = sqrt(max(0, 2900 ** 2 - (q + 300) ** 2)); g.beginPath(); g.moveTo(x(300 - l), y(q)); g.lineTo(x(300 + l), y(q)); g.stroke(); }
    });
  }

  // --- controls -------------------------------------------------------------------------------------------------------
  const rows = [slider("bs-soft", "Shear waves in the lake bed run at", 300, ROCK, 10, () => speed, v => { speed = v; still(); lay(); if (src) quake(src.x, src.y); }, v => v > 1950 ? "2,000 m/s: rock" : pace(v)), slider("bs-swing", "One swing of the waves takes", 1.5, 6, 0.1, () => swing, v => { swing = v; if (src) quake(src.x, src.y); }, v => `${v.toFixed(1)} s`)];
  const tools = cells("bs-tool", "What the pointer does", [["quake", "Start an earthquake"], ["gauge", "Move the gauge"]], "quake", v => { tool = v; }), tap = (px, py) => { const p = view?.pick(px, py); if (!p || hypot(...p) > R * 0.9) return; if (tool === "gauge") { A.x = p[0]; A.y = p[1]; if (src) quake(src.x, src.y); } else quake(...p); };

  // --- numbers ---------------------------------------------------------------------------------------------------------
  const strip = el("dl", { class: "block" }), trace = el("canvas", { role: "img", "aria-label": "Movement of the ground at two gauges, on the lake bed and on rock" }); let dial = [];
  function charts(dt, now) {
    clock = now; const long = i => { const lim = 0.3 * peakB; let n = 0; for (let q = 1; q < seen.length; q++) if (abs(seen[q][i]) > lim) n += seen[q][0] - seen[q - 1][0]; return n; }, ratio = peakB > 0 ? peakA / peakB : 0, on = soft(A.x, A.y), here = ROCK * (speed / ROCK) ** on, ready = src && peakB > 0 && sheet.time > 1.5 * hypot(A.x - src.x, A.y - src.y) / here;
    const order = [...towers].sort((p, q) => q.most - p.most).slice(0, 12), floors = order.reduce((s, t) => s + t.floors, 0) / order.length, inBed = order.filter(t => t.on > 0.5).length;
    dial = [ready ? `${ratio.toFixed(1)} times` : src ? `${sheet.time.toFixed(0)} s` : "Quiet", ready ? "as much movement at the gauge as on rock, just as far away" : src ? "since the earthquake began" : "click the ground to start an earthquake", src ? "1.6 times faster than life" : ""];
    strip.replaceChildren(figure("Against rock", ready ? `${ratio.toFixed(1)} times` : "Waiting", "Largest movement at the two gauges"), figure("Time of strong movement", ready ? `${long(1).toFixed(0)} s` : "Waiting", ready ? `${long(2).toFixed(0)} s on rock` : "Above 0.3 of the peak on rock"), figure("Towers that sway most", src && sheet.time > 4 ? `${round(floors)} floors` : "Waiting", src && sheet.time > 4 ? `Their own swing: about ${(0.1 * floors).toFixed(1)} s. ${inBed} of the 12 stand on the lake bed` : "Average of the worst twelve"), figure("One wave in the lake bed", metric() ? `${count(speed * swing)} m` : `${count(speed * swing / 0.3048)} ft`, `On rock ${metric() ? count(ROCK * swing) + " m" : count(ROCK * swing / 0.3048) + " ft"}`));
    const [g, W, H] = fit(trace); if (!W) return; const L = 74, T = 6, hh = (H - T - 24) / 2, ww = W - L - 8, SPAN = max(30, sheet.time), top = max(peakA, peakB, 1e-9) * 1.05; g.clearRect(0, 0, W, H); [["Gauge", 1, "magenta"], ["Rock", 2, "ink"]].forEach(([name, i, tone], q) => { const y0 = T + q * hh + hh / 2; g.fillStyle = ink("water"); g.fillRect(L, T + q * hh, ww, hh - 2); g.strokeStyle = ink("hair"); g.lineWidth = 1; g.beginPath(); g.moveTo(L, y0); g.lineTo(L + ww, y0); g.stroke(); g.strokeStyle = ink(tone); g.lineWidth = 1.6; g.beginPath(); seen.forEach((s, n) => { const x = L + s[0] / SPAN * ww, y = y0 - s[i] / top * (hh / 2 - 3); n ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.font = `600 13px ${FONT}`; g.fillStyle = ink(tone); g.textAlign = "right"; g.fillText(name, L - 8, y0 + 4); });
    g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "left"; g.fillText("Sideways movement of the ground, same scale for both", L, H - 6); g.textAlign = "right"; g.fillText(`${SPAN.toFixed(0)} s`, L + ww, H - 6);
  }
  B = bench(room, {
    title: "Shake a basin", lead: "Click the ground to start an earthquake. The pale area is an old lake bed. Waves slow down in it, grow, and have trouble getting out again. Make it softer or stiffer, change how slowly the waves swing, and see which towers answer.", View: World, args: [{ n: N, R, lift: LIFT, up: 1500, things: 900, map: 1024 }], label: "A town on rock and on an old lake bed, with waves running through the ground", tilt: 0.55, turn: -1.4, near: [0.25, 1.6], start: 1, tap,
    panels: [["Ground and waves", rows.map(r => r.node), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: () => quake(-2900, 1300) }, "Earthquake in the hills"), el("button", { class: "burgee plain", type: "button", onclick: () => { src = null; still(); B.once(4); } }, "Calm"))], ["Pointer", tools]], below: [el("div", { class: "trace", style: { height: "170px" } }, trace), el("div", { style: { "margin-top": "22px" } }, strip)], step, paint: picture, charts, dial: () => dial, every: 6,
    how: [
      ["The ground", "Waves of sideways movement run over a grid of 129 by 129 points. Their speed is 2,000 m/s in rock and yours to set in the lake bed. In tests the part of a wave that passes from rock into soft ground, and the part that comes back, match theory to three digits."],
      ["The towers", "Each is one mass on a spring with 5% damping. A tower of N floors swings by itself in about N tenths of a second, the usual rule of thumb. Red marks the ones that moved most against the ground. In Mexico City in 1985 the lake bed shook in swings of 2 to 3 seconds (Campillo and others)."],
      ["What it leaves out", "This is a sheet, not a block of earth. There is no depth, only one kind of wave, and the lake bed is as soft at its bottom as at its top. Soft ground does not get softer when it shakes hard, which it does in life. Towers never break. Movement is drawn thousands of times too large."]], refs: ["campillo"],
  }); Object.assign(B.lab, { quake, set: q => { if (q.speed) { speed = q.speed; lay(); } if (q.swing) swing = q.swing; }, state: () => ({ t: sheet.time, ratio: peakA / peakB, worst: [...towers].sort((p, q) => q.most - p.most).slice(0, 8).map(t => t.floors) }) }); return B.section;
}
