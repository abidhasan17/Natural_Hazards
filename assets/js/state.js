// Units, colors, data loading and small DOM helpers used by every page.

export const UNITS = {
  kt: { name: "kt", k: 1 },
  mph: { name: "mph", k: 1.15078 },
  ms: { name: "m/s", k: 0.514444 },
  kmh: { name: "km/h", k: 1.852 },
};

const remembered = (() => { try { return localStorage.getItem("unit"); } catch { return null; } })();
export const state = { unit: UNITS[remembered] ? remembered : "kt" };

let chosen = !!UNITS[remembered];
export function setUnit(u) {
  state.unit = u; chosen = true;
  try { localStorage.setItem("unit", u); } catch { /* private window */ }
  dispatchEvent(new CustomEvent("unit"));
}
/** The usual unit of a hazard, until the reader picks one: kt for hurricanes, mph for tornadoes. */
export function suggestUnit(u) {
  if (chosen || state.unit === u) return;
  state.unit = u; dispatchEvent(new CustomEvent("unit"));
}
export const unitName = () => UNITS[state.unit].name;
export const speed = kt => kt * UNITS[state.unit].k;
/** "120 kt" in the reader's unit. The number alone with bare = true. */
export const wind = (kt, bare) => kt == null ? "not known" : Math.round(speed(kt)) + (bare ? "" : " " + unitName());

// Tornado paths are recorded in miles and yards. Shown that way, or metric with m/s and km/h.
export const metric = () => state.unit === "ms" || state.unit === "kmh";
const short = v => v >= 10 ? count(v) : v >= 1 ? v.toFixed(1).replace(/\.0$/, "") : v.toPrecision(1);
export const far = mi => metric() ? short(mi * 1.609344) + " km" : `${short(mi)} mi`;
export const across = yd => metric() ? `${count(yd * 0.9144)} m` : `${count(yd)} yd`;
/** Speeds of the EF scale are in mph. */
export const windMph = (mph, bare) => wind(mph / UNITS.mph.k, bare);

// --- Enhanced Fujita ratings, -1 for a tornado that was not rated ------------------------------

export const EF_FROM = 30024360;                   // 1 February 2007 in minutes since 1950: U.S. ratings are EF from here, F before
const LIMIT = { us: [65, 86, 111, 136, 166, 201], ca: [90, 135, 180, 225, 270, 315].map(v => v / 1.609344) };
/** Lowest 3-second gust of each class in mph. Canada sets its classes in steps of 5 km/h. */
export let EF_LIMITS = LIMIT.us;
/** The classes of a country for this page. The router goes back to the American ones before every page. */
export const useScale = land => { EF_LIMITS = LIMIT[land]; };
/** "86 to 110 mph", "over 200 mph", or "315 km/h or more" as Canada puts it. */
export const efRange = r => { const ca = EF_LIMITS === LIMIT.ca; return r < 5 ? `${windMph(EF_LIMITS[r], true)} to ${windMph(EF_LIMITS[r + 1] - (ca ? 5 / 1.609344 : 1))}` : ca ? `${windMph(EF_LIMITS[5])} or more` : `Over ${windMph(200)}`; };
/** Where the fifth class begins: "over 200 mph" in the U.S. */
export const efTop = () => EF_LIMITS === LIMIT.ca ? EF_LIMITS[5] : 200;
export const EF_TOKEN = ["ts", "c1", "c2", "c3", "c4", "c5"];
export const efToken = r => r < 0 ? "td" : EF_TOKEN[r];
export const efInk = (r, alpha) => ink(efToken(r), alpha);
export const efName = (r, minute = EF_FROM, from = EF_FROM) => r < 0 ? "Unrated" : (minute >= from ? "EF" : "F") + r;
export const EF_WORD = ["light damage", "moderate damage", "considerable damage", "severe damage", "devastating damage", "incredible damage"];

// --- Saffir-Simpson classes, from the 1-minute wind ---------------------------------------

export const LIMITS = [34, 64, 83, 96, 113, 137];
// NHC publishes the limits separately in each unit; they are not exact conversions.
const PUBLISHED = { mph: [39, 74, 96, 111, 130, 157], kmh: [63, 119, 154, 178, 209, 252] };
export const limits = () => PUBLISHED[state.unit] ?? LIMITS.map(v => Math.round(speed(v)));
export const CLASS = ["td", "ts", "c1", "c2", "c3", "c4", "c5"];
export const CLASS_NAME = ["Tropical depression", "Tropical storm", "Category 1", "Category 2", "Category 3", "Category 4", "Category 5"];
export const CLASS_SHORT = ["TD", "TS", "1", "2", "3", "4", "5"];
/** 0 depression, 1 tropical storm, 2..6 category 1..5, -1 when the wind is not known. */
export const classOf = kt => kt == null ? -1 : LIMITS.reduce((n, lim) => n + (kt >= lim), 0);

export const BASIN = {
  NA: "North Atlantic", EP: "East Pacific", WP: "West Pacific", NI: "North Indian",
  SI: "South Indian", SP: "South Pacific", SA: "South Atlantic",
};
/** What a storm is called depends on where it is and how strong it got. */
export function kind(basin, kt) {
  if (kt == null) return basin === "WP" || basin === "NA" || basin === "EP" ? "Storm" : "Cyclone";
  if (kt < 34) return "Tropical depression";
  if (basin === "NA" || basin === "EP" || basin === "SA") return kt >= 64 ? "Hurricane" : "Tropical storm";
  if (basin === "WP") return kt >= 64 ? "Typhoon" : "Tropical storm";
  return "Cyclone";
}
export const title = s => !s.name ? `Unnamed ${kind(s.basin, s.w).toLowerCase()}` : s.aka ? `${s.name.replace(/ \d{4}$/, "")} ${kind(s.basin, s.w).toLowerCase()}` : `${kind(s.basin, s.w)} ${s.name}`;
export const slug = sid => "storm-" + sid.toLowerCase();

// --- colors ---------------------------------------------------------------------------------
// A canvas cannot read var(--x), so ask the browser what each token resolves to.

let probe, cache = {};
export function ink(token, alpha = 1) {
  const key = token + alpha;
  if (cache[key]) return cache[key];
  if (!probe) { probe = document.createElement("i"); probe.hidden = true; document.body.append(probe); }
  probe.style.color = `var(--${token})`;
  const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);
  return cache[key] = `rgba(${r},${g},${b},${alpha})`;
}
const repaint = () => { cache = {}; dispatchEvent(new CustomEvent("theme")); };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint);
new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

export const classInk = (c, alpha) => ink(c < 0 ? "none" : CLASS[c], alpha);
/** Let the browser show what is there before a page goes on building. A page that has been left stops here for good. */
export const breath = room => new Promise(go => { const on = () => { if (room.isConnected) go(); }; document.hidden ? setTimeout(on) : requestAnimationFrame(() => setTimeout(on)); });
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// --- data ------------------------------------------------------------------------------------

const shelf = new Map();
export function load(path, as = "json") {
  if (!shelf.has(path)) {
    shelf.set(path, fetch(path).then(r => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return as === "json" ? r.json() : r.arrayBuffer();
    }).catch(e => { shelf.delete(path); throw e; }));
  }
  return shelf.get(path);
}
/** Files that may not exist yet: gives `fallback` in place of an error. */
export const loadIf = (path, fallback) => load(path).catch(() => fallback);

/** data/storms.json is stored as columns. Give it back as one object per storm. */
let storms;
export function allStorms() {
  return storms ??= load("data/storms.json").then(d => {
    const keys = Object.keys(d.columns), n = d.columns.sid.length;
    const rows = Array.from({ length: n }, (_, i) => Object.fromEntries(keys.map(k => [k, d.columns[k][i]])));
    rows.through = d.through;
    rows.now = +d.through.slice(0, 4);           // calendar year the record has reached
    rows.places = d.places; rows.ashore = d.ashore;
    rows.byId = new Map(rows.map(r => [r.sid.toLowerCase(), r]));
    return rows;
  });
}

// --- DOM ----------------------------------------------------------------------------------------

/** el("p", {class: "note"}, "text", child). Text always goes in as text, never as markup. */
export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [p, x] of Object.entries(v)) node.style.setProperty(p, x);
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...kids.flat().filter(k => k != null && k !== false));
  return node;
}

/** Listeners that must go when the page changes. */
let leaving = new AbortController();
export const pageSignal = () => leaving.signal;
export function leavePage() { leaving.abort(); leaving = new AbortController(); }
export const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal: leaving.signal, ...opts });

/** Call draw() now, when the box changes size, and when the theme or unit changes. */
export function keepDrawn(box, draw, { unit = true } = {}) {
  let last = "";
  const seen = new ResizeObserver(() => {
    const size = box.clientWidth + "x" + box.clientHeight;
    if (size !== last && box.clientWidth) { last = size; draw(); }
  });
  seen.observe(box);
  leaving.signal.addEventListener("abort", () => seen.disconnect());
  on(window, "theme", draw);
  if (unit) on(window, "unit", draw);
}

/** When something on the page was last drawn, and when it last scrolled. While a map or a simulation moves, the fjord behind the page rests; while the page scrolls, everything does. */
export const painting = { at: -1e9, scrolled: -1e9 };
addEventListener("scroll", () => { painting.scrolled = performance.now(); }, { passive: true });
export const scrolling = () => performance.now() - painting.scrolled < 160;
/** Canvas sized to its box at the screen's own resolution. Returns [ctx, width, height] in CSS px. */
export function fit(canvas) {
  painting.at = performance.now();
  const r = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
    canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(r, 0, 0, r, 0, 0);
  return [ctx, w, h];
}

const tipBox = el("div", { class: "tip", hidden: true, role: "status" });
export function tip(event, ...lines) {
  if (!event) { tipBox.hidden = true; return; }
  if (!tipBox.isConnected) document.body.append(tipBox);
  tipBox.replaceChildren(...lines.flatMap((l, i) => i ? [el("br"), l] : [l]));
  tipBox.hidden = false;
  const b = tipBox.getBoundingClientRect(), pad = 14;
  let x = event.clientX + pad, y = event.clientY + pad;
  if (x + b.width > innerWidth - 8) x = event.clientX - b.width - pad;
  if (y + b.height > innerHeight - 8) y = event.clientY - b.height - pad;
  tipBox.style.left = Math.max(6, x) + "px";
  tipBox.style.top = Math.max(6, y) + "px";
}
export const strong = t => el("b", {}, String(t));

// --- wording ----------------------------------------------------------------------------------------

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const month = i => MONTH[i];
export function day(d, year = true) { return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}${year ? " " + d.getUTCFullYear() : ""}`; }
export function stamp(d) {
  return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}
export function dateRange(a, b) {
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${day(a)} to ${day(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${day(a, false)} to ${day(b)}`;
  return a.getUTCDate() === b.getUTCDate() ? day(a) : `${a.getUTCDate()} to ${day(b)}`;
}
export const count = n => Math.round(n).toLocaleString("en-US");
/** 1.23e10 -> "$12.3 billion" */
export function money(v, sign = "$") {
  const [x, w] = v >= 1e9 ? [v / 1e9, " billion"] : v >= 1e6 ? [v / 1e6, " million"] : [v, ""];
  return sign + (x >= 100 || !w ? count(x) : x.toFixed(1).replace(/\.0$/, "")) + w;
}
export const latlon = (lat, lon) => `${Math.abs(lat).toFixed(2)}°${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(2)}°${lon < 0 ? "W" : "E"}`;
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = deg => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
