// HTTP router for Chronicler Mobile API (/api/v1/*).
// Matches the REST + SSE contract in docs/IOS-SWIFT-DESIGN.md.

import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { activeProvider, withoutKeys, type ChroniclerConfig } from "../../src/lib/config";
import { metaFromScene } from "../../src/lib/session/store";
import { MobileChatRunner, type SendMessageInput } from "./chat-runner";
import { redactConfig, ServerConfigStore } from "./config-store";
import { MobileKvStore } from "./kv-adapter";
import { SseStream } from "./sse";
import type { MobileApiOptions, MobileHandler } from "./types";

const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

function isLoopback(req: IncomingMessage): boolean {
  const addr = req.socket?.remoteAddress ?? "";
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

const isLocalName = (url: string): boolean => {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

/** Made on this computer, and not on behalf of someone else. The address alone
 *  doesn't say so: any website open in a browser here can send requests to
 *  127.0.0.1 (Origin), or point its own name at it (Host), and a proxy running
 *  here passes on everyone's. */
function isFromThisComputer(req: IncomingMessage): boolean {
  const { host, origin } = req.headers;
  if (!isLoopback(req) || req.headers["x-forwarded-for"] || req.headers.forwarded) return false;
  return isLocalName(`http://${host}`) && (origin === undefined || isLocalName(origin));
}

function extractBearer(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (typeof auth !== "string") return null;
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : null;
}

function tokensEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Check whether a request carries a valid mobile Bearer token.
 *  When no token is configured, only this computer is permitted. */
export function isAuthorizedMobileRequest(
  req: IncomingMessage,
  configuredToken?: string
): boolean {
  const token = (configuredToken ?? process.env.CHRONICLER_API_TOKEN ?? "").trim();
  if (!token) return isFromThisComputer(req);
  const supplied = extractBearer(req);
  if (!supplied) return false;
  return tokensEqual(supplied, token);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function sendError(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { error: { code, message } });
}

async function readBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooBig = false;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) tooBig = true;
      else chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooBig) {
        reject(Object.assign(new Error(`Payload exceeds ${maxBytes} bytes`), { status: 413, code: "PAYLOAD_TOO_LARGE" }));
      } else {
        resolve(Buffer.concat(chunks));
      }
    });
    req.on("error", reject);
  });
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const buf = await readBuffer(req, MAX_JSON_BYTES);
  if (buf.length === 0) return {} as T;
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    throw Object.assign(new Error("Invalid JSON request body"), { status: 400, code: "BAD_REQUEST" });
  }
}

/** Minimal multipart/form-data file extractor so character card uploads work
 *  with standard iOS URLSession multipart requests without extra npm deps. */
function extractMultipartFile(buf: Buffer, contentType: string): Buffer | null {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!m) return null;
  const boundary = m[1] || m[2];
  const delim = Buffer.from(`--${boundary}`);
  let pos = buf.indexOf(delim);
  while (pos >= 0) {
    pos += delim.length;
    if (buf[pos] === 0x2d && buf[pos + 1] === 0x2d) break; // closing --
    if (buf[pos] === 0x0d && buf[pos + 1] === 0x0a) pos += 2;
    const headerEnd = buf.indexOf("\r\n\r\n", pos);
    if (headerEnd < 0) break;
    const headersText = buf.subarray(pos, headerEnd).toString("utf8");
    const bodyStart = headerEnd + 4;
    const nextDelim = buf.indexOf(delim, bodyStart);
    if (nextDelim < 0) break;
    // Strip trailing CRLF before boundary
    let bodyEnd = nextDelim;
    if (bodyEnd >= 2 && buf[bodyEnd - 2] === 0x0d && buf[bodyEnd - 1] === 0x0a) {
      bodyEnd -= 2;
    }
    if (/filename=/i.test(headersText) || /name="file"/i.test(headersText)) {
      return buf.subarray(bodyStart, bodyEnd);
    }
    pos = nextDelim;
  }
  return null;
}

function sniffImageMime(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** Looks like our own page asking. Browsers don't let other websites fake this,
 *  but any other program can, so it must not be enough to get an API key. */
function isOwnPage(req: IncomingMessage): boolean {
  // A page's own GET may come without an Origin.
  const from = req.headers.origin ?? (req.method === "GET" ? req.headers.referer : undefined);
  try {
    return !!from && new URL(from).host === req.headers.host;
  } catch {
    return false;
  }
}

export function createMobileApiHandler(opts: MobileApiOptions): {
  handle: MobileHandler;
  configStore: ServerConfigStore;
  kv: MobileKvStore;
  runner: MobileChatRunner;
} {
  const configStore = new ServerConfigStore({
    dataDir: opts.storage.dir,
    yantrikdbUrl: opts.yantrikdbUrl,
    yantrikdbToken: opts.yantrikdbToken,
    yantrikdbMode: opts.yantrikdbMode,
  });
  const kv = new MobileKvStore(opts.storage);
  const runner = new MobileChatRunner(opts.storage, kv, configStore);

  const handle: MobileHandler = async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;

    // Same-origin two-way config sync bridge between Web UI and server-config.json.
    // GET pulls authoritative server settings (including changes made on iOS);
    // POST pushes Web changes to server-config.json so iOS sees them immediately.
    if (path === "/api/web/sync-config") {
      const m = req.method ?? "GET";
      const trusted = isAuthorizedMobileRequest(req, opts.apiToken) || isFromThisComputer(req);

      if (!trusted && !isOwnPage(req)) {
        sendError(res, 403, "FORBIDDEN", "Cross-origin config sync refused.");
        return true;
      }

      if (m === "GET") {
        const exists = await configStore.exists();
        const cfg = await configStore.load();
        const { yantrikdb: _serverYdb, ...webVisible } = cfg;
        sendJson(res, 200, { ok: true, exists, config: trusted ? webVisible : withoutKeys(webVisible) });
        return true;
      }

      if (m === "POST") {
        try {
          const incoming = await readJsonBody<Partial<ChroniclerConfig>>(req);
          // Never overwrite server's YantrikDB connection from the browser's relative "/api/mcp".
          const { yantrikdb: _ignored, ...safePatch } = incoming;
          const updated = await configStore.patch(safePatch, { trusted });
          const realCount = updated.providers.filter((p) => p.kind !== "mock").length;
          sendJson(res, 200, {
            ok: true,
            provider_count: realCount,
            active_provider_id: updated.active_provider_id ?? null,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          sendError(res, 400, "BAD_REQUEST", message);
        }
        return true;
      }

      sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST.");
      return true;
    }

    if (!path.startsWith("/api/v1/")) return false;

    const method = req.method ?? "GET";

    if (!isAuthorizedMobileRequest(req, opts.apiToken)) {
      sendError(res, 401, "INVALID_TOKEN", "Missing or invalid Bearer token.");
      return true;
    }

    try {
      // ---- Health ----
      if (path === "/api/v1/health" && method === "GET") {
        const cfg = await configStore.load();
        const provider = activeProvider(cfg);
        const ydb = await runner.checkYantrikHealth();
        sendJson(res, 200, {
          ok: true,
          version: opts.appVersion,
          yantrikdb: ydb,
          active_provider: provider
            ? {
                id: provider.id,
                label: provider.label,
                kind: provider.kind,
                model: provider.model,
                supports_vision: Boolean(provider.supports_vision),
              }
            : null,
        });
        return true;
      }

      // ---- Config ----
      if (path === "/api/v1/config") {
        if (method === "GET") {
          const cfg = await configStore.load();
          sendJson(res, 200, redactConfig(cfg));
          return true;
        }
        if (method === "PUT") {
          const patch = await readJsonBody<Partial<ChroniclerConfig>>(req);
          const updated = await configStore.patch(patch);
          sendJson(res, 200, redactConfig(updated));
          return true;
        }
      }

      // ---- Attachments ----
      if (path === "/api/v1/attachments" && method === "POST") {
        const buf = await readBuffer(req, MAX_UPLOAD_BYTES);
        const mime = sniffImageMime(buf);
        if (!mime) {
          sendError(res, 415, "UNSUPPORTED_MEDIA", "Unsupported image format (expected jpeg/png/webp).");
          return true;
        }
        const hash = createHash("sha256").update(buf).digest("hex");
        const putRes = await opts.storage.putAttachment(hash, buf);
        if (!putRes.ok) {
          sendError(res, putRes.status, "STORAGE_ERROR", putRes.error ?? "Failed to store attachment.");
          return true;
        }
        sendJson(res, putRes.existed ? 200 : 201, {
          id: hash,
          mime,
          bytes: buf.length,
        });
        return true;
      }

      // ---- Characters ----
      if (path === "/api/v1/characters" && method === "GET") {
        const characters = await kv.listCharacters();
        sendJson(res, 200, { characters });
        return true;
      }

      if (path === "/api/v1/characters/import" && method === "POST") {
        const ct = String(req.headers["content-type"] ?? "");
        const buf = await readBuffer(req, MAX_UPLOAD_BYTES);
        let payload: Uint8Array | string = buf;
        if (ct.includes("multipart/form-data")) {
          const extracted = extractMultipartFile(buf, ct);
          if (!extracted) {
            sendError(res, 400, "BAD_REQUEST", "No file field found in multipart upload.");
            return true;
          }
          payload = extracted;
        } else if (ct.includes("application/json")) {
          payload = buf.toString("utf8");
        }
        const character = await runner.importCharacterCard(payload);
        sendJson(res, 201, { character });
        return true;
      }

      const charMatch = /^\/api\/v1\/characters\/([^/]+)$/.exec(path);
      if (charMatch) {
        const charId = decodeURIComponent(charMatch[1]);
        if (method === "GET") {
          const character = await kv.getCharacter(charId);
          if (!character) {
            sendError(res, 404, "NOT_FOUND", "Character not found.");
            return true;
          }
          sendJson(res, 200, { character });
          return true;
        }
        if (method === "DELETE") {
          const deleted = await kv.deleteCharacter(charId);
          if (!deleted) {
            sendError(res, 404, "NOT_FOUND", "Character not found.");
            return true;
          }
          sendJson(res, 200, { ok: true, id: charId });
          return true;
        }
      }

      // ---- Sessions ----
      if (path === "/api/v1/sessions") {
        if (method === "GET") {
          const sessions = await kv.listSessions();
          sendJson(res, 200, { sessions });
          return true;
        }
        if (method === "POST") {
          const body = await readJsonBody<{
            character_ids?: string[];
            greeting_index?: number;
            persona_id?: string;
            title?: string;
            author_note?: string;
            author_note_depth?: number;
            preset_id?: string;
            intensity_id?: string;
          }>(req);
          if (!Array.isArray(body.character_ids) || body.character_ids.length === 0) {
            sendError(res, 400, "BAD_REQUEST", "character_ids must be a non-empty array.");
            return true;
          }
          const created = await runner.createSession({
            character_ids: body.character_ids,
            greeting_index: body.greeting_index,
            persona_id: body.persona_id,
            title: body.title,
            author_note: body.author_note,
            author_note_depth: body.author_note_depth,
            preset_id: body.preset_id,
            intensity_id: body.intensity_id,
          });
          sendJson(res, 201, created);
          return true;
        }
      }

      const sessionMatch = /^\/api\/v1\/sessions\/([^/]+)$/.exec(path);
      if (sessionMatch) {
        const sessionId = decodeURIComponent(sessionMatch[1]);
        if (method === "PATCH") {
          const cur = await kv.getSession(sessionId);
          if (!cur) {
            sendError(res, 404, "NOT_FOUND", "Session not found.");
            return true;
          }
          const patch = await readJsonBody<{
            title?: string;
            author_note?: string;
            author_note_depth?: number;
            persona_id?: string;
            preset_id?: string;
            intensity_id?: string;
          }>(req);
          const next = {
            ...cur,
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.author_note !== undefined ? { author_note: patch.author_note } : {}),
            ...(patch.author_note_depth !== undefined ? { author_note_depth: patch.author_note_depth } : {}),
            ...(patch.persona_id !== undefined ? { persona_id: patch.persona_id } : {}),
            ...(patch.preset_id !== undefined ? { preset_id: patch.preset_id } : {}),
            ...(patch.intensity_id !== undefined ? { intensity_id: patch.intensity_id } : {}),
          };
          await kv.saveSessionMeta(next);
          sendJson(res, 200, { session: next });
          return true;
        }
        if (method === "DELETE") {
          runner.abort(sessionId);
          const deleted = await kv.deleteSession(sessionId);
          if (!deleted) {
            sendError(res, 404, "NOT_FOUND", "Session not found.");
            return true;
          }
          sendJson(res, 200, { ok: true, id: sessionId });
          return true;
        }
      }

      // ---- Session Turns ----
      const turnsMatch = /^\/api\/v1\/sessions\/([^/]+)\/turns$/.exec(path);
      if (turnsMatch && method === "GET") {
        const sessionId = decodeURIComponent(turnsMatch[1]);
        const session = await kv.getSession(sessionId);
        if (!session) {
          sendError(res, 404, "NOT_FOUND", "Session not found.");
          return true;
        }
        let turns = await kv.loadTurns(sessionId);
        const before = url.searchParams.get("before");
        if (before) {
          const idx = turns.findIndex((t) => t.id === before);
          if (idx >= 0) turns = turns.slice(0, idx);
        }
        const limitParam = url.searchParams.get("limit");
        if (limitParam) {
          const n = Math.max(1, Math.min(500, Number(limitParam) || 50));
          turns = turns.slice(-n);
        }
        sendJson(res, 200, {
          session,
          turns,
          generating: runner.isGenerating(sessionId),
        });
        return true;
      }

      const turnItemMatch = /^\/api\/v1\/sessions\/([^/]+)\/turns\/([^/]+)$/.exec(path);
      if (turnItemMatch) {
        const sessionId = decodeURIComponent(turnItemMatch[1]);
        const turnId = decodeURIComponent(turnItemMatch[2]);
        const session = await kv.getSession(sessionId);
        if (!session) {
          sendError(res, 404, "NOT_FOUND", "Session not found.");
          return true;
        }
        const turns = await kv.loadTurns(sessionId);
        const idx = turns.findIndex((t) => t.id === turnId);
        if (idx < 0) {
          sendError(res, 404, "NOT_FOUND", "Turn not found.");
          return true;
        }

        if (method === "PATCH") {
          const patch = await readJsonBody<{ content?: string; swipe_index?: number }>(req);
          const target = { ...turns[idx] };
          if (typeof patch.swipe_index === "number" && target.swipes?.length) {
            const clamped = Math.max(0, Math.min(target.swipes.length - 1, Math.floor(patch.swipe_index)));
            target.swipe_index = clamped;
            target.content = target.swipes[clamped];
          }
          if (typeof patch.content === "string") {
            target.content = patch.content;
            if (target.swipes?.length) {
              const sIdx = target.swipe_index ?? target.swipes.length - 1;
              const nextSwipes = [...target.swipes];
              nextSwipes[sIdx] = patch.content;
              target.swipes = nextSwipes;
            }
          }
          const nextTurns = [...turns];
          nextTurns[idx] = target;
          await kv.saveTurns(sessionId, nextTurns);
          const allChars = await kv.listCharacters();
          const chars = session.character_ids
            .map((id) => allChars.find((c) => c.id === id))
            .filter((c): c is NonNullable<typeof c> => Boolean(c));
          const updatedMeta = metaFromScene(
            sessionId,
            {
              id: session.scene_id,
              participants: session.scene_participants,
              kind: session.scene_kind,
              created_at: session.scene_created_at,
            },
            chars,
            nextTurns,
            { prev: session }
          );
          await kv.saveSessionMeta(updatedMeta);
          sendJson(res, 200, { turn: target, session: updatedMeta });
          return true;
        }

        if (method === "DELETE") {
          const truncateAfter = url.searchParams.get("truncate_after") === "true";
          const nextTurns = truncateAfter ? turns.slice(0, idx) : turns.filter((_, i) => i !== idx);
          await kv.saveTurns(sessionId, nextTurns);
          const allChars = await kv.listCharacters();
          const chars = session.character_ids
            .map((id) => allChars.find((c) => c.id === id))
            .filter((c): c is NonNullable<typeof c> => Boolean(c));
          const updatedMeta = metaFromScene(
            sessionId,
            {
              id: session.scene_id,
              participants: session.scene_participants,
              kind: session.scene_kind,
              created_at: session.scene_created_at,
            },
            chars,
            nextTurns,
            { prev: session }
          );
          await kv.saveSessionMeta(updatedMeta);
          sendJson(res, 200, { ok: true, session: updatedMeta, remaining: nextTurns.length });
          return true;
        }
      }

      // ---- Stream Messages (SSE) ----
      const msgMatch = /^\/api\/v1\/sessions\/([^/]+)\/messages$/.exec(path);
      if (msgMatch && method === "POST") {
        const sessionId = decodeURIComponent(msgMatch[1]);
        const body = await readJsonBody<SendMessageInput>(req);
        if (runner.isGenerating(sessionId)) {
          sendError(res, 409, "GENERATION_BUSY", "A reply is already being generated for this session.");
          return true;
        }
        const sse = new SseStream(res);
        await runner.runMessageStream(sessionId, body, sse);
        return true;
      }

      // ---- Abort Generation ----
      const abortMatch = /^\/api\/v1\/sessions\/([^/]+)\/abort$/.exec(path);
      if (abortMatch && method === "POST") {
        const sessionId = decodeURIComponent(abortMatch[1]);
        const aborted = runner.abort(sessionId);
        sendJson(res, 200, { ok: true, aborted });
        return true;
      }

      sendError(res, 404, "NOT_FOUND", `Unknown endpoint: ${method} ${path}`);
      return true;
    } catch (err) {
      const status =
        typeof (err as { status?: unknown })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      const code =
        typeof (err as { code?: unknown })?.code === "string"
          ? (err as { code: string }).code
          : "INTERNAL_ERROR";
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        sendError(res, status, code, message);
      } else {
        res.end();
      }
      return true;
    }
  };

  return { handle, configStore, kv, runner };
}
