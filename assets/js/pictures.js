// Satellite and aerial pictures. Infrared frames ship with the site as gray images whose
// gray level is the brightness temperature, so the pointer can read it back.

import { el, fit, on, keepDrawn, stamp, day } from "./state.js";

const COLD = 185, WARM = 310;                                    // K at white and at black
export const kelvin = v => WARM - v / 255 * (WARM - COLD);
const shelf = new Map();
function picture(src) {
  if (!shelf.has(src)) shelf.set(src, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { shelf.delete(src); no(new Error(src)); }; i.src = src; }));
  return shelf.get(src);
}

/** Frames of one storm: its loop when there is one, else the single frame at peak. */
function frames(images, s) {
  const loop = images.loops?.[s.sid], sheet = loop ?? images.sat?.[s.season];
  if (!sheet) return null;
  const k = loop ? null : sheet.sids.indexOf(s.sid);
  if (k === -1) return null;
  const list = loop ? loop.when.map((_, i) => i) : [k];
  return { file: sheet.file, cell: sheet.cell, cols: sheet.cols, half: images.half ?? 8, at: list.map(i => ({ i, when: new Date(sheet.when[i]), lat: sheet.lat[i], lon: sheet.lon[i] })) };
}

export const infrared = {
  /** Time of the frame nearest to `when`, or null when the storm has no picture. */
  nearest(images, s, when) {
    return frames(images, s)?.at.reduce((p, q) => Math.abs(q.when - when) < Math.abs(p.when - when) ? q : p).when ?? null;
  },
  /** The frame nearest to a time, placed on the map. Null when more than 3 hours away. */
  frame(images, s, when) {
    const f = frames(images, s); if (!f) return null;
    const a = f.at.reduce((p, q) => Math.abs(q.when - when) < Math.abs(p.when - when) ? q : p);
    if (Math.abs(a.when - when) > 3 * 3600e3) return null;
    const hx = f.half / Math.cos(a.lat * Math.PI / 180);
    return { key: `${f.file}#${a.i}`, w: a.lon - hx, e: a.lon + hx, s: a.lat - f.half, n: a.lat + f.half, when: a.when, img: async () => cut(await picture(f.file), f, a.i) };
  },
};
function cut(sheet, f, i) {
  const c = el("canvas", { width: f.cell, height: f.cell });
  c.getContext("2d", { willReadFrequently: true }).drawImage(sheet, (i % f.cols) * f.cell, Math.floor(i / f.cols) * f.cell, f.cell, f.cell, 0, 0, f.cell, f.cell);
  return c;
}

const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";
/** NASA's daily true-color mosaic for one day and one window. */
export function nasaDay(when, b, W, H) {
  const date = when.toISOString().slice(0, 10), layer = date >= "2002-07-04" ? "MODIS_Aqua_CorrectedReflectance_TrueColor" : "MODIS_Terra_CorrectedReflectance_TrueColor";
  const f = v => v.toFixed(3), bbox = [b.w, b.s, b.e, b.n].map(f).join(","), size = Math.min(1, 1400 / W);
  const src = `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${layer}&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=${bbox}&WIDTH=${Math.round(W * size)}&HEIGHT=${Math.round(H * size)}&TIME=${date}`;
  return { key: src, src, ...b, img: () => picture(src) };
}

export function pictures({ images, s, track }) {
  const figs = [irFigure(images, s), nasaFigure(track), ...(images.aerial?.[s.sid] ?? []).map(aerialFigure)].filter(Boolean);
  if (!figs.length) return el("section", { class: "band" }, el("h2", {}, "Pictures"), el("p", { class: "prose" }, s.season < 1980 ? "No satellite picture. The gridded satellite record used here starts in 1980." : "No satellite frame was found for this storm."));
  return el("section", { class: "band" }, el("h2", {}, "Pictures"), el("div", { class: "shots", style: { "margin-top": "18px" } }, figs));
}

function irFigure(images, s) {
  const f = frames(images, s); if (!f) return null;
  let k = f.at.reduce((b, a, i) => Math.abs(i - f.at.length / 2) < Math.abs(b - f.at.length / 2) ? i : b, 0), cold = true, sheet, data;
  const cv = el("canvas", { role: "img", "aria-label": `Infrared satellite picture of ${s.name || "the storm"}` }), read = el("span"), when = el("b");
  const box = el("div", { class: "ir" }, cv);
  const show = async () => {
    try { sheet ??= await picture(f.file); } catch { return; }
    const a = f.at[k], c = cut(sheet, f, a.i), g = c.getContext("2d", { willReadFrequently: true });
    data = g.getImageData(0, 0, f.cell, f.cell);
    if (cold) { const d = new ImageData(new Uint8ClampedArray(data.data), f.cell, f.cell); for (let i = 0; i < d.data.length; i += 4) d.data.set(enhance(kelvin(d.data[i])), i); g.putImageData(d, 0, 0); }
    const [q, W, H] = fit(cv); q.imageSmoothingEnabled = true; q.imageSmoothingQuality = "high"; q.drawImage(c, 0, 0, W, H);
    when.textContent = stamp(a.when);
  };
  cv.addEventListener("pointermove", e => {
    if (!data) return; const b = cv.getBoundingClientRect(), i = Math.floor((e.clientX - b.left) / b.width * f.cell), j = Math.floor((e.clientY - b.top) / b.height * f.cell);
    const t = kelvin(data.data[4 * (j * f.cell + i)]); read.textContent = ` Cloud top or surface here: ${Math.round(t - 273.15)} °C.`;
  });
  cv.addEventListener("pointerleave", () => { read.textContent = ""; });
  const slide = f.at.length > 1 && el("input", { type: "range", id: "ir-frame", min: 0, max: f.at.length - 1, value: k, "aria-label": "Satellite frame", oninput: e => { k = +e.target.value; show(); } });
  keepDrawn(box, show, { unit: false });
  return el("figure", {}, box, slide && el("div", { style: { "margin-top": "6px" } }, slide),
    el("figcaption", {}, when, el("br"), `Infrared, ${2 * f.half}° across. Color marks cloud tops colder than -30 °C; the coldest are the deepest storms.`, read,
      el("span", { class: "credit" }, "NOAA GridSat-B1 climate data record. No restrictions on use. Drawn here from the data.")),
    el("label", { class: "tick" }, el("input", { type: "checkbox", id: "ir-color", checked: true, onchange: e => { cold = e.target.checked; show(); } }), "Color the cold tops"));
}
/** Gray above -30 C, then blue, buff, red and near-black towards -90 C. */
const RAMP = [[243, 210, 214, 216], [233, 120, 176, 200], [223, 38, 110, 156], [213, 243, 214, 120], [203, 228, 109, 0], [195, 154, 21, 47], [186, 40, 6, 28]];
function enhance(t) {
  if (t >= 243) { const v = Math.round((WARM - t) / (WARM - 243) * 185 + 12); return [v, v, v, 255]; }
  let i = 0; while (i < RAMP.length - 2 && t < RAMP[i + 1][0]) i++;
  const a = RAMP[i], b = RAMP[i + 1], f = Math.min(1, Math.max(0, (a[0] - t) / (a[0] - b[0])));
  return [1, 2, 3].map(n => a[n] + (b[n] - a[n]) * f).concat(255);
}

function nasaFigure(track) {
  if (track.date(track.end) < Date.UTC(2000, 1, 24)) return null;
  const days = []; for (let h = 0; h <= track.end; h += 6) { const d = track.date(h), k = d.toISOString().slice(0, 10); if (k >= "2000-02-24" && !days.some(q => q.k === k)) days.push({ k, h: Math.min(track.end, h + (13.5 - track.at(h).lon / 15 - d.getUTCHours() + 48) % 24) }); }
  if (!days.length) return null;
  const strongest = days.reduce((b, d, i) => (track.at(d.h).w ?? 0) > (track.at(days[b].h).w ?? 0) ? i : b, 0);
  let i = strongest;
  const img = el("img", { alt: "", width: 720, height: 720, loading: "lazy", style: { width: "100%", height: "100%" } }), when = el("b"), fail = el("p", { class: "note", hidden: true, style: { padding: "20px" } }, "This picture comes straight from NASA and could not be reached. It works on the public site when gibs.earthdata.nasa.gov is not blocked.");
  const box = el("div", { class: "ir" }, img, fail);
  const show = () => { const d = days[i], a = track.at(d.h), hx = 6 / Math.cos(a.lat * Math.PI / 180), q = nasaDay(new Date(d.k + "T12:00Z"), { w: a.lon - hx, e: a.lon + hx, s: a.lat - 6, n: a.lat + 6 }, 720, 720); fail.hidden = true; img.hidden = false; img.src = q.src; img.alt = `NASA true-color satellite picture, ${day(new Date(d.k))}`; when.textContent = day(new Date(d.k)); };
  img.addEventListener("error", () => { img.hidden = true; fail.hidden = false; });
  const slide = el("input", { type: "range", id: "nasa-day", min: 0, max: days.length - 1, value: i, "aria-label": "Day", oninput: e => { i = +e.target.value; show(); } });
  show();
  return el("figure", {}, box, el("div", { style: { "margin-top": "6px" } }, slide), el("figcaption", {}, when, el("br"), "What the eye would see, 12° across, once a day in the early afternoon. Black wedges are gaps between satellite passes.",
    el("span", { class: "credit" }, "MODIS on NASA's Aqua or Terra satellite, served live by NASA GIBS.")));
}

function aerialFigure(a) {
  const caption = el("figcaption", {}, el("b", {}, a.place), el("br"), a.text + " ", el("span", { class: "credit" }, `NOAA National Geodetic Survey, photographed ${day(new Date(a.date))}${a.before ? `; before: ${a.before.label}` : ""}. Public domain. `, el("a", { href: a.source }, "Original file")));
  if (!a.before) return el("figure", {}, el("img", { src: a.file, alt: `${a.place} from the air after the storm`, loading: "lazy", width: a.w, height: a.h, style: { width: "100%", height: "auto" } }), caption);
  const wipe = el("div", { class: "wipe" }, el("img", { src: a.before.file, alt: `${a.place} before the storm`, loading: "lazy", width: a.w, height: a.h }), el("img", { src: a.file, alt: `${a.place} after the storm`, loading: "lazy" }),
    el("b", {}, "Before"), el("b", {}, "After"), el("input", { type: "range", min: 0, max: 100, value: 50, step: 0.5, "aria-label": "Slide between before and after", oninput: e => wipe.style.setProperty("--at", e.target.value + "%") }));
  return el("figure", { class: "wide" }, wipe, caption);
}
