// Light a fire: hills, forest, grass and a town. The reader sets the wind, cuts breaks and drops water.

import { el, fit, ink, count, windMph, metric } from "../state.js";
import { cells, figure } from "../parts.js";
import { World, hills } from "./world.js";
import { bench, slider, nice, FONT } from "./bench.js";
import { blend, seeded } from "./gl.js";
import { Spread } from "./spread.js";
import { Haze } from "./haze.js";

const { min, max, abs, hypot, sin, cos, exp, round, floor, sqrt, PI, atan2, log } = Math, N = 129, R = 3000, DX = 2 * R / (N - 1), LIFT = 2.2, LAPSE = 100, FOG = [44, 44, 16], TOP = 2300, MPH = 0.44704, HA = 1e4;
const ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, land = m2 => metric() ? `${count(m2 / HA)} ha` : `${count(m2 / 4046.86)} acres`, POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], hours = s => s < 5400 ? `${round(s / 60)} min` : `${floor(s / 3600)} h ${String(floor(s / 60) % 60).padStart(2, "0")} min`;
const TOWN = [1150, -650], ups = hills(6, 1 / 2300), knobs = hills(15, 1 / 620, 3), patch = hills(23, 1 / 900, 3);
const ground = (x, y) => { const far = hypot(x - TOWN[0], (y - TOWN[1]) * 1.1); return 24 + 560 * max(0, ups(x, y) - 0.24) ** 1.25 * ease(450, 1700, far) + 60 * (knobs(x, y) - 0.4) * ease(700, 1700, far); };

export function blazeLab(room) {
  const rnd = seeded(41), K = N * N, z = new Float32Array(K), fuel = new Uint8Array(K), X = i => i * DX - R, at = (x, y) => min(N - 1, max(0, round((y + R) / DX))) * N + min(N - 1, max(0, round((x + R) / DX)));
  let view = null, wind = 28 * MPH, from = 270, dry = 0.8, embers = 1, tool = "fire", flying = [], spots = 0, B, past = [], turning = 0, lit = false, t0 = 0; const inside = k => hypot(X(k % N), X(k / N | 0)) < R * 0.985;
  for (let k = 0; k < K; k++) { const x = X(k % N), y = X(k / N | 0), t = hypot(x - TOWN[0], y - TOWN[1]); z[k] = ground(x, y); fuel[k] = t < 620 ? 1 : patch(x, y) + 0.22 * (z[k] / 200) > 0.47 ? 2 : 1; }
  const houses = [], trees = []; for (let a = -8; a <= 8; a++) for (let b = -7; b <= 7; b++) { const x = TOWN[0] + a * 74 + 12 * (rnd() - 0.5), y = TOWN[1] + b * 82 + 12 * (rnd() - 0.5); if (hypot(x - TOWN[0], y - TOWN[1]) > 560 || rnd() < 0.16 || a === 0 || b === -2) continue; houses.push({ x, y, z: ground(x, y), size: 50 + 9 * rnd(), seed: rnd(), kind: 2, fall: 0, k: at(x, y), t: -1 }); }
  while (trees.length < 2500) { const x = (rnd() * 2 - 1) * R, y = (rnd() * 2 - 1) * R, k = at(x, y); if (hypot(x, y) > R * 0.975 || fuel[k] !== 2 && rnd() < 0.985 || houses.some(h => abs(h.x - x) < 60 && abs(h.y - y) < 50)) continue; const s = 88 + 62 * rnd(); trees.push({ x, y, z: ground(x, y), size: s, whole: s, seed: rnd(), kind: 1, k, dye: null }); }
  for (let k = 0; k < K; k++) if (!inside(k)) fuel[k] = 0; const fire = new Spread(N, DX, z, fuel), { since, heat, wet, cut } = fire;
  function reset() { fire.clear(); flying = []; spots = 0; past = []; lit = false; for (const h of houses) { h.t = -1; h.fall = 0; h.dye = null; } for (const t of trees) { t.dye = null; t.size = t.whole; } smoke.clear(); }
  const smoke = new Haze(FOG, R, TOP); reset();
  const light = k => { const ok = fire.light(k); if (ok && !lit) { lit = true; t0 = fire.time; } return ok; };

  function step(dt) {
    if (!dt) return; const T = dt * LAPSE, ang = (270 - from) * PI / 180; if (turning) { const d = min(turning, dt * 11); from = (from + d) % 360; turning -= d; turn.show(); } Object.assign(fire, { wind, dry, toward: ang });
    // embers: more of them with wind and dry fuel; each stays alight in the air for about a minute
    fire.step(T, k => { if (!embers || Math.random() > T * 9e-5 * embers * (wind / 12) ** 2 * dry * dry) return; const s = wind * (15 - 40 * log(1 - Math.random())), a = ang + 0.5 * (Math.random() - 0.5), x0 = X(k % N), y0 = X(k / N | 0); flying.push({ x0, y0, x1: x0 + s * cos(a), y1: y0 + s * sin(a), t: 0, long: max(0.5, s / wind / LAPSE * 1.6), up: 160 + 0.22 * s, z0: z[k] * LIFT }); }); const sim = fire.time;
    flying = flying.filter(f => { if ((f.t += dt) < f.long) return true; if (hypot(f.x1, f.y1) < R * 0.97) { const k = at(f.x1, f.y1); if (Math.random() < 0.55 * dry * (1 - wet[k]) && light(k)) spots++; const h = houses.find(h => h.t < 0 && hypot(h.x - f.x1, h.y - f.y1) < 45); if (h && Math.random() < 0.5) h.t = sim; } return false; });
    for (const h of houses) { if (h.t < 0) { let near = 0; for (const n of [h.k, h.k + 1, h.k - 1, h.k + N, h.k - N]) near = max(near, heat[n]); if (near > 0.3 && Math.random() < T * 0.0011) h.t = sim; } else { const a = (sim - h.t) / 2400; h.fall = min(0.95, a); h.hot = a < 1 ? 1 : 0; if (Math.random() < T * 1e-4 && a < 1) { const o = houses[Math.random() * houses.length | 0]; if (o.t < 0 && hypot(o.x - h.x, o.y - h.y) < 150) o.t = sim; } } }
    air(T, cos(ang) * wind, sin(ang) * wind);
  }
  /** Smoke: carried by the wind, rising over the fire, thinning out. */
  let owed = 0; function air(T, u, v) {
    owed += T; if (owed < 3) return; const h = owed; owed = 0; smoke.step(h, z => { const s = 0.7 + 0.6 * z / TOP; return [u * s, v * s]; }, z => (5.5 * (1 - 0.75 * z / TOP) + 1) * LIFT, 520);
    for (const k of fire.live) if (heat[k] > 0.05) smoke.add(X(k % N), X(k / N | 0), z[k] * LIFT, h * (fuel[k] === 2 ? 0.012 : 0.004) * heat[k], heat[k] > 0.55 ? 0.05 * heat[k] : 0); for (const o of houses) if (o.t >= 0 && o.fall < 0.95) smoke.add(o.x, o.y, o.z * LIFT, h * 0.007, 0.05);
  }

  // --- picture -----------------------------------------------------------------------------------------------------
  function picture(v, dt, W, H) {
    view = v; if (!v.brush) prepare(v); const { hot, stain, fog } = v, C = v.colors(), soot = blend(C.dark, C.brown, 0.12), bare = blend(C.land, C.brown, 0.3), T = v.time ?? 0;
    for (let k = 0; k < K; k++) { hot[k] = heat[k] > 0.05 ? heat[k] * (0.75 + 0.25 * sin(T * 7 + k)) : 0; const e = 4 * k; let r = soot, a = 0; if (cut[k]) { r = bare; a = 0.95; } else if (since[k] >= 0) a = min(0.82, (fire.time - since[k]) / 200); else if (wet[k] > 0.02) { r = C.sea; a = 0.6 * wet[k]; } stain[e] = 255 * r[0]; stain[e + 1] = 255 * r[1]; stain[e + 2] = 255 * r[2]; stain[e + 3] = 255 * a; }
    for (const t of trees) { const a = since[t.k]; if (a < 0) { if (t.dye) { t.dye = null; t.size = t.whole; } continue; } const age = (fire.time - a) / 500; t.dye = age < 1 ? [1, 0.36 + 0.3 * Math.random(), 0.08, 0.75 * min(1, age * 4)] : [...soot, 0.88]; t.size = t.whole * max(0.72, 1 - 0.28 * age); }
    for (const h of houses) h.dye = h.t < 0 ? null : h.fall < 0.95 ? [1, 0.45 + 0.2 * Math.random(), 0.1, 0.7] : [...soot, 0.85];
    v.pts.n = 0; const flame = fire.live.filter(k => heat[k] > 0.5), many = min(620, flame.length * 5); for (let q = 0; q < many; q++) { const k = flame[(q * 7919) % flame.length], s = (q * 0.618 + 1) % 1, up = (T * (1.1 + s) + s * 9) % 1, big = fuel[k] === 2 ? 1 : 0.5, y = X(k / N | 0) + DX * ((q * 0.37) % 1 - 0.5), x = X(k % N) + DX * ((q * 0.73) % 1 - 0.5); v.spark(x, y, z[k] * LIFT + 20 + 190 * big * up, (74 - 48 * up) * (0.6 + 0.4 * big), 1, 0.78 - 0.5 * up, 0.2 - 0.12 * up, 0.85 * (1 - up)); }
    for (const h of houses) if (h.t >= 0 && h.fall < 0.95) for (let q = 0; q < 3; q++) { const up = (T * 1.4 + q / 3 + h.seed) % 1; v.spark(h.x + 14 * (q - 1), h.y, h.z * LIFT + 20 + 90 * up, 46 - 24 * up, 1, 0.74 - 0.4 * up, 0.16, 0.9 * (1 - up)); }
    for (const f of flying) { const s = f.t / f.long, x = f.x0 + (f.x1 - f.x0) * s, y = f.y0 + (f.y1 - f.y0) * s, zz = f.z0 * (1 - s) + v.height(f.x1, f.y1) * LIFT * s + 4 * f.up * s * (1 - s); v.spark(x, y, zz, 24, 1, 0.55, 0.12, 1); }
    smoke.show(fog); const a = (270 - from) * PI / 180; v.air = { top: TOP, puff: 420, ragged: 0.92, thick: 1 / 140, wind: [cos(a) * 260, sin(a) * 260, 130] }; v.draw(dt, W, H);
  }
  function prepare(v) {
    v.land.set(z); v.sea = false; v.every = 40; v.things = [...houses, ...trees]; v.paint((g, x, y, k, C) => {
      const S = g.canvas.width, im = g.createImageData(S, S), grass = blend(C.land, C.brown, 0.08), wood = blend(C.wood, C.land, 0.16); for (let q = 0; q < S; q++) for (let p = 0; p < S; p++) { const X0 = (p / S * 2 - 1) * R, Y0 = (q / S * 2 - 1) * R, f = hypot(X0 - TOWN[0], Y0 - TOWN[1]) < 620 ? 0 : ease(0.455, 0.485, patch(X0, Y0) + 0.22 * ground(X0, Y0) / 200), c = blend(grass, wood, f), m = 4 * (q * S + p); im.data[m] = 255 * c[0]; im.data[m + 1] = 255 * c[1]; im.data[m + 2] = 255 * c[2]; im.data[m + 3] = 255; } g.putImageData(im, 0, 0);
      g.strokeStyle = C.css("road"); g.lineCap = "round"; const road = (pts, w) => { g.lineWidth = w * k; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(x(a), y(b)) : g.moveTo(x(a), y(b))); g.stroke(); }, [tx, ty] = TOWN; for (let b = -6; b <= 7; b += 2) { const l = sqrt(max(0, 560 ** 2 - (b * 82 - 41) ** 2)); road([[tx - l, ty + b * 82 - 41], [tx + l, ty + b * 82 - 41]], 16); } for (let a = -6; a <= 6; a += 3) { const l = sqrt(max(0, 560 ** 2 - (a * 74 + 37) ** 2)); road([[tx + a * 74 + 37, ty - l], [tx + a * 74 + 37, ty + l]], 16); } road([[tx, ty + 560], [tx, ty - 1400], [tx + 300, -R]], 30); road([[tx + 560, ty - 2 * 82], [R, ty + 100]], 30);
    });
  }

  // --- controls -------------------------------------------------------------------------------------------------------
  const rows = [slider("bl-wind", "Wind", 0, 70 * MPH, 0.1, () => wind, v => { wind = v; }, v => windMph(v / MPH))], turn = slider("bl-from", "Comes from the", 0, 345, 15, () => round(from / 15) * 15 % 360, v => { from = v; turning = 0; }, v => POINTS[round(v / 45) % 8]), dryness = slider("bl-dry", "Dryness", 0.1, 1, 0.05, () => dry, v => { dry = v; }, v => v < 0.35 ? "damp" : v < 0.65 ? "dry" : v < 0.9 ? "very dry" : "as dry as it gets"), throwing = cells("bl-ember", "Embers", [[0, "No embers"], [1, "Some"], [3, "Many"]], 1, v => { embers = +v; });
  const NAME = { fire: "Light a fire", cut: "Cut a break", water: "Drop water", look: "Look around" }, tools = cells("bl-tool", "What the pointer does", Object.entries(NAME), "fire", v => { tool = v; B.stage.style.cursor = v === "look" ? "" : "crosshair"; });
  function work(px, py, phase) {
    if (tool === "look" || !view) return false; const p = view.pick(px, py); if (!p) return phase !== "down"; const k = at(...p); if (tool === "fire") { if (phase !== "up") light(k); return true; }
    if (tool === "cut") { for (const n of [k, k + 1, k + N]) if (since[n] < 0) cut[n] = 1; for (const t of trees) if (cut[t.k]) t.size = 0; return true; } for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const n = k + b * N + a, f = max(0, 1 - hypot(a, b) / 3.6); if (n < 0 || n >= K) continue; wet[n] = max(wet[n], min(1, f * 1.6)); if (heat[n] && f > 0.2) { heat[n] = 0; fire.live = fire.live.filter(q => q !== n); } } return true;
  }

  // --- numbers --------------------------------------------------------------------------------------------------------------
  const strip = el("dl", { class: "block" }), trace = el("canvas", { role: "img", "aria-label": "Burned area over time" }); let dial = [];
  function charts() {
    const sim = fire.time; let n = 0; for (let k = 0; k < K; k++) if (since[k] >= 0 && inside(k)) n++; const area = n * DX * DX, lost = houses.filter(h => h.t >= 0).length; if (lit && (!past.length || sim - past.at(-1).t > 20)) past.push({ t: sim, a: area }); if (past.length > 1200) past = past.filter((_, i) => i % 2 === 0);
    dial = [lit ? land(area) : windMph(wind / MPH), lit ? `burned in ${hours(sim - t0)}` : `wind from the ${POINTS[round(from / 45) % 8]}`, lit ? `time runs ${LAPSE} times faster than life` : tool === "fire" ? "click the ground to light a fire" : ""];
    strip.replaceChildren(figure("Front in forest", windMph(fire.front(2) / MPH) === "0 mph" ? "Under 1 mph" : `${metric() ? (fire.front(2) * 3.6).toFixed(1) + " km/h" : (fire.front(2) / MPH).toFixed(1) + " mph"}`, "On level ground, with the wind"), figure("Front in grass", metric() ? (fire.front(1) * 3.6).toFixed(1) + " km/h" : (fire.front(1) / MPH).toFixed(1) + " mph", "On level ground, with the wind"), figure("Burned", land(area), `${count(100 * n / 12600)}% of the map`), figure("New fires from embers", count(spots), embers ? "Started ahead of the front" : "Embers are off"), figure("Houses on fire or burned", `${lost} of ${houses.length}`, null));
    const [g, W, H] = fit(trace); if (!W) return; const L = 74, T = 8, hh = H - T - 24, ww = W - L - 8, first = past[0]?.t ?? 0, span = max(3600, (past.at(-1)?.t ?? 0) - first), top = max(1e6, ...past.map(p => p.a)) * 1.1; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, ww, hh); if (past.length > 1) { g.fillStyle = ink("c2", 0.5); g.beginPath(); g.moveTo(L, T + hh); for (const p of past) g.lineTo(L + (p.t - first) / span * ww, T + hh - p.a / top * hh); g.lineTo(L + (past.at(-1).t - first) / span * ww, T + hh); g.fill(); }
    g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "right"; g.fillText(land(top / 1.1), L - 6, T + 12); g.textAlign = "left"; g.fillText(`Burned area over ${hours(span)}`, L, H - 6); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.strokeRect(L, T, ww, hh);
  }
  B = bench(room, {
    title: "Light a fire", lead: "Click the hills to start a fire, then change the wind on it. Cut a break in front of it, drop water, and watch what embers do to your plans.", View: World, args: [{ n: N, R, lift: LIFT, up: 1500, things: 2800, sparks: 1500, fog: FOG }], label: "Hills with forest, grass and a town, and a fire", tilt: 0.48, turn: -1.9, near: [0.25, 1.6], start: 1, hold: work,
    panels: [["Pointer", tools], ["Weather", rows[0].node, turn.node, dryness.node, el("div", { style: { margin: "8px 0 0" } }, throwing), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: () => { turning = 90; } }, "Turn the wind by 90°"), el("button", { class: "burgee plain", type: "button", onclick: () => { reset(); B.once(5); } }, "Start over"))]], below: [el("div", { class: "trace" }, trace), el("div", { style: { "margin-top": "22px" } }, strip)], step, paint: picture, charts, dial: () => dial, every: 8,
    how: [
      ["The front", "A cell of 47 m catches fire once the flames have had the time to come over from a neighbor. With the wind they run at a tenth of its speed in forest and a fifth in grass, as in the tool further down. To the sides and against the wind they follow Alexander's ellipse. Uphill the speed doubles every 10 degrees, as on McArthur's fire-danger meters. Downhill it drops to half at most. In tests on flat ground the front keeps to the rule within 1% along the grid and is 13% slow at the worst angle, and a long narrow fire comes out as much as 41% smaller than the ellipse."],
      ["Dryness and embers", "The two rules hold on dry, windy days. How much a damper day slows the fire is a choice made here. So are the embers: they get more with wind and dry fuel, stay alight for about a minute in the air, and about half of them start something where they land."],
      ["What it leaves out", "The fire does not change the wind, which large fires do. Fuel is only forest or grass. Houses catch fire from flames and embers close by, by chance. A break is about 50 m wide. The hills are made up and drawn 2.2 times too tall, houses and trees are far too large."]], refs: ["cruz", "grassfire", "ellipse", "noble"],
  }); B.stage.style.cursor = "crosshair"; Object.assign(B.lab, { light: (x, y) => light(at(x, y)), set: q => { if (q.wind) wind = q.wind; if (q.from !== undefined) from = q.from; if (q.dry) dry = q.dry; if (q.embers !== undefined) embers = q.embers; }, state: () => ({ time: round(fire.time), alive: fire.live.length, spots }) }); return B.section;
}
