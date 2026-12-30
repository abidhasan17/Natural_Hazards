// Front page: the list of hazards on the land, the moving figure over the water.

import { el, fit, ink, on, load, keepDrawn, pageSignal, calm, allStorms, count } from "../state.js";
import { FLOWS, INKS, N } from "../flows.js";
import { roseLines } from "../glyphs.js";

// flow: figure to show. data: where the record will come from.
const HAZARDS = [
  { name: "Hurricanes", flow: "hurricane", href: "#hurricanes", open: "Open the hurricane record", extent: "Every tropical cyclone on record, worldwide.", figure: "Spiral bands drawn in at the surface, an eyewall, and outflow turning the other way aloft." },
  { name: "Tornadoes", flow: "tornado", href: "#tornadoes", open: "Open the tornado record", extent: "Every tornado on record in the United States since 1950.", figure: "More swirl widens the core until it breaks into several smaller vortices." },
  { name: "Thunderstorm winds", flow: "downburst", data: "Planned from the NOAA Storm Events Database.", figure: "A downburst: air falls, hits the ground and spreads, with a roll at its leading edge." },
  { name: "Floods", flow: "flood", data: "Planned from the NOAA Storm Events Database and FEMA flood claims.", figure: "A river leaving its banks as the stage rises." },
  { name: "Wildfires", flow: "wildfire", data: "Planned from NASA FIRMS active-fire data.", figure: "A fire front, tallest where it runs with the wind." },
  { name: "Winter storms", flow: "winter", data: "Planned from the NOAA Storm Events Database.", figure: "Snow carried by a gusting wind." },
  { name: "Earthquakes", flow: "earthquake", data: "Planned from the USGS earthquake catalog.", figure: "Surface waves: each point of ground moves in a small ellipse." },
  { name: "Tsunamis", flow: "tsunami", data: "Planned from the NOAA NCEI tsunami database.", figure: "A low, long wave that grows as the water gets shallow." },
  { name: "Volcanic eruptions", flow: "volcano", data: "Planned from the Smithsonian Global Volcanism Program.", figure: "An ash column that spreads where it stops rising." },
];

export default async function hazards(room) {
  const canvas = el("canvas", { "aria-hidden": "true" }), chart = el("canvas", { "aria-hidden": "true" }), turn = el("div", { class: "turn", title: "Drag to turn" });
  const knob = el("input", { type: "range", id: "knob", min: 0, max: 1, step: 0.01 }), knobName = el("span"), caption = el("p", { class: "note" });
  const items = HAZARDS.map((h, i) => {
    const li = el("li", { class: h.href ? null : "shut" });
    const show = () => pick(i);
    if (h.href) li.append(el("a", { href: h.href, onpointerenter: show, onfocus: show }, el("span", { class: "nm" }, h.name)), h.line = el("span", { class: "ds" }, h.extent), el("a", { class: "burgee", href: h.href, onfocus: show }, h.open));
    else li.append(el("button", { type: "button", onpointerenter: show, onfocus: show, onclick: show }, el("span", { class: "nm" }, h.name)), el("span", { class: "ds" }, "Not open yet. " + h.data));
    return li;
  });
  const hero = el("section", { class: "hero" }, chart, canvas, turn,
    el("div", { class: "hazards" }, el("h1", {}, "Pick a natural hazard"), el("ul", {}, items)),
    el("div", { class: "figcap" }, el("label", { class: "slide", for: "knob" }, knobName, knob), caption));
  room.append(hero);

  allStorms().then(all => { HAZARDS[0].line.textContent = `${count(all.length)} tropical cyclones worldwide, ${all[0].season} to ${all.now}: tracks, wind fields, satellite pictures, losses and insurance.`; }).catch(() => {});

  // --- figure ------------------------------------------------------------------------------------
  let now = 0, was = 0, since = -9, yaw = 0.5, spin = 0, t = 40, knobs = HAZARDS.map(h => FLOWS[h.flow].slider[1]);
  function pick(i) {
    if (i === now) return;
    was = now; now = i; since = t; label();
    items.forEach((li, k) => li.classList.toggle("on", k === i));
    if (calm()) { since = -9; frame.once = true; }
  }
  function label() { const h = HAZARDS[now]; knobName.textContent = FLOWS[h.flow].slider[0]; knob.value = knobs[now]; caption.textContent = h.figure; }
  items[0].classList.add("on"); label();
  knob.addEventListener("input", () => { knobs[now] = +knob.value; frame.once = true; });
  let grab = null;
  turn.addEventListener("pointerdown", e => { grab = [e.clientX, yaw]; turn.setPointerCapture(e.pointerId); });
  turn.addEventListener("pointermove", e => { if (grab) { yaw = grab[1] + (e.clientX - grab[0]) * 0.008; frame.once = true; } });
  for (const k of ["pointerup", "pointercancel"]) turn.addEventListener(k, () => { grab = null; });

  // --- the chart underneath ---------------------------------------------------------------------------
  let geo = null, view;
  // Room for the figure: right of the coast and above its caption, or the top of a phone screen.
  const place = (W, H) => W <= 760 ? { x0: 0, x1: W, y0: 14, y1: innerHeight * 0.58 - 96 } : { x0: W * 0.5, x1: W - 16, y0: 26, y1: H - 142 };
  /** Scale and center so that a figure of this height and tilt fills its room. */
  const frameOf = F => {
    const p = F.pitch * Math.PI / 180, up = F.tall * Math.cos(p) + 1.5 * Math.sin(p), down = 1.5 * Math.sin(p) + 0.08;
    const S = Math.min((view.y1 - view.y0) / (up + down), (view.x1 - view.x0) / 3.05);
    return { p, S, cx: (view.x0 + view.x1) / 2, cy: (view.y0 + view.y1) / 2 + S * (up - down) / 2 };
  };
  const drawChart = () => {
    const [g, W, H] = fit(chart); view = place(W, H);
    g.fillStyle = ink("water"); g.fillRect(0, 0, W, H);
    const tall = W <= 760, k = tall ? 0 : Math.max(H / 4.4, W * 0.15), top = 21.25, c = Math.cos(18.6 * Math.PI / 180), x0 = W * 0.485, lon0 = -86.85;
    const X = lon => x0 + (lon - lon0) * k * c, Y = lat => (top - lat) * k;
    if (tall) { g.fillStyle = ink("land"); g.fillRect(0, innerHeight * 0.58, W, H); g.strokeStyle = ink("ink"); g.lineWidth = 1; g.beginPath(); g.moveTo(0, innerHeight * 0.58); g.lineTo(W, innerHeight * 0.58); g.stroke(); return; }
    g.strokeStyle = ink("hair"); g.lineWidth = 1; g.beginPath();
    for (let v = -94; v < -76; v++) { g.moveTo(X(v), 0); g.lineTo(X(v), H); } for (let v = 12; v < 24; v++) { g.moveTo(0, Y(v)); g.lineTo(W, Y(v)); } g.stroke();
    if (!geo) return;
    const trace = (list, close) => { const p = new Path2D(); for (const r of list) { let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; b += r[i + 1]; i ? p.lineTo(X(a * geo.unit), Y(b * geo.unit)) : p.moveTo(X(a * geo.unit), Y(b * geo.unit)); } if (close) p.closePath(); } return p; };
    const land = trace(geo.land, true); g.lineJoin = "round";
    for (const [w, tone] of [[64, "shoal"], [47, "line"], [45, "shoal"], [31, "line"], [29, "shoal"], [15, "line"], [13, "shoal"]]) { g.strokeStyle = ink(tone); g.lineWidth = w; g.stroke(land); }
    g.fillStyle = ink("land"); g.fill(land);
    g.strokeStyle = ink("land-edge", 0.35); g.lineWidth = 0.8; g.stroke(trace(geo.borders, false));
    g.strokeStyle = ink("ink"); g.lineWidth = 1.2; g.stroke(land);
  };
  load("data/map-front.json").then(d => { geo = d; drawChart(); }).catch(() => {});
  keepDrawn(chart, () => { drawChart(); frame.once = true; }, { unit: false });

  // --- animation ------------------------------------------------------------------------------------------
  const rose = roseLines(), p = [0, 0, 0, 0], q = [0, 0, 0, 0], gone = pageSignal();
  let last = performance.now(), seen = true;
  const watch = new IntersectionObserver(e => { seen = e[0].isIntersecting; }); watch.observe(hero); gone.addEventListener("abort", () => watch.disconnect());
  function frame(clock) {
    if (gone.aborted) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (clock - last) / 1000); last = clock;
    if (!seen || document.hidden || !view) return;
    if (calm()) { if (!frame.once) return; frame.once = false; } else { t += dt; if (!grab) spin += dt * 0.05; }
    draw();
  }
  function draw() {
    const [g, W, H] = fit(canvas); g.clearRect(0, 0, W, H);
    const F = FLOWS[HAZARDS[now].flow], G = FLOWS[HAZARDS[was].flow], f = Math.min(1, (t - since) / 1.15), m = f * f * (3 - 2 * f), mix = m < 1;
    const to = frameOf(F), from = frameOf(G), blend = key => from[key] + (to[key] - from[key]) * m;
    const pitch = blend("p"), S = blend("S"), cx = blend("cx"), cy = blend("cy"), sp = Math.sin(pitch), cp = Math.cos(pitch), a = yaw + spin, ca = Math.cos(a), sa = Math.sin(a);
    const X = v => cx + S * (v[0] * ca - v[1] * sa), Y = v => cy - S * ((v[2] || 0) * cp + (v[0] * sa + v[1] * ca) * sp);
    // the compass rose lies flat on the chart
    const m1 = ink("magenta", 0.55), m2 = ink("magenta", 0.95);
    for (const [set, c, w] of [[rose.thin, m1, 1], [rose.bold, m2, 1.6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [u, v] of set) { const s = 1.3; g.moveTo(X([u[0] * s, u[1] * s]), Y([u[0] * s, u[1] * s])); g.lineTo(X([v[0] * s, v[1] * s]), Y([v[0] * s, v[1] * s])); } g.stroke(); }
    g.font = `600 13px "National Park", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = m2;
    for (const [n, d] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]]) { const v = [Math.sin(d * Math.PI / 180) * 1.42, Math.cos(d * Math.PI / 180) * 1.42]; g.fillText(n, X(v), Y(v)); }
    const paths = INKS.map(() => new Path2D()), k1 = knobs[now], k0 = knobs[was], tr = F.trail;
    const put = (i, time, o) => { F.at(i, time, o, k1); if (mix) { G.at(i, time, q, k0); const s = o[3]; for (let j = 0; j < 3; j++) o[j] = q[j] + (o[j] - q[j]) * m; o[3] = m < 0.5 ? q[3] : s; } };
    const n = W < 760 ? 2600 : N;
    for (let i = 0; i < n; i++) {
      put(i, t, p); const x = X(p), y = Y(p), c = p[3]; if (c < 0) continue;
      put(i, t - tr, p); const x1 = X(p), y1 = Y(p);
      put(i, t - 2 * tr, p); const x2 = X(p), y2 = Y(p), jump = S * 0.4;
      if (Math.abs(x - x1) + Math.abs(y - y1) > jump) { paths[c].moveTo(x - 0.6, y); paths[c].lineTo(x, y); continue; }   // just started over
      if (Math.abs(x1 - x2) + Math.abs(y1 - y2) > jump) paths[c].moveTo(x1, y1); else { paths[c].moveTo(x2, y2); paths[c].lineTo(x1, y1); }
      paths[c].lineTo(x + 0.01, y);
    }
    g.lineCap = "round";
    paths.forEach((path, i) => { g.strokeStyle = ink(INKS[i][0], INKS[i][1]); g.lineWidth = m < 0.5 ? G.dot ?? 1.35 : F.dot ?? 1.35; g.stroke(path); });
  }
  frame.once = true; requestAnimationFrame(frame);
}
