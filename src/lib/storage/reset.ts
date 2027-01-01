import { getSyncEngine } from "./sync";
import { isSyncedKey } from "./sync-engine";

/** Which stored items a reset removes. "settings" is what belongs to this
 *  device (models, keys, personas, tool servers); "stories" is everything that
 *  is copied to the server: characters, worlds and conversations. */
export function keysToClear(keys: readonly string[], what: "settings" | "stories"): string[] {
  return keys.filter((k) => k.startsWith("chronicler.") && k !== "chronicler.sync.meta" && isSyncedKey(k) === (what === "stories"));
}

/** Removes them, and tells the server, which would otherwise hand them back on
 *  the next visit. */
export async function clearStored(what: "settings" | "stories"): Promise<void> {
  for (const k of keysToClear(Object.keys(localStorage), what)) localStorage.removeItem(k);
  await getSyncEngine()?.flush();
}
