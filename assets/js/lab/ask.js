// The question of the Research Workbench as a form: when, where, how strong, how certain. Every change goes into q and calls changed().

import { el } from "../state.js";
import { ChartMap } from "../map.js";
import { distance } from "./query.js";

const number = t => { const v = parseFloat(String(t).replace(/[,\s]/g, "")); return Number.isFinite(v) ? v : null; }, MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const box = (label, attrs, hint) => el("label", { class: "field" }, label, el("input", { type: "text", autocomplete: "off", ...attrs }), hint && el("small", {}, hint));
const tick = (name, on, change, title) => el("label", { class: "tick", title }, el("input", { type: "checkbox", checked: on, onchange: e => change(e.target.checked) }), el("span", {}, name));
/** Words to choose from: as boxes when they are few, else a field that finds them and a list of those picked. */
function pickWords(all, picked, change, hint) {
  if (all.length <= 9) return el("div", { class: "picks" }, all.map(([v, name]) => tick(name, picked.has(v), on => { on ? picked.add(v) : picked.delete(v); change(); })));
  const id = "w" + Math.random().toString(36).slice(2, 8), name = new Map(all), chips = el("div", { class: "chips" }), by = new Map(all.map(([v, n]) => [n.toLowerCase(), v]));
  const draw = () => chips.replaceChildren(...[...picked].map(v => el("button", { type: "button", title: "Leave out", onclick: () => { picked.delete(v); draw(); change(); } }, name.get(v) ?? String(v), el("i", { "aria-hidden": "true" }, "\u00d7"))));
  const take = e => { const v = by.get(e.target.value.trim().toLowerCase()); if (v === undefined) return; picked.add(v); e.target.value = ""; draw(); change(); };
  draw(); return el("div", {}, el("label", { class: "field" }, hint, el("input", { type: "text", list: id, autocomplete: "off", oninput: take, onchange: take })), el("datalist", { id }, all.map(([, n]) => el("option", { value: n }))), chips);
}

/** T: the table with its words loaded. counties(): promise of [[fips, county, state, km2, lat, lon], ...] */
export function askPanel(T, q, changed, counties) {
  const info = T.info, root = el("div", { class: "ask" }), has = n => T.kind.has(n);
  // --- when
  const year = v => /^\d{4}$/.test(v) ? +v : /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
  const limit = key => e => { const t = e.target.value.trim(), v = year(t); e.target.classList.toggle("bad", !!t && v == null); if (t && v == null) return; v == null ? delete q[key] : q[key] = v; changed(); };
  const months = new Set(q.months ?? []);
  root.append(el("fieldset", {}, el("legend", {}, "When"), el("div", { class: "pairs" }, box("From", { value: q.from ?? "", placeholder: info.first.slice(0, 4), onchange: limit("from"), inputmode: "numeric" }), box("to", { value: q.to ?? "", placeholder: info.through.slice(0, 4), onchange: limit("to"), inputmode: "numeric" })), el("p", { class: "note" }, `A year, or a day like 2011-04-27. ${info.last < +info.through.slice(0, 4) ? `${+info.through.slice(0, 4)} is not complete.` : ""}`),
    has("time_precision") || info.time ? el("div", { class: "months" }, MONTHS.map((m, i) => el("label", {}, el("input", { type: "checkbox", checked: months.has(i + 1), "aria-label": m, onchange: e => { e.target.checked ? months.add(i + 1) : months.delete(i + 1); months.size && months.size < 12 ? q.months = [...months].sort((a, b) => a - b) : delete q.months; changed(); } }), el("span", { "aria-hidden": "true" }, m)))) : null));

  // --- where
  const place = T.kind.get(info.place), spot = el("div", {}), kinds = [["", "Everywhere"], ["in", place.label], info.county && ["counties", "Counties"], has("lat") && ["circle", "Circle"], has("lat") && ["polygon", "Own area"]].filter(Boolean);
  const now = () => Object.keys(q.place ?? {})[0] ?? "";
  const show = kind => {
    spot.replaceChildren(); if (!kind) return;
    if (kind === "in") { const picked = new Set(q.place?.in ?? []), all = T.words(info.place).words.filter(Boolean).sort().map(w => [w, w]); spot.append(pickWords(all, picked, () => { picked.size ? q.place = { in: [...picked] } : delete q.place; changed(); }, `Add a ${place.label.toLowerCase()}`)); }
    if (kind === "counties") counties().then(list => { const picked = new Set(q.place?.counties ?? []); spot.replaceChildren(pickWords(list.map(r => [r[0], `${r[1]}, ${r[2]}`]), picked, () => { picked.size ? q.place = { counties: [...picked] } : delete q.place; changed(); }, "Add a county, like Cleveland County, Oklahoma")); });
    if (kind === "circle") {
      const c = q.place?.circle ?? [null, null, 100], put = () => { if (c[0] != null && c[1] != null && c[2] > 0) { q.place = { circle: [...c] }; changed(); } map.draw(); }, f = (k, label, lo, hi) => box(label, { value: c[k] ?? "", inputmode: "decimal", onchange: e => { const v = number(e.target.value); if (v != null && v >= lo && v <= hi) { c[k] = v; put(); } } }), a = f(0, "Latitude", -90, 90), b = f(1, "Longitude", -180, 180);
      const map = field((g, m) => { if (c[0] == null) return; ring(g, m, around(c)); }, (la, lo) => { c[0] = +la.toFixed(3); c[1] = +lo.toFixed(3); a.querySelector("input").value = c[0]; b.querySelector("input").value = c[1]; put(); }, c[0] == null ? null : around(c));
      spot.append(map.host, el("p", { class: "note" }, "Click on the map for the middle, or type it."), el("div", { class: "pairs three" }, a, b, f(2, "Radius, km", 0.1, 5000)));
    }
    if (kind === "polygon") {
      let r = (q.place?.polygon ?? []).map(p => [...p]); const put = () => { if (r.length > 2) q.place = { polygon: r.map(p => [...p]) }; else delete q.place; map.draw(); said(); changed(); }, note = el("p", { class: "note" }), said = () => { note.textContent = r.length ? `${r.length} corner${r.length > 1 ? "s" : ""}${r.length < 3 ? ", at least three are needed" : ""}.` : "Click the corners of the area on the map, one after the other."; };
      const map = field((g, m) => { if (r.length) ring(g, m, r, r.length > 2, true); }, (la, lo) => { r.push([+la.toFixed(3), +lo.toFixed(3)]); put(); }, r.length > 2 ? r : null); said();
      const file = el("input", { type: "file", accept: ".json,.geojson", hidden: true, onchange: async e => { const f = e.target.files[0]; if (!f) return; try { const g = firstRing(JSON.parse(await f.text())); if (!g) throw new Error(); r = g; map.show(r); put(); } catch { note.textContent = "No polygon was found in this file. It should be GeoJSON with one Polygon."; } } });
      spot.append(map.host, note, el("div", { class: "actions" }, el("button", { class: "quiet", type: "button", onclick: () => { r.pop(); put(); } }, "Take back a corner"), el("button", { class: "quiet", type: "button", onclick: () => { r = []; put(); } }, "Start again"), el("button", { class: "quiet", type: "button", onclick: () => file.click() }, "From a GeoJSON file"), file));
    }
  };
  /** A small map that answers clicks. */
  const field = (over, tap, seen) => { const host = el("div", { class: "askmap" }), home = info.region === "United States" ? { w: -125, e: -66, s: 24, n: 50 } : info.region === "Canada" ? { w: -141, e: -52, s: 42, n: 70 } : { w: -180, e: 180, s: -60, n: 72 }, m = new ChartMap(host, seen ? boxOf(seen) : home, { over, tap }, { label: "Map to choose a place" }); m.grip.classList.add("aim"); return { host, draw: () => m.draw(), show: r => m.show(boxOf(r), true) }; };
  root.append(el("fieldset", {}, el("legend", {}, "Where"), el("div", { class: "cells" }, kinds.map(([v, t]) => el("label", {}, el("input", { type: "radio", name: "ask-place", value: v, checked: v === now(), onchange: () => { if (q.place) { delete q.place; changed(); } show(v); } }), el("span", {}, t)))), spot)); show(now());

  // --- conditions
  const rows = el("div", { class: "conds" }), skip = new Set(["id", "page", "name", "flags", "lat", "lon", "end_lat", "end_lon", "utc_offset_h", "county", "county_fips", "season", "season", info.time, info.place]), can = info.columns.filter(c => !skip.has(c.name));
  const cond = w => {
    const c = T.kind.get(w.column), off = el("button", { class: "quiet", type: "button", title: `No condition on: ${c.label}`, onclick: () => { q.where.splice(q.where.indexOf(w), 1); draw(); changed(); } }, "Remove"), line = el("div", { class: "cond" }, el("div", { class: "row between" }, el("b", {}, c.label), off), c.what && el("p", { class: "note" }, `${c.what[0].toUpperCase()}${c.what.slice(1)}.`));
    if (c.kind === "text") { const picked = new Set(w.in ?? []), body = el("div"); line.append(body); T.need([c.name]).then(() => { const W = T.words(c.name); if (W.words) body.append(pickWords(W.words.slice().sort().map(v => [v, v || "not stated"]), picked, () => { w.in = [...picked]; changed(); }, "Add")); }); }
    else if (c.classes) { const pick = (key, label) => el("label", { class: "field" }, label, el("select", { onchange: e => { e.target.value === "" ? delete w[key] : w[key] = +e.target.value; changed(); } }, el("option", { value: "" }, key === "min" ? "lowest" : "highest"), c.classes.map(v => el("option", { value: v, selected: w[key] === v }, `${c.classname}${v}`)))); line.append(el("div", { class: "pairs" }, pick("min", "From"), pick("max", "to"))); }
    else { const f = (key, label) => box(label, { value: w[key] ?? "", inputmode: "decimal", onchange: e => { const v = number(e.target.value); v == null ? delete w[key] : w[key] = v; changed(); } }); line.append(el("div", { class: "pairs" }, f("min", `From${c.unit && c.unit.length < 7 ? ", " + c.unit : ""}`), f("max", "to"))); }
    if (c.kind === "number") line.append(tick("also where it is not known", !!w.empty, on => { on ? w.empty = true : delete w.empty; changed(); })); return line;
  };
  const add = el("select", { "aria-label": "Add a condition", onchange: e => { const c = T.kind.get(e.target.value); if (!c) return; (q.where ??= []).push(c.kind === "text" ? { column: c.name, in: [] } : { column: c.name }); draw(); } });
  const draw = () => { const used = new Set((q.where ?? []).map(w => w.column)); rows.replaceChildren(...(q.where ?? []).map(cond)); add.replaceChildren(el("option", { value: "" }, "Add a condition"), ...can.filter(c => !used.has(c.name)).map(c => el("option", { value: c.name }, c.label))); add.value = ""; };
  draw(); root.append(el("fieldset", {}, el("legend", {}, "How strong, how well known"), rows, el("div", { class: "field" }, add)));

  // --- quality flags
  const flags = Object.entries(info.flagnames ?? {});
  if (flags.length) { const out = new Set(q.without ?? []); root.append(el("details", { open: out.size ? true : null }, el("summary", {}, "Leave out doubtful entries"), el("p", { class: "note" }, "Every entry carries flags that say what is uncertain about it."), el("div", { class: "picks flags" }, flags.map(([k, t]) => tick(el("span", {}, el("b", {}, k), " ", t), out.has(k), on => { on ? out.add(k) : out.delete(k); out.size ? q.without = [...out] : delete q.without; changed(); }))))); }
  return root;
}

const boxOf = r => { const a = r.map(p => p[0]), o = r.map(p => p[1]), m = Math.max(0.4, (Math.max(...a) - Math.min(...a)) * 0.35); return { s: Math.min(...a) - m, n: Math.max(...a) + m, w: Math.min(...o) - m, e: Math.max(...o) + m }; };
/** Corners of a circle on the ground. */
export function around([lat, lon, km], n = 72) {
  const d = km / 6371.0088, a = lat * Math.PI / 180, out = []; for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n, p = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(t)), q = Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(p)); out.push([p * 180 / Math.PI, lon + q * 180 / Math.PI]); } return out;
}
function ring(g, m, r, close = true, dots) {
  g.beginPath(); r.forEach(([a, o], i) => i ? g.lineTo(m.x(o), m.y(a)) : g.moveTo(m.x(o), m.y(a))); if (close) { g.closePath(); g.fillStyle = "rgba(51,140,237,0.25)"; g.fill(); } g.strokeStyle = "#fdffd6"; g.lineWidth = 2; g.stroke(); if (dots) for (const [a, o] of r) { g.beginPath(); g.arc(m.x(o), m.y(a), 4, 0, 7); g.fillStyle = "#fdffd6"; g.fill(); }
}
/** The outer ring of the first polygon in a GeoJSON file, as [lat, lon], without the corner that repeats the first. */
export function firstRing(g) {
  if (!g || typeof g !== "object") return null; if (g.type === "FeatureCollection") { for (const f of g.features ?? []) { const r = firstRing(f); if (r) return r; } return null; } if (g.type === "Feature") return firstRing(g.geometry); if (g.type === "GeometryCollection") { for (const f of g.geometries ?? []) { const r = firstRing(f); if (r) return r; } return null; }
  const c = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" ? g.coordinates.reduce((a, p) => p[0].length > a.length ? p[0] : a, []) : null; if (!c || c.length < 4) return null;
  const r = c.slice(0, -1).map(([o, a]) => [+Number(a).toFixed(4), +Number(o).toFixed(4)]); return r.every(([a, o]) => Math.abs(a) <= 90 && Math.abs(o) <= 360) ? r.length > 400 ? r.filter((_, i) => i % Math.ceil(r.length / 400) === 0) : r : null;
}
export { distance };
