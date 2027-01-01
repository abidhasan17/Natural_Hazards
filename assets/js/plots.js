// Small charts. SVG drawn at the box's real width, one tooltip, a table behind each one.

import { el, keepDrawn, tip, strong, count } from "./state.js";
import { giveFile } from "./parts.js";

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
  const body = el("div"), subline = el("p", { class: "sub" }, sub), numbers = table && numbersOf(heading, table);
  const fig = el("figure", { class: "plot " + size }, el("h3", {}, heading), keepButton(() => fig, heading), subline, body, source && el("p", { class: "note", style: { "margin-top": "8px" } }, source), numbers?.box);
  const fill = () => numbers?.fill();
  return { fig, body, sub: t => subline.replaceChildren(...[t].flat()), refresh: () => { const d = fig.querySelector("details"); if (d?.open) fill(); } };
}

/** "Show the numbers": the table behind a drawing, and the same as a file. table(): [[heading, ...], [[value, ...], ...]] */
export function numbersOf(name, table) {
  const back = el("div", { class: "scroll" }), file = el("button", { class: "quiet", type: "button", onclick: () => { const [head, rows] = table(); giveFile(fileName(name) + ".csv", [head, ...rows].map(r => r.map(cellOf).join(",")).join("\n"), file); } }, "Save as CSV");
  const fill = () => {
    const [head, rows] = table();
    back.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { class: i ? "r" : null, scope: "col" }, h)))),
      el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { class: i ? "r" : null }, v == null ? "" : String(v))))))));
  };
  return { box: el("details", { ontoggle: e => e.target.open && fill() }, el("summary", {}, "Show the numbers"), file, back), fill };
}
const cellOf = v => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
export const fileName = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** The small arrow beside a heading: the drawing as a PNG. */
export const keepButton = (node, name) => el("button", { class: "keep", type: "button", title: "Save this picture", "aria-label": `Save as a picture: ${name}`, onclick: e => { const b = e.currentTarget; b.disabled = true; import("./postcard.js").then(m => m.save(node(), fileName(name))).finally(() => { b.disabled = false; }); } }, "\u2193");

/**
 * One whole in a few parts, always in the same order. get(): [{name, v, color, tip: [line, ...]}]
 * middle(parts, sum): two lines for the hole. The list beside it names every part, so color is never alone.
 */
export function donut(body, get, { label = "", middle, say = count, unit = "" } = {}) {
  const svg = s("svg", { role: "img", "aria-label": label, viewBox: "-101 -101 202 202" }), list = el("ul", { class: "parts" }); body.append(el("div", { class: "donut" }, svg, list));
  const draw = () => {
    const d = get().filter(q => q.v > 0), sum = d.reduce((n, q) => n + q.v, 0), R = 100, r = 60; let turn = 0; svg.replaceChildren();
    const mark = k => { slices.forEach((g, i) => g.style.opacity = k < 0 || i === k ? 1 : 0.35); rows.forEach((li, i) => li.classList.toggle("on", i === k)); };
    const on = (n, k) => { n.addEventListener("pointermove", e => { mark(k); tip(e, strong(d[k].name), ...(d[k].tip ?? [`${say(d[k].v)}${unit}, ${share(d[k].v, sum)} of all`])); }); n.addEventListener("pointerleave", () => { mark(-1); tip(null); }); };
    const slices = d.map((q, k) => {
      const a = turn * 2 * Math.PI, b = (turn += q.v / sum) * 2 * Math.PI, gap = d.length > 1 ? 1.1 : 0, at = (rad, t) => `${(rad * Math.sin(t)).toFixed(2)} ${(-rad * Math.cos(t)).toFixed(2)}`, big = b - a > Math.PI ? 1 : 0;
      const A = Math.min(gap / R, (b - a) / 2.2), B = Math.min(gap / r, (b - a) / 2.2);
      const g = s("path", { d: d.length === 1 ? `M0 -${R}A${R} ${R} 0 1 1 -.01 -${R}zM0 -${r}A${r} ${r} 0 1 0 .01 -${r}z` : `M${at(R, a + A)}A${R} ${R} 0 ${big} 1 ${at(R, b - A)}L${at(r, b - B)}A${r} ${r} 0 ${big} 0 ${at(r, a + B)}z`, fill: q.color }); on(g, k); return g;
    });
    svg.append(...slices); const m = middle?.(d, sum) ?? [];
    if (m[0]) svg.append(text(m[0], 0, m[1] ? 6 : 12, "middle", { class: m[0].length > 5 ? "hole long" : "hole" })); if (m[1]) svg.append(text(m[1], 0, 25, "middle", { class: "under" }));
    const rows = d.map((q, k) => { const li = el("li", {}, el("i", { style: { background: q.color } }), el("b", {}, share(q.v, sum)), el("span", {}, q.name)); on(li, k); return li; }); list.replaceChildren(...rows);
  };
  draw(); return draw;
}
/** A share in whole percent, and never "0%" for something that is there. */
export const share = (v, sum) => { const p = 100 * v / sum; return p > 0 && p < 0.5 ? "<1%" : `${Math.round(p)}%`; };

/** The 24 hours as a clock with one hand for each hour, midnight at the top. get(): 24 numbers. */
export function clock(body, get, { label = "", color = "var(--p1)", say }) {
  const svg = s("svg", { role: "img", "aria-label": label, viewBox: "-128 -122 256 244", class: "clock" }); body.append(svg); const r0 = 34, r1 = 100, hour = h => h % 24 === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
  const draw = () => {
    const v = get(), top = Math.max(...v), sum = v.reduce((a, b) => a + b, 0), best = v.indexOf(top), at = (r, t) => `${(r * Math.sin(t)).toFixed(2)} ${(-r * Math.cos(t)).toFixed(2)}`, H = Math.PI / 12; svg.replaceChildren();
    svg.append(s("path", { d: `M${at(r1 + 4, -6 * H)}A${r1 + 4} ${r1 + 4} 0 0 1 ${at(r1 + 4, 6 * H)}L${at(r0, 6 * H)}A${r0} ${r0} 0 0 0 ${at(r0, -6 * H)}z`, class: "nightside" }));      // 6 pm to 6 am
    for (const q of [0.5, 1]) svg.append(s("circle", { r: r0 + (r1 - r0) * q, fill: "none", class: "gr" }));
    const bars = v.map((n, h) => { const a = h * H + 0.022, b = (h + 1) * H - 0.022, r = r0 + Math.max(0.6, (r1 - r0) * n / top); const g = s("path", { d: `M${at(r0, a)}L${at(r, a)}A${r} ${r} 0 0 1 ${at(r, b)}L${at(r0, b)}A${r0} ${r0} 0 0 0 ${at(r0, a)}z`, fill: color }), hit = s("path", { d: `M${at(r0 - 8, h * H)}L${at(r1 + 6, h * H)}A${r1 + 6} ${r1 + 6} 0 0 1 ${at(r1 + 6, (h + 1) * H)}L${at(r0 - 8, (h + 1) * H)}z`, fill: "transparent" });
      hit.addEventListener("pointermove", e => { tip(e, strong(`${hour(h)} to ${hour(h + 1)}`), `${say(n)}, ${share(n, sum)} of all`); g.style.opacity = 0.6; }); hit.addEventListener("pointerleave", () => { tip(null); g.style.opacity = 1; }); return [g, hit]; });
    svg.append(...bars.map(q => q[0]), ...bars.map(q => q[1]), text(hour(best), 0, 2, "middle", { class: "hole small" }), text("busiest hour", 0, 16, "middle", { class: "under" }));
    for (const [h, x, y, a] of [[0, 0, -109, "middle"], [6, 109, 4, "start"], [12, 0, 119, "middle"], [18, -109, 4, "end"]]) svg.append(text(hour(h), x, y, a));
  };
  draw(); return draw;
}

/**
 * Columns over a numeric axis, stacked when a datum has several parts.
 * get(): [{x, parts: [[value, cssColor], ...], tip: [line, ...]}]
 */
export function columns(body, get, { height = 230, xTicks, xName = String, yName = String, reference, label = "", gap }) {
  const svg = s("svg", { role: "img", "aria-label": label }); body.append(svg);
  const draw = () => {
    const data = get(), W = body.clientWidth, H = height, l = 40, b = 24, t = 12;
    if (!W) return;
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
