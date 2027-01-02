// All tornadoes of the United States or of Canada: the year picker, a search, the season on a map, and the combined statistics.

import { inPrices } from "../prices.js";
import { loadIf, el, on, efInk, EF_TOKEN, windMph, count, money, month, metric, far, across, suggestUnit, useScale, calm, tip, strong, breath, keepDrawn } from "../state.js";
import { allTornadoes, counties, placeName, slug, range, inState, dayOf, dayDate, daySlug, dayStamp, rated, tornadoTip, dateOf, DAY, darkness } from "../twisters.js";
import { plot, donut, columns, ranked, heat, spreads, s as svg, text } from "../plots.js";
import { places } from "../shares.js";
import { efKey, cells } from "../parts.js";
import { yearPicker } from "../yearpicker.js";
import { ChartMap, drawTracks, nearestTrack } from "../trackmap.js";
import { REFS } from "../refs.js";
import { stateOfTheArt } from "../research.js";
import { Passing } from "../scene/passing.js";
import { labOf } from "../labs/index.js";

export default async function tornadoes(room, _, land = "us") {
  const ca = land === "ca"; useScale(land); suggestUnit(ca ? "kmh" : "mph");
  const [T, names, losses] = await Promise.all([allTornadoes(land), ca ? null : counties(), loadIf(ca ? "data/canada-tornado-losses.json" : "data/tornado-losses.json", null)]), { days, land: { many } } = T;
  const years = Array.from({ length: T.last - T.first + 1 }, (_, i) => T.first + i);
  let state = -1, least = -1, redraw = () => {};
  const title = i => placeName(T, i, names);

  // --- tallies by year and rating for the state picked ---------------------------------------------
  let tally, dead;
  const gather = () => {
    tally = new Map(years.map(y => [y, new Int32Array(7)])); dead = new Map(years.map(y => [y, 0]));
    for (let i = 0; i < T.n; i++) if (inState(T, i, state)) { tally.get(T.y[i])[T.r[i] + 1]++; if (T.r[i] >= least) dead.set(T.y[i], dead.get(T.y[i]) + T.dead[i]); }
  };
  gather();
  const from = (y, r) => { let n = 0; for (let k = r + 1; k < 7; k++) n += tally.get(y)[k]; return n; };

  // --- picker ------------------------------------------------------------------------------------------
  const yr = el("span", { class: "yr" }), facts = el("dl"), open = el("a", { class: "burgee" });
  const picker = yearPicker({ years, start: T.last, label: "Year", height: "clamp(230px, 27vw, 350px)", href: y => `${many}-${y}`, gap: T.gap && [...T.gap, "no open record"],
    top: () => Math.max(...years.map(y => from(y, least))),
    column(g, y, x, w, base, unit) {
      let up = 0;
      for (let r = 5; r >= least; r--) { const h = tally.get(y)[r + 1] * unit; if (!h) continue; g.fillStyle = efInk(r); g.fillRect(x, base - up - h, w, Math.max(0.4, h - (h > 3 ? 0.8 : 0))); up += h; }
      return up;
    },
    said(y) {
      const pair = (dd, dt) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd));
      yr.textContent = y; open.textContent = `Open ${y}`; open.href = `#${many}-${y}`;
      if (!T.from.has(y)) { facts.replaceChildren(pair("No open record", "for 2010 to 2016")); return `${y}: no open record`; }
      facts.replaceChildren(pair(count(from(y, -1)), "tornadoes"), pair(count(from(y, 2)), "EF2 or stronger"), pair(from(y, 4), "EF4 or EF5"), pair(count(dead.get(y)), "deaths"));
      return `${y}: ${from(y, -1)} tornadoes, ${from(y, 2)} of EF2 or stronger, ${dead.get(y)} deaths`;
    } });
  const where = el("select", { id: "tor-state", onchange: e => { state = +e.target.value; gather(); picker.show(); redraw(); } }, el("option", { value: -1 }, T.land.all), T.states.map((n, k) => [n, k]).sort((a, b) => a[0].localeCompare(b[0])).map(([n, k]) => el("option", { value: k }, n)));
  const strength = cells("tor-least", "Weakest rating to show", [[-1, "All"], [1, "EF1+"], [2, "EF2+"], [3, "EF3+"], [4, "EF4+"]], -1, v => { least = v; gather(); picker.show(); });
  const lab = labOf("tornadoes");
  room.append(el("header", { class: "lead" },
    el("div", { class: "row between" },
      el("div", {}, el("h1", {}, `Tornadoes ${T.land.where}`),
        el("p", { class: "prose" }, ca ? `${count(T.n)} tornadoes from ${T.first} to 2009 and since 2017, the strongest at the bottom of each column. Pick a year to open it.` : `${count(T.n)} tornadoes since ${T.first}, the strongest at the bottom of each column. Pick a year to open it.`),
        el("div", { class: "row", style: { "margin-top": "14px" } }, cells("tor-land", "Which record", [["tornadoes", "United States, since 1950"], ["canada-tornadoes", "Canada, since 1980"]], many, v => { location.hash = v; }), lab.button)),
      finder(T, names, title))), el("section", { class: "band" },
    el("div", { class: "row between" }, el("div", { class: "row" }, el("label", { class: "field", for: "tor-state" }, T.land.area, where), strength), efKey(!ca)),
    picker.box, el("div", { class: "readout" }, yr, facts, open),
    el("p", { class: "note", style: { "margin-top": "12px" } }, ca ? ["Until 2009 this is the list of Environment and Climate Change Canada, from 2017 on that of the Northern Tornadoes Project at Western University. Do not compare the two: the project looks for fallen trees in satellite pictures and finds tornadoes nobody saw (see \u201cWhat satellites added\u201d below). Ratings until 2009 are on the F scale, later ones on Canada's version of the EF scale. ", el("a", { href: "#sources" }, "About the two lists")]
      : ["The rise in weak tornadoes is mostly better watching: more people, phones and radar. To compare years, use EF1 and stronger. Ratings before February 2007 are on the older F scale; the two were matched so that a rating means the same damage. ", el("a", { href: "#sources" }, "Why not the world?")])));
  picker.show();

  room.append(lab.box); await breath(room);
  if (!ca) sceneBand(room);
  seasonBand(room, T, title); await breath(room);
  statistics();
  await stateOfTheArt(room, "tornadoes");
  if (losses) (ca ? canadaLosses : lossBand)(room, T, losses, title);

  // --- combined statistics ---------------------------------------------------------------------------------
  function statistics() {
    const full = new Date(T.through + "T00:00Z").getUTCMonth() === 11 ? T.last : T.last - 1;                  // last complete year
    const place = () => state < 0 ? T.land.where : `${/Island$/.test(T.states[state]) ? "on" : "in"} ${T.states[state].replace(/^(District|Northwest)/, "the $1")}`, again = [], kept = years.filter(y => T.from.has(y));
    redraw = () => again.forEach(f => f());
    const pick = (test, since = T.first, till = T.last) => { const out = []; for (let i = T.from.get(since); i < T.n && T.y[i] <= till; i++) if (inState(T, i, state) && test(i)) out.push(i); return out; };

    // hour and month
    const clock = plot("Time of day and month", "", { size: "wide", table: () => [["Month", ...Array.from({ length: 24 }, (_, h) => h)], hours().map(r => [r.name, ...r.raw])] });
    const hours = () => {
      const v = Array.from({ length: 12 }, () => new Int32Array(24));
      for (const i of pick(i => T.r[i] >= 1 && T.sharp[i])) { const sun = T.t[i] + T.o[i] * 4; v[dateOf(sun).getUTCMonth()][Math.floor((((sun % DAY) + DAY) % DAY) / 60)]++; }
      return v.map((row, m) => ({ name: month(m), v: [...row], raw: [...row], tip: h => [`${month(m)}, ${h}:00 to ${h + 1}:00`, `${count(row[h])} tornadoes of EF1 or stronger`] }));
    };
    const drawHours = heat(clock.body, hours, { cols: Array.from({ length: 24 }, (_, h) => ({ 0: "midnight", 6: "6 am", 12: "noon", 18: "6 pm" })[h] ?? ""), label: "Tornadoes by hour and month", names: "6.2em" });
    again.push(() => { const v = pick(i => T.sharp[i] > 0), dark = darkness(T), night = v.filter(i => dark[i]), lost = l => l.reduce((s, i) => s + T.dead[i], 0);
      drawHours(); clock.sub(v.length ? [`Tornadoes of EF1 or stronger ${place()}, ${ca ? "both lists" : `${T.first} to ${T.last}`}, by sun time: noon is when the sun is highest. Of all tornadoes${ca ? " with a time" : ""}, ${Math.round(100 * night.length / v.length)}% touched down between sunset and sunrise. ${lost(v) ? `They made ${Math.round(100 * lost(night) / lost(v))}% of the deaths` : ""}`, state < 0 && !ca ? [", close to what ", el("a", { href: REFS.night.url }, "Ashley and others (2008)"), " found for 1950 to 2005."] : lost(v) ? "." : ""].flat() : "None on record."); clock.refresh(); });

    // states
    let by = ca ? "count" : "area"; const SINCE = 1980, span = kept.filter(y => y >= SINCE && y <= full).length;
    const RANK = { area: ["Per area", "EF1+ a year in 10,000 km²", v => v.toFixed(2)], count: ["Count", "EF1+ a year", v => v.toFixed(1)], strong: ["EF3+", "EF3 or stronger", count], dead: ["Deaths", "deaths", count] }, AREAS = ca ? "Provinces" : "States";
    const states = () => { const v = T.states.map((name, k) => ({ name, k, n: 0, strong: 0, dead: 0 }));
      for (let i = T.from.get(SINCE); i < T.n && T.y[i] <= full; i++) for (const k of [T.s[i], ...(T.also.get(i) ?? [])]) { if (T.r[i] >= 1) v[k].n++; if (T.r[i] >= 3) v[k].strong++; if (k === T.s[i]) v[k].dead += T.dead[i]; }
      return v.map(q => ({ ...q, count: q.n / span, area: q.n / span / T.area[q.k] * 1e4 })).filter(q => T.area[q.k] > 3000).sort((a, b) => b[by] - a[by]); };
    const rank = plot(AREAS, "", { table: () => [[T.land.area, "EF1+ a year", "EF1+ a year in 10,000 km²", "EF3+", "Deaths"], states().map(q => [q.name, q.count.toFixed(1), q.area.toFixed(2), q.strong, q.dead])] });
    rank.body.append(el("div", { style: { margin: "2px 0 12px" } }, cells("tor-rank", `Rank ${AREAS.toLowerCase()} by`, Object.entries(RANK).map(([k, v]) => [k, v[0]]), by, v => { by = v; drawRank(); subRank(); })));
    const drawRank = ranked(rank.body, () => states().slice(0, 12).map(q => ({ name: q.name, v: q[by], text: RANK[by][2](q[by]), tip: [q.name, `${q.count.toFixed(1)} a year of EF1 or stronger`, `${q.strong} of EF3 or stronger, ${count(q.dead)} deaths, ${ca ? "both lists" : `${SINCE} to ${full}`}`] })), { label: `${AREAS} ranked` });
    const subRank = () => rank.sub(`${RANK[by][1][0].toUpperCase() + RANK[by][1].slice(1)}, ${ca ? `in the ${span} years of both lists. Tornadoes concentrate in the south; the areas are those of whole provinces.` : `${SINCE} to ${full}.`} A tornado that crosses ${ca ? "into another province" : "a state line"} counts in both; its deaths count where it began.`);
    subRank();

    // length and width by rating
    const quant = (list, key) => { const v = list.map(i => T[key][i]).filter(x => x > 0).sort((a, b) => a - b); return [0.1, 0.25, 0.5, 0.75, 0.9].map(q => v[Math.min(v.length - 1, Math.floor(q * v.length))]); };
    const sized = key => [0, 1, 2, 3, 4, 5].map(r => { const list = pick(i => T.r[i] === r && T[key][i] > 0, ca ? 2017 : 1995); return { r, list }; }).filter(q => q.list.length >= 5).map(({ r, list }) => { const q = quant(list, key), f = key === "l" ? far : across; return { name: `EF${r}`, color: `var(--${EF_TOKEN[r]})`, q, n: list.length, tip: [`EF${r}, ${count(list.length)} tornadoes`, `Half are longer than ${f(q[2])}`.replace("longer", key === "l" ? "longer" : "wider"), `1 in 10 is ${key === "l" ? "longer" : "wider"} than ${f(q[4])}`] }; });
    const spread = (key, heading, stops, name) => { const p = plot(heading, "", { table: () => [["Rating", "Tornadoes", "10%", "25%", "Middle", "75%", "90%"], sized(key).map(q => [q.name, count(q.n), ...q.q.map(name)])] }); const d = spreads(p.body, () => sized(key), { stops, xName: name, label: heading }); again.push(() => { d(); p.sub(`${key === "l" ? "Path length" : "Greatest path width"} of tornadoes ${place()} since ${ca ? 2017 : 1995}. Thick bar: the middle half. Thin line: 10 to 90 percent. Log scale.`); p.refresh(); }); return p.fig; };
    const longs = spread("l", "How long", () => [0.1, 1, 10, 100].map(v => metric() ? v / 1.609344 : v), far), wides = spread("w", "How wide", () => metric() ? [10, 50, 200, 1000, 3000].map(v => v / 0.9144) : [10, 50, 200, 1000, 3000], across);

    // deaths
    const deaths = plot("Deaths by year", "", { table: () => [["Year", "Deaths"], kept.map(y => [y, killed(y)]).reverse()] });
    let fatal; const killed = y => fatal.get(y);
    const drawDeaths = columns(deaths.body, () => years.map(y => ({ x: y, parts: [[killed(y), "var(--g-mh)"]], go: `${many}-${y}`, tip: [String(y), T.from.has(y) ? `${count(killed(y))} deaths` : "No open record"] })), { gap: T.gap && [...T.gap, "no open record"], height: 210, label: "Deaths by year", yName: count, xTicks: () => years.filter(y => y % 10 === 0) });
    again.push(() => { fatal = new Map(years.map(y => [y, 0])); for (const i of pick(i => T.dead[i] > 0)) fatal.set(T.y[i], fatal.get(T.y[i]) + T.dead[i]); const some = ca ? kept : years.filter(y => y > 1990 && y <= 2020), t = some.reduce((n, y) => n + fatal.get(y), 0) / some.length; drawDeaths(); deaths.sub(ca ? `${count(t * some.length)} direct deaths ${place()} in the ${some.length} years on record, ${t.toFixed(1)} a year.` : `Direct deaths ${place()}. The 1991 to 2020 mean is ${t.toFixed(t < 10 ? 1 : 0)} a year.`); deaths.refresh(); });
    const GROUP = { "Mobile/Trailer Home": "Mobile homes", "Permanent Home": "Houses", "Vehicle/Towed Trailer": "Vehicles", "In Water": "In the water", Unknown: "Not recorded", Other: "Not recorded", "Outside/Open Areas": "Outdoors", "Under Tree": "Outdoors", Camping: "Outdoors", "Ball Field": "Outdoors", "Heavy Equipment/Construction": "Outdoors" }, rooms = T.died && [...Object.entries(T.died).reduce((m, [k, v]) => m.set(GROUP[k] ?? "Other buildings", (m.get(GROUP[k] ?? "Other buildings") ?? 0) + v), new Map())];
    const home = rooms && plot("Where people were killed", "Direct deaths since 1996, all states. Mobile homes have a far larger share than their number: most people live in houses.", { table: () => [["Place", "Deaths"], Object.entries(T.died).map(([k, v]) => [PLACE[k] ?? k, v])] });
    if (home) donut(home.body, () => places(rooms), { label: "Where people were killed", unit: " deaths", middle: (d, n) => [count(n), "deaths"] });

    // big days
    const big = plot("Largest outbreaks", "", { table: () => [["Day", ca ? "Tornadoes" : "EF1+", "EF3+", "Deaths"], outbreaks().slice(0, 60).map(d => [dayDate(d.day).toISOString().slice(0, 10), d.n, d.strong, d.dead])] });
    const outbreaks = () => { const m = new Map(); for (const i of pick(i => T.r[i] >= (ca ? 0 : 1))) { const k = dayOf(T.t[i]), d = m.get(k) ?? { day: k, n: 0, strong: 0, dead: 0 }; d.n++; if (T.r[i] >= 3) d.strong++; d.dead += T.dead[i]; m.set(k, d); } return [...m.values()].sort((a, b) => b.n - a.n || b.strong - a.strong); };
    const drawBig = ranked(big.body, () => outbreaks().slice(0, 12).map(d => ({ name: dayDate(d.day).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }), href: "#" + daySlug(T, d.day), v: d.n, text: count(d.n), tip: [days[dayStamp(d.day)] ?? dayDate(d.day).toDateString(), `${d.n} ${ca ? "tornadoes" : "of EF1 or stronger"}, ${d.strong} of EF3 or stronger`, `${count(d.dead)} deaths`] })), { color: "var(--c2)", label: "Days with the most tornadoes" });
    again.push(() => { drawBig(); big.sub(`Days with the most tornadoes${ca ? " of any rating" : " of EF1 or stronger"} ${place()}. A day runs from 12 to 12 UTC, so one evening's outbreak stays whole.`); big.refresh(); });

    // records
    const rec = plot("Records", "", { size: "wide" }), box = el("div", { class: "scroll" }); rec.body.append(box);
    again.push(() => {
      const best = (key, test = () => true) => pick(i => T[key][i] > 0 && test(i)).sort((a, b) => T[key][b] - T[key][a]).slice(0, 6);
      const lists = [["Deadliest", best("dead"), i => count(T.dead[i])], [ca ? "Costliest" : "Costliest since 1996, in prices of 2024", ca ? best("usd") : pick(i => T.usd[i] > 0 && T.y[i] >= 1996).sort((a, b) => inPrices(T.usd[b], T.y[b]) - inPrices(T.usd[a], T.y[a])).slice(0, 6), i => money(ca ? T.usd[i] : inPrices(T.usd[i], T.y[i]))], ["Longest path", best("l"), i => far(T.l[i])], ["Widest", best("w", i => ca || T.y[i] >= 1995), i => across(T.w[i])],
        ["Most injuries", best("hurt"), i => count(T.hurt[i])], [ca ? "Strongest wind, from damage" : "Strongest wind in a survey text", best("mph"), i => windMph(T.mph[i])]];
      box.replaceChildren(el("div", { class: "records" }, lists.map(([h, v, f]) => el("div", {}, el("h4", {}, h), el("ol", {}, v.map(i => el("li", {}, el("a", { href: "#" + slug(T, i) }, `${title(i)}, ${T.y[i]}`), el("b", {}, f(i)))))))));
      rec.sub(ca ? `Top six ${place()}. Damage is in Canadian dollars of the year and known for few. Wind speeds are given since 2017 only.` : `Top six ${place()}. Damage is property damage from NOAA Storm Events, an estimate made soon after the event, here in prices of 2024. Some long tracks before 1980 were probably several tornadoes in a row.`);
    });
    on(window, "unit", redraw);
    room.append(el("section", { class: "band", style: { "padding-top": "0" } }, el("h2", {}, "All years together"), el("div", { class: "plots", style: { "margin-top": "20px" } }, ca && satellites(T, inState), clock.fig, rank.fig, big.fig, longs, wides, deaths.fig, home?.fig, rec.fig)));
    redraw();
  }
}
const PLACE = { "Mobile/Trailer Home": "Mobile home", "Permanent Home": "House", "Vehicle/Towed Trailer": "Vehicle", "Permanent Structure": "Other building", "Outside/Open Areas": "Outdoors", "Long Span Roof": "Large hall or store" };

/** The tornado and the house, playing by itself: first a strong one, then others. */
function sceneBand(room) {
  const stage = el("div", { class: "stage low", role: "img", "aria-label": "Animation of a tornado passing a house" }), runs = [{ gust: 183, r: 150, off: 130 }, { gust: 123, r: 70, off: 60 }, { gust: 210, r: 220, off: 40 }]; let k = 0;
  room.append(el("section", { class: "band", }, el("div", { class: "row between", style: { "margin-bottom": "10px" } }, el("div", {}, el("h2", {}, "A tornado passes a house"), el("p", { class: "prose", style: { "margin-top": "8px" } }, "Drawn at true scale from the wind model behind every tornado page. Parts of the house go at the winds of the EF scale.")), el("a", { class: "burgee", href: "#tornado-house" }, "Open it")), stage));
  const s = new Passing(stage, runs[0], { turnable: false, dist: 44, onend: () => setTimeout(() => { k = (k + 1) % runs.length; s.change(runs[k]); s.play(); }, 2500) });
  if (calm()) s.runTo(-14); else s.play();
}

/**
 * Canada's two lists side by side: tornadoes of EF1 or stronger a year, by province. The project behind the second list looks for
 * fallen trees in satellite pictures, and that is where the difference comes from.
 */
function satellites(T, inState) {
  const [g0, g1] = T.gap, since = Array.from({ length: T.last - g1 }, (_, k) => g1 + 1 + k).filter(y => T.from.has(y)), before = g0 - T.first, all = Array.from({ length: T.n }, (_, i) => i).filter(i => T.r[i] >= 1), late = all.filter(i => T.y[i] > g1), search = late.filter(i => T.search.has(i)).length;
  const rows = T.states.map((name, k) => { const v = all.filter(i => inState(T, i, k)), a = v.filter(i => T.y[i] < g0).length / before, b = v.filter(i => T.y[i] > g1).length / since.length; return { name, a, b }; }).filter(q => q.a + q.b >= 0.5).sort((p, q) => q.b - p.b), of = n => rows.find(q => q.name === n), times = n => { const q = of(n), v = q.b / q.a; return ["", "", "twice", "three times", "four times", "five times", "six times", "seven times", "eight times", "nine times", "ten times"][Math.round(v)] ?? `${Math.round(v)} times`; };
  const p = plot("What satellites added", `Tornadoes of EF1 or stronger a year. Ring: the government's list, ${T.first} to ${g0 - 1}. Dot: the project's list since ${g1 + 1}. On the prairies hardly anything changed. In Ontario there are ${times("Ontario")} as many and in Quebec ${times("Quebec")}, because the project looks for fallen trees in satellite pictures of the forest. ${Math.round(100 * search / late.length)}% of its tornadoes came out of that search, not from a report. So this is no trend in the weather.`, { size: "wide", table: () => [["Province", `${T.first} to ${g0 - 1}, a year`, `Since ${g1 + 1}, a year`], rows.map(q => [q.name, q.a.toFixed(1), q.b.toFixed(1)])] });
  const pic = svg("svg", { role: "img", "aria-label": "Tornadoes of EF1 or stronger a year by province in the two lists" }); p.body.append(pic);
  keepDrawn(p.body, () => {
    const W = p.body.clientWidth, H = 26 + rows.length * 32, l = W < 480 ? 118 : 170, top = Math.ceil(Math.max(...rows.flatMap(q => [q.a, q.b])) / 5) * 5, X = v => l + v / top * (W - l - 44); pic.setAttribute("viewBox", `0 0 ${W} ${H}`); pic.setAttribute("height", H); pic.replaceChildren();
    for (let v = 0; v <= top; v += 5) pic.append(svg("line", { x1: X(v), x2: X(v), y1: 4, y2: H - 22, class: v ? "gr" : "ax" }), text(v, X(v), H - 6, "middle"));
    rows.forEach((q, k) => { const y = 20 + k * 32, a = X(q.a), b = X(q.b), hit = svg("rect", { x: 0, y: y - 16, width: W, height: 32, fill: "transparent" }); hit.addEventListener("pointermove", e => tip(e, strong(q.name), `${q.a.toFixed(1)} a year, ${T.first} to ${g0 - 1}`, `${q.b.toFixed(1)} a year since ${g1 + 1}`)); hit.addEventListener("pointerleave", () => tip(null));
      pic.append(text(W < 480 ? q.name.replace("Newfoundland and Labrador", "Newfoundland") : q.name, l - 10, y + 4, "end"), svg("line", { x1: a, x2: b, y1: y, y2: y, stroke: "var(--muted)", "stroke-width": 2 }), svg("circle", { cx: b, cy: y, r: 6.5, fill: "var(--c2)" }), svg("circle", { cx: a, cy: y, r: 5, fill: "var(--water)", stroke: "var(--ink)", "stroke-width": 2 }), text(q.b.toFixed(1), Math.max(a, b) + 13, y + 4), hit); });
  });
  return p.fig;
}

/** The country through one year: tracks of all years, a few weeks at a time. */
function seasonBand(room, T, title) {
  const ca = T.land.key === "ca", DAYS = 365, bucket = Array.from({ length: DAYS }, () => []); let least = ca ? 0 : 2, wide = 10, at = ca ? 150 : 105, playing = 0, shown = [], lit = -1;
  for (let i = 0; i < T.n; i++) { const d = dateOf(T.t[i]); bucket[Math.min(364, Math.floor((Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / 864e5))].push(i); }
  const chart = el("div", { style: { height: "clamp(280px, 45vw, 600px)" } }), out = el("output", { for: "tor-day" }), slider = el("input", { type: "range", id: "tor-day", min: 0, max: 364, value: at, "aria-label": "Day of the year" }), tell = el("span");
  const gather = () => { shown = []; for (let k = -wide; k <= wide; k++) for (const i of bucket[(Math.round(at) + k + DAYS) % DAYS]) if (T.r[i] >= least) shown.push(i); };
  const day = k => new Date(Date.UTC(2001, 0, 1 + ((k % DAYS) + DAYS) % DAYS)).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });
  const map = new ChartMap(chart, T.land.box, {
    over(g) { drawTracks(g, map, T, shown, { width: map.k > 40 ? 2.4 : 1.5, alpha: lit >= 0 ? 0.35 : 0.9 }); if (lit >= 0) drawTracks(g, map, T, [lit], { width: 3.4 }); },
    hover(a, o, e, p) { const i = p && !playing ? nearestTrack(map, T, shown, p) : -1; if (i !== lit) { lit = i; map.grip.classList.toggle("hit", i >= 0); map.paint(); } i >= 0 ? tornadoTip(e, T, i, title(i)) : tip(null); },
    tap(a, o, e, p) { const i = nearestTrack(map, T, shown, p); if (i >= 0) location.hash = slug(T, i); },
  }, { label: "Tornado tracks by time of year", limit: 900 });
  const show = () => { gather(); out.value = day(Math.round(at)); slider.value = at; tell.textContent = `${count(shown.length)} tornadoes between ${day(Math.round(at) - wide)} and ${day(Math.round(at) + wide)}, ${ca ? "all years on record" : `all years since ${T.first}`}.`; map.paint(); };
  slider.addEventListener("input", () => { stop(); at = +slider.value; show(); });
  const play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : start() }, "Play the year");
  function start() { let last = performance.now(); lit = -1; play.textContent = "Pause"; const tick = now => { at = (at + Math.min(60, now - last) * 0.0135) % DAYS; last = now; show(); playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick); }
  function stop() { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the year"; }
  on(document, "visibilitychange", () => document.hidden && stop()); on(window, "hashchange", stop);
  room.append(el("section", { class: "band buff" }, el("div", { class: "row between", style: { "margin-bottom": "14px" } },
    el("div", {}, el("h2", {}, "The season moves"), el("p", { class: "prose", style: { "margin-top": "8px" } }, ca ? "On the prairies half of all tornadoes come between mid June and late July. In Ontario and Quebec the middle half runs from late June to mid August, and the last ones touch down in November. From December to February none is on record. Play the year to see it." : "Winter tornadoes stay near the Gulf coast. In spring they spread over the plains, by June they reach Canada, and in November the south has a second season. Play the year to see it.")),
    cells("tor-map", "Weakest rating on the map", [ca ? [0, "All"] : [4, "EF4+"], [1, "EF1+"], [2, "EF2+"], [3, "EF3+"]].sort((a, b) => a[0] - b[0]), least, v => { least = v; show(); })),
    chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), out), el("p", { class: "note", style: { "margin-top": "8px" } }, tell, " Click a track to open it.")));
  show();
  if (!calm()) new IntersectionObserver((e, me) => { if (e[0].intersectionRatio > 0.6 && !playing) { me.disconnect(); start(); } }, { threshold: [0, 0.61] }).observe(chart);
}

function lossBand(room, T, L, title) {
  const figs = [];
  const top = [...L.outbreaks].sort((a, b) => b.cost - a.cost), p = plot("Costliest tornado outbreaks", `Total direct cost, insured and uninsured, in ${L.priceYear} dollars. Hail and straight-line wind from the same storms are included. ${top.length} outbreaks named for their tornadoes cost a billion dollars or more from 1980 to 2024.`, {
    source: "NOAA NCEI Billion-Dollar Weather and Climate Disasters, doi:10.25921/stkw-7w73. NOAA stopped updating it in 2025; 2024 is the last year.",
    table: () => [["Event", `Cost, billion ${L.priceYear} $`, "Cost then, billion $", "Deaths"], top.map(o => [o.name, o.cost.toFixed(1), o.then.toFixed(1), o.deaths])] });
  ranked(p.body, () => top.slice(0, 14).map(o => ({ name: o.name, href: "#" + o.day, v: o.cost, text: money(o.cost * 1e9), tip: [o.name, `${money(o.cost * 1e9)} in ${L.priceYear} dollars`, `${money(o.then * 1e9)} at the time`, `${count(o.deaths)} deaths`] })), { color: "var(--g-mh)", label: "Costliest outbreaks" });
  figs.push(p.fig);
  if (L.rows?.length) {
    const link = r => el("a", { href: L.refs[r.ref].url }, L.refs[r.ref].short), q = plot("What insurers paid", "There is no public claims file for wind damage, as there is for floods. These are single figures from regulators, insurers and industry reports, in dollars of the year.", {});
    q.body.append(el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["Event", "Insured loss", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, L.rows.filter(r => r.what === "Insured loss").map(r => el("tr", {}, el("td", {}, el("a", { href: "#" + r.page }, r.event)), el("td", { style: { "font-weight": 600, "white-space": "nowrap" } }, r.value), el("td", {}, r.note), el("td", {}, link(r))))))));
    figs.push(q.fig);
  }
  room.append(el("section", { class: "band blue" }, el("h2", {}, "Losses and insurance"), el("div", { class: "plots", style: { "margin-top": "20px" } }, figs)));
}

function canadaLosses(room, T, L, title) {
  const link = r => el("a", { href: L.refs[r.ref].url }, L.refs[r.ref].short), paid = plot("What insurers paid", "Single figures of the Insurance Bureau of Canada and others, in Canadian dollars of the year. Most count a whole storm day, with hail and other wind.", {});
  paid.body.append(el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["Event", "Insured loss", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, L.rows.map(r => el("tr", {}, el("td", {}, el("a", { href: "#" + r.page }, r.event)), el("td", { style: { "font-weight": 600, "white-space": "nowrap" } }, r.value), el("td", {}, r.note), el("td", {}, link(r))))))));
  const known = Array.from({ length: T.n }, (_, i) => i).filter(i => T.usd[i] > 0).sort((a, b) => T.usd[b] - T.usd[a]), all = plot("Costliest on file", `Damage in Canadian dollars of the year, insured or not. The government\u2019s list gives a figure for ${count(known.length)} tornadoes, the project\u2019s list since 2017 for none.`, { table: () => [["Tornado", "Year", "Damage"], known.slice(0, 60).map(i => [title(i), T.y[i], money(T.usd[i])])] });
  ranked(all.body, () => known.slice(0, 12).map(i => ({ name: `${title(i).replace(/, [A-Z][^,]*$/, "")}, ${T.y[i]}`, href: "#" + slug(T, i), v: T.usd[i], text: money(T.usd[i]), tip: [title(i), `${money(T.usd[i])} in ${T.y[i]}`] })), { color: "var(--g-mh)", label: "Costliest tornadoes" });
  room.append(el("section", { class: "band blue" }, el("h2", {}, "Losses and insurance"), el("div", { class: "plots", style: { "margin-top": "20px" } }, all.fig, paid.fig)));
}

/** Search by common name, county and state, and year. */
function finder(T, names, title) {
  const ca = T.land.key === "ca", plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'").toLowerCase();              // é found by e
  const input = el("input", { type: "search", id: "find", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": "found", placeholder: ca ? "Barrie, Elie, 1987 Alberta" : "Joplin, Cullman Alabama, 1974 Ohio" }), list = el("ul", { id: "found", role: "listbox", hidden: true });
  let hits = [], at = -1, text;
  const paint = () => [...list.children].forEach((li, i) => li.setAttribute("aria-selected", i === at)), close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); at = -1; };
  const go = i => { location.hash = slug(T, i); };
  input.addEventListener("input", () => {
    const words = plain(input.value.trim()).split(/[\s,-]+/).filter(Boolean); if (words.join("").length < 3) return close();
    text ??= Array.from({ length: T.n }, (_, i) => plain(`${T.name.get(i) ?? ""} ${names?.get(T.fips[i])?.[0] ?? ""} ${T.states[T.s[i]]} ${(T.also.get(i) ?? []).map(k => T.states[k]).join(" ")}`.replaceAll("-", " ")));
    const year = words.filter(w => /^\d{4}$/.test(w)).map(Number)[0], rest = words.filter(w => !/^\d+$/.test(w)); hits = [];
    const [a, b] = year ? range(T, year) : [0, T.n];
    for (let i = a; i < b; i++) if (rest.every(w => (" " + text[i]).includes(" " + w))) hits.push(i);
    const score = i => (!ca && T.name.has(i) ? 1e6 : 0) + T.dead[i] * 100 + T.r[i] * 40 + T.l[i] / 10; hits.sort((p, q) => score(q) - score(p)); hits = hits.slice(0, 14);
    list.replaceChildren(...(hits.length ? hits.map(i => el("li", { role: "option", onpointerdown: e => { e.preventDefault(); go(i); } }, title(i), el("small", {}, `${dateOf(T.t[i]).toISOString().slice(0, 10)}, ${rated(T, i)}`))) : [el("li", {}, "No tornado found")]));
    list.hidden = false; input.setAttribute("aria-expanded", "true"); at = hits.length ? 0 : -1; paint();
  });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % (hits.length || 1); paint(); }
    else if (e.key === "Enter" && at >= 0) go(hits[at]); else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", close);
  return el("div", { class: "finder" }, el("label", { class: "field", for: "find" }, ca ? "Find by town, province or year" : "Find by town, county or year", input), list);
}
