// Smoke and ash: how much of it is in each box of a coarse grid over the land, carried by the wind,
// rising where something hot drives it, spreading where it piles up, and thinning out.

const { min, max, floor, exp } = Math;

export class Haze {
  /** size: boxes across, along and up; R: half the width, top: the height, in m as drawn. */
  constructor(size, R, top) { const [a, b, c] = size; Object.assign(this, { size, R, top, cx: 2 * R / a, cz: top / c, owed: 0 }); for (const k of ["m", "m2", "glow"]) this[k] = new Float32Array(a * b * c); }
  clear() { this.m.fill(0); this.glow.fill(0); }
  add(x, y, z, much, hot = 0) { const [a, b, c] = this.size, i = min(a - 1, max(0, floor((x + this.R) / this.cx))), j = min(b - 1, max(0, floor((y + this.R) / this.cx))), k = min(c - 1, max(0, floor(z / this.cz + 0.2))), n = (k * b + j) * a + i; this.m[n] = min(1.8, this.m[n] + much); if (hot) this.glow[n] = min(1, this.glow[n] + hot); }
  /** Move on by h seconds. wind(z): [u, v]; rise(z): m/s; life: seconds until a third is left; spread: share that a full box gives to its neighbors. */
  step(h, wind, rise, life, spread = 0) {
    const [A, B, C] = this.size, { m, m2, cx, cz } = this, fade = exp(-h / life); this.glow.fill(0);
    for (let c = 0; c < C; c++) {
      const z = (c + 0.5) * cz, [u, v] = wind(z), di = u * h / cx, dj = v * h / cx, dk = rise(z) * h / cz, q = c - dk, l = floor(q), w1 = q - l;
      for (let b = 0; b < B; b++) { const y = b - dj, j = floor(y), v1 = y - j; if (j < -1 || j >= B) { m2.fill(0, (c * B + b) * A, (c * B + b + 1) * A); continue; } for (let a = 0; a < A; a++) { const x = a - di, i = floor(x), u1 = x - i; let s = 0; if (i >= -1 && i < A) for (let n = 0; n < 8; n++) { const I = i + (n & 1), J = j + (n >> 1 & 1), L = l + (n >> 2); if (I < 0 || J < 0 || L < 0 || I >= A || J >= B || L >= C) continue; s += m[(L * B + J) * A + I] * (n & 1 ? u1 : 1 - u1) * (n & 2 ? v1 : 1 - v1) * (n & 4 ? w1 : 1 - w1); } m2[(c * B + b) * A + a] = s * fade; } }
    }
    if (spread) for (let c = 0; c < C; c++) for (let b = 1; b < B - 1; b++) for (let a = 1, n = (c * B + b) * A + 1; a < A - 1; a++, n++) { const over = m2[n] - 0.55; if (over > 0) { const g = over * spread; m2[n] -= 4 * g; m2[n + 1] += g; m2[n - 1] += g; m2[n + A] += g; m2[n - A] += g; } }
    [this.m, this.m2] = [m2, m];
  }
  /** Into the two-channel picture that the drawing wants. */
  show(fog) { const { m, glow } = this; for (let i = 0; i < m.length; i++) { fog[2 * i] = min(255, 235 * m[i]); fog[2 * i + 1] = 255 * glow[i]; } }
}
