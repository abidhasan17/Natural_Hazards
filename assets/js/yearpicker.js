// A chart of years to pick one from, with pointer, touch, arrow keys and Enter.

import { el, fit, ink, keepDrawn } from "./state.js";

/**
 * years: every year in a row. top(): the tallest column in its own count.
 * column(g, year, x, width, base, unit): paints one year upward from base, `unit` px per count; returns its height in px.
 * said(year): called when the year changes; returns the text for screen readers. href(year): page to open.
 */
export function yearPicker({ years, start, label, height, top, column, said, href, unitMax = 11 }) {
  const first = years[0], last = years.at(-1), canvas = el("canvas", { "aria-hidden": "true" });
  const box = el("div", { class: "years", tabindex: "0", role: "slider", "aria-label": label, "aria-valuemin": first, "aria-valuemax": last, style: { height } }, canvas);
  let year = start;
  const geometry = () => { const W = canvas.clientWidth, l = top() > 9999 ? 54 : 40; return { W, l, slot: (W - l) / years.length }; };
  const draw = () => {
    const [g, W, H] = fit(canvas), { l, slot } = geometry(), base = H - 24;
    const unit = Math.min(unitMax, (base - 16) / Math.max(1, top())), w = Math.max(1, slot - (slot > 4 ? 1.4 : 0.5));
    g.clearRect(0, 0, W, H);
    g.font = `500 12.5px "National Park", sans-serif`; g.fillStyle = ink("ink"); g.textAlign = "right"; g.textBaseline = "middle";
    const every = [1, 2, 5, 10, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find(s => s * unit > 34) ?? 20000;
    g.strokeStyle = ink("ink", 0.16);
    for (let v = every; v * unit < base - 6; v += every) { const y = Math.round(base - v * unit) + 0.5; g.beginPath(); g.moveTo(l, y); g.lineTo(W, y); g.stroke(); g.fillText(v.toLocaleString("en-US"), l - 7, y); }
    let tall = 0;
    years.forEach((y, i) => { const h = column(g, y, l + i * slot, w, base, unit); if (y === year) tall = h; });
    g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(l, base + 0.5); g.lineTo(W, base + 0.5); g.stroke();
    g.fillStyle = ink("ink"); g.textAlign = "center";
    const each = [10, 20, 50].find(s => s * slot > 44) ?? 50;
    years.forEach((y, i) => { if (y % each === 0) { const x = l + (i + 0.5) * slot; g.fillRect(x - 0.6, base, 1.2, 5); if (Math.abs(y - year) * slot > 48) g.fillText(y, x, base + 15); } });
    const x = l + (year - first + 0.5) * slot, up = base - tall - 7;
    g.fillStyle = g.strokeStyle = ink("magenta"); g.lineWidth = 1.5;
    g.strokeRect(x - slot / 2 - 2.5, up, slot + 4.5, base - up + 2);
    g.font = `700 13.5px "National Park", sans-serif`; g.fillText(year, Math.min(W - 16, Math.max(l + 14, x)), base + 15);
  };
  const show = () => { box.setAttribute("aria-valuenow", year); box.setAttribute("aria-valuetext", said(year)); draw(); };
  const clamp = y => Math.min(last, Math.max(first, y));
  const yearAt = e => { const { l, slot } = geometry(), b = canvas.getBoundingClientRect(); return clamp(first + Math.floor((e.clientX - b.left - l) / slot)); };
  box.addEventListener("pointermove", e => { const y = yearAt(e); if (y !== year) { year = y; show(); } });
  box.addEventListener("click", e => { year = yearAt(e); show(); if (e.pointerType !== "touch") location.hash = href(year); });
  box.addEventListener("keydown", e => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: 10, PageDown: -10 }[e.key];
    if (d) { e.preventDefault(); year = clamp(year + d); show(); } else if (e.key === "Enter") location.hash = href(year);
  });
  keepDrawn(box, draw, { unit: false });
  return { box, show, draw, step(d) { year = clamp(year + d); show(); }, get year() { return year; } };
}
