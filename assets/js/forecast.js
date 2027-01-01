// The forecast files: reading them, asking them about a place, and drawing them as a layer on a map.
// They are made by pipeline/forecast.py every six hours and lie on their own branch of the repository, so that the site itself does not grow.

const LIVE = "https://raw.githubusercontent.com/abidhasan17/Natural_Hazards/forecast/", SAMPLE = "data/forecast/";

/** What can be shown. classes: lower limits of the colors, from weak to strong. */
export const KINDS = {
  rain: { name: "Rain", layer: "rain", unit: "%", classes: [10, 20, 30, 40, 50, 60, 70, 80, 90], ramp: ["#0f3765", "#2a7bd6", "#a9d2fb"], what: "Chance of a tenth of an inch of rain or more in the day", step: "Chance of rain in the three hours" },
  water: { name: "How much rain", layer: "water", unit: "in", classes: [0.1, 0.25, 0.5, 1, 1.5, 2, 3, 5], ramp: ["#0f3765", "#2a7bd6", "#a9d2fb"], what: "Rain and melted snow in the day, mean of all forecasts", step: "Rain and melted snow in the three hours" },
  snow: { name: "Snow", layer: "snow", unit: "%", classes: [10, 20, 30, 40, 50, 60, 70, 80, 90], ramp: ["#37306e", "#7e6ce0", "#e3dcff"], what: "Chance of an inch of snow or more in the day", step: "Chance of a tenth of an inch of snow or more in the three hours" },
  depth: { name: "How much snow", layer: "depth", unit: "in", classes: [0.5, 1, 2, 4, 6, 8, 12, 18], ramp: ["#37306e", "#7e6ce0", "#e3dcff"], what: "New snow in the day, mean of all forecasts", step: "New snow in the three hours" },
  storm: { name: "Storms", layer: "storm", unit: "%", classes: [10, 20, 30, 40, 50, 60, 70, 80, 90], ramp: ["#5c2c0b", "#dd6a1f", "#ffd0a8"], what: "Chance of a heavy shower or thunderstorm within 25 miles in the day", step: "Chance of a heavy shower or thunderstorm within 25 miles in the three hours" },
  severe: { name: "Severe wind", layer: "severe", unit: "%", classes: [2, 5, 10, 15, 30, 45, 60], ramp: ["#5a1535", "#e0417f", "#ffd1e0"], what: "Chance of a gust of 58 mph or more, or of wind damage, within 25 miles in the day", step: "Chance of a gust of 58 mph or more, or of wind damage, within 25 miles in the three hours" },
  gust: { name: "Gusts", layer: "gust", unit: "mph", classes: [20, 30, 40, 50, 58, 70, 80], ramp: ["#45380a", "#c99516", "#fff0b8"], what: "Strongest gust to expect in the day", step: "Strongest gust to expect in the three hours" },
};
const INCH = new Set(["water", "depth"]);

async function unpack(url) {
  const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(`${r.status} ${url}`);
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

/** The newest forecast, or the example that is kept with the site as long as there is no other. */
export async function openForecast() {
  let off = false;                                                                 // no live forecast at all yet, or only no way to it now?
  for (const base of [LIVE, SAMPLE]) try { const r = await fetch(base + "forecast.json", { cache: "no-cache", signal: AbortSignal.timeout(8000) }); if (r.ok) { const F = new Forecast(base, await r.json()); F.off = off; return F; } off ||= base === LIVE && r.status === 404; } catch { /* try the next */ }
  return null;
}

export class Forecast {
  constructor(base, info) { this.base = base; this.info = info; this.files = new Map(); this.example = base === SAMPLE; this.made = new Date(info.made); this.days = info.days.map((d, i) => ({ ...d, i, from: new Date(d.from), to: new Date(d.to) })); this.start = new Date(info.steps.from); }
  file(name) { if (!this.files.has(name)) this.files.set(name, unpack(this.base + name).catch(e => { this.files.delete(name); throw e; })); return this.files.get(name); }
  /** A layer on its grid: {v, w, n, d, nx, ny, kind}, or null where there is none. at: {day} or {step}. */
  async layer(name, at, area = "mainland") {
    const I = this.info;
    if (at.step != null) { const q = I.steps.layers[name]; if (!q || area !== "mainland") return null; const [w, n, d, nx, ny] = I.fine, v = await this.file(q.file); return { v: v.subarray(at.step * nx * ny, (at.step + 1) * nx * ny), w, n, d, nx, ny, name }; }
    const close = area === "mainland" && at.day < I.near.n, q = close ? I.near : I.areas[area], k = q.layers.indexOf(name); if (k < 0) return null;
    const [w, n, d, nx, ny] = close ? I.fine : q.grid, v = await this.file(q.file), from = (at.day * q.layers.length + k) * nx * ny; return { v: v.subarray(from, from + nx * ny), w, n, d, nx, ny, name };
  }
  /** A byte as a number: percent, mph or inches. */
  value(name, b) { const r = this.info.root[name]; return r ? (b / r[0]) ** 2 / r[1] : b; }
  /** The value at a place, between the four points around it. Null outside the country. */
  at(L, lat, lon) {
    if (!L) return null; const x = (lon - L.w) / L.d, y = (L.n - lat) / L.d, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= L.nx - 1 || j >= L.ny - 1) return null; let sum = 0, weight = 0;
    for (const [a, b, q] of [[0, 0, (1 - x + i) * (1 - y + j)], [1, 0, (x - i) * (1 - y + j)], [0, 1, (1 - x + i) * (y - j)], [1, 1, (x - i) * (y - j)]]) { const v = L.v[(j + b) * L.nx + i + a]; if (v !== 255) { sum += v * q; weight += q; } }
    return weight > 0.2 ? this.value(L.name, sum / weight) : null;
  }
  /** Everything about one place: ten days and the steps of three hours. */
  async place(lat, lon) {
    const area = areaOf(lat, lon), names = ["rain", "heavy", "water", "snow", "depth", "storm", "severe", "turning", "gust", "high"], one = async (n, at) => this.at(await this.layer(n, at, area), lat, lon);
    const days = await Promise.all(this.days.map(async d => ({ ...d, ...Object.fromEntries(await Promise.all(names.map(async n => [n, await one(n, { day: d.i })]))) })));
    const steps = area !== "mainland" ? [] : await Promise.all(Array.from({ length: this.info.steps.n }, async (_, i) => ({ i, from: new Date(+this.start + i * this.info.steps.hours * 36e5), to: new Date(+this.start + (i + 1) * this.info.steps.hours * 36e5), ...Object.fromEntries(await Promise.all(["rain", "water", "snow", "depth", "storm", "severe", "gust", "high"].map(async n => [n, await one(n, { step: i })]))) })));
    return days[0].rain == null ? null : { area, days, steps };
  }
}
export const areaOf = (lat, lon) => lat > 50.5 ? "alaska" : lon < -150 ? "hawaii" : lat < 20 ? "puerto-rico" : "mainland";

/** The colors of a kind, one for each class. */
export function colors(K) {
  const [a, b, c] = K.ramp.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))), n = K.classes.length, mix = (p, q, f) => p.map((v, i) => Math.round(v + (q[i] - v) * f));
  return K.classes.map((_, i) => { const t = i / (n - 1) * 2; return t <= 1 ? mix(a, b, t) : mix(b, c, t - 1); });
}
/** A layer as a picture with sharp borders between its classes: every point of the grid becomes S x S dots, read between the points. */
export function paint(F, L, K, S = 4) {
  const W = (L.nx - 1) * S, H = (L.ny - 1) * S, c = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = c.getContext("2d"), img = g.createImageData(W, H), px = new Uint32Array(img.data.buffer), { v, nx } = L;
  // limits as bytes of the file, so that each dot needs one look into a table
  const table = new Uint32Array(256), rgb = colors(K); for (let b = 0; b < 255; b++) { const x = F.value(L.name, b); let k = -1; while (k + 1 < K.classes.length && x >= K.classes[k + 1]) k++; if (k >= 0) { const [r, h, l] = rgb[k]; table[b] = (225 << 24 | l << 16 | h << 8 | r) >>> 0; } }
  const f = Float32Array.from({ length: S }, (_, i) => (i + 0.5) / S);
  for (let j = 0; j < L.ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const p = j * nx + i, a = v[p], b = v[p + 1], d = v[p + nx], e = v[p + nx + 1]; if (a === 255 && b === 255 && d === 255 && e === 255) continue;
    const out = (a === 255) + (b === 255) + (d === 255) + (e === 255); if (!a && !b && !d && !e) continue;
    for (let y = 0; y < S; y++) { const fy = f[y], row = (j * S + y) * W + i * S;
      for (let x = 0; x < S; x++) { const fx = f[x]; let q;
        if (!out) q = (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy;
        else { const near = fy < 0.5 ? (fx < 0.5 ? a : b) : fx < 0.5 ? d : e; if (near === 255) continue; let sum = 0, w = 0; for (const [u, z] of [[a, (1 - fx) * (1 - fy)], [b, fx * (1 - fy)], [d, (1 - fx) * fy], [e, fx * fy]]) if (u !== 255) { sum += u * z; w += z; } q = sum / w; }
        px[row + x] = table[Math.round(q)]; } }
  }
  g.putImageData(img, 0, 0); return { picture: c, w: L.w, n: L.n, e: L.w + (L.nx - 1) * L.d, s: L.n - (L.ny - 1) * L.d };
}
/** Draw it under the borders of a map, on the land of the United States only. away: the land of the neighbors. */
export function lay(g, map, P, { land, lakes }, away) {
  if (!P) return; const x0 = map.x(P.w), x1 = map.x(P.e), y0 = map.y(P.n), y1 = map.y(P.s); const dry = new Path2D(); dry.rect(0, 0, map.W, map.H); dry.addPath(lakes); const home = new Path2D(); home.rect(0, 0, map.W, map.H); home.addPath(map.path(away, true)); g.save(); g.clip(land); g.clip(dry, "evenodd"); g.clip(home, "evenodd"); g.imageSmoothingEnabled = true; g.drawImage(P.picture, x0, y0, x1 - x0, y1 - y0); g.restore();
}
export const isInch = name => INCH.has(name);
