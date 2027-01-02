// Statistics of the Research Workbench. Plain functions on arrays, without the page, so that tests can run them.
// Every one has a twin in science/workbench.py that gives the same number; tests/test_workbench.py compares the two.

export const sum = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return s; };
export const mean = x => sum(x) / x.length;
export const variance = x => { const m = mean(x); let s = 0; for (let i = 0; i < x.length; i++) s += (x[i] - m) ** 2; return s / (x.length - 1); };
export const sorted = x => Float64Array.from(x).sort();

/** Quantile of sorted values, linear between the two nearest (type 7, the default of numpy and R). */
export function quantile(s, p) {
  const h = (s.length - 1) * p, k = Math.floor(h); return s.length ? k + 1 < s.length ? s[k] + (h - k) * (s[k + 1] - s[k]) : s[s.length - 1] : NaN;
}

// --- special functions --------------------------------------------------------------------------------

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gammaln(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - gammaln(1 - x);
  x -= 1; let a = LANCZOS[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
/** Lower regularized incomplete gamma function: series for small x, continued fraction for large. */
export function gammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) { let term = 1 / a, s = term; for (let n = 1; n < 10000; n++) { term *= x / (a + n); s += term; if (Math.abs(term) < Math.abs(s) * 1e-16) break; } return s * Math.exp(-x + a * Math.log(x) - gammaln(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 10000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-16) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - gammaln(a)) * h;
}
/** Regularized incomplete beta function by continued fraction. */
export function betaI(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const front = Math.exp(gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log1p(-x));
  const cf = (x, a, b) => {
    let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
    for (let m = 1; m < 20000; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-15) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? front * cf(x, a, b) / a : 1 - front * cf(1 - x, b, a) / b;
}
/** Where a rising function reaches p, by halving. */
const solve = (f, p, lo, hi) => { for (let i = 0; i < 200 && hi - lo > 1e-13 * Math.max(1, Math.abs(lo)); i++) { const m = (lo + hi) / 2; f(m) < p ? lo = m : hi = m; } return (lo + hi) / 2; };
export const gammaInv = (p, a) => solve(x => gammaP(a, x), p, 0, a + 40 * Math.sqrt(a) + 100);
export const normalCdf = z => z < 0 ? 0.5 * (1 - gammaP(0.5, z * z / 2)) : 0.5 * (1 + gammaP(0.5, z * z / 2));
export const normalInv = p => solve(normalCdf, p, -12, 12);
const Z = 1.959963984540054;                      // 97.5% of the normal distribution

// --- counts ---------------------------------------------------------------------------------------------

/** Exact 95% interval for a count that comes from independent events (Garwood 1936). */
export const poissonInterval = (k, conf = 0.95) => [k ? gammaInv((1 - conf) / 2, k) : 0, gammaInv((1 + conf) / 2, k + 1)];
/** Do years differ more than independent events would? Variance over mean, and the chance of that much by luck. */
export function dispersion(x) {
  const m = mean(x), n = x.length; if (!(m > 0) || n < 3) return { ratio: NaN, p: NaN };
  const ratio = variance(x) / m; return { ratio, p: 1 - gammaP((n - 1) / 2, ratio * (n - 1) / 2) };
}

// Random numbers that are the same in JavaScript, Python and MATLAB: the minimal standard generator of Park and Miller (1988).
export function dice(seed = 1) { let x = seed; return () => (x = 16807 * x % 2147483647) / 2147483647; }
/** `rounds` samples of n years, each drawn from the years with replacement. */
export function resample(n, rounds = 2000, seed = 1) { const u = dice(seed), out = new Uint16Array(n * rounds); for (let i = 0; i < out.length; i++) out[i] = Math.floor(u() * n); return out; }
/** 95% interval of a mean per year: whole years are drawn again, because events come in clusters and are not independent. */
export function yearInterval(x, { rounds = 2000, seed = 1, draws } = {}) {
  const n = x.length; if (n < 5) return [NaN, NaN];
  const d = draws ?? resample(n, rounds, seed), m = new Float64Array(d.length / n);
  for (let r = 0, i = 0; r < m.length; r++) { let s = 0; for (let k = 0; k < n; k++, i++) s += x[d[i]]; m[r] = s / n; }
  m.sort(); return [quantile(m, 0.025), quantile(m, 0.975)];
}
/** Ratio of two means per year with its 95% interval. The years of each are drawn on their own. */
export function ratioInterval(a, b, rounds = 2000) {
  const p = resample(a.length, rounds, 1), q = resample(b.length, rounds, 2), r = new Float64Array(rounds);
  for (let k = 0; k < rounds; k++) { let s = 0, t = 0; for (let i = 0; i < a.length; i++) s += a[p[k * a.length + i]]; for (let i = 0; i < b.length; i++) t += b[q[k * b.length + i]]; r[k] = t ? (s / a.length) / (t / b.length) : Infinity; }
  r.sort(); return { ratio: mean(a) / mean(b), lo: quantile(r, 0.025), hi: quantile(r, 0.975) };
}

// --- trend --------------------------------------------------------------------------------------------------

/** Mann-Kendall test and Sen's slope with its 95% interval. t: years, x: one value for each. */
export function trend(t, x) {
  const n = x.length, slopes = []; let S = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { S += Math.sign(x[j] - x[i]); slopes.push((x[j] - x[i]) / (t[j] - t[i])); }
  const ties = new Map(); for (const v of x) ties.set(v, (ties.get(v) ?? 0) + 1);
  let V = n * (n - 1) * (2 * n + 5); for (const k of ties.values()) V -= k * (k - 1) * (2 * k + 5); V /= 18;
  const z = V > 0 ? (S - Math.sign(S)) / Math.sqrt(V) : 0, s = Float64Array.from(slopes).sort(), half = Z * Math.sqrt(V), N = s.length;
  const lo = Math.max(Math.round((N - half) / 2) - 1, 0), hi = Math.min(Math.round((N + half) / 2), N - 1), slope = quantile(s, 0.5);
  const mid = quantile(sorted(x), 0.5) - slope * quantile(sorted(t), 0.5);
  const rest = x.map((v, i) => v - slope * t[i]), m = mean(rest); let a = 0, b = 0; for (let i = 0; i < n; i++) { b += (rest[i] - m) ** 2; if (i) a += (rest[i] - m) * (rest[i - 1] - m); }
  return { n, S, z, p: 2 * (1 - normalCdf(Math.abs(z))), slope, lo: s[lo], hi: s[hi], start: mid, lag1: b ? a / b : 0 };
}

// --- distributions -----------------------------------------------------------------------------------------------

/** How many values fall between the limits. The last class includes its upper limit. */
export function histogram(x, edges) {
  const n = new Float64Array(edges.length - 1), last = edges.length - 1;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]; if (!(v >= edges[0] && v <= edges[last])) continue;
    let a = 0, b = last; while (b - a > 1) { const m = (a + b) >> 1; v >= edges[m] ? a = m : b = m; } n[a]++;
  }
  return n;
}
/** 95% interval of a share, k out of n (Wilson 1927). Good also for the few values at the end of a curve. */
export function shareInterval(k, n) { const p = k / n, z = Z * Z / n, m = (p + z / 2) / (1 + z), e = Z * Math.sqrt(p * (1 - p) / n + z / (4 * n)) / (1 + z); return [Math.max(0, m - e), Math.min(1, m + e)]; }
const binomCdf = (k, n, p) => k < 0 ? 0 : k >= n ? 1 : betaI(1 - p, n - k, k + 1);
function binomInv(q, n, p) {
  let lo = -1, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; binomCdf(m, n, p) >= q - 1e-12 ? hi = m : lo = m; } return hi;
}
/** 95% interval of a quantile from the order of the values alone: no distribution is assumed. NaN where the sample is too small for it. */
export function quantileInterval(s, p, conf = 0.95) {
  const n = s.length, a = (1 - conf) / 2, l = binomInv(a, n, p), u = binomInv(1 - a, n, p) + 1;
  return [l >= 1 ? s[l - 1] : NaN, u <= n ? s[u - 1] : NaN];
}
/** Ranks, equal values share their mean rank. */
export function ranks(x) {
  const o = Uint32Array.from(x, (_, i) => i).sort((a, b) => x[a] - x[b]), r = new Float64Array(x.length);
  for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && x[o[j + 1]] === x[o[i]]) j++; for (let k = i; k <= j; k++) r[o[k]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
}
/** Spearman's rank correlation with a 95% interval (Fisher's transformation, standard error of Bonett and Wright 2000). */
export function spearman(x, y) {
  const a = ranks(x), b = ranks(y), ma = mean(a), mb = mean(b); let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; ab += p * q; aa += p * p; bb += q * q; }
  const rho = ab / Math.sqrt(aa * bb), n = x.length, z = Math.atanh(rho), e = Z * Math.sqrt((1 + rho * rho / 2) / (n - 3));
  return { rho, lo: Math.tanh(z - e), hi: Math.tanh(z + e), n };
}
/** Largest gap between two empirical distributions, and how likely a gap like that is by chance (Kolmogorov and Smirnov). */
export function twoSamples(a, b) {
  let i = 0, j = 0, D = 0, at = NaN;
  while (i < a.length && j < b.length) { const v = Math.min(a[i], b[j]); while (i < a.length && a[i] === v) i++; while (j < b.length && b[j] === v) j++; const d = Math.abs(i / a.length - j / b.length); if (d > D) { D = d; at = v; } }
  const t = Math.sqrt(a.length * b.length / (a.length + b.length)) * D; let p = 0; for (let k = 1; k < 200; k++) { const q = 2 * (-1) ** (k - 1) * Math.exp(-2 * k * k * t * t); p += q; if (Math.abs(q) < 1e-12) break; }
  return { D, at, p: t < 0.2 ? 1 : Math.min(1, Math.max(0, p)) };
}
