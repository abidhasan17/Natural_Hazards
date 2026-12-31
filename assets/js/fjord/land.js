// The Geirangerfjord behind every page. Each hazard has its own view of it; between two views one flies through fog. The pointer is a
// cloud that throws its shadow on the land by day and lights it at night.
import { Living } from "./living.js";
import { Weather } from "./weather.js";
import { Pointer } from "./cloud.js";

export const VIEWS = ["hurricanes", "tornadoes", "winds", "floods", "winter", "fires", "quakes", "tsunamis", "eruptions"];
const still = matchMedia("(prefers-reduced-motion: reduce)"), box = document.getElementById("land"), root = document.documentElement, ramp = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
let scene = null, sky = null, cloud = null, canvas = null, gl = null, night = false, dark = 0, name = "hurricanes", goal = null, words = null, clock = 0, prev = 0, fog = 1, bolt = 0, next = 3, scale = 1, slow = 0.016, quick = 0, drawn = 0, sway = [0, 0], ready = false;
try { night = !!localStorage.getItem("fjord-night"); } catch { /* no storage: day */ }
dark = night ? 1 : 0;

const poster = n => { box.style.backgroundImage = `url(assets/fjord/${n}.jpg)`; };
export const isNight = () => night;
export function setNight(on) { night = on; root.classList.toggle("night", on); if (cloud) cloud.night = on; try { localStorage.setItem("fjord-night", on ? "1" : ""); } catch { /* fine without */ } if (still.matches) { dark = on ? 1 : 0; once(); } }
/** Show this view behind a normal page. */
export function show(n) { words = null; goal = n; if (!scene) { name = n; poster(n); } else if (still.matches) scene.get(n).then(() => { name = n; fog = 0; once(); }).catch(() => {}); root.classList.remove("front"); }
/** Front page: `where()` gives the place on the flight, 0 to 8; `list` the names as pictures of letters. */
export function fly(where, list) { words = { where, list, z: where() }; goal = null; root.classList.add("front"); if (!scene) { name = VIEWS[Math.round(words.z)]; poster(name); } else once(); }

/** Letters for a word that hangs over the water. */
export function letters(lines) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), S = 300, font = `900 ${S}px "Sofia Sans Extra Condensed"`; g.font = font; c.width = Math.ceil(Math.max(...lines.map(t => g.measureText(t).width)) + 20); c.height = Math.ceil(lines.length * S * 0.80 + 14);
  g.font = font; g.fillStyle = "#fff"; g.textAlign = "center"; lines.forEach((t, i) => g.fillText(t, c.width / 2, (i + 1) * S * 0.80 - S * 0.045)); return { canvas: c, ratio: c.width / c.height };
}
function texture(w) { if (w.t) return w.t; const t = w.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, w.canvas); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }

function size() { const k = scale * Math.min(1.75, devicePixelRatio || 1), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
/** Where the word stands: its feet in the water, `far` meters away, no wider than the screen shows. word: [to the side, width, distance, share under water]; phone: another distance for phones */
function place(w, v) { const p = v.word ?? [0, 0.6, 1100, 0.05], tall = innerWidth < 700, far = tall ? v.phone ?? p[2] : p[2], A = innerWidth / innerHeight, B = v.w / v.h, half = Math.tan(v.fov * Math.PI / 360) * (A > B ? 1 : A / B) * 0.955 * far, wide = 2 * half * (tall ? 0.90 : innerWidth < 1250 ? Math.min(p[1], 0.54) : p[1]); return [tall ? ((v.focus ?? 0.5) * 2 - 1) * half / 0.955 / (A > B ? 1 : A / B) : (p[0] - (innerWidth < 1250 ? 0.08 : 0)) * half, wide / w.ratio * (0.5 - p[3]), wide, far]; }

/** One picture. `dt`: seconds for everything that swings; `real`: seconds since the last one, for the fog, which must clear on slow machines too. */
function run(dt, real = dt) {
  clock += dt; scene.t += dt; dark += ((night ? 1 : 0) - dark) * Math.min(1, dt * 1.5); let push = 0, word = null, want = 0, hold = false;
  if (words) {
    const to = still.matches ? Math.round(words.where()) : words.where(); words.z += (to - words.z) * (still.matches ? 1 : Math.min(1, real * 3.4)); if (Math.abs(to - words.z) < 0.0005) words.z = to; const i = Math.round(words.z), f = words.z - i, n = VIEWS[i]; if (n !== name && scene.has(n)) name = n; if (name !== n) { hold = true; scene.get(n).catch(() => {}); } push = f * 170; want = ramp(0.13, 0.5, Math.abs(f)); if (hold) want = 1; const w = words.list[i]; if (!hold && w) word = { t: texture(w), ratio: w.ratio, on: (1 - ramp(0.10, 0.34, Math.abs(f))) * (1 - ramp(0.25, 0.8, fog)), at: place(w, scene.views[name]) };
    for (const j of [i + 1, i - 1]) if (VIEWS[j] && !scene.has(VIEWS[j]) && scene.has(n) && clock > 1.2) scene.get(VIEWS[j]).catch(() => {}); fog = words.z === to && !hold ? fog + (want - fog) * Math.min(1, real * 4) : Math.max(want, fog - real * 1.8);
  } else if (goal && goal !== name) { if (scene.has(goal)) { fog = Math.min(1, fog + real * 2.6); if (fog > 0.98) name = goal; } else scene.get(goal).catch(() => { goal = null; }); } else fog = Math.max(0, fog - real * 1.5);
  if (!scene.has(name)) { scene.get(name).catch(() => {}); return; }
  const v = scene.views[name], W = canvas.width, H = canvas.height, w = innerWidth, h = innerHeight, x = cloud ? cloud.cx : w * 0.6, y = cloud ? cloud.cy : h * 0.3; if (cloud) { cloud.step(dt); sway[0] += ((cloud.x / w - 0.5) * 9 - sway[0]) * Math.min(1, dt * 1.5); sway[1] += ((0.5 - cloud.y / h) * 5 - sway[1]) * Math.min(1, dt * 1.5); }
  if (night && !still.matches && clock > next) { bolt = 0.7; next = clock + 6 + Math.random() * 8; if (cloud) cloud.flash = 0.8; } bolt *= Math.exp(-dt * 5.2); sky.on *= Math.exp(-dt * 6.5); const fl = bolt * (0.75 + 0.25 * Math.sin(clock * 70)) * dark, at = [x / w * 2 - 1, 1 - y / h * 2]; scene.wind = (v.wind ?? 5) + 7 * dark + (cloud ? Math.min(6, Math.abs(cloud.vx) * 0.003) : 0);
  const thick = 1.3e-5 * (Math.exp(Math.pow(fog, 0.8) * 8.1) - 1); scene.draw({ name, W, H, night: dark, bolt: fl * 1.5, move: [sway[0] + Math.sin(clock * 0.09) * 2.5, sway[1], push], fog: thick, word, still: still.matches, cloud: [at[0], at[1], 0.19, cloud ? 0.62 * cloud.shown * (1 - dark) : 0], lamp: [0, 0, 5.5, dark * (cloud ? cloud.shown : 0) * 0.075 * (0.86 + 0.14 * Math.sin(clock * 2.3) * Math.sin(clock * 5.1))] });
  const falls = still.matches ? 0 : 1; sky.draw({ time: scene.t, rain: v.snow ? 0 : 0.28 * dark * falls, snow: (v.snow ?? 0) * (0.30 + 0.55 * dark) * (1 - 0.8 * fog) * falls, wind: scene.wind, wide: w / h, flash: fl, glow: dark, at }); cloud?.draw(); if (!ready) { ready = true; box.classList.add("on"); }
}
function frame(now) {
  if (!scene) return; requestAnimationFrame(frame); if (document.hidden || still.matches) { prev = now; return; } const busy = root.dataset.busy > 0 ? 66 : words ? 0 : 30, gap = prev ? (now - prev) / 1000 : 0.016; if (now - drawn < busy) return; drawn = now; const dt = Math.min(0.05, gap); prev = now; run(dt, Math.min(0.5, gap));
  if (clock < 2 || busy === 66) return; slow = slow * 0.94 + (words ? dt : Math.min(0.05, dt - 0.016)) * 0.06;              // on slow machines a coarser picture, on fast ones a finer one
  if (slow > 0.027 && scale > 0.5) { scale *= 0.84; slow = 0.016; quick = 0; size(); } else if (slow < 0.0185 && scale < 1 && (quick += dt) > 6) { scale = Math.min(1, scale * 1.12); quick = -8; size(); }
}
function once() { if (!scene) return; if (still.matches) { fog = 0; dark = night ? 1 : 0; const n = words ? VIEWS[Math.round(words.where())] : goal ?? name; scene.get(n).then(() => { name = n; run(0.0001); }).catch(() => {}); } }

/** Which set of pictures this screen needs. */
function kind() { const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 700; return phone && innerWidth < innerHeight ? "tall" : phone || navigator.connection?.saveData || Math.max(innerWidth, innerHeight * 16 / 9) * devicePixelRatio < 1400 ? "small" : ""; }
/** Without WebGL 2: still pictures, which follow the scrolling on the front page. */
function flat() { root.classList.add("flat"); box.classList.remove("on"); canvas?.remove(); poster(name); addEventListener("scroll", () => { if (words) poster(VIEWS[Math.round(words.where())]); }, { passive: true }); }
export async function start() {
  root.classList.toggle("night", night);
  try {
    canvas = document.createElement("canvas"); canvas.setAttribute("aria-hidden", "true"); gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" }); if (!gl) throw new Error("no WebGL 2"); const s = new Living(gl, "assets/fjord/", kind()); sky = new Weather(gl); size(); await Promise.all([s.about(), s.sea(), document.fonts.load("900 100px 'Sofia Sans Extra Condensed'").catch(() => {})]); await s.get(words ? VIEWS[Math.round(words.where())] : goal ?? name); scene = s; name = words ? VIEWS[Math.round(words.where())] : goal ?? name; box.append(canvas);
    if (!still.matches) { cloud = new Pointer({ size: 0.95, side: true, night, roam: false }); cloud.onstrike = (x, y) => { if (!night) return; bolt = 1; sky.strike(cloud.cx / innerWidth, cloud.cy / innerHeight + 0.01, x / innerWidth + (Math.random() - 0.5) * 0.05, Math.max(0.6, y / innerHeight + 0.1), innerWidth / innerHeight); }; root.classList.add("cloudy"); }
    let wait; addEventListener("resize", () => { clearTimeout(wait); wait = setTimeout(() => { size(); scene?.use(kind()); once(); }, 120); }); let stop = -1; addEventListener("scroll", () => { if (!still.matches || !words) return; const i = Math.round(words.where()); if (i !== stop) { stop = i; once(); } }, { passive: true }); canvas.addEventListener("webglcontextlost", () => { scene = null; flat(); });      // the graphics card gave up: on with the still picture
    once(); requestAnimationFrame(frame);
  } catch (err) { console.warn("The moving fjord is off:", err.message); flat(); }
}
