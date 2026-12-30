// Unfolds Doppler velocity. A radar can only tell velocities between plus and minus its
// Nyquist velocity (about 26 to 34 m/s for WSR-88D); faster wind comes out folded to the
// other side. The method is the region approach used by Py-ART (Helmus and Collis 2016):
// split the sweep into patches of similar velocity, then join patches across their longest
// shared borders, adding whole folds so that the velocity runs smoothly across.

/** sweep.vel in m/s, Float32Array of rays x gates, NaN where there is nothing. */
export function unfold(sweep) {
  const m = sweep.vel, rays = sweep.az.length, gates = m.gates, n = rays * gates, fold = 2 * sweep.nyquist, v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = m.data[i] < 2 ? NaN : (m.data[i] - m.offset) / m.scale;
  if (!(fold > 0)) return v;
  const whole = rays > 300;                                            // the sweep closes on itself

  // --- patches: neighbors in the same third of the Nyquist interval ---------------------------
  const part = new Int8Array(n), up = new Int32Array(n);
  for (let i = 0; i < n; i++) { up[i] = i; part[i] = v[i] === v[i] ? Math.max(0, Math.min(2, Math.floor((v[i] / fold + 0.5) * 3))) : -1; }
  const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); };
  for (let r = 0; r < rays; r++) for (let g = 0; g < gates; g++) {
    const i = r * gates + g, k = part[i]; if (k < 0) continue;
    if (g + 1 < gates && part[i + 1] === k) join(i, i + 1);
    const j = r + 1 < rays ? i + gates : whole ? g : -1;
    if (j >= 0 && part[j] === k) join(i, j);
  }
  const label = new Int32Array(n).fill(-1), size = [];
  for (let i = 0; i < n; i++) if (part[i] >= 0) { const q = root(i); if (label[q] < 0) { label[q] = size.length; size.push(0); } label[i] = label[q]; size[label[i]]++; }

  // --- borders: for each pair of patches, how long and how large the jump -----------------------------
  const near = size.map(() => new Map()), SKIP = 100;                  // look across gaps of up to 100 gates or rays
  const touch = (i, j) => {
    const a = label[i], b = label[j]; if (a === b) return;
    const d = (v[j] - v[i]) / fold, e = near[a].get(b);
    if (e) { e.count++; e.jump += d; const f = near[b].get(a); f.count++; f.jump -= d; }
    else { near[a].set(b, { count: 1, jump: d }); near[b].set(a, { count: 1, jump: -d }); }
  };
  for (let r = 0; r < rays; r++) for (let g = 0, last = -1; g < gates; g++) { const i = r * gates + g; if (part[i] < 0) continue; if (last >= 0 && g - last <= SKIP) touch(i - g + last, i); last = g; }
  for (let g = 0; g < gates; g++) for (let r = 0, last = -1, end = whole ? 2 * rays : rays; r < end; r++) {
    const i = (r % rays) * gates + g; if (part[i] < 0) continue;
    if (last >= 0 && r - last <= SKIP && last < rays) touch((last % rays) * gates + g, i);
    if (r >= rays) break; last = r;
  }

  // --- join along the longest border first -------------------------------------------------------------------
  const add = new Int32Array(size.length), head = Int32Array.from(size, (_, i) => i), kin = size.map((_, i) => [i]), heap = new Heap();
  near.forEach((e, a) => e.forEach((q, b) => { if (a < b) heap.push(q.count, a, b); }));
  for (let top; (top = heap.pop());) {
    let [count, a, b] = top; const e = near[a]?.get(b);
    if (!e || e.count !== count) continue;                              // out of date
    if (size[a] < size[b]) [a, b] = [b, a];
    const turns = Math.round(near[a].get(b).jump / near[a].get(b).count);   // folds to take off b
    if (turns) for (const k of kin[b]) add[k] -= turns;
    for (const k of kin[b]) { kin[a].push(k); head[k] = a; }
    size[a] += size[b];
    near[a].delete(b);
    for (const [c, q] of near[b]) {
      if (c === a) continue;
      const jump = q.jump + turns * q.count, was = near[a].get(c);      // from b to c, b already shifted
      const now = was ? { count: was.count + q.count, jump: was.jump + jump } : { count: q.count, jump };
      near[a].set(c, now); near[c].delete(b); near[c].set(a, { count: now.count, jump: -now.jump });
      heap.push(now.count, Math.min(a, c), Math.max(a, c));
    }
    near[b] = null; kin[b] = null;
  }

  // --- the whole sweep may still be off by a fold: center it --------------------------------------------------
  let total = 0, seen = 0;
  for (let i = 0; i < n; i++) if (part[i] >= 0) { total += add[label[i]]; seen++; }
  const shift = Math.round(total / Math.max(1, seen));
  for (let i = 0; i < n; i++) if (part[i] >= 0) v[i] += (add[label[i]] - shift) * fold;
  return v;
}

/** Largest first. */
class Heap {
  constructor() { this.a = []; }
  push(...x) { const a = this.a; let i = a.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] >= x[0]) break; a[i] = a[p]; i = p; } a[i] = x; }
  pop() {
    const a = this.a; if (!a.length) return null;
    const top = a[0], x = a.pop(); if (!a.length) return top;
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] > a[c][0]) c++; if (a[c][0] <= x[0]) break; a[i] = a[c]; i = c; }
    a[i] = x; return top;
  }
}
