import { useEffect, useState } from "react";
import { getSyncEngine, type SyncStatus } from "../storage/sync";

/** When the server went out of reach, or null while all is well. Retrying
 *  ("syncing") changes nothing: only a finished save does. */
export function troubleSince(since: number | null, state: SyncStatus["state"] | undefined, now: number): number | null {
  if (state === "offline" || state === "error") return since ?? now;
  return state === "syncing" ? since : null;
}

/** Whether the chats are safe on the server. Null when there is no server. */
export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(() => getSyncEngine()?.status() ?? null);
  useEffect(() => {
    const engine = getSyncEngine();
    if (!engine) return;
    setStatus(engine.status());
    return engine.onStatus(setStatus);
  }, []);
  return status;
}
