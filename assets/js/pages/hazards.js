// Front page: a flight through the Geirangerfjord, one stop for each hazard. Scrolling flies on; the list on the right goes straight there.

import { el, on, calm } from "../state.js";
import { fly, letters, plain } from "../fjord/land.js";

// extent: what the record holds. lines: the name on narrow screens, with `stack` on all. In the order of the views in fjord/land.js.
const HAZARDS = [
  { name: "Hurricanes", href: "#hurricanes", extent: "Every tropical cyclone on record, worldwide: tracks, wind fields, satellite pictures, losses. And one to build yourself." },
  { name: "Tornadoes", href: "#tornadoes", extent: "Tornadoes in the United States since 1950 and in Canada since 1980: tracks, damage surveys, radar, photos from the air. And one to make yourself." },
  { name: "Thunderstorm winds", lines: ["THUNDERSTORM", "WINDS"], href: "#storm-winds", extent: "Every report of damaging thunderstorm wind in the United States since 1955, day by day. And a downburst to drop." },
  { name: "Floods", href: "#world-floods", extent: "Floods worldwide since 1985 with the land they reached. In the United States also what insurance paid, and what a foot of water does. And a valley to flood." },
  { name: "Winter storms", lines: ["WINTER", "STORMS"], href: "#winter-storms", extent: "Snowstorms since 1900 by NOAA's snowfall index, ice storms since 1996, ice on power lines. And snow to catch with a fence." },
  { name: "Wildfires", href: "#wildfires", extent: "Wildfires in the United States since 1910: outlines, daily satellite pictures, how wind drives a fire. And one to light and to stop." },
  { name: "Earthquakes", href: "#earthquakes", extent: "Every earthquake of magnitude 6 or more since 1900, worldwide: shaking, aftershocks, deaths and damage. And a basin to shake." },
  { name: "Tsunamis", href: "#tsunamis", extent: "Tsunamis worldwide since 1700: heights on shore, travel times over the seafloor, a wave you can start anywhere. And a town to defend from one." },
  { name: "Volcanic eruptions", lines: ["VOLCANIC", "ERUPTIONS"], stack: true, href: "#eruptions", extent: "Every confirmed eruption since 1700, worldwide: size, deaths, satellite pictures, where the wind takes the ash. And a volcano to set off." },
];

/** Without the landscape: the same nine as a plain list. */
const list = room => room.append(el("header", { class: "lead" }, el("h1", {}, "Hazard explorer"), el("p", { class: "prose" }, "Pick a hazard, then a year, then an event. For one place and all nine hazards take the ", el("a", { href: "#address" }, "report for an address"), ". Or ask the whole record a question in the ", el("a", { href: "#workbench" }, "research workbench"), ".")),
  el("section", { class: "band" }, el("ul", { class: "nine" }, HAZARDS.map(h => el("li", {}, el("h2", {}, el("a", { href: h.href }, h.name)), el("p", {}, h.extent))))));

export default async function hazards(room) {
  if (plain) return list(room);
  const stops = HAZARDS.map(h => el("section", { class: "stop" }, el("div", { class: "say" }, el("h2", {}, el("a", { href: h.href }, h.name)), el("p", {}, h.extent), el("a", { class: "go", href: h.href }, `Open ${h.name.toLowerCase()}`))));
  const jump = i => scrollTo({ top: stops[i].offsetTop, behavior: calm() ? "auto" : "smooth" }), marks = HAZARDS.map((h, i) => el("button", { type: "button", onclick: () => jump(i) }, h.name));
  room.append(el("h1", { class: "hush" }, "Pick a natural hazard"), ...stops, el("ol", { class: "index", "aria-label": "Hazards" }, marks.map(b => el("li", {}, b))));
  const where = () => Math.max(0, Math.min(8, scrollY / innerHeight)); let now = -1, narrow = null;
  const mark = () => { const i = Math.round(where()); if (i === now) return; now = i; marks.forEach((b, k) => k === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")); stops.forEach((s, k) => s.classList.toggle("on", k === i)); };
  await document.fonts.load("900 100px 'Sofia Sans Extra Condensed'").catch(() => {}); if (!room.isConnected) return;
  const words = () => { const t = innerWidth < innerHeight * 1.1; if (t === narrow) return; narrow = t; fly(where, HAZARDS.map(h => letters((t || h.stack) && h.lines ? h.lines : [h.name.toUpperCase()]))); };
  words(); mark(); on(window, "scroll", mark, { passive: true }); on(window, "resize", words);
}
