// Ten pictures that explain natural hazards. Every number is counted by pipeline/pictures.py in NOAA's files or in the record of this site.

import { load, el, on, ink, fit, tip, strong, count, keepDrawn, wind, metric, suggestUnit, UNITS } from "../state.js";
import { s, donut, clock, heat, share, numbersOf, keepButton } from "../plots.js";
import { cells } from "../parts.js";
import { places } from "../shares.js";
import { REFS, cite } from "../refs.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EF = ["Not rated", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"], EF_INK = ["td", "ts", "c1", "c2", "c3", "c4", "c5"].map(t => `var(--${t})`);
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"], word = n => WORDS[n] ?? count(n), sum = v => v.reduce((a, b) => a + b, 0), up = t => t[0].toUpperCase() + t.slice(1);

const ofAll = q => Math.min(99, Math.round(100 * q.none / q.n));                 // events without deaths, of 100
/** Whole numbers in the same proportion that add up to 100. */
function hundred(v) {
  const raw = v.map(x => 100 * x / sum(v)), n = raw.map(Math.floor); let left = 100 - sum(n);
  for (const [, i] of raw.map((x, i) => [x - n[i], i]).sort((a, b) => b[0] - a[0])) if (left-- > 0) n[i]++;
  return n;
}
const PERSON = (x, y = 0) => `M${x + 5} ${y}a2.7 2.7 0 1 1 -.01 0zM${x + 1} ${y + 8}q0 -1.7 1.7 -1.7h4.6q1.7 0 1.7 1.7v6.6h-1.6v8.4h-4.8v-8.4h-1.6z`;
/** A row of people. room: how many would fill the whole width. */
const people = (n, room, color) => { const g = s("svg", { viewBox: `0 0 ${room * 12.4} 24`, "aria-hidden": "true", class: "people" }); g.append(s("path", { d: Array.from({ length: n }, (_, i) => PERSON(i * 12.4)).join(""), fill: color })); return g; };

/** One picture: a statement, a few words, the drawing, where the numbers come from, and the numbers. */
function poster(heading, text, show, { source, table, wide = false, go }) {
  const box = el("section", { class: `band poster${wide ? " wide" : ""}`, "data-source": source.short }, el("div", { class: "say2" }, el("h2", {}, heading), el("p", { class: "prose" }, text)), el("div", { class: "show" }, show));
  box.append(el("div", { class: "under" }, el("p", { class: "note" }, source.text, go && " ", go && el("a", { href: go[0] }, go[1])), numbersOf(heading, table).box)); box.prepend(keepButton(() => box, heading)); return box;
}

export default async function pictures(room) {
  suggestUnit("mph");
  const D = await load("data/pictures.json"), M = n => LONG[+n.slice(5) - 1] + " " + n.slice(0, 4), span = `${M(D.from)} to ${M(D.through)}`, SE = { short: "Source: NOAA Storm Events", text: `NOAA Storm Events, ${span}, direct deaths.` };
  room.append(el("header", { class: "lead" }, el("h1", {}, "In pictures"), el("p", { class: "prose" }, "Ten pictures that explain natural hazards. Every number in them is counted from the record. The arrow in the corner saves a picture with its source, for a class, a talk or a paper.")));

  // 1. What kills, what costs
  const names = D.killed.map(q => q[0]), of100 = hundred(D.killed.map(q => q[1])), by = k => of100[names.indexOf(k)], rows = el("ul", { class: "crowd" }, names.map((n, i) => el("li", { onpointermove: e => tip(e, strong(n), `${count(D.killed[i][1])} deaths, ${share(D.killed[i][1], D.total)} of all`), onpointerleave: () => tip(null) }, el("span", {}, n), people(of100[i], of100[0], i ? "var(--c5)" : "var(--c2)"), el("b", {}, of100[i]))));
  const COST = ["var(--p1)", "var(--p2)", "var(--p3)", "var(--p4)", "var(--p5)"], dear = D.cost.slice(0, 4).map(([name, v, n], i) => ({ name, v, color: COST[i], tip: [`$${count(v)} billion in ${n} disasters`] })), rest = D.cost.slice(4); dear.push({ name: "Wildfires, winter storms, freezes", v: sum(rest.map(q => q[1])), color: COST[4], tip: [`$${count(sum(rest.map(q => q[1])))} billion in ${sum(rest.map(q => q[2]))} disasters`] });
  const money = el("div"), all = sum(D.cost.map(q => q[1])); donut(money, () => dear, { label: "Cost of the great disasters by kind", middle: () => [`$${(all / 1000).toFixed(1)}`, "trillion"] });
  room.append(poster("Heat kills the most. Hurricanes cost the most.", `Of 100 people the weather killed in the United States since ${D.from.slice(0, 4)}, ${by("Heat")} died of heat, ${by("Floods and landslides")} in floods and ${by("Tornadoes")} in tornadoes. Of 100 dollars of damage in the great disasters, ${Math.round(100 * D.cost[0][1] / all)} went to hurricanes and tropical storms.`,
    el("div", { class: "pair" }, el("div", {}, el("h3", {}, "Of 100 people killed by the weather"), rows), el("div", {}, el("h3", {}, "What the great disasters cost"), money)),
    { wide: true, source: { short: "Sources: NOAA Storm Events; NOAA NCEI billion-dollar disasters", text: ["Deaths: NOAA Storm Events, ", span, `, ${count(D.total)} direct deaths. It holds what was reported to the Weather Service; for heat and cold, other databases give quite different numbers (`, el("a", { href: REFS.dixon.url }, "Dixon and others, 2005"), "). Cost: NOAA's list of disasters over a billion dollars, 1980 to 2024, in 2024 dollars."] }, table: () => [["", "Direct deaths", "Cost, $ billion of 2024", "Disasters over $1 billion"], [...D.killed.map(([n, v]) => [n, v, "", ""]), ...D.cost.map(([n, v, k]) => [n, "", v, k])]] }));

  // 2. Ratings
  const R = D.ratings, tor = hundred(R.n), die = hundred(R.dead), strong3 = sum(R.n.slice(4)) / sum(R.n), strongDead = sum(R.dead.slice(4)) / sum(R.dead), few = Math.round(1 / strong3);
  const field = (v, what, raw) => el("div", { class: "hundred", role: "img", "aria-label": `Of 100 ${what}: ${EF.map((n, i) => `${v[i]} ${n}`).join(", ")}` }, v.flatMap((n, k) => Array.from({ length: n }, () => el("i", { style: { background: EF_INK[k] }, onpointermove: e => tip(e, strong(EF[k]), `${count(raw[k])} ${what}, ${share(raw[k], sum(raw))}`), onpointerleave: () => tip(null) }))));
  room.append(poster(`One tornado in ${few} makes ${Math.round(100 * strongDead)}% of the deaths`, `Most tornadoes are weak and harm no one: ${ofAll(D.few.tornadoes)} of 100 killed nobody. Those of EF3 and stronger are rare, and nearly all the harm is theirs. That is why a shelter is designed for the strong one. At night the risk grows too: ${Math.round(100 * R.night / sum(R.n))}% of tornadoes come after dark, with ${Math.round(100 * R.nightDead / sum(R.dead))}% of the deaths.`,
    el("div", { class: "pair" }, el("div", {}, el("h3", {}, "100 tornadoes"), field(tor, "tornadoes", R.n)), el("div", {}, el("h3", {}, "100 deaths"), field(die, "deaths", R.dead)), el("ul", { class: "swatches", "aria-label": "Color key" }, EF.map((n, k) => el("li", {}, el("i", { style: { background: EF_INK[k] } }), n)))),
    { source: { short: "Source: NOAA Storm Prediction Center, Storm Events", text: `The tornado record of the United States, 1950 to ${D.through.slice(0, 4)}: ${count(sum(R.n))} tornadoes, ${count(sum(R.dead))} direct deaths.` }, go: ["#tornadoes", "Open the tornadoes"], table: () => [["Rating", "Tornadoes", "Deaths"], EF.map((n, i) => [n, R.n[i], R.dead[i]])] }));

  // 3. Where people died
  const four = [["tornadoes", "Tornadoes"], ["floods", "Floods"], ["storm-winds", "Thunderstorm winds"], ["winter-storms", "Winter storms"]], part = (k, n) => { const v = places(D.where[k]); return v.find(q => q.name === n).v / sum(v.map(q => q.v)); };
  room.append(poster("A mobile home in a tornado. A car in a flood.", `${Math.round(100 * part("tornadoes", "Mobile homes"))}% of the people killed by tornadoes were in mobile homes; research puts the risk of dying there at ten times that in a house or more. In floods ${Math.round(100 * part("floods", "Vehicles"))}% were in vehicles, and in winter storms ${Math.round(100 * part("winter-storms", "Vehicles"))}%.`,
    el("div", { class: "four" }, four.map(([k, n]) => { const b = el("div"), v = places(D.where[k]); donut(b, () => v, { label: `Where people were killed: ${n.toLowerCase()}`, unit: " deaths", middle: (d, t) => [count(t), "deaths"] }); return el("div", {}, el("h3", {}, n), b); })),
    { wide: true, source: { short: SE.short, text: [SE.text, " Vehicles include towed trailers. Floods include flash floods, river floods, heavy rain and storm surge. The risk in mobile homes: ", el("a", { href: REFS.mobile.url }, "Sutter and Simmons, 2010"), "."] }, table: () => [["Place", ...four.map(q => q[1])], [...new Set(four.flatMap(([k]) => D.where[k].map(q => q[0])))].map(p => [p, ...four.map(([k]) => new Map(D.where[k]).get(p) ?? 0)])] }));

  // 4. The clock
  const kinds = Object.keys(D.hours); let kind = kinds[0]; const dial = el("div"), drawDial = clock(dial, () => D.hours[kind], { label: "Reports by hour of the day", say: n => `${count(n)} reports` }), pick = cells("pic-clock", "Kind of weather", kinds.map(k => [k, k]), kind, v => { kind = v; drawDial(); });
  const early = k => Math.round(100 * sum(D.hours[k].slice(0, 12)) / sum(D.hours[k]));
  room.append(poster("Storms come in the afternoon. Floods do not sleep.", `The sun heats the ground, the air rises, and by late afternoon the storms are there. Tornadoes, storm winds, hail and lightning all follow that clock. Flash floods follow it least: ${early("Flash floods")}% begin between midnight and noon, against ${early("Tornadoes")}% of the tornadoes. At night the water on the road is hard to see.`,
    el("div", {}, pick, dial), { source: { short: "Source: NOAA Storm Events", text: `NOAA Storm Events, ${span}, by local standard time. Dark half: 6 pm to 6 am. Reports "at midnight" to the minute are left out, because their hour was not known.` }, table: () => [["Hour", ...kinds], Array.from({ length: 24 }, (_, h) => [`${h}:00`, ...kinds.map(k => D.hours[k][h])])] }));

  // 5. The year
  const year = el("div"), yr = Object.entries(D.months); heat(year, () => yr.map(([name, v]) => ({ name, v: v.map(x => x / Math.max(...v)), tip: i => [`${name}, ${LONG[i]}`, `${count(v[i])}, ${share(v[i], sum(v))} of the year`] })), { cols: MONTHS.map(m => el("span", {}, m[0], el("span", { class: "more" }, m.slice(1)))), label: "Share of each hazard by month", names: "minmax(7.4em, 10.5em)" });
  room.append(poster("No month is quiet", "Snow and ice rule January, tornadoes May, storm winds June. Flash floods, wildfires, lightning and deadly heat peak in July, hurricanes in September. Then the year begins again.", year,
    { wide: true, source: { short: "Sources: NOAA Storm Events; the record of this site", text: `Each row is shaded by its own busiest month. Tornadoes, storm winds, flash floods, deaths by heat and lightning: NOAA Storm Events, ${span}. Atlantic hurricanes since 1950, by the month they formed. Wildfires of 1,000 acres or more with a known date, snow and ice storms: the lists of this site.` }, table: () => [["Month", ...yr.map(q => q[0])], LONG.map((m, i) => [m, ...yr.map(q => q[1][i])])] }));

  // 6. The few that do the harm
  const F = D.few, WHAT = { earthquakes: ["Earthquakes", "since 1900, worldwide, of magnitude 6 or more or with losses"], tsunamis: ["Tsunamis", "since 1700, worldwide"], eruptions: ["Eruptions", "since 1700, worldwide"], "world-floods": ["Floods", "since 1985, worldwide"], tornadoes: ["Tornadoes", "since 1950 in the United States"] }; let w = "earthquakes", spots = [];
  const sky = el("div", { class: "sky" }), canvas = el("canvas", { role: "img", "aria-label": "One dot for each event; the bright ones made half of all deaths" }), six = el("ol", { class: "six" }), line = el("p", { class: "count" }); sky.append(canvas);
  const stars = () => { const [g, W, H] = fit(canvas), q = F[w], a = Math.sqrt(W * H / q.n), nx = Math.ceil(W / a), ny = Math.ceil(q.n / nx), dx = W / nx, dy = H / ny, r = Math.max(0.55, Math.min(dx, dy) * 0.3); g.clearRect(0, 0, W, H); g.fillStyle = ink("muted", 0.5); g.beginPath();
    for (let i = 0; i < q.n; i++) { const x = (i % nx + 0.5) * dx, y = (Math.floor(i / nx) + 0.5) * dy; if (r < 1) g.rect(x - r, y - r, 2 * r, 2 * r); else { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } } g.fill();
    const big = q.at.length > 30 ? Math.max(2, r * 1.9) : 8; spots = q.at.map((i, k) => ({ x: (i % nx + 0.5) * dx, y: (Math.floor(i / nx) + 0.5) * dy, k, r: big })); for (const p of spots) { g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fillStyle = ink("c2"); g.fill(); g.lineWidth = 1.5; g.strokeStyle = ink("water"); g.stroke(); } };
  keepDrawn(sky, stars); const hit = e => { const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; return spots.reduce((m, p) => { const d = Math.hypot(p.x - x, p.y - y); return d < (m?.d ?? 14) ? { ...p, d } : m; }, null); };
  canvas.addEventListener("pointermove", e => { const p = hit(e), t = p && F[w].top[p.k]; canvas.style.cursor = t ? "pointer" : ""; p ? tip(e, strong(t ? t[0] : `One of the ${count(F[w].half)} worst`), t ? `${t[1]}, ${count(t[2])} deaths` : null) : tip(null); }); canvas.addEventListener("pointerleave", () => tip(null)); canvas.addEventListener("click", e => { const t = F[w].top[hit(e)?.k]; if (t) location.hash = t[3]; });
  const tell = () => { const q = F[w], when = WHAT[w][1]; line.replaceChildren(el("b", {}, up(word(q.half))), ` of ${count(q.n)} ${w === "world-floods" ? "floods" : w} ${when} made half of all ${count(q.dead)} deaths. ${ofAll(q)} of 100 killed no one on record.`); six.replaceChildren(...q.top.map(t => el("li", {}, el("a", { href: "#" + t[3] }, t[0]), el("span", {}, /\b(1[789]|20)\d\d\b/.test(t[0]) ? "" : t[1]), el("b", {}, count(t[2]))))); stars(); };
  room.append(poster("A few events do most of the harm", `Every dot is one event, in order of time. The bright ones together made half of all deaths. Averages hide them, and so does a short memory: design and plans have to reckon with the rare one.`, el("div", {}, cells("pic-few", "Hazard", Object.entries(WHAT).map(([k, v]) => [k, v[0]]), w, v => { w = v; tell(); }), line, sky, el("h3", { style: { "margin-top": "16px" } }, "The six deadliest"), six),
    { wide: true, source: { short: "Sources: USGS, NOAA NCEI, Smithsonian GVP, DFO Flood Observatory, NOAA SPC", text: "Counted in the lists of this site: USGS and NOAA NCEI for earthquakes, NOAA NCEI for tsunamis, the Smithsonian Institution and NOAA NCEI for eruptions, the DFO Flood Observatory for floods, NOAA for tornadoes. Floods there include storm surge, which is why two cyclones lead them. An earthquake's deaths include those of its tsunami." }, table: () => [["Hazard", "Events", "Deaths", "Events that made half of them", "Events without deaths"], Object.entries(F).map(([k, q]) => [WHAT[k][0], q.n, q.dead, q.half, q.none])] })); tell();

  // 7. The push of the wind
  room.append(push());

  // 8. Who starts the fires
  const B = D.fires, WHO = [["people", "People", "var(--p2)"], ["nature", "Nature, mostly lightning", "var(--p1)"], ["unknown", "Not known", "var(--td)"]], pie = (i, label, middle) => { const b = el("div"); donut(b, () => WHO.map(([k, name, color]) => ({ name, v: B[k][i], color, tip: [i ? `${(B[k][1] / 1e6).toFixed(1)} million acres` : `${count(B[k][0])} fires`] })), { label, middle: () => middle }); return b; };
  const fires = WHO.reduce((n, [k]) => n + B[k][0], 0), acres = WHO.reduce((n, [k]) => n + B[k][1], 0), sure = B.people[0] + B.nature[0];
  room.append(poster(`People start ${Math.round(100 * B.people[0] / sure)} of 100 large fires`, `That is of the large wildfires with a known cause. Lightning and other nature starts the rest, and its fires burned more land: ${Math.round(B.nature[1] / 1e6)} million acres against ${Math.round(B.people[1] / 1e6)} million.`,
    el("div", { class: "pair" }, el("div", {}, el("h3", {}, "Fires"), pie(0, "Large fires by cause", [count(fires), "fires"])), el("div", {}, el("h3", {}, "Land they burned"), pie(1, "Burned land by cause", [(acres / 1e6).toFixed(0), "million acres"]))),
    { source: { short: "Source: National Interagency Fire Center", text: `Wildfires of 1,000 acres or more in the United States, ${B.from} to ${B.through}, cause as entered by the fire agencies.` }, go: ["#wildfires", "Open the wildfires"], table: () => [["Cause", "Fires", "Acres"], WHO.map(([k, n]) => [n, ...B[k]])] }));

  // 9. Hurricanes: water
  const sea = el("div"); donut(sea, () => [{ name: "Floods from rain", v: 36, color: "var(--p1)" }, { name: "Storm surge", v: 33, color: "var(--p3)" }, { name: "Wind, tornadoes, surf and all else", v: 31, color: "var(--p4)" }], { label: "Causes of death in tropical cyclones", say: v => `${v}%`, middle: () => ["69%", "water"] });
  room.append(poster("In a hurricane, fear the water", "The category of a hurricane tells its wind. But rain and surge together made more than two of three direct deaths in the mainland United States since 1963. Rain floods kill far inland, days after landfall; surge kills in a few terrible storms.", sea,
    { source: { short: "Source: Muller and others, 2026, npj Natural Hazards", text: ["Direct deaths by tropical cyclones in the mainland United States, 1963 to 2024. ", ...cite(REFS.muller)] }, go: ["#hurricanes", "Open the hurricanes"], table: () => [["Cause", "Share of direct deaths, %"], [["Floods from rain", 36], ["Storm surge", 33], ["All other causes", 31]]] }));

  // 10. Men
  const men = D.men.map(([n, m, t]) => ({ n, m, t, p: m / t })).sort((a, b) => b.p - a.p), bars = el("ol", { class: "halfway", "aria-label": "Share of men among the dead" }, men.map(q => el("li", { onpointermove: e => tip(e, strong(q.n), `${count(q.m)} men of ${count(q.t)} with sex recorded`), onpointerleave: () => tip(null) }, el("span", {}, q.n), el("span", { class: "track" }, el("i", { style: { width: `${100 * q.p}%` } })), el("b", {}, `${Math.round(100 * q.p)}%`)))), top = men.find(q => q.n === "Lightning"), low = men.at(-1);
  room.append(poster("Lightning finds the men", `${Math.round(100 * top.p)} of 100 people killed by lightning were men, and ${Math.round(100 * men[0].p)} of 100 in rip currents and surf. In tornadoes it is ${Math.round(100 * low.p)}. A tornado comes to where you live; lightning and the sea get those who stay out in it.`, bars,
    { source: { short: SE.short, text: `${SE.text} Only deaths with the sex on record, ${count(sum(men.map(q => q.t)))} people. The line marks half.` }, table: () => [["Hazard", "Men", "All with sex recorded", "Share of men, %"], men.map(q => [q.n, q.m, q.t, (100 * q.p).toFixed(1)])] }));

  room.append(el("section", { class: "band" }, el("h2", {}, "Use them"), el("p", { class: "prose", style: { "margin-top": "8px" } }, "The pictures are free for teaching, talks and papers. Please name the source that stands under each one, and this site if it helped. Found a mistake? ", el("a", { href: "https://github.com/abidhasan17/Natural_Hazards/issues" }, "Tell us on GitHub"), ".")));
}

// Someone who leans on a door to the right, 28 wide and 44 high: head, back, arm, front leg, back leg.
const PUSHER = [["M21.5 5.5h.01", 9], ["M18 15L11 27", 7.5], ["M18.5 14.5L28 17", 4], ["M11.5 27L16 34L13.5 42.5", 4.6], ["M10.5 27L6 35L0 42.5", 4.6]];
/** The pressure of the wind on a door, as people who lean on it. */
function push() {
  const AREA = 1.858, BODY = 80, G = 9.81, RHO = 1.225;                         // a door of 20 square feet; kg; m/s2; air at 15 degrees at the sea, kg/m3
  const force = kt => 0.5 * RHO * (kt * 0.514444) ** 2 * AREA, MARKS = [[39, "Tropical storm"], [58, "Severe thunderstorm"], [74, "Category 1"], [111, "Category 3"], [157, "Category 5"], [201, "EF5 tornado"]].map(([mph, t]) => [mph / UNITS.mph.k, t]); let kt = MARKS[3][0];
  const draw = el("div"), svg = s("svg", { role: "img", viewBox: "0 0 420 150" }), slide = el("input", { type: "range", min: 17, max: 190, step: 1, value: kt, id: "push", "aria-label": "Wind speed" }), out = el("output", { for: "push" }), facts = el("dl", { class: "block" }), marks = el("div", { class: "cells tight" }); draw.append(svg);
  const pounds = f => metric() ? `${count(f / G)} kg` : `${count(f / 4.448)} lb`;
  const show = () => {
    const f = force(kt), n = f / G / BODY, half = force(kt / 2) / G / BODY; out.value = wind(kt); svg.replaceChildren(); const whole = Math.floor(n), all = Math.ceil(n);
    svg.append(s("rect", { x: 372, y: 14, width: 40, height: 122, fill: "var(--land)", stroke: "var(--land-edge)", "stroke-width": 2 }), s("circle", { cx: 380, cy: 80, r: 3, fill: "var(--c5)" }), s("line", { x1: 0, x2: 420, y1: 137, y2: 137, class: "ax" }));
    for (let i = 0; i < all; i++) { const part = i < whole ? 1 : n - whole, one = alpha => s("g", { fill: "none", stroke: "var(--c5)", "stroke-opacity": alpha, "stroke-linecap": "round", "stroke-linejoin": "round" }, ...PUSHER.map(([d, w]) => s("path", { d, "stroke-width": w }))); svg.append(s("g", { transform: `translate(${340 - i * 24.5} 92)` }, one(part < 1 ? 0.17 : 1), part < 1 ? s("g", { style: `clip-path: inset(${Math.round(100 - 100 * part)}% -6px -6px -6px)` }, one(1)) : "")); }
    svg.setAttribute("aria-label", `${n.toFixed(1)} people lean on a door`);
    facts.replaceChildren(el("div", {}, el("dt", {}, "Push on the door"), el("dd", {}, pounds(f))), el("div", {}, el("dt", {}, "Like people leaning on it"), el("dd", {}, n.toFixed(1))), el("div", {}, el("dt", {}, `At half the speed, ${wind(kt / 2)}`), el("dd", {}, half.toFixed(1)), el("dd", {}, "a quarter")));
    for (const b of marks.children) b.setAttribute("aria-pressed", String(Math.abs(+b.dataset.kt - kt) < 1));
  };
  marks.append(...MARKS.map(([v, t]) => el("button", { type: "button", "data-kt": v, onclick: () => { kt = v; slide.value = Math.round(v); show(); } }, t))); slide.addEventListener("input", () => { kt = +slide.value; show(); }); show(); on(window, "unit", show);
  return poster("Double the wind, four times the push", "The pressure of the wind grows with the square of its speed. So a wind of 140 mph is not twice as bad as one of 70, it is four times as bad, and a small mistake in the design speed is a large one in the load. Move the wind and see how many people lean on your front door.", el("div", {}, el("div", { class: "slide" }, el("label", { for: "push" }, "Wind"), slide, out), marks, draw, facts),
    { source: { short: "Pressure ½ρV², air at 15 °C", text: "Pressure ½ρV² of steady wind straight onto a door of 20 square feet (1.86 m²), air at 15 °C at the sea, 1.225 kg/m³. That is the 0.00256 V² of ASCE 7, in pounds per square foot with V in mph. One person: 80 kg, all of it. Real loads also depend on gusts, height, and the pressure inside." }, table: () => [["Wind, mph", "Wind, m/s", "Pressure, psf", "Pressure, Pa", "Push on the door, lb", "People"], [25, 50, 75, 100, 125, 150, 175, 200].map(v => { const k = v / UNITS.mph.k, f = force(k); return [v, (k * 0.514444).toFixed(1), (f / AREA / 47.88).toFixed(1), count(f / AREA), count(f / 4.448), (f / G / BODY).toFixed(1)]; })] });
}
