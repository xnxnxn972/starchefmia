/**
 * Saved data in this browser, as JSON. Some browsers refuse to save (private windows, some
 * in-app browsers, a full disk). Then the value is kept in memory instead, so progress still
 * adds up from game to game until the page is closed.
 */
const unsaved = new Map<string, string | null>();

export function readStored(key: string): unknown {
  try {
    const kept = unsaved.get(key);
    const s = kept !== undefined ? kept : localStorage.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

/** Saves the value; null removes it. */
export function writeStored(key: string, value: unknown) {
  const s = value === null ? null : JSON.stringify(value);
  try {
    if (s === null) localStorage.removeItem(key);
    else localStorage.setItem(key, s);
    // Some browsers drop the write without an error.
    if (localStorage.getItem(key) === s) {
      unsaved.delete(key);
      return;
    }
  } catch {
    /* refused: keep it in memory below */
  }
  unsaved.set(key, s);
}
