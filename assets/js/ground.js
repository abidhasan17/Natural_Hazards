// Pictures of the ground after an event: NOAA aerial photos, satellite pairs, and NASA's 30 m layers read live.

import { el, day } from "./state.js";
import { dateOf } from "./twisters.js";

const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";
const layer = { L30: "HLS_L30_Nadir_BRDF_Adjusted_Reflectance", S30: "HLS_S30_Nadir_BRDF_Adjusted_Reflectance" };

/** Section with every picture there is, or null. images: entries of data/tornado-images.json for this tornado. */
export function groundPictures({ T, i, pass, images, title }) {
  const figs = (images ?? []).map(p => p.before ? pair(p) : single(p));
  if (T.y[i] >= 2013 && dateOf(T.t[i]) > Date.UTC(2013, 3, 15) && pass.km > 1) { const mid = pass.spot((pass.top.s0 + pass.top.s1) / 2); figs.push(passes({ lat: mid.lat, lon: mid.lon, half: Math.min(0.16, Math.max(0.045, pass.km / 111 * 0.6)), date: dateOf(T.t[i]), title, text: "Slide through the clear days before and after, around the strongest part of the track. A path shows best in forest; in farmland it often does not show at all." })); }
  return figs.length ? el("section", { class: "band" }, el("h2", {}, "Pictures"), el("div", { class: "shots", style: { "margin-top": "18px" } }, figs)) : null;
}
const caption = p => el("figcaption", {}, el("b", {}, p.place), el("br"), p.text + " ", el("span", { class: "credit" }, p.credit + " ", p.source && el("a", { href: p.source }, p.kind === "aerial" ? "Original file" : "Dataset")));
const single = p => el("figure", { class: p.wide ? "wide" : null }, el("img", { src: p.file, alt: `${p.place} after the tornado`, loading: "lazy", width: p.w, height: p.h, style: { width: "100%", height: "auto" } }), caption(p));
function pair(p) {
  const wipe = el("div", { class: "wipe" }, el("img", { src: p.before.file, alt: `${p.place} before the tornado`, loading: "lazy", width: p.w, height: p.h }), el("img", { src: p.file, alt: `${p.place} after the tornado`, loading: "lazy" }), el("b", {}, p.before.label), el("b", {}, p.label ?? "After"),
    el("input", { type: "range", min: 0, max: 100, value: 50, step: 0.5, "aria-label": "Slide between before and after", oninput: e => wipe.style.setProperty("--at", e.target.value + "%") }));
  return el("figure", { class: "wide" }, wipe, caption(p));
}

/**
 * NASA's Landsat and Sentinel-2 layers, one day at a time. Looks for clear passes near the date first, further out
 * on request. half: half the height of the picture in degrees. Nothing before April 2013.
 */
export function passes({ lat, lon, half, date, title, text }) {
  const wide = half * 1.5 / Math.cos(lat * Math.PI / 180), box = [lon - wide, lat - half, lon + wide, lat + half].map(v => v.toFixed(4)).join(",");
  const t0 = date, url = (kind, d, w) => `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${layer[kind]}&STYLES=&FORMAT=image/${w < 100 ? "png&TRANSPARENT=true" : "jpeg"}&SRS=EPSG:4326&BBOX=${box}&WIDTH=${w}&HEIGHT=${Math.round(w / 1.5)}&TIME=${d}`;
  const img = el("img", { alt: "", width: 900, height: 600, style: { width: "100%", height: "auto", background: "light-dark(#dfe5e7, #1c282d)" } }), when = el("b"), slide = el("input", { type: "range", id: "pass", min: 0, max: 0, value: 0, disabled: true, "aria-label": "Satellite pass" }), status = el("span", {}, " Looking for clear satellite passes.");
  const more = el("button", { class: "burgee plain", type: "button", hidden: true, onclick: () => look() }, "Look further back and ahead"); let list = [], shown = null, reached = 0, failed = 0;
  /** A tiny copy of a day tells whether a satellite passed and how bright, hence cloudy, the scene is. */
  const probe = (k, kind) => new Promise(done => { const d = new Date(+t0 + k * 864e5).toISOString().slice(0, 10), t = new Image(); t.crossOrigin = "anonymous"; t.onload = () => { const c = el("canvas", { width: 48, height: 32 }), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(t, 0, 0); const p = g.getImageData(0, 0, 48, 32).data; let seen = 0, bright = 0; for (let j = 0; j < p.length; j += 4) if (p[j + 3] > 0) { seen++; if (Math.min(p[j], p[j + 1], p[j + 2]) > 170) bright++; } done(seen > 1536 * 0.75 ? { k, d, kind, cloud: bright / seen } : null); }; t.onerror = () => { failed++; done(null); }; t.src = url(kind, d, 48); });
  const show = n => { const q = shown = list[n]; if (!q) return; slide.value = n; img.src = url(q.kind, q.d, 900); img.alt = `Satellite picture of ${title}, ${q.d}`; when.textContent = day(new Date(q.d)); status.textContent = ` ${Math.abs(q.k)} ${Math.abs(q.k) === 1 ? "day" : "days"} ${q.k < 0 ? "before" : "after"}, ${q.kind === "L30" ? "Landsat" : "Sentinel-2"}.`; };
  slide.addEventListener("input", () => show(+slide.value));
  async function look() {
    const from = reached + 1, to = reached = reached + 36, jobs = []; more.disabled = true; failed = 0;
    for (let k = from; k <= to; k++) for (const s of [1, -1]) { const at = +t0 + s * k * 864e5; if (at > Date.now() - 3 * 864e5 || at < Date.UTC(2013, 3, 11)) continue; jobs.push([s * k, "L30"]); if (at > Date.UTC(2015, 10, 28)) jobs.push([s * k, "S30"]); }
    await Promise.all(Array.from({ length: 8 }, async () => { while (jobs.length && failed < 12) { const q = await probe(...jobs.shift()); if (q && q.cloud < 0.25) list.push(q); } }));
    list.sort((a, b) => a.k - b.k || (a.kind < b.kind ? -1 : 1)); more.disabled = false; more.hidden = reached > 150 || failed >= 12;
    if (failed >= 12) { status.textContent = " NASA's picture service could not be reached from here. It works on the public site."; return; }
    if (!list.length) { status.textContent = ` No clear pass within ${reached} days.`; return; }
    slide.max = list.length - 1; slide.disabled = false; const after = list.filter(q => q.k > 0), clear = after.reduce((a, q) => !a || q.cloud < a.cloud - 0.02 ? q : a, null); show(list.indexOf(shown ?? clear ?? list.at(-1)));
  }
  new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); look(); } }, { rootMargin: "100px" }).observe(img);
  return el("figure", { class: "wide" }, img, el("div", { class: "row", style: { "margin-top": "6px" } }, el("div", { style: { flex: "1 1 300px" } }, slide), more), el("figcaption", {}, when, status, el("br"), text,
    el("span", { class: "credit" }, "Harmonized Landsat and Sentinel-2, 30 m, served live by NASA GIBS. Contains modified Copernicus Sentinel data.")));
}

/**
 * NASA's daily pictures of a wide area, one day at a time. box: {w, s, e, n}; before and after: days around the date;
 * over: further layers, such as active fires. The first good satellite starts on 24 February 2000.
 */
export function daily({ box, date, before = 1, after = 6, start = 1, title, text, over = [], shows = "fires found by the satellite" }) {
  box = { ...box, w: Math.max(-180, box.w), e: Math.min(180, box.e) };
  const first = Date.UTC(2000, 1, 24), iso = k => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + k * 864e5), days = []; for (let k = -before; k <= after; k++) if (+iso(k) >= first && +iso(k) < Date.now() - 864e5) days.push(k); if (!days.length) return null;
  const c = Math.cos((box.s + box.n) / 2 * Math.PI / 180), W = 1100, H = Math.round(Math.min(900, Math.max(420, W * (box.n - box.s) / ((box.e - box.w) * c)))), newer = +date > Date.UTC(2015, 11, 1), base = newer ? "VIIRS_SNPP_CorrectedReflectance_TrueColor" : "MODIS_Terra_CorrectedReflectance_TrueColor";
  const url = k => `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${[base, ...over].join(",")}&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=${[box.w, box.s, box.e, box.n].map(v => v.toFixed(3)).join()}&WIDTH=${W}&HEIGHT=${H}&TIME=${iso(k).toISOString().slice(0, 10)}`;
  const img = el("img", { alt: "", width: W, height: H, style: { width: "100%", height: "auto", background: "light-dark(#dfe5e7, #1c282d)" } }), when = el("b"), status = el("span"), at = Math.max(0, days.findIndex(k => k >= start)), slide = el("input", { type: "range", min: 0, max: days.length - 1, value: at, "aria-label": "Day" });
  const show = () => { const k = days[+slide.value]; status.textContent = " Loading."; img.src = url(k); img.alt = `Satellite picture, ${title}, ${iso(k).toISOString().slice(0, 10)}`; when.textContent = day(iso(k)); img.onload = () => { status.textContent = k ? ` ${Math.abs(k)} ${Math.abs(k) === 1 ? "day" : "days"} ${k < 0 ? "before" : "after"} it began.` : " The day it began."; }; img.onerror = () => { status.textContent = " NASA's picture service could not be reached from here."; }; };
  slide.addEventListener("input", show); new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); show(); } }, { rootMargin: "100px" }).observe(img);
  return el("figure", { class: "wide" }, img, el("div", { style: { "margin-top": "6px" } }, slide), el("figcaption", {}, when, status, el("br"), text, " ", el("span", { class: "credit" }, `${newer ? "VIIRS on Suomi NPP" : "MODIS on Terra"}, true color${over.length ? `, with ${shows}` : ""}. Served live by NASA GIBS.`)));
}
export const shots = (title, ...figs) => { const some = figs.filter(Boolean); return some.length ? el("section", { class: "band" }, el("h2", {}, title), el("div", { class: "shots", style: { "margin-top": "18px" } }, some)) : null; };
