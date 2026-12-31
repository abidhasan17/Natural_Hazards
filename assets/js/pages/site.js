// Check a site: every storm in the record that came within a chosen distance.

import { allStorms, load, el, on, keepDrawn, ink, classInk, classOf, CLASS, CLASS_NAME, LIMITS, title, slug, wind, count, latlon, compass, tip, unitName, limits, suggestUnit } from "../state.js";
import { ChartMap } from "../map.js";
import { plot, columns, s as svg, text } from "../plots.js";
import { scaleKey, giveFile } from "../parts.js";
import { distanceKm, bearing } from "../vortex.js";

const START = { name: "Lake Charles, Louisiana", lat: 30.226, lon: -93.217 };

/** The two hazards a site can be checked for. */
export const siteSwitch = now => el("nav", { class: "cells", "aria-label": "Hazard", style: { "margin-top": "12px" } }, [["hurricanes", "site", "Hurricanes"], ["tornadoes", "site-tornadoes", "Tornadoes"]].map(([k, to, t]) => el("a", { href: "#" + to, "aria-current": k === now ? "page" : null }, t)));

export default async function site(room) {
  suggestUnit("kt");
  const [all, bytes] = await Promise.all([allStorms(), load("data/tracks.bin", "bytes")]);
  // Layout: pipeline/tracks.py, pack_tracks. Storms are in the same order as storms.json.
  const d = new DataView(bytes), n = d.getUint32(0, true), m = d.getUint32(4, true), first = new Uint32Array(bytes, 8, n + 1);
  const base = 8 + 4 * (n + 1), lat = new Int16Array(bytes.slice(base, base + 2 * m)), lon = new Int16Array(bytes.slice(base + 2 * m, base + 4 * m)), hour = new Uint16Array(bytes.slice(base + 4 * m, base + 6 * m)), kt = new Uint8Array(bytes, base + 6 * m, m);
  const last = all.now, end = Date.parse(all.through);
  let here = { ...START }, radius = 100, since = 1980, hits = [];

  // --- controls -----------------------------------------------------------------------------------
  const latIn = el("input", { id: "at-lat", inputmode: "decimal", size: 8 }), lonIn = el("input", { id: "at-lon", inputmode: "decimal", size: 8 });
  const reach = el("input", { type: "range", id: "reach", min: 25, max: 500, step: 25, value: radius }), reachOut = el("output", { for: "reach" });
  const from = el("select", { id: "since" }, [[all[0].season, "the start of the record"], [1950, "1950"], [1980, "1980, satellites"], [2000, "2000"]].map(([v, t]) => el("option", { value: v, selected: v === since }, t)));
  for (const q of [latIn, lonIn]) q.addEventListener("change", () => { const a = parseFloat(latIn.value), b = parseFloat(lonIn.value); if (Math.abs(a) <= 70 && Math.abs(b) <= 360) move(a, ((b + 540) % 360) - 180); });
  reach.addEventListener("input", () => { radius = +reach.value; search(); });
  from.addEventListener("change", () => { since = +from.value; search(); });

  const chart = el("div", { style: { height: "clamp(320px, 42vw, 540px)" } }), facts = el("dl", { class: "block" }), list = el("table"), more = el("p", { class: "note" });
  const map = new ChartMap(chart, { w: here.lon - 13, e: here.lon + 13, s: here.lat - 8, n: here.lat + 8 }, {
    over(g) {
      const x = map.x(here.lon), y = map.y(here.lat), r = radius / 111.195 * map.k;
      const cap = hits.length > 260 ? hits.slice(0, 260) : hits;
      for (const h of [...cap].reverse()) line(g, h);
      if (lit) line(g, lit, 4);
      g.beginPath(); g.ellipse(x, y, r / Math.cos(here.lat * Math.PI / 180) * map.c, r, 0, 0, 7); g.lineWidth = 4; g.strokeStyle = ink("water", 0.85); g.stroke(); g.lineWidth = 2; g.strokeStyle = ink("aurora"); g.stroke();
      g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke();
    },
    tap(a, b) { move(a, b); },
  }, { label: "Storms near the site" });
  map.grip.classList.add("aim");
  let lit = null;
  function line(g, h, width = 1.5) {
    let was = null; g.lineWidth = width; g.lineCap = "round";
    for (let i = first[h.i]; i < first[h.i + 1]; i++) {
      const p = [map.x(lon[i] / 100), map.y(lat[i] / 100)];
      if (was && Math.abs(p[0] - was[0]) < map.W / 2) { g.beginPath(); g.moveTo(...was); g.lineTo(...p); g.strokeStyle = classInk(classOf(kt[i - 1] === 255 ? null : kt[i - 1]), lit && lit !== h ? 0.25 : 0.9); g.stroke(); }
      was = p;
    }
  }

  // --- search ----------------------------------------------------------------------------------------
  function search() {
    const R = radius / 111.195, cosl = Math.max(0.2, Math.cos(here.lat * Math.PI / 180));
    hits = [];
    for (let i = 0; i < n; i++) {
      const s = all[i]; if (s.season < since) continue;
      let near = 1e9, w = null, h = 0, dir = 0;
      for (let k = first[i]; k < first[i + 1] - 1; k++) {
        const a = lat[k] / 100, b = lat[k + 1] / 100; if (Math.min(a, b) > here.lat + R || Math.max(a, b) < here.lat - R) continue;
        const o = lon[k] / 100; let e = o - here.lon, step = lon[k + 1] / 100 - o; e -= 360 * Math.round(e / 360); step -= 360 * Math.round(step / 360);
        // This leg on a flat earth around the site, in degrees: start (x, y), direction (dx, dy).
        const x = e * cosl, y = a - here.lat, dx = step * cosl, dy = b - a, A = dx * dx + dy * dy, B = x * dx + y * dy, C = x * x + y * y - R * R;
        const f = A ? Math.max(0, Math.min(1, -B / A)) : 0, reach = Math.hypot(x + f * dx, y + f * dy);
        if (reach > R) continue;
        // The part of the leg inside the circle, and the stronger wind at its two ends.
        const root = A ? Math.sqrt(Math.max(0, B * B - A * C)) : 0, f0 = A ? Math.max(0, (-B - root) / A) : 0, f1 = A ? Math.min(1, (-B + root) / A) : 1;
        const p = kt[k], q = kt[k + 1], v = p === 255 && q === 255 ? null : p === 255 ? q : q === 255 ? p : Math.max(p + f0 * (q - p), p + f1 * (q - p));
        if (v != null && v > (w ?? -1)) w = v;
        const km = distanceKm(here.lat, here.lon, a + f * dy, o + f * step);
        if (km < near) { near = km; h = (hour[k] + f * (hour[k + 1] - hour[k])) / 10; dir = A ? bearing(a, o, b, o + step) : dir; }
      }
      if (near < 1e9 && (w == null || w >= 34)) hits.push({ i, s, near, w, dir, when: new Date(Date.parse(s.start) + h * 3600e3) });
    }
    hits.sort((p, q) => (q.w ?? -1) - (p.w ?? -1) || p.near - q.near);
    paint();
  }
  const years = () => (end - Date.UTC(since, 0, 1)) / 31556952e3;
  const reachKt = c => hits.filter(h => h.w >= c).length;
  function every(c) { const k = reachKt(c); return !k ? "none on record" : k > years() ? `${(k / years()).toFixed(1)} a year` : `once in ${(years() / k).toFixed(years() / k < 10 ? 1 : 0)} years`; }
  function paint() {
    latIn.value = here.lat.toFixed(3); lonIn.value = here.lon.toFixed(3); reachOut.value = `${radius} km`;
    const cell = (a, b, c) => el("div", {}, el("dt", {}, a), el("dd", {}, b), c && el("dd", {}, c)), top = hits[0];
    facts.replaceChildren(cell("Storms within reach", count(hits.length), `${wind(34)} or more, ${since} to ${last}`), cell(`Hurricane force, ${wind(64)}`, count(reachKt(64)), every(64)), cell(`Category 3, ${wind(96)}`, count(reachKt(96)), every(96)),
      top?.w != null && cell("Strongest", wind(top.w), el("a", { href: "#" + slug(top.s.sid) }, `${top.s.name || "Unnamed"}, ${top.s.season}`)));
    const shown = hits.slice(0, 60);
    list.replaceChildren(el("thead", {}, el("tr", {}, ["Storm", "Year", "Strongest while in reach", "Closest", "Moving toward"].map((h, i) => el("th", { scope: "col", class: i ? "r" : null }, h)))),
      el("tbody", {}, shown.map(h => el("tr", { onpointerenter: () => { lit = h; map.paint(); }, onpointerleave: () => { lit = null; map.paint(); } },
        el("td", {}, el("a", { href: "#" + slug(h.s.sid) }, title(h.s))), el("td", { class: "r" }, h.s.season), el("td", { class: "r" }, h.w == null ? "not known" : wind(h.w)), el("td", { class: "r" }, `${Math.round(h.near)} km`), el("td", { class: "r" }, compass(h.dir))))));
    more.textContent = hits.length > shown.length ? `The ${shown.length} strongest of ${hits.length}. The CSV has them all.` : "";
    map.paint(); redraw.forEach(f => f());
  }
  function move(a, b) { here = { lat: a, lon: b }; search(); const half = map.seen ? (map.seen.n - map.seen.s) / 2 : 8; if (Math.abs(a - map.lat) > half * 0.8 || Math.abs(((b - map.lon + 540) % 360) - 180) > half) map.show({ w: b - 13, e: b + 13, s: a - 8, n: a + 8 }, true); }

  // --- figures ------------------------------------------------------------------------------------------
  const redraw = [];
  const curve = plot("How often", "", { table: () => [[`Wind, ${unitName()}`, "Storms", "Storms a year"], LIMITS.map((l, i) => [`${limits()[i]} or more`, reachKt(l), (reachKt(l) / years()).toFixed(3)])] });
  const drawCurve = columns(curve.body, () => LIMITS.map((l, i) => { const k = hits.filter(h => classOf(h.w) === i + 1).length; return { x: i, parts: [[k, `var(--${CLASS[i + 1]})`]], tip: [CLASS_NAME[i + 1], `${k} storms`, `${reachKt(l)} this strong or stronger`] }; }), { height: 230, label: "Storms within reach by category", yName: count, xTicks: x => x.map(q => q.x), xName: i => ["TS", "Cat 1", "Cat 2", "Cat 3", "Cat 4", "Cat 5"][i] });
  redraw.push(() => { drawCurve(); curve.sub(`Storms by their strongest 1-minute wind while within ${radius} km. This is the storm's own peak, not the wind at the site.`); curve.refresh(); });

  const rose = plot("Which way they were moving", "", { table: () => [["Toward", "Storms"], sectors().map((v, i) => [compass(i * 22.5), v])] });
  const sectors = () => { const v = Array(16).fill(0); for (const h of hits) v[Math.round(h.dir / 22.5) % 16]++; return v; };
  const drawing = svg("svg", { role: "img", "aria-label": "Heading of storms at closest approach" }); rose.body.append(drawing);
  const drawRose = () => {
    const W = rose.body.clientWidth, H = 250, cx = W / 2, cy = H / 2, R = 100, v = sectors(), top = Math.max(1, ...v); drawing.replaceChildren(); drawing.setAttribute("viewBox", `0 0 ${W} ${H}`); drawing.setAttribute("height", H);
    const at = (deg, r) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
    for (const f of [0.5, 1]) drawing.append(svg("circle", { cx, cy, r: R * f, fill: "none", class: "gr" }), text(Math.round(top * f * 10) / 10, cx + 4, cy - R * f - 3));
    for (let i = 0; i < 36; i++) { const a = at(i * 10, R + 4), b = at(i * 10, R + (i % 9 ? 8 : 12)); drawing.append(svg("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: "var(--aurora)" })); }
    ["N", "E", "S", "W"].forEach((t, i) => { const p = at(i * 90, R + 20); if (i) drawing.append(text(t, p[0], p[1] + 4, "middle")); });
    drawing.append(text("N", ...at(0, R + 15), "middle"));
    v.forEach((k, i) => { if (!k) return; const r = R * k / top, a = at(i * 22.5 - 10, r), b = at(i * 22.5 + 10, r);
      const wedge = svg("path", { d: `M${cx} ${cy}L${a}A${r} ${r} 0 0 1 ${b}Z`, fill: "var(--ts)", stroke: "var(--water)", "stroke-width": 1.5 });
      wedge.addEventListener("pointermove", e => tip(e, el("b", {}, `Toward ${compass(i * 22.5)}`), `${k} storms`)); wedge.addEventListener("pointerleave", () => tip(null)); drawing.append(wedge); });
  };
  keepDrawn(rose.body, drawRose);
  redraw.push(() => { if (rose.body.clientWidth) drawRose(); rose.sub("Heading of each storm at its closest point. The rings count storms."); rose.refresh(); });

  const save = el("button", { class: "burgee", type: "button", onclick: e => giveFile(`storms-near-${here.lat.toFixed(2)}_${here.lon.toFixed(2)}.csv`, [`# IBTrACS v04r01 storms within ${radius} km of ${latlon(here.lat, here.lon)}, ${since} to ${last}`, "sid,name,season,closest_utc,closest_km,peak_kt_in_reach,heading_deg", ...hits.map(h => [h.s.sid, h.s.name, h.s.season, h.when.toISOString().slice(0, 13) + "Z", h.near.toFixed(1), h.w == null ? "" : Math.round(h.w), Math.round(h.dir)].join(","))].join("\n"), e.target) }, "Save the list as CSV");
  room.append(
    el("header", { class: "lead" }, el("h1", {}, "Check a site"), siteSwitch("hurricanes"),
      el("p", { class: "prose" }, "Click the chart or type a position to see every storm that passed nearby, how strong it was at the time and how often that happens. It opens on Lake Charles, Louisiana.")),
    el("section", { class: "band" },
      el("div", { class: "row", style: { "margin-bottom": "18px" } }, el("label", { class: "field", for: "at-lat" }, "Latitude", latIn), el("label", { class: "field", for: "at-lon" }, "Longitude", lonIn), el("label", { class: "field", for: "since" }, "Count from", from), el("label", { class: "slide", for: "reach", style: { flex: "1 1 240px", "max-width": "360px" } }, el("span", {}, "Within ", reachOut), reach), scaleKey()),
      facts, el("div", { style: { "margin-top": "18px" } }, chart),
      el("p", { class: "note", style: { "margin-top": "10px" } }, "Rates are plain counts divided by years. With few storms they are rough, and records before 1980 miss storms in most basins. They are not design return periods; use your building code for those.")),
    el("section", { class: "band blue" }, el("div", { class: "plots" }, curve.fig, rose.fig)),
    el("section", { class: "band" }, el("div", { class: "row between", style: { "margin-bottom": "10px" } }, el("h2", {}, "The storms"), save), el("div", { class: "scroll" }, list), more));
  on(window, "unit", paint);
  search();
}
