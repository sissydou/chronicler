import { useCallback, useState } from "react";

/** What was chosen on this device, or the first option. */
export function readPref<T extends string>(key: string, options: readonly T[]): T {
  try {
    const saved = localStorage.getItem(`chronicler:${key}`) as T | null;
    return saved && options.includes(saved) ? saved : options[0];
  } catch {
    return options[0];
  }
}

/** A choice remembered on this device only, such as how the chat is shown. */
export function usePref<T extends string>(key: string, options: readonly T[]): [T, (v: T) => void] {
  const full = `chronicler:${key}`;
  const [value, setValue] = useState<T>(() => readPref(key, options));
  const change = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(full, v);
      } catch {
        // Storage blocked: the choice lasts until the page closes.
      }
    },
    [full]
  );
  return [value, change];
}
