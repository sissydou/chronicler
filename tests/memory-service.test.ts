// Exercise a whole turn with a plain memory service, no transport or MCP client.
import assert from "node:assert/strict";
import type { MemoryService } from "../src/lib/memory/service";
import type { RecallQuery, RecallResult, RememberInput } from "../src/lib/memory/types";
import { Orchestrator } from "../src/lib/orchestrator";
import type { ChatTurn, TurnRequest } from "../src/lib/orchestrator/types";
import { reinforceAndMaybePromote } from "../src/lib/orchestrator/auto-promote";
import { YantrikClient } from "../src/lib/yantrikdb/client";

const session = "s2";
const history: ChatTurn = {
  role: "assistant", speaker: "ren", content: "Remember the lighthouse?",
  id: "a", session_id: session, created_at: new Date().toISOString(),
};
const request: TurnRequest = {
  session_id: session, user_id: "user", speaker: "user",
  character: { id: "ren", name: "Ren", world_id: "coast" },
  user_message: { ...history, id: "u", role: "user", speaker: "user", content: "yes" },
};
const lore: RecallResult = {
  rid: "lore", type: "semantic", score: 1, importance: 1, text: "The beacon burns blue.",
  metadata: { lorebook_entry: {
    keys: ["lighthouse"], enabled: true, position: "after_char", insertion_order: 1, case_sensitive: false,
  } },
};
const calls: RecallQuery[] = [];
const writes: RememberInput[] = [];
const patches: Record<string, unknown>[] = [];
const promoted: string[] = [];
const readOrder: string[] = [];
let releaseCanon!: () => void;
const gate = new Promise<void>((resolve) => { releaseCanon = resolve; });
const memory: MemoryService = {
  async recall(query) {
    calls.push(query);
    readOrder.push(query.namespace ?? "");
    if (query.namespace === "character:ren" && query.tier === "canon") await gate;
    if (query.namespace === "lorebook:coast") throw new Error("optional world not available");
    const results = query.namespace === "lorebook:ren" ? [lore] : [];
    return { results, count: results.length, confidence: 1, hints: [] };
  },
  async upcomingTriggers() { return ["Meet at sunset"]; },
  async pendingConflictCount() { return 2; },
  async skillSurface() { return []; },
  async rememberBatch(inputs) { writes.push(...inputs); return inputs.map((_, i) => `m${i}`); },
  async updateMemoryMetadata(_rid, patch) { patches.push(patch); },
  async promoteToCanon(rid) { promoted.push(rid); },
  async updateImportance() {},
};
let system = "";
function orchestrator(client: MemoryService) {
  return new Orchestrator({
    client, model: "local-test",
    getRecentTurns: async () => { readOrder.push("history"); return [history]; },
    provider: { name: "fixture", async chat(req) { system = req.system; return { content: "Noted." }; } },
    extractor: { name: "fixture", async extract() { return { reflex: ["Here"], heuristic: ["Likely"], canon: ["Certain"] }; } },
  });
}

const orch = orchestrator(memory);
const pending = orch.turn(request, "You are Ren.", undefined, { skipWrites: true });
// Give reads one event-loop turn to start. No timing comparison or blocked test
// if retrieval is accidentally serialized: we release the gate ourselves.
await new Promise((resolve) => setImmediate(resolve));
assert.equal(readOrder[0], "history");
assert.ok(readOrder.includes("lorebook:ren"), "lorebook starts while canon is still pending");
assert.ok(calls.some(q => q.namespace === "character:ren" && q.tier === "canon" &&
  q.speaker === "ren" && q.query.includes(history.content)), "history anchors the ACL-scoped recall");
releaseCanon();
const result = await pending;
await result.writes_promise;
assert.ok(system.includes(lore.text), "private lore activates even when one world is offline");
assert.deepEqual(result.retrieval.temporal_triggers, ["Meet at sunset"]);
assert.equal(result.retrieval.pending_conflicts, 2);
assert.equal(result.assistant_turn.content, "Noted.");
assert.equal(writes.length, 0, "skipWrites prevents background writes");
const normal = await orch.turn(request, "You are Ren.");
await normal.writes_promise;
assert.deepEqual(writes.map(w => [w.metadata.tier, w.namespace]), [
  ["reflex", "session:s2"], ["heuristic", "character:ren"], ["canon", "character:ren"],
]);
const failure = orchestrator({ ...memory, async recall() { throw new Error("primary read failed"); } });
await assert.rejects(failure.turn(request, "You are Ren."), /primary read failed/);

const reinforced = ["s1"];
await reinforceAndMaybePromote(memory, [{
  ...lore, rid: "candidate", metadata: { tier: "heuristic", reinforcement_count: 2, reinforced_in_sessions: reinforced },
}], { session_id: session });
assert.deepEqual(reinforced, ["s1"], "the adapter's recall results must not be mutated");
assert.equal(patches[0].reinforcement_count, 3);
assert.deepEqual(patches[0].reinforced_in_sessions, ["s1", "s2"]);
assert.deepEqual(promoted, ["candidate"]);

// Backend-specific envelopes should never reach the orchestrator.
const adapter = new YantrikClient({ async call(tool, args) {
  assert.equal(args.namespace, "character:ren");
  if (tool === "temporal") {
    assert.equal(args.action, "upcoming");
    return { result: JSON.stringify({ triggers: [{ text: "Tonight" }, "Tomorrow", null, {}] }) };
  }
  assert.equal(tool, "conflict");
  return { result: JSON.stringify({ conflicts: [{}, {}] }) };
} });
assert.deepEqual(await adapter.upcomingTriggers("character:ren"), ["Tonight", "Tomorrow"]);
assert.equal(await adapter.pendingConflictCount("character:ren"), 2);
for (const response of [null, { result: "bad json" }]) {
  const empty = new YantrikClient({ call: async () => response });
  assert.deepEqual(await empty.upcomingTriggers("ns"), []);
  assert.equal(await empty.pendingConflictCount("ns"), 0);
}
console.log("\n--- PASS: memory-service ---");
