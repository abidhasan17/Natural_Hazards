// A path-traced picture that lives. It comes in separate layers: sunlight, sky light, light from a storm cloud above, and for every
// pixel how far away it is and whether it is water, tree or sky. Light adds up, so the page can shade the sun with moving clouds, take
// it away for a stormy night or let lightning flash, and the result is as right as the picture itself. Water is a perfect mirror in the
// picture; its waves, its color and the glitter are made here.
import { program, wrap, empty, Noise } from "./gl.js";
const V = `const vec2 Q[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); out vec2 s; void main() { s = Q[gl_VertexID]; gl_Position = vec4(s, 0., 1.); }`;
const F = `
in vec2 s; out vec4 o; uniform sampler2D sunT, skyT, boltT, msunT, mskyT, mboltT, dataT, mistT, wordT, noise, waves;
uniform vec4 fit, crop; uniform vec3 move, eye, sun, axR, axU, axF, wSun, wSky, wBolt, air, fogC, scale, mscale, deep, sunC; uniform vec2 lens, reach, size; uniform vec4 lamp, cloud, word, wordAt; uniform float time, wind, haze, fogIn, glint, mistM, night, expose, still, blur;
float n1(vec2 p) { return texture(noise, p).r; }
vec2 on(vec2 p) { return (p - crop.xy) * crop.zw; }                                                      // place in the picture to place in the part that is loaded
float far(vec2 p) { float d = texture(dataT, on(p)).r; return d > .992 ? 60000. : reach.x * exp(d * 1.0204 * log(reach.y / reach.x)); }
vec3 ray(vec2 p) { return vec3((p.x * 2. - 1.) * lens.x, (1. - p.y * 2.) * lens.y, 1.); }                    // right, up, forward
vec3 dec(sampler2D t, vec2 p, float k, float b) { return (exp(texture(t, on(p), b).rgb * k) - 1.) / 80.; }                    // pictures hold log(1 + 80 x) / k
vec3 light(vec2 p, float shade, float bolt) { vec3 c = dec(skyT, p, scale.y, blur) * wSky; if (wSun.r + wSun.g > .001) c += dec(sunT, p, scale.x, blur) * wSun * shade; if (bolt > .001) c += dec(boltT, p, scale.z, 0.) * wBolt * bolt; return c; }
vec3 mirrored(vec2 p, float shade, float bolt) { vec3 c = dec(mskyT, p, mscale.y, 0.) * wSky; if (wSun.r + wSun.g > .001) c += dec(msunT, p, mscale.x, 0.) * wSun * shade; if (bolt > .001) c += dec(mboltT, p, mscale.z, 0.) * wBolt * bolt; return c; }
float cloudy(vec2 w) { vec2 q = w * .000145 + vec2(time * .00125, time * .0005); float a = n1(q) * .62 + n1(q * 2.3 + .37) * .26 + n1(q * 5.1 + .71) * .12; return smoothstep(.50, .64, a); }
// A word as an upright sheet in the landscape. w: which way one looks, up: from what height (below zero for the mirror image).
vec4 lettering(vec3 w, float up) { float t = wordAt.w / max(dot(w.xy, normalize(axF.xy)), .05); vec2 q = vec2(dot(w, axR) * t - wordAt.x, up + w.z * t - wordAt.y) / wordAt.z; q = q * vec2(1., word.y) + .5; if (word.x < .003 || q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return vec4(0.); float a = texture(wordT, vec2(q.x, 1. - q.y)).a * word.x; return vec4(vec3(1., .99, .95) * mix(8., 1.5, night) / expose * mix(.62, 1., smoothstep(-.1, .8, q.y)) * (1. + 1.6 * wBolt) * a, a); }
vec3 film(vec3 c) { const mat3 A = mat3(.842479, .0423303, .0423756, .0784336, .878468, .0784336, .0792237, .0791661, .879143), I = mat3(1.19687, -.0528969, -.0529716, -.0980209, 1.15190, -.0980434, -.0990297, -.0989612, 1.15107); vec3 v = clamp((log2(max(A * c, 1e-10)) + 12.47393) / 16.5, 0., 1.), a = v * v, b = a * a; v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232; v = pow(clamp(v, 0., 1.), vec3(1.12)); float l = dot(v, vec3(.2126, .7152, .0722)); v = l + (v - l) * 1.18; return clamp(I * v, 0., 1.); }
void main() {
  vec2 p0 = fit.xy + vec2(s.x, -s.y) * fit.zw, p = p0; for (int i = 0; i < 4; i++) { vec3 d = ray(p); float z = far(p) / length(d), k = min(1. / z, 1. / 150.); p = .5 + (p0 - .5) * (1. - min(move.z * k, .45)) + move.xy * k; } p = clamp(p, .0008, .9992);
  vec4 D = texture(dataT, on(p)); vec3 d = ray(p); float dist = far(p), wet = D.g, leaf = D.b * (1. - wet); vec3 rd = normalize(d), w = axR * rd.x + axU * rd.y + axF * rd.z; if (wet > .5) dist = min(eye.z / max(-w.z, .0004), 30000.); vec3 P = eye + w * min(dist, 60000.);
  // trees: near ones move their crowns, on far slopes one sees the gusts run through the forest
  float gust = 0.; if (leaf > .02) { vec2 g = P.xy * .0011 - vec2(time * .011, -time * .004) * (.4 + wind * .09); gust = smoothstep(.46, .70, n1(g) * .65 + n1(g * 2.7 + .3) * .35); float a = still * (.6 + wind * .11) * (.35 + gust) * min(1.4, 300. / dist); vec2 j = vec2(sin(time * 1.7 + P.x * .23 + P.z * .11) + .6 * sin(time * 2.9 + P.y * .31), .25 * sin(time * 2.3 + P.x * .17)) * a / size * 1.15; vec2 q = p + j * leaf; if (texture(dataT, on(q)).b > .5) p = q; }
  float shade = mix(1., .24, cloudy(P.xy - sun.xy / max(sun.z, .15) * P.z)) ; vec2 m = (s - cloud.xy) * vec2(size.x / size.y, 1.); shade *= 1. - cloud.w * exp(-dot(m, m) / (cloud.z * cloud.z)); if (dist > 50000.) shade = 1.;
  float near = lamp.w * exp(-dot(m, m) * lamp.z), bolt = wBolt.r + near; vec3 c;
  vec4 letters = lettering(w, eye.z); if (letters.a > 0. && dist * dot(w.xy, normalize(axF.xy)) < wordAt.w) letters *= 0.;
  if (wet > .02) {
    float cosv = max(-w.z, .004), foot = dist / size.y * 2. * lens.y / cosv; vec2 q = P.xy, t = vec2(time, time * .55); float patchy = texture(waves, q * .00021 + t * .0007).b * .65 + texture(waves, q * .00083 - t * .0011).b * .35, calm = (.0060 + wind * .0021) * mix(.30, 1.9, smoothstep(.36, .66, patchy));
    // three sizes of the same wave field, each on its way; what is too small to see at this distance becomes blur instead
    vec2 a = texture(waves, q / 260. - t * .0075).rg - .5, b = texture(waves, mat2(.8, .6, -.6, .8) * q / 83. - t * .021).rg - .5, e = texture(waves, mat2(.28, -.96, .96, .28) * q / 23. - t * .062).rg - .5; vec2 n = (a * .8 + b + e * 1.1) * calm * 5.2 * .8; float rough = calm * (.45 + 1.5 * smoothstep(.12, 2.6, foot));
    // the slope of a wave turns the mirrored ray by twice as much: sideways a little, up and down a lot
    vec2 f = normalize(w.xy), across = vec2(f.y, -f.x), turn = vec2(dot(n, across), dot(n, f)), at = p + vec2(turn.x * .55 / lens.x, turn.y * 1.0 / lens.y) * .5; vec3 mir = vec3(0.); float sum = 0.; vec4 lr = vec4(0.);
    for (int i = -3; i <= 3; i++) { float u = float(i) / 3.; vec2 h = clamp(at + vec2(0., u * rough * 1.5 / lens.y), .002, .998); float g = exp(-u * u * 1.6); mir += mirrored(h, .85, bolt) * g; vec3 r = ray(h), v = axR * r.x + axU * r.y + axF; v.z = -v.z; lr += lettering(v, -eye.z) * g; sum += g; }
    mir /= sum; lr /= sum; mir = mix(mir, lr.rgb / max(lr.a, .001), lr.a); float sunny = texture(mistT, on(p)).b * shade, F = .02 + .98 * pow(1. - min(1., cosv + rough * .9), 5.); vec3 body = deep * (wSky * .9 + wSun * .75 * sunny + wBolt * bolt * .35); c = mix(body, mir, clamp(F, 0., 1.));
    // glitter: how many wave facets here have just the slope that sends the sun to the eye (Cox and Munk's idea), toned down to what a camera keeps
    if (sunny > .003) { vec3 h = normalize(sun - w); vec2 g = h.xy / max(h.z, .05) - n * 1.5; float v = calm * 1.5 + .006, D2 = exp(-dot(g, g) / (2. * v * v)) / (6.283 * v * v), tw = .25 + 1.6 * smoothstep(.50, .78, texture(waves, q / 7.1 - t * .2).r) + 1.2 * smoothstep(.60, .80, texture(waves, q / 31. + t * .05).g); c += sunC * wSun * min(D2 * .030 * F * tw / max(cosv, .06), 14.) * sunny * glint; }
    // where trees or the shore share a pixel with the water, the picture of the land holds just their part
    c = light(p, shade, bolt) + wet * c;
  } else c = light(p, shade, bolt) * (1. + leaf * (gust - .3) * .14 * still);
  vec3 a = 1. - exp(-min(dist, 45000.) * (dist > 50000. ? 0. : 1.) * vec3(1.0e-5, 1.5e-5, 2.5e-5) * haze); c = c * (1. - a) + air * vec3(.36, .44, .55) * a * (wSky + wBolt * bolt * .6);
  vec2 mq = p + (vec2(n1(p * 1.9 + time * vec2(.0021, .0011)), n1(p * 1.9 + .5 - time * .0016)) - .5) * .020 + vec2(sin(time * .012) * .004, 0.); vec4 M = texture(mistT, on(mq)); float ma = clamp(M.r * mistM, 0., 1.); c = mix(c, (air * .40 * wSky + sunC * wSun * M.g * .85 * mix(.5, 1., shade) + wBolt * bolt * .8), ma);
  c = mix(c, letters.rgb / max(letters.a, .001), letters.a); float seen = mix(min(dist, 26000.), wordAt.w, letters.a); float fog = 1. - exp(-seen * fogIn); c = mix(c, fogC * (wSky + wSun * .25 + wBolt * bolt), fog);
  c = film(c * expose); vec2 e = s * vec2(.62, .72); c *= 1. - .16 * smoothstep(.55, 1.25, dot(e, e)); float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453); o = vec4(c + (g - .5) * .012, 1.);
}`;

const rad = Math.PI / 180;
/** A picture as a texture; `lin`: no smaller versions (for the map of distances). */
async function image(gl, url, lin) { const r = await fetch(url); if (!r.ok) throw new Error(url); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }), t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); if (!lin) gl.generateMipmap(gl.TEXTURE_2D); wrap(gl, gl.CLAMP_TO_EDGE, lin ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR); b.close(); return t; }

export class Living {
  /** base: folder with views.json and waves.webp; kind: which set of pictures, "" full size, "small" half of it, "tall" the middle for phones held upright. */
  constructor(gl, base, kind = "") {
    this.gl = gl; this.base = base; this.kind = kind; this.p = program(gl, V, F); this.vao = gl.createVertexArray(); this.sets = new Map(); this.t = 0; this.wind = 6; this.blank = empty(gl, 15); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); const N = 512, d = new Uint8Array(N * N), L = [8, 16, 32, 64, 128].map((n, i) => new Noise(n, 71 + i)); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = Math.max(0, Math.min(255, 255 * (0.5 + 1.5 * (L.reduce((s, n, i) => s + n.at(x * n.n / N, y * n.n / N) * [0.36, 0.26, 0.18, 0.12, 0.08][i], 0) - 0.5))));
    this.noise = empty(gl, 6, gl.REPEAT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); wrap(gl, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  /** The wave field, once for all views. */
  async sea() { this.waves ??= await image(this.gl, this.base + "waves.webp"); const gl = this.gl; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, this.waves); wrap(gl, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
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
    const gl = this.gl, s = this.sets.get(o.name), v = this.views[o.name]; if (!s?.t || !this.waves) return false; s.used = performance.now(); const { p, u } = this.p, yaw = v.yaw * rad, pit = v.pitch * rad, tx = Math.tan(v.fov * rad / 2), ty = tx * v.h / v.w, A = o.W / o.H, B = v.w / v.h, over = 0.955, fw = (A > B ? 1 : A / B) * over, fh = (A > B ? B / A : 1) * over; const fx = Math.min(1 - fw / 2, Math.max(fw / 2, A > B ? 0.5 : o.focus ?? v.focus ?? 0.5)), fy = Math.min(1 - fh / 2, Math.max(fh / 2, v.middle ?? 0.5)); const F3 = [Math.cos(yaw) * Math.cos(pit), Math.sin(yaw) * Math.cos(pit), Math.sin(pit)], R = [Math.sin(yaw), -Math.cos(yaw), 0], U = [-Math.cos(yaw) * Math.sin(pit), -Math.sin(yaw) * Math.sin(pit), Math.cos(pit)];
    gl.useProgram(p); [...s.t, o.word?.t ?? this.blank, this.noise, this.waves].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); ["sunT", "skyT", "boltT", "msunT", "mskyT", "mboltT", "dataT", "mistT", "wordT", "noise", "waves"].forEach((k, i) => gl.uniform1i(u[k], i)); const n = o.night, day = 1 - n, m = (a, b) => a.map((x, i) => x * day + b[i] * n);
    gl.uniform4f(u.fit, fx, fy, fw / 2, fh / 2); const [c0, c1] = this.kind === "tall" ? v.tall : [0, 1]; gl.uniform4f(u.crop, c0, 0, 1 / (c1 - c0), 1); gl.uniform3f(u.move, (o.move?.[0] ?? 0) / (2 * tx), -(o.move?.[1] ?? 0) / (2 * ty), o.move?.[2] ?? 0); gl.uniform3fv(u.eye, v.eye); gl.uniform3fv(u.sun, v.sunDir); gl.uniform3fv(u.axR, R); gl.uniform3fv(u.axU, U); gl.uniform3fv(u.axF, F3); gl.uniform2f(u.lens, tx, ty); gl.uniform2fv(u.reach, v.reach); gl.uniform2f(u.size, o.W, o.H); gl.uniform3fv(u.scale, v.scale); gl.uniform3fv(u.mscale, v.mscale); gl.uniform3fv(u.air, v.air); gl.uniform3fv(u.fogC, o.fogColor ?? v.air); gl.uniform3fv(u.sunC, v.sunColor); gl.uniform3fv(u.deep, v.deep ?? [0.0065, 0.026, 0.029]);
    gl.uniform3fv(u.wSun, m([1, 1, 1], [0.012, 0.016, 0.020])); gl.uniform3fv(u.wSky, m([1, 1, 1], [0.040, 0.056, 0.066])); const b = (o.bolt ?? 0); gl.uniform3f(u.wBolt, b * 0.95, b, b * 1.02); gl.uniform4fv(u.lamp, o.lamp ?? [0, 0, 1, 0]); gl.uniform4fv(u.cloud, o.cloud ?? [9, 9, 1, 0]); gl.uniform4f(u.word, o.word?.on ?? 0, o.word?.ratio ?? 1, 0, 0); gl.uniform4fv(u.wordAt, o.word?.at ?? [0, 0, 1, 500]);
    gl.uniform1f(u.time, this.t); gl.uniform1f(u.wind, this.wind); gl.uniform1f(u.haze, (v.haze ?? 1) * (1 + 0.8 * n)); gl.uniform1f(u.fogIn, o.fog ?? 0); gl.uniform1f(u.glint, v.glint ?? 1); gl.uniform1f(u.mistM, (v.mist ?? 1) * (1 + 0.25 * n)); gl.uniform1f(u.night, n); gl.uniform1f(u.expose, (v.expose ?? 1) * (1 + 0.5 * n)); gl.uniform1f(u.still, o.still ? 0 : 1); gl.uniform1f(u.blur, o.blur ?? -0.25); gl.viewport(0, 0, o.W, o.H); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
  }
}
