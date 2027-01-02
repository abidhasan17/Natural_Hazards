// Reads one field from a GRIB2 file: the tables of the World Meteorological Organization, FM 92. Only what the files of the American
// weather model HRRR use: a Lambert grid (template 3.30) and packed numbers, simple (5.0) or complex with differences (5.2, 5.3).

const signed = (v, bits) => { const top = 2 ** (bits - 1); return v >= top ? top - v : v; };                     // GRIB writes the sign as the first bit

/** Numbers of `width` bits, one after the other. */
function reader(b, at) {
  let pos = at * 8; const next = width => { let v = 0, left = width; while (left > 0) { const free = 8 - (pos & 7), take = Math.min(free, left); v = v * 2 ** take + ((b[pos >> 3] >> (free - take)) & ((1 << take) - 1)); pos += take; left -= take; } return v; };
  return { next, many(n, width) { const out = new Float64Array(n); if (width) for (let i = 0; i < n; i++) out[i] = next(width); return out; }, pad() { pos = (pos + 7) & ~7; } };
}

/** bytes: one message. Gives { grid, values: Float32Array (NaN: missing), when: ms of the analysis, discipline, category, number }. */
export function grib(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), d = new DataView(b.buffer, b.byteOffset, b.byteLength), u2 = p => d.getUint16(p), u4 = p => d.getUint32(p), s4 = p => signed(u4(p), 32);
  if (u4(0) !== 0x47524942 || b[7] !== 2) throw new Error("not a GRIB2 message"); const out = { discipline: b[6] }; let p = 16, pack = null, bitmap = null;
  for (;;) {
    if (u4(p) === 0x37373737) break; const size = u4(p), kind = b[p + 4];
    if (kind === 1) out.when = Date.UTC(u2(p + 12), b[p + 14] - 1, b[p + 15], b[p + 16], b[p + 17], b[p + 18]);
    else if (kind === 3) {
      if (u2(p + 12) !== 30) throw new Error(`grid template 3.${u2(p + 12)} is not read here`);
      out.grid = lambert({ nx: u4(p + 30), ny: u4(p + 34), lat1: s4(p + 38) / 1e6, lon1: u4(p + 42) / 1e6, alongGrid: !!(b[p + 46] & 8), lov: u4(p + 51) / 1e6, dx: u4(p + 55) / 1e3, dy: u4(p + 59) / 1e3, scan: b[p + 64], latin1: s4(p + 65) / 1e6, latin2: s4(p + 69) / 1e6, radius: b[p + 14] === 6 ? 6371229 : b[p + 14] === 1 ? u4(p + 16) / 10 ** b[p + 15] : 6367470 });
      if (out.grid.scan !== 64) throw new Error("rows run in an order that is not read here");
    } else if (kind === 4) Object.assign(out, { category: b[p + 9], number: b[p + 10] });
    else if (kind === 5) pack = { n: u4(p + 5), template: u2(p + 9), at: p };
    else if (kind === 6) { if (b[p + 5] === 0) bitmap = b.subarray(p + 6, p + size); else if (b[p + 5] !== 255) throw new Error("a bitmap from elsewhere"); }
    else if (kind === 7) { out.values = unpack(b, d, pack, p + 5, bitmap, out.grid.nx * out.grid.ny); return out; }
    p += size;
  }
  throw new Error("no data in the message");
}

function unpack(b, d, { n, template, at }, start, bitmap, all) {
  const R = d.getFloat32(at + 11), two = 2 ** signed(d.getUint16(at + 15), 16), ten = 10 ** -signed(d.getUint16(at + 17), 16), bits = b[at + 19]; let f, gone = null;
  if (template === 0) f = reader(b, start).many(n, bits);
  else if (template === 2 || template === 3) {
    const missing = b[at + 22], NG = d.getUint32(at + 31), width0 = b[at + 35], widthBits = b[at + 36], length0 = d.getUint32(at + 37), step = b[at + 41], last = d.getUint32(at + 42), lengthBits = b[at + 46], order = template === 3 ? b[at + 47] : 0, extra = template === 3 ? b[at + 48] : 0;
    const r = reader(b, start), first = [], e = extra * 8; for (let i = 0; i < order; i++) first.push(signed(r.next(e), e)); const least = order ? signed(r.next(e), e) : 0;
    const ref = r.many(NG, bits); r.pad(); const width = r.many(NG, widthBits); r.pad(); const length = r.many(NG, lengthBits); r.pad(); f = new Float64Array(n); if (missing) gone = new Uint8Array(n);
    for (let g = 0, k = 0; g < NG; g++) {
      const w = width0 + width[g], m = g === NG - 1 ? last : length0 + step * length[g], none = missing ? 2 ** (w || bits) - 1 : -1;            // all bits set: no value; with two kinds of "no value" also one less
      for (let i = 0; i < m; i++, k++) { const v = w ? r.next(w) : 0; if (missing && (w ? v >= none - (missing - 1) : ref[g] >= none - (missing - 1))) gone[k] = 1; else f[k] = ref[g] + v; }
    }
    if (order) { let a = first[0], c = first[1] ?? 0, seen = 0; for (let k = 0; k < n; k++) { if (gone?.[k]) continue; if (seen < order) { f[k] = first[seen++]; continue; } const v = order === 1 ? f[k] + least + a : f[k] + least + 2 * c - a; if (order === 1) a = v; else { a = c; c = v; } f[k] = v; } }
  } else throw new Error(`packing 5.${template} is not read here`);
  const out = new Float32Array(all); if (!bitmap) { for (let i = 0; i < n; i++) out[i] = gone?.[i] ? NaN : (R + f[i] * two) * ten; return out; }
  for (let i = 0, k = 0; i < all; i++) { const yes = bitmap[i >> 3] >> (7 - (i & 7)) & 1; out[i] = !yes || gone?.[k] ? NaN : (R + f[k] * two) * ten; if (yes) k++; } return out;
}

/** A Lambert conformal grid on a sphere: where a place lies in it, and how far its columns are turned against north. */
export function lambert(g) {
  const k = Math.PI / 180, t = a => Math.tan(Math.PI / 4 + a * k / 2), n = Math.abs(g.latin1 - g.latin2) < 1e-9 ? Math.sin(g.latin1 * k) : Math.log(Math.cos(g.latin1 * k) / Math.cos(g.latin2 * k)) / Math.log(t(g.latin2) / t(g.latin1)), F = Math.cos(g.latin1 * k) * t(g.latin1) ** n / n;
  const turn = lon => n * (((lon - g.lov + 540) % 360 + 360) % 360 - 180) * k, xy = (lat, lon) => { const rho = g.radius * F / t(lat) ** n, a = turn(lon); return [rho * Math.sin(a), -rho * Math.cos(a)]; }, [x0, y0] = xy(g.lat1, g.lon1);
  return { ...g, /** column and row of a place, with fractions */ to(lat, lon) { const [x, y] = xy(lat, lon); return [(x - x0) / g.dx, (y - y0) / g.dy]; },
    /** latitude and longitude of a column and row */ from(i, j) { const x = x0 + i * g.dx, y = y0 + j * g.dy, rho = Math.hypot(x, y), a = Math.atan2(x, -y); return [2 * Math.atan((g.radius * F / rho) ** (1 / n)) / k - 90, ((g.lov + a / n / k + 540) % 360 + 360) % 360 - 180]; },
    /** degrees by which a column points east of north at a longitude */ turned: lon => turn(lon) / k };
}
