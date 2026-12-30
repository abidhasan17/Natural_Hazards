// All seasons: the year picker, a name search, and the combined statistics.

import { allStorms, loadIf, el, on, fit, ink, classInk, classOf, CLASS, CLASS_NAME, BASIN, title, slug, wind, unitName, speed, limits, count, money, month,
  keepDrawn, tip } from "../state.js";
import { plot, columns, ranked, heat } from "../plots.js";
import { scaleKey } from "../parts.js";
import { REFS } from "../refs.js";

export default async function hurricanes(room) {
  const [all, losses] = await Promise.all([allStorms(), loadIf("data/losses.json", { storms: {} })]);
  const first = all[0].season, last = all.at(-1).season, years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const lossOf = s => losses.storms[s.sid];
  let basin = "all", year = all.now;

  const pool = () => basin === "all" ? all : all.filter(s => s.basin === basin);
  let byYear;
  const gather = () => {
    byYear = new Map(years.map(y => [y, []]));
    for (const s of pool()) if (s.w == null || s.w >= 34) byYear.get(s.season).push(s);
    for (const v of byYear.values()) v.sort((p, q) => (q.w ?? -1) - (p.w ?? -1));
  };
  gather();

  // --- picker -----------------------------------------------------------------------------------
  const canvas = el("canvas", { "aria-hidden": "true" });
  const chart = el("div", { class: "years", tabindex: "0", role: "slider", "aria-label": "Season", "aria-valuemin": first, "aria-valuemax": last, style: { height: "clamp(230px, 27vw, 350px)" } }, canvas);
  const yr = el("span", { class: "yr" }), facts = el("dl"), open = el("a", { class: "burgee" });
  const basins = el("fieldset", { class: "cells" }, el("legend", { class: "hush" }, "Part of the world"),
    ["all", ...Object.keys(BASIN)].map((b, i) => el("label", {}, el("input", { type: "radio", name: "basin", id: "basin-" + b, value: b, checked: !i, onchange: () => { basin = b; gather(); show(); redraw(); } }), el("span", {}, b === "all" ? "World" : BASIN[b]))));

  room.append(el("section", { class: "band" },
    el("div", { class: "row between" },
      el("div", {}, el("h1", {}, "Hurricanes, typhoons and cyclones"),
        el("p", { class: "prose", style: { "margin-top": "10px" } }, `Each mark is one storm, ${count(all.filter(s => s.w == null || s.w >= 34).length)} of them since ${first}, the strongest at the bottom. Pick a year to open its season.`)),
      finder(all)),
    el("div", { class: "row between", style: { "margin-top": "22px" } }, basins, scaleKey()),
    chart,
    el("div", { class: "readout" }, yr, facts, open),
    el("p", { class: "note", style: { "margin-top": "12px" } }, "Gray marks are storms with a track but no wind on record. Before satellites, storms that stayed at sea were often missed, so early counts are too low; by how much is still debated (", el("a", { href: REFS.undercount.url }, "Landsea and others 2010"), ").")));

  const geometry = () => { const W = canvas.clientWidth, l = 34; return { W, l, slot: (W - l) / years.length }; };
  const draw = () => {
    const [g, W, H] = fit(canvas), { l, slot } = geometry(), base = H - 24, most = Math.max(...[...byYear.values()].map(v => v.length));
    const unit = Math.min(11, (base - 16) / most), gap = unit > 5 ? 1.6 : unit > 2.6 ? 0.9 : 0.5, w = Math.max(1, slot - (slot > 4 ? 1.4 : 0.5));
    g.clearRect(0, 0, W, H);
    g.font = `500 12.5px "National Park", sans-serif`; g.fillStyle = ink("ink"); g.textAlign = "right"; g.textBaseline = "middle";
    const every = [1, 2, 5, 10, 25, 50].find(s => s * unit > 34) ?? 50;
    g.strokeStyle = ink("ink", 0.16);
    for (let v = every; v * unit < base - 6; v += every) { const y = Math.round(base - v * unit) + 0.5; g.beginPath(); g.moveTo(l, y); g.lineTo(W, y); g.stroke(); g.fillText(v, l - 7, y); }
    years.forEach((y, i) => {
      const x = l + i * slot;
      byYear.get(y).forEach((s, k) => { g.fillStyle = classInk(classOf(s.w)); g.fillRect(x, base - (k + 1) * unit, w, Math.max(0.6, unit - gap)); });
    });
    g.strokeStyle = ink("ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(l, base + 0.5); g.lineTo(W, base + 0.5); g.stroke();
    g.fillStyle = ink("ink"); g.textAlign = "center";
    const each = [10, 20, 50].find(s => s * slot > 44) ?? 50;
    years.forEach((y, i) => { if (y % each === 0) { const x = l + (i + 0.5) * slot; g.fillRect(x - 0.6, base, 1.2, 5); if (Math.abs(y - year) * slot > 48) g.fillText(y, x, base + 15); } });
    const x = l + (year - first + 0.5) * slot, top = base - byYear.get(year).length * unit - 7;
    g.fillStyle = g.strokeStyle = ink("magenta"); g.lineWidth = 1.5;
    g.strokeRect(x - slot / 2 - 2.5, top, slot + 4.5, base - top + 2);
    g.font = `700 13.5px "National Park", sans-serif`; g.fillText(year, Math.min(W - 16, Math.max(l + 14, x)), base + 15);
  };
  const show = () => {
    const v = byYear.get(year), n = c => v.filter(s => s.w >= c).length, ace = v.reduce((t, s) => t + s.ace, 0), blind = v.filter(s => s.w == null).length;
    yr.textContent = year;
    const pair = (dd, dt) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd));
    facts.replaceChildren(pair(n(34), "storms"), pair(n(64), "hurricane force"), pair(n(96), "Category 3 or higher"), pair(count(ace), "ACE"), blind ? pair(blind, "without a wind") : "");
    open.textContent = `Open ${year}`; open.href = `#hurricanes-${year}`;
    chart.setAttribute("aria-valuenow", year); chart.setAttribute("aria-valuetext", `${year}: ${n(34)} storms, ${n(64)} of hurricane force`);
    draw();
  };
  const yearAt = e => { const { l, slot } = geometry(), b = canvas.getBoundingClientRect(); return Math.min(last, Math.max(first, first + Math.floor((e.clientX - b.left - l) / slot))); };
  chart.addEventListener("pointermove", e => { const y = yearAt(e); if (y !== year) { year = y; show(); } });
  chart.addEventListener("click", e => { year = yearAt(e); show(); if (e.pointerType !== "touch") location.hash = `hurricanes-${year}`; });
  chart.addEventListener("keydown", e => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: 10, PageDown: -10 }[e.key];
    if (d) { e.preventDefault(); year = Math.min(last, Math.max(first, year + d)); show(); }
    else if (e.key === "Enter") location.hash = `hurricanes-${year}`;
  });
  keepDrawn(chart, draw, { unit: false }); show();

  // --- combined statistics -----------------------------------------------------------------------------
  const SAT = 1980, full = all.now - 1, span = full - SAT + 1;          // complete seasons with satellite cover
  const modern = () => pool().filter(s => s.season >= SAT && s.season <= full);
  const where = () => basin === "all" ? "worldwide" : `in the ${BASIN[basin]}`;
  const again = [];
  const redraw = () => { again.forEach(f => f()); };
  on(window, "unit", redraw);

  const ace = plot("Energy of each season", "", { size: "wide", source: "Accumulated cyclone energy: the sum of squared 6-hourly peak winds of 34 kt or more while tropical or subtropical, in 10⁴ kt². Computed here from IBTrACS.",
    table: () => [["Season", "Storms", "Hurricane force", "Category 3+", "ACE"], years.map(y => { const v = byYear.get(y), n = c => v.filter(s => s.w >= c).length; return [y, n(34), n(64), n(96), Math.round(v.reduce((t, s) => t + s.ace, 0))]; }).reverse()] });
  const energy = y => byYear.get(y).reduce((t, s) => t + s.ace, 0);
  const drawAce = columns(ace.body, () => years.map(y => ({ x: y, parts: [[energy(y), "var(--ts)"]], go: `hurricanes-${y}`, tip: [`${y}`, `ACE ${count(energy(y))}`, `${byYear.get(y).length} storms`] })), {
    height: 210, label: "Accumulated cyclone energy per season", yName: count,
    xTicks: (d, W) => years.filter(y => y % (W < 620 ? 50 : 20) === 0),
    reference: () => ({ v: d30(energy) }) });
  const d30 = f => { let t = 0; for (let y = 1991; y <= 2020; y++) t += f(y); return t / 30; };
  again.push(() => { drawAce(); ace.sub(`Seasons ${where()}. The dashed line is the 1991 to 2020 mean, ${count(d30(energy))}.`); ace.refresh(); });

  const cal = plot("When storms form", "", { table: () => [["Basin", ...Array.from({ length: 12 }, (_, m) => month(m).slice(0, 3))], calendar().map(r => [r.name, ...r.v.map(v => v.toFixed(1))])] });
  const calendar = () => Object.keys(BASIN).filter(b => basin === "all" || b === basin).map(b => {
    const v = Array(12).fill(0); for (const s of all) if (s.basin === b && s.season >= SAT && s.season <= full && s.w >= 34) v[+s.start.slice(5, 7) - 1]++;
    return { name: BASIN[b], v: v.map(n => n / span), tip: m => [`${BASIN[b]}, ${month(m)}`, `${(v[m] / span).toFixed(1)} storms a year`, `${v[m]} from ${SAT} to ${full}`] }; });
  const drawCal = heat(cal.body, calendar, { cols: "JFMAMJJASOND".split(""), label: "Storms per year by month and basin" });
  again.push(() => { drawCal(); cal.sub(`Mean number of storms of 34 kt or more that began in each month, ${SAT} to ${full}. Darker is more.`); cal.refresh(); });

  const top = plot("How strong they get", "", { table: () => [[`Peak wind, ${unitName()}`, "Storms", "Share at or above"], bins().map(b => [Math.round(speed(b.x)), b.n, (100 * b.above).toFixed(1) + "%"])] });
  const bins = () => { const v = modern().filter(s => s.w >= 35), out = []; for (let x = 35; x <= 185; x += 5) { const n = v.filter(s => s.w >= x && s.w < x + 5).length; out.push({ x, n, above: v.filter(s => s.w >= x).length / v.length }); } while (out.length && !out.at(-1).n) out.pop(); return out; };
  const drawTop = columns(top.body, () => bins().map(b => ({ x: b.x, parts: [[b.n, `var(--${CLASS[classOf(b.x)]})`]], tip: [`${wind(b.x)}`, `${b.n} storms peaked here`, `${(100 * b.above).toFixed(1)}% reached this or more`] })), {
    height: 230, label: "Number of storms by peak wind", yName: count, xTicks: d => d.map(b => b.x).filter(x => x % 20 === 0), xName: x => Math.round(speed(x)) });
  again.push(() => { drawTop(); const v = modern().filter(s => s.w >= 34), c = k => v.filter(s => s.w >= k).length / v.length;
    top.sub(v.length ? `Peak 1-minute wind (${unitName()}) of ${count(v.length)} storms ${where()}, ${SAT} to ${full}. ${Math.round(100 * c(64))}% became hurricanes, ${Math.round(100 * c(96))}% reached Category 3 and ${(100 * c(137)).toFixed(1)}% Category 5.` : "No storms in this selection."); top.refresh(); });

  const shore = plot("Where hurricanes come ashore", "", { table: () => [["Place", "Storms", "Strongest"], coasts().map(c => [c.name, c.n, wind(c.top)])] });
  const coasts = () => {
    const by = new Map();
    for (const [i, p, w] of all.ashore) { const s = all[i]; if (w < 64 || s.season < SAT || s.season > full || (basin !== "all" && s.basin !== basin)) continue; const c = by.get(p) ?? { name: all.places[p].replace(/^the /, "The "), n: 0, top: 0 }; c.n++; if (w > c.top) { c.top = w; c.s = s; } by.set(p, c); }
    return [...by.values()].sort((p, q) => q.n - p.n || q.top - p.top);
  };
  const drawShore = ranked(shore.body, () => coasts().slice(0, 12).map(c => ({ name: c.name, v: c.n, text: count(c.n), tip: [c.name, `${c.n} storms at ${wind(64)} or more`, `Strongest: ${c.s.name || "unnamed"} ${c.s.season}, ${wind(c.top)}`] })), { label: "Hurricane-force landfalls by place" });
  again.push(() => { drawShore(); shore.sub(`Storms that made landfall with ${wind(64)} or more, ${SAT} to ${full}. The United States is split by state. A storm counts once per place.`); shore.refresh(); });

  const fast = plot("How fast they strengthen", "", { table: () => [[`Largest 24-hour gain, ${unitName()}`, "Storms"], gains().map(b => [Math.round(speed(b.x)), b.n])] });
  const gains = () => { const v = modern().filter(s => s.ri != null && s.w >= 34), out = []; for (let x = 0; x <= 105; x += 5) out.push({ x, n: v.filter(s => Math.max(0, s.ri) >= x && Math.max(0, s.ri) < x + 5).length }); while (out.length && !out.at(-1).n) out.pop(); return out; };
  const drawFast = columns(fast.body, () => gains().map(b => ({ x: b.x, parts: [[b.n, b.x >= 30 ? "var(--g-hu)" : "var(--g-ts)"]], tip: [`+${wind(b.x)} in 24 hours`, `${b.n} storms`] })), { height: 230, label: "Storms by largest 24-hour strengthening", yName: count, xTicks: d => d.map(b => b.x).filter(x => x % 20 === 0), xName: x => Math.round(speed(x)) });
  again.push(() => { drawFast(); const v = modern().filter(s => s.ri != null && s.w >= 34), k = v.filter(s => s.ri >= 30).length; fast.sub(v.length ? `Largest gain in 24 hours (${unitName()}). ${Math.round(100 * k / v.length)}% of storms gained ${wind(30)} or more, the usual mark for rapid intensification, shown in orange.` : "No storms in this selection."); fast.refresh(); });

  const rec = plot("Records", "", { size: "wide" }); const recBox = el("div", { class: "scroll" }); rec.body.append(recBox);
  const best = (f, v = pool()) => v.filter(s => f(s) != null).sort((p, q) => f(q) - f(p)).slice(0, 5);
  again.push(() => {
    const lists = [["Strongest wind", best(s => s.w), s => wind(s.w)], ["Lowest pressure", best(s => s.p && -s.p), s => `${s.p} hPa`], ["Strongest at landfall", best(s => s.lf), s => wind(s.lf)],
      ["Fastest 24-hour strengthening", best(s => s.ri), s => "+" + wind(s.ri)], ["Most energy (ACE)", best(s => s.ace), s => s.ace.toFixed(1)], ["Longest track, all stages", best(s => s.km), s => `${count(s.km)} km`]];
    recBox.replaceChildren(el("div", { class: "records" }, lists.map(([h, v, f]) => el("div", {}, el("h4", {}, h), el("ol", {}, v.map(s => el("li", {}, el("a", { href: "#" + slug(s.sid) }, `${s.name || "Unnamed"} ${s.season}`), el("b", {}, f(s)))))))));
    rec.sub(`Top five ${where()} in the whole record. Values from before aircraft and satellites are the least certain.`);
  });
  room.append(el("section", { class: "band", style: { "padding-top": "0" } }, el("h2", {}, "All seasons together"), el("div", { class: "plots", style: { "margin-top": "20px" } }, ace.fig, cal.fig, top.fig, shore.fig, fast.fig, rec.fig)));
  redraw();

  lossSection(room, all, losses, lossOf);
}

function lossSection(room, all, losses, lossOf) {
  const us = all.filter(s => lossOf(s)?.us), nfip = all.filter(s => lossOf(s)?.nfip);
  if (!us.length && !nfip.length) return;
  const figs = [];
  if (us.length) {
    const top = [...us].sort((p, q) => lossOf(q).us.cost - lossOf(p).us.cost).slice(0, 15), year = losses.priceYear;
    const p = plot("Costliest storms in the United States", `Total direct cost, insured and uninsured, in ${year} dollars. ${us.length} tropical cyclones cost a billion dollars or more from 1980 to 2024.`, {
      source: "NOAA NCEI Billion-Dollar Weather and Climate Disasters, doi:10.25921/stkw-7w73. NOAA stopped updating it in 2025; 2024 is the last year.",
      table: () => [["Storm", `Cost, billion ${year} $`, "Cost then, billion $", "Deaths"], [...us].sort((a, b) => lossOf(b).us.cost - lossOf(a).us.cost).map(s => { const u = lossOf(s).us; return [`${s.name} ${s.season}`, u.cost.toFixed(1), u.then.toFixed(1), u.deaths]; })] });
    ranked(p.body, () => top.map(s => { const u = lossOf(s).us; return { name: `${s.name} ${s.season}`, href: "#" + slug(s.sid), v: u.cost, text: money(u.cost * 1e9), tip: [`${s.name} ${s.season}`, `${money(u.cost * 1e9)} in ${year} dollars`, `${money(u.then * 1e9)} at the time`, `${count(u.deaths)} deaths`] }; }), { color: "var(--g-mh)", label: "Costliest storms" });
    figs.push(p.fig);
  }
  if (nfip.length) {
    const top = [...nfip].sort((p, q) => lossOf(q).nfip.paid - lossOf(p).nfip.paid).slice(0, 15);
    const p = plot("Flood insurance paid by storm", "Claims paid by the National Flood Insurance Program, in dollars of the year. Wind damage is not in here: private insurers and state pools pay for that.", {
      source: `OpenFEMA, FIMA NFIP Redacted Claims v3, read ${losses.nfipRead}. FEMA does not endorse this site.`,
      table: () => [["Storm", "Paid claims", "Paid, million $", "Mean claim, $"], [...nfip].sort((a, b) => lossOf(b).nfip.paid - lossOf(a).nfip.paid).map(s => { const f = lossOf(s).nfip; return [`${s.name} ${s.season}`, count(f.claims), (f.paid / 1e6).toFixed(1), count(f.paid / f.claims)]; })] });
    ranked(p.body, () => top.map(s => { const f = lossOf(s).nfip; return { name: `${s.name} ${s.season}`, href: "#" + slug(s.sid), v: f.paid, text: money(f.paid), tip: [`${s.name} ${s.season}`, `${money(f.paid)} paid`, `${count(f.claims)} claims, ${money(f.paid / f.claims)} each on average`] }; }), { label: "Flood insurance paid" });
    figs.push(p.fig);
  }
  room.append(el("section", { class: "band buff" }, el("h2", {}, "Losses and insurance"), el("div", { class: "plots", style: { "margin-top": "20px" } }, figs)));
}

/** Search by name. Arrow keys and Enter work as in any combo box. */
function finder(all) {
  const input = el("input", { type: "search", id: "find", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": "found", placeholder: "Katrina, Haiyan, 1935" });
  const list = el("ul", { id: "found", role: "listbox", hidden: true });
  let hits = [], at = -1;
  const paint = () => { [...list.children].forEach((li, i) => li.setAttribute("aria-selected", i === at)); };
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); at = -1; };
  input.addEventListener("input", () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || words.join("").length < 2) return close();
    hits = all.filter(s => words.every(w => /^\d+$/.test(w) ? String(s.season).startsWith(w) : s.name.toLowerCase().includes(w)))
      .sort((p, q) => (q.name.toLowerCase().startsWith(words[0]) - p.name.toLowerCase().startsWith(words[0])) || (q.w ?? 0) - (p.w ?? 0)).slice(0, 14);
    list.replaceChildren(...(hits.length ? hits.map((s, i) => el("li", { role: "option", onpointerdown: e => { e.preventDefault(); location.hash = slug(s.sid); } }, `${title(s)}, ${s.season}`, el("small", {}, wind(s.w)))) : [el("li", {}, "No storm by that name")]));
    list.hidden = false; input.setAttribute("aria-expanded", "true"); at = hits.length ? 0 : -1; paint();
  });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % (hits.length || 1); paint(); }
    else if (e.key === "Enter" && hits[at]) location.hash = slug(hits[at].sid);
    else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", close);
  return el("div", { class: "finder" }, el("label", { class: "field", for: "find" }, "Find a storm by name or year", input), list);
}
