// What only the pages of Canadian tornadoes have: what the two lists say, and the aerial photos of the Northern
// Tornadoes Project (NTP), read live from Western University's picture server.

import { el, count, money, far, across, windMph, efRange, day } from "./state.js";
import { dateOf, dayOf, dayStamp, daySlug, slug, idOf } from "./twisters.js";
import { giveFile } from "./parts.js";
import { REFS, cite } from "./refs.js";

/** Damage indicators of the EF scale as used in Canada, by their short names. */
export const KINDS = { SBO: "Small barn or farm building", FR12: "One- or two-family house", MHSW: "Manufactured home, single wide", MHDW: "Manufactured home, double wide", ACT: "Apartments or townhouses", M: "Motel", MAM: "Masonry apartments or motel", SRB: "Small shop", SPB: "Small office building", SM: "Strip mall", LSM: "Large shopping mall", LIRB: "Large single store",
  ASR: "Car showroom", ASB: "Car service building", ES: "Elementary school", JHSH: "High school", LRB: "Building of 1 to 4 stories", MRB: "Building of 5 to 20 stories", HRB: "Building of over 20 stories", IB: "Institutional building", MBS: "Metal building", SSC: "Service station canopy", WHB: "Warehouse", FST: "Free-standing tower", FSP: "Light, lamp or flag pole",
  "C-ETL": "Power line", "C-T": "Trees", "C-HC": "Heritage church", "C-SMH": "Solid masonry house", "C-FSGB": "Silo or grain bin", "C-SFOF": "Shed, fence or garden furniture", "C-SFLF": "Shed, fence or garden furniture", CUSTOM: "Something else" };
const BOUND = { LB: "at the lower bound", EXP: "at the expected value", UB: "at the upper bound" };

/** "21 September 2018, 4:30 pm EDT (20:30 UTC)." */
export function when(T, i, rec) {
  const [date, clock] = rec.local.split(" "), long = day(new Date(date + "T12:00Z")); if (!clock) return `${long}. The time is not on record.`;
  const [h, m] = clock.split(":").map(Number);
  return `${long}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"} ${rec.tz ?? "local time"} (${dateOf(T.t[i]).toISOString().slice(11, 16)} UTC).`;
}

export function remarks(T, i, pass, rec) {
  const said = [...(rec.fix ?? [])], old = T.y[i] < 2010;
  if (rec.line === 1) said.push("The track is the line the project drew from its surveys.");
  else if (rec.line === 2) said.push("The end of the track is worked out from the start, the length and the direction on file. For tornadoes that also have a surveyed line it comes out within 0.7 km in nine of ten cases, but in between the real path can swing to the side.");
  else if (pass.km > 1) said.push(`The track is a straight line between the two ends on file; the real path can lie several hundred meters to the side.${T.l[i] && pass.km > 1.2 * T.l[i] * 1.609344 ? " The ends lie farther apart than the length on file, so one of the two is wrong." : ""}`);
  else if (pass.km < 0.05) said.push(rec.of ? `The dot marks one place only: ${{ "Estimated tornado location": "the estimated position of the tornado", "ECCC event location": "the position given by Environment Canada", "Damage area": "the area of the damage", "Tornado damage area": "the area of the damage" }[rec.of] ?? rec.of[0].toLowerCase() + rec.of.slice(1)}. No track is on file.` : "No track is on file, only one place.");
  if (T.plain.has(i)) said.push("It got EF0 by default, because it damaged nothing that could be rated.");
  if (T.search.has(i)) said.push("The project found it by its own search in satellite pictures and along storm tracks, not from a report.");
  if (pass.km > 0.4) said.push(`The record has no end time, so the model moves it at ${windMph(35)}.`);
  const out = said.length ? [el("p", { class: "note", style: { "margin-top": "10px" } }, said.join(" "))] : [];
  if (old && rec.note) out.push(el("p", { class: "prose", style: { "margin-top": "10px" } }, el("b", {}, "Found out later. "), rec.note[0] + " ", el("a", { href: POST[rec.note[1]] }, "Northern Tornadoes Project, May 2024")));
  return out;
}
const POST = { 1980: "https://www.uwo.ca/ntp/blog/2024/a_revised_19802009_canadian_tornado_database.html", 1991: "https://www.uwo.ca/ntp/blog/2024/a_new_19912020_canadian_tornado_database.html" };

/** What the project wrote, and how it came to its rating. */
export function report(T, i, rec) {
  const facts = [], g = (k, v) => v && facts.push(el("dt", {}, k), el("dd", {}, v));
  if (rec.di) g("Rated by", `${KINDS[rec.di[0]] ?? rec.di[0]}, degree of damage ${rec.di[1]}, ${/[+-]$/.test(rec.di[2]) ? (rec.di[2].endsWith("+") ? "a little over " : "a little under ") + BOUND[rec.di[2].slice(0, -1)].slice(3) : BOUND[rec.di[2]]}`);
  g("What was hit", rec.what); g("Looked at with", rec.how && (rec.how.length > 1 ? rec.how.slice(0, -1).join(", ") + " and " + rec.how.at(-1) : rec.how[0])); g("Kind of storm", rec.storm && { QLCS: "Squall line", Landspout: "Landspout, without a rotating storm above", Hybrid: "Between supercell and squall line" }[rec.storm] || rec.storm); g("Came from", rec.from != null && T.sharp[i] ? `${rec.from}°` : null); g("Forecast region", rec.region);
  if (!rec.text && !facts.length) return "";
  return el("section", { class: "band" }, el("h2", {}, rec.text ? "The survey" : "What is on file"), rec.text ? el("div", { style: { "margin-top": "10px" } }, rec.text.split("\n").map(q => el("p", { class: "prose" }, q))) : null, facts.length ? el("dl", { class: "facts" }, facts) : null,
    rec.text ? el("p", { class: "note", style: { "margin-top": "12px" } }, "Text of the Northern Tornadoes Project, unchanged.", rec.map ? [" ", el("a", { href: rec.map }, "The project's own map of this event"), "."] : "") : null);
}

export function lossBand(T, i, rec, losses, provinces) {
  const rows = [], old = T.y[i] < 2010, from = () => old ? el("a", { href: REFS.eccc.url }, "Environment and Climate Change Canada") : el("a", { href: REFS.ntp.url }, "Northern Tornadoes Project"), where = provinces.join(" and "), stamp = dayStamp(dayOf(T.t[i]));
  if (T.usd[i]) rows.push(["Damage", money(T.usd[i]), where, "Canadian dollars of the year, from official sources where there were any, else estimated", from()]);
  if (T.dead[i] || T.hurt[i]) rows.push(["Deaths and injuries", `${count(T.dead[i])} and ${count(T.hurt[i])}`, where, "", from()]);
  for (const r of losses?.rows ?? []) if (r.page === slug(T, i) || (r.page === `canada-tornadoes-${stamp}` && T.r[i] >= 2)) rows.push([r.page === slug(T, i) ? r.what : `${r.what}, whole day`, r.value, r.area, r.note, el("a", { href: losses.refs[r.ref].url }, losses.refs[r.ref].short)]);
  return el("section", { class: "band buff" }, el("h2", {}, "Losses and insurance"), rows.length ? el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Amount", "Where", "What it covers", "Source"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, k) => el("td", { style: k === 1 ? { "font-weight": 600, "white-space": "nowrap" } : null }, v))))))) : el("p", { class: "prose" }, "No deaths, no injuries and no damage figure on file for this tornado. Most entries have none, so this does not mean that there was no loss."));
}

export function sources(T, i, rec, losses, radar) {
  const old = T.y[i] < 2010, keys = [old ? "eccc" : "ntp", !old && "sills2020", "cefscale", "wurman", "gillmeier", "baker", "karstens", radar && "nexrad", radar && "pyart", !old && "hls"].filter(k => k && REFS[k]), stamp = `canada-tornadoes-${dayStamp(dayOf(T.t[i]))}`;
  const used = [...new Set((losses?.rows ?? []).filter(r => r.page === slug(T, i) || (r.page === stamp && T.r[i] >= 2)).map(r => r.ref))], csv = () => [old ? "# Environment and Climate Change Canada, Open Government Licence - Canada" : "# Northern Tornadoes Project, Western University, CC BY-NC 4.0, not for commercial use", "order,lat,lon", ...rec.path.map((p, k) => [k, ...p].join(","))].join("\n");
  return el("section", { class: "band" }, el("h2", {}, "Sources"), el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${slug(T, i)}-track.csv`, csv(), e.target) }, "Save the track as CSV"), rec.map ? el("a", { href: rec.map }, "The project's map of this event") : null),
    el("ol", { class: "refs", style: { "margin-top": "14px" } }, keys.map(k => el("li", {}, cite(REFS[k]))), used.map(k => el("li", {}, losses.refs[k].text + " ", el("a", { href: losses.refs[k].url }, losses.refs[k].url)))),
    el("p", { class: "note", style: { "margin-top": "12px" } }, old ? `Entry ${idOf(T, i).split("n")[1]} of ${T.y[i]} in the government's list, used under the Open Government Licence - Canada.` : `Number ${idOf(T, i)} in the project's list of events. Data, texts and pictures of the project are under CC BY-NC 4.0: share and change them with credit, but not for commercial use. For that, ask ntp@uwo.ca.`));
}

// --- aerial photos ---------------------------------------------------------------------------------------

const SERVER = "https://cssl.lib.uwo.ca/cssl/rest/services/", R = 6378137, rad = Math.PI / 180;
const merc = (la, lo) => [lo * rad * R, Math.log(Math.tan(Math.PI / 4 + la * rad / 2)) * R];
/** A cutout of a mosaic. Over a few tens of km Web Mercator and the chart's own projection differ by less than a pixel. */
function cutout(m, { w, s, e, n }, W, H) {
  const [x0, y0] = merc(s, w), [x1, y1] = merc(n, e);
  return `${SERVER}${m.u}/ImageServer/exportImage?bbox=${[x0, y0, x1, y1].map(v => v.toFixed(1)).join()}&bboxSR=3857&imageSR=3857&size=${Math.round(W)},${Math.round(H)}&format=jpgpng&f=image`;
}
const meet = (a, [w, s, e, n]) => { const b = { w: Math.max(a.w, w), s: Math.max(a.s, s), e: Math.min(a.e, e), n: Math.min(a.n, n) }; return b.w < b.e && b.s < b.n ? b : null; };

/** Mosaics as a layer of a ChartMap: draw() from under(), ask() from moved(). say(text) reports how it goes. */
export class Aerial {
  constructor(list, redraw, say) { Object.assign(this, { list, redraw, say, on: false, seen: [], turn: 0 }); }
  ask(map) {
    if (!this.on || !map.seen) return; const turn = ++this.turn, sharp = Math.min(1.6, devicePixelRatio || 1); let open = 0, failed = 0;
    clearTimeout(this.timer); this.timer = setTimeout(() => {
      for (const m of this.list) {
        const b = meet(map.seen, m.b); if (!b) continue; const W = (b.e - b.w) * map.k * map.c, H = (b.n - b.s) * map.k; if (W < 12 || H < 12) continue; open++;
        const img = new Image(); img.onload = () => { if (turn !== this.turn) return; this.seen = [...this.seen.filter(q => q.m !== m || q.k < map.k / 6).slice(-2), { ...b, m, img, k: map.k }]; if (!--open) this.say(failed ? DOWN : ""); this.redraw(); };
        img.onerror = () => { failed++; if (turn === this.turn && !--open) this.say(DOWN); }; img.src = cutout(m, b, W * sharp, H * sharp);
      }
      this.say(open ? "Loading the photograph. The first one can take ten seconds." : "No photograph of this part.");
    }, 160);
  }
  /** Where the photos are, unless they cover most of what the map shows anyway. */
  frame(home) {
    const b = this.list.map(m => m.b), f = { w: Math.min(...b.map(q => q[0])), s: Math.min(...b.map(q => q[1])), e: Math.max(...b.map(q => q[2])), n: Math.max(...b.map(q => q[3])) }, wide = Math.max((f.e - f.w) / (home.e - home.w), (f.n - f.s) / (home.n - home.s)); if (wide > 0.6) return home;
    const x = (f.e - f.w) * 0.06, y = (f.n - f.s) * 0.06; return { w: f.w - x, e: f.e + x, s: f.s - y, n: f.n + y };
  }
  draw(g, map) { if (this.on) for (const q of this.seen) g.drawImage(q.img, map.x(q.w), map.y(q.n), (q.e - q.w) * map.k * map.c, (q.n - q.s) * map.k); }
}
const DOWN = "Western University's picture server does not answer right now.";

/** The whole mosaic along the track as a figure. */
export function aerialFigures(list, pass, title) {
  const la = pass.path.map(p => p[0]), lo = pass.path.map(p => p[1]), pad = 0.012 + 0.06 * pass.km / 111, c = Math.cos(la[0] * rad);
  return (list ?? []).map(m => {
    const b = meet({ w: Math.min(...lo) - pad / c, e: Math.max(...lo) + pad / c, s: Math.min(...la) - pad, n: Math.max(...la) + pad }, m.b); if (!b) return null;
    const ratio = (b.e - b.w) * c / (b.n - b.s), W = ratio > 1.4 ? 1300 : Math.round(930 * ratio), H = Math.round(W / ratio), img = el("img", { alt: `Aerial photograph of ${title} after the tornado`, width: W, height: H, loading: "lazy", style: { width: "100%", height: "auto", "max-height": "80vh", "object-fit": "contain", background: "light-dark(#dfe5e7, #1c282d)" } }), said = el("span", {}, " The first picture can take ten seconds.");
    img.onload = () => { said.textContent = ""; }; img.onerror = () => { said.textContent = " " + DOWN; }; img.src = cutout(m, b, W, H);
    return el("figure", { class: "wide" }, img, el("figcaption", {}, el("b", {}, `The path from ${m.k === "drone" ? "a drone" : "an aircraft"}`), said, el("br"), "Photos put together by the survey team. In forest the fallen trees show as a gray or brown strip. To look closer, tick \u201cAerial photograph\u201d at the chart above and zoom in. ",
      el("span", { class: "credit" }, "Northern Tornadoes Project, Western University, CC BY-NC 4.0, served live. ", el("a", { href: `https://ntpopendata-westernu.opendata.arcgis.com/datasets/${m.id}` }, "Dataset"))));
  }).filter(Boolean);
}
