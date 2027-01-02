// Typed KV helpers over server/storage.mjs using the exact same keys as the
// Web UI (src/lib/session/store.ts, src/lib/scene/store.ts, etc.) so iOS and
// browser clients stay seamlessly in sync.

import type { Character, ChatTurn } from "../../src/lib/orchestrator/types";
import type { SessionMeta } from "../../src/lib/session/store";
import type { SceneState } from "../../src/lib/scene/state";
import type { Chronicle } from "../../src/lib/story/chronicle";
import type { World } from "../../src/lib/worlds/store";
import type { StorageLike } from "./types";

export const K_SESSIONS = "chronicler.sessions.v1";
export const K_CHARACTERS = "chronicler.characters.v1";
export const K_WORLDS = "chronicler.worlds.v1";
export const K_TURNS = (sessionId: string) => `chronicler.session.${sessionId}.turns`;
export const K_SCENE = (sessionId: string) => `chronicler.scene.v1.${sessionId}`;
export const K_CHRONICLE = (sessionId: string) => `chronicler.chronicle.v1.${sessionId}`;

export class MobileKvStore {
  constructor(private readonly storage: StorageLike) {}

  async readJson<T>(key: string, fallback: T): Promise<{ data: T; rev: number }> {
    const doc = await this.storage.get(key);
    if (!doc || doc.deleted || doc.value === null) {
      return { data: fallback, rev: doc?.rev ?? 0 };
    }
    try {
      return { data: JSON.parse(doc.value) as T, rev: doc.rev };
    } catch {
      return { data: fallback, rev: doc.rev };
    }
  }

  /** Optimistic read-modify-write with automatic retry on 409 conflicts. */
  async updateJson<T>(
    key: string,
    fallback: T,
    updater: (cur: T) => T | Promise<T>,
    maxAttempts = 4
  ): Promise<T> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { data, rev } = await this.readJson<T>(key, fallback);
      const next = await updater(data);
      const res = await this.storage.put(key, JSON.stringify(next), {
        base_rev: rev > 0 ? rev : undefined,
      });
      if (res.ok) return next;
      if (res.conflict && attempt < maxAttempts - 1) continue;
      throw new Error(res.error ?? `KV update failed (${res.status})`);
    }
    throw new Error(`KV update conflict exhausted for ${key}`);
  }

  async deleteKey(key: string): Promise<void> {
    const doc = await this.storage.get(key);
    if (!doc || doc.deleted) return;
    await this.storage.put(key, "", { base_rev: doc.rev, deleted: true });
  }

  // ---- Characters ----

  async listCharacters(): Promise<Character[]> {
    const { data } = await this.readJson<Character[]>(K_CHARACTERS, []);
    // Characters saved long ago name one world instead of a list.
    return Array.isArray(data) ? data.map((c) => (!c.world_ids?.length && c.world_id ? { ...c, world_ids: [c.world_id] } : c)) : [];
  }

  async getCharacter(id: string): Promise<Character | null> {
    const all = await this.listCharacters();
    return all.find((c) => c.id === id) ?? null;
  }

  async upsertCharacter(char: Character): Promise<Character> {
    await this.updateJson<Character[]>(K_CHARACTERS, [], (all) => {
      const idx = all.findIndex((c) => c.id === char.id);
      if (idx >= 0) {
        const copy = [...all];
        copy[idx] = char;
        return copy;
      }
      return [char, ...all];
    });
    return char;
  }

  async deleteCharacter(id: string): Promise<boolean> {
    let removed = false;
    await this.updateJson<Character[]>(K_CHARACTERS, [], (all) => {
      const next = all.filter((c) => c.id !== id);
      removed = next.length !== all.length;
      return next;
    });
    return removed;
  }

  // ---- Sessions ----

  async listSessions(): Promise<SessionMeta[]> {
    const { data } = await this.readJson<SessionMeta[]>(K_SESSIONS, []);
    const list = Array.isArray(data) ? data : [];
    return [...list].sort((a, b) => (b.last_at ?? "").localeCompare(a.last_at ?? ""));
  }

  async getSession(id: string): Promise<SessionMeta | null> {
    const all = await this.listSessions();
    return all.find((s) => s.id === id) ?? null;
  }

  async saveSessionMeta(meta: SessionMeta): Promise<SessionMeta> {
    await this.updateJson<SessionMeta[]>(K_SESSIONS, [], (all) => {
      const idx = all.findIndex((s) => s.id === meta.id);
      if (idx >= 0) {
        const copy = [...all];
        copy[idx] = meta;
        return copy;
      }
      return [meta, ...all];
    });
    return meta;
  }

  async deleteSession(id: string): Promise<boolean> {
    let removed = false;
    await this.updateJson<SessionMeta[]>(K_SESSIONS, [], (all) => {
      const next = all.filter((s) => s.id !== id);
      removed = next.length !== all.length;
      return next;
    });
    await this.deleteKey(K_TURNS(id));
    return removed;
  }

  // ---- Turns ----

  async loadTurns(sessionId: string): Promise<ChatTurn[]> {
    const { data } = await this.readJson<ChatTurn[]>(K_TURNS(sessionId), []);
    return Array.isArray(data) ? data : [];
  }

  async saveTurns(sessionId: string, turns: ChatTurn[]): Promise<ChatTurn[]> {
    return this.updateJson<ChatTurn[]>(K_TURNS(sessionId), [], () => turns);
  }

  // ---- Optional scene / chronicle context ----

  async loadScene(sessionId: string): Promise<SceneState | null> {
    const { data } = await this.readJson<SceneState | null>(K_SCENE(sessionId), null);
    return data;
  }

  async saveScene(sessionId: string, scene: SceneState): Promise<void> {
    await this.updateJson<SceneState | null>(K_SCENE(sessionId), null, () => scene);
  }

  async listWorlds(): Promise<World[]> {
    const { data } = await this.readJson<World[]>(K_WORLDS, []);
    return Array.isArray(data) ? data : [];
  }

  async loadChronicle(sessionId: string): Promise<Chronicle | null> {
    const { data } = await this.readJson<Chronicle | null>(K_CHRONICLE(sessionId), null);
    return data;
  }
}
