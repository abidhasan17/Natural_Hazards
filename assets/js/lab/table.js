// The tables of datasets/tables in the browser: only the columns that are needed are fetched and unpacked.

let lib;
export const parquet = () => lib ??= import("../../vendor/parquet.js");

/** A file on the server, read in parts where the server allows it. counted(bytes) hears of every part that arrives. */
export function remote(url, size, counted) {
  let whole;
  return {
    byteLength: size,
    async slice(a, b = size) {
      if (whole) return (await whole).slice(a, b);
      const r = await fetch(url, { headers: { Range: `bytes=${a}-${b - 1}` } });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if (r.status === 206) { const q = await r.arrayBuffer(); counted?.(q.byteLength); return q; }
      whole = r.arrayBuffer(); counted?.(size); return (await whole).slice(a, b);          // the server sent everything at once
    },
  };
}

/** One dataset. Numbers and times become Float64Array (NaN = empty), words become codes into a list, long lists of words stay as they are. */
export class Table {
  constructor(info, file) { this.info = info; this.file = file; this.n = info.rows; this.kept = new Map(); this.kind = new Map(info.columns.map(c => [c.name, c])); }
  /** Fetches the columns that are not here yet. */
  async need(names) {
    const gone = [...new Set(names)].filter(n => this.kind.has(n) && !this.kept.has(n)); if (!gone.length) return this;
    const P = await parquet(); this.meta ??= await P.parquetMetadataAsync(this.file);
    const raw = new Map(gone.map(n => [n, this.kind.get(n).kind === "text" ? new Array(this.n) : new Float64Array(this.n).fill(NaN)]));
    await P.parquetRead({ file: this.file, metadata: this.meta, columns: gone, parsers: { timestampFromMilliseconds: Number },
      onChunk: ({ columnName, columnData, rowStart }) => { const to = raw.get(columnName); for (let i = 0; i < columnData.length; i++) { const v = columnData[i]; if (v != null) to[rowStart + i] = typeof v === "bigint" ? Number(v) : v; } } });
    for (const [n, v] of raw) this.kept.set(n, this.kind.get(n).kind === "text" ? coded(v) : { v });
    return this;
  }
  num(name) { return this.kept.get(name).v; }
  /** {code, words} or {text} */
  words(name) { return this.kept.get(name); }
  text(name, i) { const c = this.kept.get(name); return c.text ? c.text[i] : c.words[c.code[i]]; }
  /** Value of any column for export: a number, null, a word, or a time as ISO text. */
  value(name, i) {
    const k = this.kind.get(name).kind; if (k === "text") return this.text(name, i);
    const v = this.num(name)[i]; return v !== v ? null : k === "time" ? new Date(v).toISOString().slice(0, 16) + (this.info.time === "time_utc" ? "Z" : "") : v;
  }
}
function coded(v) {
  const seen = new Map(), code = new Uint32Array(v.length);
  for (let i = 0; i < v.length; i++) { const w = v[i] ?? ""; let c = seen.get(w); if (c === undefined) { if (seen.size > 20000) return { text: v.map(q => q ?? "") }; seen.set(w, c = seen.size); } code[i] = c; }
  return { code, words: [...seen.keys()] };
}
