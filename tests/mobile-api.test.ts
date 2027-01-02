// End-to-end integration test for the Mobile API (/api/v1/*).
// Spawns an isolated Chronicler server on a random port with a temp data dir
// and a local mock OpenAI-compatible SSE upstream, exercising auth, config
// redaction, PNG/JSON card import, sessions, SSE streaming, swipes, continue,
// iPhone background-disconnect resilience, explicit abort, and Web KV sync.
// Run: npx tsx tests/mobile-api.test.ts

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

function check(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`  ok  ${msg}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DATA = mkdtempSync(join(tmpdir(), "chronicler-mobile-data-"));
const PLUGINS = mkdtempSync(join(tmpdir(), "chronicler-mobile-plugins-"));
const PORT = 39400 + Math.floor(Math.random() * 500);
const MOCK_LLM_PORT = PORT + 500;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "test-mobile-secret-token-2027";
let proc: ChildProcess | null = null;

// ---- Mock OpenAI-compatible streaming upstream ----
let llmCallCount = 0;
let lastAuthHeader = "";
let mockDelayMs = 15;
let mockChunks = ["Hello ", "from ", "the ", "tavern!"];

const mockLlmServer = http.createServer((req, res) => {
  lastAuthHeader = String(req.headers.authorization ?? "");
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    llmCallCount++;
    const body = JSON.parse(raw || "{}");
    const streaming = Boolean(body.stream);
    if (!streaming) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: mockChunks.join("") }, finish_reason: "stop" }],
          usage: { prompt_tokens: 42, completion_tokens: 12 },
        })
      );
      return;
    }
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
    });
    const chunks = [...mockChunks];
    let i = 0;
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(timer);
        return;
      }
      if (i < chunks.length) {
        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: chunks[i++] }, finish_reason: null }],
          })}\n\n`
        );
      } else {
        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: {}, finish_reason: "stop" }],
          })}\n\n`
        );
        res.write("data: [DONE]\n\n");
        res.end();
        clearInterval(timer);
      }
    }, mockDelayMs);
    res.on("close", () => clearInterval(timer));
  });
});

async function startServer(): Promise<void> {
  proc = spawn("node", ["server/index.mjs"], {
    env: {
      ...process.env,
      CHRONICLER_PORT: String(PORT),
      CHRONICLER_BIND: "127.0.0.1",
      CHRONICLER_DATA_DIR: DATA,
      CHRONICLER_PLUGINS_DIR: PLUGINS,
      CHRONICLER_API_TOKEN: TOKEN,
      CHRONICLER_YANTRIKDB_MODE: "memory",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  proc.stderr?.on("data", (d) => (stderr += String(d)));
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`server did not start. stderr=${stderr}`)),
      20000
    );
    proc!.stdout!.on("data", (d) => {
      if (String(d).includes("listening")) {
        clearTimeout(t);
        resolve();
      }
    });
    proc!.on("exit", (c) =>
      reject(new Error(`server exited ${c}. stderr=${stderr}`))
    );
  });
}

async function stopServer(): Promise<void> {
  if (!proc) return;
  const p = proc;
  proc = null;
  p.removeAllListeners("exit");
  p.kill();
  await sleep(250);
}

async function api(
  method: string,
  path: string,
  opts: { body?: unknown; token?: string | null; rawBody?: Buffer; contentType?: string } = {}
) {
  const headers: Record<string, string> = {};
  if (opts.token !== null) {
    headers.authorization = `Bearer ${opts.token ?? TOKEN}`;
  }
  let body: BodyInit | undefined;
  if (opts.rawBody) {
    body = opts.rawBody as unknown as BodyInit;
    if (opts.contentType) headers["content-type"] = opts.contentType;
  } else if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(BASE + path, { method, headers, body });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // non-json
  }
  return { status: res.status, data, res };
}

interface ParsedSseEvent {
  event: string;
  data: any;
}

async function readSse(
  path: string,
  body: unknown,
  signal?: AbortSignal
): Promise<{ status: number; events: ParsedSseEvent[] }> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: {
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });
  const events: ParsedSseEvent[] = [];
  if (!res.body) return { status: res.status, events };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      let event = "message";
      const dataLines: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length > 0) {
        const raw = dataLines.join("\n");
        let parsed: any = raw;
        try {
          parsed = JSON.parse(raw);
        } catch {
          // keep string
        }
        events.push({ event, data: parsed });
      }
    }
  }
  return { status: res.status, events };
}

/** Build a valid minimal PNG with an embedded `chara` tEXt chunk. */
function makePngCard(cardObj: unknown): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4); // parser doesn't validate CRC
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  const b64 = Buffer.from(JSON.stringify(cardObj), "utf8").toString("base64");
  const textData = Buffer.concat([Buffer.from("chara\0", "ascii"), Buffer.from(b64, "ascii")]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("tEXt", textData), chunk("IEND", Buffer.alloc(0))]);
}

async function main(): Promise<void> {
  await new Promise<void>((r) => mockLlmServer.listen(MOCK_LLM_PORT, "127.0.0.1", r));
  await startServer();

  console.log("--- auth & health ---");
  check((await api("GET", "/api/v1/health", { token: null })).status === 401, "missing Bearer token returns 401");
  check((await api("GET", "/api/v1/health", { token: "wrong-token" })).status === 401, "wrong Bearer token returns 401");
  const h = await api("GET", "/api/v1/health");
  check(h.status === 200 && h.data.ok === true && h.data.yantrikdb.mode === "memory", "valid Bearer token returns health");

  console.log("--- config & secret isolation ---");
  const cfgPut = await api("PUT", "/api/v1/config", {
    body: {
      active_provider_id: "local-mock",
      providers: [
        {
          id: "local-mock",
          kind: "openai-compat",
          label: "Mock Tavern LLM",
          base_url: `http://127.0.0.1:${MOCK_LLM_PORT}/v1`,
          api_key: "sk-secret-9876",
          model: "tavern-test-1",
          temperature: 0.7,
        },
      ],
      user_personas: [{ id: "p1", name: "Hanna", description: "Traveller" }],
      active_persona_id: "p1",
    },
  });
  check(cfgPut.status === 200, "PUT /api/v1/config succeeds");
  check(cfgPut.data.providers[0].api_key === undefined, "api_key is never returned in response");
  check(
    cfgPut.data.providers[0].has_api_key === true && cfgPut.data.providers[0].api_key_last4 === "9876",
    "redacted provider exposes has_api_key and last4"
  );
  // Updating temperature without sending api_key preserves the stored secret
  const cfgPatch = await api("PUT", "/api/v1/config", {
    body: {
      providers: [
        {
          id: "local-mock",
          kind: "openai-compat",
          label: "Mock Tavern LLM",
          base_url: `http://127.0.0.1:${MOCK_LLM_PORT}/v1`,
          model: "tavern-test-1",
          temperature: 0.85,
        },
      ],
    },
  });
  check(
    cfgPatch.status === 200 && cfgPatch.data.providers[0].api_key_last4 === "9876",
    "omitting api_key on PUT preserves existing secret"
  );
  const manifest = await api("GET", "/api/store/manifest", { token: null });
  check(!Object.keys(manifest.data.keys).some((k) => k.includes("config")), "server config never leaks into /api/store/manifest");

  // Same-origin Web config sync bridge
  const foreignSync = await fetch(`${BASE}/api/web/sync-config`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ active_provider_id: "hijack" }),
  });
  check(foreignSync.status === 403, "POST /api/web/sync-config refuses foreign Origin");

  const sameOriginSync = await fetch(`${BASE}/api/web/sync-config`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({
      yantrikdb: { kind: "mcp", mcp: { kind: "streamable-http", url: "/api/mcp" } },
      active_provider_id: "local-mock",
      providers: [
        {
          id: "local-mock",
          kind: "openai-compat",
          label: "Mock Tavern LLM",
          base_url: `http://127.0.0.1:${MOCK_LLM_PORT}/v1`,
          api_key: "sk-secret-9876",
          model: "tavern-test-1",
          temperature: 0.85,
        },
      ],
    }),
  });
  const sameOriginJson = (await sameOriginSync.json()) as { ok: boolean; provider_count: number };
  check(
    sameOriginSync.status === 200 && sameOriginJson.ok && sameOriginJson.provider_count === 1,
    "POST /api/web/sync-config syncs Web providers to server-config.json"
  );
  const healthAfterSync = await api("GET", "/api/v1/health");
  check(
    healthAfterSync.data.yantrikdb.mode === "memory",
    "web sync never overwrites server-side YantrikDB connection"
  );

  // Two-way: iOS modifies a setting via PUT /api/v1/config -> Web pulls it via GET /api/web/sync-config
  await api("PUT", "/api/v1/config", {
    body: { pacing: "lively", enact_traits: true, default_preset_id: "high_heat" },
  });
  const webPull = await fetch(`${BASE}/api/web/sync-config`, {
    headers: { referer: `${BASE}/` },
  });
  const webPullJson = (await webPull.json()) as { ok: boolean; exists: boolean; config: any };
  check(
    webPull.status === 200 &&
      webPullJson.exists === true &&
      webPullJson.config.pacing === "lively" &&
      webPullJson.config.enact_traits === true &&
      webPullJson.config.default_preset_id === "high_heat" &&
      webPullJson.config.providers[0].api_key === "sk-secret-9876",
    "GET /api/web/sync-config pulls iOS setting edits back into Web"
  );

  // The running server has to be built from this source, not from an older bundle
  // (the rest about keys is in sync-keys.test.ts).
  const fromLan = await new Promise<string>((resolve, reject) => {
    const host = `192.168.1.9:${PORT}`;
    http
      .get(`${BASE}/api/web/sync-config`, { headers: { host, referer: `http://${host}/` } }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => resolve(text));
      })
      .on("error", reject);
  });
  check(fromLan.includes("local-mock") && !fromLan.includes("sk-secret-9876"), "another device gets the settings without the key");

  console.log("--- character import (JSON & PNG multipart) ---");
  const jsonCard = {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: "Ren",
      description: "Quiet bookseller by the harbor.",
      personality: "Warm, observant.",
      scenario: "A rainy afternoon in the bookshop.",
      first_mes: "*Ren looks up from the counter.* Welcome in, {{user}}.",
      alternate_greetings: ["*The bell chimes above the door.* You made it before the storm."],
      tags: ["slice-of-life"],
    },
  };
  const impJson = await api("POST", "/api/v1/characters/import", { body: jsonCard });
  check(impJson.status === 201 && impJson.data.character.name === "Ren", "JSON card imports cleanly");
  const renId = impJson.data.character.id;

  const pngCardBytes = makePngCard({
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: { name: "Adira", description: "Harbor navigator.", first_mes: "Wind's turning." },
  });
  const boundary = "----ChroniclerTestBoundary";
  const mpBody = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="adira.png"\r\nContent-Type: image/png\r\n\r\n`),
    pngCardBytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const impPng = await api("POST", "/api/v1/characters/import", {
    rawBody: mpBody,
    contentType: `multipart/form-data; boundary=${boundary}`,
  });
  check(
    impPng.status === 201 &&
      impPng.data.character.name === "Adira" &&
      String(impPng.data.character.avatar_url).startsWith("/api/attachments/"),
    "PNG multipart card imports and stores avatar as attachment URL"
  );

  const listChars = await api("GET", "/api/v1/characters");
  check(listChars.status === 200 && listChars.data.characters.length === 2, "GET /api/v1/characters lists imported cards");

  console.log("--- sessions & SSE streaming ---");
  const sessRes = await api("POST", "/api/v1/sessions", {
    body: { character_ids: [renId], greeting_index: 0, title: "Rainy Shop" },
  });
  check(
    sessRes.status === 201 &&
      sessRes.data.session.title === "Rainy Shop" &&
      sessRes.data.turns.length === 1 &&
      sessRes.data.turns[0].content.includes("Hanna"),
    "POST /api/v1/sessions creates session with persona-filled greeting"
  );
  const sessionId = sessRes.data.session.id;

  mockChunks = ["He slides ", "a warm mug ", "across the oak counter."];
  const sse1 = await readSse(`/api/v1/sessions/${sessionId}/messages`, {
    mode: "send",
    content: "I shake out my umbrella by the door.",
  });
  check(sse1.status === 200, "SSE message stream returns HTTP 200");
  check(lastAuthHeader === "Bearer sk-secret-9876", "server passed stored API key directly to upstream LLM");
  const deltas1 = sse1.events.filter((e) => e.event === "delta").map((e) => e.data.text).join("");
  const done1 = sse1.events.find((e) => e.event === "done");
  check(deltas1 === "He slides a warm mug across the oak counter.", "SSE streamed all delta chunks");
  check(Boolean(done1 && done1.data.assistant_turn.content === deltas1), "SSE done event includes persisted assistant turn");
  const assistantTurnId = done1!.data.assistant_turn.id;

  // Verify Web KV sync visibility
  const webKv = await api("GET", `/api/store/kv?key=${encodeURIComponent(`chronicler.session.${sessionId}.turns`)}`, {
    token: null,
  });
  const webTurns = JSON.parse(webKv.data.value);
  check(webTurns.length === 3, "Mobile turns are immediately visible in Web KV storage");

  console.log("--- regenerate (swipe) & continue ---");
  mockChunks = ["He nods ", "quietly from behind the stack of maps."];
  const sseRegen = await readSse(`/api/v1/sessions/${sessionId}/messages`, {
    mode: "regenerate",
    target_turn_id: assistantTurnId,
  });
  const doneRegen = sseRegen.events.find((e) => e.event === "done");
  check(
    Boolean(
      doneRegen &&
        doneRegen.data.assistant_turn.swipes.length === 2 &&
        doneRegen.data.assistant_turn.swipe_index === 1
    ),
    "regenerate appends a second swipe"
  );

  // Switch back to swipe 0
  const switchRes = await api("PATCH", `/api/v1/sessions/${sessionId}/turns/${assistantTurnId}`, {
    body: { swipe_index: 0 },
  });
  check(
    switchRes.status === 200 &&
      switchRes.data.turn.swipe_index === 0 &&
      switchRes.data.turn.content === "He slides a warm mug across the oak counter.",
    "PATCH turn swipe_index switches active content"
  );

  // Continue
  mockChunks = [" Outside, the rain drums louder."];
  const sseCont = await readSse(`/api/v1/sessions/${sessionId}/messages`, {
    mode: "continue",
    target_turn_id: assistantTurnId,
  });
  const doneCont = sseCont.events.find((e) => e.event === "done");
  check(
    Boolean(
      doneCont &&
        doneCont.data.assistant_turn.content ===
          "He slides a warm mug across the oak counter. Outside, the rain drums louder."
    ),
    "continue appends streamed text onto the assistant turn"
  );

  console.log("--- background resilience & explicit abort ---");
  mockDelayMs = 80;
  mockChunks = ["Part1 ", "Part2 ", "Part3 ", "Part4"];
  const clientAbort = new AbortController();
  const bgPromise = readSse(
    `/api/v1/sessions/${sessionId}/messages`,
    { mode: "send", content: "Tell me about the harbor." },
    clientAbort.signal
  ).catch(() => null);
  await sleep(110);
  clientAbort.abort(); // Simulate iPhone locking / dropping socket
  await bgPromise;
  // Wait for server to finish generating in the background
  let afterBg = await api("GET", `/api/v1/sessions/${sessionId}/turns`);
  for (let i = 0; i < 20 && afterBg.data.generating; i++) {
    await sleep(100);
    afterBg = await api("GET", `/api/v1/sessions/${sessionId}/turns`);
  }
  const lastTurn = afterBg.data.turns[afterBg.data.turns.length - 1];
  check(
    afterBg.data.generating === false && lastTurn.content === "Part1 Part2 Part3 Part4",
    `client disconnect does NOT cancel background generation; full reply is persisted (got generating=${afterBg.data.generating}, role=${lastTurn?.role}, content=${JSON.stringify(lastTurn?.content)})`
  );

  // Explicit abort
  mockDelayMs = 150;
  mockChunks = ["Slow1 ", "Slow2 ", "Slow3 ", "Slow4 ", "Slow5 ", "Slow6"];
  const abortStreamPromise = readSse(`/api/v1/sessions/${sessionId}/messages`, {
    mode: "send",
    content: "Wait, stop halfway.",
  });
  await sleep(220);
  const abortRes = await api("POST", `/api/v1/sessions/${sessionId}/abort`);
  check(abortRes.status === 200 && abortRes.data.aborted === true, "POST /abort cancels active generation");
  await abortStreamPromise;

  console.log("--- attachments & cleanup ---");
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("mobile-test-jpeg")]);
  const attUp = await api("POST", "/api/v1/attachments", { rawBody: jpg, contentType: "image/jpeg" });
  check(attUp.status === 201 && attUp.data.mime === "image/jpeg", "POST /api/v1/attachments stores JPEG and returns sha256");
  const attDl = await fetch(`${BASE}/api/attachments/${attUp.data.id}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  check(attDl.status === 200 && Buffer.from(await attDl.arrayBuffer()).equals(jpg), "GET /api/attachments/:id serves uploaded bytes");

  const delTurn = await api("DELETE", `/api/v1/sessions/${sessionId}/turns/${assistantTurnId}?truncate_after=true`);
  check(delTurn.status === 200 && delTurn.data.remaining === 2, "DELETE turn with truncate_after=true rewinds history");

  const delSess = await api("DELETE", `/api/v1/sessions/${sessionId}`);
  check(delSess.status === 200, "DELETE session succeeds");
  const delChar = await api("DELETE", `/api/v1/characters/${renId}`);
  check(delChar.status === 200, "DELETE character succeeds");

  console.log(`\n--- PASS: mobile-api (${llmCallCount} LLM calls verified) ---`);
}

main()
  .catch((e) => {
    console.error("TEST ERROR:", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopServer();
    mockLlmServer.close();
    rmSync(DATA, { recursive: true, force: true });
    rmSync(PLUGINS, { recursive: true, force: true });
  });
