// A round piece of land in three dimensions: relief, water lying or running on it, trees and houses,
// sparks or flakes in the air, and smoke, ash or snow as a mist. The labs fill the arrays; this draws.
//
// n by n points span the square around the disc, row by row, y growing. Heights in meters; `lift`
// makes them taller than life. x to the right of the map, y up it, the middle is 0, 0.

import { Painter, HEAD, VIEW, HASH, FLAT_V, SUN, TAU, sin, cos, min, max, floor, sqrt, seeded, half, meshes } from "./gl.js";

const LAND_V = HEAD + VIEW + `in vec2 at; uniform sampler2D H; uniform vec4 dims; out vec3 P; void main() { float h = textureLod(H, at * .5 * (1. - 1. / dims.z) + .5, 0.).r; P = vec3(at * dims.x, h * dims.y); gl_Position = put(P); }`;
const SKIN = `uniform sampler2D H, map, stain; uniform vec4 dims; uniform vec3 sun, dark, brown, line_; uniform float every;
vec2 uvh(vec2 p) { return p / dims.x * .5 * (1. - 1. / dims.z) + .5; }
vec3 slope(vec2 p, int k) { float e = 2.2 * dims.x / dims.z; vec4 a = texture(H, uvh(p + vec2(e, 0))), b = texture(H, uvh(p - vec2(e, 0))), c = texture(H, uvh(p + vec2(0, e))), d = texture(H, uvh(p - vec2(0, e))); vec2 g = k == 0 ? vec2(a.r - b.r, c.r - d.r) : vec2(a.g - b.g, c.g - d.g); return normalize(vec3(-g * dims.y / (2. * e), 1.)); }
`;
const LAND_F = HEAD + VIEW + HASH + SKIN + `in vec3 P; out vec4 o; uniform vec3 glow; uniform float shake;
void main() {
  float r = length(P.xy); if (r > dims.x) discard; vec3 n = slope(P.xy, 0), c = texture(map, P.xy / dims.x * .5 + .5).rgb; float d = vn(P.xy / dims.x * 90.) * .6 + vn(P.xy / dims.x * 210.) * .4; c *= .93 + .14 * d; vec4 s = texture(stain, uvh(P.xy)); c = mix(c, s.rgb * (.92 + .16 * d), s.a);
  if (every > 0.) { float h = P.z / dims.y / every, w = fwidth(h); c = mix(c, line_, .3 * (1. - smoothstep(0., 1.4, abs(fract(h - .5) - .5) / max(w, 1e-5))) * (1. - smoothstep(.25, .6, w)) * (1. - s.a)); }
  float lit = .6 + .5 * max(0., dot(n, sun)); c *= lit; float hot = texture(H, uvh(P.xy)).a; if (hot > .02) { vec3 g = mix(glow, vec3(1., .93, .62), smoothstep(.55, 1., hot)); float crust = vn(P.xy / dims.x * 120.) * .55 + vn(P.xy / dims.x * 300.) * .45; c = mix(c, g, clamp(hot * 1.55 - crust * (1.5 - .75 * hot), 0., 1.)); }
  c = mix(c, dark, .35 * smoothstep(.992, 1., r / dims.x)); o = vec4(c, 1.);
}`;
const RIM_V = HEAD + VIEW + `in vec3 at; uniform sampler2D H; uniform vec4 dims; uniform float wet; out vec3 P; out vec2 e; void main() { vec4 h = textureLod(H, at.xy * .5 * (1. - 1. / dims.z) + .5, 0.); float lo = wet > .5 ? h.r * dims.y : -dims.w, hi = wet > .5 ? max(h.r, h.g) * dims.y : h.r * dims.y; P = vec3(at.xy * dims.x, mix(lo, hi, at.z)); e = vec2(at.z, (h.g - h.r)); gl_Position = put(P); }`;
const RIM_F = HEAD + `in vec3 P; in vec2 e; out vec4 o; uniform vec3 dark, brown, sea; uniform vec4 dims; uniform float wet; void main() { if (wet > .5) { if (e.y < .002) discard; o = vec4(mix(mix(sea, dark, .25), sea, e.x) , 1.) * .8; return; } float t = fract(P.z / (dims.x * .055) * 4.); vec3 c = mix(brown, dark, .28 + .32 * (1. - e.x) + .1 * smoothstep(.46, .5, t) * smoothstep(.54, .5, t)); o = vec4(c, 1.); }`;
const SEA_V = HEAD + VIEW + `in vec2 at; uniform sampler2D H; uniform vec4 dims; out vec3 P; void main() { vec4 h = textureLod(H, at * .5 * (1. - 1. / dims.z) + .5, 0.); P = vec3(at * dims.x, h.g * dims.y); gl_Position = put(P); }`;
const SEA_F = HEAD + VIEW + HASH + SKIN + `in vec3 P; out vec4 o; uniform vec3 sea, foam; uniform vec4 look; uniform vec2 tide; // look: time, depth where it turns opaque, clearness, size of the ripples; tide: the calm level, and how far above or below it the color changes
void main() {
  float r = length(P.xy); if (r > dims.x) discard; vec4 h = texture(H, uvh(P.xy)); float d = h.g - h.r; if (d < .004 * look.y) discard; vec3 n = slope(P.xy, 1); vec2 q = P.xy / look.w; float t = look.x;
  n.xy += .05 * vec2(sin(q.x * 1.7 + q.y * .6 + t * 1.6 + 2. * vn(q * .23)), sin(q.y * 1.9 - q.x * .5 - t * 1.3 + 2. * vn(q * .31 + 4.))) * smoothstep(0., .6, d / look.y); n = normalize(n);
  vec3 v = normalize(eye - P), c = mix(sea, dark, .1 + .3 * smoothstep(0., 2.5, d / look.y)); c *= .72 + .42 * max(0., dot(n, sun)); float shine = pow(max(0., dot(reflect(-sun, n), v)), 40.); c += .35 * shine;
  float f = clamp(h.b, 0., 1.) * (.45 + .75 * vn(q * 1.7 + vec2(t * .7, -t * .5))); if (tide.y > 0.) { float e = clamp((h.g - tide.x) / tide.y, -1., 1.); c = mix(c, e > 0. ? foam : dark, .34 * abs(e)); } c = mix(c, foam, clamp(f, 0., .95)); float edge = 1. - smoothstep(0., .22, d / look.y); c = mix(c, foam, .45 * edge); float a = mix(.5, .95, smoothstep(0., look.z, d / look.y)); a = max(a, clamp(f, 0., .95)); o = vec4(c, 1.) * a;
}`;
const THING_V = HEAD + VIEW + `in vec3 at; in vec3 up; in float part; in vec4 spot; in vec4 how; in vec4 dye; uniform float what, rim, lift; out vec3 C; uniform vec3 sun, wood, dark, brown, land, paper, roofs[4];
void main() {                                                                        // spot: x, y, size, seed; how: 0..1 fallen or burnt, which way, kind, height of the ground; dye: color and how much of it
  if (abs(how.z - what) > .1 || length(spot.xy) > rim * .985 || spot.z <= 0.) { gl_Position = vec4(2, 2, 2, 1); return; }
  float s = spot.z, f = how.x, a = spot.w * 6.2832; vec3 p = at, n = up, c;
  if (what < 1.5) { p *= vec3(s * .3, s * .3, s); if (part > .5) c = mix(dark, brown, .5); else c = mix(wood, dark, .1 + .5 * fract(spot.w * 7.)); }
  else if (what < 2.5) { p *= vec3(s * 1.25, s, s * .85); if (part > 1.5) { p.z *= 1. - f; c = roofs[int(fract(spot.w * 13.) * 3.99)]; if (f > .33) p = vec3(0, 0, -5.); } else { p.z *= 1. - .82 * smoothstep(.4, 1., f); c = mix(paper, land, .35 * fract(spot.w * 5.)); c = mix(c, brown, .5 * smoothstep(.4, 1., f)); } a = floor(spot.w * 4.) * 1.5708; }
  else if (what < 3.5) { p = vec3(at.x * s, at.y * max(s * .03, 1.), (at.z + .5) * spot.w); a = how.y; c = mix(brown, dark, .2); }
  else { float z = at.z + .5, lean = how.y * z * z; p = vec3(at.x * s, at.y * s, z * spot.w) + vec3(cos(f), sin(f), 0.) * lean; a = 0.; c = mix(paper, land, .3); c = mix(c, dark, .22 * step(.5, fract(z * spot.w / s * 3.))); }   // a tower: how.x is the way it leans, how.y how far
  float ca = cos(a), sa = sin(a); p.xy = mat2(ca, sa, -sa, ca) * p.xy; n.xy = mat2(ca, sa, -sa, ca) * n.xy;
  if (what < 1.5 && f > 0.) { vec3 d = vec3(cos(how.y), sin(how.y), 0.); float t = f * 1.5, along = dot(p, d); p += d * (p.z * sin(t) + along * (cos(t) - 1.)) + vec3(0, 0, p.z * (cos(t) - 1.) - along * sin(t)); p.z = max(p.z, .2); }
  else if (what > 1.5 && what < 2.5) p.x += p.z * how.y * .35;                        // a house that sways: how.y is how far
  c = mix(c, dye.rgb, dye.a); C = c * (.62 + .46 * max(0., dot(normalize(n), sun))); gl_Position = put(vec3(spot.xy, how.w * lift) + p);
}`;
const THING_F = HEAD + `in vec3 C; out vec4 o; void main() { o = vec4(C, 1.); }`;
const SPARK_V = HEAD + VIEW + `in vec4 at; in vec4 dye; uniform float tallpx, rim; out vec4 C; void main() { gl_Position = put(at.xyz); C = dye; float px = at.w / gl_Position.w * tallpx; if (length(at.xy) > rim) px = 0.; if (px < 1.5) { C.a *= px / 1.5; px = 1.5; } gl_PointSize = min(px, 60.); }`;
const SPARK_F = HEAD + `in vec4 C; out vec4 o; void main() { float d = length(gl_PointCoord * 2. - 1.); float a = C.a * smoothstep(1., .55, d); o = vec4(C.rgb, 1.) * a; }`;
// the mist: a coarse grid of how much is in the air, made ragged by noise that drifts with the wind
const MIST_F = HEAD + VIEW + `in vec2 q; out vec4 o; uniform sampler2D deep; uniform sampler3D N, fog; uniform vec4 dims, air; uniform vec3 sun, soil, shut, glow, drift; uniform float grain, thick, grainy; uniform int steps; // air: height of the box, time, size of the puffs, how ragged
vec2 mist(vec3 p) { vec3 u = vec3(p.xy / dims.x * .5 + .5, p.z / air.x); vec2 f = texture(fog, u).rg; if (f.r < .002) return vec2(0.); vec3 w = (p - drift * air.y) / air.z; float n = texture(N, w * .31).r * .62 + texture(N, w.zxy * .83 + .3).g * .38; return vec2(f.r * mix(1., 2.2 * smoothstep(.28, .8, n), air.w), f.g); }
void main() {
  vec3 v = ez + q.x * ex + q.y * ey; float a = dot(v.xy, v.xy), b = dot(eye.xy, v.xy), R = dims.x, c = dot(eye.xy, eye.xy) - R * R, h = b * b - a * c; o = vec4(0); if (h <= 0.) return; h = sqrt(h); float s0 = max((-b - h) / a, clip.x), s1 = (-b + h) / a, za = -eye.z / v.z, zb = (air.x - eye.z) / v.z; s0 = max(s0, min(za, zb)); s1 = min(s1, max(za, zb));
  float z = texture(deep, q * .5 + .5).r * 2. - 1.; s1 = min(s1, 2. * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x))); if (s1 <= s0) return; float ds = (s1 - s0) / float(steps), len = length(v), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + grain), T = 1.; vec3 C = vec3(0);
  for (int i = 0; i < steps; i++) { vec3 p = eye + v * (s0 + (float(i) + j) * ds); vec2 m = mist(p); float k = m.x * thick; if (k * ds * len < .002) continue; float e = mist(p + sun * air.z * .7).x, light = clamp(.55 + .8 * (m.x - e), 0., 1.); vec3 col = mix(shut, soil, light); col = mix(col, glow, clamp(m.y * 1.4, 0., .92)); float al = 1. - exp(-k * ds * len); C += T * al * col; T *= 1. - al; if (T < .02) break; }
  o = vec4(C, 1. - T);
}`;

export class World extends Painter {
  /** n: points across; R: radius of the disc, m; lift: how many times too tall; up: height of what stands over it, m as drawn; things: how many at most; fog: [nx, ny, nz] of the mist or nothing. */
  constructor(canvas, gl, { n = 129, R = 1000, lift = 1, up = 300, things = 3000, sparks = 0, fog = null, map = 1024 }) {
    super(canvas, gl); Object.assign(this, { n, R, lift, up, most: things, sparksMost: sparks, fogSize: fog, mapSize: map, tilt: .45, every: 0, look: [1, .5, 8], air: { top: up, puff: R * .2, ragged: .9, thick: 1 / R, wind: [0, 0, 0] } });
    this.land = new Float32Array(n * n); this.level = new Float32Array(n * n).fill(-1e4); this.foam = new Float32Array(n * n); this.hot = new Float32Array(n * n); this.stain = new Uint8Array(n * n * 4); this.things = []; this.pts = { at: new Float32Array(sparks * 4), dye: new Float32Array(sparks * 4), n: 0 }; if (fog) this.fog = new Uint8Array(fog[0] * fog[1] * fog[2] * 2); this.build();
  }
  build() {
    const { gl, n } = this; this.common(seeded(9)); this.P = { land: this.program(LAND_V, LAND_F), rim: this.program(RIM_V, RIM_F), sea: this.program(SEA_V, SEA_F), thing: this.program(THING_V, THING_F), spark: this.sparksMost && this.program(SPARK_V, SPARK_F), mist: this.fogSize && this.program(FLAT_V, MIST_F) };
    const at = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6); let k = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { at[2 * (j * n + i)] = 2 * i / (n - 1) - 1; at[2 * (j * n + i) + 1] = 2 * j / (n - 1) - 1; if (i < n - 1 && j < n - 1) { const a = j * n + i; for (const v of [a, a + 1, a + n + 1, a, a + n + 1, a + n]) idx[k++] = v; } }
    this.count = k; const b = this.buffer(at), e = gl.createBuffer(); this.vGrid = {}; for (const p of ["land", "sea"]) { this.vGrid[p] = this.vao(this.P[p], [["at", b, 2, 2, 0]]); gl.bindVertexArray(this.vGrid[p]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); if (p === "land") gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null); }
    const rim = [], m = 240; for (let i = 0; i <= m; i++) { const a = TAU * i / m; rim.push(cos(a), sin(a), 0, cos(a), sin(a), 1); } this.rimN = rim.length / 3; this.vRim = this.vao(this.P.rim, [["at", this.buffer(new Float32Array(rim)), 3, 3, 0]]);
    this.spots = new Float32Array(this.most * 4); this.hows = new Float32Array(this.most * 4); this.dyes = new Float32Array(this.most * 4); [this.bSpot, this.bHow, this.bDye] = [this.spots, this.hows, this.dyes].map(d => this.buffer(d, gl.DYNAMIC_DRAW)); const M = meshes(); this.meshes = {}; for (const m of ["tree", "house", "bit"]) { const v = this.buffer(new Float32Array(M[m])); this.meshes[m] = { n: M[m].length / 7, v: this.vao(this.P.thing, [["at", v, 3, 7, 0], ["up", v, 3, 7, 3], ["part", v, 1, 7, 6], ["spot", this.bSpot, 4, 4, 0, 1], ["how", this.bHow, 4, 4, 0, 1], ["dye", this.bDye, 4, 4, 0, 1]]) }; }
    if (this.sparksMost) { this.bAt = this.buffer(this.pts.at, gl.DYNAMIC_DRAW); this.bPt = this.buffer(this.pts.dye, gl.DYNAMIC_DRAW); this.vSpark = this.vao(this.P.spark, [["at", this.bAt, 4, 4, 0], ["dye", this.bPt, 4, 4, 0]]); }
    this.tH = this.tex(gl.LINEAR); this.tMap = this.tex(gl.LINEAR); this.tStain = this.tex(gl.LINEAR); if (this.fogSize) this.tFog = this.tex3(gl.CLAMP_TO_EDGE); this.H16 = new Uint16Array(n * n * 4); if (this.brush) this.paint(this.brush);
  }
  /** Draw the map of the land once. f(g, x, y, k, C): 2D context, functions from meters to its pixels, pixels per meter, colors as [r, g, b] by name with css(name or color, alpha). */
  paint(f) {
    this.brush = f; const S = this.mapSize, c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d"), k = S / 2 / this.R, C = this.colors(); C.css = (v, a = 1) => { const q = typeof v === "string" ? C[v] : v; return `rgba(${q.map(x => Math.round(255 * x)).join(",")},${a})`; };
    f(g, x => S / 2 + x * k, y => S / 2 + y * k, k, C); const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, this.tMap); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, g.getImageData(0, 0, S, S).data); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.themed = C.night;
  }
  /** Height of a grid, or of the land, at a place. */
  height(x, y, F = this.land) { const { n, R } = this, u = min(n - 1.001, max(0, (x / R + 1) / 2 * (n - 1))), v = min(n - 1.001, max(0, (y / R + 1) / 2 * (n - 1))), i = floor(u), j = floor(v), a = u - i, b = v - j, k = j * n + i; return (F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + n] * (1 - a) + F[k + n + 1] * a) * b; }
  /** The place on the land under a point of the picture, or null. */
  pick(px, py) {
    if (!this.cam) return null; const e = this.cam.eye, d = this.ray(px, py), { R, lift } = this; let a = 0, was = null; const far = this.cam.clip[1];
    for (let i = 0; i <= 260; i++) { const s = far * i / 260, x = e[0] + d[0] * s, y = e[1] + d[1] * s, z = e[2] + d[2] * s; if (Math.hypot(x, y) < R && z < this.height(x, y) * lift) { let lo = was ?? s, hi = s; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2, X = e[0] + d[0] * m, Y = e[1] + d[1] * m; e[2] + d[2] * m < this.height(X, Y) * lift && Math.hypot(X, Y) < R ? hi = m : lo = m; } return [e[0] + d[0] * hi, e[1] + d[1] * hi]; } was = s; a = s; }
    return null;
  }
  spark(x, y, z, size, r, g, b, a) { const p = this.pts, k = 4 * p.n; if (p.n >= this.sparksMost) return; p.at[k] = x; p.at[k + 1] = y; p.at[k + 2] = z; p.at[k + 3] = size; p.dye[k] = r; p.dye[k + 1] = g; p.dye[k + 2] = b; p.dye[k + 3] = a; p.n++; }
  /** One picture. extra: colors and numbers for the shaders that a lab wants different. */
  draw(dt, w, h, extra = {}) {
    if (this.lost) return; const { gl, P, n, H16, land, level, foam, hot } = this, start = performance.now(); this.fit(w, h); this.time = (this.time ?? 0) + dt; const C = this.colors(); if (this.brush && this.themed !== C.night) this.paint(this.brush);
    for (let i = 0; i < n * n; i++) { const k = 4 * i; H16[k] = half(land[i]); H16[k + 1] = half(level[i]); H16[k + 2] = half(foam[i]); H16[k + 3] = half(hot[i]); }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_2D, this.tH); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.HALF_FLOAT, H16); gl.bindTexture(gl.TEXTURE_2D, this.tStain); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.stain);
    this.things.forEach((t, i) => { const k = 4 * i; this.spots[k] = t.x; this.spots[k + 1] = t.y; this.spots[k + 2] = t.size; this.spots[k + 3] = t.kind > 2 ? t.tall : t.seed; this.hows[k] = t.fall || 0; this.hows[k + 1] = t.way || 0; this.hows[k + 2] = t.kind; this.hows[k + 3] = t.z ?? 0; const d = t.dye; this.dyes[k] = d ? d[0] : 0; this.dyes[k + 1] = d ? d[1] : 0; this.dyes[k + 2] = d ? d[2] : 0; this.dyes[k + 3] = d ? d[3] : 0; });
    const many = this.things.length; for (const [b, d] of [[this.bSpot, this.spots], [this.bHow, this.hows], [this.bDye, this.dyes]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, many * 4)); }
    let low = 0; for (let i = 0; i < 90; i++) low = min(low, this.height(this.R * .985 * cos(i * TAU / 90), this.R * .985 * sin(i * TAU / 90)) * this.lift); const thick = this.R * .055 - low, cam = this.camera(this.R, this.up, thick, w, h, .3), a = this.air, V = { ...C, ...cam, H: this.tH, map: this.tMap, stain: this.tStain, dims: [this.R, this.lift, n, thick], sun: SUN, line_: C.brown, every: this.every, glow: [1, .42, .08], look: [this.time, ...this.look], tide: this.tide ?? [0, 0], what: 0, rim: this.R, lift: this.lift, fog: this.tFog, air: [a.top, this.time, a.puff, a.ragged], thick: a.thick, drift: a.wind, soil: C.lit, shut: C.shut, steps: this.fine > .6 ? 48 : 30, tallpx: this.H / 2 / Math.tan(.26), ...extra };
    this.open(); this.use(P.land, V); gl.bindVertexArray(this.vGrid.land); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); this.use(P.rim, { ...V, wet: 0 }); gl.bindVertexArray(this.vRim); gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.rimN);
    if (many) for (const [k, what] of [["tree", 1], ["house", 2], ["bit", 3], ["bit", 4]]) { this.use(P.thing, { ...V, what }); gl.bindVertexArray(this.meshes[k].v); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshes[k].n, many); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (this.sea !== false) { this.use(P.sea, V); gl.bindVertexArray(this.vGrid.sea); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); this.use(P.rim, { ...V, wet: 1 }); gl.bindVertexArray(this.vRim); gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.rimN); }
    if (this.pts.n) { gl.depthMask(false); for (const [b, d] of [[this.bAt, this.pts.at], [this.bPt, this.pts.dye]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, this.pts.n * 4)); } this.use(P.spark, V); gl.bindVertexArray(this.vSpark); gl.drawArrays(gl.POINTS, 0, this.pts.n); gl.depthMask(true); }
    if (this.fogSize) { const [a, b, c] = this.fogSize; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_3D, this.tFog); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, a, b, c, 0, gl.RG, gl.UNSIGNED_BYTE, this.fog); }
    this.close(this.fogSize && P.mist, V); this.took = performance.now() - start;
  }
  /** The level the water is drawn at: its own where there is some, that of the wettest neighbor just beside it, so that shores come out clean. */
  pour(depth, least = 0.01) {
    const { n, land, level } = this; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (depth[k] > least) { level[k] = land[k] + depth[k]; continue; } let best = -1e4; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= n || q >= n) continue; const m = q * n + p; if (depth[m] > least && land[m] + depth[m] > best) best = land[m] + depth[m]; } level[k] = best > -1e4 ? min(best, land[k] - 1e-3) : land[k] - 5; }
  }
}

/** Smooth random hills between 0 and 1: a few sizes of value noise added up. */
export function hills(seed, scale = 1, parts = 5) {
  const f = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - floor(s); }, v = (x, y) => { const i = floor(x), j = floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b); return (f(i, j) * (1 - u) + f(i + 1, j) * u) * (1 - w) + (f(i, j + 1) * (1 - u) + f(i + 1, j + 1) * u) * w; };
  return (x, y) => { let s = 0, a = .5, t = 0; x *= scale; y *= scale; for (let k = 0; k < parts; k++) { s += a * v(x, y); t += a; a *= .5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; } return s / t; };
}
export { sqrt };
