// A path-traced picture that lives. It comes in separate layers: sunlight, sky light, light from a storm cloud above, and for every
// pixel how far away it is and whether it is water, tree or sky. Light adds up, so the page can shade the sun with moving clouds, take
// it away for a stormy night or let lightning flash, and the result is as right as the picture itself. Water is a perfect mirror in the
// picture; its waves, its color and the glitter are made here.
// Two passes, to spare the graphics card: what is soft by nature (water, shadows of clouds) is worked out on a picture of half the
// size, and the second pass puts it together with the sharp layers of the land at the full size.
import { compile, wrap, empty, Noise } from "./gl.js";
const V = `const vec2 Q[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); out vec2 s; void main() { s = Q[gl_VertexID]; gl_Position = vec4(s, 0., 1.); }`;
const SHARED = `
in vec2 s; out vec4 o; uniform sampler2D sunT, skyT, boltT, msunT, mskyT, mboltT, dataT, mistT, wordT, noise, waves, softT;
uniform vec4 fit, crop; uniform vec3 move, eye, sun, axR, axU, axF, wSun, wSky, wBolt, air, fogC, scale, mscale, deep, sunC; uniform vec2 lens, reach, size; uniform vec4 lamp, cloud, word, wordAt; uniform float time, wind, haze, fogIn, glint, mistM, night, expose, still, blur;
float n1(vec2 p) { return texture(noise, p).r; }
vec2 on(vec2 p) { return (p - crop.xy) * crop.zw; }                                                      // place in the picture to place in the part that is loaded
float far(float d) { return d > .992 ? 60000. : reach.x * exp(d * reach.y); }
vec3 ray(vec2 p) { return vec3((p.x * 2. - 1.) * lens.x, (1. - p.y * 2.) * lens.y, 1.); }                    // right, up, forward
vec3 open(vec3 c, float k) { return (exp(c * k) - 1.) / 80.; }                                               // pictures hold log(1 + 80 x) / k
const float K = 7.1554;                                                                                       // the same for the half-size pass, for light up to 16
// Where in the picture this point of the screen looks: near things move more than far ones when the camera does.
vec2 place() { vec2 p0 = fit.xy + vec2(s.x, -s.y) * fit.zw, p = p0; if (dot(move, move) > 1e-9) for (int i = 0; i < 2; i++) { float k = min(1. / far(texture(dataT, on(p)).r), 1. / 150.); p = .5 + (p0 - .5) * (1. - min(move.z * k, .45)) + move.xy * k; } return clamp(p, .0008, .9992); }
// A word as an upright sheet in the landscape. w: which way one looks, up: from what height (below zero for the mirror image).
vec4 lettering(vec3 w, float up) { if (word.x < .003) return vec4(0.); float t = wordAt.w / max(dot(w.xy, normalize(axF.xy)), .05); vec2 q = vec2(dot(w, axR) * t - wordAt.x, up + w.z * t - wordAt.y) / wordAt.z; q = q * vec2(1., word.y) + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return vec4(0.); float a = texture(wordT, vec2(q.x, 1. - q.y)).a * word.x; return vec4(vec3(1., .99, .95) * mix(8., 1.5, night) / expose * mix(.62, 1., smoothstep(-.1, .8, q.y)) * (1. + 1.6 * wBolt) * a, a); }
float around() { vec2 m = (s - cloud.xy) * vec2(size.x / size.y, 1.); return dot(m, m); }
`;
// First pass: in the three colors the water, in the fourth how much sun gets through the clouds.
const SOFT = SHARED + `
float cloudy(vec2 w) { vec2 q = w * .000145 + vec2(time * .00125, time * .0005); return smoothstep(.50, .64, n1(q) * .68 + n1(q * 2.9 + .37) * .32); }
void main() {
  vec2 p = place(); vec3 w = ray(p); w = normalize(axR * w.x + axU * w.y + axF * w.z); vec4 D = texture(dataT, on(p)); float wet = D.g, dist = wet > .5 ? min(eye.z / max(-w.z, .0004), 30000.) : far(D.r), m = around(); vec3 P = eye + w * dist;
  float shade = dist > 50000. ? 1. : mix(1., .24, cloudy(P.xy - sun.xy / max(sun.z, .15) * P.z)) * (1. - cloud.w * exp(-m / (cloud.z * cloud.z))); vec3 c = vec3(0.);
  // a little past the shore as well, so that the sharp picture finds color up to its own edge
  if (wet < .02) { vec2 e = 2.5 * fit.zw / size; wet = max(max(texture(dataT, on(p + vec2(e.x, 0.))).g, texture(dataT, on(p - vec2(e.x, 0.))).g), max(texture(dataT, on(p + vec2(0., e.y))).g, texture(dataT, on(p - vec2(0., e.y))).g)); }
  if (wet > .02 && w.z < -.0004) {
    dist = min(eye.z / -w.z, 30000.); float cosv = max(-w.z, .004), foot = dist / size.y * 2. * lens.y / cosv, bolt = wBolt.r + lamp.w * exp(-m * lamp.z); vec2 q = (eye + w * dist).xy, t = vec2(time, time * .55); float calm = (.0060 + wind * .0021) * mix(.30, 1.9, smoothstep(.36, .66, texture(waves, q * .00021 + t * .0007).b * .65 + texture(waves, q * .00083 - t * .0011).b * .35));
    // three sizes of the same wave field, each on its way; what is too small to see at this distance becomes blur instead
    vec2 a = texture(waves, q / 260. - t * .0075).rg - .5, b = texture(waves, mat2(.8, .6, -.6, .8) * q / 83. - t * .021).rg - .5, e = texture(waves, mat2(.28, -.96, .96, .28) * q / 23. - t * .062).rg - .5, n = (a * .8 + b + e * 1.1) * calm * 4.16; float rough = calm * (.45 + 1.5 * smoothstep(.12, 2.6, foot));
    // the slope of a wave turns the mirrored ray by twice as much: sideways a little, up and down a lot
    vec2 f = normalize(w.xy), at = p + vec2(dot(n, vec2(f.y, -f.x)) * .55 / lens.x, dot(n, f) / lens.y) * .5; vec3 a0 = vec3(0.), a1 = a0, a2 = a0; float sum = 0.; vec4 lr = vec4(0.);
    for (int i = -2; i <= 2; i++) { float u = float(i) * .5, g = exp(-u * u * 1.6); vec2 h = clamp(at + vec2(0., u * rough * 1.5 / lens.y), .002, .998), k = on(h); a0 += texture(mskyT, k).rgb * g; if (wSun.g > .002) a1 += texture(msunT, k).rgb * g; if (bolt > .001) a2 += texture(mboltT, k).rgb * g; if (word.x > .003) { vec3 r = ray(h), v = axR * r.x + axU * r.y + axF; v.z = -v.z; lr += lettering(v, -eye.z) * g; } sum += g; }
    vec3 mir = open(a0 / sum, mscale.y) * wSky; if (wSun.g > .002) mir += open(a1 / sum, mscale.x) * wSun * .85; if (bolt > .001) mir += open(a2 / sum, mscale.z) * wBolt * bolt;
    lr /= sum; mir = mix(mir, lr.rgb / max(lr.a, .001), lr.a); float sunny = texture(mistT, on(p)).b * shade, F = .02 + .98 * pow(1. - min(1., cosv + rough * .9), 5.); vec3 body = deep * (wSky * .9 + wSun * .75 * sunny + wBolt * bolt * .35); c = mix(body, mir, clamp(F, 0., 1.));
    // glitter: how many wave facets here have just the slope that sends the sun to the eye (Cox and Munk's idea), toned down to what a camera keeps
    if (sunny > .003) { vec3 h = normalize(sun - w); vec2 g = h.xy / max(h.z, .05) - n * 1.5; float v = calm * 1.5 + .006, D2 = exp(-dot(g, g) / (2. * v * v)) / (6.283 * v * v); if (D2 > .05) { float tw = .25 + 1.6 * smoothstep(.50, .78, texture(waves, q / 7.1 - t * .2).r) + 1.2 * smoothstep(.60, .80, b.y + .5); c += sunC * wSun * min(D2 * .030 * F * tw / max(cosv, .06), 14.) * sunny * glint; } }
  }
  float r = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5; o = vec4(log(1. + min(c, 16.) * 80.) / K + r / 255., shade);
}`;
// Second pass: the land as sharp as the picture is, the water from the first pass with its finest ripples on top, mist, words, fog, and the curve of a film.
const SHARP = SHARED + `
vec3 film(vec3 c) { const mat3 A = mat3(.842479, .0423303, .0423756, .0784336, .878468, .0784336, .0792237, .0791661, .879143), I = mat3(1.19687, -.0528969, -.0529716, -.0980209, 1.15190, -.0980434, -.0990297, -.0989612, 1.15107); vec3 v = clamp((log2(max(A * c, 1e-10)) + 12.47393) / 16.5, 0., 1.), a = v * v, b = a * a; v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232; v = pow(clamp(v, 0., 1.), vec3(1.12)); float l = dot(v, vec3(.2126, .7152, .0722)); v = l + (v - l) * 1.18; return clamp(I * v, 0., 1.); }
void main() {
  vec2 p = place(); vec4 D = texture(dataT, on(p)), S = texture(softT, s * .5 + .5); vec3 w = ray(p); w = normalize(axR * w.x + axU * w.y + axF * w.z); float wet = D.g, leaf = D.b * (1. - wet), dist = wet > .5 ? min(eye.z / max(-w.z, .0004), 30000.) : far(D.r), lift = 1.;
  // trees: near ones move their crowns, on far slopes one sees the gusts run through the forest
  if (leaf > .02 && still > 0.) { vec3 P = eye + w * dist; float gust = smoothstep(.44, .70, n1(P.xy * .0016 - vec2(time * .011, -time * .004) * (.4 + wind * .09))); lift += leaf * (gust - .3) * .14; if (dist < 1200.) { vec2 j = vec2(sin(time * 1.7 + P.x * .23 + P.z * .11) + .6 * sin(time * 2.9 + P.y * .31), .25 * sin(time * 2.3 + P.x * .17)) * (.6 + wind * .11) * (.35 + gust) * min(1.4, 300. / dist) / size * 1.15, q = p + j * leaf; if (texture(dataT, on(q)).b > .5) p = q; } }
  vec2 k = on(p); float bolt = lamp.w > .0001 || wBolt.r > .0001 ? wBolt.r + lamp.w * exp(-around() * lamp.z) : 0.; vec3 c = open(texture(skyT, k, blur).rgb, scale.y) * wSky; if (wSun.g > .002) c += open(texture(sunT, k, blur).rgb, scale.x) * wSun * S.a; if (bolt > .001) c += open(texture(boltT, k).rgb, scale.z) * wBolt * bolt; c *= lift;
  // where trees or the shore share a pixel with the water, the picture of the land holds just their part
  if (wet > .003) { vec2 q = (eye + w * dist).xy; float f = clamp(1.3 - dist / 2600., 0., 1.), r = f > 0. ? texture(waves, q / 9.3 - vec2(time, time * .55) * .11).r - .5 : 0.; c += wet * open(S.rgb, K) * (1. + r * f * .95); }
  vec3 a = dist > 50000. ? vec3(0.) : 1. - exp(-dist * vec3(1.0e-5, 1.5e-5, 2.5e-5) * haze); c = c * (1. - a) + air * vec3(.36, .44, .55) * a * (wSky + wBolt * bolt * .6);
  vec4 M = texture(mistT, k + vec2(sin(p.y * 7. + time * .021) + sin(p.x * 11. - time * .017), sin(p.x * 9. + time * .013)) * .0035); float ma = min(M.r * mistM, 1.); if (ma > .003) c = mix(c, air * .40 * wSky + sunC * wSun * M.g * .85 * mix(.5, 1., S.a) + wBolt * bolt * .8, ma);
  float flat_ = dot(w.xy, normalize(axF.xy)), seen = min(dist, 26000.); if (dist * flat_ >= wordAt.w) { vec4 l = lettering(w, eye.z); c = mix(c, l.rgb / max(l.a, .001), l.a); seen = mix(seen, wordAt.w, l.a); }
  if (fogIn > 0.) c = mix(c, fogC * (wSky + wSun * .25 + wBolt * bolt), 1. - exp(-seen * fogIn));
  c = film(c * expose); vec2 e = s * vec2(.62, .72); c *= 1. - .16 * smoothstep(.55, 1.25, dot(e, e)); float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453); o = vec4(c + (g - .5) * .012, 1.);
}`;

const rad = Math.PI / 180;
// Pictures go to the graphics card one by one, each in a pause between two frames: all at once they would hold up the page.
let line = Promise.resolve(); const turn = () => line = line.then(() => new Promise(go => document.hidden ? setTimeout(go) : requestAnimationFrame(() => setTimeout(go))));
/** A picture as a texture; `lin`: no smaller versions (for the map of distances). */
async function image(gl, url, lin) { const r = await fetch(url); if (!r.ok) throw new Error(url); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); await turn(); const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); if (!lin) gl.generateMipmap(gl.TEXTURE_2D); wrap(gl, gl.CLAMP_TO_EDGE, lin ? gl.LINEAR : gl.LINEAR_MIPMAP_NEAREST); b.close(); return t; }

const NAMES = ["sunT", "skyT", "boltT", "msunT", "mskyT", "mboltT", "dataT", "mistT", "wordT", "noise", "waves", "softT"];
export class Living {
  /** base: folder with views.json and waves.webp; kind: which set of pictures, "" full size, "small" half of it, "tall" the middle for phones held upright. */
  constructor(gl, base, kind = "") {
    this.gl = gl; this.base = base; this.kind = kind; this.vao = gl.createVertexArray(); this.sets = new Map(); this.t = 0; this.wind = 6; this.blank = empty(gl, 15); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); const N = 256, d = new Uint8Array(N * N), L = [8, 16, 32, 64].map((n, i) => new Noise(n, 71 + i)); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = Math.max(0, Math.min(255, 255 * (0.5 + 1.5 * (L.reduce((s, n, i) => s + n.at(x * n.n / N, y * n.n / N) * [0.40, 0.28, 0.19, 0.13][i], 0) - 0.5))));
    this.noise = empty(gl, 15, gl.REPEAT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); wrap(gl, gl.REPEAT, gl.LINEAR_MIPMAP_NEAREST);
    this.soft = empty(gl, 15); this.room = gl.createFramebuffer(); this.fine = 0.5; this.half = [0, 0];
  }
  /** Compiles the two passes without holding up the page. */
  async ready() { [this.first, this.second] = await compile(this.gl, [V, SOFT], [V, SHARP]); const { gl } = this; for (const { p, u } of [this.first, this.second]) { gl.useProgram(p); NAMES.forEach((k, i) => gl.uniform1i(u[k], i)); } }
  /** The wave field, once for all views. */
  async sea() { this.waves ??= await image(this.gl, this.base + "waves.webp"); const gl = this.gl; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, this.waves); wrap(gl, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
  async about() { return this.views ??= await (await fetch(this.base + "views.json")).json(); }
  /** Change to another set of pictures, for example when a phone is turned. */
  use(kind) { if (kind === this.kind) return; this.kind = kind; for (const s of this.sets.values()) s.t?.forEach(t => this.gl.deleteTexture(t)); this.sets.clear(); }
  /** Loads a view once; gives back a promise. Only the last few stay in memory. */
  get(name) {
    let s = this.sets.get(name); if (s) { s.used = performance.now(); return s.ready; } s = { used: performance.now() }; this.sets.set(name, s);
    s.ready = Promise.all([["sun"], ["sky"], ["bolt"], ["msun"], ["msky"], ["mbolt"], ["data", true], ["mist"]].map(([k, lin]) => image(this.gl, `${this.base}${this.kind && this.kind + "/"}${name}-${k}.webp`, lin))).then(t => { s.t = t; for (const [k, q] of [...this.sets].filter(([, q]) => q.t).sort((a, b) => b[1].used - a[1].used).slice(3)) { q.t.forEach(x => this.gl.deleteTexture(x)); this.sets.delete(k); } return s; }).catch(e => { this.sets.delete(name); throw e; }); return s.ready;
  }
  has(name) { return !!this.sets.get(name)?.t; }
  /** o: name, W, H (pixels), aspect of the picture kept, focus 0..1, move [x, y, push] in meters, night 0..1, bolt, fog, lamp, cloud, word */
  draw(o) {
    const gl = this.gl, s = this.sets.get(o.name), v = this.views[o.name]; if (!s?.t || !this.waves || !this.second) return false; s.used = performance.now(); const yaw = v.yaw * rad, pit = v.pitch * rad, tx = Math.tan(v.fov * rad / 2), ty = tx * v.h / v.w, A = o.W / o.H, B = v.w / v.h, over = 0.955, fw = (A > B ? 1 : A / B) * over, fh = (A > B ? B / A : 1) * over; const fx = Math.min(1 - fw / 2, Math.max(fw / 2, A > B ? 0.5 : o.focus ?? v.focus ?? 0.5)), fy = Math.min(1 - fh / 2, Math.max(fh / 2, v.middle ?? 0.5)); const F3 = [Math.cos(yaw) * Math.cos(pit), Math.sin(yaw) * Math.cos(pit), Math.sin(pit)], R = [Math.sin(yaw), -Math.cos(yaw), 0], U = [-Math.cos(yaw) * Math.sin(pit), -Math.sin(yaw) * Math.sin(pit), Math.cos(pit)];
    const n = o.night, day = 1 - n, m = (a, b) => a.map((x, i) => x * day + b[i] * n), b = o.bolt ?? 0, w = Math.max(2, Math.round(o.W * this.fine)), h = Math.max(2, Math.round(o.H * this.fine)), [c0, c1] = this.kind === "tall" ? v.tall : [0, 1];
    [...s.t, o.word?.t ?? this.blank, this.noise, this.waves].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, this.soft); if (this.half[0] !== w || this.half[1] !== h) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.half = [w, h]; gl.bindFramebuffer(gl.FRAMEBUFFER, this.room); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.soft, 0); }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao);
    for (const [{ p, u }, frame, W, H] of [[this.first, this.room, w, h], [this.second, null, o.W, o.H]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, frame ? this.blank : this.soft); gl.viewport(0, 0, W, H); gl.useProgram(p);
      gl.uniform4f(u.fit, fx, fy, fw / 2, fh / 2); gl.uniform4f(u.crop, c0, 0, 1 / (c1 - c0), 1); gl.uniform3f(u.move, (o.move?.[0] ?? 0) / (2 * tx), -(o.move?.[1] ?? 0) / (2 * ty), o.move?.[2] ?? 0); gl.uniform3fv(u.eye, v.eye); gl.uniform3fv(u.sun, v.sunDir); gl.uniform3fv(u.axR, R); gl.uniform3fv(u.axU, U); gl.uniform3fv(u.axF, F3); gl.uniform2f(u.lens, tx, ty); gl.uniform2f(u.reach, v.reach[0], 1.0204 * Math.log(v.reach[1] / v.reach[0])); gl.uniform2f(u.size, W, H); gl.uniform3fv(u.scale, v.scale); gl.uniform3fv(u.mscale, v.mscale); gl.uniform3fv(u.air, v.air); gl.uniform3fv(u.fogC, o.fogColor ?? v.air); gl.uniform3fv(u.sunC, v.sunColor); gl.uniform3fv(u.deep, v.deep ?? [0.0065, 0.026, 0.029]);
      gl.uniform3fv(u.wSun, m([1, 1, 1], [0.012, 0.016, 0.020])); gl.uniform3fv(u.wSky, m([1, 1, 1], [0.040, 0.056, 0.066])); gl.uniform3f(u.wBolt, b * 0.95, b, b * 1.02); gl.uniform4fv(u.lamp, o.lamp ?? [0, 0, 1, 0]); gl.uniform4fv(u.cloud, o.cloud ?? [9, 9, 1, 0]); gl.uniform4f(u.word, o.word?.on ?? 0, o.word?.ratio ?? 1, 0, 0); gl.uniform4fv(u.wordAt, o.word?.at ?? [0, 0, 1, 1e9]);
      gl.uniform1f(u.time, this.t); gl.uniform1f(u.wind, this.wind); gl.uniform1f(u.haze, (v.haze ?? 1) * (1 + 0.8 * n)); gl.uniform1f(u.fogIn, o.fog ?? 0); gl.uniform1f(u.glint, v.glint ?? 1); gl.uniform1f(u.mistM, (v.mist ?? 1) * (1 + 0.25 * n)); gl.uniform1f(u.night, n); gl.uniform1f(u.expose, (v.expose ?? 1) * (1 + 0.5 * n)); gl.uniform1f(u.still, o.still ? 0 : 1); gl.uniform1f(u.blur, o.blur ?? -0.25); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return true;
  }
}
