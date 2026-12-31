// Check a site, tornadoes: every tornado that passed within a distance, and how often one hits the site itself.

import { el, on, keepDrawn, ink, EF_LIMITS, EF_TOKEN, windMph, count, far, across, metric, latlon, compass, suggestUnit } from "../state.js";
import { allTornadoes, counties, placeName, slug, rated, dateOf, badge } from "../twisters.js";
import { ChartMap, drawTracks, clearOf } from "../trackmap.js";
import { localLayers } from "../local.js";
import { plot, columns, s as svg, text } from "../plots.js";
import { efKey, cells, figure, giveFile } from "../parts.js";
import { vortex, reach, MPH, YARD, TYPICAL } from "../twister.js";
import { REFS } from "../refs.js";
import { siteSwitch } from "./site.js";

const KM = 111.195, START = { lat: 35.339, lon: -97.487 };
/**
 * Share of a damage path, by width, where gusts reach each class: share[rating][class].
 * From the vortex of the tornado pages with a typical gust for the rating and a forward speed of 40 mph.
 */
let shares; const share = () => shares ??= TYPICAL.map(g => { const o = vortex({ gust: g * MPH, move: 40 * MPH }), w = EF_LIMITS.map(v => { const [a, b] = reach(o, v * MPH); return a + b; }); return w.map(v => v / w[0]); });

export default async function siteTornadoes(room) {
  suggestUnit("mph");
  const [US, CA, names] = await Promise.all([allTornadoes(), allTornadoes("ca"), counties()]), LANDS = [US, CA], title = h => placeName(h.T, h.i, names);
  let here = { ...START }, radius = 50, since = 1980, least = -1, size = 0, hits = [], shown = 60, lit = null;
  /** Years a record covers from `since` on. Canada has no open list for 2010 to 2016. */
  const span = T => { const till = Date.parse(T.through + "T24:00Z"), a = Math.max(since, T.first), whole = (till - Date.UTC(a, 0, 1)) / 31556952e3; return T.gap && a <= T.gap[1] ? whole - (T.gap[1] - Math.max(a, T.gap[0]) + 1) : whole; };
  const covers = T => T.gap && since <= T.gap[1] ? `${Math.max(since, T.first)} to ${T.gap[0] - 1} and since ${T.gap[1] + 1}` : `${Math.max(since, T.first)} to ${T.last}`;

  const latIn = el("input", { id: "tat-lat", inputmode: "decimal", size: 8 }), lonIn = el("input", { id: "tat-lon", inputmode: "decimal", size: 8 }), long = km => metric() ? `${count(km)} km` : `${count(km / 1.609344)} mi`;
  const reachIn = el("input", { type: "range", id: "tat-reach", min: 10, max: 200, step: 5, value: radius }), reachOut = el("output", { for: "tat-reach" }), from = el("select", { id: "tat-since" }, [[1950, "1950"], [1980, "1980"], [1995, "1995, greatest widths"], [2007, "2007, EF scale"], [2017, "2017, Canada's newer list"]].map(([v, t]) => el("option", { value: v, selected: v === since }, t)));
  const wide = el("input", { type: "range", id: "tat-size", min: 0, max: 1000, step: 10, value: 0 }), wideOut = el("output", { for: "tat-size" });
  for (const q of [latIn, lonIn]) q.addEventListener("change", () => { const a = parseFloat(latIn.value), b = parseFloat(lonIn.value); if (a > 17 && a < 72 && b < -52 && b > -180) move(a, b); });
  reachIn.addEventListener("input", () => { radius = +reachIn.value; search(); }); from.addEventListener("change", () => { since = +from.value; search(); }); wide.addEventListener("input", () => { size = +wide.value; paint(); });
  const box = () => { const r = Math.max(0.35, radius / KM * 1.25), c = Math.cos(here.lat * Math.PI / 180); return { w: here.lon - r * 1.6 / c, e: here.lon + r * 1.6 / c, s: here.lat - r, n: here.lat + r }; };

  const chart = el("div", { style: { height: "clamp(320px, 44vw, 580px)" } }), facts = el("dl", { class: "block" }), list = el("table"), more = el("div", { class: "actions" }), layers = localLayers(() => map.draw());
  const map = new ChartMap(chart, box(), {
    under(g, m) { if (m.k > 45) layers.under(g, m); },
    over(g, m) {
      const x = m.x(here.lon), y = m.y(here.lat), r = radius / KM * m.k, some = LANDS.map(T => [T, hits.filter(h => h.T === T).map(h => h.i)]); for (const [T, v] of some) drawTracks(g, m, T, v, { width: 2.4, alpha: lit ? 0.35 : 0.95 }); if (lit) drawTracks(g, m, lit.T, [lit.i], { width: 4.6, halo: true });
      if (m.k > 45) layers.over(g, m, some.flatMap(([T, v]) => clearOf(m, T, v, 3)));
      g.beginPath(); g.ellipse(x, y, r / Math.cos(here.lat * Math.PI / 180) * m.c, r, 0, 0, 7); g.lineWidth = 4; g.strokeStyle = ink("water", 0.85); g.stroke(); g.lineWidth = 2; g.strokeStyle = ink("aurora"); g.stroke(); g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke();
    },
    tap(a, b) { move(a, b); },
  }, { label: "Tornadoes near the site", limit: 2500, ruler: true });
  map.grip.classList.add("aim");

  // --- search ------------------------------------------------------------------------------------------------
  function search() {
    const c = Math.cos(here.lat * Math.PI / 180) * KM; hits = [];
    for (const T of LANDS) for (let i = T.from.get(since) ?? 0; i < T.n; i++) {
      if (T.r[i] < least || Math.abs(T.a[i] - here.lat) * KM > radius + 400) continue;
      const x = (T.o[i] - here.lon) * c, y = (T.a[i] - here.lat) * KM, dx = (T.p[i] - T.o[i]) * c, dy = (T.b[i] - T.a[i]) * KM, A = dx * dx + dy * dy, B = x * dx + y * dy, f = A ? Math.max(0, Math.min(1, -B / A)) : 0, near = Math.hypot(x + f * dx, y + f * dy); if (near > radius) continue;
      // km of the path inside the circle; the recorded length is a little more than the straight line
      const root = A ? Math.sqrt(Math.max(0, B * B - A * (x * x + y * y - radius * radius))) : 0, f0 = A ? Math.max(0, (-B - root) / A) : 0, f1 = A ? Math.min(1, (-B + root) / A) : 1;
      hits.push({ T, i, near, inside: Math.max(0, f1 - f0) * T.l[i] * 1.609344, dir: A > 0.05 ? (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 : null });
    }
    hits.sort((p, q) => q.T.r[q.i] - p.T.r[p.i] || p.near - q.near); shown = 60; paint();
  }
  const reachR = r => hits.filter(h => h.T.r[h.i] >= r).length, yearly = r => LANDS.reduce((s, T) => s + hits.filter(h => h.T === T && T.r[h.i] >= r).length / span(T), 0);
  /** Expected hits a year on a round site `size` m across, by a gust of at least each class: path area over area searched. */
  function odds() {
    const f = share(), sum = Array(6).fill(0), D = size / 1000;
    const per = new Map(LANDS.map(T => [T, 1 / span(T)]));
    for (const h of hits) { const r = Math.max(0, h.T.r[h.i]), W = Math.max(h.T.w[h.i], 10) * YARD / 1000; for (let k = 0; k < 6; k++) if (f[r][k] > 0) sum[k] += (h.inside + D) * (W * f[r][k] + D) * per.get(h.T); }
    return sum.map(v => v / (Math.PI * radius * radius));
  }
  const once = p => p <= 0 ? "none on record" : 1 / p > 3e6 ? "over 3,000,000 years" : `once in ${count(+(1 / p).toPrecision(2))} years`;

  function paint() {
    latIn.value = here.lat.toFixed(3); lonIn.value = here.lon.toFixed(3); reachOut.value = long(radius); wideOut.value = size ? (metric() ? `${size} m across` : `${count(size / 0.3048)} ft across`) : "a point"; const p = odds(), n = reachR(-1), strong = reachR(2), top = hits[0], close = hits.reduce((a, h) => h.T.r[h.i] >= 1 && (!a || h.near < a.near) ? h : a, null), both = LANDS.filter(T => hits.some(h => h.T === T)), when = both.length === 1 ? covers(both[0]) : both.length ? "both countries" : covers(US), rate = yearly(2);
    facts.replaceChildren(...[figure("Tornadoes within reach", count(n), `${when}, ${yearly(-1).toFixed(1)} a year`), figure("EF2 or stronger", count(strong), strong ? `one every ${(1 / rate).toFixed(1 / rate < 10 ? 1 : 0)} years` : "none on record"),
      top && figure("Strongest", rated(top.T, top.i), el("a", { href: "#" + slug(top.T, top.i) }, `${title(top)}, ${top.T.y[top.i]}`)), close && figure("Closest of EF1 or stronger", close.near < 1 ? "under " + long(1) : long(close.near), el("a", { href: "#" + slug(close.T, close.i) }, `${title(close)}, ${close.T.y[close.i]}`)), least < 1 && figure(`Gust of ${windMph(65)} at the site`, once(p[0]).replace("once in ", "1 in "), "Estimate, see below")].filter(Boolean));
    list.replaceChildren(el("thead", {}, el("tr", {}, ["Tornado", "Date", "Closest", "Path", "Width", "Deaths"].map((h, k) => el("th", { scope: "col", class: k ? "r" : null }, h)))), el("tbody", {}, hits.slice(0, shown).map(h => [h, h.T]).map(([h, T]) => el("tr", { onpointerenter: () => { lit = h; map.paint(); }, onpointerleave: () => { lit = null; map.paint(); } }, el("td", {}, el("div", { class: "row", style: { gap: "12px", "align-items": "center" } }, badge(T, h.i), el("a", { href: "#" + slug(T, h.i) }, title(h)))), el("td", { class: "r" }, dateOf(T.t[h.i]).toISOString().slice(0, 10)), el("td", { class: "r" }, h.near < 1 ? "under " + long(1) : long(h.near)), el("td", { class: "r" }, T.l[h.i] ? far(T.l[h.i]) : ""), el("td", { class: "r" }, T.w[h.i] ? across(T.w[h.i]) : ""), el("td", { class: "r" }, T.dead[h.i] ? count(T.dead[h.i]) : "")))));
    more.replaceChildren(...(hits.length > shown ? [el("button", { class: "burgee plain", type: "button", onclick: () => { shown += 200; paint(); } }, `Show ${count(Math.min(200, hits.length - shown))} more of ${count(hits.length)}`)] : [])); map.paint(); redraw.forEach(f => f());
  }
  function move(a, b) { here = { lat: a, lon: b }; search(); map.home = box(); if (Math.abs(a - map.lat) > (map.seen.n - map.seen.s) * 0.4 || Math.abs(b - map.lon) > (map.seen.e - map.seen.w) * 0.4) map.show(box(), true); }

  // --- figures ---------------------------------------------------------------------------------------------------
  const redraw = [];
  const how = plot("How strong", "", { table: () => [["Rating", "Tornadoes", "This strong or stronger", "A year"], [-1, 0, 1, 2, 3, 4, 5].map(r => [r < 0 ? "Not rated" : `EF${r}`, hits.filter(h => h.T.r[h.i] === r).length, reachR(r), yearly(r).toFixed(3)])] });
  const drawHow = columns(how.body, () => [0, 1, 2, 3, 4, 5].map(r => { const k = hits.filter(h => h.T.r[h.i] === r).length; return { x: r, parts: [[k, `var(--${EF_TOKEN[r]})`]], tip: [`EF${r}`, `${count(k)} tornadoes`, `${count(reachR(r))} this strong or stronger`] }; }), { height: 220, label: "Tornadoes within reach by rating", yName: count, xTicks: d => d.map(q => q.x), xName: r => `EF${r}` });
  redraw.push(() => { drawHow(); how.sub(`Tornadoes with a rating that passed within ${long(radius)}, ${LANDS.filter(T => hits.some(h => h.T === T)).map(T => `${covers(T)}${T === CA ? " in Canada" : ""}`).join("; ") || covers(US)}.`); how.refresh(); });

  const chance = plot("How often a gust hits the site itself", "", { table: () => [["Gust", "Chance a year", "On average"], odds().map((p, k) => [windMph(k === 5 ? 200 : EF_LIMITS[k]) + (k === 5 ? " or more" : " or more"), p ? p.toExponential(1) : "0", once(p)])] }), curve = svg("svg", { role: "img", "aria-label": "Yearly chance of a tornado gust at the site by wind speed" }); chance.body.append(curve);
  const drawChance = () => {
    const p = odds(), W = chance.body.clientWidth, H = 250, l = 90, b = H - 30, lo = -7.2, hi = -1.6; curve.setAttribute("viewBox", `0 0 ${W} ${H}`); curve.setAttribute("height", H); curve.replaceChildren(); const X = k => l + (k + 0.5) * (W - l - 10) / 6, Y = v => 10 + (hi - Math.max(lo, Math.log10(v))) / (hi - lo) * (b - 10);
    for (let e = -7; e <= -2; e++) curve.append(svg("line", { x1: l, x2: W, y1: Y(10 ** e), y2: Y(10 ** e), class: "gr" }), text(`1 in ${[100, "1,000", "10,000", "100,000", "1 million", "10 million"][-e - 2]}`, l - 8, Y(10 ** e) + 4, "end"));
    const pts = p.map((v, k) => [X(k), Y(v), v]).filter(q => q[2] > 0); if (pts.length > 1) curve.append(svg("path", { d: "M" + pts.map(q => q.slice(0, 2).join(" ")).join("L"), fill: "none", stroke: "var(--ink)", "stroke-width": 1.6 }));
    pts.forEach(([x, y], k) => curve.append(svg("circle", { cx: x, cy: y, r: 6.5, fill: `var(--${EF_TOKEN[k]})`, stroke: "var(--water)", "stroke-width": 2 }), text(once(p[k]).replace("once in ", "").replace(" years", " yr"), x, y - 13, "middle"))); EF_LIMITS.forEach((v, k) => curve.append(text((k === 5 ? "over " : "") + windMph(k === 5 ? 200 : v), X(k), H - 8, "middle")));
  };
  keepDrawn(chance.body, drawChance);
  redraw.push(() => { if (chance.body.clientWidth) drawChance(); chance.sub(least > 0 ? "Set the rating filter to All to use every tornado." : `Chance in a year that a tornado brings a gust of this strength or more to ${size ? "some part of the site" : "a point"}, from the area of all damage paths within ${long(radius)}.`); chance.refresh(); });

  const rose = plot("Which way they moved", "", { table: () => [["Toward", "Tornadoes"], sectors().map((v, k) => [compass(k * 22.5), v])] }), drawing = svg("svg", { role: "img", "aria-label": "Direction of movement" }), sectors = () => { const v = Array(16).fill(0); for (const h of hits) if (h.dir != null) v[Math.round(h.dir / 22.5) % 16]++; return v; }; rose.body.append(drawing);
  const drawRose = () => { const W = rose.body.clientWidth, H = 250, cx = W / 2, cy = H / 2, R = 100, v = sectors(), top = Math.max(1, ...v), at = (d, r) => [cx + r * Math.sin(d * Math.PI / 180), cy - r * Math.cos(d * Math.PI / 180)]; drawing.replaceChildren(); drawing.setAttribute("viewBox", `0 0 ${W} ${H}`); drawing.setAttribute("height", H);
    for (const f of [0.5, 1]) drawing.append(svg("circle", { cx, cy, r: R * f, fill: "none", class: "gr" }), text(Math.round(top * f), cx + 4, cy - R * f - 3)); ["N", "E", "S", "W"].forEach((t, k) => { const p = at(k * 90, R + 16); drawing.append(text(t, p[0], p[1] + 4, "middle")); });
    v.forEach((k, j) => { if (k) { const r = R * k / top, a = at(j * 22.5 - 10, r), b = at(j * 22.5 + 10, r); drawing.append(svg("path", { d: `M${cx} ${cy}L${a}A${r} ${r} 0 0 1 ${b}Z`, fill: "var(--ts)", stroke: "var(--water)", "stroke-width": 1.5 })); } }); };
  keepDrawn(rose.body, drawRose); redraw.push(() => { if (rose.body.clientWidth) drawRose(); const n = hits.filter(h => h.dir != null).length; rose.sub(`Heading of the ${count(n)} tornadoes with a path on record. The rings count tornadoes.`); rose.refresh(); });

  const save = el("button", { class: "burgee", type: "button", onclick: e => giveFile(`tornadoes-near-${here.lat.toFixed(2)}_${here.lon.toFixed(2)}.csv`, [`# Tornadoes within ${radius} km of ${latlon(here.lat, here.lon)}, from ${since} on. United States: Storm Prediction Center and NOAA Storm Events`, ...(hits.some(h => h.T === CA) ? ["# Canada: until 2009 Environment and Climate Change Canada (Open Government Licence - Canada), since 2017 Northern Tornadoes Project (CC BY-NC 4.0, not for commercial use); no open list for 2010 to 2016"] : []), "id,touchdown_utc,place,rating,closest_km,path_mi,width_yd,deaths,heading_deg,path_inside_km", ...hits.map(h => [h, h.T]).map(([h, T]) => [slug(T, h.i), T.sharp[h.i] ? dateOf(T.t[h.i]).toISOString().slice(0, 16) + "Z" : dateOf(T.t[h.i]).toISOString().slice(0, 10), `"${title(h)}"`, T.r[h.i] < 0 ? "unknown" : rated(T, h.i), h.near.toFixed(2), T.l[h.i].toFixed(1), Math.round(T.w[h.i]), T.dead[h.i], h.dir == null ? "" : Math.round(h.dir), h.inside.toFixed(2)].join(","))].join("\n"), e.target) }, "Save the list as CSV");
  room.append(
    el("header", { class: "lead" }, el("h1", {}, "Check a site"), siteSwitch("tornadoes"),
      el("p", { class: "prose" }, "Click the chart or type a position in the United States or Canada to see every tornado on record that passed nearby, and a plain estimate of how often one hits the site itself. It opens on Moore, Oklahoma. Canada's record starts in 1980 and has no open entries for 2010 to 2016; the estimate allows for that.")),
    el("section", { class: "band" },
      el("div", { class: "row", style: { "margin-bottom": "18px" } }, el("label", { class: "field", for: "tat-lat" }, "Latitude", latIn), el("label", { class: "field", for: "tat-lon" }, "Longitude", lonIn), el("label", { class: "field", for: "tat-since" }, "Count from", from), el("label", { class: "slide", for: "tat-reach", style: { flex: "1 1 200px", "max-width": "300px" } }, el("span", {}, "Within ", reachOut), reachIn), cells("tat-least", "Weakest rating to show", [[-1, "All"], [1, "EF1+"], [2, "EF2+"], [3, "EF3+"]], -1, v => { least = v; search(); })),
      facts, el("div", { class: "row between", style: { margin: "18px 0 10px" } }, el("span"), efKey()), chart),
    el("section", { class: "band blue" }, el("div", { class: "plots" }, chance.fig, how.fig),
      el("div", { class: "sitehead", style: { "margin-top": "22px" } }, el("div", {}, el("p", { class: "prose" }, "How the estimate works: add up the area of every damage path inside the circle, divide by the area of the circle and by the years. That is the chance for a point (", el("a", { href: REFS.thom.url }, "Thom 1963"), "). A larger site is hit more often, so its size is added to the length and width of each path. Within a path only a narrow strip sees the strongest wind; the share comes from the wind model of the tornado pages."),
        el("p", { class: "prose" }, "It leans high where widths are the greatest and not the mean, and low because many tornadoes in open country are rated by what little they hit. Few tornadoes in the circle make it rough. In the forests of Ontario and Quebec Canada's older list misses most tornadoes, so count from 2017 there. It is not a design wind: for that use the tornado chapter of ASCE 7-22.")), el("label", { class: "slide", for: "tat-size" }, el("span", {}, "Size of the site: ", wideOut), wide))),
    el("section", { class: "band" }, el("div", { class: "plots" }, rose.fig)), el("section", { class: "band", style: { "padding-top": 0 } }, el("div", { class: "row between", style: { "margin-bottom": "10px" } }, el("h2", {}, "The tornadoes"), save), el("div", { class: "scroll" }, list), more));
  on(window, "unit", paint); search();
}
