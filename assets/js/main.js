import { state, setUnit, leavePage, el, tip } from "./state.js";

const view = document.getElementById("view");
const ROUTES = [
  [/^(?:hazards)?$/, "hazards"],
  [/^hurricanes$/, "hurricanes"],
  [/^hurricanes-(\d{4})$/, "season"],
  [/^storm-([0-9a-z]+)$/, "storm"],
  [/^site$/, "site"],
  [/^sources$/, "sources"],
];

let visit = 0;
async function go() {
  const name = location.hash.slice(1), mine = ++visit;
  const hit = ROUTES.map(([re, page]) => [name.match(re), page]).find(([m]) => m);
  const page = hit ? hit[1] : "hazards";
  leavePage(); tip(null);
  for (const a of document.querySelectorAll(".mast nav a")) {
    const to = a.hash.slice(1);
    const here = to === page || (to === "hurricanes" && (page === "season" || page === "storm"));
    here ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  }
  try {
    const module = await import(`./pages/${page}.js`);
    if (mine !== visit) return;
    const room = el("div");
    view.replaceChildren(room);
    await module.default(room, hit?.[0]?.[1]);
    if (mine !== visit) return;
    const head = view.querySelector("h1")?.textContent;
    document.title = page === "hazards" || !head ? "Natural Hazards Record" : `${head}${page === "storm" ? " " + (view.querySelector("[data-year]")?.dataset.year ?? "") : ""} | Natural Hazards Record`;
    if (name) scrollTo(0, 0);
  } catch (err) {
    if (mine !== visit) return;
    console.error(err);
    view.replaceChildren(el("div", { class: "band" }, el("h1", {}, "This page did not load"),
      el("p", { class: "prose" }, "The data file could not be read. Check your connection and reload. If it keeps happening, please open an issue on GitHub with this message: " + err.message)));
  }
}

for (const box of document.querySelectorAll("#units input")) {
  box.checked = box.value === state.unit;
  box.addEventListener("change", () => setUnit(box.value));
}
document.getElementById("skip").addEventListener("click", () => view.focus());
addEventListener("hashchange", go);
go();
