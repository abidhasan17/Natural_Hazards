// The Geirangerfjord behind every page. Each hazard has its own view of it; between two views one flies through fog. The pointer is a
// cloud that throws its shadow on the land by day and lights it at night.
// The page itself always comes first: the fjord takes only the power that is left over. See `pace` and `frame`.
import { painting } from "../state.js";

export const VIEWS = ["hurricanes", "tornadoes", "winds", "floods", "winter", "fires", "quakes", "tsunamis", "eruptions"];
const less = matchMedia("(prefers-reduced-motion: reduce)"), box = document.getElementById("land"), root = document.documentElement, ramp = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* fine without */ } }, kept = k => { try { return localStorage.getItem(k); } catch { return null; } };
let scene = null, sky = null, cloud = null, canvas = null, gl = null, night = !!kept("fjord-night"), held = !!kept("fjord-still") || Date.now() - (kept("fjord-slow") ?? 0) < 7 * 864e5, dark = night ? 1 : 0, name = "hurricanes", goal = null, words = null, clock = 0, fog = 1, bolt = 0, next = 3, sway = [0, 0], last = 0, drawn = 0, scrolled = -1e9, stirred = 0, running = false;

/** Research mode: no landscape at all. Nothing of it is loaded; the pages stand on a plain ground. Also by address: ?plain */
export const plain = !!kept("plain") || new URLSearchParams(location.search).has("plain"); if (plain) root.classList.add("plain");
export const setPlain = on => { keep("plain", on ? "1" : null); if (!on && location.search.includes("plain")) history.replaceState(null, "", location.pathname + location.hash); };
const poster = n => { if (!plain) box.style.backgroundImage = `url(assets/fjord/${n}.jpg)`; };
/** No motion: the system asks for less of it, someone pressed the switch, or the machine cannot do it smoothly. */
export const isStill = () => less.matches || held;
export const isNight = () => night;
export function setNight(on) { night = on; root.classList.toggle("night", on); if (cloud) { cloud.night = on; wake(); } keep("fjord-night", on ? "1" : null); if (isStill()) { dark = on ? 1 : 0; once(); } }
/** Hold the fjord still, or let it move again. */
export function setStill(on, remember = true) { held = on; if (remember) { keep("fjord-still", on ? "1" : null); if (!on) keep("fjord-slow", null); } bad = 0; root.classList.toggle("cloudy", !isStill() && !!cloud); if (cloud) cloud.canvas.hidden = isStill(); dispatchEvent(new Event("fjord-still")); if (isStill()) once(); else if (scene) { level = Math.max(level, 2); size(); go(); } }
/** Show this view behind a normal page. */
export function show(n) { if (plain) { root.classList.remove("front"); return; } words = null; goal = n; building = performance.now() + 2200; root.classList.remove("front"); if (!scene) { name = n; poster(n); } else if (isStill()) once(); }
/** Front page: `where()` gives the place on the flight, 0 to 8; `list` the names as pictures of letters. */
export function fly(where, list) { words = { where, list, z: where() }; goal = null; root.classList.add("front"); building = performance.now() + 500; if (!scene) { name = VIEWS[Math.round(words.z)]; poster(name); } else { size(); if (isStill()) once(); } }

/** Letters for a word that stands in the water. */
export function letters(lines) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), S = 300, font = `900 ${S}px "Sofia Sans Extra Condensed"`; g.font = font; c.width = Math.ceil(Math.max(...lines.map(t => g.measureText(t).width)) + 20); c.height = Math.ceil(lines.length * S * 0.80 + 14);
  g.font = font; g.fillStyle = "#fff"; g.textAlign = "center"; lines.forEach((t, i) => g.fillText(t, c.width / 2, (i + 1) * S * 0.80 - S * 0.045)); return { canvas: c, ratio: c.width / c.height };
}
function texture(w) { if (w.t) return w.t; const t = w.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, w.canvas); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }

// --- how much the machine can do --------------------------------------------------------------------------------------------------
// The fjord begins with one million pixels, gets more as long as every picture is on time for the screen, and fewer at once when one in
// five is late. What worked is remembered for the next visit. A machine that is too slow even for the least gets a still picture.
const PIXELS = [0.35e6, 0.5e6, 0.7e6, 1.0e6, 1.4e6, 1.9e6, 2.6e6, 3.7e6], known = parseInt(kept("fjord-pace") ?? "", 10);
let level = known >= 0 ? Math.min(known, 7) : 3, roof = known >= 0 ? Math.min(known + 1, 7) : 7, beat = 16.7, gaps = [], sum = 0, good = 0, bad = 0, building = 0;
function pace(gap, now) {
  if (gap > 900 || now < building) { gaps = []; sum = 0; return; }                                        // the window was away, or a page is being built: this says nothing about the graphics card
  gaps.push(gap); sum += gap; if (gaps.length < 6 || sum < (clock < 9 ? 420 : 900)) return; const g = gaps.sort((a, b) => a - b), at = q => g[Math.floor(q * (g.length - 1))], late = g.filter(v => v > beat * 1.4).length / g.length, middle = at(0.5); gaps = []; sum = 0;
  if (at(0.8) < beat * 0.75) beat = Math.max(4, middle);                                                  // a faster screen than 60 pictures a second
  if (late > 0.2) {
    good = 0; if (level > 0) { level = Math.max(0, level - (middle > beat * 3 ? 2 : 1)); roof = level; size(); keep("fjord-pace", level); }
    else if (at(0.9) - at(0.1) < 4 && middle < 36 && beat < 25) { beat = middle; roof = 7; }              // steady 30 a second: the browser saves power; that leaves time for more pixels
    else if (middle > 42 && ++bad > 2) { keep("fjord-slow", Date.now()); setStill(true, false); }
  } else if (late < 0.06) { bad = 0; if (++good >= (clock < 9 ? 1 : 4) && level < roof) { level++; good = 0; size(); keep("fjord-pace", level); } }
}
function size() { if (!canvas) return; const w = innerWidth, h = innerHeight, most = isStill() ? 1.9e6 : words ? PIXELS[level] : Math.min(1.2e6, PIXELS[level] * 0.7), k = Math.min(1.75, devicePixelRatio || 1, Math.sqrt(most / (w * h))), W = Math.round(w * k), H = Math.round(h * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; drawn = 0; } }

/** Where the word stands: its feet in the water, `far` meters away, no wider than the screen shows. word: [to the side, width, distance, share under water]; phone: another distance for phones */
function place(w, v) { const p = v.word ?? [0, 0.6, 1100, 0.05], tall = innerWidth < 700, far = tall ? v.phone ?? p[2] : p[2], A = innerWidth / innerHeight, B = v.w / v.h, half = Math.tan(v.fov * Math.PI / 360) * (A > B ? 1 : A / B) * 0.955 * far, wide = 2 * half * (tall ? 0.90 : innerWidth < 1250 ? Math.min(p[1], 0.54) : p[1]); return [tall ? ((v.focus ?? 0.5) * 2 - 1) * half / 0.955 / (A > B ? 1 : A / B) : (p[0] - (innerWidth < 1250 ? 0.08 : 0)) * half, wide / w.ratio * (0.5 - p[3]), wide, far]; }

/** One picture. `dt`: seconds for everything that swings; `real`: seconds since the last one, for flight and fog, which must get on with it on slow machines too. */
function run(dt, real = dt) {
  const calm = isStill(); clock += dt; scene.t += dt; dark += ((night ? 1 : 0) - dark) * (calm ? 1 : Math.min(1, real * 1.5)); let push = 0, word = null, want = 0, hold = false;
  if (words) {
    const to = calm ? Math.round(words.where()) : words.where(); words.z += (to - words.z) * (calm ? 1 : Math.min(1, real * 3.4)); if (Math.abs(to - words.z) < 0.0005) words.z = to; const i = Math.round(words.z), f = words.z - i, n = VIEWS[i]; if (n !== name && scene.has(n)) name = n; if (name !== n) { hold = true; scene.get(n).catch(() => {}); } push = f * 170; want = ramp(0.13, 0.5, Math.abs(f)); if (hold) want = 1; const w = words.list[i]; if (!hold && w) word = { t: texture(w), ratio: w.ratio, on: (1 - ramp(0.10, 0.34, Math.abs(f))) * (1 - ramp(0.25, 0.8, calm ? 0 : fog)), at: place(w, scene.views[name]) };
    for (const j of [i + 1, i - 1]) if (!calm && VIEWS[j] && !scene.has(VIEWS[j]) && scene.has(n) && clock > 1.2) scene.get(VIEWS[j]).catch(() => {}); fog = words.z === to && !hold ? fog + (want - fog) * Math.min(1, real * 4) : Math.max(want, fog - real * 1.8);
  } else if (goal && goal !== name) { if (scene.has(goal)) { fog = Math.min(1, fog + real * 2.6); if (fog > 0.98 || calm) name = goal; } else scene.get(goal).catch(() => { goal = null; }); } else fog = Math.max(0, fog - real * 1.5);
  if (!scene.has(name)) { scene.get(name).catch(() => {}); return; } if (calm) fog = 0;
  const v = scene.views[name], W = canvas.width, H = canvas.height, w = innerWidth, h = innerHeight, x = cloud ? cloud.cx : w * 0.6, y = cloud ? cloud.cy : h * 0.3; if (cloud && words) { sway[0] += ((cloud.x / w - 0.5) * 9 - sway[0]) * Math.min(1, dt * 1.5); sway[1] += ((0.5 - cloud.y / h) * 5 - sway[1]) * Math.min(1, dt * 1.5); }
  if (night && !calm && clock > next) { bolt = 0.7; next = clock + 6 + Math.random() * 8; if (cloud) { cloud.flash = 0.8; wake(); } } bolt *= Math.exp(-real * 5.2); sky.on *= Math.exp(-real * 6.5); const fl = calm ? 0 : bolt * (0.75 + 0.25 * Math.sin(clock * 70)) * dark, at = [x / w * 2 - 1, 1 - y / h * 2], shown = cloud && !calm ? cloud.shown : 0; scene.wind = (v.wind ?? 5) + 7 * dark + (cloud && words ? Math.min(6, Math.abs(cloud.vx) * 0.003) : 0);
  const thick = 1.3e-5 * (Math.exp(Math.pow(fog, 0.8) * 8.1) - 1); scene.draw({ name, W, H, night: dark, bolt: fl * 1.5, move: words && !calm ? [sway[0] + Math.sin(clock * 0.09) * 2.5, sway[1], push] : [0, 0, 0], fog: thick, word, still: calm, cloud: [at[0], at[1], 0.19, 0.62 * shown * (1 - dark)], lamp: [0, 0, 5.5, dark * shown * 0.075 * (0.86 + 0.14 * Math.sin(clock * 2.3) * Math.sin(clock * 5.1))] });
  const falls = calm ? 0 : 1; sky.draw({ time: scene.t, rain: v.snow ? 0 : 0.28 * dark * falls, snow: (v.snow ?? 0) * (0.30 + 0.55 * dark) * (1 - 0.8 * fog) * falls, wind: scene.wind, wide: w / h, flash: fl, glow: dark, at }); box.classList.add("on");
}

/**
 * The clock of the fjord. On the front page it is what one came to see, and runs with the screen. Behind a page of data it runs at 24
 * pictures a second, and rests while the page scrolls, while a map or a simulation moves, and when its part of the page is out of sight.
 */
function frame(now) {
  if (!scene || document.hidden || isStill()) { running = false; return; } requestAnimationFrame(frame); const gap = last ? now - last : 16; last = now; const change = !words && (goal !== name && goal || fog > 0.01);
  if (!words) { if (!change && (scrollY > innerHeight * 0.9 || now - scrolled < 200 || now - painting.at < 150)) { gaps = []; sum = 0; return; } if (now - drawn < (change ? 15 : 40)) { if (!change) pace(gap, now); return; } } else if (now - stirred > 45000 && now - drawn < 30) return;      // nobody is there: half as often
  const since = drawn ? now - drawn : 16; drawn = now; run(Math.min(0.05, since / 1000), Math.min(0.5, since / 1000)); pace(gap, now);
}
function go() { if (running || !scene) return; running = true; last = drawn = 0; requestAnimationFrame(frame); }
function once() { if (!scene) return; size(); const n = words ? VIEWS[Math.round(words.where())] : goal ?? name; scene.get(n).then(() => { name = n; if (isStill()) run(0.0001); }).catch(() => {}); }

// --- the clock of the cloud: its own, so that it never waits for the fjord; it sleeps when it has come to rest --------------------------
let asleep = true, before = 0;
function wake() { stirred = performance.now(); if (!asleep || !cloud || isStill()) return; asleep = false; before = 0; requestAnimationFrame(drift); }
function drift(now) { if (!cloud || isStill()) { asleep = true; return; } const dt = before ? Math.min(0.05, (now - before) / 1000) : 0.016; before = now; cloud.step(dt); cloud.draw(); if (cloud.lively || now - stirred < 1200) requestAnimationFrame(drift); else if (words && cloud.on) setTimeout(() => requestAnimationFrame(drift), 70); else asleep = true; }

/** Which set of pictures this screen needs. */
function kind() { const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 700; return phone && innerWidth < innerHeight ? "tall" : phone || known >= 0 && known < 3 || navigator.connection?.saveData || Math.max(innerWidth, innerHeight * 16 / 9) * devicePixelRatio < 1400 ? "small" : ""; }
/** Without WebGL 2: still pictures, which follow the scrolling on the front page. */
function flat() { root.classList.add("flat"); root.classList.remove("cloudy"); box.classList.remove("on"); canvas?.remove(); cloud?.canvas.remove(); cloud = null; poster(name); addEventListener("scroll", () => { if (words) poster(VIEWS[Math.round(words.where())]); }, { passive: true }); }
export async function start() {
  if (plain) return;
  root.classList.toggle("night", night);
  try {
    const [{ Living }, { Weather }, { Pointer }] = await Promise.all([import("./living.js"), import("./weather.js"), import("./cloud.js")]);
    // Without hardware acceleration the browser would paint everything on the processor: a still picture then. (fjord-soft lifts this, for tests on machines without a graphics card.)
    canvas = document.createElement("canvas"); canvas.setAttribute("aria-hidden", "true"); gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !kept("fjord-soft") }); const info = gl?.getExtension("WEBGL_debug_renderer_info"), card = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : ""; if (!gl || /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i.test(card) && !kept("fjord-soft")) throw new Error("no graphics card that helps");
    const s = new Living(gl, "assets/fjord/", kind()); sky = new Weather(gl); await Promise.all([s.about(), s.sea(), s.ready(), document.fonts.load("900 100px 'Sofia Sans Extra Condensed'").catch(() => {})]); await s.get(words ? VIEWS[Math.round(words.where())] : goal ?? name); scene = s; name = words ? VIEWS[Math.round(words.where())] : goal ?? name; size(); box.append(canvas); sky.ready().catch(() => {});
    if (matchMedia("(hover: hover)").matches || !isStill()) { const c = new Pointer({ size: 0.95, side: true, night, roam: false }); await c.layer.ready(); cloud = c; c.onstir = wake; c.onstrike = (x, y) => { wake(); if (!night) return; bolt = 1; sky.strike(c.cx / innerWidth, c.cy / innerHeight + 0.01, x / innerWidth + (Math.random() - 0.5) * 0.05, Math.max(0.6, y / innerHeight + 0.1), innerWidth / innerHeight); }; c.canvas.hidden = isStill(); root.classList.toggle("cloudy", !isStill()); }
    let wait, stop = -1; addEventListener("resize", () => { clearTimeout(wait); wait = setTimeout(() => { scene?.use(kind()); size(); if (isStill()) once(); }, 120); });
    addEventListener("scroll", () => { scrolled = stirred = performance.now(); if (isStill() && words) { const i = Math.round(words.where()); if (i !== stop) { stop = i; once(); } } }, { passive: true }); addEventListener("keydown", () => { stirred = performance.now(); }, { passive: true }); document.addEventListener("visibilitychange", go); less.addEventListener("change", () => setStill(held, false));
    canvas.addEventListener("webglcontextlost", () => { scene = null; flat(); });      // the graphics card gave up: on with the still picture
    if (isStill()) once(); else go();
  } catch (err) { console.warn("The moving fjord is off:", err.message); scene = null; flat(); }
}
