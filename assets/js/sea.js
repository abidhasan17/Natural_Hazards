// Travel times of a tsunami. In water much shallower than the wave is long, and that is every ocean, the front moves
// at the square root of gravity times depth. Its way over the seafloor is followed with the fast marching method.

import { load } from "./state.js";

const W = 1440, H = 720, RAD = Math.PI / 180, DEG = 111.195, G = 9.81; let kept;
/** Depth of the sea every quarter of a degree, from north to south and from 180 W eastward: square roots, 0 on land. */
export const sea = () => kept ??= load("data/sea.json").then(async j => {
  const packed = Uint8Array.from(atob(j.z), c => c.charCodeAt(0));
  return { z: new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), step: j.step, w: W, h: H };
}).catch(e => { kept = null; throw e; });
/** The same grid at half the detail, for work while the reader waits. */
export function halved(s) {
  const w = s.w / 2, h = s.h / 2, z = new Uint8Array(w * h);
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let n = 0, sum = 0; for (const k of [0, 1, s.w, s.w + 1]) { const v = s.z[2 * i * s.w + 2 * j + k]; if (v) { n++; sum += v; } } z[i * w + j] = n > 1 ? Math.max(1, Math.round(sum / n)) : 0; }
  return { z, step: s.step, w, h };
}
const cell = (s, lat, lon) => { const j = Math.floor((((lon + 180) % 360) + 360) % 360 / 360 * s.w), i = Math.min(s.h - 1, Math.max(0, Math.floor((90 - lat) / 180 * s.h))); return [i, Math.min(s.w - 1, j)]; };
export const depth = (s, lat, lon) => { const [i, j] = cell(s, lat, lon); return (s.z[i * s.w + j] / s.step) ** 2; };
/** Hours at a place, looking a little around it when it is on land. Null when the wave does not get there. */
export function arrival(f, lat, lon, reach = 2) {
  const [i, j] = cell(f, lat, lon); let best = Infinity, near = Infinity;
  for (let di = -reach; di <= reach; di++) for (let dj = -reach; dj <= reach; dj++) { const a = i + di; if (a < 0 || a >= f.h) continue; const t = f.t[a * f.w + (j + dj + f.w) % f.w], d = di * di + dj * dj; if (t < Infinity && d < near) { near = d; best = t; } }
  return best < Infinity ? best : null;
}

/** Hours from one point to every cell of the sea, Infinity on land and where the wave does not get within `limit` hours. */
export function travel(s, lat, lon, limit = 36) {
  const { z, w, h, step } = s, n = w * h, t = new Float32Array(n).fill(Infinity), done = new Uint8Array(n), dy = 180 / h * DEG, dx = Float64Array.from({ length: h }, (_, i) => Math.max(2, 360 / w * DEG * Math.cos((90 - (i + 0.5) * 180 / h) * RAD)));
  const slow = v => 1 / (Math.sqrt(G) * v / step * 3.6);                        // hours per km
  let [i0, j0] = cell(s, lat, lon);
  if (!z[i0 * w + j0]) { let best = 1e9, at = null; for (let di = -12; di <= 12; di++) for (let dj = -12; dj <= 12; dj++) { const i = i0 + di; if (i < 0 || i >= h) continue; const j = (j0 + dj + w) % w, d = (di * dy) ** 2 + (dj * dx[i]) ** 2; if (z[i * w + j] && d < best) { best = d; at = [i, j]; } } if (!at) return { t, w, h }; [i0, j0] = at; }
  // a heap of cells by time; cells may sit in it twice, the later copy is skipped
  let size = 0, cap = 1 << 18, key = new Float32Array(cap), id = new Int32Array(cap);
  const push = (v, c) => { if (size === cap) { cap *= 2; const a = new Float32Array(cap), b = new Int32Array(cap); a.set(key); b.set(id); key = a; id = b; } let k = size++; while (k) { const p = (k - 1) >> 1; if (key[p] <= v) break; key[k] = key[p]; id[k] = id[p]; k = p; } key[k] = v; id[k] = c; };
  const pop = () => { const top = id[0], v = key[--size], c = id[size]; let k = 0; for (;;) { let q = 2 * k + 1; if (q >= size) break; if (q + 1 < size && key[q + 1] < key[q]) q++; if (key[q] >= v) break; key[k] = key[q]; id[k] = id[q]; k = q; } key[k] = v; id[k] = c; return top; };
  for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) { const i = i0 + di; if (i < 0 || i >= h) continue; const c = i * w + (j0 + dj + w) % w; if (!z[c]) continue; const v = Math.hypot(di * dy, dj * dx[i]) * (slow(z[c]) + slow(z[i0 * w + j0])) / 2; if (di * di + dj * dj <= 9) { t[c] = v; push(v, c); } }
  const visit = (c, i) => {
    if (!z[c] || done[c]) return; const j = c - i * w, a = Math.min(t[j ? c - 1 : c + w - 1], t[j < w - 1 ? c + 1 : c - w + 1]), b = Math.min(i ? t[c - w] : Infinity, i < h - 1 ? t[c + w] : Infinity), f = slow(z[c]), X = dx[i]; let v = Math.min(a + X * f, b + dy * f);
    if (a < Infinity && b < Infinity) { const p = 1 / (X * X), q = 1 / (dy * dy), A = p + q, B = -2 * (a * p + b * q), C = a * a * p + b * b * q - f * f, D = B * B - 4 * A * C; if (D >= 0) { const r = (-B + Math.sqrt(D)) / (2 * A); if (r >= a && r >= b) v = r; } }
    if (v < t[c]) { t[c] = v; push(v, c); }
  };
  while (size) { const c = pop(); if (done[c]) continue; done[c] = 1; if (t[c] > limit) { t[c] = Infinity; continue; } const i = Math.floor(c / w), j = c - i * w; visit(j ? c - 1 : c + w - 1, i); visit(j < w - 1 ? c + 1 : c - w + 1, i); if (i) visit(c - w, i - 1); if (i < h - 1) visit(c + w, i + 1); }
  for (let c = 0; c < n; c++) if (!done[c]) t[c] = Infinity;
  return { t, w, h };
}
