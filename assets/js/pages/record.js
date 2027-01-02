// Pages of a hazard that is a list of events: all years, one year, one event. The hazard itself is in ../hazards.

import { thenToday } from "../prices.js";
import { loadIf, el, on, ink, count, money, day, suggestUnit, tip, calm, breath } from "../state.js";
import { hazardOf, openRecord, pageOf, tokenOf, span, badge, classKey, drawDots, nearestDot, dotTip, around, dateAt, minuteAt } from "../record.js";
import { yearPicker } from "../yearpicker.js";
import { plot, columns, ranked } from "../plots.js";
import { cells, figure, giveFile } from "../parts.js";
import { ChartMap } from "../map.js";
import { localLayers } from "../local.js";
import { REFS, cite } from "../refs.js";
import { stateOfTheArt } from "../research.js";
import { labOf } from "../labs/index.js";
import { MONTHS } from "./tornado-year.js";

export default async function record(room, name) {
  const { H, rest, single } = await hazardOf(name); if (H.unit) suggestUnit(H.unit); const R = await openRecord(H);
  if (single) { const i = R.at.get(rest); return i == null ? none(room, `No such ${H.word}`, "The link does not match anything on record. ", H) : one(room, H, R, i); }
  if (!rest) return all(room, H, R);
  return R.from.has(+rest) ? year(room, H, R, +rest) : none(room, `${H.name} of ${rest}`, `Nothing on record for this year. The record runs from ${R.first} to ${R.last}. `, H);
}
const none = (room, h, text, H) => { room.append(el("section", { class: "band" }, el("h1", {}, h), el("p", { class: "prose", style: { "margin-top": "12px" } }, text, el("a", { href: "#" + H.path }, "Pick a year"), "."))); };
const nameOf = (H, y) => H.yearName?.(y) ?? String(y);
const heading = (H, y) => H.yearHead ? H.yearHead(y) : H.yearName ? `${H.name}, ${H.yearName(y)}` : `${H.name} of ${y}`;
const placeSelect = (id, H, R, list, change) => el("label", { class: "field", for: id }, H.placeWord, el("select", { id, onchange: e => change(+e.target.value) }, el("option", { value: -1 }, H.allPlaces),
  [...new Set(list.flatMap(i => [R.s[i], ...(R.also.get(i) ?? [])]))].filter(k => R.places[k]).map(k => [R.places[k], k]).sort((a, b) => a[0].localeCompare(b[0])).map(([n, k]) => el("option", { value: k }, n))));

// ---- all years ---------------------------------------------------------------------------------------------------------
async function all(room, H, R) {
  const years = Array.from({ length: R.last - R.first + 1 }, (_, k) => R.first + k), every = Array.from({ length: R.n }, (_, i) => i), K = H.classes.length; let where = -1, least = -1, tally, again = [];
  const gather = () => { tally = where < 0 && H.tally ? H.tally(R) : new Map(); if (!tally.size) { for (const y of years) tally.set(y, new Float64Array(K + 1)); for (const i of every) if (R.in(i, where)) tally.get(R.y[i])[R.k[i] + 1]++; } };
  const from = (y, r) => { let n = 0; const t = tally.get(y); if (t) for (let k = r + 1; k <= K; k++) n += t[k]; return n; }, some = (test = () => true) => every.filter(i => R.in(i, where) && test(i));
  gather();

  // the picker
  const yr = el("span", { class: "yr" }), facts = el("dl"), open = el("a", { class: "burgee" }), pair = ([dt, dd]) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd));
  const picker = yearPicker({ years, start: R.last, label: "Year", height: "clamp(210px, 25vw, 320px)", href: y => `${H.path}-${y}`, unitMax: H.tall ?? 26, top: () => Math.max(1, ...years.map(y => from(y, least))),
    column(g, y, x, w, base, unit) { let up = 0; for (let r = K - 1; r >= least; r--) { const h = (tally.get(y)?.[r + 1] ?? 0) * unit; if (!h) continue; g.fillStyle = ink(tokenOf(H, r)); g.fillRect(x, base - up - h, w, Math.max(0.4, h - (h > 3 ? 0.8 : 0))); up += h; } return up; },
    said(y) { const list = R.year(y).filter(i => R.in(i, where)), f = H.readout(R, list, from(y, least)); yr.textContent = nameOf(H, y); open.textContent = `Open ${nameOf(H, y)}`; open.href = `#${H.path}-${y}`; facts.replaceChildren(...f.map(pair)); return `${nameOf(H, y)}: ${f.map(q => q[1] + " " + q[0]).join(", ")}`; } });
  const lab = labOf(H.lab ?? H.path);
  room.append(el("header", { class: "lead" },
    el("div", { class: "row between" }, el("div", {}, el("h1", {}, H.head ?? H.name), el("p", { class: "prose" }, H.lead(R)), el("div", { class: "row", style: { "margin-top": "14px" } }, H.views && cells("rec-view", "Which record", H.views, H.path, v => { location.hash = v; }), lab.button)), finder(H, R))), el("section", { class: "band" },
    el("div", { class: "row between" }, el("div", { class: "row" }, placeSelect("rec-place", H, R, every, v => { where = v; gather(); picker.show(); again.forEach(f => f()); }), H.least && cells("rec-least", "Weakest to show", H.least, -1, v => { least = v; picker.show(); })), H.key?.() ?? classKey(H)),
    picker.box, el("div", { class: "readout" }, yr, years.length > 150 && el("span", { class: "row", style: { gap: "4px" } }, [-1, 1].map(d => el("button", { class: "key", type: "button", "aria-label": d < 0 ? "Year before" : "Year after", onclick: () => picker.step(d) }, d < 0 ? "‹" : "›"))), facts, open), el("p", { class: "note", style: { "margin-top": "12px" } }, H.note(R))));
  picker.show(); room.append(lab.box); await breath(room);
  const tool = await H.tool?.(room); if (tool) room.append(tool);
  if (H.dot) room.append(century(H, R, years)); await breath(room);

  // all years together
  const here = () => where < 0 ? H.whole : `in ${R.places[where]}`, api = { R, H, some, here, years, again, full: new Date(R.through + "T00:00Z").getUTCMonth() === 11 ? R.last : R.last - 1 }, figs = [];
  const months = plot("Through the year", "", { table: () => [["Month", H.name], byMonth().map((v, m) => [MONTHS[m], v])] }), byMonth = () => { const v = Array(12).fill(0); for (const i of some(i => R.loose.get(i) !== 2)) v[R.date(i).getUTCMonth()]++; return v; };
  if (!H.aseasonal) { const draw = columns(months.body, () => byMonth().map((v, m) => ({ x: m, parts: [[v, "var(--ts)"]], tip: [MONTHS[m], `${count(v)} ${H.many}`] })), { height: 210, label: `${H.name} by month`, xTicks: d => d.map(q => q.x), xName: m => MONTHS[m], yName: count }); again.push(() => { draw(); months.sub(`${H.name} on record ${here()} by month, ${R.first} to ${R.last}.${R.loose.size ? " Those without a known month are left out." : ""}`); months.refresh(); }); figs.push(months.fig); }
  figs.push(...await H.plots(api));
  const places = plot(H.placeWord.replace(/y$/, "ie") + "s", "", { table: () => [[H.placeWord, H.name, "Deaths"], ranks().map(q => [q.name, q.v, q.dead])] }), ranks = () => { const m = new Map(); for (const i of every) for (const s of [R.s[i], ...(R.also.get(i) ?? [])]) { if (!R.places[s]) continue; const q = m.get(s) ?? { name: R.places[s], v: 0, dead: 0 }; q.v++; m.set(s, q); if (s === R.s[i]) q.dead += R.dead[i]; } return [...m.values()].sort((a, b) => b.v - a.v); };
  ranked(places.body, () => ranks().slice(0, 14).map(q => ({ name: q.name, v: q.v, text: count(q.v), tip: [q.name, `${count(q.v)} ${H.many}`, q.dead && `${count(q.dead)} deaths`].filter(Boolean) })), { color: "var(--ts)", label: H.placeWord }); places.sub(`${H.name} on record, ${R.first} to ${R.last}. One that touched several counts in each.`); figs.push(places.fig);
  const deaths = plot("Deaths by year", "", { table: () => [["Year", "Deaths"], years.filter(y => y >= (H.deathsFrom ?? 0)).map(y => [y, killed.get(y)]).reverse()] }); let killed = new Map();
  if (R.dead.some(v => v)) { const known = years.filter(y => y >= (H.deathsFrom ?? 0)), draw = columns(deaths.body, () => known.map(y => ({ x: y, parts: [[killed.get(y) ?? 0, "var(--g-mh)"]], go: `${H.path}-${y}`, tip: [String(y), `${count(killed.get(y) ?? 0)} deaths`] })), { height: 210, label: "Deaths by year", yName: count, xTicks: () => known.filter(y => y % (known.length > 200 ? 50 : known.length > 90 ? 20 : known.length > 36 ? 10 : 5) === 0) }); again.push(() => { killed = new Map(years.map(y => [y, 0])); for (const i of some()) killed.set(R.y[i], killed.get(R.y[i]) + R.dead[i]); draw(); deaths.sub(`${H.deaths ?? "Direct deaths"} ${here()}.${H.deathsFrom > R.first ? ` The source has them from ${H.deathsFrom}.` : ""}`); deaths.refresh(); }); figs.push(deaths.fig); }
  const rec = plot("Records", "", { size: "wide" }), box = el("div", { class: "scroll" }); rec.body.append(box); figs.push(rec.fig);
  again.push(() => { box.replaceChildren(el("div", { class: "records" }, H.records.map(([h, v, text, test]) => { const top = some(i => v(R, i) > 0 && (!test || test(R, i))).sort((a, b) => v(R, b) - v(R, a)).slice(0, 7); return top.length ? el("div", {}, el("h4", {}, h), el("ol", {}, top.map(i => el("li", {}, el("a", { href: R.href(i) }, /\b(1[89]|20)\d\d\b/.test(R.title(i)) ? R.title(i) : `${R.title(i)}, ${R.date(i).getUTCFullYear()}`), el("b", {}, text(R, i)))))) : null; }))); rec.sub(H.recordNote ?? `Top seven ${here()}.`); });
  room.append(el("section", { class: "band" }, el("h2", {}, "All years together"), el("div", { class: "plots", style: { "margin-top": "20px" } }, figs)));
  again.forEach(f => f()); on(window, "unit", () => { picker.show(); again.forEach(f => f()); });
  await stateOfTheArt(room, H.lab ?? H.path);
  const losses = await loadIf("data/other-losses.json", null); const band = losses?.[H.path] && lossBand(H, R, losses[H.path], losses.refs); if (band) room.append(band);
  room.append(el("section", { class: "band" }, el("h2", {}, "Sources"), el("ol", { class: "refs", style: { "margin-top": "12px" } }, H.refs.map(k => el("li", {}, cite(REFS[k]))))));
}

/** Every event on one chart, a stretch of years at a time. */
function century(H, R, years) {
  const chart = el("div", { style: { height: "clamp(260px, 42vw, 560px)" } }), least = H.mapLeast ?? 0, big = Array.from({ length: R.n }, (_, i) => i).filter(i => R.k[i] >= least && R.a[i] != null), wide = Math.max(1, Math.round(years.length / 24)); let now = Infinity, list = big, lit = -1, timer = 0;
  const map = new ChartMap(chart, H.home, { over(g, m) { drawDots(g, m, R, list, { alpha: lit >= 0 ? 0.45 : 0.88 }); if (lit >= 0) drawDots(g, m, R, [lit], { grow: 2 }); }, hover(a, o, e, p) { const i = p ? nearestDot(map, R, list, p) : -1; if (i !== lit) { lit = i; map.grip.classList.toggle("hit", i >= 0); map.paint(); } i >= 0 ? dotTip(e, R, i) : tip(null); }, tap(a, o, e, p) { const i = nearestDot(map, R, list, p); if (i >= 0) location.hash = R.href(i); } }, { label: `${H.name} on record`, limit: 900 });
  const slide = el("input", { type: "range", id: "rec-years", min: years[0], max: years.at(-1) + 1, value: years.at(-1) + 1, "aria-label": "Years" }), out = el("output", { for: "rec-years" }), play = el("button", { class: "burgee", type: "button", onclick: () => timer ? stop() : go() }, "Play the years");
  const show = () => { const live = now <= years.at(-1); list = live ? big.filter(i => R.y[i] > now - wide && R.y[i] <= now) : big; out.value = live ? (wide > 1 ? `${Math.max(years[0], now - wide + 1)} to ${now}` : now) : "All years"; map.paint(); }, stop = () => { clearInterval(timer); timer = 0; play.textContent = "Play the years"; };
  const go = () => { if (now > years.at(-1)) now = years[0]; play.textContent = "Pause"; timer = setInterval(() => { now++; slide.value = now; show(); if (now > years.at(-1)) { now = Infinity; show(); stop(); } }, Math.max(120, 20000 / years.length)); };
  slide.addEventListener("input", () => { stop(); now = +slide.value > years.at(-1) ? Infinity : +slide.value; show(); }); on(window, "hashchange", stop); show();
  return el("section", { class: "band buff" }, el("h2", {}, H.mapHead), el("p", { class: "prose", style: { margin: "8px 0 16px" } }, H.mapText(R, big.length)), chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slide), out));
}

function finder(H, R) {
  const input = el("input", { type: "search", id: "find", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": "found", placeholder: H.example }), list = el("ul", { id: "found", role: "listbox", hidden: true }); let hits = [], at = -1, text;
  const paint = () => [...list.children].forEach((li, i) => li.setAttribute("aria-selected", i === at)), close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); at = -1; }, go = i => { location.hash = R.href(i); };
  input.addEventListener("input", () => {
    const words = input.value.trim().toLowerCase().split(/[\s,]+/).filter(Boolean); if (words.join("").length < 3) return close();
    text ??= R.name.map((n, i) => ` ${n} ${R.town?.[i] ?? ""} ${[R.s[i], ...(R.also.get(i) ?? [])].map(k => R.places[k]).join(" ")}`.toLowerCase().replace(/[(),.]/g, " ")); const y = words.filter(w => /^\d{4}$/.test(w)).map(Number)[0], rest = words.filter(w => !/^\d+$/.test(w)); hits = [];
    for (let i = 0; i < R.n; i++) if ((!y || R.date(i).getUTCFullYear() === y) && rest.every(w => text[i].includes(" " + w))) hits.push(i);
    const score = i => R.k[i] * 50 + Math.log10(1 + R.dead[i]) * 60 + Math.log10(1 + R.usd[i]) * 6; hits = hits.sort((p, q) => score(q) - score(p)).slice(0, 14);
    list.replaceChildren(...(hits.length ? hits.map(i => el("li", { role: "option", onpointerdown: e => { e.preventDefault(); go(i); } }, R.title(i), el("small", {}, R.when(i)))) : [el("li", {}, "Nothing found")])); list.hidden = false; input.setAttribute("aria-expanded", "true"); at = hits.length ? 0 : -1; paint();
  });
  input.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % (hits.length || 1); paint(); } else if (e.key === "Enter" && at >= 0) go(hits[at]); else if (e.key === "Escape") close(); }); input.addEventListener("blur", close);
  return el("div", { class: "finder" }, el("label", { class: "field", for: "find" }, "Find by place or year", input), list);
}

// ---- losses --------------------------------------------------------------------------------------------------------------
const link = (href, t) => href ? el("a", { href }, t) : t;
function lossBand(H, R, L, refs) {
  const head = v => el("thead", {}, el("tr", {}, v.map(([h, r]) => el("th", { scope: "col", class: r ? "r" : null }, h)))), figs = [];
  if (L.billion?.length) { const p = plot("Costliest events since 1980", `Total direct cost in ${L.priceYear} dollars, insured and uninsured, United States. NOAA stopped this list in 2025; 2024 is the last year.`, { table: () => [["Event", "Cost, $ billion", "Deaths"], L.billion.map(o => [o.name, o.cost, o.dead])] }); ranked(p.body, () => L.billion.slice(0, 12).map(o => ({ name: o.name, href: o.go ? "#" + o.go : null, v: o.cost, text: money(o.cost * 1e9), tip: [o.name, `${money(o.cost * 1e9)} in ${L.priceYear} dollars`, `${count(o.dead)} deaths`] })), { color: "var(--g-mh)", label: "Costliest events", roomy: true }); figs.push(p.fig); }
  if (L.insured?.length) figs.push(el("div", { class: "plot" }, el("h3", {}, "What insurers paid"), el("p", { class: "sub" }, "Single figures from regulators, insurers and industry reports, in dollars of the year."), el("div", { class: "scroll" }, el("table", {}, head([["Event"], ["Insured loss", 1], ["What it covers"], ["Source"]]), el("tbody", {}, L.insured.map(q => el("tr", {}, el("td", {}, link(q.go && "#" + q.go, q.name)), el("td", { class: "r" }, el("b", {}, q.value)), el("td", {}, q.note), el("td", {}, link(refs[q.ref].url, refs[q.ref].short)))))))));
  if (L.fema?.length) figs.push(el("div", { class: "plot", style: { "grid-column": "1 / -1" } }, el("h3", {}, "What the government paid"), el("p", { class: "sub" }, "Largest federal disaster declarations by money approved for families and committed for public repairs. FEMA, dollars of the year; public repairs are on file from 1998, money for families from 2002."), el("div", { class: "scroll" }, el("table", {}, head([["Declaration"], ["State"], ["Year", 1], ["Families", 1], ["Public repairs", 1], ["Total", 1]]), el("tbody", {}, L.fema.map(q => el("tr", {}, el("td", {}, link(`https://www.fema.gov/disaster/${q.no}`, q.title)), el("td", {}, q.state), el("td", { class: "r" }, q.year), el("td", { class: "r" }, q.families ? money(q.families) : ""), el("td", { class: "r" }, q.public ? money(q.public) : ""), el("td", { class: "r" }, el("b", {}, money(q.families + q.public))))))))));
  if (!figs.length) return null;
  return el("section", { class: "band blue" }, el("h2", {}, L.billion?.length || L.insured?.length ? "Losses and insurance" : "Federal aid in the United States"), L.text && el("p", { class: "prose", style: { margin: "8px 0 0" } }, L.text), el("div", { class: "plots", style: { "margin-top": "18px" } }, figs));
}

// ---- one year --------------------------------------------------------------------------------------------------------------
async function year(room, H, R, y) {
  const list0 = R.year(y); let where = -1, least = -1, some = list0, drawn = list0, clock = Infinity, playing = 0, lit = -1, sort = H.columns[0][0], down = true, rows = 60;
  const step = (q, name, mark) => R.from.has(q) ? el("a", { class: "key", href: `#${H.path}-${q}`, "aria-label": `${name}, ${nameOf(H, q)}` }, mark) : null, figures = el("dl", { class: "block" }), strip = () => figures.replaceChildren(...H.yearFigures(R, list0, y).filter(Boolean)); strip();
  const chart = el("div", { style: { height: "clamp(270px, 42vw, 560px)" } }), extra = await H.yearLayer?.({ R, y, list: list0, redraw: () => map?.paint() });
  const map = H.dot && new ChartMap(chart, H.home, {
    over(g, m) { const live = clock < Infinity; extra?.over?.(g, m, { clock, least, lit, list: drawn }); if (extra?.only) return; drawDots(g, m, R, drawn, { alpha: lit >= 0 || live ? 0.45 : 0.9 }); if (live) drawDots(g, m, R, drawn.filter(i => R.t[i] > clock - 5760)); if (lit >= 0) drawDots(g, m, R, [lit], { grow: 2 }); },
    hover(a, o, e, p) { if (extra?.hover) return extra.hover(e, map, p); const i = p ? nearestDot(map, R, drawn, p) : -1; if (i !== lit) { lit = i; map.grip.classList.toggle("hit", i >= 0); map.paint(); } i >= 0 ? dotTip(e, R, i) : tip(null); },
    tap(a, o, e, p) { if (extra?.tap) return extra.tap(map, p); const i = nearestDot(map, R, drawn, p); if (i >= 0) location.hash = R.href(i); } }, { label: heading(H, y), limit: 900 });
  const t0 = R.t[list0[0]], t1 = R.t[list0.at(-1)], play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : go() }, "Play the year"), slider = el("input", { type: "range", id: "rec-clock", min: 0, max: 1000, value: 1000, "aria-label": "Date" }), out = el("output", { for: "rec-clock" });
  const upto = () => { drawn = clock === Infinity ? some : some.filter(i => R.t[i] <= clock || R.loose.get(i) === 2); out.value = clock === Infinity ? "Whole year" : day(dateAt(clock), false); map?.paint(); }, stop = () => { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the year"; };
  const go = () => { if (clock === Infinity) clock = t0; play.textContent = "Pause"; let last = performance.now(); const tick = n => { clock += (t1 - t0 + 1440) / 20000 * Math.min(60, n - last); last = n; if (clock >= t1 + 1440) { clock = Infinity; stop(); } slider.value = clock === Infinity ? 1000 : 1000 * (clock - t0) / (t1 - t0 + 1440); upto(); if (playing) playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick); };
  slider.addEventListener("input", () => { stop(); clock = +slider.value >= 1000 ? Infinity : t0 + (t1 - t0 + 1440) * slider.value / 1000; upto(); }); on(document, "visibilitychange", () => document.hidden && stop()); on(window, "hashchange", stop);
  const table = el("table", { class: "storms" }), more = el("div", { class: "actions" }), COLS = [...H.columns, ["dead", "Deaths", (R, i) => R.dead[i], (R, i) => R.dead[i] ? count(R.dead[i]) : ""], ...(R.usd.some(v => v) ? [["usd", "Damage", (R, i) => R.usd[i], (R, i) => R.usd[i] ? money(R.usd[i]) : ""]] : [])];
  const draw = () => {
    const key = COLS.find(c => c[0] === sort)[2], order = [...some].sort((a, b) => (key(R, a) - key(R, b) || a - b) * (down ? -1 : 1));
    table.replaceChildren(el("thead", {}, el("tr", {}, COLS.map(([id, h], k) => el("th", { class: k ? "r" : null, scope: "col", "aria-sort": sort === id ? (down ? "descending" : "ascending") : null }, el("button", { type: "button", onclick: () => { down = sort === id ? !down : id !== "t"; sort = id; draw(); } }, h))))),
      el("tbody", {}, order.slice(0, rows).map(i => el("tr", { onpointerenter: () => { lit = i; map?.paint(); }, onpointerleave: () => { lit = -1; map?.paint(); } }, COLS.map(([, h, , cell], k) => k ? el("td", { class: "r", "data-l": h }, cell(R, i)) : el("td", {}, el("div", { class: "who" }, badge(H, R.k[i], H.mark?.(R, i)), el("a", { href: R.href(i) }, cell(R, i)))))))));
    more.replaceChildren(...[some.length > rows && el("button", { class: "burgee plain", type: "button", onclick: () => { rows += 200; draw(); } }, `Show ${count(Math.min(200, some.length - rows))} more of ${count(some.length)}`), el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${H.path}-${y}.csv`, csv(H, R, some), e.target) }, "Save the list as CSV")].filter(Boolean));
  }, filter = () => { some = list0.filter(i => R.in(i, where) && R.k[i] >= least); rows = 60; upto(); draw(); };
  room.append(el("header", { class: "lead" }, el("p", { class: "crumb" }, el("a", { href: "#" + H.path }, "All years")), el("div", { class: "titleyear" }, step(y - 1, "Previous year", "‹"), el("h1", {}, heading(H, y)), step(y + 1, "Next year", "›"))), el("section", { class: "band" }, el("div", { style: { margin: "0 0 24px" } }, figures),
    el("div", { class: "row between", style: { "margin-bottom": "12px" } }, el("div", { class: "row" }, placeSelect("rec-place", H, R, list0, v => { where = v; filter(); if (map) { map.home = v < 0 ? H.home : around(R, some.length ? some : list0, 4); map.show(map.home, true); } }), H.least && cells("rec-least", "Weakest to show", H.least, -1, v => { least = v; filter(); })), H.key?.() ?? classKey(H)),
    map && [chart, el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), out)], H.yearNote && el("p", { class: "note", style: { "margin-top": "10px" } }, H.yearNote(R, y)), extra?.node), el("section", { class: "band", style: { "padding-top": map ? "0" : "10px" } }, el("h2", {}, H.listHead ?? `${H.name} of the year`), el("p", { class: "note" }, "Press a heading to sort. ", H.tableNote ?? ""), table, more));
  filter(); on(window, "unit", () => { strip(); draw(); map?.paint(); });
}
const csv = (H, R, list) => [["id", H.local ? "begin_local" : "begin_utc", H.local ? "end_local" : "end_utc", "name", "places", "class", H.csvValue ?? "value", "lat", "lon", "deaths", "injuries", "damage_usd", "insurance_paid_usd"].join(), ...list.map(i => [R.id[i], R.loose.has(i) ? R.date(i).toISOString().slice(0, R.loose.get(i) === 2 ? 4 : 7) : R.date(i).toISOString().slice(0, 16) + (H.local ? "" : "Z"), R.dur[i] ? dateAt(R.end(i)).toISOString().slice(0, 16) + (H.local ? "" : "Z") : "", R.title(i), [R.s[i], ...(R.also.get(i) ?? [])].map(k => R.places[k]).join("; "), H.classes[R.k[i]]?.name ?? "", R.v[i] ?? "", R.a[i] ?? "", R.o[i] ?? "", R.dead[i], R.hurt[i], R.usd[i] || "", R.ins[i] || ""].map(v => /[",]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : v).join())].join("\n");

// ---- one event ----------------------------------------------------------------------------------------------------------------
async function one(room, H, R, i) {
  const page = await pageOf(R, i), y = R.y[i], losses = (await loadIf("data/other-losses.json", null)), ctx = { H, R, i, page, room, title: R.title(i), losses };
  const total = losses?.[H.path]?.billion?.find(q => q.go === `${H.one}-${R.id[i]}`), body = await H.event(ctx), figures = el("dl", { class: "block" }), strip = () => { const list = body.figures().filter(Boolean); if (total) { const k = list.findIndex(f => /damage/i.test(f.querySelector("dt")?.textContent ?? "")); list.splice(k < 0 ? list.length : k, k < 0 ? 0 : 1, figure("Total cost", money(total.then * 1e9), "NOAA, insured and uninsured, dollars of the year")); } figures.replaceChildren(...list); }; strip(); on(window, "unit", strip);
  const near = [i - 1, i + 1].map(q => q >= 0 && q < R.n ? q : null), /* an event of more than a year has no single year to adjust from */ rows = (body.losses?.() ?? []).filter(Boolean).map(r => R.usd[i] > 0 && r[1] === money(R.usd[i]) && R.dur[i] <= 527040 && thenToday(R.usd[i], y) ? [r[0], r[1], r[2], `${r[3]}. ${thenToday(R.usd[i], y)}`, ...r.slice(4)] : r);
  for (const q of losses?.[H.path]?.billion ?? []) if (q.go === `${H.one}-${R.id[i]}`) rows.push(["Total cost", money(q.then * 1e9), "United States", `${q.name}. ${money(q.cost * 1e9)} in ${losses[H.path].priceYear} dollars, insured and uninsured`, "https://doi.org/10.25921/stkw-7w73", "NOAA NCEI Billion-Dollar Disasters"]);
  for (const q of losses?.[H.path]?.insured ?? []) if (q.go === `${H.one}-${R.id[i]}`) rows.push(["Insured loss", q.value, q.where ?? "", q.note, losses.refs[q.ref].url, losses.refs[q.ref].short]);
  room.append(el("header", { class: "lead" }, el("p", { class: "crumb" }, el("a", { href: "#" + H.path }, "All years"), " / ", el("a", { href: `#${H.path}-${y}` }, heading(H, y))), el("div", { class: "row", style: { "align-items": "center", gap: "14px" } }, el("h1", {}, R.title(i)), (H.classes[R.k[i]] || H.mark) && el("span", { class: "big" }, badge(H, R.k[i], H.mark?.(R, i)))), el("p", { class: "when" }, body.when ?? span(R, i) + ".")), el("section", { class: "band" }, figures, body.first), ...(body.sections ?? []).filter(Boolean));
  if (rows.length) room.append(el("section", { class: "band buff" }, el("h2", {}, rows.some(r => /insur/i.test(`${r[0]} ${r[3]}`)) ? "Losses and insurance" : "Losses"), el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Amount", "Where", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, el("td", {}, r[0]), el("td", {}, el("b", {}, r[1])), el("td", {}, r[2]), el("td", {}, r[3]), el("td", {}, link(r[4], r[5])))))))));
  room.append(el("section", { class: "band" }, el("h2", {}, "Sources"), body.save && el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(...body.save(), e.target) }, body.saveName ?? "Save as CSV")), el("ol", { class: "refs", style: { "margin-top": "14px" } }, [...new Set([...H.refs, ...(body.refs ?? [])])].filter(k => REFS[k]).map(k => el("li", {}, cite(REFS[k])))),
    el("div", { class: "actions", style: { "margin-top": "20px" } }, near[0] != null && el("a", { class: "burgee plain", href: R.href(near[0]) }, "Earlier"), near[1] != null && el("a", { class: "burgee plain", href: R.href(near[1]) }, "Later"))));
  body.after?.();
}
