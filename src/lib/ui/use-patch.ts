import { useEffect, useState } from "react";

/** Unsaved changes, kept while the app is open so that looking at another page
 *  and coming back does not lose them. */
const kept = new Map<string, object>();

/** Edits on top of something saved. Only what was touched is held, so a change
 *  made elsewhere in the meantime still shows through. */
export function usePatch<T extends object>(key: string, saved: T) {
  const [patch, setPatch] = useState<Partial<T>>(() => (kept.get(key) as Partial<T> | undefined) ?? {});
  const dirty = (Object.keys(patch) as (keyof T)[]).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(saved[k]));

  useEffect(() => {
    if (dirty) kept.set(key, patch);
    else kept.delete(key);
  }, [key, patch, dirty]);

  // Closing the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    value: { ...saved, ...patch } as T,
    dirty,
    set: (o: Partial<T>) => setPatch((p) => ({ ...p, ...o })),
    clear: () => setPatch({}),
  };
}
