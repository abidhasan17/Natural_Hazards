// Reads NEXRAD Level II files (WSR-88D weather radars, 1991 to now) in the browser.
//
// Layout from the Interface Control Documents of the Radar Operations Center (2620002 and
// 2620010): a 24-byte volume header, then messages. Message 31 is a radial since 2008,
// message 1 the older kind. Newer files pack the messages in short bzip2 streams.

import { bunzip2 } from "./bunzip2.js";

const NAMES = { REF: "ref", VEL: "vel", RHO: "rho", "SW ": "sw" };

/**
 * bytes: async iterator of Uint8Array pieces of the file, gzip already removed.
 * Stops as soon as the lowest tilt has reflectivity and velocity.
 * Returns {site, lat, lon, sweeps: [{n, elev, start, az, nyquist, ref, vel, rho}]}; each product is
 * {first, space, gates, data, scale, offset}: value = (data - offset) / scale, codes 0 and 1 mean nothing.
 */
export async function readVolume(bytes) {
  const file = new Reader(bytes), head = await file.take(24);
  if (!head) throw new Error("empty radar file");
  const vol = { site: ascii(head, 20, 4).replace(/[^A-Z]/g, ""), lat: null, lon: null, sweeps: [] }, cuts = new Map();
  const peek = await file.look(6);
  let done = false, rest = new Uint8Array(0);
  const read = more => { const all = rest.length ? join(rest, more) : more, r = messages(all, vol, cuts); done = r.done; rest = all.slice(r.used); };
  if (peek[4] === 0x42 && peek[5] === 0x5a) {
    // Each piece: a 4-byte length (negative marks the last one), then a bzip2 stream.
    while (!done) {
      const h = await file.take(4); if (!h) break;
      const size = Math.abs(new DataView(h.buffer, h.byteOffset).getInt32(0)), pack = await file.take(size); if (!pack) break;
      rest = new Uint8Array(0);                                         // every stream starts on a message
      read(bunzip2(pack));
    }
  } else {
    while (!done) { const more = await file.take(2432 * 100, true); if (!more?.length) break; read(more); }
  }
  await file.close();
  vol.sweeps = [...cuts.values()].filter(c => c.rays.length > 60).map(finish);
  return vol;
}

/** Walk the whole messages in buf. done: two different products of the lowest tilt are complete. */
function messages(buf, vol, cuts) {
  const d = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 0;
  while (p + 28 <= buf.length) {
    const size = d.getUint16(p + 12) * 2, type = buf[p + 15];
    if (type === 31) {
      if (p + 12 + size > buf.length) break;
      if (radial31(d, buf, p + 28, vol, cuts)) return { done: true, used: p };
      p += size + 12;
    } else {
      if (p + 2432 > buf.length) break;
      if (type === 1 && radial1(d, p, cuts)) return { done: true, used: p };
      p += 2432;
    }
  }
  return { done: false, used: p };
}

const cutOf = (cuts, n) => { if (!cuts.has(n)) cuts.set(n, { n, rays: [] }); return cuts.get(n); };
/** The first tilt is done when a cut of a clearly higher tilt starts, or the third cut does. */
function enough(cuts, n, elev) {
  if (n < 2) return false;
  const low = cuts.get(1) ?? cuts.values().next().value, both = [...cuts.values()].filter(c => c.n < n).reduce((s, c) => { const r = c.rays[0]?.on; if (r) { if (r.ref) s.add("ref"); if (r.vel) s.add("vel"); } return s; }, new Set());
  return both.size === 2 && (n > 2 || elev > (low.rays[0]?.elev ?? 0) + 0.6);
}

function radial31(d, buf, p, vol, cuts) {
  const n = buf[p + 22], elev = d.getFloat32(p + 24), blocks = d.getUint16(p + 30);
  if (enough(cuts, n, elev)) return true;
  const ray = { ms: d.getUint32(p + 4), date: d.getUint16(p + 8), az: d.getFloat32(p + 12), elev, on: {}, nyquist: 0 };
  for (let i = 0; i < Math.min(blocks, 10); i++) {
    const at = d.getUint32(p + 32 + 4 * i); if (!at) continue;
    const q = p + at, kind = ascii(buf, q + 1, 3);
    if (kind === "VOL") { vol.lat ??= d.getFloat32(q + 8); vol.lon ??= d.getFloat32(q + 12); }
    else if (kind === "RAD") ray.nyquist = d.getInt16(q + 16) / 100;
    else if (NAMES[kind]) {
      const gates = d.getUint16(q + 8), wide = buf[q + 19] === 16, data = new (wide ? Uint16Array : Uint8Array)(gates);
      for (let g = 0; g < gates; g++) data[g] = wide ? d.getUint16(q + 28 + 2 * g) : buf[q + 28 + g];
      ray.on[NAMES[kind]] = { first: d.getUint16(q + 10), space: d.getUint16(q + 12), gates, scale: d.getFloat32(q + 20), offset: d.getFloat32(q + 24), data };
    }
  }
  cutOf(cuts, n).rays.push(ray);
  return false;
}

function radial1(d, q, cuts) {
  const p = q + 28, n = d.getUint16(p + 16), elev = d.getUint16(p + 14) * 180 / 32768;
  if (n < 1 || n > 30) return false;
  if (enough(cuts, n, elev)) return true;
  const ray = { ms: d.getUint32(p), date: d.getUint16(p + 4), az: d.getUint16(p + 8) * 180 / 32768, elev, on: {}, nyquist: d.getInt16(p + 60) / 100 };
  const take = (name, at, first, space, gates, scale, offset) => {
    if (!at || gates < 2 || p + at + gates > d.byteLength) return;
    ray.on[name] = { first, space, gates, scale, offset, data: new Uint8Array(d.buffer, d.byteOffset + p + at, gates).slice() };
  };
  take("ref", d.getUint16(p + 36), d.getInt16(p + 18), d.getInt16(p + 22), d.getInt16(p + 26), 2, 66);
  take("vel", d.getUint16(p + 38), d.getInt16(p + 20), d.getInt16(p + 24), d.getInt16(p + 28), d.getInt16(p + 42) === 2 ? 2 : 1, 129);
  cutOf(cuts, n).rays.push(ray);
  return false;
}

/** Rays of one cut as flat arrays, sorted by azimuth. */
function finish(cut) {
  const rays = cut.rays.sort((a, b) => a.az - b.az), first = cut.rays.reduce((a, r) => a.date * 864e5 + a.ms < r.date * 864e5 + r.ms ? a : r);
  const s = { n: cut.n, elev: rays.reduce((t, r) => t + r.elev, 0) / rays.length, start: new Date((first.date - 1) * 864e5 + first.ms), az: Float32Array.from(rays, r => r.az), nyquist: rays[rays.length >> 1].nyquist };
  for (const name of ["ref", "vel", "rho", "sw"]) {
    const some = rays.find(r => r.on[name])?.on[name]; if (!some) continue;
    const gates = Math.max(...rays.map(r => r.on[name]?.gates ?? 0)), data = new (some.data.constructor)(gates * rays.length);
    rays.forEach((r, i) => { const m = r.on[name]; if (m) data.set(m.data, i * gates); });
    s[name] = { first: some.first, space: some.space, gates, scale: some.scale, offset: some.offset, data };
  }
  return s;
}

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const join = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };

/** Pulls exact numbers of bytes out of a stream of pieces. */
class Reader {
  constructor(pieces) { this.next = pieces[Symbol.asyncIterator](); this.buf = new Uint8Array(0); this.over = false; }
  async fill(n) {
    while (this.buf.length < n && !this.over) {
      const { value, done } = await this.next.next().catch(() => ({ done: true }));   // a cut-off file: use what came
      if (done) this.over = true; else this.buf = this.buf.length ? join(this.buf, value) : value;
    }
  }
  close() { return this.next.return?.(); }
  async look(n) { await this.fill(n); return this.buf.subarray(0, n); }
  async take(n, partly) {
    await this.fill(n);
    if (this.buf.length < n && !partly) return null;
    const out = this.buf.slice(0, n); this.buf = this.buf.subarray(n); return out;
  }
}
