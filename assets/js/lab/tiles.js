// Reads map tiles out of one large file on another server, piece by piece (PMTiles version 3), and the shapes in them (Mapbox vector tiles).

const fetchPart = async (url, from, length) => { for (let n = 0; ; n++) { const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } }).catch(() => null); if (r?.status === 206) return new Uint8Array(await r.arrayBuffer()); if (n === 2) throw new Error("the map of buildings did not answer"); await new Promise(go => setTimeout(go, 700 * (n + 1))); } };
const unzip = async bytes => bytes[0] === 0x1f && bytes[1] === 0x8b ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : bytes;
/** Number at a place, seven bits at a time. p: { b: bytes, i: place } */
function varint(p) { let v = 0, m = 1; for (;;) { const c = p.b[p.i++]; v += (c & 127) * m; if (c < 128) return v; m *= 128; } }

/** Number of a tile along the Hilbert curve, counted over all zoom levels below. */
export function tileId(z, x, y) { let d = 0; for (let s = 2 ** (z - 1); s >= 1; s /= 2) { const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0; d += s * s * ((3 * rx) ^ ry); if (ry === 0) { if (rx === 1) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); } else { x &= s - 1; y &= s - 1; } [x, y] = [y, x]; } else { x &= s - 1; y &= s - 1; } } return (4 ** z - 1) / 3 + d; }
export function directory(b) {
  const p = { b, i: 0 }, n = varint(p), id = new Float64Array(n), run = new Float64Array(n), len = new Float64Array(n), at = new Float64Array(n); let last = 0; for (let k = 0; k < n; k++) id[k] = last += varint(p); for (let k = 0; k < n; k++) run[k] = varint(p); for (let k = 0; k < n; k++) len[k] = varint(p); for (let k = 0; k < n; k++) { const v = varint(p); at[k] = v === 0 && k ? at[k - 1] + len[k - 1] : v - 1; } return { id, run, len, at };
}
export class Tiles {
  constructor(url) { this.url = url; this.kept = new Map(); this.loaded = 0; }
  async open() { const b = await fetchPart(this.url, 0, 16384), v = new DataView(b.buffer), u = i => Number(v.getBigUint64(i, true)); if (String.fromCharCode(...b.slice(0, 7)) !== "PMTiles") throw new Error("not a file of map tiles"); Object.assign(this, { leaves: u(40), data: u(56), zoom: b[101] }); const from = u(8), len = u(16); this.root = directory(await unzip(from + len <= b.length ? b.slice(from, from + len) : await fetchPart(this.url, from, len))); return this; }
  leaf(at, len) { const key = at; if (!this.kept.has(key)) this.kept.set(key, fetchPart(this.url, this.leaves + at, len).then(unzip).then(directory)); return this.kept.get(key); }
  /** Bytes of one tile, or null where there is nothing. */
  async tile(z, x, y) {
    const id = tileId(z, x, y); let d = this.root; for (let deep = 0; deep < 4; deep++) { let a = 0, b = d.id.length - 1; while (a < b) { const m = (a + b + 1) >> 1; d.id[m] <= id ? a = m : b = m - 1; } if (!d.id.length || d.id[a] > id) return null; if (d.run[a] === 0) { d = await this.leaf(d.at[a], d.len[a]); continue; } if (id >= d.id[a] + d.run[a]) return null; const raw = await fetchPart(this.url, this.data + d.at[a], d.len[a]); this.loaded += raw.length; return unzip(raw); } return null;
  }
}

/** Shapes of one layer of a vector tile: [{ tags, rings: [[x, y], ...] in parts of the tile from 0 to 1 }] */
export function shapes(b, layer) {
  const out = [], text = new TextDecoder(), each = (p, end, f) => { while (p.i < end) { const k = varint(p), kind = k & 7, n = k >> 3; if (kind === 2) { const len = varint(p), to = p.i + len; f(n, kind, to); p.i = to; } else if (kind === 0) f(n, kind, varint(p)); else if (kind === 1) { f(n, kind, p.i); p.i += 8; } else if (kind === 5) { f(n, kind, p.i); p.i += 4; } else throw new Error("not a vector tile"); } }, view = new DataView(b.buffer, b.byteOffset, b.length), p = { b, i: 0 };
  each(p, b.length, (n, _, end) => {
    if (n !== 3) return; const keys = [], values = [], raw = []; let name = "", extent = 4096;
    each(p, end, (m, kind, to) => { if (m === 1) name = text.decode(b.subarray(p.i, to)); else if (m === 5) extent = to; else if (m === 3) keys.push(text.decode(b.subarray(p.i, to))); else if (m === 2) raw.push([p.i, to]); else if (m === 4) { let v = null; each(p, to, (q, _, x) => { v = q === 1 ? text.decode(b.subarray(p.i, x)) : q === 2 ? view.getFloat32(x, true) : q === 3 ? view.getFloat64(x, true) : q === 6 ? (x % 2 ? -(x + 1) / 2 : x / 2) : q === 7 ? !!x : x; }); values.push(v); } });
    if (name !== layer) return; for (const [from, to] of raw) {
      const q = { b, i: from }, tags = {}, rings = []; let type = 0; each(q, to, (m, _, x) => { if (m === 3) type = x; else if (m === 2) while (q.i < x) { const k = varint(q); tags[keys[k]] = values[varint(q)]; } else if (m === 4) { let px = 0, py = 0, ring = null; while (q.i < x) { const c = varint(q), cmd = c & 7, n = c >> 3; if (cmd === 7) { if (ring) rings.push(ring); ring = null; continue; } for (let k = 0; k < n; k++) { const dx = varint(q), dy = varint(q); px += dx % 2 ? -(dx + 1) / 2 : dx / 2; py += dy % 2 ? -(dy + 1) / 2 : dy / 2; if (cmd === 1) ring = []; ring.push([px / extent, py / extent]); } } } }); if (type === 3 && rings.length) out.push({ tags, rings });
    }
  }); return out;
}
const RAD = Math.PI / 180; export const tileOf = (lat, lon, z) => [(lon + 180) / 360 * 2 ** z, (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** z], placeOf = (x, y, z) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / RAD, x / 2 ** z * 360 - 180];
