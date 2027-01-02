// Observations around an event, fetched when somebody asks for them: airports and weather balloons, from the archive of Iowa State University
// (Iowa Environmental Mesonet), which answers browsers from any page. Nothing here is stored on this site except the lists of places.

import { distance } from "./query.js";

const IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/", iso = ms => new Date(ms).toISOString().slice(0, 16) + "Z", num = t => t === "" || t === "M" || t === "T" || t == null ? null : Number.isFinite(+t) ? +t : null;
const time = t => Date.parse(t.replace(" ", "T").slice(0, 16) + "Z"), rest = ms => new Promise(go => setTimeout(go, ms));
/** Text of an answer. The archive sometimes asks to come back later; then once more, after a moment. */
async function ask(path, params) {
  const u = IOWA + path + "?" + params; for (let n = 0; ; n++) { const r = await fetch(u).catch(() => null); if (r?.ok) return { text: await r.text(), url: u }; if (n === 2 || (r && r.status !== 503 && r.status !== 429)) throw new Error(r ? `the archive answered ${r.status}` : "no answer from the archive"); await rest(1500 * (n + 1)); }
}
const table = text => { const [head, ...L] = text.trim().split("\n").filter(l => l && !l.startsWith("#")), keys = head.split(","); return L.map(l => { const v = l.split(","); return Object.fromEntries(keys.map((k, i) => [k, v[i] ?? ""])); }); };
const ends = (d, a, o) => ({ km: distance(a, o, d.lat, d.lon), ...d });

/** Places of a list near a point, nearest first. kind: "airports" or "balloons". */
export async function near(kind, lat, lon, year, km, most) {
  const { load } = await import("../state.js"), d = await load(`data/${kind}.json`), k = d.columns.indexOf("lat"), f = d.columns.indexOf("first year"); return d.rows.filter(r => Math.abs(r[k] - lat) < km / 110 && r[f] <= year && r[f + 1] >= year - 1).map(r => ends({ id: r[0], name: r[1], state: k > 2 ? r[2] : "", lat: r[k], lon: r[k + 1] }, lat, lon)).filter(r => r.km <= km).sort((a, b) => a.km - b.km).slice(0, most);
}

/** Coded reports of several airports: routine ones and those in between. Temperatures in °C, wind in knots, pressure in hPa, rain in mm. */
export async function reports(ids, from, to) {
  const p = new URLSearchParams({ sts: iso(from), ets: iso(to), tz: "Etc/UTC", format: "onlycomma", latlon: "no", missing: "empty", trace: "0.0001" }); for (const i of ids) p.append("station", i); for (const c of ["tmpf", "dwpf", "drct", "sknt", "gust", "alti", "p01i", "wxcodes", "peak_wind_gust", "peak_wind_drct", "peak_wind_time"]) p.append("data", c); for (const t of [3, 4]) p.append("report_type", t);
  const { text, url } = await ask("asos.py", p), by = new Map(); for (const r of table(text)) { const C = f => f == null ? null : (f - 32) / 1.8; if (!by.has(r.station)) by.set(r.station, []); by.get(r.station).push({ at: time(r.valid), t: C(num(r.tmpf)), d: C(num(r.dwpf)), deg: num(r.drct), kt: num(r.sknt), gust: num(r.gust), p: num(r.alti) == null ? null : num(r.alti) * 33.8639, rain: null, hourRain: num(r.p01i) == null ? null : num(r.p01i) * 25.4, code: r.wxcodes, peak: num(r.peak_wind_gust) == null ? null : { at: time(r.peak_wind_time), kt: num(r.peak_wind_gust), deg: num(r.peak_wind_drct) } }); }
  return { by, url };
}
/** One-minute data of one airport. The pressure is that of the station, not reduced to the sea. */
export async function minutes(id, from, to) {
  const { text, url } = await ask("asos1min.py", new URLSearchParams({ station: id, vars: "tmpf,dwpf,sknt,drct,gust_sknt,gust_drct,pres1,precip", sts: iso(from), ets: iso(to), sample: "1min", what: "view", delim: "comma", tz: "UTC" })), C = f => f == null ? null : (f - 32) / 1.8;
  return { url, rows: table(text).map(r => ({ at: time(r["valid(UTC)"]), t: C(num(r.tmpf)), d: C(num(r.dwpf)), deg: num(r.drct), kt: num(r.sknt), gust: num(r.gust_sknt), gdeg: num(r.gust_drct), p: num(r.pres1) == null ? null : num(r.pres1) * 33.8639, rain: num(r.precip) == null ? null : num(r.precip) * 25.4 })).filter(r => r.at === r.at) };
}
/** Soundings of one balloon station: [{ at, levels }], levels as thermo.js wants them. */
export async function balloon(id, from, to) {
  const { text, url } = await ask("raob.py", new URLSearchParams({ station: id, sts: iso(from), ets: iso(to) })), by = new Map();
  for (const r of table(text)) { const at = time(r.validUTC), kt = num(r.speed_kts), a = num(r.drct), on = kt != null && a != null; if (!by.has(at)) by.set(at, []); by.get(at).push({ p: num(r.pressure_mb), z: num(r.height_m), t: num(r.tmpc), d: num(r.dwpc), u: on ? -kt * 0.514444 * Math.sin(a * Math.PI / 180) : null, v: on ? -kt * 0.514444 * Math.cos(a * Math.PI / 180) : null, deg: a, kt, ground: r.levelcode === "9" }); }
  return { url, soundings: [...by].map(([at, levels]) => ({ id, at, levels })).sort((a, b) => a.at - b.at) };
}

/**
 * Does cold air of a storm come in? The largest fall of temperature within 20 minutes, if it is 4 °C or more, with the strongest gust within
 * 15 minutes of its begin. Of stretches with nearly the same fall the shortest counts, so the begin is that of the front. That is what a gust
 * front or a downdraft does to a station. rows: one-minute data or reports, in order.
 */
export function coldAir(rows) {
  const s = rows.filter(r => r.t != null); let best = null; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j].at - s[i].at <= 20 * 6e4; j++) { const fall = s[i].t - s[j].t, worth = fall - 0.05 * (s[j].at - s[i].at) / 6e4; if (fall >= 4 && (!best || worth > best.worth)) best = { fall, worth, from: s[i], to: s[j] }; }
  if (!best) return null; const g = rows.filter(r => Math.abs(r.at - best.from.at) <= 15 * 6e4 && (r.gust ?? r.kt) != null).reduce((a, r) => !a || (r.gust ?? r.kt) > (a.gust ?? a.kt) ? r : a, null), P = r => rows.filter(q => q.p != null && Math.abs(q.at - r.at) <= 6e5).sort((a, b) => Math.abs(a.at - r.at) - Math.abs(b.at - r.at))[0]?.p ?? null, a = P(best.from), b = P(best.to); return { ...best, gust: g, rise: a != null && b != null ? b - a : null };
}
