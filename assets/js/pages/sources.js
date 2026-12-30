// Where everything comes from, what may be done with it, and what it cannot tell you.

import { el, loadIf, allStorms } from "../state.js";
import { REFS, cite } from "../refs.js";

const NCEI = "NOAA National Centers for Environmental Information";
// what it is used for, dataset, who keeps it, terms
const DATA = {
  Hurricanes: [
    ["Tracks, winds, pressures, radii", "IBTrACS v04r01", NCEI, "Public. NOAA asks for a citation."],
    ["Infrared satellite pictures, 1980 on", "GridSat-B1 climate data record", NCEI, "No constraints on access or use, as stated in every file."],
    ["Daily true-color pictures, 2000 on", "MODIS corrected reflectance, Terra and Aqua", "NASA Global Imagery Browse Services", "Open. NASA asks for the acknowledgement below."],
    ["Flood insurance claims, United States", "FIMA NFIP Redacted Claims, version 3", "Federal Emergency Management Agency", "Public under the OpenFEMA terms."]],
  Tornadoes: [
    ["Tracks, ratings, deaths, 1950 on", "Severe Weather Database, tornadoes", "NOAA Storm Prediction Center", "Public domain, U.S. Government work."],
    ["Survey texts, county pieces, damage, victims, latest years", "Storm Events Database", NCEI, "Public domain, U.S. Government work."],
    ["Track lines, damage points and photos of the surveys, mostly since 2011; points read live", "Damage Assessment Toolkit", "NOAA National Weather Service", "Public domain, U.S. Government work. The service calls it preliminary."],
    ["Radar, June 1991 on, read live", "NEXRAD Level II", "NOAA National Weather Service; archive on Amazon Web Services kept by Unidata", "Open. NOAA asks for a citation."],
    ["Ground from space, 30 m, April 2013 on, read live", "Harmonized Landsat and Sentinel-2", "NASA Global Imagery Browse Services", "Open, with the acknowledgement below."],
    ["Ground from space, 10 m pairs", "Sentinel-2 Level-2A", "European Union, Copernicus; copy on Amazon Web Services", "Free and open, with the notice \"Contains modified Copernicus Sentinel data\" and the year."],
    ["Town names on local maps", "GeoNames", "geonames.org", "Creative Commons Attribution 4.0."]],
  Both: [
    ["Aerial pictures of the damage", "Emergency Response Imagery", "NOAA National Geodetic Survey", "Public domain, U.S. Government work."],
    ["Total cost and deaths, United States, 1980 to 2024", "Billion-Dollar Weather and Climate Disasters", NCEI, "Public. Retired by NOAA in 2025, so 2024 is the last year."],
    ["Coastlines and borders", "Natural Earth; U.S. Census states and counties", "naturalearthdata.com; census.gov", "Public domain."],
    ["Lettering", "National Park; Charis SIL", "The National Park Project Authors; SIL International", "SIL Open Font License 1.1."]],
};
const HURRICANE = [
  ["Wind speeds are 1-minute means", "Categories, rankings and colors use the U.S. best track: 1-minute mean, 10 m, open exposure. Japan, Australia, Fiji, New Zealand and La Réunion report 10-minute means, which are lower for the same storm, so their peaks are shown beside the U.S. value. For about 500 storms the U.S. record has little or no wind; those use the responsible agency's winds, with 10-minute means divided by 0.93, and their pages say so. Over the sea, a 1-minute wind times 0.93 gives a 10-minute wind and times 1.11 a 3-second gust (Harper and others 2010)."],
  ["Old records are incomplete", "Before aircraft reconnaissance and satellites, a storm was recorded if a ship or a coast met it. Counts and peak winds from those years are more likely too low than too high. To compare seasons, use 1980 onward."],
  ["The wind field is a model", "The moving field, the peak-wind contours and the site history come from a Holland (1980) vortex fitted to the best track, plus a background flow from the storm's motion (Lin and Chavas 2012) and a constant inflow angle of 22.6° (Zhang and Uhlhorn 2012). Where wind radii were reported, the profile is fitted to them: over 27,055 best-track points since 2004 its 34 kt radius lies within 9 km of the reported one in half of the cases. It has no terrain, roughness change or rainbands, and little asymmetry. At six stations in Hurricane Delta (2020) its gusts missed the ones in the National Hurricane Center's report by 13 kt on average, too low west of the track and too high east of it. It is not a design wind."],
  ["Landfall", "The National Hurricane Center marks landfalls in the United States for nearly every year, and in other countries only for 1951 to 1965 and since 1991. All other landfalls are computed here: the point where the track crosses a coast, with the wind interpolated between best-track points."],
  ["Losses do not compare directly", "Each figure keeps its own currency year and coverage. Total damage includes uninsured loss. Flood insurance is only what the National Flood Insurance Program paid. An empty field means no figure in these sources, not no loss."],
  ["Southern Hemisphere seasons", "They run from July to June and carry the later year, as in IBTrACS."]];
const TORNADO = [
  ["A rating is a guess at the wind from the damage", "Nobody measures the wind in most tornadoes. Surveyors look at what was hit and read the wind from the EF scale: a 3-second gust at 10 m. A tornado over open fields may be far stronger than its rating. In 120 tornadoes measured by mobile radar, ratings were 1.2 to 1.5 classes lower than the wind the radar saw (Wurman and others 2021). Damage also misses the edges and ends of a path, so widths and lengths come out too small on average (Lombardo and others 2023)."],
  ["Two lists, joined", "The Storm Prediction Center has one line per tornado; Storm Events has one row per county, with the text. They were matched here on place, time, length, width, rating, deaths and injuries. Where both have a tornado, the deaths agree in 99.98% of cases and the ratings in 99.9%. 1,014 tornadoes, most of them from 1993 to 1995, are only in the first list, so their pages have no text. 73 tornadoes that the first list cuts in two at a county line are put back together. From 2026 on there is only Storm Events so far. For several hundred tornadoes of 2001 and 2003 to 2006 the positions in Storm Events are wrong; the other list is used."],
  ["Old counts", "More people, phones and radar find more weak tornadoes, so totals rise without more tornadoes. EF1 and stronger is steadier. Ratings of the 1950s to 1970s were made later from newspaper reports, and 1,864 unrated tornadoes got an estimate in 2016 from their damage and length. Damage before 1996 is a class, not an amount. The width on record is a mean until 1994 and the greatest since (Agee and Childs 2014), and it rose in a step when the EF scale came in 2007 (Edwards and others 2021)."],
  ["Where the track lines come from", "For more than 10,800 tornadoes since 2007 the track is the line the surveyors drew; for 2025 that is 83% of all. The others are straight lines between the ends on record and the county lines in between. There the real path can lie several hundred meters to the side: in Joplin the worst damage was north of the line."],
  ["The wind on tornado pages is a model", "A round vortex with one of three published profiles, a constant inflow angle, and the forward speed on top. Its strongest gust is the survey estimate, or the middle of the rating when there is none. The core radius is chosen so that gusts of 65 mph fill the recorded width. Two parts are choices made here: the forward speed fades outside the core, and the strongest gust runs along the recorded track. Tested on 9,933 surveyed damage points of 168 tornadoes since 2014, it is 2 mph too high in the middle and misses a point by 21 mph on average; 58% of the points lie within 20 mph. So it has the right level. Within one tornado it hardly tells which points were hit harder (correlation 0.17), partly because a tree or a shed can only show so much wind, partly because it knows one wind for each county. It is not a design wind."],
  ["Radar sees the storm, not the tornado", "The lowest beam passes a few hundred meters to a few kilometers above the ground and is hundreds of meters wide. Velocities are unfolded in your browser the way Py-ART does it; in nine test files, 1991 to 2026, every gate was read the same and more than 99.9% unfolded the same."],
  ["Why not the world?", "No other country has an open record this complete with tracks. Canada's verified tornadoes are open too, but not in here yet. Europe's (the ESWD) may not be passed on; ask the European Severe Storms Laboratory. The Tornado Archive (Maas and others 2024) shows more than 100,000 tornadoes worldwide on one map. The deadliest tornado known struck Bangladesh on 26 April 1989 and killed an estimated 1,300 people (WMO 2017)."]];

export default async function sources(room) {
  const [all, a, b, T] = await Promise.all([allStorms(), loadIf("data/losses.json", { refs: {} }), loadIf("data/tornado-losses.json", { refs: {} }), loadIf("data/tornadoes.json", null)]);
  const reports = [...Object.values(a.refs ?? {}), ...Object.values(b.refs ?? {})];
  const table = rows => el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Dataset", "Who keeps it", "Terms"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { style: { width: ["27%", "25%", "24%", "24%"][i], ...(i === 1 ? { "font-weight": 600 } : {}) } }, v)))))));
  const notes = list => el("div", { class: "plots", style: { "margin-top": "18px" } }, list.map(([h, t]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, t))));
  room.append(
    el("section", { class: "band" }, el("h1", {}, "Sources"),
      el("p", { class: "prose", style: { margin: "10px 0 6px" } }, `Nothing here is original data. Hurricane tracks run through ${all.through}${T ? `, tornadoes through ${T.through}` : ""}. If you use a number or a picture from this site in your work, cite the source listed for it, not this site.`),
      Object.entries(DATA).flatMap(([h, rows]) => [el("h2", { style: { margin: "26px 0 6px" } }, h), table(rows)])),
    el("section", { class: "band blue" }, el("h2", {}, "How to read the hurricane numbers"), notes(HURRICANE)),
    el("section", { class: "band buff" }, el("h2", {}, "How to read the tornado numbers"), notes(TORNADO)),
    el("section", { class: "band" }, el("h2", {}, "References"), el("ol", { class: "refs", style: { "margin-top": "12px" } }, Object.values(REFS).map(r => el("li", {}, cite(r)))),
      reports.length ? [el("h3", { style: { margin: "24px 0 8px" } }, "Reports behind single loss figures"), el("ol", { class: "refs" }, reports.map(r => el("li", {}, r.text + " ", el("a", { href: r.url }, r.url))))] : null));
}
