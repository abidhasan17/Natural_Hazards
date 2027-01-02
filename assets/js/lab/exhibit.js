// A figure with what belongs to it: what it shows, what follows from it, its numbers, and files to take along.

import { el, on, tip, strong } from "../state.js";

const cell = v => v == null || v !== v ? "" : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
export const asCsv = ([head, rows], about = []) => [...about.map(t => "# " + t), head.map(cell).join(","), ...rows.map(r => r.map(cell).join(","))].join("\n") + "\n";

/**
 * set({ name, title, sub, draw(w, h, theme, extra), rows() -> [head, rows], words, key, source, high(w) }) shows a figure, and another one in its place later.
 * The drawing follows the width of its box. On paper the title stands above it and the words of `sub`, `key` and `source` below.
 */
export function exhibit({ cls = "", level = "h3" } = {}) {
  let theme = "screen";
  const title = el(level), sub = el("p", { class: "sub" }), stage = el("div", { class: "easel" }), key = el("p", { class: "note" }), said = el("div", { class: "said" }), sum = el("summary", {}, "Numbers and files"), more = el("details", { class: "files" }, sum), node = el("figure", { class: `plot ${cls}`.trim() }, title, sub, stage, key, said, more); let now = null, wide = 0;
  const paint = () => { const w = Math.round(stage.clientWidth); if (!w || !now?.draw) return; stage.replaceChildren(now.draw(w, Math.round(now.high(w)), theme, {}).node(now.title, (e, lines) => e ? tip(e, strong(lines[0]), ...lines.slice(1)) : tip(null))); };
  for (const [e, t] of [["beforeprint", "paper"], ["afterprint", "screen"]]) on(window, e, () => { theme = t; paint(); });             // on paper: dark lines on white
  new ResizeObserver(() => { const w = stage.clientWidth; if (Math.abs(w - wide) > 1) { wide = w; paint(); } }).observe(stage);
  const paper = () => { const w = 539, about = [now.sub, now.key, now.source].filter(Boolean), h = Math.round(now.high(w * 1.5) / 1.5), foot = about.reduce((n, t) => n + Math.ceil(t.length * 4 / w), 0) * 9 + 30; return now.draw(w, h + foot, "paper", { title: now.title, caption: about }); };
  const give = (t, make) => { const b = el("button", { class: "quiet", type: "button", onclick: async () => { b.disabled = true; try { const { save } = await import("./export.js"); await make(save); } catch (e) { console.error(e); b.textContent = "Did not work"; setTimeout(() => b.textContent = t, 2500); } b.disabled = false; } }, t); return b; };
  more.addEventListener("toggle", () => {
    if (!more.open || more.children.length > 1 || !now) return; const [head, rows] = now.rows?.() ?? [null, []];
    more.append(el("div", { class: "row" }, give("SVG", s => s(`${now.name}.svg`, paper().svg(), "image/svg+xml")), give("PDF", s => s(`${now.name}.pdf`, paper().pdf(now.title))), give("PNG, 600 dpi", async s => s(`${now.name}.png`, await paper().png(600 / 72))), head ? give("CSV", s => s(`${now.name}.csv`, asCsv([head, rows], [now.title, now.sub, now.source].filter(Boolean)), "text/csv")) : null),
      head ? el("div", { class: "scroll tall" }, el("table", {}, el("thead", {}, el("tr", {}, head.map((t, i) => el("th", { scope: "col", class: i ? "r" : null }, t)))), el("tbody", {}, rows.slice(0, 300).map(r => el("tr", {}, r.map((v, i) => el("td", { class: i ? "r" : null }, v == null || v !== v ? "" : String(v)))))))) : "", rows.length > 300 ? el("p", { class: "note" }, `The first 300 of ${rows.length.toLocaleString("en-US")}. The file has all.`) : "");
  });
  const set = o => { now = { high: w => Math.max(260, Math.min(400, w * 0.46)), ...now, ...o }; title.textContent = now.title; sub.replaceChildren(now.sub ?? ""); key.replaceChildren(now.key ?? ""); said.replaceChildren(...(now.words ?? []).filter(Boolean).map(t => el("p", {}, t))); more.open = false; more.replaceChildren(sum); more.hidden = !now.draw; if (now.draw) paint(); else stage.replaceChildren(); };
  return { node, set, paint };
}
