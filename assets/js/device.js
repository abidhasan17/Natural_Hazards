// The site as an app: its window, the install button, and packs of data kept on the device. sw.js does the work without a network;
// it is switched on only for those who use the app, so an ordinary visit loads nothing more than before.
export const asApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const kept = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { return null; } };
let offer = null; const say = () => dispatchEvent(new Event("app"));
addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; say(); });
addEventListener("appinstalled", () => { offer = null; worker(); navigator.storage?.persist?.(); say(); });

export const canInstall = () => !!offer;
export async function install() { const o = offer; if (!o) return; offer = null; o.prompt(); await o.userChoice; say(); }

export const canKeep = "serviceWorker" in navigator && "caches" in globalThis && isSecureContext;
/** Switches the service worker on, from now on at every start. */
export async function worker() { if (!canKeep) return; kept("app", "1"); try { const r = await navigator.serviceWorker.register("sw.js"); r.update().catch(() => {}); await navigator.serviceWorker.ready; } catch (e) { console.warn("No use without a network here:", e.message); } }
export function start() { if (asApp || kept("app")) worker(); }

// --- packs ---------------------------------------------------------------------------------------------------------------------------
const address = f => new URL(f, document.baseURI).href, marks = () => JSON.parse(kept("packs") ?? "{}");
/** How many files of a pack are here, and whether they are the present ones. */
export async function stateOf(pack) { if (!canKeep) return { here: 0 }; const c = await caches.open("kept"), have = new Set((await c.keys()).map(r => r.url)), here = pack.files.filter(f => have.has(address(f))).length; return { here, whole: here === pack.files.length, old: here > 0 && marks()[pack.key] !== pack.version }; }
/** Loads what is missing, six files at a time; all of it when the data has changed. tell(n) after every file. */
export async function keep(pack, tell, signal) {
  await worker(); navigator.storage?.persist?.(); const c = await caches.open("kept"), have = new Set((await c.keys()).map(r => r.url)), renew = marks()[pack.key] && marks()[pack.key] !== pack.version, left = pack.files.filter(f => renew || !have.has(address(f))); let n = pack.files.length - left.length; tell(n);
  if (!renew) kept("packs", JSON.stringify({ ...marks(), [pack.key]: pack.version }));
  await Promise.all(Array.from({ length: 6 }, async () => { for (let f; (f = left.shift());) { signal.throwIfAborted(); const r = await fetch(address(f) + "?keep", { cache: "no-cache", signal }); if (!r.ok) throw new Error(`${f}: ${r.status}`); await c.put(address(f), r); tell(++n); } }));
  kept("packs", JSON.stringify({ ...marks(), [pack.key]: pack.version }));
}
export async function drop(pack) { const c = await caches.open("kept"); for (const f of pack.files) await c.delete(address(f)); const m = marks(); delete m[pack.key]; kept("packs", JSON.stringify(m)); }
export async function room() { try { const { usage } = await navigator.storage.estimate(); return usage; } catch { return null; } }
