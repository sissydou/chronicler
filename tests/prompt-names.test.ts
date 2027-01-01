// The model reads real names, never the {{char}} / {{user}} a card is written with.
// Run: npx tsx tests/prompt-names.test.ts
import assert from "node:assert/strict";
import { Orchestrator } from "../src/lib/orchestrator";
import type { ChatTurn } from "../src/lib/orchestrator/types";
import type { ChatRequest, ChatResponse, LlmProvider } from "../src/lib/providers";
import { YantrikClient } from "../src/lib/yantrikdb/client";
import { InMemoryTransport } from "../src/lib/yantrikdb/memory-transport";

class Listening implements LlmProvider {
  name = "listening";
  heard: ChatRequest | null = null;
  async chat(req: ChatRequest): Promise<ChatResponse> {
    this.heard = req;
    return { content: "Mm." };
  }
  async *stream(req: ChatRequest): AsyncIterable<string> {
    this.heard = req;
    yield "Mm.";
  }
}

async function main(): Promise<void> {
  console.log("--- prompt names test ---");
  const transport = new InMemoryTransport();
  const remember = (namespace: string, text: string, metadata: Record<string, unknown>) => transport.call("remember", { text, namespace, importance: 0.9, metadata });
  await remember("character:du", "{{char}} saw {{user}} on the last ferry", { tier: "canon", canonical_status: "canon" });
  await remember("lorebook:du", "<USER> may not board the ferry twice.", { tier: "canon", lorebook: true, keys: ["ferry"], activation_keys: ["ferry"], enabled: true });
  const provider = new Listening();
  const at = { created_at: new Date().toISOString(), session_id: "s1" };
  const before: ChatTurn = { id: "a0", role: "assistant", speaker: "du", content: "Last one, {{user}}.", ...at };
  const orch = new Orchestrator({ client: new YantrikClient(transport), provider, model: "m", userPersona: { name: "Lin", description: "A traveller." }, getRecentTurns: async () => [before] });
  await orch.turn(
    { session_id: "s1", user_id: "user", speaker: "user", character: { id: "du", name: "Shen Du", description: "" }, user_message: { id: "u1", role: "user", speaker: "user", content: "What about the last ferry?", ...at } },
    "You are {{char}}. <USER> sits on the bench. {{User}} is tired.",
    undefined,
    { skipWrites: true, authorNote: "{{char}} is late." }
  );
  const sent = provider.heard!;
  const all = [sent.system ?? "", ...sent.messages.map((m) => m.content)].join("\n");
  assert.match(all, /You are Shen Du\. Lin sits on the bench\. Lin is tired\./, "the card");
  assert.match(all, /Shen Du saw Lin on the last ferry/, "a memory taken from the card");
  assert.match(all, /Last one, Lin\./, "an opening saved before names were filled in");
  assert.match(all, /Shen Du is late\./, "the director's note");
  assert.doesNotMatch(all, /\{\{\s*(char|user)\s*\}\}/i, "nothing left over");
  assert.match(all, /<user>\nThe user you are speaking with is named Lin\. A traveller\.\n<\/user>/, "the block about the player keeps its marks");
  assert.equal(orch.getLastPromptCapture()?.system.includes("{{"), false, "what the player is shown matches");
  console.log("Prompt names: PASS");
}
void main();
