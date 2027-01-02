// What the phone's pages need besides the chat itself: the library and its
// built-in characters, worlds, branching, ideas, the scene and the search.

import { createHash, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { demoKeyOf, isAsShipped } from "../../src/lib/cards/demo-ids";
import { DEMOS, type DemoKey } from "../../src/lib/cards/demos";
import { MOODS } from "../../src/lib/art/moods";
import type { Character } from "../../src/lib/orchestrator/types";
import type { MobileChatRunner } from "./chat-runner";
import { readJsonBody, sendError, sendJson } from "./http";
import type { MobileKvStore } from "./kv-adapter";
import type { StorageLike } from "./types";

const MAX_HITS = 80;
const DATA_URL = /^data:(image\/[\w.+-]+);base64,(.+)$/s;

/** A character as the phone gets it. The web keeps the picture inside the
 *  character, which would make the list megabytes long: here it is a link. */
export function forPhone(c: Character) {
  const { raw_card: _card, system_prompt: _prompt, avatar_url, ...rest } = c;
  const builtin = demoKeyOf(c.id);
  const inside = avatar_url?.startsWith("data:");
  return {
    ...rest,
    avatar_url: inside ? `/api/v1/characters/${encodeURIComponent(c.id)}/avatar?v=${createHash("sha256").update(avatar_url!).digest("hex").slice(0, 12)}` : avatar_url,
    ...(builtin ? { builtin, as_shipped: isAsShipped(c, builtin) } : {}),
  };
}

const text = (v: unknown, max = 40_000): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);
const texts = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : undefined);

/** The fields a phone may change, and only those it sent. */
function editsOf(body: Record<string, unknown>, cur: Character): Partial<Character> {
  const greetings = Array.isArray(body.greetings) ? body.greetings.map((g, i) => ({ text: text(g) ?? "", mood: Array.isArray(body.greeting_moods) ? String(body.greeting_moods[i]) : "calm" })).filter((g) => g.text.trim()) : undefined;
  const color = text(body.color);
  const edits: Partial<Character> = {
    name: text(body.name, 200)?.trim() || undefined,
    description: text(body.description),
    personality: text(body.personality),
    scenario: text(body.scenario),
    mes_example: text(body.mes_example),
    tags: texts(body.tags),
    world_ids: texts(body.world_ids),
    greetings: greetings?.map((g) => g.text),
    greeting_moods: greetings && Array.isArray(body.greeting_moods) ? greetings.map((g) => ((MOODS as readonly string[]).includes(g.mood) ? g.mood : "calm")) : undefined,
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
  };
  const next = Object.fromEntries(Object.entries(edits).filter(([, v]) => v !== undefined)) as Partial<Character>;
  // The old single world would come back on the next read.
  return next.world_ids && cur.world_id ? { ...next, world_id: undefined } : next;
}

/** True when the request was one of these and has been answered. */
export async function handlePages(req: IncomingMessage, res: ServerResponse, url: URL, { kv, runner, storage }: { kv: MobileKvStore; runner: MobileChatRunner; storage: StorageLike }): Promise<boolean> {
  const method = req.method ?? "GET";
  const path = url.pathname.slice("/api/v1".length);
  const done = (status: number, body: unknown) => (sendJson(res, status, body), true);
  const no = (status: number, code: string, message: string) => (sendError(res, status, code, message), true);

  if (path === "/worlds" && method === "GET") return done(200, { worlds: await kv.listWorlds() });

  if (path === "/characters" && method === "GET") return done(200, { characters: (await kv.listCharacters()).map(forPhone) });

  if (path === "/characters/builtin" && method === "POST") {
    const { key, locale } = await readJsonBody<{ key?: string; locale?: string }>(req);
    if (!key || !Object.hasOwn(DEMOS, key)) return no(400, "BAD_REQUEST", "Unknown built-in character.");
    return done(201, { character: forPhone(await runner.addBuiltin(key as DemoKey, locale ?? "zh-CN")) });
  }

  const avatar = /^\/characters\/([^/]+)\/avatar$/.exec(path);
  if (avatar && method === "GET") {
    const c = await kv.getCharacter(decodeURIComponent(avatar[1]));
    const picture = DATA_URL.exec(c?.avatar_url ?? "");
    if (!picture) return no(404, "NOT_FOUND", "This character has no picture here.");
    const buf = Buffer.from(picture[2], "base64");
    res.writeHead(200, { "content-type": picture[1], "content-length": buf.length, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, max-age=31536000, immutable" });
    res.end(buf);
    return true;
  }

  const one = /^\/characters\/([^/]+)$/.exec(path);
  if (one && (method === "GET" || method === "PATCH")) {
    const c = await kv.getCharacter(decodeURIComponent(one[1]));
    if (!c) return no(404, "NOT_FOUND", "Character not found.");
    if (method === "GET") return done(200, { character: forPhone(c) });
    const edits = editsOf(await readJsonBody<Record<string, unknown>>(req), c);
    return done(200, { character: forPhone(await runner.editCharacter(c, edits)) });
  }

  if (path === "/search" && method === "GET") {
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const hits: unknown[] = [];
    if (q)
      for (const s of await kv.listSessions()) {
        for (const t of await kv.loadTurns(s.id)) {
          if (hits.length < MAX_HITS && t.content.toLowerCase().includes(q)) hits.push({ session_id: s.id, title: s.title, turn_id: t.id, role: t.role, speaker: t.speaker, content: t.content });
        }
        if (hits.length >= MAX_HITS) break;
      }
    return done(200, { hits, more: hits.length >= MAX_HITS });
  }

  const inSave = /^\/sessions\/([^/]+)\/(scene|fork|suggestions|describe)$/.exec(path);
  if (inSave && method === (inSave[2] === "scene" ? "GET" : "POST")) {
    const session = await kv.getSession(decodeURIComponent(inSave[1]));
    if (!session) return no(404, "NOT_FOUND", "Session not found.");

    if (inSave[2] === "scene") {
      const [scene, chronicle] = await Promise.all([kv.loadScene(session.id), kv.loadChronicle(session.id)]);
      return done(200, { scene, chapters: (chronicle?.chapters ?? []).map((c) => c.text) });
    }

    if (inSave[2] === "suggestions") {
      const { draft } = await readJsonBody<{ draft?: string }>(req);
      return done(200, { lines: await runner.suggestLines(session, text(draft, 2000)?.trim() ?? "") });
    }

    if (inSave[2] === "describe") {
      const { attachment_id } = await readJsonBody<{ attachment_id?: string }>(req);
      const picture = await storage.getAttachment(String(attachment_id ?? ""));
      if (!picture) return no(404, "NOT_FOUND", "Picture not found.");
      const seen = await runner.describePicture(session.id, picture.buf);
      if (!seen) return no(409, "NO_VISION_MODEL", "No model is set up to look at pictures.");
      return done(200, seen.ok ? { description: seen.text } : { description: "", problem: seen.reason, detail: seen.detail });
    }

    const body = await readJsonBody<{ turn_id?: string; title?: string }>(req);
    const turns = await kv.loadTurns(session.id);
    const at = turns.findIndex((t) => t.id === body.turn_id);
    if (at < 0) return no(404, "NOT_FOUND", "Turn not found.");
    const id = `s-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
    const kept = turns.slice(0, at + 1).map((t) => ({ ...t, id: randomUUID(), session_id: id }));
    const fork = {
      ...session,
      id,
      title: text(body.title, 200)?.trim() || session.title,
      last_at: new Date().toISOString(),
      turn_count: kept.length,
      preview: kept[at].content.replace(/\s+/g, " ").slice(0, 80),
      parent_session_id: session.id,
      forked_at_turn_id: body.turn_id,
    };
    await kv.saveTurns(id, kept);
    await kv.saveSessionMeta(fork);
    return done(201, { session: fork, turns: kept });
  }

  return false;
}
