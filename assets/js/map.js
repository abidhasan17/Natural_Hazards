// A chart drawn on canvas: water, coast with waterlining, buff land, graticule and the
// black and white frame that GMT users will know. Equirectangular, true to scale at one
// parallel, so satellite pictures on a lat/lon grid drop straight onto it.

import { ink, fit, el, load, loadIf, keepDrawn, metric } from "./state.js";

let worldFile, detailFile;

function unwindSteps(flat, unit) {
  const n = flat.length / 2, x = new Float32Array(n), y = new Float32Array(n);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) { a += flat[2 * i]; b += flat[2 * i + 1]; x[i] = a * unit; y[i] = b * unit; }
  return boxed(x, y);
}
function boxed(x, y) {
  let w = 999, e = -999, s = 99, n = -99;
  for (let i = 0; i < x.length; i++) { w = Math.min(w, x[i]); e = Math.max(e, x[i]); s = Math.min(s, y[i]); n = Math.max(n, y[i]); }
  return { x, y, w, e, s, n };
}
export const world = () => worldFile ??= Promise.all([load("data/map-world.json"), loadIf("data/map-lakes.json", { lakes: [] })]).then(([d, l]) => ({
  land: d.land.map(r => unwindSteps(r, d.unit)), borders: d.borders.map(r => unwindSteps(r, d.unit)), lakes: l.lakes.flatMap(q => q.map(r => unwindSteps(r, l.unit))) }));

/** The land of the neighbors of the United States, near the border. */
export const abroad = () => load("data/map-abroad.json").then(d => d.land.map(r => unwindSteps(r, d.unit)));

/** The finer coast, fetched only when a map is zoomed in. Layout: pipeline/geography.py. */
export const detail = () => detailFile ??= load("data/map-detail.bin", "bytes").then(buf => {
  const d = new DataView(buf), unit = 0.002, nLand = d.getUint32(0, true), nAll = nLand + d.getUint32(4, true);
  const out = { land: [], borders: [] };
  let p = 8;
  for (let k = 0; k < nAll; k++) {
    const n = d.getUint32(p, true), x = new Float32Array(n), y = new Float32Array(n);
    let a = d.getInt32(p + 4, true), b = d.getInt32(p + 8, true); p += 12;
    x[0] = a * unit; y[0] = b * unit;
    for (let i = 1; i < n; i++, p += 4) { a += d.getInt16(p, true); b += d.getInt16(p + 2, true); x[i] = a * unit; y[i] = b * unit; }
    (k < nLand ? out.land : out.borders).push(boxed(x, y));
  }
  return out;
});

const STEPS = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60];
const degree = (v, pos, neg) => `${+Math.abs(v).toFixed(4)}°${v === 0 || Math.abs(v) === 180 ? "" : v > 0 ? pos : neg}`;

export class ChartMap {
  /**
   * box: {w, s, e, n} to show first (w may be greater than e across the date line).
   * hooks: over(ctx, map) draws on top; under(ctx, map, {land, lakes}) draws between land and coast;
   *        hover(lat, lon, event), tap(lat, lon, event).
   * limit: most px per degree. ruler: draw a bar of km or miles, for maps of a few counties.
   */
  constructor(host, box, hooks = {}, { label = "Map", limit = 420, ruler = false } = {}) {
    this.host = host; this.hooks = hooks; this.limit = limit; this.home = box; this.ruler = ruler;
    this.base = el("canvas", { "aria-hidden": "true" });
    this.top = el("canvas", { "aria-hidden": "true" });
    this.grip = el("div", { class: "grip", tabindex: "0", role: "application", "aria-label": label + ". Arrow keys move, plus and minus zoom." });
    const key = (t, name, fn) => el("button", { class: "key", type: "button", "aria-label": name, title: name, onclick: fn }, t);
    host.classList.add("map");
    host.append(this.base, this.top, this.grip, el("div", { class: "zoom" },
      key("+", "Zoom in", () => this.zoom(1.7)), key("−", "Zoom out", () => this.zoom(1 / 1.7)), key("⤢", "Whole map", () => this.show(this.home, true))));
    this.geo = null; this.fine = null;
    world().then(g => { this.geo = g; this.draw(); });
    this.listen();
    keepDrawn(host, () => { this.k ? this.show(this.seen, false) : this.show(this.home, false); });
  }

  // --- projection ---------------------------------------------------------------------------
  get inner() {
    const wide = this.W > 620;
    return { l: wide ? (this.ruler ? 60 : 46) : 8, t: 8, r: 8, b: 26 };        // room for 37.05°N on local maps
  }
  x(lon) { let d = lon - this.lon; d -= 360 * Math.round(d / 360); return this.cx + d * this.k * this.c; }
  y(lat) { return this.cy + (this.lat - lat) * this.k; }
  /** For lines: the same as x() but continuous, given how far the line has been unwrapped. */
  xAt(lon, shift) { return this.cx + (lon + shift - this.lon) * this.k * this.c; }
  toLatLon(px, py) {
    const lon = this.lon + (px - this.cx) / (this.k * this.c);
    return [this.lat - (py - this.cy) / this.k, ((lon + 540) % 360 + 360) % 360 - 180];
  }

  show(box, animate) {
    this.W = this.host.clientWidth; this.H = this.host.clientHeight;
    if (!this.W || !this.H) return;
    const m = this.inner, iw = this.W - m.l - m.r, ih = this.H - m.t - m.b;
    let e = box.e; while (e <= box.w) e += 360;
    const lat = (box.s + box.n) / 2, lon = (box.w + e) / 2;
    this.c = Math.cos(Math.min(60, Math.abs(lat)) * Math.PI / 180);
    const k = Math.min(iw / ((e - box.w) * this.c), ih / (box.n - box.s));
    this.cx = m.l + iw / 2; this.cy = m.t + ih / 2;
    if (animate && this.k) return this.glide(lat, lon, k);
    Object.assign(this, { lat, lon, k });
    this.settle();
  }
  glide(lat, lon, k) {
    const a = { lat: this.lat, lon: this.lon, k: this.k }, t0 = performance.now();
    let d = lon - a.lon; d -= 360 * Math.round(d / 360);
    cancelAnimationFrame(this.gliding);
    const go = now => {
      const f = Math.min(1, (now - t0) / 380), s = f * f * (3 - 2 * f);
      this.lat = a.lat + (lat - a.lat) * s; this.lon = a.lon + d * s; this.k = a.k * Math.pow(k / a.k, s);
      if (f < 1) { this.draw(true); this.gliding = requestAnimationFrame(go); } else this.settle();
    };
    this.gliding = requestAnimationFrame(go);
  }
  /** Keep the view sensible, remember it, draw it properly. */
  settle() {
    const m = this.inner, iw = this.W - m.l - m.r, ih = this.H - m.t - m.b;
    this.k = Math.min(this.limit, Math.max(iw / (350 * this.c), this.k));
    const half = ih / 2 / this.k;
    this.lat = half >= 66 ? 5 : Math.min(72 - half, Math.max(-62 + half, this.lat));
    this.lon = ((this.lon + 540) % 360 + 360) % 360 - 180;
    const hw = iw / 2 / (this.k * this.c);
    this.seen = { w: this.lon - hw, e: this.lon + hw, s: this.lat - half, n: this.lat + half };
    if (this.k > 14 && !this.fine) detail().then(g => { this.fine = g; this.draw(); }).catch(() => {});
    this.draw();
    this.hooks.moved?.(this);
  }
  zoom(f, px = this.cx, py = this.cy) {
    const m = this.inner, floor = (this.W - m.l - m.r) / (350 * this.c);
    const k = Math.min(this.limit, Math.max(floor, this.k * f));
    const lon = this.lon + (px - this.cx) / this.c * (1 / this.k - 1 / k), lat = this.lat - (py - this.cy) * (1 / this.k - 1 / k);
    this.glide(lat, lon, k);
  }

  // --- pointer and keys ------------------------------------------------------------------------
  listen() {
    const g = this.grip, down = new Map();
    let moved = 0, pinch = 0, idle;
    const local = e => { const b = g.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const later = () => { clearTimeout(idle); idle = setTimeout(() => this.settle(), 110); };
    const spread = () => { const [a, b] = [...down.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    g.addEventListener("pointerdown", e => {
      down.set(e.pointerId, local(e)); moved = 0;
      if (down.size === 2) pinch = spread();
      if (e.pointerType === "mouse") g.setPointerCapture(e.pointerId);
    });
    g.addEventListener("pointermove", e => {
      const p = local(e), was = down.get(e.pointerId);
      if (!was) return this.hooks.hover?.(...this.toLatLon(...p), e, p);
      const dx = p[0] - was[0], dy = p[1] - was[1];
      moved += Math.abs(dx) + Math.abs(dy); down.set(e.pointerId, p);
      if (down.size === 2) {
        const s = spread(); this.k *= s / pinch; pinch = s;
      } else if (e.pointerType !== "mouse" || moved < 4) return;
      const share = down.size === 2 ? 0.5 : 1;
      this.lon -= dx * share / (this.k * this.c); this.lat += dy * share / this.k;
      this.draw(true); later();
    });
    const up = e => {
      const was = down.get(e.pointerId); down.delete(e.pointerId);
      if (was && moved < 6 && e.type === "pointerup" && !down.size) this.hooks.tap?.(...this.toLatLon(...local(e)), e, local(e));
    };
    for (const t of ["pointerup", "pointercancel"]) g.addEventListener(t, up);
    g.addEventListener("pointerleave", e => { if (!down.has(e.pointerId)) this.hooks.hover?.(null, null, e); });
    g.addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey && document.activeElement !== g) return;     // let the page scroll
      e.preventDefault();
      const [px, py] = local(e), f = Math.exp(-e.deltaY * 0.0016), k = Math.min(this.limit, this.k * f);
      this.lon += (px - this.cx) / this.c * (1 / this.k - 1 / k); this.lat -= (py - this.cy) * (1 / this.k - 1 / k);
      this.k = k; this.draw(true); later();
    }, { passive: false });
    g.addEventListener("keydown", e => {
      const s = 60 / this.k, go = { ArrowLeft: [0, -s], ArrowRight: [0, s], ArrowUp: [s, 0], ArrowDown: [-s, 0] }[e.key];
      if (go) { e.preventDefault(); this.glide(this.lat + go[0], this.lon + go[1] / this.c, this.k); }
      else if (e.key === "+" || e.key === "=") this.zoom(1.5);
      else if (e.key === "-") this.zoom(1 / 1.5);
      else if (e.key === "Enter") this.hooks.tap?.(this.lat, this.lon, e, [this.cx, this.cy]);
    });
  }

  // --- drawing ---------------------------------------------------------------------------------------
  path(lines, closed) {
    const p = new Path2D(), kx = this.k * this.c;
    const hw = this.W / 2 / kx + 1, hh = this.H / 2 / this.k + 1;
    for (const r of lines) {
      if (r.s > this.lat + hh || r.n < this.lat - hh) continue;
      for (const turn of [-360, 0, 360]) {
        if (r.w + turn > this.lon + hw || r.e + turn < this.lon - hw) continue;
        let px = this.xAt(r.x[0], turn), py = this.y(r.y[0]);
        p.moveTo(px, py);
        for (let i = 1; i < r.x.length; i++) {
          const x = this.cx + (r.x[i] + turn - this.lon) * kx, y = this.cy + (this.lat - r.y[i]) * this.k;
          if (Math.abs(x - px) + Math.abs(y - py) < 0.8) continue;
          p.lineTo(px = x, py = y);
        }
        if (closed) p.closePath();
      }
    }
    return p;
  }
  draw(quick) {
    if (!this.k) return;
    const [g, W, H] = fit(this.base), m = this.inner;
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.rect(m.l, m.t, W - m.l - m.r, H - m.t - m.b); g.clip();
    g.fillStyle = ink("water"); g.fillRect(0, 0, W, H);
    this.graticule(g, W, H, m);
    const src = this.k > 14 && this.fine && !quick ? this.fine : this.geo;
    if (src) {
      const land = this.path(src.land, true);
      g.lineJoin = "round";
      if (!quick) {
        // Waterlining: strokes of falling width, alternately line and water.
        const s = Math.min(1, 0.32 + this.k / 34);
        for (const [w, tone] of [[21, "line"], [19.2, "water"], [13, "line"], [11, "water"], [6, "line"], [3.6, "water"]]) {
          g.strokeStyle = ink(tone); g.lineWidth = w * s; g.stroke(land);
        }
      }
      g.fillStyle = ink("land"); g.fill(land);
      // Lakes, with the same lines inside their shores. An island in a lake is a second ring, so every other ring is land.
      const lakes = this.path(this.geo.lakes.filter(r => (r.e - r.w) * this.c * (r.n - r.s) * this.k * this.k > 110), true); g.fillStyle = ink("water"); g.fill(lakes, "evenodd");
      if (!quick) { const s = Math.min(1, 0.32 + this.k / 34) * 0.7; g.save(); g.clip(lakes, "evenodd"); for (const [w, tone] of [[13, "line"], [11, "water"], [6, "line"], [3.6, "water"]]) { g.strokeStyle = ink(tone); g.lineWidth = w * s; g.stroke(lakes); } g.restore(); }
      this.hooks.under?.(g, this, { land, lakes });
      g.strokeStyle = ink("land-edge", 0.75); g.lineWidth = 0.7; g.stroke(this.path(src.borders, false));
      g.strokeStyle = this.photo ? "rgba(255,255,255,0.8)" : ink("ink"); g.lineWidth = this.photo ? 1 : Math.min(1, 0.45 + this.k / 40); g.stroke(land); if (!this.photo) { g.strokeStyle = ink("ink", Math.min(0.85, 0.35 + this.k / 120)); g.lineWidth *= 0.8; } g.stroke(lakes);
    }
    g.restore();
    this.frame(g, W, H, m);
    this.paint();
  }
  graticule(g, W, H, m) {
    const kx = this.k * this.c, step = STEPS.find(s => s * kx > 74) ?? 60;
    this.step = step;
    g.strokeStyle = ink("hair"); g.lineWidth = 1; g.beginPath();
    const w = this.lon - (this.cx - m.l) / kx, e = this.lon + (W - m.r - this.cx) / kx;
    for (let v = Math.ceil(w / step) * step; v <= e; v += step) { const x = this.xAt(v, 0); g.moveTo(x, 0); g.lineTo(x, H); }
    const s = this.lat - (H - m.b - this.cy) / this.k, n = this.lat + (this.cy - m.t) / this.k;
    for (let v = Math.ceil(s / step) * step; v <= n; v += step) { g.moveTo(0, this.y(v)); g.lineTo(W, this.y(v)); }
    g.stroke();
    this.span = { w, e, s, n };
  }
  /** A thin frame with ticks at the round degrees, longer ones where the degrees are written. */
  frame(g, W, H, m) {
    const { w, e, s, n } = this.span, step = this.step, half = step / 2, ink1 = ink("ink"), r = W - m.r, b = H - m.b;
    g.font = `500 13px "Sofia Sans", sans-serif`; g.textBaseline = "middle"; g.strokeStyle = ink("ink", 0.8); g.lineWidth = 1.4; g.beginPath();
    for (let i = Math.ceil(w / half); i * half <= e; i++) { const x = this.xAt(i * half, 0), k = i % 2 ? 4 : 8; if (x > m.l + 1 && x < r - 1) { g.moveTo(x, m.t); g.lineTo(x, m.t + k); g.moveTo(x, b); g.lineTo(x, b - k); } }
    for (let i = Math.ceil(s / half); i * half <= n; i++) { const y = this.y(i * half), k = i % 2 ? 4 : 8; if (y > m.t + 1 && y < b - 1) { g.moveTo(m.l, y); g.lineTo(m.l + k, y); g.moveTo(r, y); g.lineTo(r - k, y); } }
    g.stroke(); g.strokeStyle = ink("ink", 0.45); g.lineWidth = 1; g.strokeRect(m.l + 0.5, m.t + 0.5, r - m.l - 1, b - m.t - 1);
    g.fillStyle = ink1; g.textAlign = "center";
    for (let v = Math.ceil(w / step) * step; v <= e; v += step) {
      const x = this.xAt(v, 0); if (x < m.l + 16 || x > r - 16) continue;
      g.fillText(degree(((v + 540) % 360 + 360) % 360 - 180, "E", "W"), x, b + 14);
    }
    if (m.l > 30) {
      g.textAlign = "right";
      for (let v = Math.ceil(s / step) * step; v <= n; v += step) if (this.y(v) > m.t + 10 && this.y(v) < b - 6) g.fillText(degree(v, "N", "S"), m.l - 7, this.y(v));
    }
  }
  /** A bar of a round length, bottom left. */
  drawRuler(g) {
    const m = this.inner, near = this.k > 24000, [one, unit] = near ? metric() ? [111195, "m"] : [111195 / 0.9144, "yd"] : metric() ? [111.195, "km"] : [69.093, "mi"], per = this.k / one, want = 120 / per;         // near: meters or yards
    const p = 10 ** Math.floor(Math.log10(want)), v = [5, 2, 1].find(q => q * p <= want) * p, w = v * per, x = m.l + 20, y = this.H - m.b - 22;
    g.fillStyle = ink("water", 0.82); g.fillRect(x - 8, y - 20, w + 16, 32);
    g.fillStyle = ink("ink"); for (let i = 0; i < 4; i++) { g.fillStyle = ink(i % 2 ? "water" : "ink"); g.fillRect(x + i * w / 4, y, w / 4, 5); }
    g.strokeStyle = g.fillStyle = ink("ink"); g.lineWidth = 1; g.strokeRect(x, y, w, 5);
    g.font = `600 13px "Sofia Sans", sans-serif`; g.textBaseline = "alphabetic"; g.textAlign = "center"; g.fillText(`${+v.toPrecision(2)} ${unit}`, x + w / 2, y - 5);
  }
  /** Redraw only what sits on top of the chart. */
  paint() {
    if (!this.k) return;
    const [g, W, H] = fit(this.top), m = this.inner;
    g.clearRect(0, 0, W, H);
    g.save(); g.beginPath(); g.rect(m.l + 6, m.t + 6, W - m.l - m.r - 12, H - m.t - m.b - 12); g.clip();
    this.hooks.over?.(g, this);
    g.restore();
    if (this.ruler) this.drawRuler(g);
  }
}

/**
 * A storm track, colored by intensity, with a thin halo so it reads on land and water.
 * lat, lon: degrees. cls(i): class of the segment that starts at point i.
 */
export function drawTrack(g, map, lat, lon, cls, { width = 2.4, upto = lat.length - 1, alpha = 1, halo = true } = {}) {
  const n = Math.floor(upto), f = upto - n;
  if (n < 1 && !f) return;
  const turn = 360 * Math.round((map.lon - lon[0]) / 360);
  const pts = [];
  let last = lon[0], add = turn;
  for (let i = 0; i <= Math.min(n + 1, lat.length - 1); i++) {
    if (lon[i] - last > 180) add -= 360; else if (lon[i] - last < -180) add += 360;
    last = lon[i];
    let x = map.xAt(lon[i], add), y = map.y(lat[i]);
    if (i === n + 1) { const p = pts[n]; x = p[0] + (x - p[0]) * f; y = p[1] + (y - p[1]) * f; if (!f) break; }
    pts.push([x, y]);
  }
  g.lineJoin = g.lineCap = "round";
  if (halo) {
    g.strokeStyle = ink("water", 0.85 * alpha); g.lineWidth = width + 2.4; g.beginPath();
    pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
  }
  g.globalAlpha = alpha;
  for (let i = 0; i < pts.length - 1;) {
    const c = cls(i); let j = i;
    g.beginPath(); g.moveTo(...pts[i]);
    while (j < pts.length - 1 && cls(j) === c) g.lineTo(...pts[++j]);
    g.strokeStyle = c; g.lineWidth = width; g.stroke();
    i = j;
  }
  g.globalAlpha = 1;
  return pts;
}
