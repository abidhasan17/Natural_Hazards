// Analyses of the American weather model HRRR (3 km, every hour) around an event, read straight from NOAA's open archive at Amazon, one field at a time.
// A file has 100 to 150 MB; its index says where each field begins, so only the fields that are shown are fetched, about 1 MB each.

import { grib } from "./grib.js";

const HOME = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/", HOUR = 36e5, K0 = 273.15, KT = 1 / 0.514444;
export const FIRST = Date.UTC(2014, 6, 30, 18);                      // the archive begins here; fields for thunderstorms came a little later
/** What can be shown. keys: names in the index; of: from the numbers of the file to ours. Winds in knots, heights in m, temperatures in °C. limits: fixed steps of color, or none. */
export const KINDS = {
  cape: { name: "Energy for updrafts", about: "CAPE of the mixed air of the lowest 90 hPa", unit: "J/kg", keys: ["CAPE:90-0 mb above ground"], limits: [250, 500, 1000, 2000, 3000, 4000] },
  cin: { name: "Energy that holds them down", about: "CIN of the same air", unit: "J/kg", keys: ["CIN:90-0 mb above ground"], of: a => -a, limits: [10, 25, 50, 100, 200] },
  srh1: { name: "Helicity, 0 to 1 km", about: "storm-relative helicity of the lowest kilometer", unit: "m\u00b2/s\u00b2", keys: ["HLCY:1000-0 m above ground"], limits: [50, 100, 200, 300, 400] },
  srh3: { name: "Helicity, 0 to 3 km", about: "storm-relative helicity of the lowest 3 km", unit: "m\u00b2/s\u00b2", keys: ["HLCY:3000-0 m above ground"], limits: [100, 200, 300, 400, 500] },
  shear: { name: "Wind shear, 0 to 6 km", about: "difference between the wind at the ground and at 6 km", wind: true, keys: ["VUCSH:0-6000 m above ground", "VVCSH:0-6000 m above ground"], of: (u, v) => Math.hypot(u, v) * KT },
  rain: { name: "Rain and hail, as radar would see it", about: "strongest reflectivity above each place", unit: "dBZ", keys: ["REFC:entire atmosphere"], limits: [10, 20, 30, 40, 50, 60] },
  warm: { name: "Temperature", about: "2 m above the ground", heat: true, keys: ["TMP:2 m above ground"], of: a => a - K0 },
  moist: { name: "Dewpoint", about: "2 m above the ground", heat: true, keys: ["DPT:2 m above ground"], of: a => a - K0 },
  wind: { name: "Wind", about: "10 m above the ground, on the average over a cell of 3 km", wind: true, keys: ["UGRD:10 m above ground", "VGRD:10 m above ground"], of: (u, v) => Math.hypot(u, v) * KT },
  gust: { name: "Gusts", about: "what the model takes for gusts at the ground", wind: true, keys: ["GUST:surface"], of: a => a * KT },
  pressure: { name: "Pressure at sea level", about: "", unit: "hPa", keys: ["MSLMA:mean sea level"], of: a => a / 100 },
};

const two = v => String(v).padStart(2, "0"), rest = ms => new Promise(go => setTimeout(go, ms));
export const fileOf = ms => { const d = new Date(ms); return `${HOME}hrrr.${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}/conus/hrrr.t${two(d.getUTCHours())}z.wrfsfcf00.grib2`; };
/** Text of an index -> Map from "CAPE:surface" to [first byte, last byte or null]. */
export function parseIndex(text) { const L = text.trim().split("\n").map(l => l.split(":")), out = new Map(); L.forEach((l, i) => { const k = `${l[3]}:${l[4]}`; if (!out.has(k)) out.set(k, [+l[1], i + 1 < L.length ? +L[i + 1][1] - 1 : null]); }); return out; }
async function get(url, range) { for (let n = 0; ; n++) { const r = await fetch(url, range ? { headers: { Range: `bytes=${range[0]}-${range[1] ?? ""}` } } : {}).catch(() => null); if (r?.ok) return r; if (r && [403, 404].includes(r.status)) return null; if (n === 2) throw new Error(r ? `the archive answered ${r.status}` : "no answer from the archive"); await rest(1200 * (n + 1)); } }

/** The last analysis at or before a moment, up to two hours earlier if one is missing: { at, url, index } or null. */
export async function analysis(ms) { for (let k = 0; k < 3; k++) { const at = Math.floor(ms / HOUR) * HOUR - k * HOUR; if (at < FIRST) return null; const r = await get(fileOf(at) + ".idx"); if (r) return { at, url: fileOf(at), index: parseIndex(await r.text()) }; } return null; }
export const has = (a, kind) => KINDS[kind].keys.every(k => a.index.has(k));
export const sizeOf = (a, kinds) => [...new Set(kinds.flatMap(k => KINDS[k].keys))].reduce((n, k) => { const r = a.index.get(k); return n + (r?.[1] ? r[1] - r[0] : 0); }, 0);
/** One kind as { grid, values }. */
export async function field(a, kind) {
  const K = KINDS[kind], parts = await Promise.all(K.keys.map(async k => grib(new Uint8Array(await (await get(a.url, a.index.get(k))).arrayBuffer())))), [p, q] = parts.map(g => g.values), of = K.of; if (of) for (let i = 0; i < p.length; i++) p[i] = q ? of(p[i], q[i]) : of(p[i]); return { kind, grid: parts[0].grid, values: p };
}

/** A window of a field around a place: cells of 3 km, row 0 in the south. wide, high: km. */
export function cut(f, lat, lon, wide, high) {
  const g = f.grid, [x, y] = g.to(lat, lon), nx = Math.round(wide / g.dx * 1000), ny = Math.round(high / g.dy * 1000), i0 = Math.round(x - nx / 2), j0 = Math.round(y - ny / 2), value = new Float32Array(nx * ny).fill(NaN);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = i0 + i, b = j0 + j; if (a >= 0 && a < g.nx && b >= 0 && b < g.ny) value[j * nx + i] = f.values[b * g.nx + a]; }
  return { nx, ny, i0, j0, cell: g.dx / 1000, value, /** position in the window, in cells from its southwest corner */ to: (a, o) => { const [u, v] = g.to(a, o); return [u - i0 + 0.5, v - j0 + 0.5]; }, from: (i, j) => g.from(i0 + i, j0 + j) };
}
/** Values of the cells within km of a place, and of the cell it lies in. keep(cell) may leave some out. */
export function near(f, lat, lon, km, keep) {
  const g = f.grid, [x, y] = g.to(lat, lon), r = km * 1000 / g.dx, out = []; for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) { if (i < 0 || j < 0 || i >= g.nx || j >= g.ny || (i - x) ** 2 + (j - y) ** 2 > r * r) continue; const k = j * g.nx + i; if (f.values[k] === f.values[k] && (!keep || keep(k))) out.push(f.values[k]); }
  const a = Math.round(x), b = Math.round(y), inside = a >= 0 && b >= 0 && a < g.nx && b < g.ny; out.sort((p, q) => p - q); const at = p => { const h = (out.length - 1) * p, l = Math.floor(h); return out[l] + (h - l) * ((out[l + 1] ?? out[l]) - out[l]); };
  return { here: inside ? f.values[b * g.nx + a] : NaN, n: out.length, middle: at(0.5), low: at(0.1), high: at(0.9), least: out[0], top: out.at(-1) };
}
