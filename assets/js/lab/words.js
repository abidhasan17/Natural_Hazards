// The Research Workbench in words: what was asked, what came out, and what to keep in mind.

import { say } from "./charts.js";
import { years } from "./query.js";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const list = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`;
/** A label inside a sentence: small letters, but F/EF stays F/EF. */
export const low = t => /^([A-Z]\/|[A-Z]{2})/.test(t) ? t : t[0].toLowerCase() + t.slice(1);
const few = (a, n = 4) => a.length > n ? `${a.slice(0, n - 1).join(", ")} and ${a.length - n + 1} more` : list(a), whole = n => Math.round(n).toLocaleString("en-US"), cap = s => s[0].toUpperCase() + s.slice(1);
const day = v => { const [y, m, d] = v.split("-"); return `${+d} ${MONTH[m - 1]} ${y}`; }, when = v => typeof v === "string" ? day(v) : String(v), deg = (v, p, n) => `${Math.abs(v).toFixed(2)}°${v < 0 ? n : p}`;
export const unitOf = (c, unit) => c.wind && unit ? unit : c.unit, p = v => v < 0.001 ? "p < 0.001" : `p = ${v.toFixed(v < 0.1 ? 3 : 2)}`, span = (a, b) => `${say(a)} to ${say(b)}`;

function months(m) {
  const s = [...m].sort((a, b) => a - b), runs = []; for (const v of s) runs.length && runs.at(-1)[1] === v - 1 ? runs.at(-1)[1] = v : runs.push([v, v]);
  if (runs.length > 1 && runs[0][0] === 1 && runs.at(-1)[1] === 12) runs[0][0] = runs.pop()[0]; return list(runs.map(([a, b]) => a === b ? MONTH[a - 1] : `${MONTH[a - 1]} to ${MONTH[b - 1]}`));
}
/** The place of a question: "in Oklahoma and Kansas". counties: names by number. */
export function where(place, info, counties) {
  if (!place) return ""; if (place.in) return info.id === "us-winter-storms" ? "" : `${["tropical-cyclones"].includes(info.id) ? "basin " : "in "}${few(place.in)}`; if (place.counties) return `in ${few(place.counties.map(f => counties?.get(f) ?? f))}`;
  if (place.circle) return `within ${say(place.circle[2])} km of ${deg(place.circle[0], "N", "S")}, ${deg(place.circle[1], "E", "W")}`; return `in an area with ${place.polygon.length} corners`;
}
/** The question in pieces, and as one line. */
export const question = (...a) => pieces(...a).join("; ");
export function pieces(info, q, counties, place = true) {
  const c = n => info.columns.find(x => x.name === n), part = w => { const k = c(w.column), u = k.unit && k.unit.length < 7 ? " " + k.unit : ""; if (w.in) return `${low(k.label)}: ${few(w.in.map(v => v || "not stated"))}`; const a = w.min, b = w.max; return `${low(k.label)} ${a != null && b != null ? a === b ? a + u : `${say(a)} to ${say(b)}${u}` : a != null ? `${say(a)}${u} or more` : b != null ? `${say(b)}${u} or less` : "known"}${w.empty ? " or not known" : ""}`; };
  return [q.from == null && q.to == null ? "all years" : `${when(q.from ?? +info.first.slice(0, 4))} to ${when(q.to ?? +info.through.slice(0, 4))}`, q.months?.length && q.months.length < 12 ? months(q.months) : "", place ? where(q.place, info, counties) : "", ...(q.where ?? []).map(part), q.without?.length ? `without flags ${list(q.without)}` : ""].filter(Boolean);
}
/** Short names for two questions: what is different about each. */
export function names(infos, asks, counties) {
  if (asks.length < 2) return [infos[0].many]; if (infos[0].id !== infos[1].id) return infos.map(i => i.title);
  const p = asks.map((q, k) => pieces(infos[k], q, counties)), own = p.map((a, k) => a.filter(t => !p[1 - k].includes(t)).map(t => t.replace(/^(in|basin) /, "")).join("; ")); return own[0] && own[1] && own[0] !== own[1] ? own : ["Selection A" + (own[0] ? `: ${own[0]}` : ""), "Selection B" + (own[1] ? `: ${own[1]}` : "")];
}

/** Changes in the record that fall into the years of a question. */
export const breaksIn = (info, q) => { const y = years(info, q); return (info.breaks ?? []).filter(b => b[0] > y[0] && b[0] <= y.at(-1)); };

/** Sentences for the years. */
export function yearWords(info, q, r, measure, c, unit) {
  const out = [], many = info.many, one = measure === "count", u = one ? "" : unitOf(c, unit) === "US$" ? "" : " " + unitOf(c, unit), v = x => one ? say(x) : unitOf(c, unit) === "US$" ? "$" + short(x) : say(x); if (!r.used) return ["There is no complete year in this period, so there is no mean."];
  out.push(one ? `${cap(v(r.mean))} ${many} a year on average${r.lo === r.lo ? `; 95% interval ${v(r.lo)} to ${v(r.hi)}` : ""}, from ${r.used} complete years.` : `Mean of ${r.used} complete years: ${v(r.mean)}${u}${r.lo === r.lo ? `; 95% interval ${v(r.lo)} to ${v(r.hi)}` : ""}.`);
  if (one && r.dispersion?.ratio === r.dispersion?.ratio) out.push(r.dispersion.ratio > 1.3 && r.dispersion.p < 0.05 ? `The variance from year to year is ${say(r.dispersion.ratio, 2)} times that of events that come independently of each other. So ${many} come in clusters, and the interval allows for it: it draws whole years again. Counting each ${info.one} as independent would give ${v(r.poisson[0])} to ${v(r.poisson[1])}, which is too narrow.` : `Years differ about as much as they would if ${many} came independently of each other.`);
  if (measure.how === "sum") { const top = r.x.reduce((a, b, i) => b > r.x[a] ? i : a, 0), all = r.x.reduce((a, b) => a + b, 0); if (all > 0) out.push(`${r.t[top]} alone has ${Math.round(100 * r.x[top] / all)}% of the sum of all years.`); }
  if (r.trend) {
    const t = r.trend, sure = t.p < 0.05, like = Math.abs(t.lag1) > 1.96 / Math.sqrt(t.n), b = breaksIn(info, q);
    out.push(sure ? `The yearly ${one ? "number" : "value"} ${t.slope > 0 ? "rose" : "fell"} by ${v(Math.abs(t.slope))}${u} a year (Sen's slope, 95% interval ${v(t.lo)} to ${v(t.hi)}; Mann-Kendall ${p(t.p)}).` : `No trend that could be told from chance (Sen's slope ${v(t.slope)}${u} a year, 95% interval ${v(t.lo)} to ${v(t.hi)}; Mann-Kendall ${p(t.p)}).`);
    if (like && sure) out.push(`Neighboring years are alike (correlation ${t.lag1.toFixed(2)}), which makes this test too sure of itself.`);
    if (b.length) out.push(`The way of reporting changed in these years, see mark${b.length > 1 ? "s" : ""} ${list(b.map((_, k) => k + 1))}. A trend in a list of reports is first of all a trend in reporting.`);
  }
  return out;
}
export const short = x => { const a = Math.abs(x), [k, w] = a >= 1e9 ? [1e9, " billion"] : a >= 1e6 ? [1e6, " million"] : a >= 1e3 ? [1e3, ",000"] : [1, ""]; return w === ",000" ? Math.round(x).toLocaleString("en-US") : say(x / k) + w; };

export function monthWords(info, r) {
  const m = r.months, top = m.reduce((a, q, i) => q.mean > m[a].mean ? i : a, 0), all = m.reduce((a, q) => a + q.count, 0), six = [...m.keys()].map(i => [0, 1, 2].reduce((s, k) => s + m[(i + k) % 12].count, 0)), best = six.indexOf(Math.max(...six)), out = []; if (!all) return ["Nothing fell into complete years."];
  out.push(`Most in ${MONTH[top]}: ${say(m[top].mean)} a year${m[top].lo === m[top].lo ? ` (95% interval ${span(m[top].lo, m[top].hi)})` : ""}. ${MONTH[best]} to ${MONTH[(best + 2) % 12]} have ${Math.round(100 * six[best] / all)}% of all.`); if (r.unknown) out.push(`For ${whole(r.unknown)} only the year is known; they are left out.`); return out;
}
export function hourWords(info, r, clock) {
  const h = r.hours, top = h.indexOf(Math.max(...h)), dark = h.slice(0, 6).reduce((a, b) => a + b, 0) + h.slice(18).reduce((a, b) => a + b, 0); if (!r.known) return ["No times are known to the hour."];
  return [`Busiest from ${top}:00 to ${top}:59 with ${(100 * h[top] / r.known).toFixed(1)}% of all. ${Math.round(100 * dark / r.known)}% come between 18:00 and 6:00${clock === "sun" ? " by the sun" : ""}.`, clock === "sun" ? "Time by the sun, from the longitude: at 12 it stands highest. So west and east can be compared." : "Local standard time: in summer clocks on the wall show an hour more.", ...(r.unknown ? [`For ${whole(r.unknown)} the hour or the place is not known.`] : [])];
}
export function spreadWords(info, r, c, unit, log) {
  const u = unitOf(c, unit) ? " " + unitOf(c, unit) : "", g = k => r.quantiles.find(x => x.p === k), ci = x => x.ci[0] === x.ci[0] && x.ci[1] === x.ci[1] ? ` (${span(x.ci[0], x.ci[1])})` : "", out = []; if (!r.n) return ["No value is known for these events."];
  if (c.classes) {
    const n = r.counts, top = n.indexOf(Math.max(...n)), share = v => 100 * v / r.n, last = n.findLastIndex(v => v > 0), name = k => `${c.classname}${c.classes[k]}`; let k = last; while (k > top + 1 && n.slice(k).reduce((a, b) => a + b, 0) < 0.005 * r.n) k--;
    const up = n.slice(k).reduce((a, b) => a + b, 0); out.push(`Of ${whole(r.n)}, ${say(share(n[top]), 2)}% are ${name(top)}${k > top ? `. ${name(k)} or more: ${say(share(up), 2)}%, one in ${whole(r.n / up)}` : ""}.`); if (r.empty) out.push(`${whole(r.empty)} ${info.many} have no value here and are left out.`); if (c.what) out.push(`How this number came about: ${c.what}.`); return out;
  }
  out.push(`Half of the ${whole(r.n)} values lie below ${say(g(0.5).v)}${u}${ci(g(0.5))}, one in ten above ${say(g(0.9).v)}${u}${ci(g(0.9))}, one in a hundred above ${say(g(0.99).v)}${u}${ci(g(0.99))}. In brackets: 95% intervals from the order of the values, without assuming a distribution.`);
  out.push(`Mean ${say(r.mean)}${u}, standard deviation ${say(r.sd)}${u}.`); if (r.empty) out.push(`${whole(r.empty)} ${info.many} have no value here and are left out.`); if (r.zero) out.push(`${whole(r.zero)} zeros have no place on a logarithmic axis.`); if (c.what) out.push(`How this number came about: ${c.what}.`); return out;
}
export function jointWords(r, a, b) {
  if (r.n < 10) return [`Only ${r.n} events have both numbers.`]; const q = Math.abs(r.rank.rho), word = q < 0.1 ? "hardly any" : q < 0.3 ? "a weak" : q < 0.5 ? "a moderate" : q < 0.7 ? "a strong" : "a very strong";
  return [`${cap(word)} connection: Spearman's rank correlation is ${r.rank.rho.toFixed(2)}, 95% interval ${r.rank.lo.toFixed(2)} to ${r.rank.hi.toFixed(2)}, from ${whole(r.n)} events with both numbers${r.left ? `; ${whole(r.left)} lack one of them` : ""}.`, `The line with dots is the median of ${low(b.label)} in each class of ${low(a.label)}, with its 95% interval. The interval takes the events as independent, so it is rather too narrow.`, "A connection in a list is not a cause: both numbers often come from the same survey."];
}
export function mapWords(info, d, back) {
  const top = d.value.reduce((a, v, i) => v > (d.value[a] || 0) ? i : a, 0), at = back(d.x0 + (top % d.nx + 0.5) * d.cell, d.y0 + (Math.floor(top / d.nx) + 0.5) * d.cell);
  return [`Highest near ${deg(at[0], "N", "S")}, ${deg(at[1], "E", "W")}: ${say(d.value[top])} per 10,000 km² and year. ${whole(d.used)} ${info.many} of ${d.years} complete years.`, `Cells of ${d.cell} km${d.smooth ? `, smoothed with a Gaussian of ${say(d.smooth * d.cell)} km` : ""}${d.land ? "; coasts and borders are corrected for the land that is missing beyond them" : ""}.`, ...(d.without ? [`${whole(d.without)} have no position.`] : []), ...(d.off ? [`${whole(d.off)} lie outside this map.`] : [])];
}
/** Two selections against each other. */
export function against(a, b, ratio, per) {
  const clear = ratio.lo > 1 || ratio.hi < 1, r = ratio.ratio >= 1 ? ratio : { ratio: 1 / ratio.ratio, lo: 1 / ratio.hi, hi: 1 / ratio.lo }, [x, y] = ratio.ratio >= 1 ? [a, b] : [b, a];
  return [Number.isFinite(r.ratio) ? `${x} has ${say(r.ratio)} times as many a year as ${y} (95% interval ${span(r.lo, r.hi)})${clear ? "" : "; with this few years that is no clear difference"}.` : `${y} has none.`, ...(per ? [`For the same area it is ${say(per >= 1 ? per : 1 / per)} times as many in ${per >= 1 ? a : b}.`] : [])];
}
