// No credentials or live inference: exercise both the wizard preset and the proxy envelope.
import assert from "node:assert/strict";
import { defaultConfig } from "../src/lib/config";
import { Orchestrator } from "../src/lib/orchestrator";
import { OpenAICompatProvider, type ChatRequest, type ProxyFetchOpts } from "../src/lib/providers";
import { listModels } from "../src/lib/providers/list-models";
import { getProviderTemplate } from "../src/lib/providers/templates";
import { isOpenCodeGo } from "../src/lib/providers/opencode-go";
import { testProvider } from "../src/lib/providers/test-connection";
import { YantrikClient } from "../src/lib/yantrikdb/client";
import { InMemoryTransport } from "../src/lib/yantrikdb/memory-transport";

const template = getProviderTemplate("opencode-go")!;
const entry = template.build();
const base = "https://opencode.ai/inference/go/openai/v1";
assert.equal(entry.kind, "openai-compat");
assert.equal(entry.label, "OpenCode Go");
assert.equal(entry.base_url, base);
assert.equal(entry.model, "glm-5.3-flash");
assert.equal(entry.api_key, "");
assert.notEqual(entry.id, template.build().id);
assert.ok(isOpenCodeGo("https://opencode.ai/inference/go"));
assert.ok(isOpenCodeGo("https://opencode.ai/inference/go/v1/"));
assert.equal(defaultConfig().active_provider_id, "mock", "cloud providers are opt-in");

const key = "fake-test-key";
const req: ChatRequest = { model: entry.model, system: "Test", messages: [{ role: "user", content: "ping" }] };
const calls: ProxyFetchOpts[] = [];
const realFetch = globalThis.fetch;
let rejectTemperature = false;
globalThis.fetch = async (url, init) => {
  assert.equal(url, process.env.CHRONICLER_PROXY_URL || "/api/llm");
  const call = JSON.parse(String(init?.body));
  calls.push(call);
  if (call.method === "GET") {
    return Response.json({ data: [
      { id: "embed", type: "embedding" }, { id: "judge", type: "decision" },
      { id: "restricted", type: "chat", go: { unavailable_in_region: true } },
      { id: "free", type: "chat", go: { monthly_usage: null } },
      { id: "qwen3.8-flash", type: "chat", recommended_api: "messages" },
      { id: entry.model, type: "chat", go: { monthly_usage: { go: 60 } } },
    ] });
  }
  if (rejectTemperature && call.body.temperature !== undefined) {
    return Response.json({ error: "unsupported temperature" }, { status: 400 });
  }
  if (call.body.stream) {
    return new Response('data: {"choices":[{"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }
  return Response.json({ choices: [{ message: { content: "ok" } }] });
};

try {
  const models = await listModels(entry.kind, `${base}/`, key);
  assert.deepEqual(models, { ok: true, models: [{ id: entry.model }, { id: "qwen3.8-flash" }] });
  assert.equal(calls[0].target_url, "https://opencode.ai/inference/go/v1/models");
  assert.equal(calls[0].method, "GET");
  assert.ok(!JSON.stringify(calls[0]).includes(key), "browsing the catalog never sends a key");
  await assert.rejects(new OpenAICompatProvider(base, "  ").chat(req), /API key/);
  assert.equal(calls.length, 1, "no prompt sent without a key");

  let active = "s1";
  const go = new OpenAICompatProvider(`${base}/`, key, "renamed", false, entry.thinking_style, () => active);
  const orch = new Orchestrator({
    provider: go, model: entry.model, client: new YantrikClient(new InMemoryTransport()), getRecentTurns: async () => [],
  });
  const result = await orch.turn({
    session_id: "original", user_id: "user", speaker: "user",
    character: { id: "ren", name: "Ren", description: "Bookseller", world_id: "world" },
    user_message: { id: "u1", role: "user", speaker: "user", session_id: "original", content: "Hello", created_at: new Date().toISOString() },
  }, "Test", undefined, { onChunk: () => {}, skipWrites: true });
  assert.equal(result.assistant_turn.content, "hello");
  assert.equal((await go.chat({ ...req, session_id: "original", model: `opencode-go/${entry.model}` })).content, "ok");
  for (const call of calls.slice(1)) {
    assert.equal(call.target_url, `${base}/chat/completions`);
    assert.equal(call.headers?.authorization, `Bearer ${key}`);
    assert.match(call.headers!["user-agent"], /^Chronicler\//);
    assert.equal(call.headers?.["x-opencode-session"], "original");
    assert.equal((call.body as ChatRequest).model, entry.model);
    assert.ok(!Object.hasOwn(call.body as object, "session_id"));
  }

  await go.chat(req);
  active = "s2";
  await go.chat(req);
  assert.deepEqual(calls.slice(-2).map(c => c.headers?.["x-opencode-session"]), ["s1", "s2"]);

  rejectTemperature = true;
  const test = await testProvider(new OpenAICompatProvider(base, key), "test-model");
  assert.equal(test.reply, "ok");
  const [first, retry] = calls.slice(-2);
  assert.ok(first.headers?.["x-opencode-session"]);
  assert.equal(first.headers["x-opencode-session"], retry.headers?.["x-opencode-session"], "retry keeps the same session");

  rejectTemperature = false;
  const other = new OpenAICompatProvider("https://opencode.ai/inference/openai/v1", key, entry.label);
  await other.chat({ ...req, session_id: "private-session" });
  assert.equal(calls.at(-1)?.headers?.["user-agent"], undefined);
  assert.ok(!JSON.stringify(calls.at(-1)).includes("private-session"), "no session metadata sent to non-Go providers");
} finally {
  globalThis.fetch = realFetch;
}
console.log("\n--- PASS: opencode-go ---");
