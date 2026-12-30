// Where everything comes from, what may be done with it, and what it cannot tell you.

import { el, loadIf, allStorms } from "../state.js";
import { REFS, cite } from "../refs.js";

const DATA = [
  ["Tracks, winds, pressures, radii", "IBTrACS v04r01", "NOAA National Centers for Environmental Information", "Public. NOAA asks for a citation.", ["ibtracs", "ibtracsPaper", "hurdat"]],
  ["Infrared satellite pictures, 1980 on", "GridSat-B1 climate data record", "NOAA National Centers for Environmental Information", "No constraints on access or use, as stated in every file.", ["gridsat", "gridsatPaper"]],
  ["Daily true-color pictures, 2000 on", "MODIS corrected reflectance, Terra and Aqua", "NASA Global Imagery Browse Services", "Open. NASA asks for the acknowledgement below.", ["gibs"]],
  ["Aerial pictures after landfall", "Emergency Response Imagery", "NOAA National Geodetic Survey", "Public domain, U.S. Government work.", ["eri"]],
  ["Damage and deaths, United States, 1980 to 2024", "Billion-Dollar Weather and Climate Disasters", "NOAA National Centers for Environmental Information", "Public. Retired by NOAA in 2025, so 2024 is the last year.", ["ncei"]],
  ["Flood insurance claims, United States", "FIMA NFIP Redacted Claims, version 3", "Federal Emergency Management Agency", "Public under the OpenFEMA terms.", ["nfip"]],
  ["Coastlines and borders", "Natural Earth; U.S. Census state lines", "naturalearthdata.com", "Public domain.", []],
  ["Lettering", "National Park; Charis SIL", "The National Park Project Authors; SIL International", "SIL Open Font License 1.1.", []],
];

export default async function sources(room) {
  const [all, losses] = await Promise.all([allStorms(), loadIf("data/losses.json", { refs: {} })]);
  const head = ["What", "Dataset", "Who keeps it", "Terms"], refs = Object.values(losses.refs ?? {});
  room.append(
    el("section", { class: "band" }, el("h1", {}, "Sources"),
      el("p", { class: "prose", style: { margin: "10px 0 20px" } }, `Nothing here is original data. The tracks run through ${all.through}. If you use a number or a picture from this site in your work, cite the source listed for it, not this site.`),
      el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, head.map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, DATA.map(r => el("tr", {}, r.slice(0, 4).map((v, i) => el("td", { style: i === 1 ? { "font-weight": 600 } : null }, v)))))))),
    el("section", { class: "band blue" }, el("h2", {}, "How to read the numbers"), el("div", { class: "plots", style: { "margin-top": "18px" } },
      [["Wind speeds are 1-minute means", "Categories, rankings and colors use the U.S. best track: 1-minute mean, 10 m, open exposure. Japan, Australia, Fiji, New Zealand and La Réunion report 10-minute means, which are lower for the same storm, so their peaks are shown beside the U.S. value. For about 500 storms the U.S. record has little or no wind; those use the responsible agency's winds, with 10-minute means divided by 0.93, and their pages say so. Over the sea, a 1-minute wind times 0.93 gives a 10-minute wind and times 1.11 a 3-second gust (Harper and others 2010)."],
        ["Old records are incomplete", "Before aircraft reconnaissance and satellites, a storm was recorded if a ship or a coast met it. Counts and peak winds from those years are more likely too low than too high. To compare seasons, use 1980 onward."],
        ["The wind field is a model", "The moving field, the peak-wind contours and the site history come from a Holland (1980) vortex fitted to the best track, plus a background flow from the storm's motion (Lin and Chavas 2012) and a constant inflow angle of 22.6° (Zhang and Uhlhorn 2012). Where wind radii were reported, the profile is fitted to them: over 27,055 best-track points since 2004 its 34 kt radius lies within 9 km of the reported one in half of the cases. It has no terrain, roughness change or rainbands, and little asymmetry. At six stations in Hurricane Delta (2020) its gusts missed the ones in the National Hurricane Center's report by 13 kt on average, too low west of the track and too high east of it. It is not a design wind."],
        ["Landfall", "The National Hurricane Center marks landfalls in the United States for nearly every year, and in other countries only for 1951 to 1965 and since 1991. All other landfalls are computed here: the point where the track crosses a coast, with the wind interpolated between best-track points."],
        ["Losses do not compare directly", "Each figure keeps its own currency year and coverage. Total damage includes uninsured loss. Flood insurance is only what the National Flood Insurance Program paid. An empty field means no figure in these sources, not no loss."],
        ["Southern Hemisphere seasons", "They run from July to June and carry the later year, as in IBTrACS."]].map(([h, t]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, t))))),
    el("section", { class: "band" }, el("h2", {}, "References"), el("ol", { class: "refs", style: { "margin-top": "12px" } }, Object.values(REFS).map(r => el("li", {}, cite(r)))),
      refs.length ? [el("h3", { style: { margin: "24px 0 8px" } }, "Reports behind single loss figures"), el("ol", { class: "refs" }, refs.map(r => el("li", {}, r.text + " ", el("a", { href: r.url }, r.url))))] : null));
}
