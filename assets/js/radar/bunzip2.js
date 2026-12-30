// A small bzip2 decompressor. Radar volumes since the early 2000s are a string of short
// bzip2 streams, and browsers have no built-in for that format. Checksums are not verified.

/** src: Uint8Array holding one bzip2 stream from `at`. Returns the unpacked bytes. */
export function bunzip2(src, at = 0) {
  if (src[at] !== 0x42 || src[at + 1] !== 0x5a || src[at + 2] !== 0x68) throw new Error("not bzip2 data");
  const size = (src[at + 3] - 48) * 100000, tt = new Uint32Array(size), used = new Uint8Array(256), order = new Uint8Array(256);
  let out = new Uint8Array(size * 2), n = 0, hold = 0, have = 0;
  at += 4;
  const bits = k => { while (have < k) { hold = (hold << 8) | src[at++]; have += 8; } have -= k; return (hold >>> have) & ((1 << k) - 1); };
  for (;;) {
    const a = bits(24), b = bits(24);
    if (a === 0x177245 && b === 0x385090) return out.subarray(0, n);
    if (a !== 0x314159 || b !== 0x265359) throw new Error("damaged bzip2 block");
    bits(16); bits(16);                                                // checksum
    if (bits(1)) throw new Error("randomized bzip2 blocks are not supported");
    const start = bits(24);

    // Which bytes occur in this block.
    let kinds = 0;
    const rows = bits(16);
    for (let i = 0; i < 16; i++) if (rows & (0x8000 >> i)) { const row = bits(16); for (let j = 0; j < 16; j++) if (row & (0x8000 >> j)) used[kinds++] = i * 16 + j; }

    // Huffman tables, and the list that says which table codes which run of 50 symbols.
    const groups = bits(3), picks = new Uint8Array(bits(15)), front = Uint8Array.from({ length: groups }, (_, i) => i);
    for (let i = 0; i < picks.length; i++) { let j = 0; while (bits(1)) j++; const v = front[j]; for (; j; j--) front[j] = front[j - 1]; picks[i] = front[0] = v; }
    const symbols = kinds + 2, tables = [];
    for (let t = 0; t < groups; t++) {
      const len = new Uint8Array(symbols); let v = bits(5), low = 32, high = 0;
      for (let i = 0; i < symbols; i++) { while (bits(1)) v += bits(1) ? -1 : 1; len[i] = v; if (v < low) low = v; if (v > high) high = v; }
      const limit = new Int32Array(high + 2), base = new Int32Array(high + 2), sorted = new Uint16Array(symbols), count = new Int32Array(high + 2);
      let k = 0;
      for (let l = low; l <= high; l++) for (let i = 0; i < symbols; i++) if (len[i] === l) { sorted[k++] = i; count[l]++; }
      let code = 0, seen = 0;
      for (let l = low; l <= high; l++) { base[l] = seen - code; code += count[l]; seen += count[l]; limit[l] = code - 1; code <<= 1; }
      tables.push({ limit, base, sorted, low });
    }

    // Symbols: run lengths of the front byte, or a move to the front.
    const tally = new Int32Array(256), end = kinds + 1;
    for (let i = 0; i < kinds; i++) order[i] = used[i];
    let m = 0, pick = 0, left = 0, table, run = 0, step = 1;
    for (;;) {
      if (!left) { table = tables[picks[pick++]]; left = 50; }
      left--;
      let l = table.low, v = bits(l);
      while (v > table.limit[l]) { v = (v << 1) | bits(1); l++; }
      const s = table.sorted[v + table.base[l]];
      if (s < 2) { run += step << s; step <<= 1; continue; }
      if (run) { const c = order[0]; tally[c] += run; while (run) { tt[m++] = c; run--; } step = 1; }
      if (s === end) break;
      const j = s - 1, c = order[j];
      order.copyWithin(1, 0, j); order[0] = c;
      tally[c]++; tt[m++] = c;
    }

    // Undo the Burrows-Wheeler transform, then the first run-length step.
    for (let i = 0, sum = 0; i < 256; i++) { const c = tally[i]; tally[i] = sum; sum += c; }
    for (let i = 0; i < m; i++) { const c = tt[i] & 255; tt[tally[c]++] |= i << 8; }
    let p = tt[start] >>> 8, same = 0, last = -1;
    if (out.length < n + m * 2) out = grow(out, n + m * 2);
    for (let i = 0; i < m; i++) {
      const e = tt[p], c = e & 255; p = e >>> 8;
      if (same === 4) { if (out.length < n + c + m - i) out = grow(out, n + c + m - i); out.fill(last, n, n + c); n += c; same = 0; last = -1; continue; }
      if (c === last) same++; else { same = 1; last = c; }
      out[n++] = c;
    }
  }
}
function grow(old, need) { const b = new Uint8Array(Math.max(need, old.length * 1.6 | 0)); b.set(old); return b; }
