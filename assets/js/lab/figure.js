// A figure as a list of simple shapes, drawn once and given out as SVG (screen and file), PDF or PNG. So what is exported is what
// was seen, only on white paper. Helvetica is one of the fonts that every PDF reader has, so nothing needs to be embedded.

const NS = "http://www.w3.org/2000/svg";
/** Colors for the dark page and for paper. a, b, c: series, in this order, safe for color-blind eyes on both grounds. */
export const INK = {
  screen: { ground: null, ink: "#e8f2df", soft: "#aabfaf", grid: "#e8f2df", gridAlpha: 0.14, a: "#338ced", b: "#e76624", c: "#00a888", land: "#21342a", edge: "#6f8468", low: "#123", font: '"Sofia Sans", "Trebuchet MS", sans-serif' },
  paper: { ground: "#ffffff", ink: "#111111", soft: "#555555", grid: "#111111", gridAlpha: 0.13, a: "#338ced", b: "#e76624", c: "#00a888", land: "#f1f1ee", edge: "#8c8c86", low: "#fff", font: "Helvetica, Arial, sans-serif" },
};
// Widths of Helvetica in thousandths of the size, from space to ~, as in Adobe's metrics of the font.
const WIDE = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
export const widthOf = (t, size) => { let w = 0; for (const c of t) w += WIDE[c.charCodeAt(0) - 32] ?? 556; return w * size / 1000; };
/** Words on lines of at most `wide`. */
export function wrap(t, size, wide) {
  const out = []; let line = "";
  for (const w of t.split(" ")) { const next = line ? line + " " + w : w; if (line && widthOf(next, size) > wide) { out.push(line); line = w; } else line = next; }
  return line ? [...out, line] : out;
}

export class Figure {
  constructor(w, h, theme = "screen") { this.w = w; this.h = h; this.ink = INK[theme]; this.theme = theme; this.shapes = []; this.spots = []; }
  add(kind, o) { this.shapes.push({ kind, ...o }); return this; }
  rect(x, y, w, h, fill, o = {}) { return w > 0 && h > 0 ? this.add("rect", { x, y, w, h, fill, ...o }) : this; }
  /** points: [[x, y], ...]; close: a filled area. */
  line(points, stroke, o = {}) { return points.length > 1 ? this.add("line", { points, stroke, width: 1, ...o }) : this; }
  area(points, fill, o = {}) { return this.add("line", { points, fill, close: true, ...o }); }
  dot(x, y, r, fill, o = {}) { return this.add("dot", { x, y, r, fill, ...o }); }
  text(t, x, y, o = {}) { return this.add("text", { t: String(t), x, y, size: 12.5, anchor: "start", fill: this.ink.ink, ...o }); }
  /** Only on the screen: an invisible field that shows these lines when the pointer is over it. */
  spot(x, y, w, h, lines, go) { this.spots.push({ x, y, w, h, lines, go }); return this; }

  // --- SVG ------------------------------------------------------------------------------------------------
  svg() {
    const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), r = v => +v.toFixed(2), paint = o => `fill="${o.fill ?? "none"}"${o.alpha != null ? ` opacity="${o.alpha}"` : ""}${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.width ?? 1}" stroke-linejoin="round"` : ""}${o.dash ? ` stroke-dasharray="${o.dash.join(" ")}"` : ""}`;
    const one = o => o.kind === "rect" ? `<rect x="${r(o.x)}" y="${r(o.y)}" width="${r(o.w)}" height="${r(o.h)}" ${paint(o)}/>`
      : o.kind === "dot" ? `<circle cx="${r(o.x)}" cy="${r(o.y)}" r="${r(o.r)}" ${paint(o)}/>`
      : o.kind === "line" ? `<path d="${(o.rings ?? [o.points]).map(p => "M" + p.map(q => `${r(q[0])} ${r(q[1])}`).join("L") + (o.close ? "Z" : "")).join("")}" ${paint(o)}${o.rings ? ' fill-rule="evenodd"' : ""}/>`
      : `<text x="${r(o.x)}" y="${r(o.y)}" font-size="${o.size}"${o.bold ? ' font-weight="700"' : ""}${o.slant ? ' font-style="italic"' : ""} text-anchor="${o.anchor}" fill="${o.fill}"${o.turn ? ` transform="rotate(${o.turn} ${r(o.x)} ${r(o.y)})"` : ""}>${esc(o.t)}</text>`;
    return `<svg xmlns="${NS}" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" font-family='${this.ink.font}'>${this.ink.ground ? `<rect width="100%" height="100%" fill="${this.ink.ground}"/>` : ""}${this.shapes.map(one).join("")}</svg>`;
  }
  /** The figure as a live element; tell(event, lines) shows what is under the pointer, tell(null) hides it. */
  node(label, tell) {
    const svg = new DOMParser().parseFromString(this.svg(), "image/svg+xml").documentElement; svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); svg.setAttribute("width", "100%"); svg.removeAttribute("height");
    for (const s of this.spots) {
      const b = document.createElementNS(NS, "rect"); for (const [k, v] of Object.entries({ x: s.x, y: s.y, width: s.w, height: s.h, fill: "#fff", "fill-opacity": 0 })) b.setAttribute(k, v);
      b.addEventListener("pointermove", e => { b.setAttribute("fill-opacity", 0.09); tell(e, s.lines); }); b.addEventListener("pointerleave", () => { b.setAttribute("fill-opacity", 0); tell(null); }); if (s.go) { b.style.cursor = "pointer"; b.addEventListener("click", s.go); } svg.append(b);
    }
    return svg;
  }

  // --- PNG ------------------------------------------------------------------------------------------------
  /** dots: pixels per unit. 4.17 gives 300 dots per inch when one unit is a point (1/72 inch). */
  async png(dots = 4.1667) {
    const img = new Image(), url = URL.createObjectURL(new Blob([this.svg()], { type: "image/svg+xml" })); img.src = url; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(this.w * dots), height: Math.round(this.h * dots) }); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    return new Blob([withDensity(new Uint8Array(await (await new Promise(go => c.toBlob(go, "image/png"))).arrayBuffer()), dots * 72)], { type: "image/png" });
  }

  // --- PDF ------------------------------------------------------------------------------------------------
  /** One page, one unit is one point. Lines and letters stay sharp at any size. */
  pdf(title = "") {
    const n = v => +v.toFixed(3), H = this.h, hex = c => { const v = parseInt(c.slice(1), 16); return [v >> 16, v >> 8 & 255, v & 255].map(q => n(q / 255)).join(" "); }, out = [], states = new Map();
    const alpha = a => { const k = a == null ? 1 : n(a); if (!states.has(k)) states.set(k, "G" + states.size); return `/${states.get(k)} gs`; };
    const finish = o => `${o.fill ? (o.stroke ? "B" : "f") : "S"}${o.rings ? "*" : ""}`.replace("S*", "S");
    for (const o of [this.ink.ground && { kind: "rect", x: 0, y: 0, w: this.w, h: H, fill: this.ink.ground }, ...this.shapes].filter(Boolean)) {
      out.push("q", alpha(o.alpha)); if (o.fill) out.push(`${hex(o.fill)} rg`); if (o.stroke) out.push(`${hex(o.stroke)} RG ${n(o.width ?? 1)} w 1 j`); if (o.dash) out.push(`[${o.dash.map(n).join(" ")}] 0 d`);
      if (o.kind === "rect") out.push(`${n(o.x)} ${n(H - o.y - o.h)} ${n(o.w)} ${n(o.h)} re ${finish(o)}`);
      else if (o.kind === "dot") { const k = 0.5523 * o.r, { x, r } = o, y = H - o.y; out.push(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c h ${finish(o)}`); }
      else if (o.kind === "line") out.push((o.rings ?? [o.points]).map(p => p.map((q, i) => `${n(q[0])} ${n(H - q[1])} ${i ? "l" : "m"}`).join(" ") + (o.close ? " h" : "")).join(" "), finish(o));
      else {
        const wide = widthOf(o.t, o.size), a = -(o.turn ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), back = o.anchor === "middle" ? wide / 2 : o.anchor === "end" ? wide : 0;
        out.push(`BT /${o.bold ? "F2" : o.slant ? "F3" : "F1"} ${n(o.size)} Tf ${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${n(o.x - back * c)} ${n(H - o.y - back * s)} Tm ${pieces(o.t).map(([sym, t]) => (sym ? `/F4 ${n(o.size)} Tf ` : "") + `(${t}) Tj` + (sym ? ` /${o.bold ? "F2" : o.slant ? "F3" : "F1"} ${n(o.size)} Tf` : "")).join(" ")} ET`);
      }
      out.push("Q");
    }
    const body = out.join("\n"), font = f => `<< /Type /Font /Subtype /Type1 /BaseFont /${f}${f === "Symbol" ? "" : " /Encoding /WinAnsiEncoding"} >>`;
    const parts = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.w)} ${n(H)}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >> /ExtGState << ${[...states].map(([a, k]) => `/${k} << /ca ${a} /CA ${a} >>`).join(" ")} >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
      font("Helvetica"), font("Helvetica-Bold"), font("Helvetica-Oblique"), font("Symbol"), `<< /Title (${pieces(title).map(p => p[1]).join("")}) /Creator (Natural Hazards Record) >>`];
    let file = "%PDF-1.4\n"; const at = []; parts.forEach((p, i) => { at.push(file.length); file += `${i + 1} 0 obj\n${p}\nendobj\n`; }); const start = file.length;
    file += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map(v => String(v).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R /Info 9 0 R >>\nstartxref\n${start}\n%%EOF`;
    return new Blob([Uint8Array.from(file, c => c.charCodeAt(0))], { type: "application/pdf" });
  }
}
/** Text for the PDF: letters that Helvetica lacks come from the font Symbol, the rest in the Windows code page. */
const SYMBOL = { "≥": "\\263", "≤": "\\243", "ρ": "r", "σ": "s", "λ": "l", "ξ": "x", "−": "\\055" }, CODE = { "–": "\\226", "—": "\\227", "’": "\\222", "‘": "\\221", "“": "\\223", "”": "\\224", "⁴": "4", "…": "\\205" };
function pieces(t) {
  const out = []; for (const c of t) { const sym = c in SYMBOL, v = sym ? SYMBOL[c] : CODE[c] ?? (/[\\()]/.test(c) ? "\\" + c : c.charCodeAt(0) > 255 ? "?" : c.charCodeAt(0) > 126 ? "\\" + c.charCodeAt(0).toString(8).padStart(3, "0") : c); out.length && out.at(-1)[0] === sym ? out.at(-1)[1] += v : out.push([sym, v]); }
  return out.length ? out : [[false, ""]];
}
/** Writes the resolution into a PNG, so that a page layout program places it at the right size. */
function withDensity(png, dpi) {
  const m = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), d = new DataView(chunk.buffer); d.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); d.setUint32(8, m); d.setUint32(12, m); chunk[16] = 1;
  let c = -1; for (let i = 4; i < 17; i++) { c ^= chunk[i]; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } d.setUint32(17, ~c >>> 0);
  const out = new Uint8Array(png.length + 21); out.set(png.subarray(0, 33)); out.set(chunk, 33); out.set(png.subarray(33), 54); return out;
}
