// Small helpers around WebGL 2.
/**
 * Compiles programs without holding up the page: all are handed over at once, and the results are asked for only when the graphics
 * driver says that they are there (on Windows a large one can take half a second). Each pair: vertex shader, fragment shader.
 */
export async function compile(gl, ...pairs) {
  const side = gl.getExtension("KHR_parallel_shader_compile"), P = pairs.map(pair => { const p = gl.createProgram(), parts = pair.map((src, i) => { const q = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(q, "#version 300 es\nprecision highp float; precision highp int;\n" + src); gl.compileShader(q); gl.attachShader(p, q); return q; }); gl.linkProgram(p); return [p, parts]; });
  if (side) for (let k = 0; k < 800 && !gl.isContextLost() && P.some(([p]) => !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR)); k++) await new Promise(go => setTimeout(go, 15));
  return P.map(([p, parts]) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map(q => gl.getShaderInfoLog(q)).join("") || gl.getProgramInfoLog(p) || "no program");
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace("[0]", "")] = gl.getUniformLocation(p, name); } return { p, u };
  });
}
export function wrap(gl, edge, min = gl.LINEAR) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
export function empty(gl, unit, edge = gl.CLAMP_TO_EDGE) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); wrap(gl, edge); return t; }

/** The same number for the same place, 0 to 1. */
export const hash = (x, y, k = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Smooth noise that repeats every `n` steps, as a table. */
export class Noise {
  constructor(n = 64, seed = 1) { this.n = n; this.t = new Float32Array(n * n); for (let i = 0; i < n * n; i++) this.t[i] = hash(i % n, Math.floor(i / n), seed); }
  at(x, y) { const n = this.n, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v), i = ((a % n) + n) % n, j = ((b % n) + n) % n, i1 = (i + 1) % n, j1 = (j + 1) % n, t = this.t; const p = t[j * n + i] + (t[j * n + i1] - t[j * n + i]) * s, r = t[j1 * n + i] + (t[j1 * n + i1] - t[j1 * n + i]) * s; return p + (r - p) * q; }
}
