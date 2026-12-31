// Every hazard whose record is a list of events: reading the file, and dots on a chart.
// What makes one hazard differ from another is in hazards/*.js.

import { load, el, ink, tip, strong, day } from "./state.js";

const EPOCH = Date.UTC(1900, 0, 1), DAY = 864e5, MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const dateAt = m => new Date(EPOCH + m * 60000);
export const minuteAt = d => (d - EPOCH) / 60000;
export const COUNTRY = { w: -125.2, e: -66.4, s: 23.6, n: 49.8 }, WORLD = { w: -30, e: 329, s: -58, n: 72 };

/** Hazards by the word their addresses begin with: floods, floods-2011 and flood-204934 all lead to one file. */
const WORDS = { "storm-winds": "winds", wind: "winds", floods: "floods", flood: "floods", "world-floods": "worldfloods", "world-flood": "worldfloods", "winter-storms": "winter", snow: "winter", wildfires: "fires", fire: "fires", earthquakes: "quakes", quake: "quakes", tsunamis: "tsunamis", tsunami: "tsunamis", eruptions: "eruptions", eruption: "eruptions" };
export async function hazardOf(name) {
  const word = Object.keys(WORDS).filter(w => name === w || name.startsWith(w + "-")).sort((a, b) => b.length - a.length)[0], H = (await import(`./hazards/${WORDS[word]}.js`)).default;
  return { H, rest: name.slice(word.length + 1), single: word === H.one };
}

const kept = new Map();
/** Columns of data/<path>.json, one entry per event in order of time. */
export function openRecord(H) {
  if (!kept.has(H.path)) kept.set(H.path, load(`data/${H.path}.json`).then(J => {
    const n = J.n, R = { ...J, H, t: new Float64Array(n), y: new Int16Array(n), k: new Int8Array(n), at: new Map(), from: new Map() }; let m = 0;
    for (let i = 0; i < n; i++) {
      R.t[i] = m += J.t[i]; R.k[i] = J.k[i] === "u" ? -1 : +J.k[i]; R.at.set(String(J.id[i]), i);
      R.y[i] = dateAt(m + (H.shift ?? 0) * 1440).getUTCFullYear(); if (!R.from.has(R.y[i])) R.from.set(R.y[i], i);
    }
    for (const c of ["dur", "dead", "hurt", "usd", "ins"]) { const v = new Float64Array(n); for (const [i, x] of J[c] ?? []) v[i] = x; R[c] = v; }
    R.a = J.a.map(v => v == null ? null : v / 1000); R.o = J.o.map(v => v == null ? null : v / 1000);
    R.also = new Map(J.also.map(([i, ...q]) => [i, q])); R.first = R.y[0]; R.last = R.y[n - 1];
    R.end = i => R.t[i] + R.dur[i]; R.date = i => dateAt(R.t[i]); R.in = (i, s) => s < 0 || R.s[i] === s || (R.also.get(i)?.includes(s) ?? false);
    R.loose = new Map(J.loose ?? []);                                  // 1: only the month is known, 2: only the year
    R.when = (i, year = true) => { const d = R.date(i), q = R.loose.get(i); return q === 2 ? String(d.getUTCFullYear()) : q === 1 ? MONTH[d.getUTCMonth()] + (year ? ` ${d.getUTCFullYear()}` : "") : day(d, year); };
    R.title = i => R.name[i] || H.title?.(R, i) || R.when(i); R.href = i => `#${H.one}-${R.id[i]}`;
    R.year = y => { const out = []; for (let i = R.from.get(y) ?? n; i < n && R.y[i] === y; i++) out.push(i); return out; };
    return R;
  }).catch(e => { kept.delete(H.path); throw e; }));
  return kept.get(H.path);
}
/** The longer entry of one event: texts, tables. */
export const shelfOf = (R, y) => R.pages === "all" ? "all" : R.pages === "decade" ? `${Math.floor(y / 10) * 10}s` : y;
export const pageOf = (R, i) => load(`data/${R.H.path}/${shelfOf(R, R.date(i).getUTCFullYear())}.json`).then(f => f[R.id[i]] ?? {}).catch(() => ({}));

export const tokenOf = (H, k) => k < 0 ? "td" : H.classes[k].token;
/** Days an event lasted, as text: "4 July 2025" or "4 to 7 July 2025". */
export function span(R, i) {
  if (R.loose.has(i)) return R.when(i);
  const a = R.date(i), b = new Date(Math.max(+a, +dateAt(R.end(i)) - 6e4)); if (b - a < DAY && a.getUTCDate() === b.getUTCDate()) return day(a);
  return a.getUTCFullYear() !== b.getUTCFullYear() ? `${day(a)} to ${day(b)}` : a.getUTCMonth() !== b.getUTCMonth() ? `${day(a, false)} to ${day(b)}` : `${a.getUTCDate()} to ${day(b)}`;
}
export const badge = (H, k, mark) => { const c = H.classes[k]; return el("span", { class: "pill", style: { background: `var(--${tokenOf(H, k)})`, color: textOn(tokenOf(H, k)) } }, mark ?? c?.short ?? "?"); };
export const textOn = t => ["td", "c1", "c2", "land-edge"].includes(t) ? "#15181b" : t === "c5" ? "light-dark(#fff, #15181b)" : "#fff";

/** Color key: one swatch for each class. */
export function classKey(H) {
  return el("ul", { class: "swatches", "aria-label": "Color key" }, H.classes.map(c => el("li", {}, el("i", { style: { background: `var(--${c.token})` } }), c.name)));
}

/** Events as dots, the weakest first. */
export function drawDots(g, m, R, list, { alpha = 0.9, grow = 0 } = {}) {
  const s = m.seen, wide = s.e - s.w;
  for (const i of [...list].sort((a, b) => R.k[a] - R.k[b])) {
    if (R.a[i] == null || R.a[i] < s.s || R.a[i] > s.n) continue; const x = m.x(R.o[i]); if (wide < 340 && (x < -9 || x > m.W + 9)) continue;
    g.beginPath(); g.arc(x, m.y(R.a[i]), R.H.dot(R, i) + grow, 0, 7); g.fillStyle = ink(tokenOf(R.H, R.k[i]), alpha); g.fill(); g.lineWidth = grow ? 2 : 0.8; g.strokeStyle = grow ? ink("magenta") : ink("ink", 0.55 * alpha); g.stroke();
  }
}
export function nearestDot(m, R, list, [px, py], reach = 12) {
  let best = -1, near = reach; for (const i of list) { if (R.a[i] == null) continue; const d = Math.hypot(m.x(R.o[i]) - px, m.y(R.a[i]) - py) - R.H.dot(R, i) * 0.7; if (d < near) { near = d; best = i; } } return best;
}
export const dotTip = (e, R, i) => tip(e, strong(R.title(i)), span(R, i), ...R.H.tip(R, i).filter(Boolean));
/** Room around a set of events, never tighter than `least` degrees. */
export function around(R, list, least = 2) {
  let w = 999, e = -999, s = 99, n = -99; for (const i of list) if (R.a[i] != null) { w = Math.min(w, R.o[i]); e = Math.max(e, R.o[i]); s = Math.min(s, R.a[i]); n = Math.max(n, R.a[i]); }
  if (w > e) return R.H.home; const px = Math.max(least / 2, (e - w) * 0.07), py = Math.max(least / 2, (n - s) * 0.07); return { w: w - px, e: e + px, s: s - py, n: n + py };
}
