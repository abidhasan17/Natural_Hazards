// Access to the tornado records of the United States and Canada. Their files hold one number per tornado and column;
// they are unpacked once into typed arrays, because every chart walks through all 74,000 of them.

import { load, loadIf, strong, efName, efToken, EF_FROM, el, far, across, count, tip, windMph, state } from "./state.js";

const EPOCH = Date.UTC(1950, 0, 1);
export const DAY = 1440, NOON = 720;                                       // minutes; a tornado day runs from 12 to 12 UTC
export const dateOf = minute => new Date(EPOCH + minute * 60000);
export const minuteOf = date => Math.round((date - EPOCH) / 60000);

/**
 * The two records. What differs between them is kept here, so that the pages can be the same.
 * many and one: how links to days and years and to single tornadoes begin. from: ratings are EF from this minute, F before.
 */
const LANDS = {
  us: { key: "us", many: "tornadoes", one: "tornado", file: "data/tornadoes.json", years: "data/tornado/", losses: "data/tornado-losses.json", name: "the United States", where: "in the United States", unit: "mph", from: EF_FROM, box: { w: -125.2, e: -66.4, s: 23.6, n: 49.8 }, area: "State", all: "All states" },
  ca: { key: "ca", many: "canada-tornadoes", one: "canada-tornado", file: "data/canada-tornadoes.json", years: "data/canada-tornado/", losses: "data/canada-tornado-losses.json", name: "Canada", where: "in Canada", unit: "kmh", from: Math.round((Date.UTC(2013, 3, 1) - EPOCH) / 60000), box: { w: -126, e: -58, s: 41.4, n: 56.6 }, area: "Province", all: "All provinces" },
};
const lists = {};
export function allTornadoes(land = "us") {
  return lists[land] ??= Promise.all([load(LANDS[land].file), land === "us" ? loadIf("data/tornado-days.json", {}) : null]).then(([d, days]) => {
    const n = d.n, ca = land === "ca", T = { n, land: LANDS[land], through: d.through, states: d.states, area: d.area ?? [], died: d.died ?? null, id: d.id, gap: d.gap ?? null, days: days ?? d.days };
    const sum = Int32Array.from(d.t); for (let i = 1; i < n; i++) sum[i] += sum[i - 1];
    T.t = sum;
    T.a = Float32Array.from(d.a, v => v / 1000); T.o = Float32Array.from(d.o, v => v / 1000);
    T.b = Float32Array.from(d.a, (v, i) => (v + d.da[i]) / 1000); T.p = Float32Array.from(d.o, (v, i) => (v + d.do[i]) / 1000);
    T.r = Int8Array.from({ length: n }, (_, i) => d.r.charCodeAt(i) === 117 ? -1 : d.r.charCodeAt(i) - 48);
    T.s = Uint8Array.from(d.s); T.also = new Map(d.also.map(([i, ...s]) => [i, s]));
    const sparse = (v, by) => { const a = new Float64Array(n); if (v) for (let j = 0; j < v.length; j += 2) a[v[j]] = v[j + 1] * by; return a; };
    T.dead = sparse(d.dead, 1); T.hurt = sparse(d.hurt, 1); T.dur = sparse(d.dur, 1); T.usd = sparse(ca ? d.cad : d.usd, 1000);      // each country's own dollars
    if (ca) {                                                                // meters and km/h on file; miles, yards and mph inside, as for the other record
      T.w = Float32Array.from(d.w, v => v / 0.9144); T.l = Float32Array.from(d.l, v => v / 1609.344); T.mph = sparse(d.kmh, 1 / 1.609344);
      T.name = new Map(d.name.map((v, i) => [i, `${v}, ${[T.s[i], ...(T.also.get(i) ?? [])].map(k => d.states[k]).join(" and ")}`])); T.fips = new Uint32Array(n); T.guess = new Set();
    } else {
      T.w = Uint16Array.from(d.w); T.l = Float32Array.from(d.l, v => v / 10); T.mph = sparse(d.mph, 1);
      T.name = new Map(Object.entries(d.name).map(([i, v]) => [+i, v])); T.fips = Uint32Array.from(d.c, (c, i) => d.fips[d.s[i]] * 1000 + c); T.guess = new Set(d.guess);
    }
    T.sharp = d.sharp ? Uint8Array.from(d.sharp, Number) : new Uint8Array(n).fill(1);                                                    // 0: only the day is known, not the time
    T.plain = new Set(d.plain ?? []);                                                                                                    // EF0 by default: it damaged nothing that could be rated
    T.search = new Set(d.search ?? []);                                                                                                  // found by the project's own search in satellite pictures and along storm tracks, not by a report
    T.y = Uint16Array.from(sum, t => dateOf(t).getUTCFullYear());
    T.first = T.y[0]; T.last = T.y[n - 1];
    T.from = new Map(); for (let i = n - 1; i >= 0; i--) T.from.set(T.y[i], i);     // first tornado of each year
    T.at = new Map(d.id.map((id, i) => [slugOf(id), i]));
    return T;
  });
}
/** Event number of NOAA Storm Events or of the Northern Tornadoes Project, or year and number in the list for the others. */
const slugOf = id => id > 0 ? String(id) : `${Math.floor(-id / 1e6)}n${-id % 1e6}`;
export const slug = (T, i) => `${T.land.one}-${slugOf(T.id[i])}`;
export const idOf = (T, i) => slugOf(T.id[i]);
export const yearFile = (T, y) => load(`${T.land.years}${y}.json`);
/** Rating as it was given: F before the change of scale, EF after it. */
export const rated = (T, i) => efName(T.r[i], T.t[i], T.land.from);
/** [first, end) of a year in the list. */
export const range = (T, y) => { const a = T.from.get(y); if (a == null) return [0, 0]; let k = y + 1; while (k <= T.last && !T.from.has(k)) k++; return [a, T.from.get(k) ?? T.n]; };
export const inState = (T, i, s) => s < 0 || T.s[i] === s || (T.also.get(i)?.includes(s) ?? false);
export const dayOf = minute => Math.floor((minute - NOON) / DAY);
export const dayStamp = day => dateOf(day * DAY + NOON).toISOString().slice(0, 10).replaceAll("-", "");
export const daySlug = (T, day) => `${T.land.many}-${dayStamp(day)}`;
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
  const d = dateOf(T.t[i]), what = [rated(T, i), T.l[i] ? far(T.l[i]) + " long" : null, T.w[i] ? across(T.w[i]) + " wide" : null].filter(Boolean).join(", ");
  tip(e, strong(title), what, d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }) + (T.sharp[i] ? `, ${d.toISOString().slice(11, 16)} UTC` : ""),
    ...(T.dead[i] ? [`${count(T.dead[i])} ${T.dead[i] === 1 ? "death" : "deaths"}`] : []));
}

/** Small filled label with the rating. */
export const badge = (T, i) => { const r = T.r[i]; return el("span", { class: "pill", style: { background: `var(--${efToken(r)})`, color: r < 0 || r === 1 || r === 2 ? "#15181b" : r === 5 ? "light-dark(#fff, #15181b)" : "#fff" } }, r < 0 ? "?" : rated(T, i)); };

/** 1 for each tornado that touched down between sunset and sunrise, where the time is known. Low-precision solar position, good to a minute or two. */
export function darkness(T) {
  if (T.dark) return T.dark;
  const q = Math.PI / 180, out = new Uint8Array(T.n);
  for (let i = 0; i < T.n; i++) {
    if (!T.sharp[i]) continue;
    const d = T.t[i] / DAY - 18262.5, g = (357.529 + 0.98560028 * d) * q, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * q, e = 23.439 * q;      // days from noon, 1 January 2000
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), hour = ((18.697374558 + 24.06570982441908 * d) * 15 + T.o[i]) * q - Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    if (Math.sin(T.a[i] * q) * Math.sin(dec) + Math.cos(T.a[i] * q) * Math.cos(dec) * Math.cos(hour) < Math.sin(-0.833 * q)) out[i] = 1;
  }
  return T.dark = out;
}
export { windMph, state };
