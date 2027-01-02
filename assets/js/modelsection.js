// "The weather model at that hour": maps and numbers from an analysis of the American model HRRR around an event.
// The browser reads single fields from NOAA's archive (lab/hrrr.js), and only when somebody asks.

import { el, on, state, unitName, UNITS, metric } from "./state.js";
import { exhibit } from "./lab/exhibit.js";
import { fieldChart } from "./lab/aircharts.js";
import { steps, say } from "./lab/charts.js";
import * as H from "./lab/hrrr.js";
import { countyLines } from "./local.js";
import { detail } from "./map.js";
import { cells } from "./parts.js";

const HOUR = 36e5, hhmm = ms => new Date(ms).toISOString().slice(11, 16), dated = ms => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), DRY = 20;                                                                                                     // dBZ: less than this counts as no rain
/** Factor, shift and name of the unit in which a kind is shown. */
const unitOf = kind => { const K = H.KINDS[kind]; return K.wind ? [UNITS[state.unit].k, 0, unitName()] : K.heat ? metric() ? [1, 0, "\u00b0C"] : [1.8, 32, "\u00b0F"] : [1, 0, K.unit]; };
const show = (kind, v) => { if (v == null || v !== v) return "unknown"; const [a, b, u] = unitOf(kind), x = v * a + b; return `${Math.abs(x) >= 1000 ? say(Math.round(x / 10) * 10) : Math.round(x)} ${u}`; };

/**
 * ev: { title, slug, when: ms, nearest: the nearest full hour instead of the last one before it, moment: "the tornado began", spot: [lat, lon], spotName, line: [[lat, lon]], dots: [{ lat, lon, name, on }], kinds, first: kind of the first map, wide, high: km, intro: nodes,
 *       columns(fields, near) -> { head, rows, note } for the table, or none }
 */
export function modelSection(ev) {
  const status = el("p", { class: "note", role: "status" }, "About 1 MB for each map, from NOAA's open archive."), body = el("div"), ask = el("button", { class: "burgee", type: "button", onclick: () => { ask.disabled = true; load().catch(e => { console.error(e); status.textContent = `This did not work: ${e.message}. Try again in a moment.`; ask.disabled = false; }); } }, "Load the analysis"), node = el("div", { class: "apart", id: "model" }, el("h3", {}, "The weather model at that hour"), el("p", { class: "prose" }, ...ev.intro), el("div", { class: "actions" }, ask, status), body);
  let a = null, kinds = [], pick = ev.first, outlines = []; const fields = new Map(), map = exhibit({ cls: "wide" }), choice = el("div", { class: "tools" }), table = el("div", { class: "scroll" }), km = metric() ? 50 : 30 * 1.609344;
  const get = kind => { if (!fields.has(kind)) fields.set(kind, H.field(a, kind)); return fields.get(kind); };

  async function load() {
    status.textContent = "Looking into the index."; a = await H.analysis(ev.when + (ev.nearest ? HOUR / 2 : 0)); if (!node.isConnected) return; if (!a) { status.textContent = "The archive has no analysis for this hour."; return; }
    kinds = ev.kinds.filter(k => H.has(a, k)); if (!kinds.length) { status.textContent = "The analysis of this hour does not have these fields yet. They were added after 2014."; return; } if (!kinds.includes(pick)) pick = kinds[0];
    status.textContent = `Loading ${(H.sizeOf(a, kinds) / 1e6).toFixed(0)} MB.`; const [, , shape, border] = await Promise.all([get(pick), kinds.includes("rain") ? get("rain") : null, countyLines().catch(() => []), detail().catch(() => ({ land: [], borders: [] }))]); if (!node.isConnected) return; outlines = [["county", shape], ["state", border.borders], ["coast", border.land]];
    const [i, j] = (await get(pick)).grid.to(...ev.spot), g = (await get(pick)).grid; if (!(i > 5 && j > 5 && i < g.nx - 5 && j < g.ny - 5)) { status.textContent = "This place lies outside the area of the model, which is the contiguous United States and a margin around it."; return; }
    ask.remove(); body.append(choice, el("div", { class: "plots" }, map.node), table); await draw(); let n = 1; for (const k of kinds) { status.textContent = `Loading the numbers, ${n++} of ${kinds.length}.`; await get(k); if (!node.isConnected) return; } status.textContent = ""; await numbers();
  }
  async function draw() {
    choice.replaceChildren(cells(`model-${ev.slug}`, "What the map shows", kinds.map(k => [k, H.KINDS[k].name]), pick, v => { pick = v; draw().catch(e => { console.error(e); status.textContent = `This did not work: ${e.message}.`; }); }));
    const kind = pick, K = H.KINDS[kind], f = await get(kind); if (kind !== pick || !node.isConnected) return; const [q, s, u] = unitOf(kind), c = H.cut(f, ...ev.spot, ev.wide, ev.high), value = c.value.map(v => v * q + s), seen = Array.from(value).filter(v => v === v).sort((x, y) => x - y), lo = seen[Math.floor(seen.length * 0.02)], hi = seen[Math.ceil(seen.length * 0.98) - 1], limits = K.limits ?? steps(lo, hi, 7).filter(v => v > lo && v < hi);
    // outlines within the window, in its own cells
    const corners = [[0, 0], [c.nx, 0], [0, c.ny], [c.nx, c.ny], [c.nx / 2, 0], [c.nx / 2, c.ny]].map(p => c.from(...p)), la = corners.map(p => p[0]), lon = corners.map(p => p[1]), box = [Math.min(...lon) - 0.3, Math.max(...lon) + 0.3, Math.min(...la) - 0.3, Math.max(...la) + 0.3], lines = [];
    for (const [name, list] of outlines) for (const r of list) { if (r.e < box[0] || r.w > box[1] || r.n < box[2] || r.s > box[3]) continue; const points = []; for (let i = 0; i < r.x.length; i++) points.push(r.x[i] < box[0] - 1 || r.x[i] > box[1] + 1 || r.y[i] < box[2] - 1 || r.y[i] > box[3] + 1 ? [-1, -1] : c.to(r.y[i], r.x[i])); lines.push({ kind: name, points }); }
    if (ev.line?.length > 1) lines.push({ kind: "track", points: ev.line.map(p => c.to(...p)) }); const dots = ev.dots.map(d => { const [x, y] = c.to(d.lat, d.lon); return { x, y, name: d.name, on: d.on }; }), before = Math.round((ev.when - a.at) / 6e4), long = metric() ? [50, "50 km"] : [30 * 1.609344, "30 mi"], far = ev.wide > 450 ? 2 : 1;
    map.set({ name: `${ev.slug}-hrrr-${kind}`, title: K.name, sub: `${ev.title}. ${K.about ? K.about[0].toUpperCase() + K.about.slice(1) + ". " : ""}Analysis of ${hhmm(a.at)} UTC, ${dated(a.at)}, ${Math.abs(before) < 1 ? "the time at which" : `${Math.abs(before)} minutes ${before > 0 ? "before" : "after"}`} ${ev.moment}.`, key: "", source: `NOAA, High-Resolution Rapid Refresh (HRRR), analysis, from NOAA Open Data Dissemination at Amazon Web Services.`,
      draw: (w, h, theme, o) => fieldChart({ ...c, value }, { w, h, theme, limits, unit: u, lines, dots, bar: { length: long[0] * far, name: far === 2 ? metric() ? "100 km" : "60 mi" : long[1] }, tell: (i, j, v) => { const [y, x] = c.from(i, j); return [`${Math.abs(v) >= 1000 ? say(Math.round(v)) : v.toFixed(K.heat || K.wind ? 0 : Math.abs(v) < 10 ? 1 : 0)} ${u}`, K.name, `${y.toFixed(2)}\u00b0N, ${Math.abs(x).toFixed(2)}\u00b0W`]; }, ...o }), high: w => w * ev.high / ev.wide + 50,
      rows: () => [["lat", "lon", `${K.name}, ${u}`], Array.from(value, (v, k) => { const [y, x] = c.from(k % c.nx, Math.floor(k / c.nx)); return [+y.toFixed(4), +x.toFixed(4), v === v ? +v.toFixed(1) : null]; })], words: [] });
  }
  async function numbers() {
    const all = Object.fromEntries(await Promise.all(kinds.map(async k => [k, await get(k)]))), rain = all.rain?.values, dry = rain ? k => rain[k] < DRY : null, t = ev.columns ? ev.columns(all, show, a) : null;
    if (t) { table.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, t.head.map((h, i) => el("th", { scope: "col", class: i ? "r" : null }, h)))), el("tbody", {}, t.rows.map(r => el("tr", {}, r.map((v, i) => el("td", { class: i ? "r" : null }, v)))))), el("p", { class: "note" }, t.note)); return; }
    const rows = kinds.filter(k => k !== "rain").map(k => { const s = H.near(all[k], ...ev.spot, km, dry), full = s.n >= 20 ? s : H.near(all[k], ...ev.spot, km); return [H.KINDS[k].name, show(k, full.here), show(k, full.middle), `${show(k, full.low).replace(/ \S+$/, "")} to ${show(k, full.high)}`]; });
    table.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, ["In the model", `At ${ev.spotName}`, `Around it`, "Most cells there"].map((h, i) => el("th", { scope: "col", class: i ? "r" : null }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { class: i ? "r" : null }, v)))))),
      el("p", { class: "note" }, `Around it: the middle value of all cells within ${metric() ? "50 km" : "30 miles"} that have no rain in the model (under ${DRY} dBZ), and the range that holds 80% of them. A model can have a storm a little off in place and time, and under its own rain the air is already changed. So the surroundings say more than the one cell at the spot.`));
  }
  on(window, "unit", () => { if (a && body.children.length) { draw(); if (table.children.length) numbers(); } }); return node;
}
