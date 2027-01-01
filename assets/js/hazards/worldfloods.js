// Floods worldwide, 1985 to 2023, from the DFO Flood Observatory: outline, deaths, people who had to leave.

import { el, ink, count, day, month, metric, load, tip, strong } from "../state.js";
import { WORLD, dateAt, drawDots, nearestDot, dotTip, tokenOf, shelfOf } from "../record.js";
import { ChartMap } from "../map.js";
import { cityNames } from "../local.js";
import { plot, donut, columns, heat } from "../plots.js";
import { five } from "../shares.js";
import { figure } from "../parts.js";
import { section } from "../eventparts.js";
import { passes, daily, shots } from "../ground.js";
import { rings, trace, within, boxOf } from "../shapes.js";

const TOKEN = ["ts", "c1", "c2", "c3", "c5"], NAME = ["No deaths on file", "1 to 9 deaths", "10 to 99", "100 to 999", "1,000 or more"], SHORT = ["0", "1+", "10+", "100+", "1,000+"];
const GRADE = [["Not graded", null], ["Large", "Damage, deaths, or the first like it in 10 to 20 years"], ["Very large", "Estimated to come back every 20 to 100 years"], ["Extreme", "Estimated to come back less than once in 100 years"]];
const land = v => metric() ? `${count(v)} km²` : `${count(v / 2.58999)} sq mi`, sum = (R, list, k) => list.reduce((a, i) => a + (R[k][i] ?? 0), 0), top = (R, list, k) => list.reduce((a, i) => (R[k][i] ?? 0) > (R[k][a] ?? 0) ? i : a, list[0]);
const people = v => v >= 1e6 ? `${(v / 1e6).toFixed(v < 1e7 && Math.round(v / 1e5) % 10 ? 1 : 0)} million` : count(v), dead = v => `${count(v)} ${v === 1 ? "death" : "deaths"}`;

export default {
  path: "world-floods", one: "world-flood", word: "flood", unit: "kmh", name: "Floods", head: "Floods worldwide", yearHead: y => `Floods of ${y}, worldwide`, many: "floods", home: WORLD, placeWord: "Country", allPlaces: "All countries", whole: "worldwide", example: "Derna, Pakistan 2010, Mumbai", lab: "floods", tall: 22, deaths: "Deaths as the news had them,",
  views: [["world-floods", "World, since 1985"], ["floods", "United States, since 1996"]],
  classes: NAME.map((name, k) => ({ name, short: SHORT[k], token: TOKEN[k] })), least: [[-1, "All"], [1, "1 death+"], [2, "10+"], [3, "100+"], [4, "1,000+"]],
  lead: R => `${count(R.n)} floods from ${R.first} to ${R.last} with the land they reached, colored by deaths. Pick a year to open it.`,
  note: () => "From the DFO Flood Observatory, which collects large floods from the news. Deaths and people displaced are what was reported at the time; later counts can be far from them. How many floods a year has depends on what the news wrote, so this is no measure of a trend. Tsunamis have their own pages. Clear slips in the record are corrected here, and the page of the flood says so.",
  readout: (R, list) => [["floods", count(list.length)], ["with 10 deaths or more", count(list.filter(i => R.k[i] >= 2).length)], ["deaths", count(sum(R, list, "dead"))], ["people displaced", people(sum(R, list, "v"))]],
  dot: (R, i) => 1.8 + Math.max(0, R.k[i]) * 1.5, mapHead: "Where they were", mapLeast: 2, mapText: (R, n) => `${count(n)} floods that killed ten people or more. Click one to open it, or play the years.`,
  tip: (R, i) => [R.k[i] < 0 ? "Deaths not known" : R.dead[i] ? dead(R.dead[i]) : "No deaths on file", R.v[i] ? `${people(R.v[i])} people displaced` : null, R.causes[R.cause[i]], R.town[i] && `Largest town inside: ${R.town[i]}`.replace("inside: near", "near it:")],
  columns: [["name", "Flood", (R, i) => R.dead[i] * 1e6 + (R.v[i] ?? 0) / 1e3, (R, i) => R.title(i)], ["town", "Largest town inside", (R, i) => R.town[i].replace(/^near /, ""), (R, i) => R.town[i]], ["t", "Began", (R, i) => R.t[i], (R, i) => day(R.date(i), false)], ["out", "People displaced", (R, i) => R.v[i] ?? 0, (R, i) => R.v[i] ? count(R.v[i]) : ""], ["area", "Area", (R, i) => R.area[i], (R, i) => R.area[i] ? land(R.area[i]) : ""]], csvValue: "people_displaced",
  tableNote: "Deaths and people displaced as the news had them at the time. An empty cell means none or not known.",
  yearFigures: (R, list) => { const a = top(R, list, "dead"), b = top(R, list, "v"), c = top(R, list, "area"), go = i => el("a", { href: R.href(i) }, R.title(i)); return [figure("Floods", count(list.length), `${count(list.filter(i => R.k[i] >= 2).length)} with 10 deaths or more`), figure("Deaths", count(sum(R, list, "dead")), "As the news had them"), R.dead[a] > 0 && figure("Deadliest", count(R.dead[a]), go(a)), figure("People displaced", people(sum(R, list, "v")), R.v[b] ? ["Most: ", go(b)] : null), figure("Largest", land(R.area[c]), go(c))]; },
  records: [["Deadliest", (R, i) => R.dead[i], (R, i) => count(R.dead[i])], ["Most people displaced", (R, i) => R.v[i] ?? 0, (R, i) => people(R.v[i])], ["Largest area", (R, i) => R.area[i], (R, i) => land(R.area[i])], ["Longest", (R, i) => R.dur[i], (R, i) => `${count(R.dur[i] / 1440)} days`]], recordNote: "Top seven. Numbers from the news of the time. The area is that of the outline inside which flooding was reported, not of the water.",
  refs: ["dfo"],
  /** The outlines of a year, the largest at the bottom. */
  async yearLayer({ R, y, list, redraw }) {
    const shape = new Map(), H = this; load(`data/${H.path}/${shelfOf(R, y)}.json`).then(f => { for (const i of list) { const g = f[R.id[i]]?.g; if (g) shape.set(i, rings(g, 100)); } redraw(); }).catch(() => {}); let shown = [];
    const order = [...list].sort((a, b) => R.area[b] - R.area[a]);
    return { over(g, m, { clock, lit, list: some }) {
      const live = clock < Infinity, now = new Set(some); shown = order.filter(i => now.has(i) && shape.has(i));
      for (const i of shown) { const p = trace(m, shape.get(i)), t = tokenOf(H, R.k[i]), old = live && R.end(i) < clock; g.fillStyle = ink(t, i === lit ? 0.75 : old ? 0.12 : live ? 0.6 : 0.3); g.fill(p, "evenodd"); g.lineWidth = i === lit ? 2.2 : 0.7; g.strokeStyle = i === lit ? ink("aurora") : ink(t, old ? 0.4 : 0.9); g.stroke(p); }
      drawDots(g, m, R, some, { alpha: live ? 0.4 : 0.85 }); if (live) drawDots(g, m, R, some.filter(i => R.end(i) >= clock)); if (lit >= 0) drawDots(g, m, R, [lit], { grow: 2 });
    }, only: true,
      find(m, p) { const i = nearestDot(m, R, shown.length ? shown : list, p, 9); if (i >= 0) return i; const { lat, lon } = m.toLatLon(p[0], p[1]); return [...shown].reverse().find(i => within(shape.get(i), lon, lat)) ?? -1; },
      hover(e, m, p) { const i = p ? this.find(m, p) : -1; m.grip.classList.toggle("hit", i >= 0); i >= 0 ? dotTip(e, R, i) : tip(null); }, tap(m, p) { const i = this.find(m, p); if (i >= 0) location.hash = R.href(i); } };
  },
  async plots({ R, some, here, again, years }) {
    const why = plot("What brought the water", "", { table: () => [["Cause", "Floods", "Deaths", "People displaced"], kinds().map(q => [q.name, q.v, q.dead, q.out])] }), kinds = () => R.causes.map((name, c) => { const list = some(i => R.cause[i] === c); return { name, v: list.length, dead: sum(R, list, "dead"), out: sum(R, list, "v") }; }).filter(q => q.v).sort((a, b) => b.v - a.v);
    const draw = donut(why.body, () => five(kinds().map(q => ({ name: q.name, v: q.v, tip: [`${count(q.v)} floods`, dead(q.dead), `${people(q.out)} people displaced`] })), { tip: list => list.map(q => `${q.name}: ${count(q.v)}`) }), { label: "Causes", middle: (d, n) => [count(n), n === 1 ? "flood" : "floods"] });
    const gone = plot("People displaced by year", "", { table: () => [["Year", "People displaced"], [...by()].reverse()] }), by = () => { const m = new Map(years.map(y => [y, 0])); for (const i of some()) m.set(R.y[i], m.get(R.y[i]) + (R.v[i] ?? 0)); return m; };
    const draw2 = columns(gone.body, () => [...by()].map(([y, v]) => ({ x: y, parts: [[v / 1e6, "var(--ts)"]], go: `world-floods-${y}`, tip: [String(y), `${people(v)} people displaced`] })), { height: 210, label: "People displaced by year", yName: v => `${count(v)}M`, xTicks: () => years.filter(y => y % 10 === 0) });
    const rows = () => { const m = new Map(); for (const i of some()) { const s = R.s[i], q = m.get(s) ?? { name: R.places[s], v: Array(12).fill(0), n: 0 }; q.v[R.date(i).getUTCMonth()]++; q.n++; m.set(s, q); } return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 14).map(q => ({ ...q, tip: k => [`${q.name}, ${month(k)}`, `${count(q.v[k])} ${q.v[k] === 1 ? "flood" : "floods"}`, `${count(q.n)} in all months`] })); };
    const when = plot("When it floods", "", { table: () => [["Country", ...Array.from({ length: 12 }, (_, m) => month(m).slice(0, 3))], rows().map(q => [q.name, ...q.v])] }), draw3 = heat(when.body, rows, { cols: "JFMAMJJASOND".split(""), label: "Floods by country and month", names: "8.6em" });
    again.push(() => { draw(); why.sub(`Causes of the floods ${here()}, in the words of the news sorted into kinds.`); why.refresh(); draw2(); gone.sub(`People who lost their homes or were moved to safety ${here()}, as the news had it. A few years are one or two monsoon floods in Bangladesh and India.`); gone.refresh(); draw3(); when.sub("Floods that began in each month, in the countries with the most of them. Brighter is more. The monsoon shows from June to September, the rains of the southern summer from December to March."); when.refresh(); }); return [why.fig, gone.fig, when.fig];
  },
  async event({ R, i, page, title }) {
    const shape = rings(page.g, 100), date = R.date(i), days = page.days, box = shape.length ? boxOf(shape) : null, host = el("div", { style: { height: "clamp(300px, 44vw, 580px)" } }), names = cityNames(() => map?.draw()), storm = page.storm, towns = page.towns ?? [];
    const wide = box && Math.max(1.6, (box.e - box.w) * 0.3), high = box && Math.max(1.1, (box.n - box.s) * 0.22), map = box && new ChartMap(host, { w: box.w - wide / 2, e: box.e + wide / 2, s: Math.max(-80, box.s - high / 2), n: Math.min(82, box.n + high / 2) }, { over(g, m) { const p = trace(m, shape); g.fillStyle = ink("ts", 0.34); g.fill(p, "evenodd"); g.lineWidth = 1.8; g.lineJoin = "round"; g.strokeStyle = ink("ts"); g.stroke(p); names(g, m); } }, { label: `Outline of the flood, ${title}`, limit: 900, ruler: true });
    // the picture: the whole outline, or its middle when it spans half a continent
    const [a0, o0] = towns[0] ? [towns[0][1] / 100, towns[0][2] / 100] : [R.a[i], R.o[i]], span = box && Math.max(box.e - box.w, (box.n - box.s) * 1.6), view = !box ? null : span < 26 ? { w: box.w - Math.max(0.5, span * 0.12), e: box.e + Math.max(0.5, span * 0.12), s: box.s - Math.max(0.35, span * 0.08), n: box.n + Math.max(0.35, span * 0.08) } : { w: R.o[i] - 11, e: R.o[i] + 11, s: R.a[i] - 7, n: R.a[i] + 7 };
    return {
      when: `${R.loose.has(i) ? R.when(i) : days > 1 ? spell(R, i) : day(date)}. ${R.causes[R.cause[i]]}.`,
      figures: () => [figure("Deaths", R.k[i] < 0 ? "Not known" : R.dead[i] ? count(R.dead[i]) : "None on file", R.dead[i] ? "As the news had it" : null), figure("People displaced", R.v[i] ? count(R.v[i]) : "None on file", R.v[i] ? "Homeless or moved to safety" : null), figure("Area", R.area[i] ? land(R.area[i]) : "Not on file", "In which flooding was reported"), figure("Lasted", `${count(days)} ${days === 1 ? "day" : "days"}`), figure("Severity", GRADE[R.sev[i]][0], GRADE[R.sev[i]][1])],
      first: el("div", { style: { "margin-top": "22px" } }, storm && el("p", { style: { margin: "0 0 14px" } }, storm[2] ? "Brought by " : "Close by at the time: ", el("a", { href: `#storm-${storm[0].toLowerCase()}` }, storm[1] || "a cyclone without a name"), storm[2] ? ". Its page has the track and the wind." : ". The record does not name it."), map && host,
        map ? el("p", { class: "note", style: { "margin-top": "8px" } }, "Shaded: the land inside which flooding was reported, as drawn by the observatory. Only part of it was under water.", towns.length > 1 ? ` Largest towns inside: ${towns.map(t => t[0]).join(", ")}.` : "") : el("p", { class: "note" }, "This flood has no outline.")),
      sections: [box && +date > Date.UTC(2000, 1, 23) && shots("Pictures", daily({ box: view, date, before: 8, after: Math.min(40, Math.max(14, days + 8)), start: Math.min(12, Math.max(2, Math.round(days / 2))), title, water: true, text: "It opens on the day with the fewest clouds. Slide back to the days before the flood and see how narrow the rivers were." }), towns[0] && +date > Date.UTC(2013, 3, 15) && passes({ lat: a0, lon: o0, half: 0.13, date, title, text: `Around ${towns[0][0]}, the largest town inside the outline. The water may have been elsewhere, and most is gone before a satellite passes in clear weather.` })),
        (page.fix || page.drawn || page.note || page.cause || page.glide) && section("About this entry", null, el("div", { class: "prose" }, (page.fix ?? []).map(([t, u]) => el("p", {}, t, u && [" ", el("a", { href: u }, "Source")])), page.drawn && el("p", {}, `The record gives ${land(R.area[i])}; the outline on the map covers ${land(page.drawn)}.`), page.cause && el("p", {}, `Cause in the words of the record: ${page.cause}.`), page.note && el("p", {}, `Note in the record: ${page.note.replace(/\.$/, "")}.`), page.glide && el("p", {}, `GLIDE number ${page.glide}, by which relief agencies file it.`)))].filter(Boolean),
    };
  },
};
const spell = (R, i) => { const a = R.date(i), b = new Date(+dateAt(R.end(i)) - 864e5); return a.getUTCFullYear() !== b.getUTCFullYear() ? `${day(a)} to ${day(b)}` : a.getUTCMonth() !== b.getUTCMonth() ? `${day(a, false)} to ${day(b)}` : `${a.getUTCDate()} to ${day(b)}`; };
