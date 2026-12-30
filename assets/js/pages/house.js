// A tornado passes a house: the model wind of the tornado pages, seen from the ground at true scale.

import { loadIf, el, on, keepDrawn, wind, windMph, metric, count, suggestUnit, state } from "../state.js";
import { MPH, YARD, TYPICAL } from "../twister.js";
import { passChart } from "../passchart.js";
import { ratingOf } from "../closeup.js";
import { Passing } from "../scene/passing.js";
import { FR12 } from "../scene/house.js";
import { cells, figure } from "../parts.js";
import { REFS, cite } from "../refs.js";

const KT = 0.514444, len = m => metric() ? `${count(m)} m` : `${count(m / YARD)} yd`;
export default async function house(room) {
  suggestUnit("mph");
  const given = state.pass; delete state.pass;
  const used = (await loadIf("data/tornado-scale.json", null))?.use?.[2] ?? {}, houses = Object.values(used).reduce((n, v) => n + v[0], 0);
  const stage = el("div", { class: "stage", tabindex: "0", title: "Drag to look around" }), plot = el("canvas", { style: { width: "100%", height: "320px" }, role: "img", "aria-label": "Gust, direction and pressure at the house" });
  const strip = el("dl", { class: "block" }), list = el("tbody"), slider = el("input", { type: "range", id: "pass-time", min: 0, max: 1, step: "any", "aria-label": "Time" });
  const play = el("button", { class: "burgee", type: "button", onclick: () => { s.playing ? s.pause() : s.play(); label(); } }, "Play"), label = () => { play.textContent = s.playing ? "Pause" : "Play"; };
  room.append(
    el("section", { class: "band", style: { "padding-bottom": "26px" } }, el("p", { class: "crumb" }, el("a", { href: "#tornadoes" }, "Tornadoes")), el("h1", {}, "A tornado passes a house"),
      el("p", { class: "prose", style: { margin: "10px 0 18px" } }, given?.made ? "This is the tornado you made, drawn at true scale with the simpler wind model of the tornado pages. " : given ? `This is the model tornado of ${given.title}, at the spot you picked, drawn at true scale. ` : "The wind model of the tornado pages, drawn from the ground at true scale. ", "Each part of the house fails at a wind drawn from the ranges of the Enhanced Fujita scale. Drag the picture to look around."), stage));
  const s = new Passing(stage, Object.fromEntries(Object.entries(given ?? {}).filter(([k, v]) => v != null && k !== "title" && k !== "made")), { onframe: () => { slider.value = s.t; if (++frames % 6 === 0) chart(); if (s.house.worst > told + 1) table(); }, onend: () => { label(); chart(); table(); } }); let frames = 0, told = -9;
  stage.runTo = t => s.runTo(t);

  // --- chart, figures and table ---------------------------------------------------------------------------
  const chart = () => { const marks = []; let d = 0; for (const r of s.rows) while (d < 10 && r.v / MPH >= FR12[d][1]) { marks.push({ v: r.v, t: r.t }); d++; } passChart(plot, { rows: s.rows, span: s.span, way: r => r.to * Math.PI / 180, now: s.t, marks }); };
  function facts() {
    const peak = s.rows.reduce((a, r) => r.v > a.v ? r : a), low = Math.max(...s.rows.map(r => r.p)), r = ratingOf(peak.v), foot = s.funnel.foot, off = s.q.off; slider.min = s.from; slider.max = s.to; slider.value = s.t;
    strip.replaceChildren(figure("Strongest gust at the house", wind(peak.v / KT), r < 0 ? "Below the EF scale" : `As in an EF${r}`), figure("Pressure falls by", `${count(low / 100)} hPa`, `${(low / 6894.76).toFixed(2)} psi`), figure("Seen funnel", foot < 25 ? "Reaches the ground" : foot >= s.q.base ? "None" : `Ends ${len(foot)} up`, "Where the pressure drop makes cloud"), figure("The house stands", Math.abs(off) < 3 ? "In the way" : `${len(Math.abs(off))} ${off > 0 ? "right" : "left"}`, "Of the way of the center, looking along it"));
  }
  function table() { told = s.house.worst; list.replaceChildren(...FR12.map(([what, e, lo, hi], k) => el("tr", { class: told >= e ? "hit" : null }, el("td", { class: "r" }, String(k + 1)), el("td", {}, what), el("td", { class: "r" }, el("b", {}, windMph(e))), el("td", { class: "r" }, `${windMph(lo, true)} to ${windMph(hi, true)}`), houses && el("td", { class: "r" }, used[k + 1] ? windMph(used[k + 1][2]) : ""), houses && el("td", { class: "r" }, used[k + 1] ? count(used[k + 1][0]) : ""), el("td", {}, told >= e ? "Reached" : told >= lo ? "Possible" : "")))); }
  const all = () => { label(); facts(); table(); chart(); };
  const surveys = houses ? el("p", { class: "prose", style: { margin: "0 0 14px" } }) : null;
  const say = () => surveys?.replaceChildren(`Surveyors of the National Weather Service have used this table on ${count(houses)} houses. "Surveyors gave" is the middle of their estimates. For the first eight degrees it is the expected wind. For the worst two they stay lower: ${windMph(used[9][2], true)} instead of ${windMph(FR12[8][1])}, and ${windMph(used[10][2], true)} instead of ${windMph(FR12[9][1])} where a well-built house is swept away. EF5 starts just above that expected wind. `, el("a", { href: REFS.lyza.url }, "Lyza and others (2025)"), " find that this stricter use of the scale, more than weaker tornadoes, likely explains why no tornado was rated EF5 for 11 years after 2013.");

  // --- controls -------------------------------------------------------------------------------------------------
  slider.addEventListener("input", () => { s.jump(+slider.value); label(); chart(); table(); });
  const row = (id, name, min, max, step, key, text) => { const i = el("input", { type: "range", id, min, max, step }), v = el("output", { for: id }), set = () => { i.value = s.q[key]; v.value = text(s.q[key]); }; i.addEventListener("input", () => { s.pause(); s.change({ [key]: +i.value }); set(); all(); }); set(); return { set, node: el("label", { class: "slide", for: id }, el("span", {}, name + " ", v), i) }; };
  const S = [row("h-gust", "Strongest gust of the tornado", 65, 300, 1, "gust", v => windMph(v)), row("h-move", "Forward speed", 10, 75, 1, "move", v => windMph(v)), row("h-r", "Core radius", 20, 600, 5, "r", len), row("h-off", "House from the way of the center", -600, 600, 5, "off", v => Math.abs(v) < 3 ? "in it" : `${len(Math.abs(v))} ${v > 0 ? "right" : "left"}`), row("h-base", "Cloud base", 250, 1500, 10, "base", len)];
  const preset = cells("h-ef", "Strength", TYPICAL.map((v, r) => [r, "EF" + r]), given ? -1 : 4, r => { s.pause(); s.change({ gust: TYPICAL[r] }); S[0].set(); all(); });
  room.firstChild.append(el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), cells("h-slow", "Speed close by", [[1, "Real speed"], [0.25, "Quarter speed"]], 1, v => { s.slow = v; }),
    el("button", { class: "key", type: "button", "aria-label": "Closer", title: "Closer", onclick: () => s.zoom(1 / 1.3) }, "+"), el("button", { class: "key", type: "button", "aria-label": "Further away", title: "Further away", onclick: () => s.zoom(1.3) }, "−")));
  room.append(
    el("section", { class: "band blue" }, strip, el("div", { class: "bench", style: { "margin-top": "20px" } }, el("div", {}, plot, el("p", { class: "note", style: { "margin-top": "8px" } }, "Red dots: a step of damage reaches its expected wind. Arrows blow with the wind, as if the tornado moved toward the right edge of the page.")),
      el("div", { class: "panels" }, el("div", { class: "panel" }, el("h3", {}, "Change the tornado"), el("div", { style: { margin: "4px 0 8px" } }, preset), S.map(q => q.node), el("div", { class: "actions" }, el("button", { class: "burgee plain", type: "button", onclick: () => { s.pause(); s.rebuild(); all(); } }, "Build another house")))))),
    el("section", { class: "band" }, el("h2", {}, "What goes at which wind"), el("p", { class: "prose", style: { margin: "8px 0 12px" } }, "Degrees of damage for one- and two-family houses, from the Enhanced Fujita scale. The expected wind is for an ordinary house; good construction pushes it toward the upper bound, poor construction toward the lower. A survey reads this table backward: from the damage to the wind."), surveys,
      el("div", { class: "scroll" }, el("table", { class: "steps" }, el("thead", {}, el("tr", {}, [["Degree", 1], ["What is seen", 0], ["Expected gust", 1], ["Lower to upper bound", 1], ...(houses ? [["Surveyors gave", 1], ["Houses", 1]] : []), ["This tornado", 0]].map(([h, r]) => el("th", { class: r ? "r" : null, scope: "col" }, h)))), list))),
    el("section", { class: "band buff" }, el("h2", {}, "How it works"), el("div", { class: "plots", style: { "margin-top": "16px" } }, [["The wind", "A round vortex with a modified Rankine profile, turned inward by 30° and carried along at the forward speed. It is the 3-second gust at 10 m in open country, the same wind the EF scale speaks of. There is no turbulence in it, and no change of the vortex while it passes."],
      ["The funnel", "The funnel you see is cloud. It is drawn where the pressure drop lifts the condensation level down to that height, so it depends on the wind and on how high the cloud base is. That is why a weak tornado shows only a stub while its wind already does damage below."],
      ["The house", "A wood-frame house of 13 by 9 m. Every piece gets a failure wind between the lower and upper bound of its degree of damage, at random, with roof edges first. Real houses fail in chains: a broken window or garage door raises the pressure inside and helps the roof go. That is not modeled."],
      ["The debris", "Loose pieces fly as flat plates: drag from the wind relative to the piece, some lift while it tumbles, and weight, after Holmes, Letchford and Lin (2006), much simplified. Watch where they go, not how far."]].map(([h, x]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, x)))),
      el("ol", { class: "refs", style: { "margin-top": "20px" } }, ["efscale", "dat", "lyza", "wurman", "holmes", "karstens"].map(k => el("li", {}, cite(REFS[k]))))));
  keepDrawn(plot, chart); on(window, "unit", () => { S.forEach(q => q.set()); facts(); table(); say(); }); all(); say();
}
