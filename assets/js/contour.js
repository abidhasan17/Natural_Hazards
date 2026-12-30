// Contour lines by marching squares, joined into polylines.

/** grid: Float32Array, row by row. Returns [[[i, j], ...], ...] in grid units. */
export function contour(grid, nx, ny, level) {
  const ends = new Map(), lines = new Set();
  const id = p => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
  const add = (a, b) => {
    const ka = id(a), kb = id(b);
    if (ka === kb) return;
    const A = ends.get(ka), B = ends.get(kb);
    ends.delete(ka); ends.delete(kb);
    if (A && A === B) { A.push(A[0]); return; }              // closed ring
    let line;
    if (A && B) {
      if (id(A[A.length - 1]) !== ka) A.reverse();
      if (id(B[0]) !== kb) B.reverse();
      A.push(...B); lines.delete(B); line = A;
    } else if (A) { if (id(A[A.length - 1]) === ka) A.push(b); else A.unshift(b); line = A; }
    else if (B) { if (id(B[B.length - 1]) === kb) B.push(a); else B.unshift(a); line = B; }
    else { line = [a, b]; lines.add(line); }
    ends.set(id(line[0]), line); ends.set(id(line[line.length - 1]), line);
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = grid[j * nx + i], b = grid[j * nx + i + 1], c = grid[(j + 1) * nx + i + 1], d = grid[(j + 1) * nx + i];
    const k = (a >= level) | (b >= level) << 1 | (c >= level) << 2 | (d >= level) << 3;
    if (!k || k === 15) continue;
    const t = (p, q) => (level - p) / (q - p);
    const N = () => [i + t(a, b), j], E = () => [i + 1, j + t(b, c)], S = () => [i + t(d, c), j + 1], W = () => [i, j + t(a, d)];
    if (k === 5 || k === 10) {                               // saddle: split by the middle value
      const up = (a + b + c + d) / 4 >= level;
      if ((k === 5) === up) { add(N(), E()); add(S(), W()); } else { add(W(), N()); add(E(), S()); }
      continue;
    }
    const cut = { 1: [W, N], 2: [N, E], 3: [W, E], 4: [E, S], 6: [N, S], 7: [W, S], 8: [S, W], 9: [N, S], 11: [E, S], 12: [E, W], 13: [N, E], 14: [W, N] }[k];
    add(cut[0](), cut[1]());
  }
  return [...lines];
}
