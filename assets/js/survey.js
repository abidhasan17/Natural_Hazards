// Damage points of the National Weather Service: each one a building or a tree a surveyor looked at,
// with the degree of damage and the wind it stands for. Read live from the Damage Assessment Toolkit.

import { el, on, fit, keepDrawn, ink, efInk, efName, EF_LIMITS, windMph, speed, unitName, far, metric, count, tip, strong } from "./state.js";
import { dateOf } from "./twisters.js";
import { Passage, history, MPH, YARD } from "./twister.js";
import { figure, giveFile } from "./parts.js";
import { ticks } from "./plots.js";

const LAYER = "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/0/";
const PAGE = 2000, FIRST = 2008, KT_PER_MPH = 0.868976;
/** Photos above this size wait for a click. Surveyors upload them as they come from the camera. */
const big = () => navigator.connection?.saveData ? 0.4e6 : 3.2e6;

async function ask(what, params) {
  const r = await fetch(LAYER + what + "?" + new URLSearchParams({ f: "json", ...params })), j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message ?? r.status);
  return j;
}

/** "One- or Two-Family Residences (FR12)" -> "One- or two-family residences" */
const kind = t => { const q = (t ?? "").replace(/\s*\([A-Z0-9/-]{1,6}\)\s*$/, "").trim(); return /^[A-Z][a-z]/.test(q) ? q[0] + q.slice(1).replace(/\b(?!(?:EF|TV)\b)[A-Z](?=[a-z])/g, c => c.toLowerCase()) : q; };

/**
 * All points that belong to this tornado. The service does not say which tornado a point is from, and some
 * offices enter only a date, so a point goes to the tornado of that day whose path is the closest.
 */
export async function damagePoints(T, i, pass, file, known) {
  const la = pass.path.map(p => p[0]), lo = pass.path.map(p => p[1]), wide = T.w[i] * YARD, limit = Math.max(known ? 1200 : 3000, 1.2 * wide), pad = limit / 111195 + 0.002, padX = pad / Math.cos(la[0] * Math.PI / 180);
  const stamp = m => `TIMESTAMP '${dateOf(m).toISOString().slice(0, 19).replace("T", " ")}'`, box = [Math.min(...lo) - padX, Math.min(...la) - pad, Math.max(...lo) + padX, Math.max(...la) + pad];
  const query = { where: `stormdate >= ${stamp(T.t[i] - 960)} AND stormdate <= ${stamp(T.t[i] + 1680)} AND efscale NOT IN ('TSTM/Wind', 'Tropical')`, geometry: box.join(), geometryType: "esriGeometryEnvelope", inSR: 4326, outSR: 4326, outFields: "objectid,damage,damage_txt,dod,dod_txt,efscale,windspeed,comments", orderByFields: "objectid", resultRecordCount: PAGE };
  const page = k => ask("query", { ...query, resultOffset: k * PAGE }), first = await page(0), found = [...first.features];
  for (let k = 1, more = first.exceededTransferLimit; more && k < 13; k += 4) { const some = await Promise.all([0, 1, 2, 3].map(q => page(k + q))); for (const j of some) found.push(...j.features); more = some[3].exceededTransferLimit; }
  // flat coordinates in m around the track: 10,000 points against every track of the day must not take long
  const c = 111195 * Math.cos(la[0] * Math.PI / 180), flat = path => path.map(([a, o]) => [(o - lo[0]) * c, (a - la[0]) * 111195]);
  const near = file.tornadoes.filter(t => t.id !== T.id[i] && Math.abs(T.t[T.at.get(slugId(t.id))] - T.t[i]) < 1080).map(t => { const q = flat(t.path), x = q.map(v => v[0]), y = q.map(v => v[1]); return { q, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }; });
  const closer = (x, y, d) => near.some(({ q, x0, x1, y0, y1 }) => {
    if (x < x0 - d || x > x1 + d || y < y0 - d || y > y1 + d) return false;
    for (let k = 0; k < Math.max(1, q.length - 1); k++) { const a = q[k], b = q[k + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], n = dx * dx + dy * dy, f = n ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / n)) : 0; if ((x - a[0] - f * dx) ** 2 + (y - a[1] - f * dy) ** 2 < d * d) return true; }
    return false;
  });
  return found.map(f => {
    const a = f.attributes, lat = f.geometry.y, lon = f.geometry.x, n = pass.nearest(lat, lon);
    return { id: a.objectid, lat, lon, s: n.s, d: n.d * 1000, left: n.left, di: a.damage, what: kind(a.damage_txt), dod: a.dod, seen: a.dod_txt, tag: a.efscale ?? "", r: /^EF[0-5]/.test(a.efscale) ? +a.efscale[2] : -1, mph: parseInt(a.windspeed) || 0, note: /^\s*(none|null|n\/a)?\s*$/i.test(a.comments ?? "") ? "" : a.comments.trim() };
  }).filter(p => p.d <= limit && !closer((p.lon - lo[0]) * c, (p.lat - la[0]) * 111195, p.d)).sort((a, b) => a.r - b.r);
}
const slugId = id => id > 0 ? String(id) : `${Math.floor(-id / 1e6)}n${-id % 1e6}`;

/** Tooltip lines of a point. */
export const pointTip = (e, p) => tip(e, strong(p.what || "Not said what"), p.seen, p.mph ? `${windMph(p.mph)}${p.r >= 0 ? `, EF${p.r}` : ""}` : p.r >= 0 ? `EF${p.r}` : "No wind given", p.model && `The model has ${windMph(p.model)} here`, p.note && (p.note.length > 150 ? p.note.slice(0, 147).replace(/\s\S*$/, "") + " ..." : p.note));

/** Dots on a chart map. The map repaints with every turn of the tornado sign, so the dots are kept as a picture until the view changes. */
const layer = { key: "", canvas: null };
export function drawPoints(g, map, points, lit) {
  const r = Math.min(5, Math.max(2, map.k / 900)), s = map.seen, W = g.canvas.width, H = g.canvas.height, key = [map.lat, map.lon, map.k, W, H, points.length, points[0]?.id, ink("ink"), ink("water")].join();
  if (!W || !H) return;                                                  // the chart has no size yet
  if (layer.key !== key) {
    layer.canvas ??= document.createElement("canvas"); layer.canvas.width = W; layer.canvas.height = H; layer.key = key; const q = layer.canvas.getContext("2d"); q.setTransform(g.getTransform()); q.lineWidth = 0.9; q.strokeStyle = ink("ink", 0.75);
    for (const p of points) if (p.lon > s.w && p.lon < s.e && p.lat > s.s && p.lat < s.n) { q.beginPath(); q.arc(map.x(p.lon), map.y(p.lat), r, 0, 7); q.fillStyle = efInk(p.r); q.fill(); q.stroke(); }
  }
  g.save(); g.resetTransform(); g.drawImage(layer.canvas, 0, 0); g.restore();
  if (lit) { g.beginPath(); g.arc(map.x(lit.lon), map.y(lit.lat), r + 2.5, 0, 7); g.fillStyle = efInk(lit.r); g.fill(); g.lineWidth = 2; g.strokeStyle = ink("magenta"); g.stroke(); }
}
export const pointAt = (map, points, [x, y]) => { let best = 81, hit = null; for (const p of points) { const d = (map.x(p.lon) - x) ** 2 + (map.y(p.lat) - y) ** 2; if (d < best) { best = d; hit = p; } } return hit; };

/** Strongest gust of the model at a point, mph. The vortex is the same along one leg; distances are looked up in steps of 10 m. */
export function modelGusts(points, pass, rules) {
  const legs = new Map(), kept = new Map();
  for (const p of points) {
    const { leg } = pass.spot(p.s); if (!legs.has(leg)) legs.set(leg, pass.vortex(p.s, rules));
    const o = legs.get(leg), y = Math.round((p.left - o.shift) / 10) * 10, key = `${leg.s0}|${y}`;
    if (!kept.has(key)) { const span = Math.max(10, (Math.abs(y) + 4 * o.r) / o.move); kept.set(key, Math.max(...history(o, y, { step: span / 90, span }).map(r => r.v)) / MPH); }
    p.model = kept.get(key);
  }
}

/**
 * Section of the tornado page. place(lat, lon) puts the anemometer somewhere; ready(points) hands the points to the chart.
 */
export function surveySection({ T, i, pass, file, known, title, rules, place, ready, slug }) {
  if (T.y[i] < FIRST) return null;
  const body = el("div", {}, el("p", { class: "note", role: "status" }, "Asking the National Weather Service for the points of this tornado ...")), room = el("section", { class: "band" }, el("h2", {}, "Damage points"), body);
  damagePoints(T, i, pass, file, known).then(points => {
    if (!room.isConnected) return;
    if (!points.length) { body.replaceChildren(el("p", { class: "note", style: { "margin-top": "8px" } }, "The survey service of the National Weather Service holds no damage points for this tornado.")); return; }
    if (known) modelGusts(points, pass, rules()); fill(body, points, { pass, title, place, slug, known }); ready(points);
  }).catch(() => { if (room.isConnected) body.replaceChildren(el("p", { class: "note", style: { "margin-top": "8px" } }, "The survey service of the National Weather Service does not answer right now. Everything else on this page works without it.")); });
  return room;
}

const middle = v => { const q = [...v].sort((a, b) => a - b); return q.length ? q[Math.floor(q.length / 2)] : 0; };

function fill(body, points, { pass, title, place, slug, known }) {
  const winds = points.filter(p => p.mph > 0), best = winds.reduce((a, p) => !a || p.mph > a.mph ? p : a, null), kinds = new Map(); for (const p of points) kinds.set(p.what, [...(kinds.get(p.what) ?? []), p]);
  const order = [...kinds].sort((a, b) => b[1].length - a[1].length), off = known ? winds.map(p => p.model - p.mph) : [], typical = middle(off), half = off.filter(v => Math.abs(v) <= 20).length;
  const strip = el("dl", { class: "block" }), facts = () => strip.replaceChildren(...[
    figure("Damage points", count(points.length), `${count(kinds.size)} kinds of buildings and trees`), best && figure("Strongest wind at a point", windMph(best.mph), best.what),
    figure("Most often looked at", count(order[0][1].length), order[0][0]), off.length > 9 && figure("The model against the survey", `${typical < 0 ? "−" : "+"}${windMph(Math.abs(typical))}`, `Middle difference; ${Math.round(100 * half / winds.length)}% of points within ${windMph(20)}`)].filter(Boolean));

  // --- wind along the path ---------------------------------------------------------------------------
  const plot = el("canvas", { style: { width: "100%", height: "290px", cursor: "crosshair" }, role: "img", "aria-label": `Wind at ${winds.length} damage points along the path` }); let lit = null, seat = () => [0, 0];
  const draw = () => {
    const [g, W, H] = fit(plot), l = 46, a0 = 14, b = H - 34, top = Math.max(...winds.map(p => p.mph), ...pass.legs.map(q => q.gust), 100) * 1.06, ys = ticks(speed(top * KT_PER_MPH), 5), Y = mph => b - speed(mph * KT_PER_MPH) / ys.at(-1) * (b - a0), X = s => l + s / Math.max(pass.km, 0.01) * (W - l - 14); seat = p => [X(p.s), Y(p.mph)];
    g.clearRect(0, 0, W, H); g.font = `500 12px "National Park", sans-serif`; g.textBaseline = "middle"; g.lineWidth = 1;
    EF_LIMITS.forEach((v, r) => { const y1 = Math.max(a0, Y(EF_LIMITS[r + 1] ?? 999)), y0 = Y(v); if (y0 <= a0) return; g.fillStyle = efInk(r, 0.13); g.fillRect(l, y1, W - l - 14, y0 - y1); });
    g.textAlign = "right"; for (const v of ys) { const y = Math.round(b - v / ys.at(-1) * (b - a0)) + 0.5; g.strokeStyle = ink("ink", v ? 0.16 : 1); g.beginPath(); g.moveTo(l, y); g.lineTo(W - 14, y); g.stroke(); g.fillStyle = ink("ink"); g.fillText(v, l - 8, y); }
    g.textAlign = "center"; const miles = metric() ? pass.km : pass.km / 1.609344, xs = ticks(miles, Math.max(3, Math.floor(W / 130))); for (const v of xs) if (v <= miles * 1.001) g.fillText(v || "touchdown", Math.max(l + (v ? 0 : 20), X(v * (metric() ? 1 : 1.609344))), b + 15); g.textAlign = "right"; g.fillText(metric() ? "km along the path" : "miles along the path", W - 14, b + 28); g.textAlign = "left"; g.fillText(`Wind, ${unitName()}`, l + 4, a0 - 5);
    g.strokeStyle = ink("ink"); g.lineWidth = 2; for (const q of pass.legs) { g.beginPath(); g.moveTo(X(q.s0), Y(q.gust)); g.lineTo(X(q.s1), Y(q.gust)); g.stroke(); }
    for (const p of winds) { const [x, y] = seat(p); g.beginPath(); g.arc(x, y, p === lit ? 7 : 4, 0, 7); g.fillStyle = efInk(p.r); g.fill(); g.lineWidth = p === lit ? 2.5 : 1; g.strokeStyle = p === lit ? ink("magenta") : ink("water"); g.stroke(); }
  };
  const under = e => { const c = plot.getBoundingClientRect(), x = e.clientX - c.left, y = e.clientY - c.top; let d = 200, hit = null; for (const p of winds) { const [a, b] = seat(p), q = (a - x) ** 2 + (b - y) ** 2; if (q < d) { d = q; hit = p; } } return hit; };
  plot.addEventListener("pointermove", e => { const p = under(e); if (p !== lit) { lit = p; draw(); } p ? pointTip(e, p) : tip(null); }); plot.addEventListener("pointerleave", () => { lit = null; tip(null); draw(); });
  plot.addEventListener("click", e => { const p = under(e); if (p) place(p.lat, p.lon); });

  // --- what was hit ------------------------------------------------------------------------------------
  const rows = el("tbody"), list = () => rows.replaceChildren(...order.map(([name, some]) => { const w = some.filter(p => p.mph), top = w.reduce((a, p) => !a || p.mph > a.mph ? p : a, null) ?? some[0]; return el("tr", {}, el("td", {}, name || "Not said"), el("td", { class: "r" }, count(some.length)), el("td", { class: "r" }, w.length ? windMph(middle(w.map(p => p.mph))) : ""), el("td", { class: "r" }, el("b", {}, top.mph ? windMph(top.mph) : "")), el("td", {}, top.seen ?? "")); }));
  const csv = () => [`# ${title}. NOAA National Weather Service, Damage Assessment Toolkit, read ${new Date().toISOString().slice(0, 10)}. Preliminary data. model_gust_mph is from this site, not from the survey.`,
    "id,lat,lon,km_from_touchdown,m_left_of_path,damage_indicator,kind,degree,degree_text,rating,wind_mph,model_gust_mph,comment",
    ...points.map(p => [p.id, p.lat.toFixed(5), p.lon.toFixed(5), p.s.toFixed(3), Math.round(p.left), p.di ?? "", p.what, p.dod ?? "", p.seen ?? "", p.tag, p.mph || "", p.model?.toFixed(0) ?? "", p.note].map(v => /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""').replace(/\s+/g, " ")}"` : v).join())].join("\n");

  const shots = el("div");
  body.replaceChildren(
    el("p", { class: "prose", style: { margin: "8px 0 16px" } }, "Each dot is something a surveyor looked at, mostly houses and trees. From what it was and how badly it was hit, the Enhanced Fujita scale gives a wind. The line is the strongest gust the model above uses. Click a dot to put the anemometer there."), strip, el("div", { style: { "margin-top": "16px" } }, plot),
    el("details", { style: { "margin-top": "10px" } }, el("summary", {}, "What was hit"), el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, [["Kind", 0], ["Points", 1], ["Middle wind", 1], ["Strongest", 1], ["Worst damage", 0]].map(([h, r]) => el("th", { scope: "col", class: r ? "r" : null }, h)))), rows))), shots,
    el("div", { class: "actions" }, el("button", { class: "burgee", type: "button", onclick: e => giveFile(`${slug}-damage-points.csv`, csv(), e.target) }, "Save the points as CSV")),
    el("p", { class: "note", style: { "margin-top": "12px" } }, "NOAA National Weather Service, Damage Assessment Toolkit, read live (", el("a", { href: "https://apps.dat.noaa.gov/StormDamage/DamageViewer/" }, "official viewer"), "). The service calls these data preliminary. It does not say which tornado a point is from; here each goes to the nearest path of the day. A tree or a shed can only show so much wind, so most points lie below the strongest gust.", known ? "" : " This survey has no track line, so the track here is a rough one and the points are not compared with the model."));
  facts(); list(); keepDrawn(plot, draw); on(window, "unit", () => { facts(); list(); }); photos(shots, points);
}

/** Photos of the worst damage: small ones at once, large ones when asked for. */
async function photos(box, points) {
  const worst = points.filter(p => p.r >= 0 || p.mph).sort((a, b) => b.mph - a.mph || b.r - a.r).slice(0, 90), by = new Map(worst.map(p => [p.id, p])); let groups;
  try { groups = (await ask("queryAttachments", { objectIds: worst.map(p => p.id).join() })).attachmentGroups ?? []; } catch { return; }
  const all = groups.map(q => { const pics = q.attachmentInfos.filter(a => /^image\/(jpeg|png|webp)/.test(a.contentType)), small = pics.find(a => /^thumb/.test(a.name)), full = pics.filter(a => a !== small).sort((a, b) => a.size - b.size)[0]; return full && { p: by.get(q.parentObjectId), full, small }; }).filter(Boolean).sort((a, b) => b.p.mph - a.p.mph);
  // not six pictures of the same thing: a kind and degree of damage comes back only after the others
  const seen = new Map(), line = all.map(q => { const k = `${q.p.di}/${q.p.dod}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); return [n, q]; }).sort((a, b) => a[0] - b[0]).map(v => v[1]); if (!line.length || !box.isConnected) return;
  const grid = el("div", { class: "shots", style: { "margin-top": "20px" } }), more = el("button", { class: "burgee plain", type: "button", onclick: () => show(6) }, "More photos"); let n = 0;
  const url = (q, a) => `${LAYER}${q.p.id}/attachments/${a.id}`;
  const one = q => {
    const say = `${q.p.what}: ${q.p.seen ?? ""}`, pic = src => el("img", { src, alt: say, loading: "lazy", decoding: "async", style: { width: "100%", "aspect-ratio": "4 / 3", "object-fit": "cover" } }), light = q.small ?? (q.full.size < big() ? q.full : null);
    const frame = light ? el("a", { href: url(q, q.full) }, pic(url(q, light))) : el("button", { class: "hold", type: "button", onclick: e => e.currentTarget.replaceWith(el("a", { href: url(q, q.full) }, pic(url(q, q.full)))) }, `Load photo, ${(q.full.size / 1e6).toFixed(1)} MB`);
    return el("figure", { class: "third" }, frame, el("figcaption", {}, el("b", {}, q.p.what), el("br"), `${q.p.seen ?? ""}${q.p.mph ? `, ${windMph(q.p.mph)}` : ""}.`));
  };
  const show = k => { grid.append(...line.slice(n, n + k).map(one)); n += k; more.hidden = n >= line.length; };
  show(3); box.append(grid, el("div", { class: "actions" }, more), el("p", { class: "note", style: { "margin-top": "8px" } }, `Photos of ${count(line.length)} of the ${count(worst.length)} worst points: NOAA National Weather Service surveys, shown from its server.`));
}
