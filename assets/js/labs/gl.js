// What the three-dimensional pictures share: WebGL 2 plumbing, a camera that goes around a round
// piece of land, buffers for the picture and for the mist over it, colors from the page.

import { ink } from "../state.js";

export const { sin, cos, min, max, hypot, abs, sqrt, PI, exp, floor, round } = Math, TAU = 2 * Math.PI;
export const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const rgb = t => ink(t).match(/[\d.]+/g).slice(0, 3).map(v => v / 255), blend = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
/** A number as a 16-bit float, for textures that every WebGL 2 can filter. */
export const half = (() => { const f = new Float32Array(1), i = new Int32Array(f.buffer); return v => { f[0] = v; const x = i[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = (x >> 13) & 1023; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | m; }; })();

export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
`;
export const VIEW = `uniform vec3 eye, ex, ey, ez; uniform vec2 clip;
vec4 put(vec3 p) { vec3 d = p - eye; float z = dot(d, ez); return vec4(dot(d, ex) / dot(ex, ex), dot(d, ey) / dot(ey, ey), z * (clip.y + clip.x) / (clip.y - clip.x) - 2. * clip.x * clip.y / (clip.y - clip.x), z); }
`;
export const HASH = `float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
`;
export const FLAT_V = HEAD + `in vec2 at; out vec2 q; void main() { q = at; gl_Position = vec4(at, 0, 1); }`;
const LAST_F = HEAD + `in vec2 q; out vec4 o; uniform sampler2D scene, haze; void main() { vec2 u = q * .5 + .5; vec4 a = texture(scene, u), b = texture(haze, u); o = b + a * (1. - b.a); }`;

/** Noise that repeats, three sizes in one, two kinds side by side: the texture of cloud, dust and smoke. */
export function noise(rnd, n = 40) {
  const make = c => { const g = Float32Array.from({ length: c * c * c }, rnd); return (x, y, z) => { const X = x * c / n, Y = y * c / n, Z = z * c / n, i = X | 0, j = Y | 0, k = Z | 0, s = t => t * t * (3 - 2 * t), a = s(X - i), b = s(Y - j), d = s(Z - k), at = (p, q, r) => g[((r % c) * c + (q % c)) * c + (p % c)], m = (u, v, f) => u + (v - u) * f; return m(m(m(at(i, j, k), at(i + 1, j, k), a), m(at(i, j + 1, k), at(i + 1, j + 1, k), a), b), m(m(at(i, j, k + 1), at(i + 1, j, k + 1), a), m(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), a), b), d); }; };
  const A = [make(5), make(10), make(20)], B = [make(5), make(10), make(20)], out = new Uint8Array(n * n * n * 2); let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const F of [A, B]) out[o++] = 255 * min(1, max(0, (F[0](x, y, z) * .55 + F[1](x, y, z) * .29 + F[2](x, y, z) * .16 - .5) * 1.7 + .5));
  return { n, out };
}

/** Trees, houses and loose pieces as triangles: position, normal, part. All stand on z = 0 and are about 1 across. */
export function meshes() {
  const M = { tree: [], house: [], bit: [] }, tri = (m, part, a, b, c) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = hypot(...k) || 1; for (const p of [a, b, c]) M[m].push(...p, ...k.map(v => v / l), part); }, four = (m, part, a, b, c, d) => { tri(m, part, a, b, c); tri(m, part, a, c, d); };
  for (let i = 0; i < 6; i++) { const a = TAU * i / 6, b = TAU * (i + 1) / 6, A = [cos(a), sin(a)], B = [cos(b), sin(b)]; tri("tree", 0, [...A.map(v => v * .8), .26], [...B.map(v => v * .8), .26], [0, 0, 1.02]); tri("tree", 0, [...B.map(v => v * .8), .26], [...A.map(v => v * .8), .26], [0, 0, .2]); if (i % 2) four("tree", 1, [A[0] * .13, A[1] * .13, 0], [B[0] * .13, B[1] * .13, 0], [B[0] * .13, B[1] * .13, .3], [A[0] * .13, A[1] * .13, .3]); }
  const box = (m, part, x, y, z0, z1) => { const c = [[-x, -y], [x, -y], [x, y], [-x, y]]; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; four(m, part, [...p, z0], [...q, z0], [...q, z1], [...p, z1]); } four(m, part, [-x, -y, z1], [x, -y, z1], [x, y, z1], [-x, y, z1]); }; box("house", 1, .5, .5, 0, .42);
  const e = .56, l = .42, h = .82; four("house", 2, [-e, -e, l], [e, -e, l], [e, 0, h], [-e, 0, h]); four("house", 2, [e, e, l], [-e, e, l], [-e, 0, h], [e, 0, h]); tri("house", 2, [-e, e, l], [-e, -e, l], [-e, 0, h]); tri("house", 2, [e, -e, l], [e, e, l], [e, 0, h]); box("bit", 0, .5, .5, -.5, .5); four("bit", 0, [-.5, .5, -.5], [.5, .5, -.5], [.5, -.5, -.5], [-.5, -.5, -.5]);
  return M;
}

export class Painter {
  /** Null where the browser has no WebGL 2. */
  static on(canvas, ...more) { const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" }); return gl ? new this(canvas, gl, ...more) : null; }
  constructor(canvas, gl) {
    Object.assign(this, { canvas, gl, turn: -1.15, tilt: .13, near: 1, fine: 1 });
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.build(); });
  }
  program(v, f) {
    const { gl } = this, shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, "")] = { at: gl.getUniformLocation(p, a.name), type: a.type }; } return { p, u };
  }
  buffer(data, use) { const { gl } = this, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use ?? gl.STATIC_DRAW); return b; }
  /** list: [name, buffer, numbers per vertex, stride, offset, once per copy]. */
  vao(prog, list) { const { gl } = this, v = gl.createVertexArray(); gl.bindVertexArray(v); for (const [name, b, size, stride, off, div] of list) { const l = gl.getAttribLocation(prog.p, name); if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, off * 4); if (div) gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); return v; }
  tex(filter, wrap = this.gl.CLAMP_TO_EDGE) { const { gl } = this, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [["MIN_FILTER", filter], ["MAG_FILTER", filter], ["WRAP_S", wrap], ["WRAP_T", wrap]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], v); return t; }
  tex3(wrap = this.gl.REPEAT) { const { gl } = this, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); for (const [k, v] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", wrap], ["WRAP_T", wrap], ["WRAP_R", wrap]]) gl.texParameteri(gl.TEXTURE_3D, gl["TEXTURE_" + k], v); return t; }
  /** A grid of numbers as a texture, 1 or 4 to a point. store holds the 16-bit copy. */
  grid(t, data, w, h, store, four = false) { const { gl } = this; for (let i = 0; i < data.length; i++) store[i] = half(data[i]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, four ? gl.RGBA16F : gl.R16F, w, h, 0, four ? gl.RGBA : gl.RED, gl.HALF_FLOAT, store); }
  /** Buffers, noise and the last pass, the same for every picture. */
  common(rnd) {
    const { gl } = this, N = noise(rnd); this.tN = this.tex3(); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, N.n, N.n, N.n, 0, gl.RG, gl.UNSIGNED_BYTE, N.out);
    this.pLast = this.program(FLAT_V, LAST_F); this.quad = this.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); this.vQuad = this.vao(this.pLast, [["at", this.quad, 2, 2, 0]]);
    this.tScene = this.tex(gl.LINEAR); this.tDeep = this.tex(gl.NEAREST); this.tHaze = this.tex(gl.LINEAR); this.fMany = gl.createFramebuffer(); this.fScene = gl.createFramebuffer(); this.fHaze = gl.createFramebuffer(); this.rC = gl.createRenderbuffer(); this.rD = gl.createRenderbuffer(); this.size = "";
  }
  /** Buffers of the right size. The mist is drawn smaller, and smaller still on a slow machine. */
  fit(w, h) {
    const { gl } = this, big = min(1, sqrt(2.4e6 / (w * h))), W = max(2, round(w * big)), H = max(2, round(h * big)), k = min(1, sqrt(2.6e5 * this.fine / (W * H))), a = max(2, round(W * k)), b = max(2, round(H * k)), key = `${W}x${H}x${a}`; if (key === this.size) return; this.size = key; Object.assign(this, { W, H, w2: a, h2: b });
    const plane = (t, inner, W, H, form, type) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, W, H, 0, form, type, null); }; plane(this.tScene, gl.RGBA8, W, H, gl.RGBA, gl.UNSIGNED_BYTE); plane(this.tDeep, gl.DEPTH_COMPONENT24, W, H, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT); plane(this.tHaze, gl.RGBA8, a, b, gl.RGBA, gl.UNSIGNED_BYTE);
    const many = min(4, gl.getParameter(gl.MAX_SAMPLES)); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.RGBA8, W, H); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.DEPTH_COMPONENT24, W, H);
    const F = gl.FRAMEBUFFER; gl.bindFramebuffer(F, this.fMany); gl.framebufferRenderbuffer(F, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rC); gl.framebufferRenderbuffer(F, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rD); gl.bindFramebuffer(F, this.fScene); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tScene, 0); gl.framebufferTexture2D(F, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tDeep, 0); gl.bindFramebuffer(F, this.fHaze); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tHaze, 0);
  }
  /** The eye, so that a disc of this radius, `up` above it and `down` below it are all in the picture. look: height aimed at, as a share of up. */
  camera(rim, up, down, w, h, aim = .4) {
    const wide = rim * 1.03, fov = .52, asp = w / h, T = Math.tan(fov / 2), c = cos(this.tilt), s = sin(this.tilt), look = up * aim; let d = wide * sqrt(1 + 1 / (T * asp) ** 2);
    while (d < 60 * wide && (Math.atan2(look + d * s + down, d * c - wide) - this.tilt > fov * .485 || Math.atan2(up - look - d * s, d * c + wide * .2) + this.tilt > fov * .49)) d *= 1.03; const fit = d; d *= this.near;
    const eye = [d * c * cos(this.turn), d * c * sin(this.turn), look + d * s], f = [-c * cos(this.turn), -c * sin(this.turn), -s], r = [f[1] / c, -f[0] / c, 0], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    return this.cam = { eye, ex: r.map(v => v * T * asp), ey: u.map(v => v * T), ez: f, clip: [max(rim * .003, d - rim * 1.7), fit + rim * 2.6] };
  }
  /** Direction of sight through a point of the picture, 0 to 1 from the top left. */
  ray(px, py) { const { ex, ey, ez } = this.cam, a = 2 * px - 1, b = 1 - 2 * py; return [0, 1, 2].map(i => ez[i] + a * ex[i] + b * ey[i]); }
  use(p, vals) { const { gl } = this; gl.useProgram(p.p); let unit = 0; for (const k in p.u) { const { at, type } = p.u[k], v = vals[k]; if (v === undefined) continue; if (type === gl.FLOAT) gl.uniform1f(at, v); else if (type === gl.INT) gl.uniform1i(at, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v); else if (type === gl.INT_VEC2) gl.uniform2iv(at, v); else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(at, unit++); } } }
  /** Start on the solid part of the picture. */
  open() { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMany); gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  /** Finish it, look through the mist (program, values), and put both on the page. */
  close(mist, vals) {
    const { gl, W, H } = this; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fMany); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fScene); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fHaze); gl.viewport(0, 0, this.w2, this.h2); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindVertexArray(this.vQuad); if (mist) { this.use(mist, { ...vals, deep: this.tDeep, N: this.tN, grain: this.grain = ((this.grain ?? 0) + .618034) % 1 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clear(gl.COLOR_BUFFER_BIT); this.use(this.pLast, { scene: this.tScene, haze: this.tHaze }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Colors of the page, by day and by night. */
  colors() {
    const T = rgb, paper = T("water"), night = paper[0] < .4, I = T("ink"), dark = night ? T("water") : I, water = T("ts"), brown = T("land-edge"), wood = blend(blend(brown, water, night ? .5 : .42), dark, night ? .25 : .08), td = T("td");
    return { night: night ? 1 : 0, paper: night ? blend(T("land"), I, .22) : paper, land: night ? blend(T("land"), brown, .3) : T("land"), brown, wood, sea: blend(T("shoal"), water, night ? .35 : .42), foam: night ? blend(I, water, .2) : paper, road: night ? blend(paper, td, .55) : blend(paper, td, .5), dark, scale: ["ts", "c1", "c2", "c3", "c4", "c5"].flatMap(T), calm_: T("muted"), roofs: [T("c3"), td, brown, T("c2")].flatMap(c => blend(blend(c, brown, .4), dark, night ? .3 : .12)),
      lit: night ? blend(td, I, .55) : blend(td, paper, .74), shut: night ? blend(td, paper, .5) : blend(td, I, .52), td, ink: I };
  }
}
/** Light from the upper left, for everything. */
export const SUN = [-.42, -.55, .72];
