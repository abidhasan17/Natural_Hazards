// Several files in one. The files are stored as they are, which every program can open; names in UTF-8.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** files: [[name, text or bytes], ...]; when: the time written into the archive. */
export function zip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], heads = []; let at = 0; const t = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, d = when.getFullYear() - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate();
  const put = (size, fill) => { const b = new Uint8Array(size), v = new DataView(b.buffer); let i = 0; for (const [n, x] of fill) { n === 2 ? v.setUint16(i, x, true) : v.setUint32(i, x, true); i += n; } return b; };
  for (const [name, data] of files) {
    const n = enc.encode(name), b = typeof data === "string" ? enc.encode(data) : data, same = [[2, 0x0800], [2, 0], [2, t], [2, d], [4, crc(b)], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    parts.push(put(30, [[4, 0x04034b50], [2, 20], ...same]), n, b); heads.push(put(46, [[4, 0x02014b50], [2, 20], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), n); at += 30 + n.length + b.length;
  }
  const size = heads.reduce((a, h) => a + h.length, 0); return new Blob([...parts, ...heads, put(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])], { type: "application/zip" });
}
