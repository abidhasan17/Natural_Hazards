// Clouds made of particles. Every particle is a soft puff; together they add up to a density, and the density is lit like one body:
// bright where the light reaches it, dark where there is more cloud in the way. The same layer draws the pointer, smoke and ash.
import { compile, wrap, empty, Noise, hash } from "./gl.js";
const PUFF_V = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec4 view; out vec2 c; flat out vec4 k; flat out float r; const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(-1,1), vec2(-1,1), vec2(1,-1), vec2(1,1));
void main() { c = Q[gl_VertexID]; k = vec4(a.w, b.xyz); r = b.w; vec2 s = (a.xy + c * a.z * 1.7 - view.xy) / view.zw * 2. - 1.; gl_Position = vec4(s.x, -s.y, 0, 1); }`;
// Each puff counts as a small ball. Its cover adds up; its slope counts more the nearer it is to the viewer, so the front ones show.
const PUFF_F = `in vec2 c; flat in vec4 k; flat in float r; uniform sampler2D noise; layout(location=0) out vec4 o; layout(location=1) out vec4 m; void main() { vec2 q = c * 1.7; float d = dot(q, q); if (d > 2.89) discard; vec2 n = vec2(texture(noise, c * .11 + vec2(k.w, k.w * 1.7)).r, texture(noise, c * .11 + vec2(k.w * 1.3, k.w + .5)).r) - .5;
  float e = k.x * smoothstep(1.7, .15, sqrt(d) + n.x * .9), z = sqrt(max(0., 1. - d * .42)), w = e * exp(6. * (z + r - 1.4)); o = vec4((q * .62 + n * 1.0) * w, w, e); m = vec4(k.y * e, k.z * e, (z * .5 + r) * w, 0.); }`;
const LIT_V = `const vec2 Q[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); out vec2 q; void main() { vec2 c = Q[gl_VertexID]; q = c * .5 + .5; gl_Position = vec4(c, 0, 1); }`;
const LIT_F = `
in vec2 q; uniform sampler2D body, more, noise; uniform vec2 px; uniform vec3 sun; uniform float time, soft; uniform vec4 at; uniform vec3 bright, dim, spark; out vec4 o;
void main() {
  vec2 p = vec2(q.x, 1. - q.y) * at.zw + at.xy; float n1 = texture(noise, p / 150. + time * vec2(.006, .003)).r, n2 = texture(noise, p / 47. - time * vec2(.008, .005)).r, n3 = texture(noise, p / 17.).r; vec2 w = ((vec2(n1, n2) - .5) * 10. + (vec2(n2, n3) - .5) * 6.) * px; vec4 b = texture(body, q + w), m = texture(more, q + w);
  float D = b.a * (.50 + .62 * n2 + .42 * n3), a = smoothstep(.10, .10 + soft, D); if (a < .004) discard; vec2 s = b.xy / max(b.z, 1e-4); s += (vec2(n3, n2) - .5) * .7; vec3 N = normalize(vec3(s.x, s.y, .55)); float lit = dot(N, normalize(sun)) * .80 + .16 + (n3 - .5) * .18, deep = clamp(m.b / max(b.z, 1e-4), 0., 1.6); lit += (deep - 1.05) * .55; lit = mix(lit, .75, .6 * (1. - a));
  float tone = clamp(m.r / max(b.a, 1e-4), 0., 1.), glow = m.g; vec3 c = mix(dim, bright, smoothstep(.05, .95, lit)); c = mix(c, c * vec3(.40, .42, .44), tone); c += spark * glow; o = vec4(min(c, 1.15) * a, a);
}`;

export class CloudLayer {
  constructor(gl, most = 400, unit = 8) {
    this.gl = gl; this.unit = unit; this.half = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")); gl.getExtension("OES_texture_float_linear");
    this.data = new Float32Array(most * 8); this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); } this.blank = gl.createVertexArray();
    this.body = empty(gl, unit); this.more = empty(gl, unit + 2); this.frame = gl.createFramebuffer(); const N = 128, d = new Uint8Array(N * N), a = new Noise(8, 21), b = new Noise(16, 22), c = new Noise(32, 23), e = new Noise(64, 24); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = 255 * (a.at(x / 16, y / 16) * 0.42 + b.at(x / 8, y / 8) * 0.28 + c.at(x / 4, y / 4) * 0.18 + e.at(x / 2, y / 2) * 0.12);
    this.noise = empty(gl, unit + 1, gl.REPEAT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); wrap(gl, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
  }
  async ready() { [this.puff, this.lit] = await compile(this.gl, [PUFF_V, PUFF_F], [LIT_V, LIT_F]); }
  size(w, h) {
    const gl = this.gl; if (this.w === w && this.h === h) return; this.w = w; this.h = h; gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    for (const [k, t] of [[0, this.body], [2, this.more]]) { gl.activeTexture(gl.TEXTURE0 + this.unit + k); gl.bindTexture(gl.TEXTURE_2D, t); if (this.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.framebufferTexture2D(gl.FRAMEBUFFER, k ? gl.COLOR_ATTACHMENT1 : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); this.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** view: left, top, width, height in page units; out: size of the target in pixels; list(put) calls put(x, y, r, cover, tone, glow, seed, nearness) */
  draw(list, view, out, { time = 0, sun = [-0.62, -0.70, 0.62], bright = [1, 1, 1], dim = [0.50, 0.58, 0.60], soft = 0.42, spark = [1, 0.97, 0.82], clear = false } = {}) {
    const gl = this.gl; let n = 0; const D = this.data, most = D.length / 8; list((x, y, r, d = 0.5, tone = 0, glow = 0, seed = 0, near = 0) => { if (n >= most || d <= 0.002) return; const i = n++ * 8; D[i] = x; D[i + 1] = y; D[i + 2] = r; D[i + 3] = d; D[i + 4] = tone; D[i + 5] = glow; D[i + 6] = seed; D[i + 7] = near; });
    if (n) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame); gl.viewport(0, 0, this.w, this.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(this.puff.p); gl.uniform4fv(this.puff.u.view, view); gl.uniform1i(this.puff.u.noise, this.unit + 1); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 8); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.viewport(0, 0, out[0], out[1]); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } if (!n) return;
    const { p, u } = this.lit; gl.useProgram(p); gl.uniform1i(u.body, this.unit); gl.uniform1i(u.noise, this.unit + 1); gl.uniform1i(u.more, this.unit + 2); gl.uniform2f(u.px, 1 / view[2], 1 / view[3]); gl.uniform3fv(u.sun, sun); gl.uniform1f(u.time, time); gl.uniform1f(u.soft, soft); gl.uniform4f(u.at, view[0], view[1], view[2], view[3]); gl.uniform3fv(u.bright, bright); gl.uniform3fv(u.dim, dim); gl.uniform3fv(u.spark, spark); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.blank); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/**
 * A small cloud that follows the pointer and hangs above it, so it never hides what you point at. The exact spot is a ring drawn by the
 * system itself (see site.css), which cannot lag. The cloud does: it stretches and gathers again; over things you can press it turns
 * into a rain cloud; a press is a flash.
 */
export class Pointer {
  constructor({ count = 150, size = 1, side = false, night = false, roam = false } = {}) {
    this.night = night; this.roam = roam && matchMedia("(hover: none)").matches; this.held = -9;
    this.n = count; this.size = size; this.side = side; this.cx = this.x = innerWidth * 0.62; this.cy = this.y = innerHeight * 0.4; this.speed = this.vx = this.vy = 0; this.on = false; this.hot = 0; this.want = 0; this.calm = 1; this.flash = 0; this.bolt = null; this.t = 0; this.shown = 0; this.quiet = 0;
    // Home places: a handful of lumps, big ones in the middle, and one puff in eight that strays around the edge.
    const L = side ? [[-26, -4, 15], [-8, -15, 20], [13, -19, 22], [32, -6, 15], [2, -3, 20], [20, -2, 17], [-38, 0, 9], [46, 0, 9]] : [[-22, -3, 17], [-2, -11, 19], [17, -7, 18], [6, 8, 19], [-14, 11, 13], [29, 6, 13], [-36, 5, 9], [39, -4, 8]];
    this.P = Array.from({ length: count }, (_, i) => { const stray = i % 8 === 7, l = L[Math.floor(hash(i, 1) ** 0.8 * L.length)], a = hash(i, 7) * 6.283, q = Math.sqrt(hash(i, 8)), R = l[2] * (stray ? 1.55 : 0.80); let hx = l[0] + Math.cos(a) * q * R, hy = l[1] + Math.sin(a) * q * R * (side ? 0.8 : 0.85); if (side) hy = Math.min(hy, 5 + 2 * hash(i, 9)); return { hx, hy, thin: stray ? 0.30 : 1, near: stray ? 0 : Math.sqrt(1 - q * q) * 0.75 * (l[2] / 20) + 0.42 * hash(i, 6), x: this.x, y: this.y, vx: 0, vy: 0, r: (stray ? 3 + 5 * hash(i, 2) : 5 + 6.5 * hash(i, 2) ** 1.3), k: 52 + 150 * hash(i, 3) ** 1.6, s: hash(i, 4), ph: hash(i, 5) * 6.28 }; });
    const c = this.canvas = document.createElement("canvas"); c.id = "cloud"; c.setAttribute("aria-hidden", "true"); Object.assign(c.style, { position: "fixed", left: 0, top: 0, width: "420px", height: "420px", pointerEvents: "none", zIndex: 9000, willChange: "transform" }); const k = this.k = Math.min(1.25, devicePixelRatio || 1); c.width = c.height = Math.round(420 * k); document.body.append(c);
    const gl = this.gl = c.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false }); this.layer = new CloudLayer(gl, count + 60, 0); this.layer.size(Math.round(420 * k * 0.66), Math.round(420 * k * 0.66));
    addEventListener("pointermove", e => this.move(e), { passive: true }); addEventListener("pointerdown", e => { this.move(e); this.strike(); }, { passive: true }); for (const k of ["pointerup", "pointercancel"]) addEventListener(k, e => { if (e.pointerType === "touch") { this.want = 0; if (!this.roam) this.on = false; this.onstir?.(); } }, { passive: true }); document.documentElement.addEventListener("pointerleave", () => { this.on = false; this.onstir?.(); });
  }
  /** True as long as there is something to see moving. */
  get lively() { return this.speed > 14 || this.flash > 0.03 || Math.abs(this.want - this.hot) > 0.04 || Math.abs((this.on ? 1 : 0) - this.shown) > 0.03; }
  move(e) { this.onstir?.(); this.held = this.t; const now = performance.now(), dt = Math.max(8, now - (this.last ?? now - 16)) / 1000; this.last = now; if (!this.on) { this.on = true; this.lx = e.clientX; this.ly = e.clientY; } const vx = (e.clientX - this.lx) / dt, vy = (e.clientY - this.ly) / dt; this.vx += (vx - this.vx) * 0.45; this.vy += (vy - this.vy) * 0.45; this.lx = this.x = e.clientX; this.ly = this.y = e.clientY; this.touch = e.pointerType === "touch";
    const t = e.target?.closest?.("a, button, label, input, select, summary, [data-press]"); this.want = t ? 1 : 0; this.quiet = !t && e.target?.closest?.("p, td, th, li, dd, h1, h2, h3") ? 1 : 0; }
  strike() { this.flash = 1; const cx = this.x + 24, cy = this.y + 16, b = [[cx, cy]]; let x = cx, y = cy; for (let i = 1; i < 5; i++) { x = cx + (this.x - cx) * i / 5 + (Math.random() - 0.5) * 9; y = cy + (this.y - cy) * i / 5 + (Math.random() - 0.5) * 7; b.push([x, y]); } b.push([this.x, this.y]); this.bolt = b; this.onstrike?.(this.x, this.y); }
  step(dt) {
    this.t += dt; if (this.roam && this.t - this.held > 2.5) { const t = this.t * 0.16, x = innerWidth * (0.5 + 0.40 * Math.sin(t)), y = innerHeight * (0.36 + 0.16 * Math.sin(t * 1.7 + 1)), k = Math.min(1, dt * 0.9); this.on = this.touch = true; this.x += (x - this.x) * k; this.y += (y - this.y) * k; }
    const fade = Math.exp(-dt * 7); this.vx *= fade; this.vy *= fade; this.hot += (this.want - this.hot) * Math.min(1, dt * 7); this.calm += ((this.quiet ? 0.42 : 1) - this.calm) * Math.min(1, dt * 5); this.flash *= Math.exp(-dt * 9); this.shown += ((this.on ? 1 : 0) - this.shown) * Math.min(1, dt * 6);
    const z = this.size * (1 - 0.16 * this.hot), ax = this.x + (this.side ? 8 : 30) * z, ay = this.y + (this.side ? -30 : 23) * z; let sx = 0, sy = 0, fast = 0;
    for (const p of this.P) { const w = this.t * (0.5 + p.s * 0.5) + p.ph, tx = ax + p.hx * z + Math.sin(w) * 4, ty = ay + p.hy * z + Math.cos(w * 1.27) * 3, c = 2 * 0.62 * Math.sqrt(p.k); p.vx += ((tx - p.x) * p.k - p.vx * c) * dt; p.vy += ((ty - p.y) * p.k - p.vy * c) * dt; p.x += p.vx * dt; p.y += p.vy * dt; sx += p.x; sy += p.y; fast = Math.max(fast, Math.abs(p.vx) + Math.abs(p.vy)); }
    this.cx = sx / this.n; this.cy = sy / this.n; this.speed = fast;
  }
  draw() {
    const x0 = Math.round(this.cx - 210), y0 = Math.round(this.cy - 210); this.canvas.style.transform = `translate(${x0}px,${y0}px)`; this.canvas.style.opacity = (this.shown * this.calm).toFixed(3);
    this.layer.draw(put => { for (const p of this.P) { const v = Math.hypot(p.vx, p.vy), thin = 1 / (1 + v / 900), edge = Math.max(0, 1 - Math.hypot(p.x - this.cx, p.y - this.cy) / 200); put(p.x, p.y, p.r * this.size * (1 + v / 2600), 0.42 * thin * p.thin * Math.min(1, edge * 3), this.hot * (0.45 + 0.4 * Math.max(0, (p.y - this.cy) / 20 + 0.4)), this.flash * 0.10 + (this.night ? 0.05 * Math.max(0, Math.sin(this.t * 1.9 + p.hx * 0.09) * Math.sin(this.t * 5.3 + p.hx * 0.05)) : 0), p.s, p.near); } if (this.bolt && this.flash > 0.12) { const b = this.bolt; for (let i = 0; i < b.length - 1; i++) for (let k = 0; k < 7; k++) { const u = k / 7; put(b[i][0] + (b[i + 1][0] - b[i][0]) * u, b[i][1] + (b[i + 1][1] - b[i][1]) * u, 1.9, 0.5, 0, 2.2 * this.flash, 0.5, 2); } } }, [x0, y0, 420, 420], [this.canvas.width, this.canvas.height], { time: this.t, clear: true, ...(this.night ? { bright: [0.80, 0.86, 0.82], dim: [0.13, 0.18, 0.18] } : { bright: [1, 1, 1], dim: [0.47, 0.56, 0.58] }) });
  }
}
