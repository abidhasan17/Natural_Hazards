// Pie charts that several pages draw the same way.

import { load, count } from "./state.js";
import { plot, donut } from "./plots.js";

const GROUND = { "In the water": "var(--p1)", "Mobile homes": "var(--p2)", "Houses and other buildings": "var(--p3)", Outdoors: "var(--p4)", Vehicles: "var(--p5)", "Not recorded": "var(--td)" };
/** Deaths by place in five groups, in a fixed order. Groups under 2% go to the nearest larger one. rows: [[place, deaths], ...] of data/pictures.json */
export function places(rows) {
  const m = new Map(rows), take = k => m.get(k) ?? 0, all = [...m.values()].reduce((a, b) => a + b, 0), q = { "In the water": take("In the water"), "Mobile homes": take("Mobile homes"), "Houses and other buildings": take("Houses") + take("Other buildings"), Outdoors: take("Outdoors"), Vehicles: take("Vehicles"), "Not recorded": take("Not recorded") };
  if (q["Mobile homes"] < 0.02 * all) { q["Houses and other buildings"] += q["Mobile homes"]; q["Mobile homes"] = 0; } if (q["In the water"] < 0.02 * all) { q.Outdoors += q["In the water"]; q["In the water"] = 0; }
  return Object.entries(q).map(([name, v]) => ({ name, v, color: GROUND[name] }));
}
/** "Where people were killed" for a hazard: tornadoes, floods, storm-winds or winter-storms. Null when the file cannot be read. */
export async function whereKilled(key) {
  const D = await load("data/pictures.json").catch(() => null); if (!D) return null; const rows = D.where[key], parts = places(rows);
  const fig = plot("Where people were killed", `Direct deaths in all states, 1996 to ${D.through.slice(0, 4)}, as written down in NOAA's Storm Events.`, { table: () => [["Place", "Deaths"], rows] }); donut(fig.body, () => parts, { label: "Where people were killed", unit: " deaths", middle: (d, n) => [count(n), "deaths"] }); return fig.fig;
}
/** The five largest in color and the rest in gray. list: [{name, v, tip}], and `rest` what to call the others. Names in `last` always go to the gray part. */
export function five(list, { rest = "All others", last = ["Not known", "Not on file"], tip } = {}) {
  const sure = list.filter(q => q.v && !last.includes(q.name)).sort((a, b) => b.v - a.v), top = sure.slice(0, 5), more = [...sure.slice(5), ...list.filter(q => q.v && last.includes(q.name))];
  return [...top.map((q, i) => ({ ...q, color: `var(--p${i + 1})` })), ...(more.length ? [{ name: more.length === 1 ? more[0].name : rest, v: more.reduce((n, q) => n + q.v, 0), color: "var(--td)", tip: tip?.(more) }] : [])];
}
