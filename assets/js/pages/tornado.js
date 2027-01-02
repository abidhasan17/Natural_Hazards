// One tornado: its track with a model wind field, the wind at a spot, radar, pictures, survey text, losses, sources.

import { loadIf, el, on, fit, keepDrawn, pageSignal, ink, efInk, efName, EF_LIMITS, EF_WORD, efRange, useScale, wind, windMph, far, across, metric, count, money, latlon, compass, calm, scrolling, suggestUnit, tip, state } from "../state.js";
import { allTornadoes, counties, placeName, slug, slugOf, yearFile, dateOf, dayOf, dayStamp, daySlug, rated, badge } from "../twisters.js";
import { Passage, history, reach, drop, SHAPES, MPH, YARD } from "../twister.js";
import { ChartMap } from "../map.js";
import { localLayers } from "../local.js";
import { cyclone } from "../glyphs.js";
import { Closeup, ratingOf, PACE } from "../closeup.js";
import { passChart } from "../passchart.js";
import { efKey, cells, figure, giveFile } from "../parts.js";
import { radarSection } from "../radar/view.js";
import { groundPictures } from "../ground.js";
import { surveySection, drawPoints, pointAt, pointTip, modelGusts } from "../survey.js";
import { REFS, cite } from "../refs.js";
import { airSection } from "../airsection.js";
import { todaySection } from "../today.js";
import * as canada from "../canada.js";
import { damageText, MONTHS } from "./tornado-year.js";
import { inPrices, thenToday } from "../prices.js";

const KT = 0.514444, rad = Math.PI / 180, M_DEG = 111195;
const ZONES = { "-4": "America/Puerto_Rico", "-5": "America/New_York", "-6": "America/Chicago", "-7": "America/Denver", "-8": "America/Los_Angeles", "-9": "America/Anchorage", "-10": "Pacific/Honolulu" };
/** Local wall clock, with daylight saving time where it was in force. Old records keep Central Standard Time. */
function localTime(minute, zone, state, year) {
  if (year < 1996) return new Date(dateOf(minute) - 6 * 3600e3).toISOString().slice(11, 16) + " Central Standard Time";
  const timeZone = state === "Arizona" ? "America/Phoenix" : state === "Indiana" && zone === -5 ? "America/Indiana/Indianapolis" : ZONES[zone] ?? "America/Chicago";
  return dateOf(minute).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).replace("AM", "am").replace("PM", "pm");
}

export default async function tornado(room, id, land = "us") {
  const ca = land === "ca"; useScale(land); suggestUnit(ca ? "kmh" : "mph");
  const [T, names, radars, images, losses] = await Promise.all([allTornadoes(land), ca ? null : counties(), loadIf("data/radars.json", { sites: {} }), ca ? {} : loadIf("data/tornado-images.json", {}), loadIf(ca ? "data/canada-tornado-losses.json" : "data/tornado-losses.json", null)]), i = T.at.get(id), { many } = T.land;
  if (i == null && !ca) { const now = (await loadIf("data/tornado-alias.json", {}))[id]; if (now) { location.replace(`#tornado-${slugOf(now)}`); return; } }          // an address from before, or the number of a later piece
  if (i == null) { room.append(el("section", { class: "band" }, el("h1", {}, "No such tornado"), el("p", { class: "prose", style: { "margin-top": "12px" } }, "The link does not match any tornado on record. ", el("a", { href: "#" + many }, "Pick a year"), " or search by town."))); return; }
  const file = await yearFile(T, T.y[i]), rec = file.tornadoes.find(t => t.id === T.id[i]), year = T.y[i], pieces = rec.in ?? [], title = placeName(T, i, names), ef = T.r[i], drawn = ca ? rec.line === 1 : !!rec.line;          // drawn: the track is a line from a survey
  const pass = new Passage({ path: rec.path, pieces, start: T.t[i], minutes: T.dur[i], rating: ef, mph: T.mph[i], miles: T.l[i], yards: T.w[i] });
  let rules = {}, points = [], photo = null, today = null, dot = null, clock = pass.minutes * middle(pass) / Math.max(pass.km, 1e-6) || 0, playing = false, site = null;

  // --- heading -----------------------------------------------------------------------------------------
  const figures = el("dl", { class: "block" }), top = pass.top, end = T.t[i] + T.dur[i];
  const heading = () => figures.replaceChildren(...[
    figure("Rating", rated(T, i), ef < 0 ? "It hit nothing that shows its strength" : T.plain.has(i) ? "By default: nothing to rate it by" : `${EF_WORD[ef][0].toUpperCase()}${EF_WORD[ef].slice(1)}`),
    figure(T.mph[i] ? "Strongest wind, from damage" : "Wind for this rating", T.mph[i] ? windMph(T.mph[i]) : ef < 0 || T.plain.has(i) ? "Not known" : efRange(ef), T.mph[i] ? "Survey estimate, 3-second gust" : ef < 0 || T.plain.has(i) ? null : "The EF scale's range, 3-second gust"),
    figure("Path length", T.l[i] ? far(T.l[i]) : "Not on record"), figure(!ca && year < 1995 ? "Path width" : "Greatest width", T.w[i] ? across(T.w[i]) : "Not on record"),
    T.dur[i] > 0 && figure("On the ground", `${count(T.dur[i])} min`, pass.moveKnown ? `Moving at ${wind(pass.move / KT)} on average` : null),
    figure("Deaths", count(T.dead[i]), T.hurt[i] ? `${count(T.hurt[i])} injured` : null), T.usd[i] > 0 && (ca ? figure("Damage", money(T.usd[i]), "Canadian dollars of the year") : figure("Property damage", damageText(T.usd[i], year), year < 1996 ? `Recorded as a class, not an amount. ${damageText(T.usd[i], year, inPrices(1, year))} in 2024 prices` : `NOAA estimate, dollars of the year. ${thenToday(T.usd[i], year)}`))].filter(Boolean));
  heading(); on(window, "unit", heading);

  // --- chart ----------------------------------------------------------------------------------------------
  const la = rec.path.map(p => p[0]), lo = rec.path.map(p => p[1]), c0 = Math.cos(la[0] * rad), room_ = Math.max(0.03, 0.14 * Math.max(Math.max(...la) - Math.min(...la), (Math.max(...lo) - Math.min(...lo)) * c0));
  const home = { w: Math.min(...lo) - room_ / c0, e: Math.max(...lo) + room_ / c0, s: Math.min(...la) - room_, n: Math.max(...la) + room_ };
  const chart = el("div", { style: { height: "clamp(330px, 44vw, 600px)" } }), layers = localLayers(() => map.draw(), !ca), show = { strip: true, points: true, photo: false };
  let strips = [], spin = 0;
  const map = new ChartMap(chart, home, {
    under(g, m) { photo?.draw(g, m); layers.under(g, m); if (show.strip) for (const s of strips) { g.beginPath(); s.edge.forEach(([a, o], k) => k ? g.lineTo(m.x(o), m.y(a)) : g.moveTo(m.x(o), m.y(a))); g.closePath(); if (m.photo) { g.strokeStyle = efInk(s.r); g.lineWidth = 1.6; g.stroke(); } else { g.fillStyle = efInk(s.r, 0.62); g.fill(); } } today?.draw(g, m); },
    moved(m) { photo?.ask(m); },
    over(g, m) {
      const pts = rec.path.map(([a, o]) => [m.x(o), m.y(a)]), now = pass.spot(pass.sAt(clock)), x = m.x(now.lon), y = m.y(now.lat);
      layers.over(g, m, [[x - 16, y - 16, x + 16, y + 16], ...pts.slice(1).flatMap((q, k) => { const p = pts[k], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 12); return Array.from({ length: n + 1 }, (_, j) => { const u = p[0] + (q[0] - p[0]) * j / n, v = p[1] + (q[1] - p[1]) * j / n; return [u - 5, v - 5, u + 5, v + 5]; }); })]);
      g.lineCap = g.lineJoin = "round"; for (const [c, w] of [[ink("water", 0.9), 4.4], [ink("ink"), 1.7]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(...p) : g.moveTo(...p)); g.lineTo(pts.at(-1)[0] + 0.01, pts.at(-1)[1]); g.stroke(); }
      if (show.points && points.length) drawPoints(g, m, points, dot);
      if (site) { const sx = m.x(site.lon), sy = m.y(site.lat); for (const [c, w] of [[ink("water", 0.9), 5], [ink("aurora"), 2]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(sx - 11, sy); g.lineTo(sx + 11, sy); g.moveTo(sx, sy - 11); g.lineTo(sx, sy + 11); g.stroke(); } g.beginPath(); g.arc(sx, sy, 5.5, 0, 7); g.stroke(); }
      cyclone(g, x, y, 8, { fill: efInk(now.leg.r), paper: ink("water"), turn: spin });
    },
    hover(a, o, e, p) { const q = p && show.points ? pointAt(map, points, p) : null; if (q !== dot) { dot = q; map.paint(); } q ? pointTip(e, q) : tip(null); },
    tap(a, o) { place(a, o); },
  }, { label: `Track of the ${title} tornado`, limit: 16000, ruler: true });
  map.grip.classList.add("aim");

  /** Strips where the model gust reaches each class, as outlines in lat/lon. */
  function makeStrips() {
    strips = [];
    for (const l of pass.legs) {
      const o = pass.vortex((l.s0 + l.s1) / 2, rules), at = [l.s0, ...pass.s.filter(s => s > l.s0 + 0.01 && s < l.s1 - 0.01), l.s1];
      EF_LIMITS.forEach((lim, r) => {
        const [right, left] = r ? reach(o, lim * MPH) : [o.right, o.left]; if (right + left < 1) return;
        const side = m => at.map(s => { const p = pass.spot(s), q = pass.spot(Math.min(pass.km, s + 1e-6)), h = Math.atan2(Math.sin(p.heading) + Math.sin(q.heading), Math.cos(p.heading) + Math.cos(q.heading)); return [p.lat + m * Math.cos(h) / M_DEG, p.lon - m * Math.sin(h) / (M_DEG * Math.cos(p.lat * rad))]; });
        strips.push({ r, edge: [...side(left + o.shift), ...side(o.shift - right).reverse()] });
      });
    }
    strips.sort((a, b) => a.r - b.r);
  }

  // --- time and side panels -----------------------------------------------------------------------------------
  const trace = el("canvas", { "aria-hidden": "true", style: { width: "100%", height: "92px" } }), traceBox = el("div", { style: { cursor: "ew-resize", "touch-action": "pan-y", "margin-top": "14px" } }, trace);
  const slider = el("input", { type: "range", id: "minute", min: 0, max: pass.minutes, step: "any", value: clock, "aria-label": "Time" }), out = el("output", { for: "minute" }), gauges = el("dl", { class: "gauges" }), close = new Closeup(innerWidth < 700 ? 600 : 1000);
  const play = el("button", { class: "burgee", type: "button", onclick: () => { playing = !playing; if (playing && clock >= pass.minutes) clock = 0; play.textContent = playing ? "Pause" : "Play"; } }, "Play"), halt = () => { playing = false; play.textContent = "Play"; };
  function drawTrace() {
    const [g, W, H] = fit(trace), l = 60, b = H - 20, topV = Math.max(210, ...pass.legs.map(q => rules.gust ?? q.gust)) * 1.08, X = s => l + s / Math.max(pass.km, 1e-6) * (W - l - 8), Y = v => b - v / topV * (b - 6);
    g.clearRect(0, 0, W, H); g.font = `500 13px "Sofia Sans", sans-serif`; g.textBaseline = "middle"; g.textAlign = "right"; g.lineWidth = 1;
    for (const v of [EF_LIMITS[0], EF_LIMITS[3], EF_LIMITS[5]]) { g.strokeStyle = ink("ink", 0.16); g.beginPath(); g.moveTo(l, Math.round(Y(v)) + 0.5); g.lineTo(W - 8, Math.round(Y(v)) + 0.5); g.stroke(); g.fillStyle = ink("ink"); g.fillText(windMph(v, true), l - 7, Y(v)); }
    for (const q of pass.legs) { const v = rules.gust ?? q.gust; g.fillStyle = efInk(ratingOf(v * MPH)); g.fillRect(X(q.s0), Y(v), Math.max(1.5, X(q.s1) - X(q.s0) - 1), b - Y(v)); if (q.name && X(q.s1) - X(q.s0) > g.measureText(q.name).width + 8) { g.textAlign = "center"; g.fillStyle = ink("ink"); g.fillText(q.name.replace(/ (County|Parish)$/, ""), (X(q.s0) + X(q.s1)) / 2, b + 11); g.textAlign = "right"; } }
    g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(l, b + 0.5); g.lineTo(W - 8, b + 0.5); g.stroke(); const x = X(pass.sAt(clock)); g.strokeStyle = ink("aurora"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, b); g.stroke();
  }
  const grab = e => { const c = trace.getBoundingClientRect(); setClock((e.clientX - c.left - 60) / (c.width - 68) * pass.minutes); };
  traceBox.addEventListener("pointerdown", e => { traceBox.setPointerCapture(e.pointerId); halt(); grab(e); }); traceBox.addEventListener("pointermove", e => e.buttons && grab(e)); slider.addEventListener("input", () => { halt(); setClock(+slider.value); });
  const bearing = h => (90 - h / rad + 360) % 360;
  function refresh() {
    const p = pass.spot(pass.sAt(clock)), o = pass.vortex(p.s, rules), g = (k, v) => v && [el("dt", {}, k), el("dd", {}, v)], minute = T.t[i] + clock;
    slider.value = clock; out.value = T.dur[i] ? dateOf(minute).toISOString().slice(11, 16) + " UTC" : `${far(p.s / 1.609344)} from touchdown`;
    gauges.replaceChildren(...[g("Position", latlon(p.lat, p.lon)), g("County", p.leg.name?.replace(/ County$/, "")), g("Rated here", efName(p.leg.r, T.t[i], T.land.from)), g("Strongest gust in the model", wind(o.s / KT + o.move / KT)), g("Moving", pass.km > 0.2 ? `${compass(bearing(p.heading))} at ${wind(o.move / KT)}${pass.moveKnown || rules.move ? "" : ", assumed"}` : null), g("Core radius in the model", metric() ? `${count(o.r)} m` : `${count(o.r / YARD)} yd`), g("Pressure drop in the center", `${count(drop(o, 0) / 100)} hPa`)].filter(Boolean).flat());
    let rel = null; if (site) { const c = Math.cos(p.lat * rad) * M_DEG, e = (site.lon - p.lon) * c, n = (site.lat - p.lat) * M_DEG, ch = Math.cos(p.heading), sh = Math.sin(p.heading); rel = [e * ch + n * sh, -e * sh + n * ch - o.shift]; }
    close.set(o, p.heading, rel); drawTrace(); map.paint();
  }
  const setClock = m => { clock = Math.min(pass.minutes, Math.max(0, m)); refresh(); };

  // --- a spot ----------------------------------------------------------------------------------------------------
  const latIn = el("input", { id: "spot-lat", inputmode: "decimal", size: 9 }), lonIn = el("input", { id: "spot-lon", inputmode: "decimal", size: 9 }), spotChart = el("canvas", { style: { width: "100%", height: "330px" }, role: "img", "aria-label": "Gust, direction and pressure while the tornado passes" }), spotFacts = el("dl", { class: "block" });
  const offset = el("input", { type: "range", id: "spot-off", min: -100, max: 100, step: 1, value: 0 }), offOut = el("output", { for: "spot-off" }), widest = Math.max(300, ...pass.legs.map(l => l.width * YARD)) * 0.9;
  for (const q of [latIn, lonIn]) q.addEventListener("change", () => { const a = parseFloat(latIn.value), b = parseFloat(lonIn.value); if (Math.abs(a) <= 90 && Math.abs(b) <= 180) place(a, b); });
  offset.addEventListener("input", () => { const m = Math.sign(offset.value) * (offset.value / 100) ** 2 * widest, p = pass.spot(site.s), h = p.heading; place(p.lat - m * Math.cos(h) / M_DEG, p.lon + m * Math.sin(h) / (M_DEG * Math.cos(p.lat * rad)), true); });
  function place(lat, lon, slid) { const n = pass.nearest(lat, lon); site = { lat, lon, s: n.s, left: n.left }; latIn.value = lat.toFixed(4); lonIn.value = lon.toFixed(4); if (!slid) offset.value = -Math.sign(n.left) * Math.min(100, Math.sqrt(Math.abs(n.left) / widest) * 100); measure(); refresh(); }
  const meters = m => metric() ? `${count(Math.abs(m))} m` : `${count(Math.abs(m) / YARD)} yd`;
  function measure() {
    const o = pass.vortex(site.s, rules), y = site.left - o.shift, span = Math.min(240, Math.max(12, (Math.abs(y) * 1.2 + 7 * o.r) / o.move)), rows = history(o, y, { step: span / 300, span }), peak = rows.reduce((a, r) => r.v > a.v ? r : a), low = Math.max(...rows.map(r => r.p)), over = v => rows.filter(r => r.v >= v * MPH).length * span / 300;
    site.o = o; site.rows = rows; site.span = span; site.h = pass.spot(site.s).heading; site.from = r => (bearing(site.h + r.to * rad) + 180) % 360; offOut.value = Math.abs(site.left) < 1 ? "on it" : `${meters(site.left)} to the ${site.left > 0 ? "left" : "right"}`;
    const r = ratingOf(peak.v), strong = rows.filter(q => q.v >= Math.min(40 * MPH, peak.v * 0.6)), a = strong[0], z = strong.at(-1), when = T.dur[i] ? dateOf(T.t[i] + site.s / Math.max(pass.km, 1e-6) * pass.minutes).toISOString().slice(11, 16) + " UTC" : null;
    spotFacts.replaceChildren(...[figure("Strongest gust here", wind(peak.v / KT), r < 0 ? "Below the EF scale" : `As in an ${["EF0", "EF1", "EF2", "EF3", "EF4", "EF5"][r]}`), figure(`Time over ${windMph(65)}`, `${over(65).toFixed(over(65) < 10 ? 1 : 0)} s`, when && `Closest at ${when}`), figure("Wind turns", `${compass(site.from(a))} to ${compass(site.from(z))}`, "The direction it blows from"), figure("Pressure falls by", `${(low / 100).toFixed(low < 1000 ? 1 : 0)} hPa`, `${(low / 6894.76).toFixed(2)} psi`)]);
    drawSpot();
  }
  const drawSpot = () => site?.rows && passChart(spotChart, { rows: site.rows, span: site.span, way: r => site.h + r.to * rad });
  const slide = (id, name, min, max, step, value, text) => { const q = el("input", { type: "range", id, min, max, step }), o = el("output", { for: id }), set = () => { q.value = value(); o.value = text(+q.value); }; return { q, set, row: el("label", { class: "slide", for: id }, el("span", {}, name + " ", o), q) }; };
  const legNow = () => pass.spot(site?.s ?? 0), S = [
    slide("m-gust", "Strongest gust", 65, 320, 1, () => rules.gust ?? legNow().leg.gust, v => windMph(v)), slide("m-move", "Forward speed", 5, 80, 1, () => rules.move ?? pass.move / MPH, v => windMph(v)),
    slide("m-r", "Core radius", 10, 1000, 5, () => rules.r ?? pass.vortex(site?.s ?? 0, rules).r, v => metric() ? `${count(v)} m` : `${count(v / YARD)} yd`), slide("m-in", "Inflow angle", 0, 70, 1, () => rules.inflow ?? 30, v => `${v}°`), slide("m-dec", "Decay outside the core", 0.5, 1, 0.01, () => rules.decay ?? 0.6, v => v.toFixed(2))];
  ["gust", "move", "r", "inflow", "decay"].forEach((k, n) => S[n].q.addEventListener("input", () => { rules = { ...rules, [k]: +S[n].q.value }; changed(); }));
  const profile = cells("m-shape", "Shape of the wind profile", Object.entries(SHAPES).map(([k, v]) => [k, v.name]), "rankine", v => { rules = { ...rules, shape: v }; changed(); });
  const reset = el("button", { class: "burgee plain", type: "button", onclick: () => { rules = {}; profile.querySelector("input").checked = true; changed(); } }, "Back to the record");
  let later; function changed() { S.forEach(s => s.set()); S[4].row.hidden = (rules.shape ?? "rankine") !== "rankine"; measure(); refresh(); clearTimeout(later); later = setTimeout(() => { makeStrips(); if (drawn) modelGusts(points, pass, rules); today?.recount(); map.draw(); }, 60); }
  const spotCsv = () => [`# ${title}, ${dateOf(T.t[i]).toISOString().slice(0, 10)}, ${rated(T, i)}. Model estimate, not a measurement.`, `# Spot ${site.lat.toFixed(5)}, ${site.lon.toFixed(5)}; ${SHAPES[rules.shape ?? "rankine"].name} vortex; strongest gust ${(site.o.s + site.o.move).toFixed(1)} m/s, forward speed ${site.o.move.toFixed(1)} m/s, core radius ${site.o.r.toFixed(0)} m, inflow ${rules.inflow ?? 30} deg`, "seconds_from_closest,gust_ms,gust_mph,from_deg,pressure_change_pa", ...site.rows.map(r => [r.t.toFixed(2), r.v.toFixed(2), (r.v / MPH).toFixed(1), Math.round(site.from(r)), (-r.p).toFixed(0)].join(","))].join("\n");

  // --- page ----------------------------------------------------------------------------------------------------------
  const zone = rec.z, st = T.states[T.s[i]], day = dateOf(T.t[i]), when = `${day.getUTCHours() + zone < 0 ? new Date(+day + zone * 3600e3).getUTCDate() : day.getUTCDate()} ${new Date(+day + zone * 3600e3).toLocaleDateString("en-GB", { timeZone: "UTC", month: "long", year: "numeric" })}`;
  const local = T.dur[i] ? `${localTime(T.t[i], zone, st, year).replace(/ [A-Z]{2,5}$/, "")} to ${localTime(end, zone, st, year)}` : localTime(T.t[i], zone, st, year), utc = `${day.toISOString().slice(11, 16)}${T.dur[i] ? " to " + dateOf(end).toISOString().slice(11, 16) : ""} UTC`, sameDay = daySlug(T, dayOf(T.t[i]));
  const states = [st, ...(T.also.get(i) ?? []).map(k => T.states[k])], tick = (key, name) => el("label", { class: "tick" }, el("input", { type: "checkbox", id: "lay-" + key, checked: show[key], onchange: e => { show[key] = e.target.checked; map.draw(); } }), name);
  const layerRow = el("div", { class: "layers", style: { margin: 0 } }, tick("strip", "Gust strips from the model"));
  if (rec.img) {                                                              // photos from the air, down to single trees
    const said = el("span", { class: "note", role: "status" }); photo = new canada.Aerial(rec.img, () => map.draw(), t => { said.textContent = t; });
    layerRow.append(el("label", { class: "tick" }, el("input", { type: "checkbox", id: "lay-photo", onchange: e => { photo.on = map.photo = show.photo = e.target.checked; map.limit = photo.on || show.houses ? 700000 : 16000; if (photo.on) map.show(photo.frame(home), true); else { said.textContent = ""; if (map.k > map.limit) map.show(home, true); } map.draw(); } }), "Aerial photograph"), said);
  }
  if (pass.km > 0.05 || T.w[i]) today = todaySection({ pass, year, yards: T.w[i], drawn, us: !ca, rules: () => rules, slug: slug(T, i), title, show(yes) { show.houses = yes; map.limit = yes || photo?.on ? 700000 : 16000; if (!yes && map.k > map.limit) map.show(home, true); else if (yes) chart.scrollIntoView({ behavior: "smooth", block: "center" }); map.draw(); } });
  const radar = T.sharp[i] ? radarSection({ passage: pass, start: T.t[i], sites: radars.sites, title }) : null;             // without a time there is nothing to look for
  room.append(
    el("header", { class: "lead" }, el("p", { class: "crumb" }, el("a", { href: "#" + many }, "All years"), " / ", el("a", { href: `#${many}-${year}` }, `Tornadoes of ${year}${ca ? ", Canada" : ""}`), " / ", el("a", { href: "#" + sameDay }, "The whole day")),
      el("div", { class: "row", style: { "align-items": "center", gap: "14px" } }, el("h1", { "data-year": year }, title), el("span", { class: "big" }, badge(T, i))),
      el("p", { class: "when" }, ca ? canada.when(T, i, rec) : `${when}, ${local} (${utc}). ${states.length > 1 ? "Crossed " + states.slice(0, -1).join(", ") + " and " + states.at(-1) + "." : ""}`)),
    el("section", { class: "band" }, figures, ca ? canada.remarks(T, i, pass, rec) : remarks(T, i, pass, year, rec),
      el("div", { class: "row between", style: { margin: "24px 0 12px" } }, layerRow, efKey(!ca)),
      el("div", { class: "bench" }, el("div", {}, chart, pass.km > 0.3 && [traceBox, el("div", { class: "player", style: { "margin-top": "2px" } }, play, el("label", { class: "slide" }, slider), out)]),
        el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, "Close up"), close.box, el("p", { class: "note", style: { "margin-top": "6px" } }, `Wind over the ground in the model, ${PACE} times real speed. Dashed: the core. The line shows the way it moves.`)), el("div", { class: "panel" }, el("h3", {}, "At this moment"), gauges)))),
    el("section", { class: "band blue" }, el("h2", {}, "Wind at a spot"),
      el("div", { class: "sitehead" }, el("p", { class: "prose" }, "Click the chart, type a position or slide away from the track to feel the tornado pass. The history comes from a round vortex made to match the rating, the forward speed and the path width. Use it to see what the numbers imply, not for design."),
        el("div", { class: "row" }, el("label", { class: "field", for: "spot-lat" }, "Latitude", latIn), el("label", { class: "field", for: "spot-lon" }, "Longitude", lonIn), el("label", { class: "slide", for: "spot-off", style: { flex: "1 1 220px" } }, el("span", {}, "From the track: ", offOut), offset))),
      spotFacts, el("div", { class: "bench", style: { "margin-top": "18px" } }, spotChart, el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, "Change the tornado"), el("div", { style: { margin: "4px 0 8px" } }, profile), S.map(s => s.row), el("div", { class: "actions" }, reset, el("button", { class: "burgee plain", type: "button", onclick: e => giveFile(`${slug(T, i)}-spot.csv`, spotCsv(), e.target) }, "Save as CSV"),
        el("button", { class: "burgee", type: "button", onclick: () => { const o = site.o; state.pass = { title, gust: (o.s + o.move) / MPH, move: o.move / MPH, r: o.r, off: o.shift - site.left, shape: rules.shape, inflow: rules.inflow, decay: rules.decay }; location.hash = "tornado-house"; } }, "Put a house here")))))),
    surveySection({ T, i, pass, file, rec, known: drawn, title, rules: () => rules, place, slug: slug(T, i), ready: some => { points = some; layerRow.append(tick("points", `Damage points (${count(some.length)})`)); map.draw(); } }) ?? "",
    radar ?? "", air(), groundPictures({ T, i, pass, images: images[id], title, more: ca ? canada.aerialFigures(rec.img, pass, title) : [] }) ?? "", today?.node ?? "",
    ...(ca ? [canada.report(T, i, rec), canada.lossBand(T, i, rec, losses, states), canada.sources(T, i, rec, losses, radar)] : [report(T, i, rec, file, pieces, names), lossBand(T, i, rec, losses, id, year, states), sources(T, i, rec, id, year, rules, images[id], losses)]));

  /** What airports and balloons around it measured, when somebody asks. */
  function air() {
    const begin = +dateOf(T.t[i]), at = s => begin + (pass.km > 0.05 ? s / pass.km : 0) * (T.dur[i] || 0) * 6e4, known = T.dur[i] > 0, old = T.y[i] < 2010, from = ca ? [old ? "eccc" : "ntp"] : ["spcList", "stormEvents", ...(rec.line ? ["dat"] : [])];
    return airSection({ kind: "tornado", title: `${title} tornado, ${new Date(begin).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} (UTC)`, slug: slug(T, i), begin, end: begin + (T.dur[i] || 0) * 6e4, line: rec.path, record: rec, nearest: (a, o) => { const n = pass.nearest(a, o), p = pass.spot(n.s); return { km: n.d, at: at(n.s), lat: p.lat, lon: p.lon }; },
      facts: [["Rating", rated(T, i)], ["Strongest wind, estimated from damage", T.mph[i] ? ca ? `${Math.round(T.mph[i] * 1.609344)} km/h` : `${Math.round(T.mph[i])} mph` : "not on record"], ["Begin", `${new Date(begin).toISOString().slice(0, 16)}Z`], ["On the ground", known ? `${T.dur[i]} min` : "end not on record"], ["Path length", T.l[i] ? ca ? `${+(T.l[i] * 1.609344).toFixed(2)} km` : `${+T.l[i].toFixed(2)} mi` : "not on record"], ["Path width", T.w[i] ? ca ? `${Math.round(T.w[i] * 0.9144)} m` : `${Math.round(T.w[i])} yd` : "not on record"], ["Deaths", T.dead[i]], ["Injuries", T.hurt[i] ?? 0]],
      sources: [...from.filter(k => REFS[k]).map(k => `${REFS[k].text} ${REFS[k].url}`), ...(ca ? [old ? "Used under the Open Government Licence - Canada." : "License of the record of this tornado: CC BY-NC 4.0, so not for commercial use."] : [])] });
  }
  makeStrips(); const p0 = pass.spot(middle(pass)); place(p0.lat, p0.lon); S.forEach(s => s.set());
  keepDrawn(trace, drawTrace); keepDrawn(spotChart, () => { if (site) measure(); refresh(); S.forEach(s => s.set()); });

  let last = performance.now(), idle = false; const gone = pageSignal(), pace = pass.minutes / 18;
  new IntersectionObserver(e => { idle = !e.some(q => q.isIntersecting); }).observe(chart);
  (function frame(now) {
    if (gone.aborted) return; requestAnimationFrame(frame); const dt = Math.min(0.06, (now - last) / 1000); last = now; if (idle || document.hidden || scrolling()) return;
    if (playing) { clock = Math.min(pass.minutes, clock + dt * pace); if (clock >= pass.minutes) halt(); refresh(); }
    if (!calm()) { close.step(dt); spin += dt * 5; if (!playing) map.paint(); }
  })(last);
  if (calm()) for (let k = 0; k < 30; k++) close.step(0.03);
}
/** Middle of the strongest piece, km from touchdown. */
const middle = p => (p.top.s0 + p.top.s1) / 2;

function remarks(T, i, pass, year, rec) {
  const said = [];
  if (rec.line) said.push("The track is the line the surveyors drew."); else if (pass.km > 1) said.push("The track is a straight line between the points on record; the real path can lie several hundred meters to the side.");
  if (T.guess.has(i)) said.push("This rating was not given at the time. The Storm Prediction Center estimated it later from path length and damage.");
  if (T.id[i] < 0) said.push("NOAA's detailed files have no entry for this tornado, so there is no text and no end time.");
  if (!pass.moveKnown && pass.km > 0.4) said.push("The record gives no usable end time, so the model moves it at 35 mph.");
  if (year < 1995 && T.w[i]) said.push("Until 1994 the width on record is a mean along the path, later the greatest.");
  if (T.l[i] > 100 && year < 1980) said.push("A track this long from this time may be several tornadoes in a row.");
  return said.length ? el("p", { class: "note", style: { "margin-top": "10px" } }, said.join(" ")) : null;
}

function report(T, i, rec, file, pieces, names) {
  if (!pieces.length) return "";
  const text = pieces.filter(p => p.text), same = new Set(text.map(p => p.text)).size === 1, day = rec.ep && file.episodes[rec.ep], hhmm = m => dateOf(m).toISOString().slice(11, 16);
  const paras = t => t.split("\n").map(q => el("p", { class: "prose" }, q)), many = pieces.length > 1;
  const table = many && el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["Where", "UTC", "Rating", "Survey wind", "Length", "Width", "Deaths", "Injuries", "Damage"].map((h, k) => el("th", { class: k ? "r" : null, scope: "col" }, h)))), el("tbody", {}, pieces.map(p => el("tr", {}, el("td", {}, `${p.name}${p.from && p.to ? `, ${p.from}${p.to !== p.from ? " to " + p.to : ""}` : ""}`),
    ...[p.e > p.b ? `${hhmm(p.b)} to ${hhmm(p.e)}` : hhmm(p.b), efName(p.r, p.b), p.mph ? windMph(p.mph) : "", p.len ? far(p.len) : "", p.wid ? across(p.wid) : "", p.dead || "", p.hurt || "", p.usd ? damageText(p.usd, T.y[i]) : ""].map(v => el("td", { class: "r" }, String(v))))))));
  if (!table && !text.length && !day) return "";
  return el("section", { class: "band" }, el("h2", {}, "The survey"), table, text.length ? el("div", { style: { "margin-top": table ? "18px" : "10px" } }, same ? paras(text[0].text) : text.map((p, k) => el("details", { open: k === 0 || text.length < 3 }, el("summary", {}, p.name), paras(p.text)))) : null,
    day && el("details", { style: { "margin-top": "10px" } }, el("summary", {}, "The weather of the day"), paras(day)), el("p", { class: "note", style: { "margin-top": "12px" } }, "Texts are those of the National Weather Service in NOAA Storm Events", rec.wfo ? `, office ${rec.wfo}` : "", ". Places are given as distance and direction in the original."));
}

const PLACES = { "Mobile/Trailer Home": "in mobile homes", "Permanent Home": "in houses", "Vehicle/Towed Trailer": "in vehicles", "Permanent Structure": "in other buildings", "Outside/Open Areas": "outdoors", "Long Span Roof": "in large halls or stores", Business: "in businesses", Church: "in churches", School: "in schools", Camping: "camping", "Under Tree": "under trees", "In Water": "in water", "Ball Field": "on a ball field", "Heavy Equipment/Construction": "at construction sites" };
function lossBand(T, i, rec, losses, id, year, states) {
  const rows = [], source = pieces => el("a", { href: `https://www.ncdc.noaa.gov/stormevents/eventdetails.jsp?id=${pieces}` }, "NOAA Storm Events"), first = rec.in?.[0]?.ev;
  if (T.usd[i]) rows.push(["Property damage", damageText(T.usd[i], year), states.join(", "), year < 1996 ? "Recorded as a class, not an amount" : "Estimate made soon after the event, dollars of the year. Usually below the final cost", source(first)]);
  if (rec.crop) rows.push(["Crop damage", damageText(rec.crop, year), states.join(", "), "Estimate, dollars of the year", source(first)]);
  const died = Object.entries(rec.died ?? {}), told = died.filter(([k]) => PLACES[k]).map(([k, v]) => `${v} ${PLACES[k]}`), blank = died.filter(([k]) => !PLACES[k]).reduce((s, [, v]) => s + v, 0);
  if (T.dead[i]) rows.push(["Deaths", count(T.dead[i]), states.join(", "), told.length ? `${told.join(", ")}${blank ? `, ${blank} not recorded` : ""}` : "Direct deaths", first ? source(first) : el("a", { href: "https://www.spc.noaa.gov/wcm/" }, "Storm Prediction Center")]);
  for (const r of losses?.rows?.filter(r => r.page === "tornado-" + id) ?? []) rows.push([r.what, r.value, r.area, r.note, el("a", { href: losses.refs[r.ref].url }, losses.refs[r.ref].short)]);
  const big = losses?.outbreaks.find(o => o.days.includes(dayStamp(dayOf(T.t[i]))));
  if (big && T.r[i] >= 2) rows.push(["Whole outbreak", money(big.then * 1e9), "United States", `${big.name}. ${money(big.cost * 1e9)} in ${losses.priceYear} dollars, insured and uninsured, all tornadoes, hail and wind of these storms`, el("a", { href: "https://doi.org/10.25921/stkw-7w73" }, "NOAA NCEI Billion-Dollar Disasters")]);
  return el("section", { class: "band buff" }, el("h2", {}, "Losses and insurance"), rows.length ? el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Amount", "Where", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, k) => el("td", { style: k === 1 ? { "font-weight": 600, "white-space": "nowrap" } : null }, v))))))) : el("p", { class: "prose" }, "No deaths and no damage figure on record for this tornado."));
}

function sources(T, i, rec, id, year, rules, images, losses) {
  const keys = ["spcList", "stormEvents", "efscale", "wurman", "gillmeier", "baker", "karstens"]; if (year >= 1991) keys.push("nexrad", "pyart"); if (year >= 2008) keys.push("dat"); if (year >= 2013) keys.push("hls"); if (images?.some(p => p.kind === "aerial")) keys.push("eri"); if (images?.some(p => p.kind === "sentinel")) keys.push("sentinel");
  const seen = losses?.rows?.filter(r => r.page === "tornado-" + id).map(r => r.ref) ?? [];
  const csv = () => ["order,lat,lon", ...rec.path.map((p, k) => [k, ...p].join(","))].join("\n");
  return el("section", { class: "band" }, el("h2", {}, "Sources"), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${slug(T, i)}-track.csv`, csv(), e.target) }, "Save the track as CSV"), rec.in?.[0] && el("a", { href: `https://www.ncdc.noaa.gov/stormevents/eventdetails.jsp?id=${rec.in[0].ev}` }, "Official entry in NOAA Storm Events")),
    el("ol", { class: "refs", style: { "margin-top": "14px" } }, keys.filter(k => REFS[k]).map(k => el("li", {}, cite(REFS[k]))), [...new Set(seen)].map(k => el("li", {}, losses.refs[k].text + " ", el("a", { href: losses.refs[k].url }, losses.refs[k].url)))),
    el("p", { class: "note", style: { "margin-top": "12px" } }, T.id[i] > 0 ? `Storm Events number${rec.in.length > 1 ? "s" : ""} ${rec.in.map(p => p.ev).join(", ")}.` : "From the Storm Prediction Center list only."));
}
