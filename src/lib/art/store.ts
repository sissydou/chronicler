// Pictures the player adds: character sprites and world covers. The bytes are
// too big for localStorage, so they live in this browser's IndexedDB, like chat
// attachments do. Everything is loaded once into object URLs; if storage is
// blocked the pictures still work until the page is closed.

import { useSyncExternalStore } from "react";
import type { Mood } from "./moods";

const DB = "chronicler-art";
const STORE = "art";

export const spriteKey = (characterId: string, mood: Mood): string => `sprite:${characterId}:${mood}`;
export const worldKey = (worldId: string): string => `world:${worldId}`;

let urls: ReadonlyMap<string, string> = new Map();
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Map<string, string>): void {
  urls = next;
  listeners.forEach((l) => l());
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? req.error);
    });
  } finally {
    db.close();
  }
}

function load(): Promise<void> {
  loading ??= (async () => {
    try {
      const keys = (await run("readonly", (s) => s.getAllKeys())) as string[];
      const blobs = (await run("readonly", (s) => s.getAll())) as Blob[];
      const next = new Map(urls);
      keys.forEach((k, i) => {
        if (!next.has(k)) next.set(k, URL.createObjectURL(blobs[i]));
      });
      publish(next);
    } catch {
      // Storage blocked (private window): start empty.
    }
  })();
  return loading;
}

/** Saves a picture. Resolves false when it will not survive closing the page. */
export async function putArt(key: string, blob: Blob): Promise<boolean> {
  await load();
  const next = new Map(urls);
  const old = next.get(key);
  next.set(key, URL.createObjectURL(blob));
  publish(next);
  if (old) URL.revokeObjectURL(old);
  try {
    await run("readwrite", (s) => s.put(blob, key));
    return true;
  } catch {
    return false;
  }
}

export async function removeArt(match: string | ((key: string) => boolean)): Promise<void> {
  await load();
  const next = new Map(urls);
  const gone = [...next.keys()].filter((k) => (typeof match === "string" ? k === match : match(k)));
  for (const k of gone) {
    URL.revokeObjectURL(next.get(k) as string);
    next.delete(k);
  }
  publish(next);
  for (const k of gone) await run("readwrite", (s) => s.delete(k)).catch(() => undefined);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  void load();
  return () => void listeners.delete(l);
};

/** Key → object URL for every saved picture. */
export function useArt(): ReadonlyMap<string, string> {
  return useSyncExternalStore(subscribe, () => urls, () => urls);
}
