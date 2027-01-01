import { state, setUnit, leavePage, useScale, el, tip } from "./state.js";
import * as land from "./fjord/land.js";
import * as device from "./device.js";

const view = document.getElementById("view");
const ROUTES = [
  [/^(?:hazards)?$/, "hazards"],
  [/^hurricanes$/, "hurricanes"],
  [/^hurricanes-(\d{4})$/, "season"],
  [/^storm-(\d[0-9a-z]+)$/, "storm"],
  [/^tornadoes$/, "tornadoes"],
  [/^tornadoes-(\d{4})$/, "tornado-year"],
  [/^tornadoes-(\d{8})$/, "tornado-day"],
  [/^tornado-house$/, "house"],
  [/^tornado-(\d+(?:n\d+)?)$/, "tornado"],
  [/^canada-(tornadoes)$/, "tornadoes", "ca"],
  [/^canada-tornadoes-(\d{4})$/, "tornado-year", "ca"],
  [/^canada-tornadoes-(\d{8})$/, "tornado-day", "ca"],
  [/^canada-tornado-(\d+(?:n\d+)?)$/, "tornado", "ca"],
  [/^((?:storm-winds|floods|world-floods|winter-storms|wildfires|earthquakes|tsunamis|eruptions)(?:-\d{4})?|(?:wind|flood|world-flood|snow|fire|quake|tsunami|eruption)-[0-9a-z_-]+)$/, "record"],
  [/^site$/, "site"],
  [/^site-tornadoes$/, "site-tornadoes"],
  [/^sources$/, "sources"],
  [/^app$/, "app"],
];

/** Which link in the masthead a page belongs to. */
const HOME = { season: "hurricanes", storm: "hurricanes", "tornado-year": "tornadoes", "tornado-day": "tornadoes", tornado: "tornadoes", house: "tornadoes", "site-tornadoes": "site" };

const NAMES = { hurricanes: "Hurricanes", tornadoes: "Tornadoes", "storm-winds": "Thunderstorm winds", floods: "Floods", "world-floods": "Floods", "winter-storms": "Winter storms", wildfires: "Wildfires", earthquakes: "Earthquakes", tsunamis: "Tsunamis", eruptions: "Volcanic eruptions" };
const ONE = { wind: "storm-winds", flood: "floods", world: "world-floods", snow: "winter-storms", fire: "wildfires", quake: "earthquakes", tsunami: "tsunamis", eruption: "eruptions" };

/** The view of the fjord behind the pages of each hazard. */
const VIEW = { hurricanes: "hurricanes", tornadoes: "tornadoes", "storm-winds": "winds", floods: "floods", "world-floods": "floods", "winter-storms": "winter", wildfires: "fires", earthquakes: "quakes", tsunamis: "tsunamis", eruptions: "eruptions", site: "hurricanes", sources: "tsunamis", app: "winds" };

let visit = 0;
async function go() {
  const name = location.hash.slice(1), mine = ++visit;
  const hit = ROUTES.map(([re, page, land]) => [name.match(re), page, land]).find(([m]) => m);
  const page = hit ? hit[1] : "hazards";
  leavePage(); tip(null); useScale("us");
  // The masthead names the hazard you are in; the front page lists them all.
  const home = page === "record" ? Object.keys(NAMES).find(h => name.startsWith(h)) ?? ONE[name.split("-")[0]] : HOME[page] ?? page, here = document.getElementById("nav-hazard"); here.hidden = !NAMES[home]; if (NAMES[home]) { here.textContent = NAMES[home]; here.href = "#" + home; }
  for (const a of document.querySelectorAll(".mast nav a")) {
    a.hash.slice(1) === home ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  }
  if (page !== "hazards") land.show(VIEW[home] ?? "hurricanes");
  try {
    const module = await import(`./pages/${page}.js`);
    if (mine !== visit) return;
    const room = el("div");
    view.replaceChildren(room); if (name) scrollTo(0, 0);                            // now, not when all is built: someone may have scrolled by then
    await module.default(room, hit?.[0]?.[1], hit?.[2]);
    if (mine !== visit) return;
    const head = view.querySelector("h1")?.textContent;
    document.title = page === "hazards" || !head ? "Natural Hazards Record" : `${head}${page === "storm" ? " " + (view.querySelector("[data-year]")?.dataset.year ?? "") : ""} | Natural Hazards Record`;
  } catch (err) {
    if (mine !== visit) return;
    console.error(err);
    if (!navigator.onLine) view.replaceChildren(el("div", { class: "band" }, el("h1", {}, "Not on this device yet"), el("p", { class: "prose" }, "There is no network, and this page was not opened here before. With a network it loads by itself. To have a whole hazard with you, keep it on the ", el("a", { href: "#app" }, "app page"), ".")));
    else view.replaceChildren(el("div", { class: "band" }, el("h1", {}, "This page did not load"),
      el("p", { class: "prose" }, "The data file could not be read. Check your connection and reload. If it keeps happening, please open an issue on GitHub with this message: " + err.message)));
  }
}

const boxes = [...document.querySelectorAll("#units input")], mark = () => boxes.forEach(b => { b.checked = b.value === state.unit; });
for (const box of boxes) box.addEventListener("change", () => setUnit(box.value));
mark(); addEventListener("unit", mark);
document.getElementById("skip").addEventListener("click", () => view.focus());
const dusk = document.getElementById("dusk"), say = () => { dusk.textContent = land.isNight() ? "Daylight" : "Night storm"; }; dusk.addEventListener("click", () => { land.setNight(!land.isNight()); say(); }); say();
const hold = document.getElementById("hold"), tell = () => { hold.textContent = land.isStill() ? "Let it move" : "Hold it still"; hold.hidden = matchMedia("(prefers-reduced-motion: reduce)").matches; }; hold.addEventListener("click", () => land.setStill(!land.isStill())); addEventListener("fjord-still", tell); tell();
addEventListener("hashchange", go);
const back = document.getElementById("back"); back.hidden = !device.asApp; back.addEventListener("click", () => history.back());                // the window of the app has no button for it
go().then(land.start, land.start).then(device.start, device.start);
