// State of the art: what is being measured, tested and simulated now, on the main page of every hazard.
//
// The papers come from data/research.json, made by pipeline/research.py, which checks each one against
// its record at Crossref. The words about where a field stands are below. A name and a year in square
// brackets becomes a link to that paper; it has to be one of the papers of the same hazard.

import { el, load } from "./state.js";
import { cells } from "./parts.js";

const KIND = { field: "Measured outdoors", lab: "Laboratory", model: "Computer models", data: "Learning from data", design: "Damage and design" };

const TEXT = {
  tornadoes: { lead: "A tornado is hard to catch, so what is known comes from three sides: radar trucks and probes that get close, chambers that make small vortices, and computers. They are beginning to agree. Radar [Kosiba 2023] and simulation [Nolan 2025] both put the strongest momentary wind in the lowest tens of meters, where buildings stand. And damage surveys keep giving lower winds than radar does [Wurman 2021], [Lyza 2024].",
    open: [["What does rough ground do to the strongest wind?", "Studies disagree because each tried only some swirl ratios and roughnesses [Gairola 2023], and the forward speed changes the answer [Sato 2026]. You can try it further up on this page."], ["Do chambers of different shape make the same tornado?", "Not from the same swirl ratio alone [Gillmeier 2019]. Loads measured in them cannot be compared until wind and static pressure are measured together with the load [Haan 2024]."], ["How does a tornado begin?", "In turbulent air a simulated one grew out of streaks of spin near the ground [Markowski 2024]. A lidar has now seen such streaks in nature, but no tornado came of them [Gebauer 2026]."]] },
  hurricanes: { lead: "What a hurricane does at the ground is decided in its lowest kilometer, which is the hardest part to measure. Drones now fly through it [Cione 2020] and sail under it [Foltz 2026], radar trucks wait at the coast [Kosiba 2025], and simulations have become fine enough to show the rolls and small vortices in the wind [Ito 2026].",
    open: [["How much does the sea hold the wind back?", "Tanks and drones agree that the drag stops growing. The tank says at about 25 m/s [Curcic 2020], the drones say above 30 m/s, and that waves matter too [Foltz 2026]."], ["How soon does the wind drop over land?", "In one simulation the change is nearly complete 12 km inland [Chen 2025]. In Irene fast air stayed just above the ground near the coast [Alford 2020]."], ["Is the turbulence in design standards right for hurricanes?", "Simulations of a Category 5 storm say it may need changing [Worsnop 2017]."]] },
  "storm-winds": { lead: "Away from hurricane coasts it is thunderstorms that set the design wind [Gunter 2015], yet design standards still describe a wind that stays steady [Hadavi 2026]. Much of the recent work comes from two large facilities, the WindEEE Dome in Canada [Canepa 2022] and the climatic tunnel in Nantes, France [Canepa 2026], and from anemometers and lidars in Italian ports [Canepa 2020].",
    open: [["Does a downburst add to the wind it falls into?", "Not simply: the two do not add up [Romanic 2020], and a building can then get its largest load from the side [Hadavi 2026]."], ["Is a jet a fair copy of a downburst?", "Most laboratories push the air down. A real one sinks because it is cold. The first large tests with cold air are just out [Canepa 2026]."], ["What is a derecho?", "There is no agreed definition, so counts and maps differ [Squitieri 2023]."]] },
  floods: { lead: "Two things have changed flood research. Learned models now forecast rivers that have no gauge [Nearing 2024]. And the floods of July 2021 in Germany and Belgium [Mohr 2023] turned attention to what floating debris does at bridges [Poppema 2025] and houses [Wüthrich 2024].",
    open: [["Does a learned model work where it has never been?", "That is the main difficulty [Bentivoglio 2022]. Building the physics into the model helps [Taghizadeh 2025]."], ["What happens when river, rain and sea come together?", "The main cause changes from place to place and from one storm to the next [Eilander 2023]."], ["Why did so many people die in a country with maps and warnings?", "In the Ahr valley three in four were outside the mapped zones, and warning and evacuation were not good enough [Rhein 2025]."]] },
  "winter-storms": { lead: "Snow is hard to copy. It is light, it sticks, and it changes while it moves [Walter 2024]. So aircraft fly through snowstorms [McMurdie 2022], cold wind tunnels make snowfall over model roofs [Zhou 2021], and weather models have begun to carry the snow that the wind picks up again [Saigger 2024].",
    open: [["Why does snow fall in bands?", "The causes are still poorly understood [McMurdie 2022]. Slow fall through converging air is one way to get them [Janiszeski 2023]."], ["Rain, ice or snow?", "Near 0 °C it is still hard to observe, simulate and forecast which one will fall [Minder 2023]."], ["How much snow does a roof have to carry in wind?", "Walls around the roof [Yu 2026], snow falling at the same time [Zhou 2021] and the drift itself [Liu 2022] all change the load."]] },
  wildfires: { lead: "A large fire makes its own wind, and that wind drives the fire. Models that hold both have been put into a common weather model [Coen 2013], and aircraft and trucks with lidar now measure the same thing at real fires [Carroll 2024]. What they say matters most where fast fires meet houses [Balch 2024].",
    open: [["How far do embers go?", "Radar saw them land up to 10 km ahead of the Camp Fire. Models without embers miss that [Lareau 2026]."], ["How does fire move once it is among houses?", "New models count flames, radiant heat and embers together [Purnomo 2024]."], ["What carries the flame forward?", "Experiments point to the swirls and pulses that the flames make by their own buoyancy [Finney 2015]."]] },
  earthquakes: { lead: "The 2023 earthquakes in Türkiye were recorded along the fault as none before [McCallen 2026], and much of today's work goes back to them. Meanwhile neural networks read seismograms [Mousavi 2020], and fiber-optic cables serve as thousands of seismometers in a row [Atterholt 2025].",
    open: [["How fast did the magnitude 7.8 rupture run?", "One team finds stretches faster than shear waves [Ren 2024], another only slower ones [Jia 2023]. It matters, because faster ruptures are harder on buildings [McCallen 2026]."], ["Can a tall building come through unhurt?", "A ten-story timber one kept its structure whole on a shake table [Pei 2024]. In Türkiye hospitals on isolators got the real test [Kaatsız 2025]."], ["Can a warning system start without years of data?", "With a cable and physics alone it seems so [Ben-Zeev 2025]."]] },
  tsunamis: { lead: "On 15 January 2022 the Hunga volcano in Tonga sent waves around the world, and the field has been busy with it since. A pressure wave in the air had pushed the sea along [Kubota 2022], [Omira 2022], and the largest wave nearby came when the floor of the volcano dropped [Cronin 2026].",
    open: [["How high did the water come in Tonga?", "A survey found about 20 m in the south of Tofua [Borrero 2023]. A simulation gives up to 45 m on that island [Purkis 2023]."], ["Who warns of a tsunami that no earthquake made?", "Many volcanoes in or by the sea still need a warning system [Schindelé 2024]."], ["Do walls help?", "High ones did in Japan, and low ones may have done harm [Nateghi 2016]. Against long waves that do not break, the load is close to that of still water [McGovern 2023]."]] },
  eruptions: { lead: "Two questions lead the field: where the ash goes, and how far pyroclastic flows run. Both turn on small things, on grains that clump together [Thivet 2026] and on grains that break [Breard 2023].",
    open: [["How hard does a pyroclastic flow hit?", "Large experiments found peaks more than ten times above the values used in hazard studies [Uhle 2024]."], ["How large is the part of an ash cloud that aircraft must avoid?", "Clumping changes it by −2% to +10% after a day, depending on how dense the clumps are [Beckett 2022]."], ["Can a forecast start by itself?", "At Etna the official alerts can set the simulations off [Pardini 2022]."]] },
};

const site = d => "https://doi.org/" + d, spell = t => t.replace(/[<>#%?]/g, encodeURIComponent);
/** Text with [Name year] turned into links: (Nolan, 2025), or (Wurman and others, 2021; Lyza and others, 2024). */
function woven(text, papers) {
  return text.split(/(\[[^\]]+\](?:, \[[^\]]+\])*)/).flatMap(s => {
    if (s[0] !== "[") return [s];
    const links = [...s.matchAll(/\[([^\]]+)\]/g)].flatMap(m => { const p = papers.find(q => q.key === m[1]); if (!p) { console.error("no such paper: " + m[1]); return []; } return [el("a", { href: site(spell(p.doi)), title: p.t }, `${p.s}, ${p.y}`)]; });
    return ["(", ...links.flatMap((l, i) => i ? ["; ", l] : [l]), ")"];
  });
}
const paper = p => el("li", {}, el("p", { class: "found" }, p.f, p.o ? el("span", { class: "free" }, "Open data") : null),
  el("p", { class: "from" }, `${p.who}, ${p.y}: `, el("a", { href: site(spell(p.doi)) }, p.t), `. ${[p.j, p.v, p.p].filter(Boolean).join(", ")}${p.n ? ` (${p.n})` : ""}.`));

/** Adds the section for a hazard. Resolves when it is on the page. */
export async function stateOfTheArt(room, hazard) {
  const place = el("section", { class: "band art" }); room.append(place); let all; try { all = await load("data/research.json"); } catch { place.remove(); return; }
  const papers = all.hazards[hazard], words = TEXT[hazard]; if (!papers) { place.remove(); return; }
  const kinds = Object.keys(KIND).filter(k => papers.some(p => p.k === k)), list = el("ol", { class: "papers" }), how = n => `${n} ${n === 1 ? "paper" : "papers"}`, size = k => papers.filter(p => k === "all" || p.k === k).length;
  const show = k => { const some = papers.filter(p => k === "all" || p.k === k); list.replaceChildren(...some.map(paper)); };
  const pick = cells("art-kind", "Kind of study", [...kinds.map(k => [k, `${KIND[k]}, ${size(k)}`]), ["all", `All ${papers.length}`]], kinds[0], show); show(kinds[0]);
  place.append(el("h2", {}, "State of the art"), el("p", { class: "prose", style: { margin: "10px 0 20px" } }, woven(words.lead, papers)), pick, list,
    el("h3", { style: { margin: "26px 0 4px" } }, "Still open"), el("dl", { class: "open" }, words.open.map(([q, a]) => el("div", {}, el("dt", {}, q), el("dd", {}, woven(a, papers))))),
    el("p", { class: "note", style: { "margin-top": "18px" } }, `A choice of ${how(papers.length)}, not all there is. The sentences follow the abstracts. Every reference was checked against its record at Crossref on ${new Date(all.checked + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })}.`));
}
