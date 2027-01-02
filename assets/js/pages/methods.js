// How the numbers come about: events and corrections, the statistics of the workbench with their sources, and the tests.

import { load, loadIf, el, count } from "../state.js";
import { citer } from "../refs.js";

const GIT = "https://github.com/abidhasan17/Natural_Hazards/blob/HEAD/";

export default async function methods(room) {
  const [C, V, K, W] = await Promise.all([load("datasets/catalog.json"), load("datasets/us-tornado/validation.json"), load("data/checks.json"), loadIf("datasets/us-thunderstorm-wind/validation.json", null)]), { ref, list } = citer();
  const part = (title, cls, ...k) => el("section", { class: "band" + (cls ? " " + cls : "") }, el("h2", {}, title), ...k), p = (...t) => el("p", { class: "prose" }, ...t), item = (h, ...t) => el("div", {}, el("dt", {}, h), el("dd", {}, ...t)), f = t => el("span", { class: "formula" }, t), sum = k => K.lists.reduce((n, r) => n + r[k], 0);
  room.append(el("header", { class: "lead" }, el("h1", {}, "Methodology"), el("p", { class: "prose" }, "What counts as an event, how lists were joined and corrected, how every statistic is computed, and how all of it is tested.")));

  room.append(part("What the record does with the sources", "",
    el("dl", { class: "ways" },
      item("The original stays", "Where a value was changed, the old one stands beside it in the database, with the rule, the reason and the source. ", el("a", { href: `${GIT}docs/CHANGELOG.md` }, "All changes"), "."),
      item("Unknown is not zero", "Many lists write 0 where nobody knows. Lengths, widths, speeds, losses and end points that are not recorded are empty here. Losses before 1996 are classes in the American lists and stay classes."),
      item("Time", "UTC everywhere, with the local time and its zone. Statistics by year, month and hour use local standard time where the zone is known. Three errors of whole hours were found in the American lists: tornadoes of 1993 to 1995, wind reports of 1992 and of 2004. ", el("a", { href: "#datasets" }, "The databases"), " say which entries."),
      item("One event, one number", "Tornadoes and wind reports have numbers that stay when the sources change. If two entries turn out to be one event, the old number leads to the right one."),
      item("How a number came about", "Each column of a table says whether it was measured, estimated by eye, inferred from damage, computed or assigned. The workbench repeats it under every figure."))));

  const d = V.decoys["a week later"], c = V.clock.hour_off;
  room.append(part("Joining two lists", "buff", p("The Storm Prediction Center has one line for a tornado, Storm Events one row for each county. They are joined by rules: same day, place, length, width, rating and casualties, pieces that follow each other along a path. Then each join gets a probability after ", ref("fellegi"), ", learned from the entries themselves. Damage is not used, so it can test the result."),
    el("dl", { class: "block" }, item("Joins by rule expected to be wrong", `${V.expected_wrong.percent.toFixed(1)}%`), item("Next county named by the office, and joined", `${V.county_field.percent_counting_only_touching.toFixed(1)}%`), item("False joins when one list is moved by a week", `${d.percent.toFixed(1)}%`), item("Touchdown inside the stated county, since 2007", `${V.county_position["2007 to 2025"].inside_percent.toFixed(0)}%`)),
    p(`For ${c.texts} tornadoes of 1993 to 1995 the two lists are an hour apart and a text names the clock time: ${c.here_within_15_min} agree with Storm Events, ${c.spc_within_15_min || "none"} with the other list. `, el("a", { href: `${GIT}datasets/us-tornado/VALIDATION.md` }, "All tests"), ".")));

  room.append(part("Statistics of the workbench", "", el("dl", { class: "ways" },
    item("Mean per year", "Only complete years count. Events come in clusters: one outbreak has more tornadoes than some states in a year. So the 95% interval does not take events as independent. It draws whole years again, 2,000 times, and takes the middle 95% of the means (bootstrap). The random numbers come from the generator of ", ref("parkmiller"), ", so Python and MATLAB find exactly the same interval. With fewer than five years there is none."),
    item("Do events come independently?", "If so, the variance of yearly counts equals their mean. The page shows the ratio of the two, tested with ", f("\u03c7\u00b2 = (n \u2212 1) \u00b7 variance / mean"), ", and for comparison the exact interval for independent events (", ref("garwood"), ")."),
    item("Trend", "Sen's slope: the median of all slopes between two years, with its 95% interval (", ref("sen"), "). The test is that of ", ref("mann"), ", with a correction for ties. It asks only whether later values tend to be larger. If neighboring years are alike, the test is too sure of itself; the page then says so. Changes in reporting are marked in the figure, because they make trends of their own (", ref("verbout"), "; ", ref("doswell"), ")."),
    item("Quantiles", "Linear between the two nearest values. Their 95% intervals come from the order of the values alone: the limits are the values whose ranks hold the true quantile with at least 95% by the binomial distribution. No distribution is assumed. Where the sample is too small for it, there is no interval."),
    item("Share that reaches a value", "With the 95% interval of ", ref("wilson"), ", which also holds for the few events at the end of the curve (", ref("brown"), "). It takes events as independent."),
    item("Two quantities", "Spearman's rank correlation, with the 95% interval of ", ref("bonett"), ", and the median of one quantity in classes of the other. It finds any steady connection, not only straight lines. It says nothing about causes."),
    item("Two selections", "The ratio of their means per year, its interval from years drawn again for each. For sizes: the largest gap between the two distributions (Kolmogorov and Smirnov). With thousands of events even tiny gaps are certain, so look at the gap, not at p."),
    item("Map", "Events in cells of equal area, 40 km wide in North America and 200 km worldwide, smoothed with a Gaussian that you choose, as ", ref("brooks"), " did for tornadoes. At coasts and borders the number is divided by the share of land under the Gaussian. Otherwise they would look empty."))));

  room.append(part("Extreme gusts at airports", "blue", p("Reports of storms are no basis for extreme winds: nobody reads them every day, and most speeds are guessed. The ", el("a", { href: "#engineering" }, "wind engineering page"), " uses instruments at airports instead."),
    el("dl", { class: "ways" },
      item("Broken instruments", "From 40 knots on a gust needs a witness outside the instrument: a neighboring airport, a storm report, high wind in the state, a tropical cyclone, or a windy day. Of the gusts over 100 knots in the archives hardly any has one."),
      item("Changing instruments", "The ratio of gust to two-minute wind on windy days shows when a sensor changed and by how much. Gusts are brought to the level of 2013. ", ref("degaetano"), " found the same changes in other data."),
      item("Return levels", "Yearly maxima or peaks over a threshold, fitted by L-moments (", ref("hosking90"), "), each kind of storm by itself and then together (", ref("gomes"), "). Intervals from 1,000 samples drawn from the fit (", ref("kysely"), "). ", el("a", { href: `${GIT}datasets/station-wind/METHODOLOGY.md` }, "The whole method"), ".")),
    p("Nothing there is a design wind speed: one airport has 28 years, and height and terrain are not corrected.")));

  room.append(part("What makes years hard to compare", "buff", p("Each of these changes can look like a trend in nature. The workbench marks them in its figures."), el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["Table", "Year", "What changed"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, C.tables.flatMap(t => t.breaks.map(([y, l, doi], i) => el("tr", {}, el("td", {}, i ? "" : t.title), el("td", {}, y), el("td", {}, l, doi ? [" (", el("a", { href: `https://doi.org/${doi}` }, "source"), ")"] : null))))))),
    p("For wind reports it goes deeper: people overestimate wind (", ref("estimates"), "), reports follow towns and the wish to verify warnings, and a few reports can stand for a severe event while many stand for a milder one (", ref("trapp"), "). Anything about wind speeds should use measured gusts only, as ", ref("measured"), " did.")));

  room.append(part("Tests", "", el("dl", { class: "ways" },
    item("Against the sources", `A second script downloads the lists again and counts them again: ${count(sum("agree"))} of ${count(sum("compared"))} entries agree in every field. `, el("a", { href: "#trust" }, "The recount"), "."),
    item("Against what was not used", "Texts, surveyed lines, county outlines, and for wind reports the coded reports of airports, which carry the strongest gust with its minute.", W ? ` Of ${W.airports.by_chance.with_remark} airport gusts drawn by chance, ${W.airports.by_chance.same_speed_percent.toFixed(0)}% have the speed of the instrument's own report and ${W.airports.by_chance.same_time_percent.toFixed(0)}% its minute, give or take ten.` : ""),
    item("Page, Python and MATLAB", "For 16 questions over all tables the page and the Python program must give the same numbers, up to rounding in the last digits. The computing part of the MATLAB program is compared in GNU Octave. These tests run after every change. ", el("a", { href: "https://github.com/abidhasan17/Natural_Hazards/actions" }, "Their results"), " are public."),
    item("Against programs others wrote", "The statistics were compared with SciPy, the radar reader with Py-ART, landfalls and losses with the reports of the agencies."))));

  room.append(part("Models and toys", "blue", p("Some things on this site are not records. The wind fields of hurricanes and tornadoes are models fitted to the record. Their errors against measurements stand on the ", el("a", { href: "#sources" }, "sources page"), ". The simulations on the hazard pages, such as the tornado passing a house, the downburst or the fire, follow published equations, but they are made to understand, not to design. Nothing here replaces a building code, a site study or a warning.")),
    part("Still open", "", p("Questions that need the judgment of a researcher, and weak points that are known but not solved, are listed in the open: ", el("a", { href: `${GIT}docs/REVIEW.md` }, "questions"), ", ", el("a", { href: `${GIT}docs/AUDIT.md` }, "audit"), ", ", el("a", { href: `${GIT}docs/ROADMAP.md` }, "roadmap"), ".")),
    el("section", { class: "band buff" }, el("h2", {}, "References"), list()));
}
