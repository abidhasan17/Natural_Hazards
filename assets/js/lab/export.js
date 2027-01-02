// What can be taken from the Research Workbench: the events as files, and the question as a program.

import { parquet } from "./table.js";

export function save(name, data, type = "text/plain") {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
}
const cell = v => v == null ? "" : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
const names = T => T.info.columns.map(c => c.name);

/** The chosen events with all columns. The first lines say where they come from; most programs skip lines that begin with #. */
export async function csv(T, rows, head = []) {
  const c = names(T); await T.need(c); const out = [...head.map(h => "# " + h), c.join(",")]; for (const i of rows) out.push(c.map(n => cell(T.value(n, i))).join(",")); return out.join("\n") + "\n";
}
export async function geojson(T, rows, head = []) {
  const c = names(T).filter(n => n !== "lat" && n !== "lon"); await T.need(names(T)); const la = T.num("lat"), lo = T.num("lon"), out = [];
  for (const i of rows) out.push(JSON.stringify({ type: "Feature", id: T.text("id", i), geometry: la[i] === la[i] ? { type: "Point", coordinates: [lo[i], la[i]] } : null, properties: Object.fromEntries(c.map(n => [n, T.value(n, i)])) }));
  return `{"type":"FeatureCollection","description":${JSON.stringify(head.join(" "))},"features":[\n${out.join(",\n")}\n]}\n`;
}
/** Same names and kinds of columns as in the table. */
export async function parquetFile(T, rows, head = []) {
  const P = await parquet(), columns = T.info.columns; await T.need(names(T));
  // Times carry no zone, as in the table: some lists are in local time, and the name of the column says which.
  const schema = [{ name: "root", num_children: columns.length }, ...columns.map(c => c.kind === "text" ? { name: c.name, type: "BYTE_ARRAY", converted_type: "UTF8", logical_type: { type: "STRING" }, repetition_type: "REQUIRED" } : c.kind === "time" ? { name: c.name, type: "INT64", logical_type: { type: "TIMESTAMP", isAdjustedToUTC: false, unit: "MILLIS" }, repetition_type: "OPTIONAL" } : { name: c.name, type: "DOUBLE", repetition_type: "OPTIONAL" })];
  const columnData = columns.map(c => { if (c.kind === "text") return { name: c.name, data: Array.from(rows, i => T.text(c.name, i)) }; const v = T.num(c.name); return { name: c.name, data: Array.from(rows, i => v[i] !== v[i] ? null : c.kind === "time" ? BigInt(v[i]) : v[i]) }; });
  return new Blob([P.parquetWriteBuffer({ columnData, schema, kvMetadata: [{ key: "description", value: head.join(" ") }] })], { type: "application/vnd.apache.parquet" });
}

// --- programs ---------------------------------------------------------------------------------------------------

const keep = new Map(), source = path => { if (!keep.has(path)) keep.set(path, fetch(path).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.text(); })); return keep.get(path); };
/** JSON as Python writes it, one key of the question on each line. */
const py = (v, pad = "") => v === null ? "None" : v === true ? "True" : v === false ? "False" : Array.isArray(v) ? `[${v.map(x => py(x)).join(", ")}]` : typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${pad}${JSON.stringify(k)}: ${py(x)}`).join(pad ? "," : ", ")}}` : JSON.stringify(v);
const clean = v => JSON.parse(JSON.stringify(v, (k, x) => typeof x === "number" && !Number.isFinite(x) ? null : x));

/** A program that loads the tables, asks the same questions, prints the numbers and draws the figure. */
export async function python(asks, view, about) {
  const module = await source("science/workbench.py"), body = module.slice(module.indexOf("import hashlib"));
  return `"""\n${about.join("\n")}\n\nNeeds: pip install numpy pandas pyarrow scipy matplotlib\nThe tables are loaded once into the folder hazard-tables. Code: MIT-style use is planned; see the repository for the license.\n"""\n${body.trimEnd()}\n\n\n# ---- the question --------------------------------------------------------------------------------------------------------------\nQUESTIONS = ${py(asks.map(clean), "\n     ").replace("[{\n     ", "[\n    {").replaceAll("}, {\n     ", "},\n    {")}\nVIEW = ${py(clean(view), "\n    ")}\n\nif __name__ == "__main__":\n    run(QUESTIONS, VIEW)\n`;
}
export async function notebook(asks, view, about) {
  const module = await source("science/workbench.py"), body = module.slice(module.indexOf("import hashlib")).trimEnd(), lines = t => t.split("\n").map((l, i, a) => i < a.length - 1 ? l + "\n" : l), code = t => ({ cell_type: "code", id: "c" + Math.random().toString(36).slice(2, 9), execution_count: null, metadata: {}, outputs: [], source: lines(t) }), text = t => ({ cell_type: "markdown", id: "m" + Math.random().toString(36).slice(2, 9), metadata: {}, source: lines(t) });
  const cells = [text(`# ${view.title}\n\n${about.join("\n\n")}`), code("# only if they are missing\n# %pip install numpy pandas pyarrow scipy matplotlib"), text("## The question\n\nChange it and run everything again."), code(`QUESTIONS = ${py(asks.map(clean), "\n     ").replace("[{\n     ", "[\n    {").replaceAll("}, {\n     ", "},\n    {")}\nVIEW = ${py(clean({ ...view, file: "figure.png" }), "\n    ")}`), text("## Tools\n\nThe same code as `science/workbench.py` in the repository."), code(body), text("## Answer"), code("%matplotlib inline\npicked = run(QUESTIONS, VIEW)"), text("## Go on from here\n\n`picked[0]` is a pandas table with the events."), code("picked[0].describe()")];
  return JSON.stringify({ cells, metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" }, language_info: { name: "python" } }, nbformat: 4, nbformat_minor: 5 }, null, 1);
}
/** The extreme value analysis of the wind engineering page as a program. */
export async function extremesPython(q, unit, about) {
  const module = await source("science/extremes.py"), body = module.slice(module.indexOf("import math"));
  return `"""\n${about.join("\n")}\n\nNeeds: pip install numpy pandas pyarrow scipy matplotlib\nThe gusts of all airports are loaded once into the folder hazard-tables.\n"""\n${body.trimEnd()}\n\n\n# ---- the question ---------------------------------------------------------------------------------------------------------------\nQUESTION = ${py(q, "\n    ")}\n\nif __name__ == "__main__":\n    run(QUESTION, unit="${{ kt: "kt", mph: "mph", ms: "m/s", kmh: "km/h" }[unit]}")\n`;
}
export async function extremesMatlab(q, unit, about) {
  const body = await source("science/extremes.m");
  return `${about.map(l => "% " + l).join("\n")}\n% Needs MATLAB R2019a or later, no toolboxes.\n\nq = jsondecode('${JSON.stringify({ threshold: 0, ...q }).replaceAll("'", "''")}');\nunit = '${{ kt: "kt", mph: "mph", ms: "m/s", kmh: "km/h" }[unit]}';\n\n${body.slice(body.indexOf("%% ---- the program"))}`;
}
/** The question of the page on compound hazards as a program. */
export async function togetherPython(q, about) {
  const module = await source("science/together.py"), i = module.indexOf("import urllib.request"), j = module.indexOf("QUESTION = {"), k = module.indexOf("\n", j); return `"""\n${about.join("\n")}\n\nNeeds: pip install numpy pandas pyarrow\n"""\n${module.slice(i, j)}QUESTION = ${py(q)}${module.slice(k)}`;
}
/** The same in MATLAB, without toolboxes. */
export async function matlab(asks, view, about) {
  const body = await source("science/workbench.m"), quote = v => `'${JSON.stringify(clean(v)).replaceAll("'", "''")}'`;
  return `${about.map(l => "% " + l).join("\n")}\n% Needs MATLAB R2019a or later, no toolboxes.\n\nquestions = {${asks.map(quote).join(", ...\n             ")}};\nview = jsondecode(${quote(view)});\n\n${body.slice(body.indexOf("%% ---- the program"))}`;
}
