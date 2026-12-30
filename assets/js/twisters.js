// Access to the tornado record. data/tornadoes.json holds one number per tornado and column;
// it is unpacked once into typed arrays, because every chart walks through all 74,000 of them.

import { load, strong, efName, efToken, el, far, across, count, tip, windMph, state } from "./state.js";

const EPOCH = Date.UTC(1950, 0, 1);
export const DAY = 1440, NOON = 720;                                       // minutes; a tornado day runs from 12 to 12 UTC
export const dateOf = minute => new Date(EPOCH + minute * 60000);
export const minuteOf = date => Math.round((date - EPOCH) / 60000);

let list;
export function allTornadoes() {
  return list ??= load("data/tornadoes.json").then(d => {
    const n = d.n, T = { n, through: d.through, states: d.states, area: d.area ?? [], died: d.died ?? null, id: d.id, name: new Map(Object.entries(d.name).map(([i, v]) => [+i, v])) };
    const sum = Int32Array.from(d.t); for (let i = 1; i < n; i++) sum[i] += sum[i - 1];
    T.t = sum;
    T.a = Float32Array.from(d.a, v => v / 1000); T.o = Float32Array.from(d.o, v => v / 1000);
    T.b = Float32Array.from(d.a, (v, i) => (v + d.da[i]) / 1000); T.p = Float32Array.from(d.o, (v, i) => (v + d.do[i]) / 1000);
    T.r = Int8Array.from({ length: n }, (_, i) => d.r.charCodeAt(i) === 117 ? -1 : d.r.charCodeAt(i) - 48);
    T.s = Uint8Array.from(d.s); T.c = Uint16Array.from(d.c); T.fips = Uint32Array.from(d.c, (c, i) => d.fips[d.s[i]] * 1000 + c); T.w = Uint16Array.from(d.w); T.l = Float32Array.from(d.l, v => v / 10);
    for (const [k, by] of [["dur", 1], ["dead", 1], ["hurt", 1], ["usd", 1000], ["mph", 1]]) { const a = T[k] = new Float64Array(n), v = d[k]; for (let j = 0; j < v.length; j += 2) a[v[j]] = v[j + 1] * by; }
    T.guess = new Set(d.guess); T.also = new Map(d.also.map(([i, ...s]) => [i, s]));
    T.y = Uint16Array.from(sum, t => dateOf(t).getUTCFullYear());
    T.first = T.y[0]; T.last = T.y[n - 1];
    T.from = new Map(); for (let i = n - 1; i >= 0; i--) T.from.set(T.y[i], i);     // first tornado of each year
    T.at = new Map(d.id.map((id, i) => [slugOf(id), i]));
    return T;
  });
}
/** Event number of NOAA Storm Events, or year and SPC number for the few tornadoes only that list has. */
const slugOf = id => id > 0 ? String(id) : `${Math.floor(-id / 1e6)}n${-id % 1e6}`;
export const slug = (T, i) => "tornado-" + slugOf(T.id[i]);
export const yearFile = y => load(`data/tornado/${y}.json`);
/** [first, end) of a year in the list. */
export const range = (T, y) => [T.from.get(y) ?? 0, T.from.get(y + 1) ?? (y === T.last ? T.n : T.from.get(y) ?? 0)];
export const inState = (T, i, s) => s < 0 || T.s[i] === s || (T.also.get(i)?.includes(s) ?? false);
export const dayOf = minute => Math.floor((minute - NOON) / DAY);
export const daySlug = day => "tornadoes-" + dateOf(day * DAY + NOON).toISOString().slice(0, 10).replaceAll("-", "");
export const dayDate = day => dateOf(day * DAY + NOON);

const county = { ready: null };
/** County names by FIPS number, for titles. Same file as the county lines on local maps. */
export const counties = () => county.ready ??= load("data/map-counties.json").then(d => new Map(d.names.map(([f, n, a, o]) => [f, [n, a, o]])));
/** County with the word its state uses. */
export function countyName(fips, name) {
  const s = Math.floor(fips / 1000), c = fips % 1000;
  return s === 22 ? name + " Parish" : s === 2 || s === 11 || s === 72 || (s === 51 && c >= 500) || name.endsWith("City") ? name : name + " County";
}

/** "Joplin, Missouri", or the county when the tornado has no common name. */
export const placeName = (T, i, names) => { const c = names?.get(T.fips[i]); return T.name.get(i) ?? (c ? countyName(T.fips[i], c[0]) + ", " : "") + T.states[T.s[i]]; };

/** Hover box used on every tornado map. */
export function tornadoTip(e, T, i, title) {
  const d = dateOf(T.t[i]), what = [efName(T.r[i], T.t[i]), T.l[i] ? far(T.l[i]) + " long" : null, T.w[i] ? across(T.w[i]) + " wide" : null].filter(Boolean).join(", ");
  tip(e, strong(title), what, d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }) + `, ${d.toISOString().slice(11, 16)} UTC`,
    ...(T.dead[i] ? [`${count(T.dead[i])} ${T.dead[i] === 1 ? "death" : "deaths"}`] : []));
}

/** Small filled label with the rating. */
export const badge = (r, minute) => el("span", { class: "pill", style: { background: `var(--${efToken(r)})`, color: r < 0 || r === 1 || r === 2 ? "#15181b" : r === 5 ? "light-dark(#fff, #15181b)" : "#fff" } }, r < 0 ? "?" : (efName(r, minute)));

/** 1 for each tornado that touched down between sunset and sunrise. Low-precision solar position, good to a minute or two. */
export function darkness(T) {
  if (T.dark) return T.dark;
  const q = Math.PI / 180, out = new Uint8Array(T.n);
  for (let i = 0; i < T.n; i++) {
    const d = T.t[i] / DAY - 18262.5, g = (357.529 + 0.98560028 * d) * q, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * q, e = 23.439 * q;      // days from noon, 1 January 2000
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), hour = ((18.697374558 + 24.06570982441908 * d) * 15 + T.o[i]) * q - Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    if (Math.sin(T.a[i] * q) * Math.sin(dec) + Math.cos(T.a[i] * q) * Math.cos(dec) * Math.cos(hour) < Math.sin(-0.833 * q)) out[i] = 1;
  }
  return T.dark = out;
}
export { windMph, state };
