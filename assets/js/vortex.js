// Parametric hurricane wind field.
//
// V(r) is the gradient-wind profile of Holland (1980), scaled so its peak equals the
// best-track wind once the storm's own motion is taken out. Its shape parameter B is fitted
// to the reported radii of 34, 50 and 64 kt wind; before 2001 there are few, and B then
// comes from the central pressure. Motion is added back as a
// background flow of 0.55 x translation speed, turned 20 deg toward the low-pressure side
// (Lin and Chavas 2012). Air flows inward at 22.6 deg (Zhang and Uhlhorn 2012, mean of
// dropsondes). Winds are 1-minute, 10 m, marine exposure, like the best track itself.
// It is an estimate for looking at a storm, not a design wind.
//
// SI units inside: m, m/s, Pa. Angles in radians, x east, y north.

export const KT = 0.514444, NMI = 1852, KM = 1000;
const RHO = 1.15, OMEGA = 7.2921e-5, R_EARTH = 6.371e6;
export const REDUCTION = 0.9;                 // surface wind / gradient wind in the eyewall
const BACKGROUND = 0.55, TURN = 20 * Math.PI / 180, INFLOW = 22.6 * Math.PI / 180;

/** Environmental pressure (hPa) when the best track gives none. Defaults as used in CLIMADA. */
const P_ENV = { NA: 1010, EP: 1010, SA: 1010, WP: 1005, NI: 1005, SI: 1005, SP: 1004 };

/** Radius of maximum wind in km: Willoughby, Darling and Rahn (2006), eq. 7a. */
export const rmaxKm = (gradientWind, lat) => 46.4 * Math.exp(-0.0155 * gradientWind + 0.0169 * Math.abs(lat));

/**
 * Everything the profile needs at one moment.
 * now: {lat, lon, w (kt), pm (hPa, from the agency that gave the wind), rmw (nmi), poci (hPa), u, v (translation, m/s)}
 * tune: {b, r} multiply the default Holland B and radius of maximum wind.
 */
export function vortex(now, basin, tune = {}) {
  const hemi = now.lat < 0 ? -1 : 1;
  const c = BACKGROUND * Math.hypot(now.u, now.v), a = Math.atan2(now.v, now.u) + hemi * TURN;
  const vmax = now.w * KT;
  const vs = Math.max(vmax - c, 0.5 * vmax);          // the storm's own share at the surface
  const vg = vs / REDUCTION;
  const rm = (now.rmw ? now.rmw * NMI : rmaxKm(vg, now.lat) * KM) * (tune.r ?? 1);
  const dp = now.pm ? ((now.poci || P_ENV[basin] || 1010) - now.pm) * 100 : 0;
  // Holland (1980): B = rho e V^2 / dp, kept between 1 and 2.5. 1.5 when no pressure was reported.
  let b = now.b ?? (dp > 200 ? Math.min(2.5, Math.max(1, RHO * Math.E * vg * vg / dp)) : 1.5);
  b = Math.min(3, Math.max(0.5, b * (tune.b ?? 1)));
  const f = 2 * OMEGA * Math.abs(Math.sin(now.lat * Math.PI / 180));
  const at = { hemi, vs, rm, b, f, vg, bx: c * Math.cos(a), by: c * Math.sin(a), lat: now.lat, lon: now.lon,
    coslat: Math.cos(now.lat * Math.PI / 180), rmwKnown: !!now.rmw, bFrom: now.b != null ? "radii" : dp > 200 ? "pressure" : "assumed" };
  at.peak = shape(at, rm);
  return at;
}

/** Holland gradient-wind shape, not yet scaled. */
function shape(o, r) {
  const x = Math.pow(o.rm / r, o.b), c = r * o.f / (2 * o.vg);
  return Math.sqrt(x * Math.exp(1 - x) + c * c) - c;
}
/** Wind of the symmetric storm at radius r (m), in m/s at the surface. */
export const profile = (o, r) => r < 1 ? 0 : o.vs * shape(o, r) / o.peak;

/**
 * The B whose symmetric profile comes closest (least squares, in wind) to the reported radii.
 * radii: {34: [NE, SE, SW, NW], 50: ..., 64: ...} in nmi. Null when they do not constrain it.
 */
export function fitB(now, basin, radii) {
  const o = vortex({ ...now, b: null }, basin), want = [];
  for (const [kt, q] of Object.entries(radii)) {
    const reach = q?.filter(Boolean) ?? [], r = reach.reduce((a, v) => a + v, 0) / reach.length * NMI;
    if (reach.length >= 3 && r > 1.15 * o.rm && kt * KT < 0.95 * o.vs) want.push([r, kt * KT]);
  }
  if (!want.length) return null;
  let best = null, least = Infinity;
  for (let b = 0.5; b <= 2.5; b += 0.02) {
    o.b = b; o.peak = shape(o, o.rm);
    const miss = want.reduce((a, [r, v]) => a + (profile(o, r) - v) ** 2, 0);
    if (miss < least) { least = miss; best = b; }
  }
  return best;
}

/** Wind vector [u, v] in m/s at an offset (dx, dy) in meters from the center. */
export function windAt(o, dx, dy, out = [0, 0]) {
  const r = Math.hypot(dx, dy);
  if (r < 1) { out[0] = o.bx; out[1] = o.by; return out; }
  const s = profile(o, r) / r, ci = Math.cos(INFLOW), si = Math.sin(INFLOW);
  // Tangential direction is counterclockwise in the north, clockwise in the south.
  const tx = -dy * o.hemi, ty = dx * o.hemi;
  out[0] = s * (tx * ci - dx * si) + o.bx;
  out[1] = s * (ty * ci - dy * si) + o.by;
  return out;
}

/** Offset in meters of (lat, lon) from the storm center, on a local flat earth. */
export function offset(o, lat, lon) {
  let d = lon - o.lon; d -= 360 * Math.round(d / 360);
  return [d * Math.PI / 180 * R_EARTH * Math.cos((lat + o.lat) / 2 * Math.PI / 180), (lat - o.lat) * Math.PI / 180 * R_EARTH];
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const q = Math.PI / 180, s = Math.sin((lat2 - lat1) * q / 2), t = Math.sin((lon2 - lon1) * q / 2);
  return 2 * R_EARTH / 1000 * Math.asin(Math.sqrt(s * s + Math.cos(lat1 * q) * Math.cos(lat2 * q) * t * t));
}
export function bearing(lat1, lon1, lat2, lon2) {
  const q = Math.PI / 180, d = (lon2 - lon1) * q;
  const y = Math.sin(d) * Math.cos(lat2 * q);
  const x = Math.cos(lat1 * q) * Math.sin(lat2 * q) - Math.sin(lat1 * q) * Math.cos(lat2 * q) * Math.cos(d);
  return (Math.atan2(y, x) / q + 360) % 360;
}

/** A storm record from data/seasons, ready to be asked "where and how strong at hour h?" */
export class Track {
  constructor(rec, basin = rec.basin) {
    this.rec = rec; this.n = rec.t.length; this.t = rec.t;
    this.t0 = new Date(rec.t0); this.end = rec.t[this.n - 1];
    this.lat = rec.lat.map(v => v / 100); this.lon = rec.lon.map(v => v / 100);
    for (let i = 1; i < this.n; i++) {              // keep longitudes continuous across 180
      while (this.lon[i] - this.lon[i - 1] > 180) this.lon[i] -= 360;
      while (this.lon[i] - this.lon[i - 1] < -180) this.lon[i] += 360;
    }
    // Translation at each point from its neighbors on both sides, so the wind has no steps.
    const q = Math.PI / 180;
    this.u = []; this.v = [];
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 1), dt = Math.max(1, (this.t[b] - this.t[a]) * 3600);
      this.u.push((this.lon[b] - this.lon[a]) * q * R_EARTH * Math.cos(this.lat[i] * q) / dt);
      this.v.push((this.lat[b] - this.lat[a]) * q * R_EARTH / dt);
    }
    if (rec.r34) this.b = this.t.map((h, i) => rec.w[i] >= 34 ? fitB(this.at(h), basin, { 34: rec.r34?.[i], 50: rec.r50?.[i], 64: rec.r64?.[i] }) : null);
  }
  date(h) { return new Date(this.t0.getTime() + h * 3600e3); }
  /** Linear between best-track points. Missing values are bridged only when both ends exist. */
  at(h) {
    const t = this.t; h = Math.min(this.end, Math.max(0, h));
    let i = 0; while (i < this.n - 2 && t[i + 1] <= h) i++;
    const j = Math.min(i + 1, this.n - 1), f = j > i ? (h - t[i]) / (t[j] - t[i]) : 0;
    const mix = a => !a ? null : a[i] == null || a[j] == null ? (f < 0.5 ? a[i] : a[j]) : a[i] + f * (a[j] - a[i]);
    return { h, i, f, lat: mix(this.lat), lon: mix(this.lon), u: mix(this.u), v: mix(this.v), w: mix(this.rec.w), p: mix(this.rec.p),
      b: mix(this.b), pm: mix(this.rec.pu ?? this.rec.p), rmw: mix(this.rec.rmw), poci: mix(this.rec.poci), st: this.rec.st[f < 0.5 ? i : j] };
  }
  /** Radii of 34, 50 or 64 kt wind [NE, SE, SW, NW] in nmi at the nearest best-track point. */
  radii(kt, h) {
    const a = this.rec["r" + kt]; if (!a) return null;
    const s = this.at(h); return a[s.f < 0.5 ? s.i : Math.min(s.i + 1, this.n - 1)];
  }
}

/** Wind history at a site, one row per `step` hours. Speeds in kt, 1-minute. */
export function siteHistory(track, basin, lat, lon, tune, step = 1 / 6) {
  const rows = [], uv = [0, 0];
  for (let h = 0; h <= track.end + 1e-6; h += step) {
    const now = track.at(h); if (now.w == null) continue;
    const o = vortex(now, basin, tune), [dx, dy] = offset(o, lat, lon);
    const r = Math.hypot(dx, dy); if (r > 1200e3) continue;
    windAt(o, dx, dy, uv);
    rows.push({ h, kt: Math.hypot(uv[0], uv[1]) / KT, from: (Math.atan2(-uv[0], -uv[1]) * 180 / Math.PI + 360) % 360, km: r / 1000 });
  }
  return rows;
}

/** Highest wind over the whole passage on a grid. Returns kt in a Float32Array, row 0 north. */
export function footprint(track, basin, box, nx, ny, tune) {
  const g = new Float32Array(nx * ny), uv = [0, 0], step = 0.5;
  const lats = Array.from({ length: ny }, (_, j) => box.n - (box.n - box.s) * j / (ny - 1));
  const lons = Array.from({ length: nx }, (_, i) => box.w + (box.e - box.w) * i / (nx - 1));
  for (let h = 0; h <= track.end; h += step) {
    const now = track.at(h); if (now.w == null || now.w < 25) continue;
    const o = vortex(now, basin, tune);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const [dx, dy] = offset(o, lats[j], lons[i]);
      if (Math.abs(dx) > 6e5 || Math.abs(dy) > 6e5) continue;
      windAt(o, dx, dy, uv);
      const s = Math.hypot(uv[0], uv[1]) / KT;
      if (s > g[j * nx + i]) g[j * nx + i] = s;
    }
  }
  return g;
}
