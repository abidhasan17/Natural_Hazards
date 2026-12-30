// Reads radar files away from the page, so that scrolling stays smooth.
import { readScan } from "./source.js";

onmessage = async ({ data: { id, key } }) => {
  try {
    const scan = await readScan(key, got => postMessage({ id, got }));
    const move = new Set(); for (const p of ["ref", "vel", "rho"]) if (scan[p]) for (const a of [scan[p].data, scan[p].az, scan[p].v]) if (a) move.add(a.buffer);
    postMessage({ id, scan }, [...move]);
  } catch (e) { postMessage({ id, error: e.message }); }
};
