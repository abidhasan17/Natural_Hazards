// Pieces of page that more than one page uses.

import { el, CLASS, CLASS_SHORT, CLASS_NAME, LIMITS, limits, unitName, on, EF_LIMITS, EF_WORD, efToken, efTop, windMph } from "./state.js";

/** The Saffir-Simpson scale as a bar: classes in the cells, lower limits on the joints. */
export function scaleKey() {
  const cells = CLASS.map((c, i) => el("span", { class: "cell", title: CLASS_NAME[i], style: { background: `var(--${c})`, color: LIGHT_TEXT[i] } }, CLASS_SHORT[i]));
  const marks = LIMITS.map((_, i) => el("span", { style: { left: `${(i + 1) / CLASS.length * 100}%` } }));
  const bar = el("div", { class: "scalebar", role: "img" }, el("div", {}, cells), el("div", { class: "marks" }, marks));
  const fill = () => {
    const lim = limits();
    marks.forEach((m, i) => { m.textContent = lim[i] + (i === LIMITS.length - 1 ? " " + unitName() : ""); });
    bar.setAttribute("aria-label", "Color key, 1-minute wind. " + CLASS_NAME.map((n, i) => i ? `${n} from ${lim[i - 1]} ${unitName()}` : n).join(", "));
  };
  fill(); on(window, "unit", fill);
  return bar;
}
/** The Enhanced Fujita scale the same way. Below its first class there is no rating; "?" is a tornado nobody could rate, which Canada does not have. */
export function efKey(open = true) {
  const cells = [-1, 0, 1, 2, 3, 4, 5].slice(open ? 0 : 1).map(r => el("span", { class: "cell", title: r < 0 ? "Not rated: it hit nothing that shows its strength" : `EF${r}, ${EF_WORD[r]}`, style: { background: `var(--${efToken(r)})`, color: LIGHT_TEXT[r + 1] } }, r < 0 ? "?" : `EF${r}`));
  const marks = EF_LIMITS.map((_, i) => el("span", { style: { left: `${open ? (i + 1) / 7 * 100 : i / 6 * 100}%` } })), bar = el("div", { class: "scalebar ef", role: "img" }, el("div", {}, cells), el("div", { class: "marks" }, marks));
  const fill = () => {
    marks.forEach((m, i) => { m.textContent = i === 5 ? `${windMph(efTop(), true)}+ ${unitName()}` : windMph(EF_LIMITS[i], true); });     // EF5 is "over 200 mph"
    bar.setAttribute("aria-label", `Color key, 3-second gust estimated from damage. ${EF_LIMITS.map((v, r) => r === 5 ? `EF5 from ${windMph(efTop())}` : `EF${r} from ${windMph(v)}`).join(", ")}`);
  };
  fill(); on(window, "unit", fill);
  return bar;
}
/** Radio buttons in one ruled strip. choices: [[value, label], ...]. */
export function cells(name, legend, choices, picked, change) {
  return el("fieldset", { class: "cells" }, el("legend", { class: "hush" }, legend), choices.map(([v, t]) => el("label", {},
    el("input", { type: "radio", name, id: `${name}-${v}`, value: v, checked: v === picked, onchange: () => change(v) }), el("span", {}, t))));
}
/** One box of the ruled strip of figures. */
export const figure = (dt, dd, note) => dd == null ? null : el("div", {}, el("dt", {}, dt), el("dd", {}, dd), note && el("dd", {}, note));

/** Text on each class color, dark or light, whichever reads better. */
export const LIGHT_TEXT = ["#15181b", "#fff", "#15181b", "#15181b", "#fff", "#fff", "light-dark(#fff, #15181b)"];

/** Small satellite picture from the season's contact sheet. Blank square when there is none. */
export function thumb(images, s, size) {
  const sheet = images.sat?.[s.season], i = sheet ? sheet.sids.indexOf(s.sid) : -1;
  const box = el("div", { class: "shot", "aria-hidden": "true", style: { width: size + "px", height: size + "px" } });
  if (i >= 0) {
    const col = i % sheet.cols, row = Math.floor(i / sheet.cols);
    Object.assign(box.style, { backgroundImage: `url(${sheet.file})`, backgroundSize: `${sheet.cols * size}px auto`, backgroundPosition: `${-col * size}px ${-row * size}px` });
  }
  return box;
}

/** Offer text as a file, or copy it where downloads are blocked. */
export function giveFile(name, text, button) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = el("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  navigator.clipboard?.writeText(text).then(() => {
    const was = button.textContent; button.textContent = "Saved, and copied"; setTimeout(() => button.textContent = was, 2200);
  }).catch(() => {});
}
