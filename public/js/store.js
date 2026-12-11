// Keeps the current brief in this browser only (localStorage), so a refresh, a
// closed tab or a phone killing the browser doesn't lose the work. Nothing goes
// to any server. It expires after 7 days, and "Start fresh" deletes it at once.
// Pure enough to test with a fake storage object.

const KEY = "briefready:v1";
export const STORE_VERSION = 1;
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function save(snapshot, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify({ v: STORE_VERSION, at: Date.now(), ...snapshot }));
    return true;
  } catch {
    return false; // private mode or full storage: the app still works, just without restore
  }
}

export function load(storage = globalThis.localStorage, now = Date.now()) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s !== "object" || s.v !== STORE_VERSION) return null;
    if (!(now - Number(s.at) < MAX_AGE_MS)) { clear(storage); return null; }
    // Only trust shapes we wrote: anything odd is dropped rather than half-restored.
    if (s.items && !Array.isArray(s.items)) return null;
    if (s.text != null && typeof s.text !== "string") return null;
    return s;
  } catch {
    return null;
  }
}

export function clear(storage = globalThis.localStorage) {
  try { storage?.removeItem(KEY); } catch { /* ignore */ }
}
