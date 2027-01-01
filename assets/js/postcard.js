// A figure as a PNG: its heading, the drawing, and where the numbers come from, on one card for a talk or a paper.
// Boxes, text, SVG and canvas are drawn one by one where they stand on the page, so what you save is what you see.

const KEEP = ["fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width", "stroke-dasharray", "stroke-linejoin", "opacity", "font-size", "font-weight", "font-family", "text-anchor", "paint-order"], HOME = "abidhasan17.github.io/Natural_Hazards";
let faces;
const fonts = () => faces ??= Promise.all([["Sofia Sans", "Sofia-Sans"], ["Sofia Sans Extra Condensed", "Sofia-Sans-Extra-Condensed"]].map(async ([name, file]) => {
  const blob = await (await fetch(`assets/fonts/${file}.woff2`)).blob(), data = await new Promise(go => { const r = new FileReader(); r.onload = () => go(r.result); r.readAsDataURL(blob); });
  return `@font-face{font-family:"${name}";font-weight:1 1000;src:url(${data})}`;
})).then(v => v.join(""));

/** An SVG drawing as an image. Styles come from the page's sheet, which an image does not see: they are written into the copy. */
async function picture(svg, box) {
  const copy = svg.cloneNode(true), a = [svg, ...svg.querySelectorAll("*")], b = [copy, ...copy.querySelectorAll("*")];
  a.forEach((n, i) => { const c = getComputedStyle(n); for (const k of KEEP) b[i].setAttribute(k, c.getPropertyValue(k)); b[i].removeAttribute("class"); b[i].removeAttribute("style"); });
  copy.setAttribute("width", box.width); copy.setAttribute("height", box.height); copy.setAttribute("style", "overflow:visible");
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style"); style.textContent = await fonts(); copy.prepend(style);
  const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy)); await img.decode(); return img;
}

export async function save(node, name) {
  await document.fonts.ready; const at = node.getBoundingClientRect(), pad = 34, foot = 58, W = at.width + 2 * pad, x0 = pad - at.left, y0 = pad - at.top, skip = n => n.closest("details, .keep, .quiet, .hush, input, [hidden]");
  let low = at.top; const things = [], walk = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeType === 1 && skip(n)) || (n.parentNode.closest("svg") && n.nodeType === 3) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let n = walk.currentNode; n; n = walk.nextNode()) {
    if (n.nodeType === 3) { if (n.data.trim()) { things.push(["text", n]); const r = document.createRange(); r.selectNodeContents(n); low = Math.max(low, r.getBoundingClientRect().bottom); } continue; }
    if (n.namespaceURI.endsWith("svg") && n.tagName !== "svg") continue; const box = n.getBoundingClientRect(); if (!box.width || !box.height) continue;
    if (n.tagName === "svg") { things.push(["svg", await picture(n, box), box]); low = Math.max(low, box.bottom); } else if (n.tagName === "CANVAS") { things.push(["canvas", n, box]); low = Math.max(low, box.bottom); }
    else if (n !== node) { const c = getComputedStyle(n).backgroundColor; if (c && !/, 0\)$|\/ 0\)$|^transparent$/.test(c)) { things.push(["box", c, box]); low = Math.max(low, box.bottom); } }
  }
  const H = low - at.top + 2 * pad + foot - 14, k = Math.max(2, Math.min(4, 1600 / W)), c = document.createElement("canvas"), g = c.getContext("2d"); c.width = Math.round(W * k); c.height = Math.round(H * k); g.scale(k, k); g.fillStyle = "#0c1b17"; g.fillRect(0, 0, W, H);
  for (const [kind, what, box] of things) {
    if (kind === "box") { g.fillStyle = what; g.fillRect(box.left + x0, box.top + y0, box.width, box.height); } else if (kind === "text") words(g, what, x0, y0); else g.drawImage(what, box.left + x0, box.top + y0, box.width, box.height);
  }
  const source = node.dataset.source ?? node.querySelector(".note")?.textContent ?? ""; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#8df5b5"; g.font = '700 15px "Sofia Sans"'; g.fillText("Natural Hazards Record", pad, H - 24); const w = g.measureText("Natural Hazards Record").width + 12;
  g.fillStyle = "#aabfaf"; g.font = '400 14px "Sofia Sans"'; g.fillText(HOME, pad + w, H - 24); const s = source.length > 90 ? "" : source, left = pad + w + g.measureText(HOME).width + 22; if (s && left + g.measureText(s).width < W - pad) { g.textAlign = "right"; g.fillText(s, W - pad, H - 24); }
  const blob = await new Promise(go => c.toBlob(go, "image/png")), link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name}.png` }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 8000); return blob;
}

/** Text word by word, each where the browser set it. */
function words(g, node, x0, y0) {
  const c = getComputedStyle(node.parentElement), r = document.createRange(), up = c.textTransform === "uppercase"; g.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; g.fillStyle = c.color; g.textAlign = "left"; g.textBaseline = "alphabetic"; const m = g.measureText("Hg");
  for (const w of node.data.matchAll(/\S+/g)) { r.setStart(node, w.index); r.setEnd(node, w.index + w[0].length); const b = r.getClientRects()[0]; if (b) g.fillText(up ? w[0].toUpperCase() : w[0], b.left + x0, b.top + y0 + (b.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); }
}
