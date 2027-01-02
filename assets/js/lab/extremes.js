// Extreme value analysis of measured gusts. Plain functions, so that tests can run them. Twin: science/extremes.py.
//
// Distributions, written as in Coles (2001), with shape xi > 0 for a heavy tail (Hosking writes k = -xi):
//   GEV  F(x) = exp(-(1 + xi (x - mu) / sigma)^(-1/xi)),   Gumbel for xi = 0
//   GPD  H(y) = 1 - (1 + xi y / sigma)^(-1/xi) for the excess y over a threshold, exponential for xi = 0

import { gammaln, quantile, dice } from "./stats.js";

const EULER = 0.5772156649015329, gamma = x => x > 0 ? Math.exp(gammaln(x)) : Math.PI / (Math.sin(Math.PI * x) * Math.exp(gammaln(1 - x)));

/** First three L-moments of values in order (unbiased, Hosking 1990): mean, scale, and the ratio t3. */
export function lmoments(s) {
  const n = s.length; let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { b0 += s[i]; b1 += s[i] * i; b2 += s[i] * i * (i - 1); }
  b0 /= n; b1 /= n * (n - 1); b2 /= n * (n - 1) * (n - 2); const l2 = 2 * b1 - b0; return [b0, l2, (6 * b2 - 6 * b1 + b0) / l2];
}
/** Gumbel distribution by L-moments. */
export function fitGumbel(s) { const [a, l2] = lmoments(s), sigma = l2 / Math.LN2; return { mu: a - EULER * sigma, sigma, xi: 0 }; }
/** GEV by L-moments, with the approximation of Hosking, Wallis and Wood (1985) for the shape, refined by Newton's method. */
export function fitGev(s) {
  const [a, l2, t3] = lmoments(s), c = 2 / (3 + t3) - Math.LN2 / Math.log(3); let k = 7.8590 * c + 2.9554 * c * c;
  for (let i = 0; i < 20; i++) { const f = 2 * (1 - 3 ** -k) / (1 - 2 ** -k) - 3 - t3, h = 1e-6, g = (2 * (1 - 3 ** -(k + h)) / (1 - 2 ** -(k + h)) - 3 - t3 - f) / h, d = f / g; if (!Number.isFinite(d)) break; k -= d; if (Math.abs(d) < 1e-10) break; }
  if (Math.abs(k) < 1e-6) return fitGumbel(s); const G = gamma(1 + k), sigma = l2 * k / ((1 - 2 ** -k) * G); return { mu: a + sigma * (G - 1) / k, sigma, xi: -k };
}
/** Generalized Pareto distribution of excesses by L-moments (Hosking and Wallis 1987), threshold known. */
export function fitPareto(s) { const [a, l2] = lmoments(s), k = a / l2 - 2; return { sigma: (1 + k) * a, xi: -k }; }
export function fitExponential(s) { return { sigma: s.reduce((a, b) => a + b, 0) / s.length, xi: 0 }; }

/** Gumbel distribution of the square of the speed, which is what loads follow. Strong winds come closer to it than the speed itself (Cook and Harris 2004). */
export function fitSquare(s) { const { mu, sigma } = fitGumbel(s.map(v => v * v)); return { mu, sigma, xi: 0, square: true }; }

export const gevCdf = (x, { mu, sigma, xi, square }) => { if (square) x = Math.max(0, x) ** 2; const z = (x - mu) / sigma; if (Math.abs(xi) < 1e-9) return Math.exp(-Math.exp(-z)); const t = 1 + xi * z; return t <= 0 ? xi > 0 ? 0 : 1 : Math.exp(-(t ** (-1 / xi))); };
export const gevInv = (p, { mu, sigma, xi, square }) => { const y = -Math.log(p); return square ? Math.sqrt(Math.max(0, mu - sigma * Math.log(y))) : Math.abs(xi) < 1e-9 ? mu - sigma * Math.log(y) : mu + sigma * (y ** -xi - 1) / xi; };
export const paretoCdf = (y, { sigma, xi }) => { if (y <= 0) return 0; if (Math.abs(xi) < 1e-9) return 1 - Math.exp(-y / sigma); const t = 1 + xi * y / sigma; return t <= 0 ? 1 : 1 - t ** (-1 / xi); };
export const paretoInv = (p, { sigma, xi }) => Math.abs(xi) < 1e-9 ? -sigma * Math.log1p(-p) : sigma * ((1 - p) ** -xi - 1) / xi;

/** Chance that a whole year stays below x. A model is either a GEV of yearly maxima or a threshold with its rate and a GPD. */
export const yearBelow = (x, m) => m.rate === undefined ? gevCdf(x, m) : x < m.threshold ? NaN : Math.exp(-m.rate * (1 - paretoCdf(x - m.threshold, m)));
/** Speed that is exceeded in a year with a chance of 1/T, for one model or for several independent kinds of storm together. */
export function level(T, models) {
  const list = Array.isArray(models) ? models : [models], p = 1 - 1 / T;
  if (list.length === 1) { const m = list[0]; if (m.rate === undefined) return gevInv(p, m); const q = -Math.log(p) / m.rate; return q >= 1 ? NaN : m.threshold + paretoInv(1 - q, m); }
  let lo = Math.max(...list.map(m => m.threshold ?? -Infinity)), hi = lo + 400; if (!Number.isFinite(lo)) { lo = 0; hi = 600; } const all = x => list.reduce((a, m) => a * yearBelow(x, m), 1); if (all(lo) > p) return NaN;
  for (let i = 0; i < 100 && hi - lo > 1e-10; i++) { const m = (lo + hi) / 2; all(m) < p ? lo = m : hi = m; } return (lo + hi) / 2;
}

/** Peaks that are at least `gap` minutes apart: the strongest first, then all that are far enough from those already taken. t in minutes, in order. */
export function apart(t, v, gap) {
  const order = Uint32Array.from(t, (_, i) => i).sort((a, b) => v[b] - v[a] || a - b), dead = new Uint8Array(t.length), keep = [];
  for (const i of order) { if (dead[i]) continue; keep.push(i); for (let j = i - 1; j >= 0 && t[i] - t[j] < gap; j--) dead[j] = 1; for (let j = i + 1; j < t.length && t[j] - t[i] < gap; j++) dead[j] = 1; }
  return keep.sort((a, b) => a - b);
}

/** Anderson-Darling distance between values in order and a distribution: weighs the tails more than other tests. */
export function andersonDarling(s, cdf) {
  const n = s.length; let a = 0; const c = v => Math.min(1 - 1e-12, Math.max(1e-12, cdf(v))); for (let i = 0; i < n; i++) a += (2 * i + 1) * (Math.log(c(s[i])) + Math.log(1 - c(s[n - 1 - i]))); return -n - a / n;
}
const poisson = (mean, u) => { const L = Math.exp(-mean); let k = 0, p = 1; if (mean < 500) { do { k++; p *= u(); } while (p > L); return k - 1; } return Math.max(0, Math.round(mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()))); };
const FIT = { gumbel: fitGumbel, square: fitSquare, gev: fitGev, pareto: fitPareto, exponential: fitExponential };

/**
 * Fits, and repeats the fit with samples drawn from the fitted distribution (parametric bootstrap, as Kyselý 2008 advises for short
 * records). Gives the 95% interval of each return level, and the share of drawn samples that fit worse than the real one.
 * parts: [{ kind: "gumbel" | "gev", values }] or [{ kind: "pareto" | "exponential", values: excesses, threshold, rate }]
 */
export function analyse(parts, years, periods, { rounds = 1000, seed = 1 } = {}) {
  const models = parts.map(p => { const s = Float64Array.from(p.values).sort(); return { ...FIT[p.kind](s), kind: p.kind, n: s.length, ...(p.rate === undefined ? {} : { rate: p.rate, threshold: p.threshold }), sorted: s }; }), cdf = m => m.rate === undefined ? v => gevCdf(v, m) : v => paretoCdf(v, m);
  const real = models.map(m => andersonDarling(m.sorted, cdf(m))), worse = models.map(() => 0), draws = periods.map(() => []), u = dice(seed); let done = 0;
  for (let r = 0; r < rounds; r++) {
    const again = models.map((m, k) => {
      const n = m.rate === undefined ? m.n : poisson(m.rate * years, u); const s = new Float64Array(n); for (let i = 0; i < n; i++) { const p = u(); s[i] = m.rate === undefined ? gevInv(p, m) : paretoInv(p, m); } s.sort();
      if (n < 5) return null; const f = { ...FIT[m.kind](s), ...(m.rate === undefined ? {} : { rate: n / years, threshold: m.threshold }) }; if (andersonDarling(s, cdf(f)) >= real[k]) worse[k]++; return f;
    });
    if (again.some(m => !m || !Number.isFinite(m.sigma))) continue; done++; periods.forEach((T, k) => { const v = level(T, again); if (v === v) draws[k].push(v); });
  }
  return { models, levels: periods.map((T, k) => { const s = Float64Array.from(draws[k]).sort(); return { T, v: level(T, models), lo: quantile(s, 0.025), hi: quantile(s, 0.975) }; }), fit: real.map((a, k) => ({ a2: a, p: worse[k] / rounds })), done };
}

/**
 * What goes into the fit. st: a station file as the page loads it; q: { storms: [0, 1, 2], method: "maxima" | "peaks", distribution,
 * threshold (knots), adjusted: true, doubtful: false }. Times count in hours of local standard time.
 */
export function choose(st, q) {
  const T = []; let t = 0; for (const d of st.t) T.push(t += d); const bad = new Set(st.doubt), v = q.adjusted === false ? st.kt : st.adj, good = new Set(st.years), start = Date.UTC(1997, 0, 1), rows = [];
  for (let i = 0; i < T.length; i++) { const kind = +st.storm[i]; if (!q.storms.includes(kind) || (bad.has(i) && !q.doubtful)) continue; const year = new Date(start + T[i] * 36e5).getUTCFullYear(); if (good.has(year)) rows.push({ i, t: T[i], v: v[i] / 10, year, kind }); }
  const best = new Map(); for (const r of rows) if (!(best.get(r.year)?.v >= r.v)) best.set(r.year, r); const maxima = [...best.values()].sort((a, b) => a.year - b.year), years = st.years.length;
  if (q.method === "maxima") return { rows, maxima, years, parts: maxima.length >= 10 ? [{ kind: q.distribution ?? "gumbel", values: maxima.map(r => r.v) }] : [] };
  const parts = []; for (const k of q.storms.slice().sort()) { const g = rows.filter(r => r.kind === k), keep = apart(g.map(r => r.t), g.map(r => r.v), k === 1 ? 12 : 96), over = keep.map(i => g[i].v).filter(x => x > q.threshold).map(x => x - q.threshold); if (over.length >= 10) parts.push({ storm: k, kind: q.distribution ?? "exponential", values: over, threshold: q.threshold, rate: over.length / years }); }
  return { rows, maxima, years, parts };
}

/** Places of yearly maxima on the return level plot (Gringorten 1963): return period of the i-th smallest of n. */
export const periodsOf = n => Array.from({ length: n }, (_, i) => 1 / (1 - (i + 1 - 0.44) / (n + 0.12)));
/** Weibull distribution of hourly winds above calm, from their mean and standard deviation by the method of moments. */
export function fitWeibull(mean, sd) { const f = k => gamma(1 + 2 / k) / gamma(1 + 1 / k) ** 2 - 1 - (sd / mean) ** 2; let lo = 0.5, hi = 15; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; f(m) > 0 ? lo = m : hi = m; } const k = (lo + hi) / 2; return { k, scale: mean / gamma(1 + 1 / k) }; }
