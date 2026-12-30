// One year of tornadoes: every track on one chart, a strip of days, a player and the list.

import { loadIf, el, on, efInk, efName, count, money, far, across, suggestUnit, tip, windMph } from "../state.js";
import { allTornadoes, counties, placeName, slug, range, inState, dayOf, dayDate, daySlug, tornadoTip, dateOf, DAY, badge } from "../twisters.js";
import { plot, columns } from "../plots.js";
import { efKey, cells, figure, giveFile } from "../parts.js";
import { ChartMap, COUNTRY, drawTracks, nearestTrack, boxOf } from "../trackmap.js";

export default async function tornadoYear(room, year) {
  suggestUnit("mph"); year = +year;
  const [T, names, days] = await Promise.all([allTornadoes(), counties(), loadIf("data/tornado-days.json", {})]);
  if (year < T.first || year > T.last) { room.append(el("section", { class: "band" }, el("h1", {}, `Tornadoes of ${year}`), el("p", { class: "prose", style: { "margin-top": "12px" } }, `The record runs from ${T.first} to ${T.last}. `, el("a", { href: "#tornadoes" }, "Pick another year"), "."))); return; }
  const [first, end] = range(T, year), all = Array.from({ length: end - first }, (_, k) => first + k), title = i => placeName(T, i, names);
  const start = Date.UTC(year, 0, 1), day0 = dayOf(T.t[first]), sum = (list, key) => list.reduce((s, i) => s + T[key][i], 0);
  let state = -1, least = -1, clock = Infinity, playing = 0, lit = -1, some = all, drawn = all;

  // --- heading ----------------------------------------------------------------------------------------
  const figures = el("dl", { class: "block" }), busiest = () => { const m = new Map(); for (const i of all) m.set(dayOf(T.t[i]), (m.get(dayOf(T.t[i])) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]; };
  const heading = () => {
    const n = r => all.filter(i => T.r[i] >= r).length, [big, most] = busiest(), top = all.reduce((a, i) => T.r[i] > T.r[a] || (T.r[i] === T.r[a] && T.dead[i] > T.dead[a]) ? i : a), usd = sum(all, "usd");
    figures.replaceChildren(...[figure("Tornadoes", count(all.length), `${count(n(1))} of ${efName(1, T.t[first])} or stronger`), figure(`${efName(2, T.t[end - 1])} or stronger`, count(n(2)), `${n(4)} rated ${efName(4, T.t[end - 1])} or ${efName(5, T.t[end - 1])}`),
      figure("Deaths", count(sum(all, "dead")), `${count(sum(all, "hurt"))} injured`), figure("Busiest day", `${dayDate(big).getUTCDate()} ${MONTHS[dayDate(big).getUTCMonth()]}`, el("a", { href: "#" + daySlug(big) }, `${count(most)} tornadoes`)),
      figure("Strongest", efName(T.r[top], T.t[top]), el("a", { href: "#" + slug(T, top) }, title(top))), year >= 1996 && figure("Property damage", money(usd), "NOAA estimates, dollars of the year")].filter(Boolean));
  };
  heading(); on(window, "unit", heading);
  const step = (y, name, mark) => y >= T.first && y <= T.last ? el("a", { class: "key", href: `#tornadoes-${y}`, "aria-label": `${name}, ${y}` }, mark) : null;

  // --- chart ----------------------------------------------------------------------------------------------
  const chart = el("div", { style: { height: "clamp(280px, 43vw, 580px)" } });
  const map = new ChartMap(chart, COUNTRY, {
    over(g) {
      const live = clock < Infinity, fresh = live ? drawn.filter(i => T.t[i] > clock - 3 * DAY) : [];
      drawTracks(g, map, T, drawn, { width: map.k > 40 ? 2.6 : 1.9, alpha: lit >= 0 || live ? 0.35 : 0.95 });
      if (live) drawTracks(g, map, T, fresh, { width: 2.8, halo: true });
      if (lit >= 0) drawTracks(g, map, T, [lit], { width: 4.2, halo: true });
    },
    hover(a, o, e, p) { const i = p ? nearestTrack(map, T, drawn, p) : -1; if (i !== lit) { lit = i; map.grip.classList.toggle("hit", i >= 0); map.paint(); } i >= 0 ? tornadoTip(e, T, i, title(i)) : tip(null); },
    tap(a, o, e, p) { const i = nearestTrack(map, T, drawn, p); if (i >= 0) location.hash = slug(T, i); },
  }, { label: `Tornado tracks of ${year}`, limit: 1200 });

  // --- days -------------------------------------------------------------------------------------------------
  const strip = plot("Day by day", "", { size: "wide", table: () => [["Day", "Tornadoes", "EF1+", "Deaths"], byDay().filter(d => d.n).map(d => [dayDate(d.day).toISOString().slice(0, 10), d.n, d.n - d.weak, d.dead])] });
  const byDay = () => { const last = dayOf(T.t[end - 1]), v = Array.from({ length: Math.max(365, last - day0 + 1) }, (_, k) => ({ day: Math.floor((start - Date.UTC(1950, 0, 1)) / 864e5) + k, n: 0, weak: 0, mid: 0, dead: 0 })); for (const i of some) { const d = v[dayOf(T.t[i]) - v[0].day]; if (!d) continue; d.n++; if (T.r[i] < 1) d.weak++; else if (T.r[i] < 3) d.mid++; d.dead += T.dead[i]; } return v; };
  const drawDays = columns(strip.body, () => byDay().map(d => ({ x: d.day, parts: [[d.n - d.weak - d.mid, "var(--c3)"], [d.mid, "var(--c1)"], [d.weak, "var(--ts)"]], go: d.n ? daySlug(d.day) : null, tip: [days[daySlug(d.day).slice(10)] ?? "", dayDate(d.day).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }), `${count(d.n)} tornadoes, ${count(d.n - d.weak)} of EF1 or stronger`, d.dead ? `${count(d.dead)} deaths` : ""].filter(Boolean) })), {
    height: 170, label: `Tornadoes per day in ${year}`, yName: count, xTicks: d => MONTHS.map((_, m) => d[0].x + Math.round((Date.UTC(year, m, 1) - start) / 864e5)), xName: x => MONTHS[dayDate(x).getUTCMonth()] });

  // --- filters and player --------------------------------------------------------------------------------------
  const where = el("select", { id: "year-state", onchange: e => { state = +e.target.value; filter(); map.home = state < 0 ? COUNTRY : boxOf(T, some.length ? some : all, 4); map.show(map.home, true); } }, el("option", { value: -1 }, "All states"),
    [...new Set(all.flatMap(i => [T.s[i], ...(T.also.get(i) ?? [])]))].map(k => [T.states[k], k]).sort((a, b) => a[0].localeCompare(b[0])).map(([n, k]) => el("option", { value: k }, n)));
  const strength = cells("year-least", "Weakest rating to show", [[-1, "All"], [1, "EF1+"], [2, "EF2+"], [3, "EF3+"], [4, "EF4+"]], -1, v => { least = v; filter(); });
  const play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : go() }, "Play the year"), out = el("output", { for: "year-clock" });
  const slider = el("input", { type: "range", id: "year-clock", min: 0, max: 1000, value: 1000, "aria-label": "Date" }), t0 = T.t[first], t1 = T.t[end - 1];
  const upto = () => { drawn = clock === Infinity ? some : some.filter(i => T.t[i] <= clock); out.value = clock === Infinity ? "Whole year" : dateOf(clock).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }); map.paint(); };
  slider.addEventListener("input", () => { stop(); clock = +slider.value >= 1000 ? Infinity : t0 + (t1 - t0) * slider.value / 1000; upto(); });
  function go() { if (clock === Infinity) clock = t0; lit = -1; play.textContent = "Pause"; const pace = (t1 - t0) / 24000; let last = performance.now(); const tick = now => { clock += pace * Math.min(60, now - last); last = now; if (clock >= t1) { clock = Infinity; stop(); } slider.value = clock === Infinity ? 1000 : 1000 * (clock - t0) / (t1 - t0); upto(); if (clock < Infinity && playing) playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick); }
  function stop() { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the year"; }
  on(document, "visibilitychange", () => document.hidden && stop()); on(window, "hashchange", stop);

  // --- list -------------------------------------------------------------------------------------------------------
  const list = el("table", { class: "storms" }), more = el("div", { class: "actions" });
  let sort = "r", down = true, rows = 60;
  const COLS = [["r", "Tornado", i => T.r[i] * 1e6 + T.dead[i] * 1000 + T.l[i], 1], ["t", "Touchdown, UTC", i => T.t[i]], ["l", "Path length", i => T.l[i], 1], ["w", "Width", i => T.w[i], 1], ["dead", "Deaths", i => T.dead[i], 1], ["hurt", "Injuries", i => T.hurt[i], 1], ["usd", "Damage", i => T.usd[i], 1]];
  function table() {
    const key = COLS.find(c => c[0] === sort)[2], sorted = [...some].sort((a, b) => (key(a) - key(b) || a - b) * (down ? -1 : 1));
    list.replaceChildren(el("thead", {}, el("tr", {}, COLS.map(([id, name, , desc], k) => el("th", { class: k ? "r" : null, scope: "col", "aria-sort": sort === id ? (down ? "descending" : "ascending") : null }, el("button", { type: "button", onclick: () => { down = sort === id ? !down : !!desc; sort = id; table(); } }, name))))),
      el("tbody", {}, sorted.slice(0, rows).map(i => el("tr", { onpointerenter: () => { lit = i; map.paint(); }, onpointerleave: () => { lit = -1; map.paint(); } },
        el("td", {}, el("div", { class: "who" }, badge(T.r[i], T.t[i]), el("a", { href: "#" + slug(T, i) }, title(i)))), el("td", { class: "r", "data-l": "Touchdown" }, `${dateOf(T.t[i]).getUTCDate()} ${MONTHS[dateOf(T.t[i]).getUTCMonth()]}, ${dateOf(T.t[i]).toISOString().slice(11, 16)}`),
        el("td", { class: "r", "data-l": "Length" }, T.l[i] ? far(T.l[i]) : ""), el("td", { class: "r", "data-l": "Width" }, T.w[i] ? across(T.w[i]) : ""), el("td", { class: "r", "data-l": "Deaths" }, T.dead[i] ? count(T.dead[i]) : ""), el("td", { class: "r", "data-l": "Injuries" }, T.hurt[i] ? count(T.hurt[i]) : ""), el("td", { class: "r", "data-l": "Damage" }, T.usd[i] ? damageText(T.usd[i], year) : "")))));
    more.replaceChildren(...[some.length > rows && el("button", { class: "burgee plain", type: "button", onclick: () => { rows += 200; table(); } }, `Show ${count(Math.min(200, some.length - rows))} more of ${count(some.length)}`),
      el("button", { class: "burgee", type: "button", onclick: e => giveFile(`tornadoes-${year}.csv`, csv(T, some, title), e.target) }, "Save the list as CSV")].filter(Boolean));
  }
  function filter() { some = all.filter(i => inState(T, i, state) && T.r[i] >= least); rows = 60; upto(); drawDays(); table(); strip.refresh(); strip.sub(`Red: ${efName(3, t1)} and stronger. Amber: ${efName(1, t1)} and ${efName(2, t1)}. Blue: weaker or not rated. Click a day to open it.`); }

  room.append(
    el("section", { class: "band" }, el("p", { class: "crumb" }, el("a", { href: "#tornadoes" }, "All years")), el("div", { class: "titleyear" }, step(year - 1, "Previous year", "‹"), el("h1", {}, `Tornadoes of ${year}`), step(year + 1, "Next year", "›")),
      el("div", { style: { margin: "16px 0 22px" } }, figures), el("div", { class: "row between", style: { "margin-bottom": "12px" } }, el("div", { class: "row" }, el("label", { class: "field", for: "year-state" }, "State", where), strength), efKey()),
      chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), out),
      el("p", { class: "note", style: { "margin-top": "10px" } }, notes(T, year)), el("div", { class: "plots", style: { "margin-top": "26px" } }, strip.fig)),
    el("section", { class: "band", style: { "padding-top": "0" } }, el("h2", {}, "Tornadoes of the year"), el("p", { class: "note" }, "Press a heading to sort. Damage is a NOAA estimate for property, in dollars of the year; an empty cell means no estimate.", year < 1996 ? " Before 1996 it is only a class, so a range is shown." : ""), list, more));
  filter(); on(window, "unit", () => { table(); map.paint(); });
}
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Until 1995 damage was recorded as one of nine classes; the files hold a stand-in value for each. */
export function damageText(usd, year) {
  if (year >= 1996) return money(usd);
  const k = Math.floor(Math.log10(usd / 5) + 1e-9), lo = 5 * 10 ** k;
  return usd < 50 ? "under $50" : `${money(lo)} to ${money(lo * 10)}`;
}
function notes(T, year) {
  const said = ["Tracks are straight lines between the ends given in the Storm Prediction Center list."];
  if (year >= 1993 && year <= 1995) said.push("NOAA's detailed files miss many tornadoes of 1993 to 1995, so some pages of this year have no text.");
  if (year < 1954) said.push("In the first years of the record many tornadoes went unreported.");
  if (year === T.last) said.push(`This year's record runs to ${new Date(T.through + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" })}.`);
  return said.join(" ");
}
export const csv = (T, list, title) => ["id,touchdown_utc,place,state,rating,length_mi,width_yd,deaths,injuries,damage_usd,survey_wind_mph,start_lat,start_lon,end_lat,end_lon",
  ...list.map(i => [slug(T, i).slice(8), dateOf(T.t[i]).toISOString().slice(0, 16) + "Z", `"${title(i)}"`, `"${T.states[T.s[i]]}"`, T.r[i] < 0 ? "unknown" : efName(T.r[i], T.t[i]), T.l[i].toFixed(1), T.w[i], T.dead[i], T.hurt[i], T.usd[i] || "", T.mph[i] || "", T.a[i].toFixed(3), T.o[i].toFixed(3), T.b[i].toFixed(3), T.p[i].toFixed(3)].join(","))].join("\n");
