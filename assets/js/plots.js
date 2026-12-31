// Small charts. SVG drawn at the box's real width, one tooltip, a table behind each one.

import { el, keepDrawn, tip, strong } from "./state.js";

const NS = "http://www.w3.org/2000/svg";
export function s(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  n.append(...kids); return n;
}

/** Round axis limits: 0 to a tidy number, in 3 to 6 steps. */
export function ticks(max, want = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / want, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * p >= raw) * p;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => +(i * step).toPrecision(12));
}

/** A figure: heading, one line under it, the drawing, and the same numbers as a table. */
export function plot(heading, sub, { size = "", source, table } = {}) {
  const body = el("div"), subline = el("p", { class: "sub" }, sub), back = el("div", { class: "scroll" });
  const fig = el("figure", { class: "plot " + size }, el("h3", {}, heading), subline, body,
    source && el("p", { class: "note", style: { "margin-top": "8px" } }, source),
    table && el("details", { ontoggle: e => e.target.open && fill() }, el("summary", {}, "Show the numbers"), back));
  const fill = () => {
    const [head, rows] = table();
    back.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { class: i ? "r" : null, scope: "col" }, h)))),
      el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { class: i ? "r" : null }, v == null ? "" : String(v))))))));
  };
  return { fig, body, sub: t => subline.replaceChildren(...[t].flat()), refresh: () => { const d = fig.querySelector("details"); if (d?.open) fill(); } };
}

/**
 * Columns over a numeric axis, stacked when a datum has several parts.
 * get(): [{x, parts: [[value, cssColor], ...], tip: [line, ...]}]
 */
export function columns(body, get, { height = 230, xTicks, xName = String, yName = String, reference, label = "", gap }) {
  const svg = s("svg", { role: "img", "aria-label": label }); body.append(svg);
  const draw = () => {
    const data = get(), W = body.clientWidth, H = height, l = 40, b = 24, t = 12;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.replaceChildren();
    if (!data.length) return;
    const total = d => d.parts.reduce((a, p) => a + p[0], 0), sums = data.map(total), whole = sums.every(Number.isInteger), ys = ticks(Math.max(...sums)).filter(v => !whole || Number.isInteger(v));
    const x0 = data[0].x, n = data.at(-1).x - x0 + (data[1] ? data[1].x - data[0].x : 1), slot = (W - l) / (n / (data[1] ? data[1].x - data[0].x : 1));
    const x = v => l + (v - x0) / n * (W - l), y = v => H - b - v / ys.at(-1) * (H - b - t), w = Math.min(24, Math.max(1, slot - (slot > 5 ? 2 : 0.8)));
    for (const v of ys) svg.append(s("line", { x1: l, x2: W, y1: y(v), y2: y(v), class: v ? "gr" : "ax" }), text(yName(v), l - 7, y(v) + 4, "end"));
    if (gap) {                                                               // [first, last, words]: nothing is known here, which is not the same as nothing
      const a = x(gap[0]), wide = (gap[1] - gap[0] + 1) * slot, id = "gap" + Math.random().toString(36).slice(2, 8), lines = wide < 100 ? gap[2].split(" ") : [gap[2]];
      const pat = s("pattern", { id, width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }); pat.append(s("line", { x1: 0, x2: 0, y1: 0, y2: 7, stroke: "var(--ink)", "stroke-opacity": 0.3, "stroke-width": 1 }));
      svg.append(pat, s("rect", { x: a, y: t, width: wide, height: H - b - t, fill: `url(#${id})` })); lines.forEach((w, k) => svg.append(text(w, a + wide / 2, t + (H - b - t) / 2 + (k - (lines.length - 1) / 2) * 15 + 4, "middle", { class: "halo" })));
    }
    for (const d of data) {
      let up = 0; const cx = x(d.x) + (slot - w) / 2;
      const g = s("g");
      d.parts.forEach(([v, c], i) => {
        if (!v) return;
        const top = y(up + v), h = y(up) - top - (up ? Math.min(1.5, (y(up) - top) / 3) : 0);
        g.append(s("path", { d: cap(cx, top, w, Math.max(0.5, h), i === lastPart(d) ? Math.min(3, w / 2, h) : 0), fill: c })); up += v;
      });
      const hit = s("rect", { x: x(d.x), y: t, width: slot, height: H - b - t, fill: "transparent" });
      hit.addEventListener("pointermove", e => { tip(e, strong(d.tip[0]), ...d.tip.slice(1)); g.style.opacity = 0.65; });
      hit.addEventListener("pointerleave", () => { tip(null); g.style.opacity = 1; });
      if (d.go) { hit.style.cursor = "pointer"; hit.addEventListener("click", () => location.hash = d.go); }
      svg.append(g, hit);
    }
    for (const v of xTicks(data, W)) svg.append(text(xName(v), x(v) + slot / 2, H - 6, "middle"));
    const r = reference?.(data);
    if (r) svg.append(s("line", { x1: l, x2: W, y1: y(r.v), y2: y(r.v), class: "ref" }));
  };
  keepDrawn(body, draw); return draw;
}
const lastPart = d => d.parts.reduce((k, p, i) => p[0] ? i : k, 0);
const cap = (x, y, w, h, r) => `M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + h}z`;
export const text = (v, x, y, anchor = "start", extra = {}) => s("text", { x, y, "text-anchor": anchor, ...extra }, String(v));

/** Ranked horizontal bars as HTML rows: name, bar, value at the tip. */
export function ranked(body, get, { color = "var(--ts)", label = "", roomy = false } = {}) {
  const box = el("ol", { class: roomy ? "ranked roomy" : "ranked", "aria-label": label }); body.append(box);
  const draw = () => {
    const rows = get(), max = Math.max(...rows.map(r => r.v));
    box.replaceChildren(...rows.map(r => el("li", {
      onpointermove: e => r.tip && tip(e, strong(r.tip[0]), ...r.tip.slice(1)), onpointerleave: () => tip(null) },
      r.href ? el("a", { href: r.href }, r.name) : el("span", {}, r.name),
      el("span", { class: "lane" }, el("i", { style: { width: `calc((100% - 6.2em) * ${r.v / max})`, background: r.color ?? color } }), el("b", {}, r.text)))));
  };
  draw(); return draw;
}

/** Months or hours across, one row per region or month. The value sets the depth of one hue. */
export function heat(body, get, { cols, label = "", names = "6.8em" }) {
  const box = el("div", { class: "heat", role: "img", "aria-label": label, style: { "grid-template-columns": `${names} repeat(${cols.length}, minmax(0, 1fr))` } }); body.append(box);
  const draw = () => {
    const rows = get(), top = Math.max(...rows.flatMap(r => r.v));
    box.replaceChildren(el("span"), ...cols.map(c => el("span", { class: "hd" }, c)), ...rows.flatMap(r => [el("span", { class: "nm" }, r.name),
      ...r.v.map((v, i) => el("i", { style: { background: v ? `color-mix(in oklab, var(--ts) ${Math.round(12 + 88 * Math.sqrt(v / top))}%, var(--water))` : "transparent" },
        onpointermove: e => tip(e, strong(r.tip(i)[0]), ...r.tip(i).slice(1)), onpointerleave: () => tip(null) }))]));
  };
  draw(); return draw;
}

/**
 * Spread of a quantity by group on a log axis: thin line 10 to 90 percent, thick 25 to 75, tick at the middle.
 * get(): [{name, color, q: [p10, p25, p50, p75, p90], tip: [line, ...]}]
 */
export function spreads(body, get, { label = "", xName = String, stops }) {
  const svg = s("svg", { role: "img", "aria-label": label }); body.append(svg);
  const draw = () => {
    const rows = get(), W = body.clientWidth, l = 42, row = 34, H = rows.length * row + 30, lo = Math.log10(stops()[0]), hi = Math.log10(stops().at(-1)), x = v => l + (Math.log10(Math.max(v, 10 ** lo)) - lo) / (hi - lo) * (W - l - 14);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.replaceChildren();
    for (const v of stops()) svg.append(s("line", { x1: x(v), x2: x(v), y1: 0, y2: H - 24, class: "gr" }), text(xName(v), x(v), H - 7, "middle"));
    rows.forEach((r, i) => {
      const y = i * row + row / 2, [a, b, m, c, d] = r.q.map(x), g = s("g");
      g.append(s("line", { x1: a, x2: d, y1: y, y2: y, stroke: r.color, "stroke-width": 2 }), s("rect", { x: b, y: y - 6, width: Math.max(2, c - b), height: 12, fill: r.color }), s("line", { x1: m, x2: m, y1: y - 10, y2: y + 10, stroke: "var(--ink)", "stroke-width": 2.5 }));
      const hit = s("rect", { x: 0, y: i * row, width: W, height: row, fill: "transparent" });
      hit.addEventListener("pointermove", e => tip(e, strong(r.tip[0]), ...r.tip.slice(1))); hit.addEventListener("pointerleave", () => tip(null));
      svg.append(text(r.name, 0, y + 4), g, hit);
    });
  };
  keepDrawn(body, draw); return draw;
}
