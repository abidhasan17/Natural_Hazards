// The figures on the front page. Each hazard is a rule that says where particle i is at
// time t, so changing hazard is just a blend from one rule to the next. These are drawings
// of how each hazard moves, not simulations of real events.
//
// Units: the ground is a disc of radius about 1.3 around the origin, z points up.

const TAU = 2 * Math.PI, frac = v => v - Math.floor(v), { sin, cos, exp, sqrt, abs, min, max, log } = Math;
export const N = 5200;
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();   // same seeds every visit
const A = Float32Array.from({ length: N }, rnd), B = Float32Array.from({ length: N }, rnd), C = Float32Array.from({ length: N }, rnd), D = Float32Array.from({ length: N }, rnd);

// Inks: 0 pale, 1 ink, 2 blue, 3 amber, 4 orange, 5 red, 6 earth
export const INKS = [["muted", 0.42], ["ink", 0.85], ["ts", 0.85], ["c1", 0.95], ["c2", 0.95], ["c3", 0.95], ["land-edge", 0.9]];

const RIM = 1.28, chord = y => sqrt(max(0, RIM * RIM - y * y));          // half-width of the disc at y

/** Each rule fills o with [x, y, z, ink]. k is the slider, 0 to 1. dot: stroke width where points barely move. */
export const FLOWS = {
  hurricane: { tall: 0.6, pitch: 46, trail: 0.11, slider: ["Intensity", 0.7],
    at(i, t, o, k) {
      const a = A[i], b = B[i], c = C[i], eye = 0.2 - 0.09 * k;
      if (D[i] < 0.24) {                                   // outflow aloft, turning the other way
        const p = frac(a + t * 0.03), r = eye + 0.1 + 1.25 * p, th = TAU * b + 0.42 * t - 1.5 * log(r / eye) * 0.55;
        o[0] = r * cos(th); o[1] = r * sin(th); o[2] = 0.36 + 0.16 * k + 0.05 * c - 0.1 * p; o[3] = 0; return;
      }
      const p = frac(a + t * (0.02 + 0.022 * k)), r = eye + (1.46 - eye) * (1 - p) ** 1.25, j = b * 3, arm = Math.floor(j), band = arm / 3 * TAU;
      const spread = c < 0.8 ? (frac(j) - 0.5) * (0.42 + 0.5 * (1 - r / 1.46)) : (frac(j) - 0.5) * 2.1;
      const th = band + spread + 2.3 * log(1.46 / r) + t * (0.34 + 0.3 * k), wall = exp(-(((r - eye) / 0.12) ** 2));
      o[0] = r * cos(th); o[1] = r * sin(th); o[2] = 0.03 + wall * c * (0.34 + 0.2 * k) + 0.05 * c;
      const v = (0.4 + 0.75 * k) * (eye / r) ** 0.62; o[3] = v > 0.68 ? 5 : v > 0.52 ? 4 : v > 0.42 ? 3 : v > 0.24 ? 2 : D[i] > 0.7 ? 1 : 2;
    } },
  tornado: { tall: 2.1, pitch: 13, trail: 0.05, slider: ["Swirl", 0.45],
    at(i, t, o, k) {
      const a = A[i], b = B[i], c = C[i], d = D[i], lean = (z, q) => 0.2 * (z / 1.9) ** 1.4 * sin(1.2 * z + 0.7 * t + q);
      if (d < 0.6) {                                       // funnel
        const w = 0.2 + 0.12 * b, z = 1.9 * frac(a + t * w), rc = 0.04 + 0.11 * k + (0.13 + 0.2 * k) * (z / 1.9) ** 2.1;
        const om = 10.5 / (1 + rc / 0.11), th = TAU * c + om * 0.9 * (z / (1.9 * w)) * 0.5 + 3.4 * t;
        let x = rc * (0.86 + 0.3 * b) * cos(th), y = rc * (0.86 + 0.3 * b) * sin(th);
        const split = max(0, (k - 0.55) / 0.45);           // high swirl: the core breaks into smaller vortices
        if (split) { const j = Math.floor(c * 3), q = j * TAU / 3 + 2.6 * t, s = rc * 0.62 * split * exp(-z * 0.9); x = x * (1 - 0.6 * split * exp(-z)) + s * cos(q); y = y * (1 - 0.6 * split * exp(-z)) + s * sin(q); }
        o[0] = x + lean(z, 0); o[1] = y + lean(z, 1.7); o[2] = z; o[3] = c < 0.72 ? 1 : 0; return;
      }
      if (d < 0.86) {                                      // debris: drawn in along the ground, then up
        const p = frac(a + t * 0.24), r = 0.07 + 0.09 * k + (0.55 + 0.25 * k) * (1 - p) ** 1.8, th = TAU * c + 3.1 * log(0.9 / r) + 1.7 * t;
        o[0] = r * cos(th); o[1] = r * sin(th); o[2] = 0.015 + (0.1 + 0.42 * b) * p ** 2.4; o[3] = c < 0.6 ? 6 : 1; return;
      }
      const r = 0.24 + 1.0 * sqrt(b), th = TAU * c + t * 0.5 / (0.4 + r);   // cloud base
      o[0] = r * cos(th) + lean(1.9, 0); o[1] = r * sin(th) + lean(1.9, 1.7); o[2] = 1.9 + 0.14 * a - 0.1 * exp(-r * 3); o[3] = c < 0.5 ? 0 : 2;
    } },
  downburst: { tall: 2.0, pitch: 15, trail: 0.09, slider: ["Downdraft", 0.6],
    at(i, t, o, k) {
      const a = A[i], b = B[i], c = C[i], p = frac(a + t * (0.13 + 0.13 * k)), th = TAU * c, turn = 0.42;
      if (p < turn) { const q = p / turn, r = 0.34 * sqrt(b) * (1 + 0.35 * q ** 4); o[0] = r * cos(th); o[1] = r * sin(th); o[2] = 1.95 - 1.75 * q ** 1.35; o[3] = D[i] < 0.75 ? 2 : 0; return; }
      const q = (p - turn) / (1 - turn), r0 = 0.34 * sqrt(b) * 1.35, r = r0 + (0.75 + 0.55 * k) * q ** 0.85, roll = max(0, (q - 0.5) / 0.5);
      const rr = r - 0.17 * roll * (1 - cos(3.6 * roll)) , z = 0.05 + 0.15 * (1 - q) ** 6 + 0.05 * D[i] + 0.3 * roll * sin(2.7 * roll) * (0.4 + 0.6 * b);
      o[0] = rr * cos(th); o[1] = rr * sin(th); o[2] = z; o[3] = q < 0.5 ? (D[i] < 0.6 ? 4 : 3) : roll > 0.5 ? 6 : 1;
    } },
  flood: { tall: 0.45, pitch: 24, trail: 0.12, slider: ["River stage", 0.55],
    at(i, t, o, k) {
      const y0 = (B[i] - 0.5) * 2, wide = 0.42 + 0.6 * k, u = 2 * frac(A[i] + t * (0.05 + 0.09 * k) * (0.7 + 0.6 * C[i])) - 1, x = u * chord(y0 * wide), y = y0 * wide + 0.2 * sin(2.1 * x + 0.6);
      const over = max(0, abs(y0) * wide - 0.42), z = 0.02 + 0.24 * k + 0.032 * sin(7 * x - 3.4 * t + 5 * y) + 0.02 * sin(13 * x - 5 * t + D[i] * 9);
      o[0] = x; o[1] = y; o[2] = z - 0.12 * over; o[3] = over ? (D[i] < 0.6 ? 6 : 2) : D[i] < 0.74 ? 2 : 1;
    } },
  wildfire: { tall: 1.75, pitch: 22, trail: 0.05, slider: ["Wind", 0.5],
    at(i, t, o, k) {
      const ph = TAU * A[i], long = 0.5 + 0.45 * k, x0 = long * cos(ph) - 0.15 + 0.2 * k, y0 = (0.52 - 0.16 * k) * sin(ph), head = 0.35 + 0.65 * (0.5 + 0.5 * cos(ph));
      const p = frac(B[i] + t * (0.32 + 0.3 * C[i])), smoke = D[i] < 0.42, top = smoke ? 1.75 : 0.42 * head + 0.1;
      const z = top * p, drift = (0.15 + 0.85 * k) * z * (smoke ? 0.75 : 0.9), wob = 0.035 * sin(9 * p + 40 * C[i] + 4 * t) * (1 + 3 * p);
      o[0] = x0 + drift + wob; o[1] = y0 + wob * 0.7; o[2] = z; o[3] = smoke ? (p < 0.13 ? 5 : 0) : p < 0.3 ? 3 : p < 0.66 ? 4 : 5;
    } },
  winter: { tall: 1.95, pitch: 14, trail: 0.03, dot: 2.1, slider: ["Wind", 0.5],
    at(i, t, o, k) {
      const y = (D[i] - 0.5) * 2 * RIM, far = chord(y), z = 1.9 * frac(B[i] - t * (0.1 + 0.05 * C[i])), gust = 0.09 * sin(3 * z + 1.3 * t + 6 * C[i]) * (0.3 + k), c = frac(C[i] * 7);
      o[0] = (2 * frac(A[i] + t * (0.03 + 0.42 * k) * (0.5 + 0.3 * z + 0.2 * c)) - 1) * far + gust; o[1] = y + 0.5 * gust; o[2] = max(0.012, z);
      o[3] = i % 5 > 1 ? -1 : c < 0.55 ? 2 : c < 0.85 ? 0 : 1;               // three points in five stay unseen, so it reads as snow
      if (c > 0.72 && i % 5 > 1) { o[2] = 0.012 + 0.05 * (1 + sin(5 * o[0] + 2 * y)) * c; o[3] = 0; }     // drifts
    } },
  earthquake: { tall: 0.3, pitch: 34, trail: 0.03, dot: 2.3, slider: ["Shaking", 0.55],
    at(i, t, o, k) {
      const side = 58, u = (i % side) / (side - 1) * 2 - 1, v = Math.floor(i / side) / (side - 1) * 2 - 1, x = RIM * u, y = RIM * v, dx = x + 0.45, dy = y - 0.35, d = Math.hypot(dx, dy) + 1e-3;
      const lag = frac((t * 0.42 - d * 0.36) / 1.6) * 1.6, env = lag < 0.9 ? sin(Math.PI * lag / 0.9) : 0, amp = (0.03 + 0.13 * k) * env / (0.5 + d), q = TAU * (d / 0.34 - 1.5 * t);
      o[0] = x + 0.67 * amp * sin(q) * dx / d; o[1] = y + 0.67 * amp * sin(q) * dy / d; o[2] = amp * cos(q); o[3] = x * x + y * y > RIM * RIM ? -1 : amp > 0.075 ? 5 : amp > 0.045 ? 4 : amp > 0.02 ? 1 : 6;
    } },
  tsunami: { tall: 0.6, pitch: 19, trail: 0.08, dot: 1.9, slider: ["Source height", 0.5],
    at(i, t, o, k) {
      const y = (B[i] - 0.5) * 2 * RIM, x = (2 * A[i] - 1) * chord(y), depth = max(0.05, 1 - (x + 1.45) / 2.35), crest = -1.7 + 3.4 * frac(t * 0.11) ** 0.8;
      const amp = (0.05 + 0.1 * k) * depth ** -0.42, wide = 0.12 + 0.24 * depth, s = 1 / Math.cosh((x - crest - 0.05 * sin(3 * y)) / wide), bed = 0.3 * max(0, x - 0.72);
      const wet = x < 0.9 || amp * s * s > bed; o[0] = x + 0.05 * s * s; o[1] = y; o[2] = wet ? max(bed, 0.012 * sin(9 * x - 2 * t + 5 * y) + amp * s * s) : bed; o[3] = !wet ? 6 : s > 0.86 ? 1 : 2;
    } },
  volcano: { tall: 2.0, pitch: 13, trail: 0.09, slider: ["Eruption", 0.55],
    at(i, t, o, k) {
      const d = D[i], th = TAU * C[i];
      if (d < 0.3) { const z = 0.72 * frac(A[i] - t * 0.035) ** 1.3, r = 0.1 + 0.85 * (1 - z / 0.72) ** 1.25; o[0] = r * cos(th); o[1] = r * sin(th); o[2] = z; o[3] = B[i] < 0.55 ? 6 : 1; return; }
      if (d < 0.36) { const p = frac(A[i] + t * 0.45), v = 0.3 + 0.35 * B[i] * (0.5 + k); o[0] = v * p * cos(th) * 1.2; o[1] = v * p * sin(th) * 1.2; o[2] = 0.72 + 1.5 * v * p - 1.55 * p * p; o[3] = p < 0.5 ? 4 : 5; if (o[2] < 0.1) o[2] = 0.1; return; }
      const p = frac(A[i] + t * (0.07 + 0.05 * k)), top = 0.95 + 0.3 * k, z = 0.72 + top * min(1, (p / 0.6) ** 0.62), flat = max(0, (p - 0.55) / 0.45);
      const r = (0.05 + 0.2 * min(1, p / 0.6)) * sqrt(B[i]) + 0.85 * flat ** 0.8 * (0.35 + 0.65 * B[i]) * (0.6 + 0.6 * k), wob = 0.045 * sin(14 * p + 30 * B[i] + 2 * t);
      o[0] = r * cos(th + 0.6 * p) + wob + 0.25 * flat; o[1] = r * sin(th + 0.6 * p) + wob; o[2] = z + 0.08 * (B[i] - 0.5) * (1 + flat); o[3] = p < 0.06 ? 5 : B[i] < 0.62 ? 0 : 1;
    } },
};
