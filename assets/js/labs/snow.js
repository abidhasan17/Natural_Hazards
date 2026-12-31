// Let it drift: a road, a farm and the wind. Put up snow fences and see where the snow goes instead.

import { el, fit, ink, count, metric } from "../state.js";
import { cells, figure } from "../parts.js";
import { World, hills } from "./world.js";
import { bench, slider, inch, tall, gust, FONT } from "./bench.js";
import { blend, seeded } from "./gl.js";
import { Drift, carry, DENSE, START } from "./drift.js";

const { min, max, abs, hypot, sin, cos, round, PI, atan2, exp } = Math, N = 129, R = 160, DX = 2 * R / (N - 1), LIFT = 1.7, LAPSE = 5400;
const ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], roll = hills(9, 1 / 130, 3);
const road = x => 24 + 9 * sin(x / R * 2.4 + 0.4), ROAD = 5.2, ground = (x, y) => { const d = abs(y - road(x)); return 5.5 * (roll(x, y) - 0.45) * ease(8, 60, d) + 0.35 * (1 - ease(4, 9, d)); };

export function snowLab(room) {
  const rnd = seeded(83), K = N * N, X = i => i * DX - R, cell = v => min(N - 1, max(0, round((v + R) / DX))), at = (x, y) => cell(y) * N + cell(x), base = new Float32Array(K), D = new Drift(N, DX), lane = []; let view = null, wind = 18, from = 180, fall = 0, tool = "fence", high = 3, mine = [], last = null, B, clock = 0, past = [];
  for (let k = 0; k < K; k++) { const x = X(k % N), y = X(k / N | 0); base[k] = ground(x, y); if (abs(y - road(x)) < ROAD * 0.8 && hypot(x, y) < R * 0.97) lane.push(k); }
  const houses = [[52, 62, 15], [84, 78, 12], [40, 92, 20], [98, 48, 11], [-20, 74, 12]].map(([x, y, s]) => ({ x, y, z: ground(x, y), size: s, seed: rnd(), kind: 2, fall: 0, own: true })), trees = [[118, 88], [112, 97], [70, 104], [62, 110], [20, 98], [12, 92], [-34, 88], [-120, -84], [-96, -108], [104, -96]].map(([x, y]) => ({ x, y, z: ground(x, y), size: 13 + 6 * rnd(), seed: rnd(), kind: 1, own: true }));
  /** Everything that stands there, for the wind and for the picture. */
  function lay() {
    const t = []; for (const h of houses) { const a = Math.floor(h.seed * 4) % 2, wx = h.size * (a ? 0.5 : 0.62), wy = h.size * (a ? 0.62 : 0.5); for (let y = -wy; y <= wy; y += DX) for (let x = -wx; x <= wx; x += DX) t.push({ i: cell(h.x + x), j: cell(h.y + y), high: h.size * 0.42, kind: "wall" }); }
    for (const q of trees) t.push({ i: cell(q.x), j: cell(q.y), high: q.size * 0.42, kind: "tree" }); for (const m of mine) t.push({ i: cell(m.x), j: cell(m.y), high: m.high, kind: m.what }); D.things = t; D.toward = (270 - from) * PI / 180; D.lay();
  }
  function fresh() { D.snow.fill(0.12); for (const k of lane) D.snow[k] = 0; for (let k = 0; k < K; k++) if (D.solid[k]) D.snow[k] = 0; D.time = 0; past = []; B?.once(4); }
  lay(); fresh();
  const flakes = Array.from({ length: 1000 }, () => ({ x: (rnd() * 2 - 1) * R, y: (rnd() * 2 - 1) * R, z: 0.3 + 7 * rnd() ** 2.2, s: 0.7 + 0.6 * rnd(), p: rnd() * 7 }));

  function step(dt, now) { if (!dt) return; clock = now; Object.assign(D, { wind, falling: fall / 3600 }); D.step(dt * LAPSE); }
  function picture(v, dt, W, H) {
    view = v; if (!v.brush) prepare(v); const { land, stain } = v, C = v.colors(), white = v.colors().night ? blend(C.ink, C.sea, 0.12) : blend(C.paper, C.sea, 0.13), deep = v.colors().night ? blend(white, C.sea, 0.32) : blend(white, C.td, 0.34);
    for (let k = 0; k < K; k++) { const s = D.snow[k], e = 4 * k, r = blend(white, deep, min(1, max(0, s - 0.5) / 4)); land[k] = base[k] + s; stain[e] = 255 * r[0]; stain[e + 1] = 255 * r[1]; stain[e + 2] = 255 * r[2]; stain[e + 3] = 255 * min(0.97, s / 0.09); }
    for (const t of [...houses, ...trees, ...mine]) t.z = base[at(t.x, t.y)]; v.things = [...houses, ...trees, ...mine]; v.pts.n = 0; const a = D.toward, c = cos(a), s = sin(a), blow = ease(START, START + 5, wind), tone = v.colors().night ? C.ink : blend(C.td, C.ink, 0.1), T = v.time ?? 0;
    for (const f of flakes) { const m = wind * f.s * (0.55 + 0.1 * f.z) * dt; f.x += c * m; f.y += s * m; if (hypot(f.x, f.y) > R) { const w = (rnd() * 2 - 1) * R * 0.96, back = Math.sqrt(R * R - w * w) * 0.98; f.x = -c * back - s * w; f.y = -s * back + c * w; } const z = (land[at(f.x, f.y)] + f.z + 0.4 * sin(T * 3 + f.p)) * LIFT; v.spark(f.x, f.y, z, 0.42 + 0.3 * f.s, ...tone, blow * (0.75 - 0.08 * f.z)); }
    if (fall) for (let i = 0; i < 700 * min(1, fall / 0.03); i++) { const q = flakes[i], z = ((q.p * 40 - T * 9 * q.s) % 60 + 60) % 60, x = ((q.p * 971 + T * wind * 0.5 * c) % (2 * R) + 2 * R) % (2 * R) - R, y = ((q.p * 389 + i * 7 + T * wind * 0.5 * s) % (2 * R) + 2 * R) % (2 * R) - R; if (hypot(x, y) < R) v.spark(x, y, z + 2, 0.75, ...tone, 0.7); } v.draw(dt, W, H);
  }
  function prepare(v) {
    v.sea = false; v.paint((g, x, y, k, C) => {
      g.fillStyle = C.css(blend(C.land, C.brown, 0.22)); g.fillRect(0, 0, 9999, 9999); g.strokeStyle = C.css("brown", 0.35); g.lineWidth = 0.8 * k; for (let i = -40; i < 40; i++) { g.beginPath(); g.moveTo(x(-R), y(i * 8)); g.lineTo(x(R), y(i * 8 + 14)); g.stroke(); } const line = w => { g.beginPath(); for (let i = -34; i <= 34; i++) g.lineTo(x(i * 5), y(road(i * 5))); g.lineWidth = w * k; g.stroke(); }; g.lineCap = "butt"; g.strokeStyle = C.css(blend(C.dark, C.td, 0.45)); line(2 * ROAD); g.strokeStyle = C.css(blend(C.paper, C.td, 0.2)); g.setLineDash([5 * k, 5 * k]); line(0.6); g.setLineDash([]);
    });
  }

  // --- controls -------------------------------------------------------------------------------------------------------
  const change = () => { lay(); B?.once(4); }, rows = [slider("sn-wind", "Wind", 5, 30, 0.1, () => wind, v => { wind = v; }, gust), slider("sn-from", "Comes from the", 0, 345, 15, () => from, v => { from = v; change(); }, v => POINTS[round(v / 45) % 8]), slider("sn-fall", "Snowfall in an hour", 0, 0.05, 0.0025, () => fall, v => { fall = v; }, v => v ? inch(v) : "none")], tallRow = slider("sn-high", "Height of what you put up", 1, 5, 0.1, () => high, v => { high = v; }, inch);
  const NAME = { fence: "Snow fence", wall: "Solid wall", tree: "Trees", none: "Take away", look: "Look around" }, tools = cells("sn-tool", "What the pointer does", Object.entries(NAME), "fence", v => { tool = v; B.stage.style.cursor = v === "look" ? "" : "crosshair"; });
  function work(px, py, phase) {
    if (tool === "look" || !view) return false; const p = view.pick(px, py); if (phase === "up") { last = null; change(); return true; } if (!p) return phase !== "down"; if (tool === "none") { const was = mine.length; mine = mine.filter(m => hypot(m.x - p[0], m.y - p[1]) > 5); if (mine.length !== was) change(); return true; }
    const put = (x, y, way) => { if (abs(y - road(x)) < ROAD + 1 || houses.some(h => hypot(h.x - x, h.y - y) < h.size * 0.7) || mine.some(m => hypot(m.x - x, m.y - y) < DX * 0.8) || mine.length > 330) return; mine.push(tool === "tree" ? { x, y, high: high * 1.4, what: "tree", kind: 1, size: high * 2.6, seed: rnd() } : { x, y, high, what: tool, kind: 3, size: DX * 1.25, tall: high * LIFT, way, fall: 0, seed: 0, dye: tool === "fence" ? [0.78, 0.36, 0.12, 0.85] : null }); };
    if (!last || phase === "down") { last = p; put(p[0], p[1], PI / 2 + D.toward); } else { const d = hypot(p[0] - last[0], p[1] - last[1]), gap = tool === "tree" ? 4.5 : DX, way = atan2(p[1] - last[1], p[0] - last[0]); if (d < gap) return true; for (let s = gap; s <= d; s += gap) put(last[0] + (p[0] - last[0]) * s / d, last[1] + (p[1] - last[1]) * s / d, way); last = p; } return true;
  }

  // --- numbers ---------------------------------------------------------------------------------------------------------
  const strip = el("dl", { class: "block" }), trace = el("canvas", { role: "img", "aria-label": "Deepest snow on the road over time" }); let dial = [];
  function charts() {
    let deep = 0, shut = 0; for (const k of lane) { deep = max(deep, D.snow[k]); if (D.snow[k] > 0.3) shut++; } let held = 0; const fences = mine.filter(m => m.what === "fence"); for (let k = 0; k < K; k++) if (D.snow[k] > 0.3) held += (D.snow[k] - 0.12) * DX * DX; const q = carry(wind), days = D.time / 86400; if (!past.length || D.time - past.at(-1).t > 1500) past.push({ t: D.time, d: deep }); if (past.length > 900) past = past.filter((_, i) => i % 2 === 0);
    dial = [deep < 0.03 ? "Clear" : inch(deep), deep < 0.03 ? "the road" : "deepest snow on the road", `a second here is an hour and a half`]; const mass = metric() ? `${(q * 3.6).toFixed(1)} t` : `${count(q * 3600 * 2.20462 * 0.9144)} lb`;
    strip.replaceChildren(figure("Road", shut ? `${count(100 * shut / lane.length)}% shut` : deep > 0.03 ? "Passable" : "Clear", "Shut where snow is over a foot deep"), figure("The wind carries", q ? mass : "Nothing", q ? `An hour, over every ${metric() ? "meter" : "yard"} of width` : `Snow starts to move at about ${gust(START)}`), figure("Snow lying in drifts", metric() ? `${count(held)} m³` : `${count(held * 1.30795)} cubic yd`, `About ${count(held * DENSE / 1000)} metric tons`), figure("Reach of a full drift", tall(30 * high), `Behind a fence ${inch(high)} high`), figure("Time", days < 2 ? `${count(days * 24)} h` : `${days.toFixed(1)} days`, "Of steady wind"));
    const [g, W, H] = fit(trace); if (!W) return; const L = 62, T = 8, hh = H - T - 24, ww = W - L - 8, span = max(2 * 86400, D.time), top = max(1, ...past.map(p => p.d)) * 1.15; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, ww, hh); g.fillStyle = ink("ts", 0.4); g.beginPath(); g.moveTo(L, T + hh); for (const p of past) g.lineTo(L + p.t / span * ww, T + hh - p.d / top * hh); g.lineTo(L + (past.at(-1)?.t ?? 0) / span * ww, T + hh); g.fill(); g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "right"; g.fillText(inch(top / 1.15), L - 6, T + 12); g.fillText(`${(span / 86400).toFixed(0)} days`, L + ww, H - 6); g.textAlign = "left"; g.fillText("Deepest snow on the road", L, H - 6); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.strokeRect(L, T, ww, hh);
  }
  const example = (gap, y = 1) => { mine = []; const a = D.toward, c = cos(a), s = sin(a), x0 = -c * gap, y0 = road(0) - s * gap; for (let t = -115; t <= 115; t += DX) { const x = x0 - s * t, y1 = y0 + c * t; if (hypot(x, y1) < R * 0.97 && abs(y1 - road(x)) > ROAD + 1.5) mine.push({ x, y: y1, high, what: "fence", kind: 3, size: DX * 1.25, tall: high * LIFT, way: a + PI / 2, fall: 0, seed: 0, dye: [0.78, 0.36, 0.12, 0.85] }); } lay(); fresh(); };
  B = bench(room, {
    title: "Let it drift", lead: "Draw a snow fence on the field and wait for the wind. Too close to the road, it buries the road. Far enough away, it keeps it clear. Then turn the wind and see what your fence is worth.", View: World, args: [{ n: N, R, lift: LIFT, up: 46, things: 420, sparks: 1800 }], label: "A road and a farm in blowing snow", tilt: 0.5, turn: -1.75, near: [0.25, 1.6], start: 30, hold: work,
    panels: [["Pointer", tools, el("div", { style: { margin: "10px 0 0" } }, tallRow.node), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: () => example(high * 34) }, "A fence far enough"), el("button", { class: "burgee", type: "button", onclick: () => example(high * 9) }, "A fence too close"), el("button", { class: "burgee plain", type: "button", onclick: () => { mine = []; lay(); fresh(); } }, "Start over"))], ["Weather", rows.map(r => r.node), el("div", { class: "actions" }, el("button", { class: "burgee plain", type: "button", onclick: () => { for (const k of lane) D.snow[k] = 0; B.once(4); } }, "Plow the road"))]], below: [el("div", { class: "trace" }, trace), el("div", { style: { "margin-top": "22px" } }, strip)], step, paint: picture, charts, dial: () => dial, every: 8,
    how: [
      ["What the wind carries", "Dry snow starts to move at 7.7 m/s here. That is the mean Li and Pomeroy found on the Canadian prairies, where most cases lay between 4 and 11 m/s. The amount goes with the 3.8th power of the wind, so twice the wind carries almost fourteen times the snow. It comes in from the open field at its full load."],
      ["Where it stays", "Something that shelters the ground makes the wind drop its load. A half-open fence can hold what Tabler measured behind his: a drift 30 fence heights long and up to 1.2 high. In a test the model filled one to 27 heights and 1.19, then the snow went over it. Closer than that, a road drifts in."],
      ["What it leaves out", "The final shape of the drift is measured, not worked out. The shapes around houses, solid walls and trees are choices made here. Snow does not get old, wet or hard, none of it evaporates on the way, and the wind never shifts by itself. The field is made up, heights are drawn 1.7 times too tall."]], refs: ["tabler", "tabler2003", "lipomeroy"],
  }); B.stage.style.cursor = "crosshair"; Object.assign(B.lab, { example, D, set: q => { if (q.wind) wind = q.wind; if (q.from !== undefined) { from = q.from; lay(); } if (q.fall !== undefined) fall = q.fall; } }); return B.section;
}
