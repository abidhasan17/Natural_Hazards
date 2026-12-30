// Make a tornado: size, wind, forward speed, swirl and the ground under it are the reader's.

import { el, fit, ink, on, wind, windMph, metric, count, calm, keepDrawn, pageSignal, state, EF_LIMITS, efInk } from "../state.js";
import { cells, figure } from "../parts.js";
import { REFS, cite } from "../refs.js";
import { ratingOf } from "../closeup.js";
import { MPH, YARD } from "../twister.js";
import { Whirl, SURFACES, KINDS, AIR, GRAV } from "./whirl.js";
import { Stage3D } from "./whirl3d.js";

const KT = 0.514444, { max, min, round, hypot, exp, log } = Math, FONT = `"National Park", sans-serif`;
const flat = m => metric() ? `${count(m)} m` : `${count(m / YARD)} yd`, tall = m => metric() ? `${count(m)} m` : `${count(m / 0.3048)} ft`, gust = v => wind(v / KT);
const SHAPES = {
  rope: ["Rope", { size: 20, gust: 50, move: 8, swirl: 0.18, base: 420 }], cone: ["Cone", { size: 80, gust: 76, move: 15, swirl: 0.35, base: 500 }], wedge: ["Wedge", { size: 380, gust: 88, move: 18, swirl: 0.55, base: 480 }],
  many: ["Several vortices", { size: 230, gust: 85, move: 16, swirl: 0.9, base: 520 }], spout: ["Waterspout", { size: 22, gust: 42, move: 5, swirl: 0.22, base: 330, kind: "water" }],
};
/** Color of a surface in the charts. */
const TONE = { water: "ts", farm: "land-edge", town: "c3", forest: "ink" };

export function tornadoLab(room) {
  const o = new Whirl({ ...SHAPES.cone[1] }), canvas = el("canvas", { role: "img", "aria-label": "The tornado you have set, over a round piece of land" }), top = el("b"), under = el("span"), pace = el("span");
  const stage = el("div", { class: "stage make", tabindex: "0", title: "Drag to look around" }, canvas, el("p", { class: "dial" }, top, under, pace)), cut = el("canvas", { role: "img" }), rise = el("canvas", { role: "img" }), trace = el("canvas", { role: "img", "aria-label": "Strongest wind at 10 m over the last minute, and the ground below" }), strip = el("dl", { class: "block" });
  let view = null, why = ""; try { view = Stage3D.on(canvas); } catch (e) { why = e.message; } if (!view) stage.replaceChildren(el("p", { class: "note", style: { padding: "20px" } }, "This browser cannot draw the picture in three dimensions. The charts below work all the same."));
  const kept = new Map(), past = []; let playing = !calm(), clock = 0, told = -9;

  // --- controls ---------------------------------------------------------------------------------------------
  const play = el("button", { class: "burgee", type: "button", onclick: () => { playing = !playing; play.textContent = playing ? "Pause" : "Play"; } }, playing ? "Pause" : "Play");
  const forget = () => kept.clear(), set = q => { o.set(q); forget(); rows.forEach(r => r.show()); once(); };
  const row = (id, name, lo, hi, step, key, say, { up = v => v, down = v => v } = {}) => { const i = el("input", { type: "range", id, min: lo, max: hi, step }), v = el("output", { for: id }), show = () => { i.value = down(o.q[key]); v.value = say(o.q[key]); }; i.addEventListener("input", () => { set({ [key]: up(+i.value) }); shape.querySelectorAll("input").forEach(b => { b.checked = false; }); }); show(); return { show, node: el("label", { class: "slide", for: id }, el("span", {}, name + " ", v), i) }; };
  const rows = [
    row("mk-size", "Size, middle to strongest wind,", log(12), log(700), 0.01, "size", flat, { up: v => round(exp(v)), down: log }), row("mk-gust", "Strongest wind over open country,", 65 * MPH, 300 * MPH, 0.2, "gust", gust), row("mk-move", "Forward speed,", 0, 75 * MPH, 0.2, "move", gust),
    row("mk-swirl", "Swirl ratio,", 0.15, 1, 0.01, "swirl", v => v.toFixed(2)), row("mk-base", "Cloud base,", 150, 1500, 10, "base", tall)];
  const ground = cells("mk-ground", "Ground under the tornado", KINDS.map(k => [k, SURFACES[k].name]), "farm", k => { o.lay(k); once(); });
  const shape = cells("mk-shape", "Shape to start from", Object.entries(SHAPES).map(([k, v]) => [k, v[0]]), "cone", k => { const { kind, ...q } = SHAPES[k][1]; set(q); if (kind) { o.lay(kind); ground.querySelector(`[value="${kind}"]`).checked = true; } });
  const show = cells("mk-show", "What to show", [["all", "Cloud and dust"], ["wind", "Only the wind"], ["map", "Highest wind so far"]], "all", k => { if (view) { view.winds = k === "wind"; view.map = k === "map"; } once(); });
  const key = (label, title, f) => el("button", { class: "key", type: "button", "aria-label": title, title, onclick: f }, label);
  const house = el("button", { class: "burgee plain", type: "button", onclick: () => { state.pass = { gust: o.q.gust / MPH, move: max(10, o.q.move / MPH), r: o.q.size, base: max(250, o.q.base), off: round(o.q.size * 0.8), title: "the tornado you made", made: true }; location.hash = "tornado-house"; } }, "Put a house in its way");

  const section = el("section", { class: "band buff" }, el("h2", {}, "Make a tornado"),
    el("p", { class: "prose", style: { margin: "8px 0 16px" } }, "Set its size, its wind, how fast it moves and what it runs over. The air is solved while you watch, so the ground changes the wind by itself. Try the same tornado over water and then over a town. Drag the picture to look around."),
    el("div", { class: "bench" }, el("div", {}, stage, el("div", { class: "player" }, play, show, key("+", "Closer", () => zoom(1 / 1.25)), key("−", "Further away", () => zoom(1.25)), document.fullscreenEnabled && key("Full screen", "Full screen", () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen())),
      el("div", { class: "trace" }, trace)),
      el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, "Ground"), ground), el("div", { class: "panel" }, el("h3", {}, "Tornado"), el("div", { style: { margin: "0 0 10px" } }, shape), rows.map(r => r.node), el("div", { class: "actions" }, house)))),
    el("div", { style: { "margin-top": "22px" } }, strip),
    el("div", { class: "halves", style: { "margin-top": "22px" } },
      el("div", {}, el("h3", {}, "A cut through the middle"), el("p", { class: "note", style: { margin: "2px 0 8px" } }, "Color: horizontal wind. Moving strokes: the air going in, up and, at high swirl, down the middle again. Line: the edge of the cloud."), el("div", { class: "cut" }, cut)),
      el("div", {}, el("h3", {}, "Strongest wind by height"), el("p", { class: "note", style: { margin: "2px 0 8px" } }, "Every ground you try leaves its line, until you change the tornado. The rotating wind only, without the forward speed."), el("div", { class: "cut" }, rise))),
    el("details", { style: { "margin-top": "20px" } }, el("summary", {}, "How it works, and what it leaves out"), el("div", { class: "plots", style: { "margin-top": "14px" } }, [
      ["The air", "The flow is solved as in the drum chambers of the laboratories, which go back to Ward: air comes in through the side, turning, and leaves through a honeycomb at the top. The equations of motion are solved on 64 by 44 cells with drag at the ground, about a hundred times a second. The loss in the honeycomb is set so that air starts to sink from the top at a swirl ratio of 0.42, as Jing and others measured."],
      ["The ground", "Each ground has a roughness length: 0.03 m for farmland, 0.5 m for a town and 1 m for a forest, after the Davenport classes. The sea gets the drag at which it stops getting rougher in strong wind, 0.0026. Size and wind are what the tornado would have over open country. When the ground changes, its updraft and its spin stay as they were."],
      ["The picture", "The funnel is cloud, drawn where the solved pressure cools the air to its dew point. Dust and spray are lifted where the wind at the ground is strong enough, carried by the solved wind, and settle again. Trees go over between 75 and 105 mph and houses fail as on the EF scale, each at its own wind. Large tornadoes are shown faster than life."],
      ["What it leaves out", "The flow is round and turbulence is only a mixing length, so there are no gusts. At high swirl real vortices split into several small ones. Those are drawn in from a swirl ratio of 0.42 on, but they are not solved and do not add to any number here. The storm above does not react. Use it to see which way things go, not to design with."]].map(([h, x]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, x)))),
      el("ol", { class: "refs", style: { "margin-top": "16px" } }, ["ward", "jing", "davenport", "curcic", "efscale"].filter(k => REFS[k]).map(k => el("li", {}, cite(REFS[k]))))));
  room.append(section);

  // --- drawing --------------------------------------------------------------------------------------------------
  function zoom(f) { if (view) { view.near = min(1.7, max(0.3, view.near * f)); once(); } }
  const size = () => { const r = min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== round(w * r) || canvas.height !== round(h * r)) { canvas.width = round(w * r); canvas.height = round(h * r); } return w > 0 && h > 0; };
  const paint = dt => { if (view && size()) view.draw(o, dt, canvas.width, canvas.height); };
  function facts() {
    const f = o.facts(), r = ratingOf(f.gust), less = o.q.gust - f.gust, name = SURFACES[o.under].name.toLowerCase(), settled = o.over < 0.02 || o.over > 0.98;
    top.textContent = gust(f.gust); under.textContent = `strongest wind at 10 m, over ${name}`; pace.textContent = o.lapse > 1.05 ? `time runs ${o.lapse < 3 ? o.lapse.toFixed(1) : round(o.lapse)} times faster than life` : "as fast as life";
    strip.replaceChildren(figure("Strongest wind at 10 m", gust(f.gust), r < 0 ? "Below the EF scale" : `As in an EF${r}`), figure("What the ground does", Math.abs(less) < 1 ? "Nothing much" : `${gust(Math.abs(less))} ${less > 0 ? "less" : "more"}`, "Than over open country"), figure("Strongest wind of all", tall(f.high.z) + " up", `${gust(f.high.v)} of rotating wind, ${flat(f.high.r)} from the middle`),
      figure("Pressure falls by", `${count(f.drop / 100)} hPa`, `${(f.drop / 6894.76).toFixed(2)} psi`), figure("Air in the middle", f.sink < -0.5 ? "Sinks" : "Rises", `At ${gust(Math.abs(f.sink))}${f.sink < -0.5 ? ": two cells" : ": one cell"}`), figure("Wind of 65 mph reaches", f.wide < 1 ? "Nowhere" : flat(f.wide), f.wide < 1 ? "At 10 m" : "From side to side, at 10 m"));
    cut.setAttribute("aria-label", `Cut through the tornado: strongest wind ${gust(f.high.v)}, ${tall(f.high.z)} above the ground`); return { f, settled };
  }
  // the cut
  const dots = Array.from({ length: 260 }, () => ({ left: 0 })), small = document.createElement("canvas"), a = [0, 0, 0, 0];
  function section2(dt) {
    const [g, W, H] = fit(cut); if (!W) return; const L = 48, B = 42, T = 8, w = W - L - 8, h = H - T - B, X = max(50, 4 * (o.at || o.q.size)), k = w / 2 / X, Z = h / k, nx = round(w / 4) * 2, nz = round(h / 2); small.width = nx; small.height = nz;
    const c = small.getContext("2d"), pic = c.createImageData(nx, nz), tones = [-1, 0, 1, 2, 3, 4, 5].map(r => (r < 0 ? ink("ts") : efInk(r)).match(/[\d.]+/g).map(Number)), half = nx / 2;
    for (let j = 0; j < nz; j++) { const z = (nz - j - 0.5) / nz * Z; for (let i = 0; i < half; i++) { o.at3((i + 0.5) / half * X, z, a); const v = hypot(a[0], a[1]) / MPH; let r = -1; while (r < 5 && v >= EF_LIMITS[r + 1]) r++; const q = tones[r + 1], al = r < 0 ? 20 + 60 * v / 65 : 225; for (const x of [half + i, half - 1 - i]) { const m = 4 * (j * nx + x); pic.data[m] = q[0]; pic.data[m + 1] = q[1]; pic.data[m + 2] = q[2]; pic.data[m + 3] = al; } } }
    c.putImageData(pic, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, w, h); g.drawImage(small, L, T, w, h); const x0 = L + w / 2, y0 = T + h, time = dt * o.lapse;
    g.save(); g.beginPath(); g.rect(L, T, w, h); g.clip(); g.lineCap = "round"; g.strokeStyle = ink("ink", 0.62); g.lineWidth = 1.3; g.beginPath();
    for (const d of dots) { if ((d.left -= dt) <= 0 || d.z > Z || Math.abs(d.x) > X * 1.05) { d.x = (Math.random() * 2 - 1) * X; d.z = Z * Math.random() ** 1.7; d.left = 0.8 + 2 * Math.random(); } const s = d.x < 0 ? -1 : 1; o.at3(Math.abs(d.x), d.z, a); const u = a[1] * s, v = a[2], q = 15 / (o.W * k); d.x += u * time; if (d.x * s < 0) d.x = 0.01 * s; d.z = max(0.2, d.z + v * time); g.moveTo(x0 + d.x * k, y0 - d.z * k); g.lineTo(x0 + (d.x - u * q) * k, y0 - (d.z - v * q) * k); } g.stroke();
    // where the cloud ends
    const far = o.at3(o.L * 0.98, o.L * 0.6, a)[3]; g.strokeStyle = ink("water", 0.9); g.lineJoin = "round"; for (const [wide, tone] of [[4.5, ink("water", 0.85)], [1.8, ink("ink")]]) { g.lineWidth = wide; g.strokeStyle = tone; for (const s of [-1, 1]) { let open = false; g.beginPath(); for (let i = 60; i >= 0; i--) { const z = i / 60 * min(Z, o.q.base * 0.995), need = AIR * GRAV * (o.q.base - z); if (far - o.at3(0, z, a)[3] < need) continue; let lo = 0, hi = X * 1.2; if (far - o.at3(hi, z, a)[3] >= need) lo = hi; else for (let q = 0; q < 18; q++) { const m = (lo + hi) / 2; far - o.at3(m, z, a)[3] >= need ? lo = m : hi = m; } open ? g.lineTo(x0 + s * lo * k, y0 - z * k) : g.moveTo(x0 + s * lo * k, y0 - z * k); open = true; } g.stroke(); } }
    g.restore(); axes(g, { L, T, w, h, x0, y0, k, X, Z, W, H });
  }
  const nice = (span, n) => { const p = 10 ** Math.floor(Math.log10(span / n)), m = span / n / p; return p * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10); };
  function axes(g, { L, T, w, h, x0, y0, k, X, Z, H }) {
    g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(L, T); g.lineTo(L, y0); g.lineTo(L + w, y0); g.stroke(); const uz = metric() ? 1 : 0.3048, ux = metric() ? 1 : YARD, sz = nice(Z / uz, 4), sx = nice(X / ux, 2.4);
    g.textAlign = "right"; g.textBaseline = "middle"; for (let v = 0; v * uz <= Z; v += sz) { const y = y0 - v * uz * k; g.beginPath(); g.moveTo(L - 4, y); g.lineTo(L, y); g.stroke(); if (y > T + 6) g.fillText(count(v), L - 7, min(y, y0 - 4)); } g.textBaseline = "alphabetic";
    g.textAlign = "center"; for (let v = 0; v * ux <= X; v += sx) for (const s of v ? [-1, 1] : [1]) { const x = x0 + s * v * ux * k; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + 4); g.stroke(); if (x > L + 14 && x < L + w - 14) g.fillText(count(v), x, y0 + 18); } g.textAlign = "left"; g.fillText(metric() ? "m" : "ft", 6, T + 12); g.textAlign = "center"; g.fillText(metric() ? "m from the middle" : "yd from the middle", L + w / 2, H - 4);
  }
  // the profile
  const profile = () => { const { nr, nz, zc, rc, g, u } = o.air, out = [], z0 = o.z0(); for (let j = 0; j < nz && zc[j] < 1.2; j++) { let v = 0; for (let i = 0; i < nr; i++) v = max(v, hypot(g[j * nr + i] / rc[i], 0.5 * (u[j * (nr + 1) + i] + u[j * (nr + 1) + i + 1]))); out.push([zc[j] * o.L, v * o.W]); } const [h, v] = out[0]; return [0.08, 0.2, 0.4, 0.7].map(f => [f * h, v * log(1 + f * h / z0) / log(1 + h / z0)]).concat(out); };   // the log law fills in below the lowest cell
  function heights() {
    const [g, W, H] = fit(rise); if (!W) return; const L = 48, B = 30, T = 8, w = W - L - 94, h = H - T - B, Z = max(60, 1.5 * o.q.size), vmax = 1.21 * o.spin, x = v => L + v / vmax * w, y = z => T + h - z / Z * h; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, w, h); g.font = `500 13px ${FONT}`; g.lineWidth = 1;
    const uz = metric() ? 1 : 0.3048, sz = nice(Z / uz, 5), name = metric() ? "m" : "ft", su = nice(vmax / KT * (state.unit === "mph" ? 1.15078 : state.unit === "ms" ? 0.514444 : state.unit === "kmh" ? 1.852 : 1), 4), per = KT / (state.unit === "mph" ? 1.15078 : state.unit === "ms" ? 0.514444 : state.unit === "kmh" ? 1.852 : 1);
    g.strokeStyle = ink("hair"); g.beginPath(); for (let v = su; v * per < vmax; v += su) { g.moveTo(x(v * per), T); g.lineTo(x(v * per), T + h); } for (let v = sz; v * uz < Z; v += sz) { g.moveTo(L, y(v * uz)); g.lineTo(L + w, y(v * uz)); } g.stroke(); g.fillStyle = ink("muted"); g.textAlign = "right"; g.textBaseline = "middle"; for (let v = 0; v * uz <= Z; v += sz) if (y(v * uz) > T + 6) g.fillText(count(v), L - 7, min(y(v * uz), T + h - 4)); g.textBaseline = "alphabetic"; g.textAlign = "center"; for (let v = 0; v * per < vmax; v += su) g.fillText(count(v), x(v * per), T + h + 18); g.textAlign = "left"; g.fillText(name, 6, T + 12); g.textAlign = "right"; g.fillText(wind(0).replace("0 ", ""), W - 2, T + h + 18);
    g.strokeStyle = ink("ink", 0.8); g.beginPath(); g.moveTo(L, T); g.lineTo(L, T + h); g.lineTo(L + w, T + h); g.stroke(); const ends = []; g.save(); g.beginPath(); g.rect(L, T, w + 2, h); g.clip();
    const now = o.under; for (const [k, p] of [...kept].sort((p, q) => (p[0] === now) - (q[0] === now))) { g.strokeStyle = ink(TONE[k]); g.lineWidth = k === now ? 3 : 1.7; g.lineJoin = "round"; g.beginPath(); p.forEach(([z, v], i) => i ? g.lineTo(x(v), y(z)) : g.moveTo(x(0), y(0)) || g.lineTo(x(v), y(z))); g.stroke(); const e = p.filter(q => q[0] <= Z).at(-1); ends.push([k, x(e[1])]); } g.restore();
    // names at the right, at the height where the lines are furthest apart: near the ground
    g.textAlign = "left"; g.textBaseline = "middle"; const at = 10; const tags = [...kept].map(([k, p]) => { const i = p.findIndex(q => q[0] > at), f = i < 1 ? 0 : (at - p[i - 1][0]) / (p[i][0] - p[i - 1][0]), v = i < 1 ? p[0][1] : p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f; return [k, v]; }).sort((p, q) => q[1] - p[1]); tags.forEach(([k, v], i) => { const Y = T + 12 + 19 * i; g.fillStyle = ink(TONE[k]); g.fillRect(L + w + 8, Y - 5, 9, 9); g.fillStyle = ink("ink"); g.font = `${k === now ? 700 : 500} 13px ${FONT}`; g.fillText({ water: "Water", farm: "Farmland", town: "Town", forest: "Forest" }[k], L + w + 21, Y); }); g.textBaseline = "alphabetic";
    rise.setAttribute("aria-label", "Strongest wind by height. At 10 m: " + tags.map(([k, v]) => `${SURFACES[k].name} ${gust(v)}`).join(", "));
  }
  // the last minute
  function minute() {
    const [g, W, H] = fit(trace); if (!W) return; const L = 48, w = W - L - 4, T = 6, h = H - T - 24, lo = 0, hi = max(o.q.gust * 1.12, ...past.map(p => p.v)) || 1, y = v => T + h - (v - lo) / (hi - lo) * h, SPAN = 60, x = t => L + w - (clock - t) / SPAN * w; g.clearRect(0, 0, W, H); g.fillStyle = ink("water"); g.fillRect(L, T, w, h);
    for (let i = 1; i < past.length; i++) { const p = past[i]; g.fillStyle = ink(TONE[p.kind], p.kind === "forest" ? 0.3 : 0.36); const a0 = max(L, x(past[i - 1].t)); g.fillRect(a0, T + h - 7, max(0, x(p.t) - a0 + 0.6), 7); }
    g.strokeStyle = ink("muted"); g.setLineDash([5, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(L, y(o.q.gust)); g.lineTo(L + w, y(o.q.gust)); g.stroke(); g.setLineDash([]); g.strokeStyle = ink("flag"); g.lineWidth = 2.4; g.lineJoin = "round"; g.beginPath(); past.forEach((p, i) => i ? g.lineTo(x(p.t), y(p.v)) : g.moveTo(x(p.t), y(p.v))); g.stroke();
    g.font = `500 13px ${FONT}`; g.fillStyle = ink("muted"); g.textAlign = "left"; g.fillText("dashed: over open country", L + 8, y(o.q.gust) + 16); g.textAlign = "right"; g.fillText(wind(o.q.gust / KT, true), L - 6, y(o.q.gust) + 4); g.fillText("0", L - 6, T + h); g.fillText("now", L + w, H - 6); g.textAlign = "left"; g.fillText("Strongest wind at 10 m, last minute", L, H - 6); g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(L, T); g.lineTo(L, T + h); g.lineTo(L + w, T + h); g.stroke();
  }
  let stale = 0; const once = () => { stale = 40; };                                // after a change while paused: let the air settle and draw again
  const charts = dt => { const { settled } = facts(); if (settled) kept.set(o.under, profile()); section2(dt); heights(); minute(); };

  // --- turning ----------------------------------------------------------------------------------------------------
  if (view) {
    let grab = null; stage.addEventListener("pointerdown", e => { grab = [e.clientX, e.clientY, view.turn, view.tilt]; stage.setPointerCapture(e.pointerId); }); stage.addEventListener("pointermove", e => { if (!grab) return; view.turn = grab[2] - (e.clientX - grab[0]) * 0.006; view.tilt = min(1.25, max(0.02, grab[3] + (e.clientY - grab[1]) * 0.004)); once(); }); for (const k of ["pointerup", "pointercancel"]) stage.addEventListener(k, () => { grab = null; });
    stage.addEventListener("keydown", e => { const d = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key]; if (d) { e.preventDefault(); view.turn += d[0]; view.tilt = min(1.25, max(0.02, view.tilt + d[1])); once(); } });
  }

  // --- running ------------------------------------------------------------------------------------------------------
  const gone = pageSignal(); let last = performance.now(), away = true, mean = 16, n = 0, since = 0; const watch = new IntersectionObserver(e => { away = !e.some(x => x.isIntersecting); last = performance.now(); }, { rootMargin: "80px" }); watch.observe(section); gone.addEventListener("abort", () => watch.disconnect());
  const tick = now => {
    if (gone.aborted) return; requestAnimationFrame(tick); const raw = now - last, dt = min(0.05, raw / 1000); last = now; if (away || document.hidden || !playing && stale <= 0) return;
    if (raw < 400) { mean += (raw - mean) * 0.05; if (view && ++since > 60 && mean > 30 && view.fine > 0.2) { view.fine *= 0.6; since = 0; } }
    stale--; o.step(playing ? dt : dt * 0.6, mean > 30 ? 2 : clock < 4 ? 5 : 3); if (playing) { clock += dt; if (!past.length || clock - past.at(-1).t > 0.12) { past.push({ t: clock, v: o.top + o.q.move, kind: o.under }); while (past.length && clock - past[0].t > 61) past.shift(); } }
    paint(playing ? dt : 0); if (++n % 5 === 0) charts(playing ? dt * 5 : 0);
  };
  if (calm()) { o.settle(6); stale = 2; } requestAnimationFrame(tick);
  on(window, "theme", () => { once(); charts(0); }); on(window, "unit", () => { rows.forEach(r => r.show()); once(); charts(0); }); for (const c of [cut, rise, trace]) keepDrawn(c.parentNode, () => charts(0), { unit: false }); keepDrawn(stage, once, { unit: false });
  Object.assign(stage, { lab: { o, view, step: (k, dt = 1 / 30, pictures = 45) => { for (let i = 0; i < k; i++) { o.step(dt, 6); clock += dt; past.push({ t: clock, v: o.top + o.q.move, kind: o.under }); if (i >= k - pictures) paint(dt); } charts(dt); }, stop: () => { playing = false; stale = 0; }, why } }); return section;
}
