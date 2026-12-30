// Pieces the pages of single events share: office reports, tables, a map of counties.

import { el, ink, tip, strong, unitName } from "./state.js";
import { ChartMap } from "./map.js";
import { localLayers } from "./local.js";
import { countyShapes, countyBox, fillCounties } from "./shapes.js";
import { counties } from "./twisters.js";
import { textOn } from "./record.js";

const paras = t => t.split("\n").filter(Boolean).map(q => el("p", { class: "prose" }, q));
/** Texts of several weather offices: [[place, office, text], ...]. The first is open. */
export const stories = (list, note = "Texts are those of the National Weather Service offices in NOAA Storm Events.") => list?.length ? el("div", {}, list.map(([where, office, t], k) => el("details", { open: k === 0 || list.length === 1 }, el("summary", {}, where, office && ` (${office})`), paras(t))), el("p", { class: "note", style: { "margin-top": "12px" } }, note)) : null;
export const prose = t => t ? el("div", {}, paras(t)) : null;
/** head: [[heading, right-aligned], ...]; rows: cells, text or nodes. Rows past `most` wait behind a button. */
export function table(head, rows, most = 40) {
  const body = el("tbody"), more = el("div", { class: "actions" }), show = n => { body.replaceChildren(...rows.slice(0, n).map(r => el("tr", {}, r.map((c, k) => el("td", { class: head[k][1] ? "r" : null }, c ?? ""))))); more.replaceChildren(...(rows.length > n ? [el("button", { class: "burgee plain", type: "button", onclick: () => show(rows.length) }, `Show all ${rows.length}`)] : [])); }; show(most);
  return el("div", {}, el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, head.map(([h, r]) => el("th", { scope: "col", class: r ? "r" : null }, h)))), body)), more);
}
export const section = (title, text, ...kids) => el("section", { class: "band" }, el("h2", {}, title), text && el("p", { class: "prose", style: { margin: "8px 0 16px" } }, text), ...kids);

/**
 * A chart of the counties an event touched. codes: county codes; style(code): [token, alpha] or null; say(code): tooltip lines.
 * over(g, map): more to draw; hover(event, map, point) may answer first by returning true.
 */
export async function countyMap({ codes, style, say, over, hover, tap, box, label, height = "clamp(300px, 42vw, 560px)", names = true }) {
  const [shapes, name] = await Promise.all([countyShapes(), counties()]), host = el("div", { style: { height } }), layers = localLayers(() => map.draw()), set = new Set(codes);
  const map = new ChartMap(host, box ?? countyBox(shapes, codes) ?? { w: -125, e: -66, s: 24, n: 49 }, {
    under(g, m) { fillCounties(g, m, shapes, codes, c => { const s = style(c); return s && ink(s[0], s[1] ?? 0.8); }); if (m.k > 30) layers.under(g, m); }, over(g, m) { over?.(g, m); if (names && m.k > 30) layers.over(g, m, []); },
    hover(a, o, e, p) { if (hover?.(e, map, p)) return; const c = p && [...set].find(c => inside(shapes.get(c), o, a)); c ? tip(e, strong(name.get(c)?.[0] ?? "County"), ...say(c)) : tip(null); }, tap(a, o, e, p) { tap?.(map, p); },
  }, { label, limit: 4000, ruler: true });
  return { node: host, map };
}
function inside(rings, x, y) { let hit = false; for (const r of rings ?? []) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) hit = !hit; } return hit; }

/** Colored squares with words. items: [[token, text], ...] */
export const swatches = items => el("ul", { class: "swatches" }, items.map(([t, text]) => el("li", {}, el("i", { style: { background: `var(--${t})` } }), text)));
