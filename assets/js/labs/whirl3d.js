// The tornado of whirl.js in three dimensions, drawn with WebGL 2: a round piece of land under a
// round piece of cloud. The funnel is cloud where the pressure of the solved flow cools the air
// to its dew point. The dust is what the solved wind lifts. Both are looked through ray by ray.

import { SURFACES, KINDS, AIR, GRAV } from "./whirl.js";
import { ink } from "../state.js";

const TAU = 2 * Math.PI, { sin, cos, max, min, hypot } = Math, SIDE = 72, MANY = SIDE * SIDE, BITS = 420, AIRS = 2200;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rgb = t => ink(t).match(/[\d.]+/g).slice(0, 3).map(v => v / 255), blend = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
`;
const VIEW = `uniform vec3 eye, ex, ey, ez; uniform vec2 clip;
vec4 put(vec3 p) { vec3 d = p - eye; float z = dot(d, ez); return vec4(dot(d, ex) / dot(ex, ex), dot(d, ey) / dot(ey, ey), z * (clip.y + clip.x) / (clip.y - clip.x) - 2. * clip.x * clip.y / (clip.y - clip.x), z); }
`;
const HASH = `float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
`;
// where the line down the middle of the tornado is at height z: it leans the way it moves and sways
const LEAN = `uniform vec4 bend; vec2 axis(float z) { float q = z / bend.w; return vec2(bend.x * pow(max(q, 0.), 1.4) + bend.y * q * sin(3.1 * q + bend.z), bend.y * .9 * q * sin(2.3 * q + .8 * bend.z + 1.3)); }
`;
const FLOW = `uniform sampler2D F; uniform vec4 air;                                    // air: updraft radius, m; speed, m/s; top; share kept below the lowest cell
vec4 flow(float r, float z) { r /= air.x; z = min(z / air.x, 1.25); vec4 f = texture(F, vec2((sqrt(1. + 28.16 * min(r, 1.)) - 1.) / 4.4, (sqrt(1. + 224. * z / air.z) - 1.) / 14.)); if (r > 1.) f.xy /= r; return f; }
`;

const LAND_V = HEAD + VIEW + `in vec3 at; uniform vec2 disc; out vec3 P; void main() { P = vec3(at.xy * disc.x, at.z * disc.y); gl_Position = put(P); }`;
const LAND_F = HEAD + VIEW + HASH + LEAN + FLOW + `
in vec3 P; out vec4 o; uniform vec2 disc; uniform vec4 way;                          // gone, edge of the new surface, time, forward speed
uniform ivec2 kinds; uniform vec3 paper, land, brown, wood, sea, foam, road, dark, scale[6]; uniform sampler2D scar; uniform float map, night;
float line(float x, float w) { float d = fwidth(x) * .8 + 1e-4; return 1. - smoothstep(w - d, w + d, abs(x)); }
vec3 farm(vec2 p, float peak) {
  vec2 c = vec2(290., 210.), q = p; q.x += 110. * h1(vec2(floor(p.y / c.y), 3.)); vec2 id = floor(q / c), f = q - id * c; float s = h1(id + 7.); if (s > .62) { float k = step(.5 * c.x, f.x); id += vec2(k * .37, 11.); f.x -= k * .5 * c.x; c.x *= .5; }
  float a = h1(id), b = h1(id + 31.); vec3 col = mix(land, brown, .04 + .24 * b); col = mix(col, wood, a > .55 ? .26 + .2 * b : 0.); col = mix(col, paper, a < .16 ? .45 : 0.);
  float u = b > .5 ? f.x : f.y, fine = fwidth(u) / 9.; col = mix(col, brown, .26 * smoothstep(.1, .5, sin(u * .698)) * (1. - smoothstep(.12, .5, fine)));
  vec2 g = min(f, c - f); col = mix(col, brown, .55 * (1. - smoothstep(2., 3.2 + fwidth(p.x), min(g.x, g.y))));
  float lay = smoothstep(27., 52., peak); float st = vn(vec2(p.x * .05, p.y * .22)); return mix(col, mix(brown, land, .35 + .4 * st), .75 * lay);
}
vec3 town(vec2 p, float peak) {
  vec2 c = vec2(150., 100.), id = floor(p / c), f = p - id * c; float w = 6.; vec2 g = min(f, c - f); vec3 yard = mix(mix(land, wood, .28 + .25 * h1(id)), paper, .12); yard = mix(yard, wood, .22 * vn(p * .06));
  float r = 1. - smoothstep(w - .5, w + .5 + fwidth(p.x), min(g.x, g.y)); return mix(mix(yard, road, r), mix(brown, dark, .2), .5 * smoothstep(35., 60., peak) * (.5 + .5 * vn(p * .11)));
}
vec3 forest(vec2 p, float peak) { float n = .6 * vn(p * .02) + .4 * vn(p * .09); vec3 c = mix(wood, dark, .22 + .25 * n); return mix(c, mix(brown, land, .45), .72 * smoothstep(36., 50., peak + 9. * vn(p * .07))); }
vec3 water(vec2 p, vec2 at, float v, vec2 dir) {
  float t = way.z, a = vn(p * .006 + t * .03), far0 = fwidth(p.x), w1 = sin(dot(p, vec2(.105, .034)) + 2.2 * vn(p * .011) + t * 1.5), w2 = sin(dot(p, vec2(.071, -.087)) + 2.6 * vn(p * .017 + 9.) - t * 1.8), ripple = (.5 + .25 * (w1 + w2)) * vn(p * .034 - t * .1); vec3 c = mix(sea, dark, .08 + .14 * a);
  c = mix(c, foam, .42 * smoothstep(.42, .78, ripple) * (1. - smoothstep(4., 14., far0))); float far = length(at), st = vn(vec2(atan(at.y, at.x) * 14. + 7. * log(far + 1.), far * .02 - t * .9)); return mix(c, foam, min(.9, smoothstep(17., 48., v) * (.35 + .65 * smoothstep(.4, .75, st)))); }
vec3 kind(int k, vec2 p, vec2 at, float peak, float v, vec2 dir) { return k == 0 ? water(p, at, v, dir) : k == 1 ? farm(p, peak) : k == 2 ? town(p, peak) : forest(p, peak); }
void main() {
  if (P.z < -.01) { float d = -P.z / disc.y; bool wet = kinds[P.x + way.x > way.y ? 1 : 0] == 0; vec3 c = wet ? mix(sea, dark, .28 + .4 * d) : mix(brown, dark, .3 + .45 * d); c = mix(c, dark, .2 * line(fract(d * 4.) - .5, .06)); o = vec4(c, 1.); return; }
  vec2 g = vec2(P.x + way.x, P.y); float r = length(P.xy), shore = way.y + 26. * sin(P.y * .011 + way.y) + 12. * sin(P.y * .037) + 14. * (vn(vec2(P.y * .03, 5.)) - .5);
  vec4 f = flow(r, 10.); vec2 wv = air.y * air.w * vec2(-P.y * f.x + P.x * f.y, P.x * f.x + P.y * f.y) / max(r, 1.); wv.x += way.w * min(1., length(f.xy) * 3.); float v = length(wv), peak = 150. * texture(scar, g / (2. * disc.x)).r;
  float cut = g.x - shore; vec3 a = kind(kinds.x, g, P.xy, peak, v, wv), b = kind(kinds.y, g, P.xy, peak, v, wv), c = mix(a, b, smoothstep(-1.5 - fwidth(cut), 1.5 + fwidth(cut), cut)); bool wet = kinds.x == 0 || kinds.y == 0;
  if (kinds.x != kinds.y && way.y > -1e8) c = mix(c, wet ? foam : dark, (wet ? .8 : .35) * line(cut, wet ? 5. : 2.));
  if (map > .5) { float m = peak / .44704; int e = m < 65. ? -1 : m < 86. ? 0 : m < 111. ? 1 : m < 136. ? 2 : m < 166. ? 3 : m < 201. ? 4 : 5; if (e >= 0) c = mix(c, scale[e], .86); }
  float shade = exp(-pow(length(P.xy - axis(0.)) / (disc.x * .55), 2.)); c *= 1. - .16 * shade; c = mix(c, dark, .35 * smoothstep(disc.x * .992, disc.x, r)); o = vec4(c, 1.);
}`;

// The highest wind each spot has felt. The picture is glued to the ground; new land comes in clean.
const SCAR_V = HEAD + `in vec2 at; out vec2 q; void main() { q = at; gl_Position = vec4(at, 0, 1); }`;
const SCAR_F = HEAD + FLOW + `in vec2 q; out vec4 o; uniform vec4 way; uniform vec2 disc, core;
void main() { vec2 e = q * .5 + .5; float s = 2. * disc.x, x = mod(e.x * s - way.x + disc.x, s) - disc.x, y = mod(e.y * s + disc.x, s) - disc.x, r = length(vec2(x, y)); vec4 f = flow(r, 10.); vec2 w = air.y * air.w * vec2(-y * f.x + x * f.y, x * f.x + y * f.y) / max(r, 1.);
  w.x += way.w * (r < core.x ? 1. : min(1., air.y * air.w * length(f.xy) / core.y)); o = vec4(length(w) / 150.); }`;

// Trees, houses and loose pieces. One small mesh each, put down many times.
const THING_V = HEAD + VIEW + HASH + `in vec3 at; in vec3 up; in float part; in vec4 spot; in vec4 how; uniform float what, rim; out vec3 C; uniform vec3 sun, wood, dark, brown, land, paper, roofs[4];
void main() {                                                                        // spot: x, y, size, seed; how: fallen 0..1, which way, kind, height
  if (abs(how.z - what) > .1 || length(spot.xy) > rim * .985) { gl_Position = vec4(2, 2, 2, 1); return; }
  float s = spot.z, f = how.x, a = spot.w * 6.2832; vec3 p = at, n = up, c;
  if (what < 1.5) { p *= vec3(s * .3, s * .3, s); if (part > .5) c = mix(dark, brown, .5); else c = mix(wood, dark, .1 + .5 * fract(spot.w * 7.)); c = mix(c, brown, .55 * f); }
  else if (what < 2.5) { p *= vec3(s * 1.25, s, s * .85); if (part > 1.5) { p.z *= 1. - f; c = roofs[int(fract(spot.w * 13.) * 3.99)]; if (f > .33) p = vec3(0, 0, -5.); } else { p.z *= 1. - .82 * smoothstep(.4, 1., f); c = mix(paper, land, .35 * fract(spot.w * 5.)); c = mix(c, brown, .5 * smoothstep(.4, 1., f)); } a = floor(spot.w * 4.) * 1.5708; }
  else { p *= vec3(s, s * .55, s * .16); c = mix(mix(paper, brown, fract(spot.w * 9.)), dark, .25); }
  float ca = cos(a), sa = sin(a); p.xy = mat2(ca, sa, -sa, ca) * p.xy; n.xy = mat2(ca, sa, -sa, ca) * n.xy;
  if (what > 2.5) { float t = how.y, ct = cos(t), st = sin(t); p.yz = mat2(ct, st, -st, ct) * p.yz; n.yz = mat2(ct, st, -st, ct) * n.yz; p.xz = mat2(ct, st, -st, ct) * p.xz; n.xz = mat2(ct, st, -st, ct) * n.xz; p.z += how.w; }
  else if (what < 1.5) { vec3 d = vec3(cos(how.y), sin(how.y), 0.); float t = f * 1.5, along = dot(p, d); p += d * (p.z * sin(t) + along * (cos(t) - 1.)) + vec3(0, 0, p.z * (cos(t) - 1.) - along * sin(t)); p.z = max(p.z, .2); along = dot(n, d); n += d * (n.z * sin(t) + along * (cos(t) - 1.)) + vec3(0, 0, n.z * (cos(t) - 1.) - along * sin(t)); }
  C = c * (.62 + .46 * max(0., dot(normalize(n), sun))); gl_Position = put(vec3(spot.xy, 0.) + p);
}`;
const THING_F = HEAD + `in vec3 C; out vec4 o; void main() { o = vec4(C, 1.); }`;

// Short strokes along the paths of the air.
const AIR_V = HEAD + VIEW + LEAN + `in vec2 at; in vec4 from; in vec4 to; uniform vec2 px; uniform vec3 scale[6], calm_; uniform float full; out vec4 C; out float e;
vec4 spot(float f) { vec3 p = mix(from.xyz, to.xyz, f); return put(vec3(p.x * cos(p.y), p.x * sin(p.y), p.z) + vec3(axis(p.z), 0.)); }
void main() { vec4 a = spot(at.x), b = spot(at.x < .5 ? at.x + .04 : at.x - .04); if (a.w < clip.x || from.w <= 0.) { gl_Position = vec4(2, 2, 2, 1); return; } vec2 d = (b.xy / b.w - a.xy / a.w) * px; float l = length(d); d = l > .0001 ? d / l * (at.x < .5 ? 1. : -1.) : vec2(1, 0);
  a.xy += vec2(-d.y, d.x) * at.y * (full > .5 ? 1.7 : 1.) / px * a.w; gl_Position = a; float m = to.w / .44704; int k = m < 65. ? -1 : m < 86. ? 0 : m < 111. ? 1 : m < 136. ? 2 : m < 166. ? 3 : m < 201. ? 4 : 5; C = vec4(k < 0 ? calm_ : scale[k], from.w * (full > .5 ? (k < 0 ? .5 : .95) : .34) * (.25 + .75 * at.x)); e = at.y; }`;
const AIR_F = HEAD + `in vec4 C; in float e; out vec4 o; void main() { o = vec4(C.rgb, 1.) * C.a * smoothstep(1., .5, abs(e)); }`;

// Cloud and dust, looked through from the eye outward.
const MIST_F = HEAD + VIEW + LEAN + FLOW + `in vec2 q; out vec4 o; uniform sampler2D D, deep; uniform sampler3D N; uniform vec2 disc, core; uniform vec4 sky, ring; uniform vec3 sun, lit, shut, soil; uniform int steps; uniform float hide, murk, night, grain;
// sky: cloud base, how thick, time, seconds a pattern lives; ring: how strong the small vortices are, how many, where they are now, size
float puff(vec3 p, float r, float turn, float up, float k) { float a = turn * k * sky.w, c = cos(a), s = sin(a); vec3 w = vec3(mat2(c, -s, s, c) * p.xy, p.z - up * k * sky.w); w.z *= 1.9; float g = clamp(core.x, 45., 260.); return texture(N, w / (g * 3.4)).r * .62 + texture(N, w.zxy / (g * 1.2) + .37).g * .38; }
vec2 mist(vec3 p, bool fine) {
  vec2 d = p.xy - axis(min(p.z, sky.x)); float r = length(d), wide = 1. + max(0., p.z / air.x - 1.25) * .9; vec4 f = flow(r / wide, p.z); float drop = -f.w * ${AIR.toFixed(2)} * air.y * air.y, turn = air.y * f.x / wide / max(r, core.x * .25), up = air.y * f.z;
  if (ring.x > 0. && r < core.x * 2.4) { float a = atan(d.y, d.x) - ring.z, n = ring.y, k = 6.2832 / n; a -= k * floor(a / k + .5); vec2 e = vec2(r * cos(a) - core.x * .82, r * sin(a)); drop += ring.x * ${AIR.toFixed(2)} * core.y * core.y * .95 * exp(-dot(e, e) / (ring.w * ring.w)) * exp(-p.z / (4. * core.x)); }
  float n = .5; if (fine) { float t = sky.z / sky.w, a = fract(t), b = fract(t + .5), w = 1. - abs(2. * a - 1.); n = mix(puff(vec3(d, p.z) + 191. * floor(t + .5), r, turn, up, b), puff(vec3(d, p.z) + 77. * floor(t), r, turn, up, a), w); }
  float need = ${(AIR * GRAV).toFixed(2)} * (sky.x - p.z), low = max(drop, 0.), soft = 160. + .16 * low, cloud = smoothstep(-soft, soft, drop - need + (n - .5) * (380. + .5 * low)), away = length(p.xy) / disc.x;
  cloud *= smoothstep(1., .42, away + (n - .5) * .5) * smoothstep(.985, .86, away) * (1. - smoothstep(.15, 1., (p.z - sky.x) / sky.y + (n - .5) * 1.1 + .35 * away));
  vec2 x = vec2((sqrt(1. + 28.16 * min(r / air.x, 1.)) - 1.) / 4.4, (sqrt(1. + 224. * min(p.z / air.x, 1.25) / air.z) - 1.) / 14.); float dust = r < air.x ? texture(D, x).r : 0.; dust = max(0., dust - .07) * smoothstep(.96, .4, r / air.x) * (.12 + 2.1 * smoothstep(.3, .82, n)) * (.45 + .55 * exp(-p.z / (1.4 * core.x))) * smoothstep(sky.x + 10., sky.x - 90., p.z); return vec2(cloud, dust * murk);
}
void main() {
  vec3 v = ez + q.x * ex + q.y * ey; float a = dot(v.xy, v.xy), b = dot(eye.xy, v.xy), R = disc.x * .985, c = dot(eye.xy, eye.xy) - R * R, h = b * b - a * c; o = vec4(0); if (h <= 0.) return; h = sqrt(h); float s0 = max((-b - h) / a, clip.x), s1 = (-b + h) / a, top = sky.x + sky.y;
  float za = -eye.z / v.z, zb = (top - eye.z) / v.z; s0 = max(s0, min(za, zb)); s1 = min(s1, max(za, zb)); float z = texture(deep, q * .5 + .5).r * 2. - 1.; s1 = min(s1, 2. * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x))); if (s1 <= s0) return;
  float mid = -b / a, w = core.x * .9 / sqrt(a), u0 = asinh((s0 - mid) / w), u1 = asinh((s1 - mid) / w), du = (u1 - u0) / float(steps), len = length(v), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + grain), T = 1.; vec3 C = vec3(0);
  float kc = 5.5 / core.x, kd = 1.5 / core.x;
  for (int i = 0; i < steps; i++) {
    float u = u0 + (float(i) + j) * du, s = mid + w * sinh(u), ds = w * cosh(u) * du * len; vec3 p = eye + v * s; vec2 m = mist(p, true); m.x *= hide; float k = m.x * kc + m.y * kd; if (k * ds < .002) continue;
    vec2 e = mist(p + sun * core.x * .5, false); float shade = clamp(.5 + .85 * (m.x + .5 * m.y - e.x * hide - .5 * e.y), 0., 1.), high = smoothstep(-.5, 1., (p.z - sky.x) / sky.y); shade = mix(shade, .16 + .9 * high + .25 * length(p.xy) / disc.x, smoothstep(-90., 40., p.z - sky.x) * .8); shade = clamp(shade, 0., 1.);
    vec3 cc = mix(shut, lit, shade), cd = soil * (.72 + .42 * shade), col = (cc * m.x * kc + cd * m.y * kd) / k; float al = 1. - exp(-k * ds); C += T * al * col; T *= 1. - al; if (T < .02) break;
  }
  o = vec4(C, 1. - T);
}`;
const LAST_F = HEAD + `in vec2 q; out vec4 o; uniform sampler2D scene, haze; void main() { vec2 u = q * .5 + .5; vec4 a = texture(scene, u), b = texture(haze, u); o = b + a * (1. - b.a); }`;

const half = (() => { const f = new Float32Array(1), i = new Int32Array(f.buffer); return v => { f[0] = v; const x = i[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = (x >> 13) & 1023; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | m; }; })();

/** Noise that repeats, three sizes in one, for the texture of cloud and dust. */
function noise(n = 40) {
  const make = c => { const g = Float32Array.from({ length: c * c * c }, rnd); return (x, y, z) => { const X = x * c / n, Y = y * c / n, Z = z * c / n, i = X | 0, j = Y | 0, k = Z | 0, s = t => t * t * (3 - 2 * t), a = s(X - i), b = s(Y - j), d = s(Z - k), at = (p, q, r) => g[((r % c) * c + (q % c)) * c + (p % c)], m = (u, v, f) => u + (v - u) * f; return m(m(m(at(i, j, k), at(i + 1, j, k), a), m(at(i, j + 1, k), at(i + 1, j + 1, k), a), b), m(m(at(i, j, k + 1), at(i + 1, j, k + 1), a), m(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), a), b), d); }; };
  const A = [make(5), make(10), make(20)], B = [make(5), make(10), make(20)], out = new Uint8Array(n * n * n * 2); let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const F of [A, B]) out[o++] = 255 * min(1, max(0, (F[0](x, y, z) * .55 + F[1](x, y, z) * .29 + F[2](x, y, z) * .16 - .5) * 1.7 + .5));
  return { n, out };
}

export class Stage3D {
  /** Returns null where the browser has no WebGL 2. */
  static on(canvas) { const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" }); return gl ? new Stage3D(canvas, gl) : null; }
  constructor(canvas, gl) {
    Object.assign(this, { canvas, gl, turn: -1.15, tilt: .13, near: 1, map: false, winds: false, fine: 1, slow: 16 }); this.build();
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.build(); });
  }
  build() {
    const { gl } = this, shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const program = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, "")] = { at: gl.getUniformLocation(p, a.name), type: a.type }; } return { p, u }; };
    this.P = { land: program(LAND_V, LAND_F), scar: program(SCAR_V, SCAR_F), thing: program(THING_V, THING_F), air: program(AIR_V, AIR_F), mist: program(SCAR_V, MIST_F), last: program(SCAR_V, LAST_F) };
    const buffer = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
    const vao = (prog, list) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const [name, b, size, stride, off, div] of list) { const l = gl.getAttribLocation(prog.p, name); if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, off * 4); if (div) gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); return v; };
    const disc = [], n = 120; for (let i = 0; i < n; i++) { const a = TAU * i / n, b = TAU * (i + 1) / n, A = [cos(a), sin(a)], B = [cos(b), sin(b)]; disc.push(0, 0, 0, ...A, 0, ...B, 0, ...A, 0, ...A, -1, ...B, 0, ...B, 0, ...A, -1, ...B, -1); } this.discN = disc.length / 3; this.vLand = vao(this.P.land, [["at", buffer(new Float32Array(disc)), 3, 3, 0]]);
    const quad = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); this.vQuad = vao(this.P.last, [["at", quad, 2, 2, 0]]);
    // meshes: position, normal, part
    const M = { tree: [], house: [], bit: [] }, tri = (m, part, a, b, c) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = hypot(...k) || 1; for (const p of [a, b, c]) M[m].push(...p, ...k.map(v => v / l), part); }, four = (m, part, a, b, c, d) => { tri(m, part, a, b, c); tri(m, part, a, c, d); };
    for (let i = 0; i < 6; i++) { const a = TAU * i / 6, b = TAU * (i + 1) / 6, A = [cos(a), sin(a)], B = [cos(b), sin(b)]; tri("tree", 0, [...A.map(v => v * .8), .26], [...B.map(v => v * .8), .26], [0, 0, 1.02]); tri("tree", 0, [...B.map(v => v * .8), .26], [...A.map(v => v * .8), .26], [0, 0, .2]); if (i % 2) four("tree", 1, [A[0] * .13, A[1] * .13, 0], [B[0] * .13, B[1] * .13, 0], [B[0] * .13, B[1] * .13, .3], [A[0] * .13, A[1] * .13, .3]); }
    const box = (m, part, x, y, z0, z1) => { const c = [[-x, -y], [x, -y], [x, y], [-x, y]]; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; four(m, part, [...p, z0], [...q, z0], [...q, z1], [...p, z1]); } four(m, part, [-x, -y, z1], [x, -y, z1], [x, y, z1], [-x, y, z1]); }; box("house", 1, .5, .5, 0, .42);
    { const e = .56, l = .42, h = .82; four("house", 2, [-e, -e, l], [e, -e, l], [e, 0, h], [-e, 0, h]); four("house", 2, [e, e, l], [-e, e, l], [-e, 0, h], [e, 0, h]); tri("house", 2, [-e, e, l], [-e, -e, l], [-e, 0, h]); tri("house", 2, [e, -e, l], [e, e, l], [e, 0, h]); } box("bit", 0, .5, .5, -.5, .5); four("bit", 0, [-.5, .5, -.5], [.5, .5, -.5], [.5, -.5, -.5], [-.5, -.5, -.5]);
    this.spots = new Float32Array(MANY * 4); this.hows = new Float32Array(MANY * 4); this.bits = new Float32Array(BITS * 4); this.bitHow = new Float32Array(BITS * 4); this.airA = new Float32Array(AIRS * 4); this.airB = new Float32Array(AIRS * 4);
    this.bSpot = buffer(this.spots, gl.DYNAMIC_DRAW); this.bHow = buffer(this.hows, gl.DYNAMIC_DRAW); this.bBit = buffer(this.bits, gl.DYNAMIC_DRAW); this.bBitHow = buffer(this.bitHow, gl.DYNAMIC_DRAW); this.bA = buffer(this.airA, gl.DYNAMIC_DRAW); this.bB = buffer(this.airB, gl.DYNAMIC_DRAW);
    this.meshes = {}; for (const [k, s, h] of [["tree", this.bSpot, this.bHow], ["house", this.bSpot, this.bHow], ["bit", this.bBit, this.bBitHow]]) { const b = buffer(new Float32Array(M[k])); this.meshes[k] = { n: M[k].length / 7, v: vao(this.P.thing, [["at", b, 3, 7, 0], ["up", b, 3, 7, 3], ["part", b, 1, 7, 6], ["spot", s, 4, 4, 0, 1], ["how", h, 4, 4, 0, 1]]) }; }
    this.vAir = vao(this.P.air, [["at", buffer(new Float32Array(Array.from({ length: 9 }, (_, i) => [i / 8, -1, i / 8, 1]).flat())), 2, 2, 0], ["from", this.bA, 4, 4, 0, 1], ["to", this.bB, 4, 4, 0, 1]]);
    // textures
    const tex = (filter, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [["MIN_FILTER", filter], ["MAG_FILTER", filter], ["WRAP_S", wrap], ["WRAP_T", wrap]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], v); return t; };
    this.tF = tex(gl.LINEAR); this.tD = tex(gl.LINEAR); this.tScar = tex(gl.LINEAR, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.fScar = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tScar, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const N = noise(); this.tN = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.tN); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, N.n, N.n, N.n, 0, gl.RG, gl.UNSIGNED_BYTE, N.out); for (const [k, v] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", gl.REPEAT], ["WRAP_T", gl.REPEAT], ["WRAP_R", gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, gl["TEXTURE_" + k], v);
    this.tScene = tex(gl.LINEAR); this.tDeep = tex(gl.NEAREST); this.tHaze = tex(gl.LINEAR); this.fMany = gl.createFramebuffer(); this.fScene = gl.createFramebuffer(); this.fHaze = gl.createFramebuffer(); this.rC = gl.createRenderbuffer(); this.rD = gl.createRenderbuffer(); this.size = ""; this.cells = null; this.tex = tex;
  }
  /** Buffers of the right size. The mist is drawn smaller, and smaller still on a slow machine. */
  fit(w, h) {
    const { gl } = this, big = min(1, Math.sqrt(2.4e6 / (w * h))), W = max(2, Math.round(w * big)), H = max(2, Math.round(h * big)), k = min(1, Math.sqrt(2.6e5 * this.fine / (W * H))), a = max(2, Math.round(W * k)), b = max(2, Math.round(H * k)), key = `${W}x${H}x${a}`; if (key === this.size) return; this.size = key; Object.assign(this, { W, H, w2: a, h2: b });
    gl.bindTexture(gl.TEXTURE_2D, this.tScene); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindTexture(gl.TEXTURE_2D, this.tDeep); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, W, H, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.bindTexture(gl.TEXTURE_2D, this.tHaze); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const many = min(4, gl.getParameter(gl.MAX_SAMPLES)); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.RGBA8, W, H); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMany); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rD); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScene); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tScene, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tDeep, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fHaze); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tHaze, 0);
  }
  /** Put the trees and houses down on a loose grid that repeats as the ground goes by. */
  plant(o) {
    this.cells = Array.from({ length: MANY }, (_, i) => ({ u: (i % SIDE + .5 + .8 * (rnd() - .5)) / SIDE, v: ((i / SIDE | 0) + .5 + .8 * (rnd() - .5)) / SIDE, a: rnd(), b: rnd(), c: rnd(), lap: null, fall: 0, way: 0, kind: 0 })); this.loose = []; this.rimWas = o.rim; const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.viewport(0, 0, 512, 512); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this.air ??= Array.from({ length: AIRS }, () => ({ left: 0 })); for (const a of this.air) a.left = rnd() * 2;
  }
  things(o, dt) {
    const { spots, hows } = this, S = 2 * o.rim, w = [0, 0], reach = 4.5 * o.q.size, big = S / SIDE; if (!this.cells || Math.abs(this.rimWas / o.rim - 1) > .001) this.plant(o);
    this.cells.forEach((c, i) => {
      const g = c.u * S - o.gone + o.rim, lap = Math.floor(g / S), x = g - lap * S - o.rim, y = c.v * S - o.rim; if (c.lap !== lap || c.at !== undefined && Math.abs(x - c.at) > o.rim) { c.lap = lap; c.fall = 0; c.kind = -1; } c.at = x;
      const kind = o.kindAt(x); if (c.kind !== kind) { const apart = Math.ceil(24 / big), lot = (i % SIDE) % apart === 0 && (i / SIDE | 0) % apart === 0, few = (big / 15.5) ** 2; c.kind = kind; c.fall = 0; c.mesh = kind === "forest" ? (c.a < .97 ? 1 : 0) : kind === "town" ? (lot && c.a < .72 ? 2 : c.a < .2 * Math.min(1, few) ? 1 : 0) : kind === "farm" ? (c.a < .012 * few ? 2 : c.a < .045 * few ? 1 : 0) : 0; c.size = c.mesh === 2 ? max(10 + 7 * c.b, big * .36) : max(13 + 11 * c.b, big * (kind === "forest" ? 1 + .5 * c.b : .8)); c.hold = c.mesh === 2 ? 46 + 24 * c.c : 33 + 14 * c.c; if (kind === "town" && c.mesh) { const m = (v, k) => { const f = ((v % k) + k) % k; return min(f, k - f); }; if (min(m(x + o.gone, 150), m(y, 100)) < 11) c.mesh = 0; } }
      const k = 4 * i; if (c.mesh && x * x + y * y < reach * reach) {
        o.wind(x, y, w); const v = hypot(w[0], w[1]); if (v > c.hold && c.fall === 0) { c.fall = .01; c.way = Math.atan2(w[1], w[0]); const n = c.mesh === 2 ? 4 : c.c < .3 ? 1 : 0; for (let e = 0; e < n; e++) this.throw(x, y, c.size); }
        if (c.fall) { const most = c.mesh === 1 ? 1 : min(1, .34 + max(0, v - c.hold - 12) / 16); c.fall = max(c.fall, min(most, c.fall + dt * 3)); }
      } else if (c.fall && c.mesh === 1) c.fall = min(1, c.fall + dt * 3);
      spots[k] = x; spots[k + 1] = y; spots[k + 2] = c.size; spots[k + 3] = c.b; hows[k] = c.fall; hows[k + 1] = c.way; hows[k + 2] = c.mesh; hows[k + 3] = 0;
    });
  }
  throw(x, y, s) { if (this.loose.length >= BITS) this.loose.shift(); this.loose.push({ x: x + s * (rnd() - .5), y: y + s * (rnd() - .5), z: s * .6 * rnd() + 2, u: 0, v: 0, w: 3, fall: 7 + 9 * rnd(), size: max(2.2 + 3.5 * rnd(), s * .3), spin: 2 + 6 * rnd(), turn: 6 * rnd(), seed: rnd() }); }
  /** Loose pieces: weight, and drag that grows with the square of the wind past them. */
  fly(o, dt) {
    const T = dt * o.lapse, a = [0, 0, 0, 0], n = Math.ceil(T / .06), h = T / n; if (o.under === "farm" && this.loose.length < 150 && o.top > 26 && rnd() < dt * 60) { const b = TAU * rnd(), r = o.at * (.6 + 1.1 * rnd()); this.throw(r * cos(b), r * sin(b), 3); }
    this.loose = this.loose.filter(p => { for (let i = 0; i < n; i++) { const r = hypot(p.x, p.y) || 1; o.at3(r, p.z, a); const c = o.q.move, U = (-p.y * a[0] + p.x * a[1]) / r + c * min(1, a[0] / (o.top || 1)) - c, V = (p.x * a[0] + p.y * a[1]) / r, Wz = a[2], q = GRAV / (p.fall * p.fall), rel = hypot(U - p.u, V - p.v, Wz - p.w), k = 1 / (1 + h * q * rel); p.u = (p.u + h * q * rel * U) * k; p.v = (p.v + h * q * rel * V) * k; p.w = (p.w + h * (q * rel * Wz - GRAV)) * k; if (p.z <= .3 && p.w < 0) { p.w = 0; p.u = -c; p.v = 0; } p.x += p.u * h; p.y += p.v * h; p.z = max(.3, p.z + p.w * h); } if (p.z > .3) p.turn += p.spin * dt * 2; return hypot(p.x, p.y) < o.rim * .97 && p.z < o.q.base * 1.2; });
    this.bits.fill(0); this.bitHow.fill(0); this.loose.forEach((p, i) => { this.bits.set([p.x, p.y, p.size, p.seed], 4 * i); this.bitHow.set([0, p.turn, 3, p.z], 4 * i); });
  }
  /** Air parcels, carried by the solved flow. Each draws the way it went in the last moment. */
  parcels(o, dt) {
    const T = dt * o.lapse, a = [0, 0, 0, 0], R = o.at || o.q.size, tall = min(o.q.base, 1.25 * o.L), last = (this.winds ? .16 : .055) * o.lapse; this.air.forEach((p, i) => {
      if ((p.left -= dt) <= 0 || p.r > o.rim * .97 || p.z > tall || p.z < 0) { const f = rnd(), low = f < .55; p.r = low ? R * (.5 + 4.5 * rnd()) : R * (.15 + 2.6 * Math.sqrt(rnd())); p.z = low ? 4 + .5 * R * rnd() ** 2 : tall * rnd(); p.a = TAU * rnd(); p.left = p.life = 1.2 + 2.6 * rnd(); p.new = true; if (p.r > o.rim * .95) p.r = o.rim * .9 * rnd(); }
      o.at3(p.r, p.z, a); const n = max(1, Math.ceil(T * Math.abs(a[0]) / (p.r + 1) / .5)); for (let k = 0; k < n; k++) { o.at3(p.r, p.z, a); p.r = Math.abs(p.r + a[1] * T / n) + .01; p.a += a[0] / max(p.r, 2) * T / n; p.z += a[2] * T / n; }
      const k = 4 * i, v = hypot(a[0], a[1]), turn = min(1.3, a[0] / max(p.r, 2) * last), r0 = max(.5, p.r - a[1] * last), fade = min(1, (p.life - p.left) * 4, p.left * 3); this.airB[k] = p.r; this.airB[k + 1] = p.a % TAU; this.airB[k + 2] = max(1, p.z); this.airB[k + 3] = v; this.airA[k] = r0; this.airA[k + 1] = p.a % TAU - turn; this.airA[k + 2] = max(1, p.z - a[2] * last); this.airA[k + 3] = max(0, fade);
    });
  }
  camera(o, w, h) {
    const wide = o.rim * 1.03, up = o.q.base + 120, fov = .52, asp = w / h, T0 = Math.tan(fov / 2), c = cos(this.tilt), s = sin(this.tilt), look = up * .4; let d = wide * Math.sqrt(1 + 1 / (T0 * asp) ** 2); while (d < 60 * wide && (Math.atan2(look + d * s + max(34, o.rim * .05), d * c - wide) - this.tilt > fov * .485 || Math.atan2(up - look - d * s, d * c + wide * .2) + this.tilt > fov * .49)) d *= 1.03; const fit = d; d *= this.near; const eye = [d * c * cos(this.turn), d * c * sin(this.turn), look + d * s], f = [-c * cos(this.turn), -c * sin(this.turn), -s], r = [-f[1], f[0], 0].map(v => -v / c), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], t = Math.tan(fov / 2);
    eye[2] = max(4, eye[2]); return { eye, ex: r.map(v => v * t * asp), ey: u.map(v => v * t), ez: f, clip: [max(2, d - o.rim * 1.7), fit + o.rim * 2.6] };
  }
  use(p, vals) { const { gl } = this; gl.useProgram(p.p); let unit = 0; for (const k in p.u) { const { at, type } = p.u[k], v = vals[k]; if (v === undefined) continue; if (type === gl.FLOAT) gl.uniform1f(at, v); else if (type === gl.INT) gl.uniform1i(at, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v); else if (type === gl.INT_VEC2) gl.uniform2iv(at, v); else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(at, unit++); } } }
  colors() {
    const T = k => rgb(k), paper = T("water"), night = paper[0] < .4, I = T("ink"), dark = night ? T("water") : I, water = T("ts"), brown = T("land-edge"), wood = blend(blend(brown, water, night ? .5 : .42), dark, night ? .25 : .08), td = T("td");
    return { night: night ? 1 : 0, paper: night ? blend(T("land"), I, .22) : paper, land: night ? blend(T("land"), brown, .3) : T("land"), brown, wood, sea: blend(T("shoal"), water, night ? .35 : .42), foam: night ? blend(I, water, .2) : paper, road: night ? blend(paper, td, .55) : blend(paper, td, .5), dark, scale: ["ts", "c1", "c2", "c3", "c4", "c5"].flatMap(T), calm_: T("muted"), roofs: [T("c3"), td, brown, T("c2")].flatMap(c => blend(blend(c, brown, .4), dark, night ? .3 : .12)),
      lit: night ? blend(td, I, .55) : blend(td, paper, .74), shut: night ? blend(td, paper, .5) : blend(td, I, .52), soil: { water: night ? blend(td, I, .5) : blend(td, paper, .55), farm: blend(blend(brown, T("c2"), .2), night ? I : paper, .24), town: blend(blend(brown, td, .45), night ? I : paper, .16), forest: blend(wood, night ? I : brown, .4) } };
  }
  /** Upload the solved flow and draw one picture. */
  draw(o, dt, w, h) {
    if (this.lost) return; const { gl, P } = this, { nr, nz, g, u, w: up, p, rc, top } = o.air, U = nr + 1, start = performance.now(); this.fit(w, h); this.F ??= new Uint16Array(nr * nz * 4); this.Dv ??= new Uint16Array(nr * nz); const far = p[Math.floor(nz * .62) * nr + nr - 1];
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nr; i++, k++) { this.F[4 * k] = half(g[k] / rc[i]); this.F[4 * k + 1] = half(.5 * (u[j * U + i] + u[j * U + i + 1])); this.F[4 * k + 2] = half(up[k]); this.F[4 * k + 3] = half(p[k] - far); this.Dv[k] = half(o.dust[k]); }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_2D, this.tF); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nr, nz, 0, gl.RGBA, gl.HALF_FLOAT, this.F); gl.bindTexture(gl.TEXTURE_2D, this.tD); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, nr, nz, 0, gl.RED, gl.HALF_FLOAT, this.Dv);
    this.things(o, dt); this.fly(o, dt); this.parcels(o, dt); for (const [b, d] of [[this.bSpot, this.spots], [this.bHow, this.hows], [this.bBit, this.bits], [this.bBitHow, this.bitHow], [this.bA, this.airA], [this.bB, this.airB]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); }
    const S = o.q.swirl, R = o.at || o.q.size, C = this.colors(), cam = this.camera(o, w, h), q = o.q.size, many = S < .5 ? 2 : S < .68 ? 3 : S < .86 ? 4 : 5; this.orbit = ((this.orbit ?? 0) + .5 * o.top / R * dt * o.lapse) % TAU; const f = o.over, soils = [C.soil[o.kind], C.soil[o.next]];
    const V = { ...C, ...cam, disc: [o.rim, max(34, o.rim * .05)], way: [o.gone, o.edge, o.time / o.lapse, o.q.move], kinds: [KINDS.indexOf(o.kind), KINDS.indexOf(o.next)], air: [o.L, o.W, top, o.dip ?? 1], F: this.tF, D: this.tD, N: this.tN, scar: this.tScar, bend: [.55 * q * (.4 + o.q.move / (o.spin * .35 + o.q.move + 1)), .15 * q, .5 * o.time / o.lapse, o.q.base], core: [R, o.top], map: this.map ? 1 : 0, sun: [-.42, -.55, .72], rim: o.rim, px: [this.W / 2, this.H / 2], full: this.winds ? 1 : 0,
      sky: [o.q.base, 130, o.time, 2.4 * R / max(8, o.top)], ring: [min(1, max(0, (S - .42) / .22)), many, this.orbit, .3 * R], soil: blend(soils[0], soils[1], f), steps: this.fine > .6 ? 44 : 30, hide: this.winds ? 0 : 1, murk: this.winds ? .2 : 1, grain: this.grain = ((this.grain ?? 0) + .618034) % 1, scene: this.tScene, haze: this.tHaze, deep: this.tDeep };
    // the mark on the ground: clean what has just come in, then keep the larger of old and new
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.viewport(0, 0, 512, 512); const px = 512 / (2 * o.rim), lead = Math.floor((o.gone + o.rim) * px), was = this.lead ?? lead; gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); for (let x = max(was + 1, lead - 511); x <= lead + 1; x++) { gl.scissor(((x % 512) + 512) % 512, 0, 1, 512); gl.clear(gl.COLOR_BUFFER_BIT); } gl.disable(gl.SCISSOR_TEST); this.lead = lead + 1;
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); this.use(P.scar, V); gl.bindVertexArray(this.vQuad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    // land, things, strokes of air
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMany); gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.use(P.land, V); gl.bindVertexArray(this.vLand); gl.drawArrays(gl.TRIANGLES, 0, this.discN);
    for (const [k, what, n] of [["tree", 1, MANY], ["house", 2, MANY], ["bit", 3, this.loose.length]]) { this.use(P.thing, { ...V, what }); gl.bindVertexArray(this.meshes[k].v); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshes[k].n, n); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); this.use(P.air, V); gl.bindVertexArray(this.vAir); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 18, AIRS); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fMany); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fScene); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST);
    // cloud and dust, then both together on the page
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fHaze); gl.viewport(0, 0, this.w2, this.h2); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindVertexArray(this.vQuad); this.use(P.mist, V); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clear(gl.COLOR_BUFFER_BIT); this.use(P.last, V); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); this.took = performance.now() - start;
  }
}
