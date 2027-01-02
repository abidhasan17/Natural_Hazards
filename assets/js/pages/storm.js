// One storm: chart, moving wind field, a site anemometer, pictures, losses, sources.

import { load, loadIf, allStorms, el, on, fit, keepDrawn, pageSignal, ink, classInk, classOf, CLASS_NAME, LIMITS, limits, BASIN, title, wind, speed,
  stamp, day, dateRange, count, money, latlon, compass, calm, scrolling, tip, metric } from "../state.js";
import { ChartMap, drawTrack } from "../map.js";
import { cyclone, barb, signal } from "../glyphs.js";
import { Track, vortex, profile, siteHistory, footprint, bearing, KT, NMI } from "../vortex.js";
import { contour } from "../contour.js";
import { Streaks } from "../streaks.js";
import { ticks } from "../plots.js";
import { scaleKey, giveFile } from "../parts.js";
import { pictures, infrared, nasaDay } from "../pictures.js";
import { REFS, cite, citer } from "../refs.js";
import { airportSection } from "../landfall.js";
import { modelSection } from "../modelsection.js";
import { FIRST, near } from "../lab/hrrr.js";

const LOWER48 = new Set(["Alabama", "Connecticut", "Delaware", "Florida", "Georgia", "Louisiana", "Maine", "Maryland", "Massachusetts", "Mississippi", "New Hampshire", "New Jersey", "New York", "North Carolina", "Rhode Island", "South Carolina", "Texas", "Virginia"]), speedless = km => metric() ? `${km} km` : `${Math.round(km * 0.621371 / 5) * 5} miles`;
// Averaging periods, for winds over the sea: Harper, Kepert and Ginger (2010), WMO/TD-No. 1555.
const AVERAGING = { one: ["1-min", 1, "1-minute mean"], ten: ["10-min", 0.93, "10-minute mean"], gust: ["3-s gust", 1.11, "3-second gust"] };

export default async function storm(room, id) {
  const all = await allStorms(), s = all.byId.get(id);
  if (!s) { room.append(el("div", { class: "band" }, el("h1", {}, "No such storm"), el("p", { class: "prose" }, "The link does not match any storm in IBTrACS. ", el("a", { href: "#hurricanes" }, "Pick a year"), " or search by name."))); return; }
  const [file, images, losses, floods, gusts] = await Promise.all([load(`data/seasons/${s.season}.json`), loadIf("data/images.json", {}), loadIf("data/losses.json", { storms: {}, refs: {} }), s.season >= 1984 ? loadIf("data/storm-floods.json", {}) : {}, s.w && s.season >= 1997 && ["NA", "EP"].includes(s.basin) ? loadIf("data/cyclone-gusts.json", {}) : {}]);
  const rec = file.storms.find(r => r.sid === s.sid), track = new Track(rec), loss = losses.storms[s.sid];
  const south = track.lat[0] < 0, cls = rec.w.map(classOf);
  const peakHour = s.at ?? track.t[Math.floor(track.n / 2)];
  const falls = rec.landfalls, hard = [...falls].sort((p, q) => q.w - p.w)[0];
  let clock = peakHour, tune = {}, averaging = "one", site = null, playing = false;

  // --- heading ---------------------------------------------------------------------------------
  const flag = el("span"); flag.innerHTML = signal(s.w ?? 0);
  const figures = el("dl", { class: "block" });
  const cell = (dt, dd, note) => dd && el("div", {}, el("dt", {}, dt), el("dd", {}, dd), note && el("dd", {}, note));
  const deaths = loss?.us?.deaths != null ? [count(loss.us.deaths), "United States, NOAA NCEI"] : pickRow("Deaths");
  function pickRow(what) { const r = loss?.rows?.find(q => q.what === what); return r && [r.value, r.area]; }
  const damage = loss?.us ? [money(loss.us.then * 1e9), s.season >= losses.priceYear ? "United States" : `United States. ${money(loss.us.cost * 1e9)} in ${losses.priceYear} dollars`] : pickRow("Damage") ?? pickRow("Damage and losses"), both = !loss?.us && !pickRow("Damage");
  const cover = pickRow("Insured loss") ?? (loss?.nfip && [money(loss.nfip.paid), `Flood insurance, ${count(loss.nfip.claims)} claims`]);
  const heading = () => figures.replaceChildren(...[
    cell(rec.from ? "Peak wind, converted" : "Peak wind, 1-minute", s.w == null ? "Not on record" : wind(s.w), s.w == null ? null : s.w >= 34 ? CLASS_NAME[classOf(s.w)] : "Below storm force"),
    rec.wmo.w && AGENCY[rec.wmo.agency]?.[1] !== "1-minute" && rec.wmo.agency && cell(`Peak wind, ${AGENCY[rec.wmo.agency]?.[1] ?? "agency"}`, wind(rec.wmo.w), AGENCY[rec.wmo.agency]?.[0] ?? rec.wmo.agency),
    cell("Lowest pressure", s.p && `${s.p} hPa`, day(track.date(rec.t[rec.p.indexOf(s.p)] ?? 0), false)),
    hard && cell("Strongest landfall", wind(hard.w), `${hard.place}, ${day(track.date(hard.t), false)}`),
    deaths && cell("Deaths", ...deaths), damage && cell(both ? "Damage and losses" : "Damage", ...damage), cover && cell("Insured", ...cover)].filter(Boolean));
  heading(); on(window, "unit", heading);

  // --- chart ----------------------------------------------------------------------------------------
  const chart = el("div", { style: { height: "clamp(330px, 46vw, 620px)" } });
  const live = track.t.filter((_, i) => rec.w[i] >= 34), core = live.length ? track.t.map((t, i) => i).filter(i => track.t[i] >= live[0] && track.t[i] <= live.at(-1)) : track.t.map((_, i) => i);
  const la = core.map(i => track.lat[i]), lo = core.map(i => track.lon[i]), pad = 2.6;
  const box = { w: Math.min(...lo) - pad, e: Math.max(...lo) + pad, s: Math.min(...la) - pad, n: Math.max(...la) + pad };
  let peak = null, backdrop = "chart", photo = null;
  const layers = { streaks: !calm(), contours: false, radii: !!rec.r34, airports: false }; let airports = null;

  const map = new ChartMap(chart, box, {
    under(g) {
      if (!photo) return;
      g.drawImage(photo.img, map.x(photo.w), map.y(photo.n), (photo.e - photo.w) * map.k * map.c, (photo.n - photo.s) * map.k);
    },
    over(g) {
      if (layers.contours && peak) drawPeak(g);
      const pts = drawTrack(g, map, track.lat, track.lon, i => classInk(cls[i]), { width: 3, alpha: 1 });
      dots(g, pts);
      if (layers.radii) drawRadii(g);
      if (layers.airports) drawAirports(g);
      const now = track.at(clock), x = map.x(now.lon), y = map.y(now.lat);
      if (site) drawSite(g);
      cyclone(g, x, y, 9, { fill: classInk(classOf(now.w)), paper: ink("water"), open: !(now.w >= 64), south, turn: spin });
    },
    hover(lat, lon, e, p) {
      if (!p) return tip(null);
      let near = 12, i = -1;
      track.t.forEach((_, k) => { const d = Math.hypot(map.x(track.lon[k]) - p[0], map.y(track.lat[k]) - p[1]); if (d < near) { near = d; i = k; } });
      i < 0 ? tip(null) : tip(e, el("b", {}, stamp(track.date(track.t[i]))), `${wind(rec.w[i])}${rec.p[i] ? `, ${rec.p[i]} hPa` : ""}`, latlon(track.lat[i], track.lon[i]));
    },
    tap(lat, lon) { place(lat, lon); },
    moved() { streaks.clear(); loadPhoto(); },
  }, { label: `Track of ${title(s)}` });
  map.grip.classList.add("aim");
  const streaks = new Streaks(map, innerWidth < 700 ? 650 : 1500);
  let spin = 0;

  function dots(g, pts) {
    // Open circle at 00 UTC with the date, the way tracking charts are kept.
    g.font = `600 13.5px "Sofia Sans", sans-serif`; g.textBaseline = "middle"; g.textAlign = "left"; g.lineJoin = "round";
    let lx = -99, ly = -99;
    track.t.forEach((h, i) => {
      const d = track.date(h); if (d.getUTCHours() || d.getUTCMinutes() || !pts[i]) return;
      const [x, y] = pts[i];
      g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fillStyle = ink("water"); g.fill(); g.lineWidth = 1.7; g.strokeStyle = ink("ink"); g.stroke();
      if (Math.hypot(x - lx, y - ly) < 26) return;
      lx = x; ly = y; g.lineWidth = 3.6; g.strokeStyle = ink("water", 0.9); g.strokeText(d.getUTCDate(), x + 8, y + 9); g.fillStyle = ink("ink"); g.fillText(d.getUTCDate(), x + 8, y + 9);
    });
  }
  function drawRadii(g) {
    const now = track.at(clock), x = map.x(now.lon), y = map.y(now.lat);
    for (const [kt, c] of [[34, 1], [50, 1], [64, 2]]) {
      const q = track.radii(kt, clock); if (!q || !q.some(Boolean)) continue;
      const px = q.map(n => n * NMI / 111195 * map.k);
      g.beginPath();                                          // NE, SE, SW, NW as quarter circles
      px.forEach((r, i) => { const a = -Math.PI / 2 + i * Math.PI / 2; if (r) { g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); g.arc(x, y, r, a, a + Math.PI / 2); } else g.lineTo(x, y); });
      g.closePath(); g.strokeStyle = classInk(c); g.lineWidth = kt === 50 ? 1 : 1.6; g.setLineDash(kt === 50 ? [5, 4] : []); g.stroke(); g.setLineDash([]);
    }
  }
  function drawPeak(g) {
    const { grid, nx, ny, b, tint } = peak, X = i => map.x(b.w) + i / (nx - 1) * (b.e - b.w) * map.k * map.c, Y = j => map.y(b.n) + j / (ny - 1) * (b.n - b.s) * map.k;
    g.imageSmoothingEnabled = true; g.drawImage(tint, X(-0.5), Y(-0.5), X(nx - 0.5) - X(-0.5), Y(ny - 0.5) - Y(-0.5));
    const shown = limits();
    g.font = `700 13.5px "Sofia Sans", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    peak.lines.forEach((lines, n) => {
      g.strokeStyle = classInk(n + 1); g.lineWidth = n ? 1.8 : 1.3;
      for (const l of lines) { g.beginPath(); l.forEach(([i, j], k) => k ? g.lineTo(X(i), Y(j)) : g.moveTo(X(i), Y(j))); g.stroke(); }
      const long = lines.reduce((a, l) => l.length > a.length ? l : a, []);
      if (long.length > 24) { const [i, j] = long[Math.floor(long.length * (0.18 + 0.09 * n))]; g.lineWidth = 5; g.strokeStyle = ink("water"); g.strokeText(shown[n], X(i), Y(j)); g.fillStyle = ink("ink"); g.fillText(shown[n], X(i), Y(j)); }
    });
  }
  function drawSite(g) {
    const x = map.x(site.lon), y = map.y(site.lat), r = site.now, m = ink("aurora");
    g.lineWidth = 5; g.strokeStyle = ink("water", 0.9); const cross = () => { g.beginPath(); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.moveTo(x, y - 11); g.lineTo(x, y + 11); g.stroke(); };
    cross(); g.lineWidth = 2; g.strokeStyle = m; cross(); g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.stroke();
    if (r) barb(g, x, y, r.kt, r.from, 36, south, m);
  }
  async function peakWind() {
    const b = { w: box.w - 2, e: box.e + 2, s: Math.max(-65, box.s - 2), n: Math.min(65, box.n + 2) }, ratio = (b.e - b.w) * Math.cos((b.s + b.n) / 2 * Math.PI / 180) / (b.n - b.s);
    const ny = Math.round(Math.min(150, 150 / Math.sqrt(ratio))), nx = Math.round(ny * ratio);
    await new Promise(r => setTimeout(r, 20));
    const grid = footprint(track, s.basin, b, nx, ny, tune), tint = el("canvas", { width: nx, height: ny }), t = tint.getContext("2d"), px = t.createImageData(nx, ny);
    for (let k = 0; k < grid.length; k++) { const c = classOf(grid[k]); if (c < 1) continue; const [r, q, u] = classInk(c).match(/\d+/g); px.data.set([r, q, u, 78], 4 * k); }
    t.putImageData(px, 0, 0);
    peak = { grid, nx, ny, b, tint, lines: LIMITS.map(l => contour(grid, nx, ny, l)) };
    map.paint();
  }
  async function loadPhoto() {
    const bare = () => { if (photo) { photo = null; map.photo = false; map.draw(); } };
    if (backdrop === "chart") return bare();
    const want = backdrop === "ir" ? infrared.frame(images, s, track.date(clock)) : nasaDay(track.date(clock), map.seen, map.W, map.H);
    if (!want) { bare(); note.hidden = false; note.textContent = "No infrared picture within 3 hours of this time"; return; }
    if (photo?.key === want.key) { note.hidden = true; return; }
    const img = await want.img().catch(() => null);
    if (pageSignal().aborted || backdrop === "chart") return;
    if (!img) { bare(); note.hidden = false; note.textContent = backdrop === "ir" ? "The picture did not load" : "NASA imagery did not load"; return; }
    note.hidden = true; photo = { ...want, img }; map.photo = true; map.draw();
  }
  const note = el("div", { class: "flagnote", hidden: true }); chart.append(note);

  // --- time -------------------------------------------------------------------------------------------
  const trace = el("canvas", { "aria-hidden": "true", style: { width: "100%", height: "96px" } }), traceBox = el("div", { style: { cursor: "ew-resize", "touch-action": "pan-y", "margin-top": "14px" } }, trace);
  const slider = el("input", { type: "range", id: "hour", min: 0, max: track.end, step: 1, value: clock, "aria-label": "Time" });
  const play = el("button", { class: "burgee", type: "button", onclick: () => { playing = !playing; if (playing && clock >= track.end) clock = 0; play.textContent = playing ? "Pause" : "Play"; } }, "Play");
  const clockOut = el("output", { for: "hour" });
  const drawTrace = () => {
    const [g, W, H] = fit(trace), l = 46, r = 8, b = H - 4, top = Math.max(70, ...rec.w.filter(v => v != null)) * 1.12, X = h => l + h / track.end * (W - l - r), Y = kt => b - kt / top * (b - 6);
    g.clearRect(0, 0, W, H); g.font = `500 13px "Sofia Sans", sans-serif`; g.textAlign = "right"; g.textBaseline = "middle";
    const names = limits();
    LIMITS.forEach((lim, i) => { if (lim > top || (i % 2 && i !== 1)) return; g.strokeStyle = ink("ink", 0.16); g.lineWidth = 1; g.beginPath(); g.moveTo(l, Math.round(Y(lim)) + 0.5); g.lineTo(W - r, Math.round(Y(lim)) + 0.5); g.stroke(); g.fillStyle = ink("ink"); g.fillText(names[i], l - 7, Y(lim)); });
    for (let i = 0; i < track.n - 1; i++) {
      const a = rec.w[i], z = rec.w[i + 1]; if (a == null || z == null) continue;
      g.fillStyle = classInk(classOf((a + z) / 2)); g.beginPath(); g.moveTo(X(track.t[i]), b); g.lineTo(X(track.t[i]), Y(a)); g.lineTo(X(track.t[i + 1]) + 0.6, Y(z)); g.lineTo(X(track.t[i + 1]) + 0.6, b); g.fill();
    }
    g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(l, b + 0.5); g.lineTo(W - r, b + 0.5); g.stroke();
    g.textAlign = "center"; g.fillStyle = ink("ink");
    for (const f of falls) { const x = X(f.t); g.beginPath(); g.moveTo(x - 5, 2); g.lineTo(x + 5, 2); g.lineTo(x, 11); g.fill(); }
    const x = X(clock); g.strokeStyle = ink("aurora"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, b); g.stroke();
  };
  const grab = e => { const c = trace.getBoundingClientRect(); setClock((e.clientX - c.left - 46) / (c.width - 54) * track.end); };
  traceBox.addEventListener("pointerdown", e => { traceBox.setPointerCapture(e.pointerId); halt(); grab(e); });
  traceBox.addEventListener("pointermove", e => e.buttons && grab(e));
  slider.addEventListener("input", () => { halt(); setClock(+slider.value); });
  const halt = () => { playing = false; play.textContent = "Play"; };

  // --- side panels ----------------------------------------------------------------------------------------
  const gauges = el("dl", { class: "gauges" }), radial = el("canvas", { style: { width: "100%", height: "210px" }, role: "img", "aria-label": "Wind against distance from the center" }), radialNote = el("p", { class: "note", style: { "margin-top": "6px" } });
  const bIn = el("input", { type: "range", id: "tune-b", min: 0.6, max: 1.6, step: 0.02, value: 1 }), rIn = el("input", { type: "range", id: "tune-r", min: 0.5, max: 2.5, step: 0.05, value: 1 }), bOut = el("output", { for: "tune-b" }), rOut = el("output", { for: "tune-r" });
  for (const [q, k] of [[bIn, "b"], [rIn, "r"]]) q.addEventListener("input", () => { tune = { ...tune, [k]: +q.value }; refresh(); if (site) measure(); airports?.tuned(tune); peak = null; if (layers.contours) { clearTimeout(settle); settle = setTimeout(peakWind, 160); } });
  let settle;
  const reset = el("button", { class: "burgee plain", type: "button", onclick: () => { tune = {}; bIn.value = rIn.value = 1; refresh(); if (site) measure(); airports?.tuned(tune); peak = null; if (layers.contours) peakWind(); } }, "Back to best track");

  function refresh() {
    const now = track.at(clock), o = now.w ? vortex(now, s.basin, tune) : null, go = Math.hypot(now.u, now.v);
    clockOut.value = stamp(track.date(clock)); slider.value = clock;
    const g = (k, v) => v && [el("dt", {}, k), el("dd", {}, v)];
    gauges.replaceChildren(...[g("Position", latlon(now.lat, ((now.lon + 540) % 360) - 180)), g("Wind, 1-minute", wind(now.w)), g("Central pressure", now.p ? `${Math.round(now.p)} hPa` : "not known"),
      g("Moving", go > 0.3 ? `${compass(Math.atan2(now.u, now.v) * 180 / Math.PI)} at ${wind(go / KT)}` : "nearly still"), g("Distance to land", rec.land[now.i] == null ? null : rec.land[now.i] ? `${count(rec.land[now.i])} km` : "over land"),
      g("Stage", STAGE[now.st] ?? now.st)].filter(Boolean).flat());
    if (o) { bOut.value = o.b.toFixed(2); rOut.value = `${Math.round(o.rm / 1000)} km`; radialNote.textContent = `${o.rmwKnown ? "Radius of maximum wind from the best track." : "Radius of maximum wind estimated (Willoughby and others 2006); none on record."} ${{ radii: "B fitted to the reported radii.", pressure: "B from the reported pressure.", assumed: "No pressure or radii on record, so B starts at 1.5." }[o.bFrom]}`; }
    drawRadial(now, o); drawTrace(); map.paint(); if (site) { nowAtSite(); drawSiteChart(); }
    if (backdrop !== "chart") loadPhoto();
  }
  function setClock(h) { clock = Math.min(track.end, Math.max(0, h)); refresh(); }
  function drawRadial(now, o) {
    const [g, W, H] = fit(radial), l = 34, b = H - 34, far = 400, X = km => l + km / far * (W - l - 6), rowsMax = Math.max(80, (o ? o.vs / KT : 60) * 1.15), Y = kt => b - kt / rowsMax * (b - 8);
    g.clearRect(0, 0, W, H); g.font = `500 13px "Sofia Sans", sans-serif`; g.fillStyle = ink("ink"); g.textBaseline = "middle"; g.textAlign = "right"; g.lineWidth = 1;
    for (const v of ticks(speed(rowsMax), 4)) { const y = Y(v / speed(1)); if (y < 4) continue; g.strokeStyle = ink("ink", v ? 0.16 : 1); g.beginPath(); g.moveTo(l, y); g.lineTo(W, y); g.stroke(); g.fillText(v, l - 6, y); }
    g.textAlign = "center"; for (const km of [0, 100, 200, 300, 400]) g.fillText(km, Math.min(W - 12, X(km)), b + 13); g.fillText("km from the center", (l + W) / 2, b + 28);
    if (!o) return;
    g.strokeStyle = ink("ink"); g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
    for (let km = 1; km <= far; km += 2) { const y = Y(profile(o, km * 1000) / KT); km > 1 ? g.lineTo(X(km), y) : g.moveTo(X(km), y); } g.stroke();
    for (const [kt, c] of [[34, 1], [50, 1], [64, 2]]) {
      const q = track.radii(kt, clock)?.filter(Boolean).map(n => n * 1.852); if (!q?.length) continue;
      const y = Y(kt), a = X(Math.min(...q)), z = Math.min(W, X(Math.max(...q)));
      g.strokeStyle = classInk(c); g.lineWidth = 3; g.beginPath(); g.moveTo(a, y); g.lineTo(z, y); g.stroke();
      g.fillStyle = classInk(c); for (const v of q) if (v <= far) { g.beginPath(); g.arc(X(v), y, 4, 0, 7); g.fill(); g.lineWidth = 1.5; g.strokeStyle = ink("water"); g.stroke(); }
    }
  }

  // --- anemometer --------------------------------------------------------------------------------------------
  const latIn = el("input", { id: "site-lat", inputmode: "decimal", size: 8 }), lonIn = el("input", { id: "site-lon", inputmode: "decimal", size: 8 });
  const siteChart = el("canvas", { style: { width: "100%", height: "250px" }, role: "img", "aria-label": "Wind history at the site" }), siteFacts = el("dl", { class: "block" });
  const average = el("fieldset", { class: "cells" }, el("legend", { class: "hush" }, "Averaging period"), Object.entries(AVERAGING).map(([k, [name]], i) => el("label", {}, el("input", { type: "radio", name: "avg", id: "avg-" + k, value: k, checked: !i, onchange: () => { averaging = k; measure(); } }), el("span", {}, name))));
  const saveSite = el("button", { class: "burgee plain", type: "button", onclick: e => giveFile(`${s.name || s.sid}-${s.season}-site.csv`, siteCsv(), e.target) }, "Save as CSV");
  for (const q of [latIn, lonIn]) q.addEventListener("change", () => { const a = parseFloat(latIn.value), b = parseFloat(lonIn.value); if (Math.abs(a) <= 90 && Math.abs(b) <= 360) place(a, b); });
  function place(lat, lon) { site = { lat, lon }; latIn.value = lat.toFixed(3); lonIn.value = lon.toFixed(3); measure(); }
  function measure() {
    const f = AVERAGING[averaging][1];
    site.rows = siteHistory(track, s.basin, site.lat, site.lon, tune).map(r => ({ ...r, kt: r.kt * f }));
    nowAtSite(); drawSiteChart(); map.paint();
    const r = site.rows; if (!r.length) { siteFacts.replaceChildren(el("div", {}, el("dt", {}, "This site"), el("dd", {}, "Never within 1,200 km"))); return; }
    const top = r.reduce((a, q) => q.kt > a.kt ? q : a), close = r.reduce((a, q) => q.km < a.km ? q : a), over = kt => r.filter(q => q.kt >= kt).length / 6;
    const c = track.at(close.h);
    siteFacts.replaceChildren(cell(`Peak ${AVERAGING[averaging][2]}`, wind(top.kt), `from ${compass(top.from)}, ${stamp(track.date(top.h))}`),
      cell("Closest approach", `${Math.round(close.km)} km`, `center to the ${compass(bearing(site.lat, site.lon, c.lat, c.lon))}, ${stamp(track.date(close.h))}`),
      cell(`Hours at ${wind(34)} or more`, over(34).toFixed(1)), cell(`Hours at ${wind(64)} or more`, over(64).toFixed(1)));
  }
  function nowAtSite() { const r = site.rows; site.now = r?.length ? r.reduce((a, q) => Math.abs(q.h - clock) < Math.abs(a.h - clock) ? q : a) : null; }
  const windowOf = () => { const r = site.rows, c = r.reduce((a, q) => q.km < a.km ? q : a).h; return [Math.max(0, c - 36), Math.min(track.end, c + 36)]; };
  function drawSiteChart() {
    if (!site?.rows?.length) { const [g, W, H] = fit(siteChart); g.clearRect(0, 0, W, H); return; }
    const [g, W, H] = fit(siteChart), [h0, h1] = windowOf(), r = site.rows.filter(q => q.h >= h0 && q.h <= h1), l = 40, b = H - 74, X = h => l + (h - h0) / (h1 - h0) * (W - l - 8);
    const ys = ticks(Math.max(...r.map(q => speed(q.kt))) * 1.04, 4), Y = v => b - v / ys.at(-1) * (b - 10);
    g.clearRect(0, 0, W, H); g.font = `500 13px "Sofia Sans", sans-serif`; g.textBaseline = "middle"; g.textAlign = "right"; g.lineWidth = 1;
    for (const v of ys) { g.strokeStyle = ink("ink", v ? 0.18 : 1); g.beginPath(); g.moveTo(l, Math.round(Y(v)) + 0.5); g.lineTo(W - 8, Math.round(Y(v)) + 0.5); g.stroke(); g.fillStyle = ink("ink"); g.fillText(v, l - 7, Y(v)); }
    g.strokeStyle = ink("aurora"); g.lineWidth = 2.2; g.lineJoin = "round"; g.beginPath(); r.forEach((q, i) => i ? g.lineTo(X(q.h), Y(speed(q.kt))) : g.moveTo(X(q.h), Y(speed(q.kt)))); g.stroke();
    const gap = Math.max(1, Math.ceil((h1 - h0) / ((W - l) / 34)));
    for (const q of r) { const hh = Math.round(q.h * 6) / 6; if (Math.abs(hh - Math.round(hh)) > 1e-6 || Math.round(hh) % gap) continue; barb(g, X(q.h), b + 32, q.kt, q.from, 23, south, ink("ink")); }
    g.fillStyle = ink("ink"); g.textAlign = "center";
    for (let h = Math.ceil(h0); h <= h1; h++) { const d = track.date(h), t = d.getUTCHours(); if (d.getUTCMinutes() || t % (W < 620 ? 24 : 12)) continue; const x = X(h); if (x < l + 24 || x > W - 40) continue; g.fillText(t ? "12 UTC" : `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`, x, H - 8); g.fillRect(x - 0.5, b, 1, 5); }
    if (clock >= h0 && clock <= h1) { g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(clock), 4); g.lineTo(X(clock), b); g.stroke(); }
  }
  const siteCsv = () => [`# ${title(s)} ${s.season}, IBTrACS ${s.sid}. Parametric estimate, not a measurement.`, `# Site ${site.lat.toFixed(4)}, ${site.lon.toFixed(4)}. ${AVERAGING[averaging][2]}, 10 m, marine exposure. Holland (1980) profile.`,
    "time_utc,speed_kt,speed_ms,direction_from_deg,distance_km", ...site.rows.map(q => `${track.date(q.h).toISOString().slice(0, 16)}Z,${q.kt.toFixed(1)},${(q.kt * KT).toFixed(2)},${Math.round(q.from)},${q.km.toFixed(1)}`)].join("\n");

  // --- gusts measured at airports ------------------------------------------------------------------------------------
  if (gusts.storms?.[s.sid]) airports = airportSection({ track, s, data: gusts, name: `${title(s)} ${s.season}`, slug: `${(s.name || s.sid).toLowerCase()}-${s.season}`, place });
  /** HRRR at the strongest landfall in the contiguous United States. */
  function atLandfall() {
    const l = falls.filter(q => LOWER48.has(q.place) && +track.date(q.t) >= FIRST).sort((p, q) => q.w - p.w)[0]; if (!l) return null; const { ref, list } = citer(), c = track.at(l.t), lon = ((c.lon + 540) % 360) - 180, top = (airports?.list ?? []).filter(a => a.kt >= 34 && Math.abs(a.h - l.t) < 12).slice(0, 7);
    return el("section", { class: "band" }, modelSection({ title: `${title(s)} ${s.season}`, slug: `${(s.name || s.sid).toLowerCase()}-${s.season}`, when: +track.date(l.t), nearest: true, moment: `the center came ashore in ${l.place}`, spot: [c.lat, lon], spotName: "the center", line: track.t.map((t, i) => Math.abs(t - l.t) < 30 ? [track.lat[i], ((track.lon[i] + 540) % 360) - 180] : null).filter(Boolean), dots: [{ lat: c.lat, lon, on: true }, ...top.map(a => ({ lat: a.lat, lon: a.lon, name: a.id }))], kinds: ["wind", "gust", "rain", "pressure"], first: "wind", wide: 560, high: 390,
      intro: ["The wind field above knows no land. The analysis of HRRR, the American weather model with cells of 3 km, does: bays, forests and towns slow the wind (", ref("hrrr"), "). In return it is usually too weak at the eyewall. So look at it for the pattern on land, not for the strongest wind. It exists for landfalls in the contiguous United States since 2014."],
      columns(all, show, a) { const at = track.at((a.at - track.t0) / 36e5), q = k => all[k] ? near(all[k], at.lat, ((at.lon + 540) % 360) - 180, 200) : {}; return { head: [`Within ${speedless(200)} of the center`, "HRRR", "Best track"], rows: [["Strongest wind at 10 m", show("wind", q("wind").top), `${wind(at.w)}, 1-minute mean`], ["Strongest gust", show("gust", q("gust").top), "not in it"], ["Lowest pressure", show("pressure", q("pressure").least), at.p ? `${Math.round(at.p)} hPa` : "unknown"]], note: "At ten landfalls from 2017 to 2024 the strongest wind of the analysis was between 49 and 97% of the one in the best track, 67% in the middle." }; } }), list());
  }
  /** The strongest first; a number that would cover another one is left out, its dot stays. */
  function drawAirports(g) {
    const taken = []; g.save(); g.font = `600 13px "Sofia Sans", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    for (const a of airports.list) { if (a.kt == null) continue; const x = map.x(a.lon), y = map.y(a.lat), t = String(Math.round(speed(a.kt))), w = g.measureText(t).width; g.fillStyle = ink("ink"); g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); if (taken.some(q => Math.abs(q[0] - x) < w + 5 && Math.abs(q[1] - y) < 15)) continue; taken.push([x, y]); g.strokeStyle = ink("water"); g.lineWidth = 3.5; g.strokeText(t, x, y - 11); g.fillText(t, x, y - 11); } g.restore();
  }

  // --- page ------------------------------------------------------------------------------------------------------
  const tickbox = (id, name, key, after) => el("label", { class: "tick" }, el("input", { type: "checkbox", id, checked: layers[key], onchange: e => { layers[key] = e.target.checked; after?.(); map.paint(); } }), name);
  const hasIr = !!infrared.nearest(images, s, track.date(peakHour)), hasNasa = track.t0 >= Date.UTC(2000, 1, 24);
  const back = el("fieldset", { class: "cells" }, el("legend", { class: "hush" }, "Background"), [["chart", "Chart"], hasIr && ["ir", "Infrared"], hasNasa && ["nasa", "NASA daily"]].filter(Boolean).map(([k, n], i) => el("label", {}, el("input", { type: "radio", name: "back", id: "back-" + k, value: k, checked: !i, onchange: () => { backdrop = k; photo = null; note.hidden = true; map.photo = false; if (k === "ir" && !infrared.frame(images, s, track.date(clock))) setClock((infrared.nearest(images, s, track.date(clock)) - track.t0) / 3600e3); k === "chart" ? map.draw() : loadPhoto(); } }), el("span", {}, n))));
  room.append(
    el("header", { class: "lead" },
      el("p", { class: "crumb" }, el("a", { href: "#hurricanes" }, "All years"), " / ", el("a", { href: `#hurricanes-${s.season}` }, `${s.season} season`)),
      el("div", { class: "row", style: { "align-items": "center", gap: "14px" } }, el("h1", { "data-year": s.season }, title(s)), flag),
      el("p", { class: "when" }, `${BASIN[s.basin]}, ${dateRange(track.t0, track.date(track.end))}`)),
    el("section", { class: "band" }, figures, remarks(rec),
      el("div", { class: "row between", style: { margin: "24px 0 12px" } }, back, scaleKey()),
      el("div", { class: "bench" },
        el("div", {}, chart, s.w && el("div", { class: "layers" }, tickbox("lay-wind", "Moving wind field", "streaks", () => { streaks.on = layers.streaks; if (!streaks.on) streaks.clear(); }), tickbox("lay-peak", "Highest wind of the passage", "contours", () => layers.contours && !peak && peakWind()), rec.r34 && tickbox("lay-radii", "Reported radii of 34, 50 and 64 kt", "radii"), airports && tickbox("lay-airports", "Gusts measured at airports", "airports")),
          s.w && traceBox, el("div", { class: "player", style: { "margin-top": "2px" } }, play, el("label", { class: "slide" }, slider), clockOut)),
        el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, "At this moment"), gauges),
          s.w && el("div", { class: "panel" }, el("h3", {}, "Wind against distance"), radial, rec.r34 && el("p", { class: "note" }, "Dots are the radii reported for each quadrant. The line is the model without the storm's own motion."), el("label", { class: "slide", for: "tune-b" }, el("span", {}, "Holland B ", bOut), bIn), el("label", { class: "slide", for: "tune-r" }, el("span", {}, "Radius of maximum wind ", rOut), rIn), radialNote, el("div", { class: "actions" }, reset))))),
    s.w && el("section", { class: "band blue" }, el("h2", {}, "Wind at a site"),
      el("div", { class: "sitehead" }, el("p", { class: "prose" }, "Click anywhere on the chart, or type a position, to stand an anemometer there. The history comes from the wind model above, at 10 m over open water. Land roughness, terrain and rainbands are not in it, so use it to compare sites and timing, not for design."),
      el("div", { class: "row" }, el("label", { class: "field", for: "site-lat" }, "Latitude", latIn), el("label", { class: "field", for: "site-lon" }, "Longitude", lonIn), average, saveSite)), siteFacts, el("div", { style: { "margin-top": "16px" } }, siteChart)),
    airports?.node, s.w && atLandfall(), pictures({ images, s, track }), lossBand(s, loss, losses, floods[s.sid]), sourceBand(s, rec, track, images, loss, losses));

  keepDrawn(trace, drawTrace); keepDrawn(radial, refresh); keepDrawn(siteChart, () => site && measure());
  if (s.w) { const f = hard ?? track.at(peakHour); place(+(f.lat + (hard ? 0 : 0.3)).toFixed(3), +((((f.lon + (hard ? 0 : 0.3)) + 540) % 360) - 180).toFixed(3)); }
  refresh();

  let last = performance.now(), idle = false;
  const pace = track.end / 26;                                                 // whole life in 26 s
  const signalGone = pageSignal();
  new IntersectionObserver(e => { idle = !e[0].isIntersecting; }).observe(chart);
  (function frame(now) {
    if (signalGone.aborted) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, (now - last) / 1000); last = now;
    if (idle || document.hidden || scrolling()) return;
    if (playing) { clock = Math.min(track.end, clock + dt * pace); if (clock >= track.end) halt(); refresh(); }
    const here = track.at(clock);
    if (layers.streaks && here.w) streaks.step(vortex(here, s.basin, tune), dt);
    if (!calm() && here.w >= 34) { spin += dt * 1.5; if (!playing) map.paint(); }
  })(last);
}

/** What the reader must know about where this storm's numbers come from. */
function remarks(rec) {
  const said = [];
  if (rec.provisional) said.push("This track is provisional: it comes from estimates made while the storm was active. Winds, pressures and positions may change when the agency publishes its final review.");
  if (rec.from) { const [who, period] = AGENCY[rec.from]; said.push(`The U.S. record has little or no wind for this storm, so the winds here are those of ${who}, ${period === "10-minute" ? "10-minute means divided by 0.93 to compare with 1-minute winds" : `${period} means, not converted, so they read slightly low against 1-minute winds`}.`); }
  return said.length ? el("p", { class: "note", style: { "margin-top": "10px" } }, said.join(" ")) : null;
}

const STAGE = { XX: "Not given", MD: "Monsoon depression", HR: "Hurricane",  TD: "Tropical depression", TS: "Tropical storm", HU: "Hurricane", TY: "Typhoon", ST: "Super typhoon", TC: "Tropical cyclone", SD: "Subtropical depression", SS: "Subtropical storm", EX: "Extratropical", ET: "Extratropical", PT: "Post-tropical", LO: "Low", DB: "Disturbance", WV: "Tropical wave", IN: "Inland", DS: "Disturbance", NR: "Not reported", MX: "Mixed reports" };
/** WMO agency in IBTrACS -> name, averaging period of its winds. */
const AGENCY = { hurdat_atl: ["U.S. National Hurricane Center", "1-minute"], hurdat_epa: ["U.S. National Hurricane Center", "1-minute"], atcf: ["U.S. National Hurricane Center", "1-minute"], cphc: ["Central Pacific Hurricane Center", "1-minute"], tokyo: ["Japan Meteorological Agency", "10-minute"], newdelhi: ["India Meteorological Department", "3-minute"], reunion: ["Météo-France, La Réunion", "10-minute"], bom: ["Bureau of Meteorology, Australia", "10-minute"], nadi: ["Fiji Meteorological Service", "10-minute"], wellington: ["MetService, New Zealand", "10-minute"] };

function lossBand(s, loss, losses, floods) {
  const rows = [];
  const link = (t, u) => u ? el("a", { href: u }, t) : t;
  if (loss?.us) {
    rows.push(["Damage", money(loss.us.then * 1e9), "United States", `At the time. ${money(loss.us.cost * 1e9)} in ${losses.priceYear} dollars, insured and uninsured together`, link("NOAA NCEI Billion-Dollar Disasters", "https://doi.org/10.25921/stkw-7w73")]);
    rows.push(["Deaths", count(loss.us.deaths), "United States", "Direct and indirect", link("NOAA NCEI Billion-Dollar Disasters", "https://doi.org/10.25921/stkw-7w73")]);
  }
  for (const r of loss?.rows ?? []) rows.push([r.what, r.value, r.area, r.note, link(losses.refs[r.ref]?.short ?? r.ref, losses.refs[r.ref]?.url)]);
  if (loss?.nfip) rows.push(["Flood insurance", money(loss.nfip.paid), "United States", `${count(loss.nfip.claims)} paid claims, ${money(loss.nfip.paid / loss.nfip.claims)} on average. National Flood Insurance Program only`, link("OpenFEMA NFIP claims", "https://www.fema.gov/openfema-data-page/nfip-redacted-claims-v3")]);
  for (const [id, where, dead, out] of floods ?? []) rows.push(["Deaths in the flood", dead < 0 ? "Not known" : dead ? count(dead) : "None on file", el("a", { href: `#world-flood-${id}` }, where), `${out ? `${count(out)} people displaced. ` : ""}As the news had it at the time. Final counts can be far from it`, link("DFO Flood Observatory", "https://doi.org/10.5281/zenodo.19288170")]);
  return el("section", { class: "band buff" }, el("h2", {}, "Losses and insurance"),
    rows.length ? el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Amount", "Where", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { style: i === 1 ? { "font-weight": 600, "white-space": "nowrap" } : null }, v)))))))
      : el("p", { class: "prose" }, "The sources used here give no loss figure for this storm. That is a gap in the record, not a statement that there was no loss. If you know a citable source, add it to ", el("code", {}, "pipeline/curated/losses.csv"), " on GitHub."));
}

function sourceBand(s, rec, track, images, loss, losses) {
  const report = images.reports?.[s.sid];
  const csv = () => ["time_utc,lat,lon,wind_kt_1min,pressure_hpa,stage", ...track.t.map((h, i) => [track.date(h).toISOString().slice(0, 16) + "Z", rec.lat[i] / 100, rec.lon[i] / 100, rec.w[i] ?? "", rec.p[i] ?? "", rec.st[i]].join(","))].join("\n");
  const keys = ["ibtracs", "ibtracsPaper"]; if (s.w) keys.push("holland", "lin", "zhang", "willoughby", "harper"); if (images.sat?.[s.season]?.sids.includes(s.sid)) keys.push("gridsat", "gridsatPaper"); if (loss?.us) keys.push("ncei"); if (loss?.nfip) keys.push("nfip"); if (images.aerial?.[s.sid]) keys.push("eri"); if (track.t0 >= Date.UTC(2000, 1, 24)) keys.push("gibs");
  const extra = [...new Set((loss?.rows ?? []).map(r => r.ref))].map(k => losses.refs[k]).filter(Boolean);
  return el("section", { class: "band" }, el("h2", {}, "Track data and sources"),
    el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${s.name || "unnamed"}-${s.season}-track.csv`, csv(), e.target) }, "Save the track as CSV"), report && el("a", { href: report }, "Official storm report, National Hurricane Center (PDF)")),
    el("details", { style: { "margin-top": "10px" } }, el("summary", {}, `Show all ${track.n} best-track points`), el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["Time", "Latitude", "Longitude", `Wind, kt`, "Pressure, hPa", "Stage"].map((h, i) => el("th", { scope: "col", class: i && i < 5 ? "r" : null }, h)))),
      el("tbody", {}, track.t.map((h, i) => el("tr", {}, [stamp(track.date(h)), (rec.lat[i] / 100).toFixed(1), (rec.lon[i] / 100).toFixed(1), rec.w[i] ?? "", rec.p[i] ?? "", STAGE[rec.st[i]] ?? rec.st[i]].map((v, k) => el("td", { class: k && k < 5 ? "r" : null }, String(v))))))))),
    el("h3", { style: { margin: "22px 0 8px" } }, "References for this page"),
    el("ol", { class: "refs" }, keys.map(k => el("li", {}, cite(REFS[k]))), extra.map(r => el("li", {}, r.text + " ", el("a", { href: r.url }, r.url)))),
    el("p", { class: "note", style: { "margin-top": "12px" } }, `IBTrACS identifier ${s.sid}${rec.atcf ? `, ATCF ${rec.atcf}` : ""}.`));
}
