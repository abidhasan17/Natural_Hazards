// Parametric tornado wind near the ground.
//
// A round vortex moves along the path. Its rotating wind is S f(r / R), turned inward by a
// constant angle, plus the forward speed. f is one of three published profiles, each with its
// peak of 1 at r = R. S is set so that the strongest gust anywhere equals the wind of the
// rating or the survey. Pressure follows from the balance between the pressure force and the
// curving wind (cyclostrophic balance).
//
// Two choices made here, not taken from a paper. The forward speed counts in full inside the
// core and fades with f outside, because the air far out does not travel with the tornado.
// And the strongest gust runs along the recorded track, so the center of the vortex is a
// little to its left. Against 9,933 surveyed damage points of 168 tornadoes this matched
// better than putting the middle of the damage strip, or the center, on the track. Against 3,317 Canadian
// points of 125 tornadoes, which it was not fitted to, it is 23 km/h too high in the middle.
//
// The core radius R is not observed. It is found from the width of the damage path, taken as
// the strip where gusts reach 65 mph, the bottom of the EF scale.
// This is a picture of what the numbers imply, not a measurement and not a design wind.
//
// SI units inside: m, m/s, Pa. x points along the track, y to its left.

export const MPH = 0.44704, YARD = 0.9144, MILE = 1609.344, RHO = 1.2;
const DAMAGE = 65 * MPH;

export const SHAPES = {
  rankine: { name: "Rankine, modified", ref: "wurman", f: (x, d) => x < 1 ? x : Math.pow(x, -d), p: (x, d) => x < 1 ? (1 - x * x) / 2 + 1 / (2 * d) : Math.pow(x, -2 * d) / (2 * d) },
  // Peak of (1 - exp(-a x^2)) / x is at x = 1 when a = 1.25643.
  burgers: { name: "Burgers-Rott", ref: "gillmeier", f: x => x < 1e-6 ? 0 : (1 - Math.exp(-1.25643 * x * x)) / (0.715332 * x), p: x => burgersP(x) },
  baker: { name: "Baker-Sterling", ref: "baker", f: x => 2 * x / (1 + x * x), p: x => 2 / (1 + x * x) },
};
/** Integral of f^2 / x from x to infinity for the Burgers-Rott profile, from a table made once. */
let table;
function burgersP(x) {
  if (!table) { const f = SHAPES.burgers.f, h = 0.02; table = new Float64Array(2001); table[2000] = 1 / (2 * (0.715332 * 40) ** 2); for (let i = 1999; i >= 0; i--) { const a = i * h, b = a + h, m = a + h / 2, g = v => v < 1e-9 ? 0 : f(v) ** 2 / v; table[i] = table[i + 1] + h / 6 * (g(a) + 4 * g(m) + g(b)); } }
  if (x >= 40) return 1 / (2 * (0.715332 * x) ** 2);
  const i = Math.floor(x / 0.02), q = x / 0.02 - i; return table[i] * (1 - q) + table[i + 1] * q;
}

/** gust: strongest gust; move: forward speed; r: core radius; inflow in degrees; decay for Rankine; spin -1 for a clockwise tornado. */
export function vortex({ gust, move, r = 1, inflow = 30, decay = 0.6, shape = "rankine", spin = 1 }) {
  const s = Math.max(gust - move, 0.35 * gust), a = inflow * Math.PI / 180;
  return { s, move, r, decay, spin, ca: Math.cos(a), sa: Math.sin(a), f: SHAPES[shape].f, p: SHAPES[shape].p };
}
/** Wind [along, left] at (x ahead, y left) of the center, over the ground. */
export function windAt(o, x, y, out = [0, 0]) {
  const d = Math.hypot(x, y);
  if (d < 1e-9) { out[0] = o.move; out[1] = 0; return out; }
  const f = o.f(d / o.r, o.decay), v = o.s * f / d;
  out[0] = v * (-y * o.spin * o.ca - x * o.sa) + o.move * (d > o.r ? f : 1);
  out[1] = v * (x * o.spin * o.ca - y * o.sa);
  return out;
}
/**
 * Pressure below that of the surroundings, Pa. It is set by the air above the shallow layer where
 * friction turns the wind inward, so the whole rotating wind counts, not only its part along the circle.
 */
export const drop = (o, d) => RHO * o.s * o.s * o.p(d / o.r, o.decay);

/** Strongest gust a spot y meters left of the track feels while the tornado passes. */
export function passing(o, y) {
  let best = 0; const w = [0, 0], reach = Math.max(6 * o.r, 3 * Math.abs(y));
  const speed = x => { windAt(o, x, y, w); return Math.hypot(w[0], w[1]); };
  let at = 0; for (let k = -60; k <= 60; k++) { const x = reach * (k / 60) ** 3, v = speed(x); if (v > best) { best = v; at = x; } }
  for (let h = reach / 40; h > reach * 1e-4; h /= 2) for (const x of [at - h, at + h]) { const v = speed(x); if (v > best) { best = v; at = x; } }
  return best;
}
/** How far to the right and left of the track gusts reach `limit`, in m: [right, left]. */
export function reach(o, limit) {
  const side = sign => {
    if (passing(o, sign * o.r) < limit) return 0;
    let a = o.r, b = o.r * 1.5; while (passing(o, sign * b) >= limit && b < 400 * o.r) { a = b; b *= 1.5; }
    for (let k = 0; k < 18; k++) { const m = (a + b) / 2; passing(o, sign * m) >= limit ? a = m : b = m; }
    return a;
  };
  return [side(-o.spin), side(o.spin)];
}
/** Core radius that gives a damage path of this width. Distances scale with R, so one unit vortex is enough. */
export function radiusFor(width, rules) {
  const unit = vortex({ ...rules, r: 1 }), [a, b] = reach(unit, DAMAGE);
  return a + b > 0 ? Math.min(2000, Math.max(5, width / (a + b))) : width / 2;
}

/** Wind history at a spot y m left of the track, one row per `step` s. t = 0 at the closest approach. */
export function history(o, y, { step = 0.5, span = 60 } = {}) {
  const rows = [], w = [0, 0];
  for (let t = -span; t <= span + 1e-9; t += step) {
    const x = -o.move * t; windAt(o, x, y, w);                       // the spot lies ahead before the passage
    rows.push({ t, v: Math.hypot(w[0], w[1]), to: Math.atan2(w[1], w[0]) * 180 / Math.PI, p: drop(o, Math.hypot(x, y)), d: Math.hypot(x, y) });
  }
  return rows;
}

// --- one tornado of the record ----------------------------------------------------------------------------

/** Middle wind of each class, mph, for tornadoes with no survey estimate. EF5 has no top; 210 stands for it. */
export const TYPICAL = [75, 98, 123, 150, 183, 210];
export const ASSUMED_MOVE = 35;                                        // mph, when the record has no end time

const rad = Math.PI / 180, KM = 111.195;
const gap = (p, q) => KM * Math.hypot(q[0] - p[0], (q[1] - p[1]) * Math.cos((p[0] + q[0]) / 2 * rad));

/** The path with its county pieces: where, when, how strong and how wide. s is km from touchdown. */
export class Passage {
  constructor({ path, pieces = [], start, minutes, rating, mph, miles, yards }) {
    this.path = path; this.s = [0]; for (let i = 1; i < path.length; i++) this.s.push(this.s[i - 1] + gap(path[i - 1], path[i]));
    this.km = this.s.at(-1); this.start = start;
    const known = pieces.filter(p => p.len > 0), total = known.reduce((a, p) => a + p.len, 0), timed = minutes >= 2 && this.km > 0.4;
    const speed = timed ? this.km / minutes : 0, mean = speed * 60 / 1.609344;
    this.moveKnown = mean >= 3 && mean <= 90; this.move = (this.moveKnown ? mean : ASSUMED_MOVE) * MPH;
    this.minutes = this.moveKnown ? minutes : Math.max(0.5, this.km * 1000 / this.move / 60);
    const wind = (r, v) => v || (r >= 0 ? TYPICAL[r] : 0);
    if (known.length > 1 && total) {
      let s = 0; this.legs = known.map(p => { const a = s; s += p.len / total * this.km; return { s0: a, s1: s, r: p.r ?? -1, gust: wind(p.r ?? -1, p.mph), survey: !!p.mph, width: p.wid ?? 0, name: p.name }; });
    } else this.legs = [{ s0: 0, s1: this.km, r: rating, gust: wind(rating, mph), survey: !!mph, width: yards, name: pieces[0]?.name }];
    for (const l of this.legs) { if (!l.gust) l.gust = TYPICAL[0]; if (!l.width) l.width = yards || 50; }
    this.top = this.legs.reduce((a, l) => l.gust > a.gust ? l : a);
  }
  /** Place, heading (radians from east) and leg at s km along the path. */
  spot(s) {
    s = Math.min(this.km, Math.max(0, s)); let i = 0; while (i < this.path.length - 2 && this.s[i + 1] < s) i++;
    const a = this.path[i], b = this.path[i + 1] ?? a, f = this.s[i + 1] > this.s[i] ? (s - this.s[i]) / (this.s[i + 1] - this.s[i]) : 0;
    return { s, lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, heading: Math.atan2(b[0] - a[0], (b[1] - a[1]) * Math.cos(a[0] * rad)), leg: this.legs.find(l => s <= l.s1 + 1e-9) ?? this.legs.at(-1) };
  }
  /** km along the path at a time in minutes after touchdown. */
  sAt(minutes) { return Math.min(1, Math.max(0, minutes / this.minutes)) * this.km; }
  /** km along the path, and m to the left of it, for any place. */
  nearest(lat, lon) {
    const c = Math.cos(lat * rad) * KM; let best = null;
    for (let i = 0; i < Math.max(1, this.path.length - 1); i++) {
      const a = this.path[i], b = this.path[i + 1] ?? a, x = (lon - a[1]) * c, y = (lat - a[0]) * KM, dx = (b[1] - a[1]) * c, dy = (b[0] - a[0]) * KM, n = dx * dx + dy * dy;
      const f = n ? Math.min(1, Math.max(0, (x * dx + y * dy) / n)) : 0, d = Math.hypot(x - f * dx, y - f * dy), len = Math.sqrt(n) || 1;
      if (!best || d < best.d) best = { d, s: this.s[i] + f * Math.sqrt(n), left: n ? (dx * y - dy * x) / len * 1000 : d * 1000 };
    }
    return best;
  }
  /** Like nearest, but with the whole distance, also at bends, and null beyond the two ends of the path. */
  beside(lat, lon) {
    const q = this.nearest(lat, lon), d = q.d * 1000, long = this.km > 0.05; if (!long) return { s: q.s, left: d };
    return (q.s < 1e-6 || q.s > this.km - 1e-6) && d > Math.abs(q.left) + 25 ? null : { s: q.s, left: q.left < 0 ? -d : d };
  }
  /** Vortex at s km, with the reader's changes to the rules. shift: m its center runs left of the recorded track. */
  vortex(s, rules = {}) {
    const { leg } = this.spot(s), base = { gust: (rules.gust ?? leg.gust) * MPH, move: (rules.move ?? this.move / MPH) * MPH, inflow: rules.inflow ?? 30, decay: rules.decay ?? 0.6, shape: rules.shape ?? "rankine", spin: 1 };
    const r = rules.r ?? radiusFor((rules.width ?? leg.width) * YARD, base), o = vortex({ ...base, r }), [right, left] = reach(o, DAMAGE);
    return { ...o, leg, right, left, shift: r * Math.cos(base.inflow * rad) };       // where rotation and forward speed line up
  }
}
