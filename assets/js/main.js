import { state, setUnit, leavePage, useScale, el, tip, load, count } from "./state.js";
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
  [/^address(?:-(.+))?$/, "address"],
  [/^site$/, "site"],
  [/^site-tornadoes$/, "site-tornadoes"],
  [/^forecast(?:-([a-z0-9-]+))?$/, "forecast"],
  [/^workbench(?:-(.+))?$/, "workbench"],
  [/^engineering(?:-(.+))?$/, "engineering"],
  [/^compound(?:-(.+))?$/, "compound"],
  [/^datasets$/, "datasets"],
  [/^methods$/, "methods"],
  [/^pictures$/, "pictures"],
  [/^trust$/, "trust"],
  [/^sources$/, "sources"],
  [/^app$/, "app"],
];

/** Which link in the masthead a page belongs to. */
const HOME = { season: "hurricanes", storm: "hurricanes", "tornado-year": "tornadoes", "tornado-day": "tornadoes", tornado: "tornadoes", house: "tornadoes", "site-tornadoes": "site", trust: "methods", sources: "methods" };

const NAMES = { hurricanes: "Hurricanes", tornadoes: "Tornadoes", "storm-winds": "Thunderstorm winds", floods: "Floods", "world-floods": "Floods", "winter-storms": "Winter storms", wildfires: "Wildfires", earthquakes: "Earthquakes", tsunamis: "Tsunamis", eruptions: "Volcanic eruptions" };
const ONE = { wind: "storm-winds", flood: "floods", world: "world-floods", snow: "winter-storms", fire: "wildfires", quake: "earthquakes", tsunami: "tsunamis", eruption: "eruptions" };

/** The view of the fjord behind the pages of each hazard. */
const VIEW = { hurricanes: "hurricanes", tornadoes: "tornadoes", "storm-winds": "winds", floods: "floods", "world-floods": "floods", "winter-storms": "winter", wildfires: "fires", earthquakes: "quakes", tsunamis: "tsunamis", eruptions: "eruptions", site: "hurricanes", sources: "tsunamis", app: "winds", pictures: "floods", forecast: "winds", engineering: "winds", compound: "floods" };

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
const plain = document.getElementById("plain"); plain.textContent = land.plain ? "With landscape" : "Research mode"; plain.addEventListener("click", () => { land.setPlain(!land.plain); location.reload(); }); if (land.plain) { dusk.hidden = true; document.getElementById("hold").parentElement.hidden = true; }
// What is used less is behind "More"; on a phone all pages are behind "Menu".
const more = document.getElementById("more"), menu = document.getElementById("menu"), pages = document.getElementById("pages"), unfold = on => { pages.classList.toggle("open", on); menu.setAttribute("aria-expanded", on); more.open = on; };
menu.addEventListener("click", () => unfold(!pages.classList.contains("open"))); addEventListener("click", e => { if (menu.contains(e.target)) return; if (pages.classList.contains("open")) unfold(false); else if (more.open && !more.querySelector("summary").contains(e.target)) more.open = false; }); addEventListener("keydown", e => { if (e.key === "Escape") unfold(false); });
const hold = document.getElementById("hold"), tell = () => { hold.textContent = land.isStill() ? "Let it move" : "Hold it still"; hold.hidden = matchMedia("(prefers-reduced-motion: reduce)").matches; }; hold.addEventListener("click", () => land.setStill(!land.isStill())); addEventListener("fjord-still", tell); tell();
// The foot of the page: the result of the last recount, and a way to report a mistake that already names the page.
const proof = document.getElementById("proof"), sight = new IntersectionObserver(async ([e]) => {
  if (!e.isIntersecting) return; sight.disconnect();
  try { const C = await load("data/checks.json"), sum = k => C.lists.reduce((n, r) => n + r[k], 0), day = new Date(C.date + "T12:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); proof.textContent = `The lists were counted again against their sources on ${day}: ${(100 * sum("agree") / sum("compared")).toFixed(2)}% of ${count(sum("compared"))} entries agree, the rest is explained.`; } catch { /* the sentence in the page says enough */ }
}, { rootMargin: "400px" }); sight.observe(proof);
const wrong = document.getElementById("wrong"), ask = wrong.href; wrong.addEventListener("click", () => { const page = document.title.replace(" | Natural Hazards Record", ""); wrong.href = `${ask}?title=${encodeURIComponent(`Correction: ${page}`)}&body=${encodeURIComponent(`Page: ${location.href}\nWhat is wrong: \nWhat is right, and the source: \n`)}`; });
addEventListener("hashchange", go);
const back = document.getElementById("back"); back.hidden = !device.asApp; back.addEventListener("click", () => history.back());                // the window of the app has no button for it
go().then(land.start, land.start).then(device.start, device.start);
