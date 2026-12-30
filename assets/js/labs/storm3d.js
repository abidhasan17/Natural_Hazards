// The hurricane of cyclone.js in three dimensions: sea and land sliding by below, the wind at 10 m in
// strokes or as a map, a pennant where the gauge stands, and the cloud, looked through ray by ray.
// Everything here is in kilometers; heights are drawn `lift` times too tall.

import { Painter, HEAD, VIEW, HASH, FLAT_V, SUN, TAU, sin, cos, min, max, hypot, blend, half, seeded } from "./gl.js";
import { NR, NA } from "./cyclone.js";

const AIRS = 2400, rnd = seeded(21);
const WIND = `uniform sampler2D W; vec4 gale(vec2 p) { float s = log(length(p) / 20. + 1.) / ${Math.log(31).toFixed(6)}; return texture(W, vec2(atan(p.y, p.x) / 6.283185 + ${(0.5 / NA).toFixed(6)}, (s * ${NR - 1}. + .5) / ${NR}.)); }     // outward, around, speed at 10 m, land or sea
`;
const LAND_V = HEAD + VIEW + `in vec3 at; uniform vec2 disc; out vec3 P; void main() { P = vec3(at.xy * disc.x, at.z * disc.y); gl_Position = put(P); }`;
const LAND_F = HEAD + VIEW + HASH + WIND + `
in vec3 P; out vec4 o; uniform vec2 disc, spot; uniform vec4 way, body; uniform int soil; uniform vec3 paper, land, brown, wood, sea, foam, road, dark, scale[6], mark; uniform sampler2D scar; uniform float map, night, hide;   // way: gone, the coast, seconds, 1 if there is one
float line(float x, float w) { float d = fwidth(x) * .8 + 1e-4; return 1. - smoothstep(w - d, w + d, abs(x)); }
float coast(float y) { return way.y + 14. * sin(y * .021) + 7. * sin(y * .063 + 1.3) + 3. * sin(y * .17 + .4); }
vec3 dry(vec2 g) {
  float a = vn(g * .024), b = vn(g * .085 + 7.), c = vn(g * .31 + 3.), river = abs(vn(g * .016 + 40.) + .12 * (c - .5) - .5); vec3 k;
  if (soil == 1) { k = mix(land, brown, .06 + .26 * b); k = mix(k, wood, .62 * smoothstep(.5, .64, .55 * a + .45 * c)); }
  else if (soil == 2) { k = mix(mix(land, wood, .3 * a), road, .55 * smoothstep(.36, .6, .5 * b + .5 * c)); k = mix(k, paper, .3 * smoothstep(.62, .8, c)); }
  else { k = mix(wood, dark, .16 + .3 * b); k = mix(k, land, .4 * smoothstep(.66, .78, .5 * a + .5 * c)); }
  return mix(k, mix(sea, dark, .1), .85 * (1. - smoothstep(.004, .009 + fwidth(river), river)));
}
vec3 wet(vec2 g, vec2 p, float v) {
  float r = length(p), st = vn(vec2(atan(p.y, p.x) * 9. + 6. * log(r + 1.), r * .16 - way.z * .5)), n = vn(g * .05); vec3 c = mix(sea, dark, .06 + .14 * n);
  return mix(c, foam, clamp(smoothstep(12., 62., v) * (.2 + .6 * smoothstep(.35, .8, st)), 0., .8));
}
int step_(float v) { return v < 17.49 ? -1 : v < 32.92 ? 0 : v < 42.7 ? 1 : v < 49.39 ? 2 : v < 58.13 ? 3 : v < 70.48 ? 4 : 5; }
void main() {
  vec2 g = vec2(P.x + way.x, P.y); float cut = way.w > .5 ? g.x - coast(P.y) : -1e4;
  if (P.z < -.01) { float d = -P.z / disc.y; vec3 c = cut < 0. ? mix(sea, dark, .22 + .4 * d) : mix(brown, dark, .3 + .45 * d); o = vec4(mix(c, dark, .2 * line(fract(d * 4.) - .5, .06)), 1.); return; }
  float r = length(P.xy), v = gale(P.xy).b; vec3 c = mix(wet(g, P.xy, v), dry(g), smoothstep(-.4, .4, cut / max(fwidth(cut), .02))); c = mix(c, night > .5 ? foam : dark, .55 * line(cut, .7) * step(-900., cut));
  if (map > .5) { float m = map > 1.5 ? 100. * texture(scar, g / (2. * disc.x)).r : v; int e = step_(m); if (e >= 0) c = mix(c, scale[e], .84); float w = fwidth(m); for (int i = 0; i < 6; i++) { float lim = i == 0 ? 17.49 : i == 1 ? 32.92 : i == 2 ? 42.7 : i == 3 ? 49.39 : i == 4 ? 58.13 : 70.48; c = mix(c, dark, .3 * (1. - smoothstep(0., 1.3, abs(m - lim) / max(w, 1e-4)))); } }
  c *= 1. - .3 * hide * body.w * (1. - smoothstep(.3, .75, r / body.y)) * mix(1., smoothstep(.4, .8, r / body.x), body.z);
  float ring = length(P.xy - spot) - disc.x * .012; c = mix(c, mark, line(ring, disc.x * .0035)); c = mix(c, dark, .35 * smoothstep(disc.x * .992, disc.x, r)); o = vec4(c, 1.);
}`;
// the highest wind each spot has had; the picture is glued to the ground and new ground comes in clean
const SCAR_F = HEAD + WIND + `in vec2 q; out vec4 o; uniform vec4 way; uniform vec2 disc; void main() { vec2 e = q * .5 + .5; float s = 2. * disc.x; vec2 p = vec2(mod(e.x * s - way.x + disc.x, s) - disc.x, mod(e.y * s + disc.x, s) - disc.x); o = vec4(length(p) < disc.x ? gale(p).b / 100. : 0.); }`;
const AIR_V = HEAD + VIEW + `in vec2 at; in vec4 from; in vec4 to; uniform vec2 px; uniform vec3 foam, dark; uniform float map; out vec4 C; out float e;
vec4 spot_(float f) { vec3 p = mix(from.xyz, to.xyz, f); return put(vec3(p.x * cos(p.y), p.x * sin(p.y), p.z)); }
void main() { vec4 a = spot_(at.x), b = spot_(at.x < .5 ? at.x + .04 : at.x - .04); if (a.w < clip.x || from.w <= 0.) { gl_Position = vec4(2, 2, 2, 1); return; } vec2 d = (b.xy / b.w - a.xy / a.w) * px; float l = length(d); d = l > .0001 ? d / l * (at.x < .5 ? 1. : -1.) : vec2(1, 0);
  a.xy += vec2(-d.y, d.x) * at.y * (map > .5 ? 1.5 : 1.2) / px * a.w; gl_Position = a; C = vec4(map > .5 ? dark : foam, from.w * (map > .5 ? .62 : .5 * smoothstep(8., 45., to.w)) * (.15 + .85 * at.x)); e = at.y; }`;
const AIR_F = HEAD + `in vec4 C; in float e; out vec4 o; void main() { o = vec4(C.rgb, 1.) * C.a * smoothstep(1., .5, abs(e)); }`;
// a pole with a pennant: share of its height, then steps across and up the page in pixels, then which part
const FLAG_V = HEAD + VIEW + `in vec4 at; uniform vec2 px, spot; uniform float pole; uniform vec3 ink_, mark; out vec3 C; void main() { gl_Position = put(vec3(spot, at.x * pole)); gl_Position.xy += at.yz / px * gl_Position.w; C = at.w > .5 ? mark : ink_; }`;
const FLAG_F = HEAD + `in vec3 C; out vec4 o; void main() { o = vec4(C, 1.); }`;

const MIST_F = HEAD + VIEW + `in vec2 q; out vec4 o; uniform sampler2D deep; uniform sampler3D N; uniform vec2 disc; uniform vec4 body, sky, gyre; uniform vec3 sun, lit, shut; uniform int steps; uniform float grain, hide;
// body: radius of the strongest wind, radius of the cloud, how open the eye is, how much cloud; sky: lift, seconds, seconds a pattern lives, how far the bands have turned; gyre: fastest cloud, km a second here; how tight; size of the puffs
float puff(vec3 p, float turn, float k, float lot) { float a = turn * k * sky.z, c = cos(a), s = sin(a); vec3 w = vec3(mat2(c, -s, s, c) * p.xy, p.z * 3.2) + lot; return texture(N, w / gyre.z).r * .6 + texture(N, w.zxy / (gyre.z * .37) + .37).g * .4; }
float cloud(vec3 p) {
  float r = length(p.xy) + .01, a = atan(p.y, p.x), lr = log(r / body.x), far = r / body.y, z = p.z, x = pow(body.x / max(r, .4 * body.x), gyre.y), turn = gyre.x * sqrt(x * exp(1. - x)) / max(r, .4 * body.x), t = sky.y / sky.z, A = fract(t), B = fract(t + .5), w = 1. - abs(2. * A - 1.);
  float n = mix(puff(p, turn, B, 19.1 * mod(floor(t + .5), 9.)), puff(p, turn, A, 7.7 * mod(floor(t), 11.) + 50.), w);
  float arm = .5 + .5 * cos(2. * (a + 2.4 * lr - sky.w)), arms = .5 + .5 * cos(5. * (a + 3. * lr - 1.15 * sky.w) + 1.), core = body.x * 1.9 / body.y;
  float solid = 1. - smoothstep(core * .8, core * 1.5, far + (n - .5) * .3 - .2 * (arm - .5)), band = smoothstep(.5, .82, .64 * arm + .24 * arms + (n - .5) * 1.1 + .06) * (1. - smoothstep(.62, 1., far + (n - .5) * .4)), much = max(solid, band);
  float wall = (r / body.x - .6 - .028 * z) + (n - .5) * .3, open = smoothstep(-.1, .12, wall); much *= mix(1., open, body.z);
  float top = mix(15.5, 7., smoothstep(.15, .95, far)) + (n - .5) * 7. + 1.6 * (arm - .5) - 4. * (1. - much), d = much * (.5 + n) * smoothstep(.3, 1.3, z) * (1. - smoothstep(-1.8, .5, z - top));
  d = max(d, body.z * (1. - open) * .5 * smoothstep(.5, .74, n) * smoothstep(.3, .8, z) * (1. - smoothstep(1.3, 2.2, z)));
  d += .12 * smoothstep(10., 12., z) * (1. - smoothstep(13., 15., z)) * (1. - smoothstep(.5, 1.12, far)) * mix(1., open, body.z) * smoothstep(.3, .75, n);
  return d * body.w * smoothstep(.99, .88, r / disc.x);
}
void main() {
  vec3 v = ez + q.x * ex + q.y * ey; float a = dot(v.xy, v.xy), b = dot(eye.xy, v.xy), R = disc.x * .985, c = dot(eye.xy, eye.xy) - R * R, h = b * b - a * c, top = 19. * sky.x; o = vec4(0); if (h <= 0. || hide <= 0.) return; h = sqrt(h); float s0 = max((-b - h) / a, clip.x), s1 = (-b + h) / a, za = -eye.z / v.z, zb = (top - eye.z) / v.z; s0 = max(s0, min(za, zb)); s1 = min(s1, max(za, zb));
  float z = texture(deep, q * .5 + .5).r * 2. - 1.; s1 = min(s1, 2. * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x))); if (s1 <= s0) return; float ds = (s1 - s0) / float(steps), len = length(v), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + grain), T = 1., thick = 42. / disc.x; vec3 C = vec3(0), to = vec3(sun.xy, sun.z / sky.x) * disc.x * .035;
  for (int i = 0; i < steps; i++) {
    vec3 p = eye + v * (s0 + (float(i) + j) * ds); p.z /= sky.x; float d = cloud(p), k = d * thick; if (k * ds * len < .003) continue; float e = cloud(p + to), light = clamp(.22 + 1.05 * (d - e) + .5 * smoothstep(2., 15., p.z), 0., 1.);
    float al = 1. - exp(-k * ds * len); C += T * al * mix(shut, lit, light); T *= 1. - al; if (T < .02) break;
  }
  o = vec4(C, 1. - T);
}`;

export class Storm3D extends Painter {
  constructor(canvas, gl) { super(canvas, gl); Object.assign(this, { map: 0, tilt: 0.85, near: 0.95, spot: [0, 0], bands: 0, clock: 0 }); this.build(); }
  build() {
    const { gl } = this; this.common(rnd); this.P = { land: this.program(LAND_V, LAND_F), scar: this.program(FLAT_V, SCAR_F), air: this.program(AIR_V, AIR_F), flag: this.program(FLAG_V, FLAG_F), mist: this.program(FLAT_V, MIST_F) };
    const disc = [], n = 160; for (let i = 0; i < n; i++) { const a = TAU * i / n, b = TAU * (i + 1) / n, A = [cos(a), sin(a)], B = [cos(b), sin(b)]; disc.push(0, 0, 0, ...A, 0, ...B, 0, ...A, 0, ...A, -1, ...B, 0, ...B, 0, ...A, -1, ...B, -1); } this.discN = disc.length / 3; this.vLand = this.vao(this.P.land, [["at", this.buffer(new Float32Array(disc)), 3, 3, 0]]);
    this.airA = new Float32Array(AIRS * 4); this.airB = new Float32Array(AIRS * 4); this.bA = this.buffer(this.airA, gl.DYNAMIC_DRAW); this.bB = this.buffer(this.airB, gl.DYNAMIC_DRAW); this.vAir = this.vao(this.P.air, [["at", this.buffer(new Float32Array(Array.from({ length: 9 }, (_, i) => [i / 8, -1, i / 8, 1]).flat())), 2, 2, 0], ["from", this.bA, 4, 4, 0, 1], ["to", this.bB, 4, 4, 0, 1]]);
    this.vFlag = this.vao(this.P.flag, [["at", this.buffer(new Float32Array([0, -1.6, 0, 0, 0, 1.6, 0, 0, 1, -1.6, 0, 0, 1, -1.6, 0, 0, 0, 1.6, 0, 0, 1, 1.6, 0, 0, 1, 1.6, 0, 1, 1, 1.6, -22, 1, 1, 40, -11, 1])), 4, 4, 0]]);
    this.tW = this.tex(gl.LINEAR, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.data = new Float32Array(NR * NA * 4); this.store = new Uint16Array(NR * NA * 4);
    this.tScar = this.tex(gl.LINEAR, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.fScar = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tScar, 0); this.clean(); this.air = Array.from({ length: AIRS }, () => ({ left: 0 }));
  }
  /** Forget the highest wind so far. */
  clean() { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.viewport(0, 0, 512, 512); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.lead = undefined; }
  static rim(o) { return 200 + 2.4 * o.q.size / 1000; }
  /** Where a point of the picture meets the ground, km from the storm, or null. */
  pick(px, py, rim) { if (!this.cam) return null; const e = this.cam.eye, d = this.ray(px, py); if (d[2] >= 0) return null; const s = -e[2] / d[2], x = e[0] + d[0] * s, y = e[1] + d[1] * s; return hypot(x, y) < rim ? [x, y] : null; }
  /** Bits of air at 10 m, each drawing the way it went past the storm in the last moment. */
  parcels(o, dt, rim) {
    const T = dt * o.lapse, w = [0, 0], c = o.q.move, last = (this.map ? 0.2 : 0.1) * o.lapse, z = rim * 0.004, R = o.q.size / 1000; this.air.forEach((p, i) => {
      if ((p.left -= dt) <= 0 || p.r > rim * 0.98 || p.r < 1) { p.r = rnd() < 0.35 ? R * (0.4 + 2 * rnd()) : rim * 0.97 * Math.sqrt(rnd()); p.a = TAU * rnd(); p.left = p.life = 1.4 + 2.6 * rnd(); }
      const ca = cos(p.a), sa = sin(p.a); o.wind(p.r * ca * 1000, p.r * sa * 1000, w); const v = hypot(w[0], w[1]), X = w[0] - c, out = X * ca + w[1] * sa, round = -X * sa + w[1] * ca; p.r = max(0.5, p.r + out * T / 1000); p.a += round * T / 1000 / max(p.r, 2);
      const k = 4 * i, fade = min(1, (p.life - p.left) * 3, p.left * 2.5); this.airB[k] = p.r; this.airB[k + 1] = p.a % TAU; this.airB[k + 2] = z; this.airB[k + 3] = v; this.airA[k] = max(0.5, p.r - out * last / 1000); this.airA[k + 1] = p.a % TAU - min(1.2, round * last / 1000 / max(p.r, 2)); this.airA[k + 2] = z; this.airA[k + 3] = max(0, fade);
    });
  }
  /** One picture. gauge: [x, y] in km from the storm. */
  draw(o, dt, w, h, gauge) {
    if (this.lost) return; const { gl, P, data } = this, { u, v, s } = o.out, start = performance.now(), rim = Storm3D.rim(o), R = o.q.size / 1000; this.fit(w, h); for (let k = 0; k < NR * NA; k++) { data[4 * k] = u[k]; data[4 * k + 1] = v[k]; data[4 * k + 2] = s[k]; data[4 * k + 3] = o.soil[k] > 0 ? 1 : 0; } this.grid(this.tW, data, NA, NR, this.store, true); if (this.rimWas !== rim) { this.clean(); this.rimWas = rim; }
    this.parcels(o, dt, rim); for (const [b, d] of [[this.bA, this.airA], [this.bB, this.airB]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); }
    const lift = this.lift = rim * 0.15 / 16, top = 17 * lift, down = rim * 0.055, C = this.colors(), cam = this.camera(rim, top, down, w, h, 0.05), fast = o.vm * o.part * 0.5 * o.lapse / 1000, turn = r => { const x = (R / r) ** o.q.tight; return fast * Math.sqrt(x * Math.exp(1 - x)) / r; }, now = o.top, ease = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }; this.clock += dt; this.bands = (this.bands + turn(3 * R) * 1.1 * dt) % (TAU * 20);
    const white = C.night ? blend(C.td, C.ink, 0.72) : blend(C.paper, [1, 1, 1], 0.6), shade = C.night ? blend(C.td, C.paper, 0.45) : blend(C.td, C.sea, 0.28), V = { ...C, ...cam, W: this.tW, scar: this.tScar, disc: [rim, down], way: [o.gone / 1000, o.edge / 1000, this.clock, o.ashore ? 1 : 0], soil: { farm: 1, town: 2, forest: 3 }[o.land], map: this.map, hide: this.map ? 0 : 1, sun: SUN, spot: gauge, pole: top * 1.3, px: [this.W / 2, this.H / 2], ink_: C.ink, mark: C.mark ?? [0.72, 0.1, 0.45],
      body: [R, min(rim * 0.97, 110 + 2.9 * R + 40 * (2 - o.q.tight)), ease(30, 44, now), ease(8, 26, now)], sky: [lift, this.clock, 2.6 / max(0.4, turn(R)), this.bands], gyre: [fast, o.q.tight, rim * 0.52, 0], lit: white, shut: shade, steps: this.fine > 0.6 ? 46 : 30 };
    // the highest wind so far: clean the ground that has just come in, then keep the larger of old and new
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fScar); gl.viewport(0, 0, 512, 512); const px = 512 / (2 * rim), lead = Math.floor((o.gone / 1000 + rim) * px), was = this.lead ?? lead; gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); for (let x = max(was + 1, lead - 511); x <= lead + 1; x++) { gl.scissor(((x % 512) + 512) % 512, 0, 1, 512); gl.clear(gl.COLOR_BUFFER_BIT); } gl.disable(gl.SCISSOR_TEST); this.lead = lead + 1;
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); this.use(P.scar, V); gl.bindVertexArray(this.vQuad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    this.open(); this.use(P.land, V); gl.bindVertexArray(this.vLand); gl.drawArrays(gl.TRIANGLES, 0, this.discN); if (hypot(...gauge) < rim * 0.985) { this.use(P.flag, V); gl.bindVertexArray(this.vFlag); gl.drawArrays(gl.TRIANGLES, 0, 9); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); this.use(P.air, V); gl.bindVertexArray(this.vAir); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 18, AIRS); gl.depthMask(true); gl.disable(gl.BLEND); this.close(!this.map && P.mist, V); this.took = performance.now() - start;
  }
}
