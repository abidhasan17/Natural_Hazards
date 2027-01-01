// How to install the site as an app, and which hazards to keep on the device.
import { load, el, on, count } from "../state.js";
import { asApp, canInstall, install, canKeep, stateOf, keep, drop, room as used } from "../device.js";

const MB = b => b < 9.5e5 ? `${(b / 1e6).toFixed(1)} MB` : `${count(Math.round(b / 1e6))} MB`;
const WAYS = [
  ["Chrome on a computer", "Press the install sign at the right end of the address bar. If there is none: menu, Cast, save, and share, Install."],
  ["Android, in Chrome", "Menu, Add to home screen, Install."],
  ["iPhone and iPad, in Safari", "Share, Add to Home Screen. Leave Open as Web App switched on, then Add."],
  ["Mac, in Safari", "File, Add to Dock. This needs macOS Sonoma or later."],
];

export default async function app(room) {
  const [shared, ...packs] = await load("data/offline.json"), button = el("button", { class: "burgee", type: "button", onclick: install }, "Install the app"), here = el("p", { class: "prose" }, "You are in the app."), sum = el("p", { class: "note", style: { "margin-top": "12px" }, role: "status" });
  const offer = () => { button.hidden = !canInstall(); }; here.hidden = !asApp; offer(); on(window, "app", offer);
  const total = async () => { const b = await used(); sum.textContent = b ? `The site takes up ${MB(b)} on this device now.` : ""; };

  // --- one row for each pack -------------------------------------------------------------------------------------------------------
  const rows = packs.map(p => {
    const press = el("button", { class: "key", type: "button" }), away = el("button", { class: "key", type: "button", hidden: true, "aria-label": `Remove ${p.name} from this device` }, "Remove"), note = el("span", { class: "note", role: "status" }); let stop = null;
    const show = async () => { const s = await stateOf(p); press.hidden = s.whole && !s.old; press.textContent = s.whole && s.old ? "Renew" : s.here ? "Go on" : "Keep"; press.setAttribute("aria-label", `${press.textContent}: ${p.name}`); away.hidden = !s.here; note.textContent = s.whole ? s.old ? "The data has changed since" : "On this device" : s.here ? `${count(s.here)} of ${count(p.files.length)} files` : ""; total(); };
    press.onclick = async () => {
      if (stop) { stop.abort(); return; } stop = new AbortController(); press.textContent = "Stop"; away.hidden = true;
      try { await keep(shared, () => {}, stop.signal); await keep(p, n => { note.textContent = `${count(n)} of ${count(p.files.length)} files`; }, stop.signal); stop = null; await show(); }
      catch (e) { const mine = stop.signal.aborted; stop = null; await show(); if (!mine) note.textContent = e.name === "QuotaExceededError" ? "The device has no room left for it" : "The network broke off. Press again to go on"; }
    };
    away.onclick = async () => { await drop(p); const left = await Promise.all(packs.map(stateOf)); if (left.every(s => !s.here)) await drop(shared); await show(); };
    show(); return { p, press, row: el("tr", {}, el("td", {}, el("b", {}, p.name), el("br"), el("span", { class: "note" }, p.text)), el("td", { class: "r", "data-l": "Loads" }, MB(p.load)), el("td", { class: "r", "data-l": "Takes up" }, MB(p.size)), el("td", {}, el("div", { class: "player" }, press, away, note))) };
  });

  room.append(
    el("header", { class: "lead" }, el("h1", {}, "The app"), el("p", { class: "prose" }, "The record can live on your phone or computer like any other app: an icon of its own, a window of its own, and pages that open without a network. It is this same site, so it is always up to date. It is free, without ads and without an account.")),
    el("section", { class: "band" }, el("h2", {}, "Install it"), here, button, el("div", { class: "plots", style: { "margin-top": "18px" } }, WAYS.map(([h, t]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, t))))),
    el("section", { class: "band buff" }, el("h2", {}, "Keep hazards on this device"), el("p", { class: "prose", style: { margin: "8px 0 16px" } }, "For a survey in the field, or a flight. The app remembers the pages you opened last by itself; here you take a whole hazard along, every year and every event. When the data changes, this page says so."),
      canKeep ? [el("div", { class: "scroll" }, el("table", { class: "packs" }, el("thead", {}, el("tr", {}, ["Hazard", "Loads", "Takes up", ""].map((h, k) => el("th", { scope: "col", class: k === 1 || k === 2 ? "r" : null }, h)))), el("tbody", {}, rows.map(r => r.row)))), sum] : el("p", { class: "prose" }, "This browser cannot keep data for use without a network.")),
    el("section", { class: "band blue" }, el("h2", {}, "What needs a network all the same"), el("p", { class: "prose", style: { "margin-top": "8px" } }, "NASA's daily pictures, the weather radar, damage points with their photos, aerial mosaics and the shaking of earthquakes are read live from their agencies. Without a network those parts stay empty, and everything else works. The simulations always do: they are solved on your device.")));
  return total();
}
