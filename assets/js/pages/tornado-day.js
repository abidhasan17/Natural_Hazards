// One tornado day, 12 to 12 UTC: the outbreak on a map with a clock, what was written about it, and the tornadoes of the
// same day across the border.

import { el, on, efInk, efName, count, money, far, across, suggestUnit, useScale, windMph, tip, calm, ink } from "../state.js";
import { allTornadoes, counties, placeName, slug, dayDate, daySlug, tornadoTip, dateOf, minuteOf, DAY, NOON, badge, yearFile } from "../twisters.js";
import { efKey, cells, figure, giveFile } from "../parts.js";
import { ChartMap, drawTracks, nearestTrack, boxOf, clearOf } from "../trackmap.js";
import { localLayers } from "../local.js";
import { cyclone } from "../glyphs.js";
import { MONTHS, damageText, csv, noRecord } from "./tornado-year.js";

export default async function tornadoDay(room, stamp, land = "us") {
  const ca = land === "ca"; useScale(land); suggestUnit(ca ? "kmh" : "mph");
  const date = new Date(`${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6)}T12:00Z`), t0 = minuteOf(date), year = date.getUTCFullYear();
  const [T, names] = await Promise.all([allTornadoes(land), counties()]), { days, land: { many } } = T, title = i => placeName(T, i, names), ef = (r, t) => efName(r, t, T.land.from);
  if (isNaN(date)) { room.append(el("section", { class: "band" }, el("h1", {}, "No such day"), el("p", { class: "prose", style: { "margin-top": "12px" } }, "The link does not hold a valid date. ", el("a", { href: "#" + many }, "Pick a year"), "."))); return; }
  const ofDay = Q => { const v = []; for (let i = Q.from.get(year) ?? Q.n; i < Q.n && Q.t[i] < t0 + DAY; i++) if (Q.t[i] >= t0) v.push(i); return v; }, list = ofDay(T);
  const long = date.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }), day = Math.floor((t0 - NOON) / DAY);
  const crumb = el("p", { class: "crumb" }, el("a", { href: "#" + many }, "All years"), " / ", el("a", { href: `#${many}-${year}` }, `Tornadoes of ${year}${ca ? ", Canada" : ""}`));
  if (!list.length) { room.append(el("section", { class: "band" }, crumb, el("h1", {}, long), T.gap && year >= T.gap[0] && year <= T.gap[1] ? noRecord() : el("p", { class: "prose", style: { "margin-top": "12px" } }, `No tornado is on record ${T.land.where} for this day.`))); return; }
  const files = await Promise.all([...new Set(list.map(i => T.y[i]))].map(y => yearFile(T, y))), detail = new Map(files.flatMap(f => f.tornadoes.map(t => [t.id, t]))), rec = i => detail.get(T.id[i]);
  const n = r => list.filter(i => T.r[i] >= r).length, sum = key => list.reduce((s, i) => s + T[key][i], 0), mark = T.t[list[0]];
  let least = -1, clock = Infinity, playing = 0, lit = -1, some = list, over = null, far_ = -1;         // over: the other country's tornadoes of this day

  // Where each tornado is at a time. Old records have no end time; those tornadoes are given 35 mph.
  const life = i => T.dur[i] || Math.max(3, T.l[i] / 35 * 60), end = i => T.t[i] + life(i), timed = list.filter(i => T.sharp[i]);
  const from = T.t[timed[0] ?? list[0]] - 5, to = Math.max(...(timed.length ? timed : list).map(end)) + 5;
  const figures = el("dl", { class: "block" }), heading = () => figures.replaceChildren(...[figure("Tornadoes", count(list.length), `${n(1)} of ${ef(1, mark)} or stronger`), figure(`${ef(ca ? 2 : 3, mark)} or stronger`, count(n(ca ? 2 : 3)), `${n(4)} rated ${ef(4, mark)} or ${ef(5, mark)}`), figure("Deaths", count(sum("dead")), `${count(sum("hurt"))} injured`),
    sum("l") > 0 && figure("Path length, all together", far(sum("l")), ca && list.some(i => !T.l[i]) ? `${count(list.filter(i => T.l[i]).length)} have a length on file` : null), timed.length > 1 && figure("First and last", `${dateOf(T.t[timed[0]]).toISOString().slice(11, 16)}`, `to ${dateOf(T.t[timed.at(-1)]).toISOString().slice(11, 16)} UTC`), sum("usd") > 0 && (ca || year >= 1996) && figure(ca ? "Damage" : "Property damage", money(sum("usd")), ca ? "Canadian dollars of the year, where known" : "NOAA estimates, dollars of the year")].filter(Boolean));
  heading(); on(window, "unit", heading);

  const chart = el("div", { style: { height: "clamp(320px, 50vw, 660px)" } }), layers = localLayers(() => map.draw());
  const home = boxOf(T, core(T, list), 3);
  const map = new ChartMap(chart, home, {
    under(g) { if (map.k > 45) layers.under(g, map); },
    over(g) {
      if (map.k > 45) layers.over(g, map, clearOf(map, T, some, n(2) > 12 ? 2 : 1));
      if (over && clock === Infinity) { drawTracks(g, map, over.T, over.list, { width: map.k > 60 ? 3 : 2.4, alpha: lit >= 0 || far_ >= 0 ? 0.35 : 0.8 }); if (far_ >= 0) drawTracks(g, map, over.T, [far_], { width: 4.6, halo: true }); }
      const live = clock < Infinity; if (!live) { drawTracks(g, map, T, some, { width: map.k > 60 ? 3 : 2.4, alpha: lit >= 0 ? 0.35 : 1, halo: map.k > 60 }); if (lit >= 0) { drawTracks(g, map, T, [lit], { width: 4.6, halo: true }); } return; }
      const done = some.filter(i => T.sharp[i] && end(i) <= clock), on = some.filter(i => T.sharp[i] && T.t[i] <= clock && end(i) > clock);
      drawTracks(g, map, T, done, { width: 2.2, alpha: 0.55 });
      for (const i of on) {
        const f = (clock - T.t[i]) / life(i), x0 = map.x(T.o[i]), y0 = map.y(T.a[i]), x = x0 + (map.x(T.p[i]) - x0) * f, y = y0 + (map.y(T.b[i]) - y0) * f, w = 2.6 + 0.8 * Math.max(0, T.r[i]);
        g.lineCap = "round"; g.strokeStyle = ink("land", 0.9); g.lineWidth = w + 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke(); g.strokeStyle = efInk(T.r[i]); g.lineWidth = w; g.stroke();
        cyclone(g, x, y, 4.5 + 1.1 * Math.max(0, T.r[i]), { fill: efInk(T.r[i]), paper: ink("water"), turn: calm() ? 0 : clock / 2.2 });
      }
    },
    hover(a, o, e, p) { const i = p ? nearestTrack(map, T, some, p) : -1, j = i < 0 && p && over ? nearestTrack(map, over.T, over.list, p) : -1; if (i !== lit || j !== far_) { lit = i; far_ = j; map.grip.classList.toggle("hit", i >= 0 || j >= 0); map.paint(); mark_(); } i >= 0 ? tornadoTip(e, T, i, title(i)) : j >= 0 ? tornadoTip(e, over.T, j, placeName(over.T, j, names)) : tip(null); },
    tap(a, o, e, p) { const i = nearestTrack(map, T, some, p), j = i < 0 && over ? nearestTrack(map, over.T, over.list, p) : -1; if (i >= 0) location.hash = slug(T, i); else if (j >= 0) location.hash = slug(over.T, j); },
  }, { label: `Tornado tracks of ${long}`, limit: 2500, ruler: true });

  // --- player ------------------------------------------------------------------------------------------------
  const play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : go() }, "Play the day"), out = el("output", { for: "day-clock" }), slider = el("input", { type: "range", id: "day-clock", min: from, max: to, value: to, "aria-label": "Time" });
  const show = () => { out.value = clock === Infinity ? "Whole day" : `${dateOf(clock).toISOString().slice(11, 16)} UTC`; map.paint(); };
  slider.addEventListener("input", () => { stop(); clock = +slider.value >= to ? Infinity : +slider.value; show(); });
  function go() { if (clock === Infinity) clock = from; lit = -1; play.textContent = "Pause"; const pace = (to - from) / Math.min(40000, 9000 + 220 * list.length); let last = performance.now(); const tick = now => { clock += pace * Math.min(60, now - last); last = now; if (clock >= to) { clock = Infinity; stop(); slider.value = to; } else slider.value = clock; show(); if (playing) playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick); }
  function stop() { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the day"; }
  on(document, "visibilitychange", () => document.hidden && stop()); on(window, "hashchange", stop);

  // --- list and texts --------------------------------------------------------------------------------------------
  const table = el("table", { class: "storms" }), rows = new Map(); let sort = n(2) > 3 ? "r" : "t";
  const mark_ = () => rows.forEach((tr, i) => tr.classList.toggle("on", i === lit));
  const drawList = () => {
    const key = { r: i => -(T.r[i] * 1e6 + T.dead[i] * 1e3 + T.l[i]), t: i => T.t[i] }[sort]; rows.clear();
    table.replaceChildren(el("thead", {}, el("tr", {}, ["Tornado", "Touchdown, UTC", "Path", "Width", "Deaths", "Injuries", "Damage"].map((h, k) => el("th", { class: k ? "r" : null, scope: "col" }, h)))), el("tbody", {}, [...some].sort((a, b) => key(a) - key(b)).map(i => {
      const tr = el("tr", { onpointerenter: () => { lit = i; map.paint(); }, onpointerleave: () => { lit = -1; map.paint(); } }, el("td", {}, el("div", { class: "who" }, badge(T, i), el("a", { href: "#" + slug(T, i) }, title(i)))), el("td", { class: "r", "data-l": "Touchdown" }, T.sharp[i] ? dateOf(T.t[i]).toISOString().slice(11, 16) : ""),
        el("td", { class: "r", "data-l": "Path" }, T.l[i] ? far(T.l[i]) : ""), el("td", { class: "r", "data-l": "Width" }, T.w[i] ? across(T.w[i]) : ""), el("td", { class: "r", "data-l": "Deaths" }, T.dead[i] ? count(T.dead[i]) : ""), el("td", { class: "r", "data-l": "Injuries" }, T.hurt[i] ? count(T.hurt[i]) : ""), el("td", { class: "r", "data-l": "Damage" }, T.usd[i] ? damageText(T.usd[i], ca ? 9999 : year) : ""));
      rows.set(i, tr); return tr; })));
  };
  const filter = () => { some = list.filter(i => T.r[i] >= least); show(); drawList(); };
  const texts = new Map(); for (const f of files) for (const i of list) { const ep = rec(i)?.ep, t = ep && f.episodes[ep]; if (t && !texts.has(t)) texts.set(t, new Set()); if (t) for (const p of rec(i).in ?? []) texts.get(t).add(T.states[T.s[i]]); }
  const told = [...texts].sort((a, b) => b[0].length - a[0].length).slice(0, 12), step = (d, name, sign) => { let i = d < 0 ? list[0] - 1 : list.at(-1) + 1; return T.t[i] != null ? el("a", { class: "key", href: "#" + daySlug(T, Math.floor((T.t[i] - NOON) / DAY)), "aria-label": name }, sign) : null; };
  const wrote = ca ? list.map(i => [i, rec(i)?.text]).filter(q => q[1]).sort((a, b) => T.r[b[0]] - T.r[a[0]] || T.l[b[0]] - T.l[a[0]]) : [], beyond = el("p", { style: { margin: "10px 0 0" }, hidden: true });
  room.append(
    el("section", { class: "band" }, crumb, el("div", { class: "titleyear" }, step(-1, "Previous day with a tornado", "‹"), el("h1", {}, days[stamp] ? `${days[stamp]}` : long), step(1, "Next day with a tornado", "›")), days[stamp] && el("p", { style: { margin: "6px 0 0", "font-size": "1.12rem" } }, long), beyond,
      el("div", { style: { margin: "16px 0 22px" } }, figures), el("div", { class: "row between", style: { "margin-bottom": "12px" } }, cells("day-least", "Weakest rating to show", [[-1, "All"], [1, "EF1+"], [2, "EF2+"], [3, "EF3+"], [4, "EF4+"]].filter(([r]) => r < 0 || n(r)), -1, v => { least = v; filter(); }), efKey(!ca)),
      chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), out),
      el("p", { class: "note", style: { "margin-top": "10px" } }, `The day runs from 12 UTC on ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} to 12 UTC the next day, as the Storm Prediction Center counts it.`, ca || year < 1996 ? ` ${ca ? "The record gives" : "Records of this time give"} no end times, so in the animation each tornado moves at ${windMph(35)}.` : "", timed.length < list.length ? ` For ${count(list.length - timed.length)} only the day is on file; they show when the whole day does.` : "")),
    el("section", { class: "band", style: { "padding-top": "0" } }, el("div", { class: "row between", style: { "margin-bottom": "10px" } }, el("h2", {}, "Tornadoes of the day"), cells("day-sort", "Order", [["r", "Strongest first"], ["t", "In order of time"]], sort, v => { sort = v; drawList(); })), table,
      el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${many}-${stamp}.csv`, csv(T, some, title), e.target) }, "Save the list as CSV"))),
    told.length ? el("section", { class: "band blue" }, el("h2", {}, "What the weather offices wrote"), el("p", { class: "note", style: { margin: "6px 0 14px" } }, "Episode texts of NOAA Storm Events, unchanged except for broken characters."), told.map(([t, where], k) => el("details", { open: k === 0, style: { "margin-bottom": "6px" } }, el("summary", {}, [...where].join(", ")), t.split("\n").map(q => el("p", { class: "prose" }, q))))) : "",
    wrote.length ? el("section", { class: "band blue" }, el("h2", {}, "What the survey teams found"), el("p", { class: "note", style: { margin: "6px 0 14px" } }, "Texts of the Northern Tornadoes Project, unchanged. The strongest tornadoes first."), wrote.slice(0, 14).map(([i, t], k) => el("details", { open: k === 0, style: { "margin-bottom": "6px" } }, el("summary", {}, title(i)), t.split("\n").map(q => el("p", { class: "prose" }, q))))) : "");
  filter(); on(window, "unit", () => { drawList(); });

  // The border means nothing to a storm. The other record comes in afterwards, because the American one is large.
  const Q = await allTornadoes(ca ? "us" : "ca").catch(() => null), others = Q ? ofDay(Q) : []; if (!others.length || !room.isConnected) return;
  over = { T: Q, list: others }; beyond.hidden = false; beyond.append(`The same day also had ${others.length === 1 ? "a tornado" : `${count(others.length)} tornadoes`} ${Q.land.where}: `, el("a", { href: "#" + daySlug(Q, day) }, ca ? "the American side" : "the Canadian side"), "."); map.paint();
}
/** The tornadoes that make the outbreak: the strong ones when there are enough, without the odd one far away. */
function core(T, list) {
  const some = [3, 2, 1, -1].map(r => list.filter(i => T.r[i] >= r)).find(v => v.length >= 6) ?? list; if (some.length < 8) return some;
  const cut = key => { const v = some.map(i => T[key][i]).sort((a, b) => a - b); return [v[Math.floor(v.length * 0.06)], v[Math.ceil(v.length * 0.94) - 1]]; }, [s, n] = cut("a"), [w, e] = cut("o");
  return some.filter(i => T.a[i] >= s && T.a[i] <= n && T.o[i] >= w && T.o[i] <= e);
}
