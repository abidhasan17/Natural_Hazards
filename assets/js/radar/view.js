// The radar section of a tornado or wind page: scans of the nearest radar around the time of the event.

import { el, on, wind, count, ink, pageSignal, metric, tip, strong, UNITS, state, unitName, speed, compass, latlon } from "../state.js";
import { ChartMap } from "../map.js";
import { localLayers } from "../local.js";
import { cells } from "../parts.js";
import { dateOf } from "../twisters.js";
import { listScans, readScan } from "./source.js";
import { paint, couplet, polar, beam, valueAt, placeOf, RAMP, color } from "./draw.js";

const KT = 0.514444, REACH = 230;                                       // km; beyond that the beam is too high to matter
const PRODUCT = {
  vel: ["Velocity", "Wind along the beam. Blue blows toward the radar, red away from it. Side by side, the two mark rotation."],
  ref: ["Reflectivity", "How much the beam is scattered back: rain, hail, and in a strong tornado also debris. The tornado is usually at the tip of the hook."],
  rho: ["Debris", "Correlation coefficient. Rain gives values near 1. Below about 0.8 at the same place as strong rotation, the radar is seeing lofted debris."],
};
let worker; const waiting = new Map(); let serial = 0;
/** Read a scan in the worker, or on the page when workers are not available. */
function read(key, progress) {
  if (worker === undefined) try { worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" }); worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; if (data.got) return w.progress(data.got); waiting.delete(data.id); data.scan ? w.done(data.scan) : w.fail(new Error(data.error)); }; worker.onerror = () => { worker = null; for (const [id, w] of waiting) { waiting.delete(id); w.fail(new Error("worker")); } }; } catch { worker = null; }
  if (!worker) return readScan(key, progress);
  return new Promise((done, fail) => { const id = ++serial; waiting.set(id, { done, fail, progress }); worker.postMessage({ id, key }); }).catch(e => { if (e.message !== "worker") throw e; return readScan(key, progress); });
}

/**
 * passage: the tornado's Passage; start: touchdown in minutes since 1950; sites: data/radars.json.
 * kept: scans that ship with the site for this tornado, [{when, ...}] or null.
 */
export function radarSection({ passage, start, sites, title, kept, what = "tornado" }) {
  const mid = passage.spot(passage.km / 2), first = dateOf(start), last = dateOf(start + passage.minutes);
  const near = Object.entries(sites).map(([id, [name, st, lat, lon]]) => ({ id, name: `${name}, ${st}`, lat, lon, km: polar(lat, lon, mid.lat, mid.lon).ground / 1000 })).filter(s => s.km < REACH).sort((a, b) => a.km - b.km).slice(0, 4);
  if (first < Date.UTC(1991, 5, 1) || !near.length) return null;
  let site = near[0], product = "vel", scans = [], at = -1, image = null, scan = null, busy = 0, playing = false, ticket = 0;
  const cache = new Map(), chart = el("div", { style: { height: "clamp(340px, 48vw, 620px)" } }), said = el("div", { class: "flagnote up" }), facts = el("dl", { class: "gauges" }), scale = el("canvas", { "aria-hidden": "true", style: { width: "100%", height: "38px" } }), about = el("p", { class: "note", style: { "margin-top": "6px" } });
  const half = Math.min(0.3, 0.12 + passage.km / 222), home = { w: mid.lon - half * 1.6 / Math.cos(mid.lat * Math.PI / 180), e: mid.lon + half * 1.6 / Math.cos(mid.lat * Math.PI / 180), s: mid.lat - half, n: mid.lat + half }, layers = localLayers(() => map.draw());
  const spotNow = () => { if (!scan) return mid; const t = ((scan.vel ?? scan.ref).start - first) / 60000; return { ...passage.spot(passage.sAt(t)), minutes: t }; };

  const map = new ChartMap(chart, home, {
    under(g, m) { if (image) { g.imageSmoothingEnabled = false; g.drawImage(image.canvas, m.x(image.w), m.y(image.n), (image.e - image.w) * m.k * m.c, (image.n - image.s) * m.k); g.imageSmoothingEnabled = true; } layers.under(g, m); },
    over(g, m) {
      const pts = passage.path.map(([a, o]) => [m.x(o), m.y(a)]), line = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); };
      layers.over(g, m); g.lineCap = g.lineJoin = "round"; g.strokeStyle = ink("water", 0.9); g.lineWidth = 5; line(); g.strokeStyle = ink("ink"); g.lineWidth = 2; line();
      const p = spotNow(), x = m.x(p.lon), y = m.y(p.lat), r = Math.max(9, 3000 / 111195 * m.k);
      g.lineWidth = 4.5; g.strokeStyle = ink("water", 0.9); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = ink("magenta"); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      const c = scan && product === "vel" && found(); if (c) for (const q of c.at) { const [a, o] = placeOf(scan, q.az, q.range, scan.vel.elev), u = m.x(o), v = m.y(a); g.fillStyle = q === c.at[0] ? `rgb(${color("vel", -55)})` : `rgb(${color("vel", 55)})`; g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.beginPath(); g.arc(u, v, 4.5, 0, 7); g.fill(); g.stroke(); }
    },
    hover(lat, lon, e, p) { if (!p || !scan) return tip(null); const q = valueAt(scan, product, lat, lon); if (!q) return tip(null); tip(e, strong(q.folded ? "Out of range" : reading(q.v)), `Beam ${tall(q.height)} above the radar, ${long(q.ground)} away`); },
    moved() { repaint(); },
  }, { label: `Radar picture of ${title}`, limit: 9000, ruler: true });
  chart.append(said); map.halo = "water";
  const tall = m => metric() ? `${count(m / 10) * 10} m`.replace(/^NaN/, "0") : `${count(m * 3.28084 / 50) * 50} ft`, long = m => metric() ? `${count(m / 1000)} km` : `${count(m / 1609.344)} mi`;
  const reading = v => v == null ? "No echo" : product === "vel" ? `${wind(Math.abs(v) / KT)} ${v < 0 ? "toward" : "away from"} the radar` : product === "ref" ? `${v.toFixed(0)} dBZ` : v.toFixed(2);
  const found = () => { if (!scan.pair) { const p = spotNow(); scan.pair = couplet(scan, p.lat, p.lon) ?? {}; } return scan.pair.at ? scan.pair : null; };

  let timer; const repaint = () => { clearTimeout(timer); timer = setTimeout(() => { if (!scan || !map.seen) return; const m = map.inner, W = Math.round(map.W - m.l - m.r), H = Math.round(map.H - m.t - m.b); image = scan[product] ? paint(scan, product, map.seen, W, H) : null; map.draw(); }, 30); };
  function show() {
    const p = scan && spotNow(), c = scan && found(), g = (k, v) => v && [el("dt", {}, k), el("dd", {}, v)];
    if (scan) { const q = polar(scan.lat, scan.lon, p.lat, p.lon), b = beam(q.ground, (scan.vel ?? scan.ref).elev);
      facts.replaceChildren(...[g("Scan of the lowest tilt", (scan.vel ?? scan.ref).start.toISOString().slice(11, 19) + " UTC"), what === "tornado" && g("Tornado", p.minutes < 0 ? "not down yet" : p.minutes > passage.minutes ? "gone" : "on the ground"), g("Radar", `${long(q.ground)} to the ${compass(q.az + 180)}`), g(`Beam over the ${what}`, tall(b.height) + " up"),
        c && g("Strongest toward", wind(-c.toward / KT)), c && g("Strongest away", wind(c.away / KT)), c && g("Rotational velocity", wind(c.rotation / KT)), c && g("Between the two", long(c.apart) === "0 km" || c.apart < 1609 ? (metric() ? `${count(c.apart)} m` : `${count(c.apart * 1.09361)} yd`) : long(c.apart))].filter(Boolean).flat()); }
    about.textContent = PRODUCT[product][1]; legend(); repaint();
  }
  function legend() {
    const r = Math.min(devicePixelRatio || 1, 2), W = scale.clientWidth, H = 38; if (!W) return; scale.width = W * r; scale.height = H * r; const g = scale.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0);
    const [lo, hi] = [RAMP[product][0][0], RAMP[product].at(-1)[0]]; for (let x = 0; x < W; x++) { g.fillStyle = `rgb(${color(product, lo + (hi - lo) * x / W)})`; g.fillRect(x, 0, 1.5, 15); } g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.strokeRect(0.75, 0.75, W - 1.5, 14);
    const marks = product === "vel" ? [-60, -30, 0, 30, 60].map(v => [v, Math.round(speed(Math.abs(v) / KT))]) : product === "ref" ? [10, 25, 40, 55, 70].map(v => [v, v]) : [0.3, 0.5, 0.7, 0.9].map(v => [v, v]);
    g.font = `500 12px "National Park", sans-serif`; g.fillStyle = ink("ink"); g.textAlign = "center"; marks.forEach(([v, t], k) => { const end = k === marks.length - 1, unit = product === "vel" ? " " + unitName() : product === "ref" ? " dBZ" : ""; g.textAlign = end ? "right" : "center"; g.fillText(end ? t + unit : t, end ? W : (v - lo) / (hi - lo) * W, 30); });
  }

  // --- scans -----------------------------------------------------------------------------------------------------
  const slider = el("input", { type: "range", id: "scan", min: 0, max: 0, value: 0, "aria-label": "Radar scan" }), out = el("output", { for: "scan" });
  const play = el("button", { class: "burgee", type: "button", onclick: () => { playing = !playing; play.textContent = playing ? "Pause" : "Play the scans"; if (playing) next(); } }, "Play the scans");
  const note = t => { said.hidden = !t; said.textContent = t; };
  async function go(k) {
    if (!scans[k]) return false;                                         // the list is not here yet, or never came
    const mine = ++ticket; at = k; slider.value = k; out.value = scans[k].when.toISOString().slice(11, 16) + " UTC";
    if (!cache.has(scans[k].key)) { note("Reading the scan"); try { cache.set(scans[k].key, scans[k].ready ?? await read(scans[k].key, got => { if (mine === ticket) note(`Reading the scan, ${(got / 1e6).toFixed(1)} MB`); })); } catch { if (mine === ticket) { note("This scan did not load"); halt(); } return false; } }
    if (mine !== ticket || pageSignal().aborted) return false;
    scan = cache.get(scans[k].key); if (scan.lat == null) { scan.lat = site.lat; scan.lon = site.lon; } note(""); show(); return true;
  }
  async function next() { while (playing) { const t = performance.now(), ok = await go((at + 1) % scans.length); if (!ok) break; await new Promise(r => setTimeout(r, Math.max(100, 650 - (performance.now() - t)))); } }
  const halt = () => { playing = false; play.textContent = "Play the scans"; };
  slider.addEventListener("input", () => { halt(); go(+slider.value); });
  /** Start with a radar. auto: move on to the next one when it has nothing. */
  async function open(s, auto) {
    halt(); site = s; chosen.value = near.indexOf(s); scan = image = null; cache.clear(); facts.replaceChildren(); note("Looking for scans"); const mine = ++ticket;
    try { scans = kept && s === near[0] ? kept : await listScans(s.id, new Date(first - 12 * 60000), new Date(+last + 8 * 60000)); } catch { if (mine === ticket) note("NOAA's radar archive could not be reached from here. It works on the public site."); return; }
    if (mine !== ticket) return; if (!scans.length && auto && near.indexOf(s) < near.length - 1) return open(near[near.indexOf(s) + 1], true); if (!scans.length) { note("This radar has no scans on file for that time. Try another one."); map.draw(); return; }
    slider.max = scans.length - 1; const want = +first + passage.minutes * 60000 * 0.5; go(scans.reduce((b, q, i) => Math.abs(q.when - want + 60000) < Math.abs(scans[b].when - want + 60000) ? i : b, 0));
  }
  const chosen = el("select", { id: "radar-site", onchange: e => open(near[+e.target.value]) }, near.map((s, i) => el("option", { value: i }, `${s.id}, ${s.name}, ${long(s.km * 1000)}`)));
  const pick = cells("product", "Radar product", Object.entries(PRODUCT).filter(([k]) => k !== "rho" || first > Date.UTC(2011, 0, 1)).map(([k, v]) => [k, v[0]]), product, v => { product = v; if (scan && !scan[v]) note(v === "rho" ? "This radar did not measure it yet. Radars got this in 2011 to 2013." : "Not in this scan"); else note(""); show(); });
  new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); open(site, true); } }, { rootMargin: "200px" }).observe(chart);
  on(window, "unit", show); on(window, "theme", show);
  return el("section", { class: "band" }, el("h2", {}, "Radar"),
    el("div", { class: "sitehead", style: { "margin-top": "8px" } }, el("p", { class: "prose" }, "What the weather radar saw. Each scan comes straight from NOAA's archive into your browser, a few megabytes at a time, and is drawn gate by gate. ", what === "tornado" ? "The ring marks where the record puts the tornado at that moment." : "The ring marks the place of the strongest measured gust."),
      el("div", { class: "row" }, el("label", { class: "field", for: "radar-site" }, "Radar", chosen), pick)),
    el("div", { class: "bench" }, el("div", {}, chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), out)),
      el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, `At the ${what}`), facts), el("div", { class: "panel" }, scale, about, el("p", { class: "note" }, what !== "tornado" ? "The beam is wide and passes high above the ground, so the wind at the surface differs: look for a broad patch of strong wind behind the leading edge of the storm. Unfolded and measured here without quality control." : "Rotational velocity is half the difference between the strongest wind toward and away within 3 km of the ring, unfolded and measured here without quality control. The beam is wide and high above the ground, so the wind in the tornado itself is stronger.")))));
}
