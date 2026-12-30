// Pieces of page that more than one page uses.

import { el, CLASS, CLASS_SHORT, CLASS_NAME, LIMITS, limits, unitName, on } from "./state.js";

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
