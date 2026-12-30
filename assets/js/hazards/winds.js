// Thunderstorm winds: one entry for every day with reports, from the Storm Prediction Center.

import { load, loadIf, el, on, ink, count, money, windMph, unitName, tip, strong, latlon, day } from "../state.js";
import { COUNTRY, dateAt, minuteAt } from "../record.js";
import { ChartMap } from "../map.js";
import { localLayers } from "../local.js";
import { plot, columns } from "../plots.js";
import { figure } from "../parts.js";
import { stories, table, section } from "../eventparts.js";
import { radarSection } from "../radar/view.js";
import { Passage } from "../twister.js";
import { minuteOf } from "../twisters.js";

const FROM = [0, 58, 75, 90, 105], TOKEN = ["ts", "c1", "c2", "c3", "c4"], classOf = mph => mph >= 105 ? 4 : mph >= 90 ? 3 : mph >= 75 ? 2 : mph >= 58 ? 1 : 0;
const hhmm = m => dateAt(m).toISOString().slice(11, 16);
const plural = (n, one, many = one + "s") => `${count(n)} ${n === 1 ? one : many}`;
/** Reports of one day as objects. */
const reports = (R, i, page) => (page.r ?? []).map(([t, a, o, mph, how]) => ({ i, t: R.t[i] + t, a: a / 100, o: o / 100, mph, how, k: classOf(mph) }));
const said = q => q.how === 2 ? `${windMph(q.mph)}, measured` : q.mph ? `${windMph(q.mph)}, estimated${q.how ? "" : " or measured"}` : "Damage, no speed given";
function drawReports(g, m, list, size = 1) {
  const s = m.seen, by = TOKEN.map(() => new Path2D()), ring = new Path2D();
  for (const q of list) { if (q.a < s.s || q.a > s.n || q.o < s.w || q.o > s.e) continue; const x = m.x(q.o), y = m.y(q.a), r = (1.5 + q.k * 0.75) * size; by[q.k].moveTo(x + r, y); by[q.k].arc(x, y, r, 0, 7); if (q.how === 2 && q.k > 1) { ring.moveTo(x + r + 1.6, y); ring.arc(x, y, r + 1.6, 0, 7); } }
  by.forEach((p, k) => { g.fillStyle = ink(TOKEN[k], k ? 0.92 : 0.6); g.fill(p); }); g.strokeStyle = ink("ink"); g.lineWidth = 1; g.stroke(ring);
}
const nearest = (m, list, [px, py]) => { let best = null, d = 12; for (const q of list) { const e = Math.hypot(m.x(q.o) - px, m.y(q.a) - py) - q.k; if (e < d) { d = e; best = q; } } return best; };

export default {
  path: "storm-winds", one: "wind", word: "day", deathsFrom: 1983, name: "Thunderstorm winds", many: "days with reports", unit: "mph", home: COUNTRY, placeWord: "State", allPlaces: "All states", whole: "in the United States", example: "derecho, Iowa 2020",
  classes: FROM.map((v, k) => ({ token: TOKEN[k], get short() { return k ? windMph(v, true) + "+" : "low"; }, get name() { return k ? k === 4 ? `${windMph(v)} or more` : `${windMph(v, true)} to ${windMph(FROM[k + 1] - 1)}` : `Under ${windMph(58)} or not given`; } })),
  least: [[-1, "All"], [2, "75 mph+"], [3, "90 mph+"], [4, "105 mph+"]], tall: 1,
  tally: R => new Map(Object.entries(R.tally).map(([y, v]) => [+y, Float64Array.from([0, ...v])])),
  lead: R => `${count(R.reports)} reports of damaging thunderstorm wind in the United States since ${R.first}, by gust. Pick a year to open it.`,
  note: () => "The steep rise after 1990 is better reporting, not more wind: more spotters, phones and damage reports. Most speeds are estimates from damage or by eye; since 2006 the record says which were measured. A report counts from 58 mph, the limit of a severe thunderstorm.",
  readout: (R, list, n) => [["reports", count(n)], ["days", count(list.length)], ["strongest measured", (v => v ? windMph(v) : "none given")(Math.max(0, ...list.map(i => R.v[i] ?? 0)))], ["deaths", count(list.reduce((s, i) => s + R.dead[i], 0))]],
  dot: (R, i) => 1.6 + R.k[i] * 1.1, mapHead: "Strongest gust of every day", mapLeast: 3, mapText: (R, n) => `Each dot is a day with a gust of ${windMph(90)} or more, at the place of its strongest one: ${count(n)} days. Click one to open it.`,
  tip: (R, i) => [plural(R.count[i], "report"), R.v[i] && `Strongest measured ${windMph(R.v[i])}`, R.dead[i] && plural(R.dead[i], "death")],
  title: (R, i) => day(R.date(i)),
  columns: [["k", "Day", (R, i) => R.k[i] * 1e6 + R.count[i], (R, i) => R.name[i] ? `${R.name[i]}, ${day(R.date(i), false)}` : day(R.date(i), false)], ["count", "Reports", (R, i) => R.count[i], (R, i) => count(R.count[i])], ["strong", "75 mph or more", (R, i) => R.strong[i], (R, i) => R.strong[i] ? count(R.strong[i]) : ""], ["v", "Strongest measured", (R, i) => R.v[i] ?? 0, (R, i) => R.v[i] ? windMph(R.v[i]) : ""]],
  listHead: "Days of the year", tableNote: "A day runs from 12 to 12 UTC. Damage is a NOAA estimate, in dollars of the year.", csvValue: "strongest_measured_mph",
  yearFigures: (R, list) => { const sum = k => list.reduce((s, i) => s + R[k][i], 0), top = list.reduce((a, i) => (R.v[i] ?? 0) > (R.v[a] ?? 0) ? i : a, list[0]), big = list.reduce((a, i) => R.count[i] > R.count[a] ? i : a, list[0]); return [figure("Reports", count(sum("count")), `${count(sum("strong"))} of ${windMph(75)} or more`), figure("Busiest day", day(R.date(big), false), el("a", { href: R.href(big) }, `${count(R.count[big])} reports`)), R.v[top] && figure("Strongest measured", windMph(R.v[top]), el("a", { href: R.href(top) }, day(R.date(top), false))), figure("Deaths", count(sum("dead")), `${count(sum("hurt"))} injured`), sum("usd") > 0 && figure("Damage", money(sum("usd")), "NOAA estimates, dollars of the year")]; },
  yearNote: (R, y) => `Every report of the year; rings mark measured gusts of ${windMph(75)} or more. ${y < 2006 ? "Before 2006 the list does not say which speeds were measured." : ""}`,
  async yearLayer({ R, y, list, redraw }) {
    let all = [], shown = []; load(`data/storm-winds/${y}.json`).then(f => { all = list.flatMap(i => reports(R, i, f[R.id[i]] ?? {})).sort((a, b) => a.k - b.k); redraw(); });
    return { only: true, over(g, m, { clock, least }) { shown = all.filter(q => q.t <= clock && q.k >= least); drawReports(g, m, clock < Infinity ? shown.filter(q => q.t < clock - 2880) : shown, clock < Infinity ? 0.8 : 1); if (clock < Infinity) drawReports(g, m, shown.filter(q => q.t >= clock - 2880), 1.5); },
      hover(e, m, p) { const q = p && nearest(m, shown, p); m.grip.classList.toggle("hit", !!q); q ? tip(e, strong(said(q)), `${day(dateAt(q.t))}, ${hhmm(q.t)} UTC`) : tip(null); }, tap(m, p) { const q = nearest(m, shown, p); if (q) location.hash = R.href(q.i); } };
  },
  async plots({ R, some, here, again, full }) {
    const gust = plot("How often a gust is measured", "", { table: () => [["Gust", "Days since 2006", "Days a year"], steps().map(([v, n]) => [windMph(v), n, (n / span).toFixed(2)])] }), span = full - 2005, steps = () => [58, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120].map(v => [v, some(i => R.y[i] >= 2006 && R.y[i] <= full && (R.v[i] ?? 0) >= v).length]).filter(q => q[1]);
    const draw = columns(gust.body, () => steps().map(([v, n]) => ({ x: v, parts: [[Math.max(0.05, Math.log10(n / span) + 2), `var(--${TOKEN[classOf(v)]})`]], tip: [`${windMph(v)} or more`, `${count(n)} days in ${span} years`, n / span >= 1 ? `${(n / span).toFixed(0)} days a year` : `once in ${(span / n).toFixed(0)} years`] })), { height: 230, label: "Days with a measured gust", xTicks: d => d.map(q => q.x).filter((_, k) => k % 2 === 0), xName: v => windMph(v, true), yName: v => { const n = 10 ** (v - 2); return n >= 1 ? count(n) : String(+n.toFixed(2)); } });
    again.push(() => { draw(); gust.sub(`Days a year with a measured thunderstorm gust of at least this strength somewhere ${here()}, 2006 to ${full}, in ${unitName()}. Log scale. It counts stations as much as storms.`); gust.refresh(); }); return [gust.fig];
  },
  records: [["Strongest measured since 2006", (R, i) => R.v[i] ?? 0, (R, i) => windMph(R.v[i]), (R, i) => R.y[i] >= 2006], ["Most reports in a day", (R, i) => R.count[i], (R, i) => count(R.count[i])], [`Most of 75 mph or more`, (R, i) => R.strong[i], (R, i) => count(R.strong[i])], ["Deadliest", (R, i) => R.dead[i], (R, i) => count(R.dead[i])], ["Most injuries", (R, i) => R.hurt[i], (R, i) => count(R.hurt[i])], ["Costliest since 1996", (R, i) => R.usd[i], (R, i) => money(R.usd[i])]],
  recordNote: "Top seven. Gusts measured inside a tornado are left out, and 112 gusts that were typed in as knots although the report says miles per hour are corrected.",
  refs: ["spcWind", "stormEvents", "derechos"],
  async event({ R, i, page, title }) {
    const all = reports(R, i, page).sort((a, b) => a.k - b.k), best = all.filter(q => q.how === 2).reduce((a, q) => !a || q.mph > a.mph ? q : a, null), radars = await loadIf("data/radars.json", { sites: {} }); let clock = Infinity, playing = 0;
    const host = el("div", { style: { height: "clamp(290px, 42vw, 560px)" } }), t0 = Math.min(...all.map(q => q.t)), t1 = Math.max(...all.map(q => q.t)) + 1, core = all.filter(q => q.k > 1).length > 4 ? all.filter(q => q.k > 1) : all, pad = 1.2, layers = localLayers(() => map.draw());
    const home = { w: Math.min(...core.map(q => q.o)) - pad, e: Math.max(...core.map(q => q.o)) + pad, s: Math.min(...core.map(q => q.a)) - pad * 0.7, n: Math.max(...core.map(q => q.a)) + pad * 0.7 }, seen = () => clock === Infinity ? all : all.filter(q => q.t <= clock);
    const map = new ChartMap(host, home, { under(g, m) { if (m.k > 40) layers.under(g, m); }, over(g, m) { if (m.k > 40) layers.over(g, m, []); const s = seen(); drawReports(g, m, clock < Infinity ? s.filter(q => q.t < clock - 60) : s, 1.25); if (clock < Infinity) drawReports(g, m, s.filter(q => q.t >= clock - 60), 2); }, hover(a, o, e, p) { const q = p && nearest(m_(), seen(), p); map.grip.classList.toggle("hit", !!q); q ? tip(e, strong(said(q)), `${hhmm(q.t)} UTC`) : tip(null); } }, { label: `Wind reports, ${title}`, limit: 2500, ruler: true }), m_ = () => map;
    const slide = el("input", { type: "range", id: "gust-clock", min: 0, max: 1000, value: 1000, "aria-label": "Time" }), out = el("output", { for: "gust-clock" }), play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : go() }, "Play the day"), stop = () => { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the day"; }, show = () => { out.value = clock === Infinity ? "Whole day" : hhmm(clock) + " UTC"; map.paint(); };
    const go = () => { if (clock === Infinity) clock = t0; play.textContent = "Pause"; let last = performance.now(); const tick = n => { clock += (t1 - t0) / 16000 * Math.min(60, n - last); last = n; if (clock >= t1) { clock = Infinity; stop(); } slide.value = clock === Infinity ? 1000 : 1000 * (clock - t0) / (t1 - t0); show(); if (playing) playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick); };
    slide.addEventListener("input", () => { stop(); clock = +slide.value >= 1000 ? Infinity : t0 + (t1 - t0) * slide.value / 1000; show(); }); on(window, "hashchange", stop); show();
    const strong_ = all.filter(q => q.how === 2 && q.mph >= 65).sort((a, b) => b.mph - a.mph), radar = best && R.y[i] >= 1991 && radarSection({ passage: new Passage({ path: [[best.a, best.o], [best.a, best.o]], pieces: [], start: 0, minutes: 24, rating: 0, mph: 60, miles: 0, yards: 100 }), start: minuteOf(dateAt(best.t - 12)), sites: radars.sites, title, what: "gust" });
    return {
      when: `${day(R.date(i))}, from 12:00 UTC to 12:00 UTC the next day.`, figures: () => [figure("Reports", count(R.count[i]), `${count(R.strong[i])} of ${windMph(75)} or more`), best && figure("Strongest measured", windMph(best.mph), `${hhmm(best.t)} UTC, ${latlon(best.a, best.o)}`), figure("States", count([R.s[i], ...(R.also.get(i) ?? [])].length), R.places[R.s[i]] + " had the most"), figure("Deaths", count(R.dead[i]), R.hurt[i] ? `${count(R.hurt[i])} injured` : null), R.usd[i] > 0 && figure("Damage", money(R.usd[i]), "NOAA estimate, dollars of the year")],
      first: el("div", { style: { "margin-top": "24px" } }, host, el("div", { class: "player" }, play, el("label", { class: "slide" }, slide), out), el("p", { class: "note", style: { "margin-top": "8px" } }, `Every report, by gust. Rings: measured gusts of ${windMph(75)} or more.`)),
      sections: [page.say?.length && section("What the strongest gusts did", "Reports that belong to the strongest measured gusts.", el("div", {}, page.say.map(([mph, st, a, o, t]) => el("p", { class: "prose", style: { "margin-top": "10px" } }, el("b", {}, `${windMph(mph)}, ${st}. `), t)))), radar,
        strong_.length && section("Measured gusts", null, table([["Gust", 1], ["Time, UTC", 1], ["Place"]], strong_.map(q => [el("b", {}, windMph(q.mph)), hhmm(q.t), latlon(q.a, q.o)]), 15)), page.text?.length && section("The storms of the day", null, stories(page.text))].filter(Boolean),
      losses: () => R.usd[i] ? [["Property damage", money(R.usd[i]), R.places[R.s[i]] + (R.also.get(i) ? " and others" : ""), "Estimate made soon after the event, dollars of the year. Usually below the final cost", "https://www.ncei.noaa.gov/products/storm-events-database", "NOAA Storm Events"]] : [], refs: radar ? ["nexrad", "pyart"] : [],
      save: () => [`wind-${R.id[i]}.csv`, ["time_utc,lat,lon,gust_mph,kind", ...[...all].sort((a, b) => a.t - b.t).map(q => [dateAt(q.t).toISOString().slice(0, 16) + "Z", q.a, q.o, q.mph || "", ["unknown", "estimated", "measured"][q.how]].join())].join("\n")], saveName: "Save the reports as CSV",
    };
  },
};
