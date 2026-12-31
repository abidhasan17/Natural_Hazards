// Which simulation goes with which hazard. The code is fetched only when that page is opened.

import { el, calm } from "../state.js";

const LABS = {
  tornadoes: ["Make a tornado", () => import("./tornado.js").then(m => m.tornadoLab)],
  hurricanes: ["Build a hurricane", () => import("./hurricane.js").then(m => m.hurricaneLab)],
  "storm-winds": ["Drop a downburst", () => import("./burst.js").then(m => m.burstLab)],
  floods: ["Flood a valley", () => import("./flood.js").then(m => m.floodLab)],
  "winter-storms": ["Let it drift", () => import("./snow.js").then(m => m.snowLab)],
  wildfires: ["Light a fire", () => import("./blaze.js").then(m => m.blazeLab)],
  earthquakes: ["Shake a basin", () => import("./basin.js").then(m => m.basinLab)],
  tsunamis: ["Run a wave ashore", () => import("./surf.js").then(m => m.surfLab)],
  eruptions: ["Make a volcano erupt", () => import("./erupt.js").then(m => m.eruptLab)],
};

/** The simulation of a hazard: box is its place on the page and fills itself, button leads there. */
export function labOf(name) {
  const [title, open] = LABS[name], box = el("div", { style: { display: "contents" } }), ready = open().then(f => box.isConnected ? f(box) : null).catch(e => { console.error(e); box.append(el("section", { class: "band buff" }, el("h2", {}, title), el("p", { class: "note" }, "This part did not load. Reload the page to try again."))); return box.firstChild; });
  return { box, button: el("button", { class: "burgee plain", type: "button", onclick: async () => (await ready)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" }) }, title) };
}
