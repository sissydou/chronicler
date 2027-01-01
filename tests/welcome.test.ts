// What the welcome page saves. Run: npx tsx tests/welcome.test.ts
import assert from "node:assert/strict";
import { defaultConfig, needsProvider, type ChroniclerConfig, type ProviderConfigEntry } from "../src/lib/config";
import { withPersona, withProvider } from "../src/lib/ui/welcome";

console.log("--- welcome test ---");
const ollama: ProviderConfigEntry = { id: "ollama-1", kind: "ollama", label: "Ollama", base_url: " http://h:11434 ", api_key: " ", model: " qwen3:4b " };
const fresh = defaultConfig();

const one: ChroniclerConfig = { ...fresh, ...withProvider(fresh, ollama) };
assert.equal(needsProvider(one), false, "a connected model is used right away");
assert.equal(one.active_provider_id, "ollama-1");
const saved = one.providers.find((p) => p.id === "ollama-1")!;
assert.deepEqual([saved.base_url, saved.api_key, saved.model], ["http://h:11434", "", "qwen3:4b"], "stray spaces are dropped");
assert.ok(one.providers.some((p) => p.kind === "mock"), "the stand-in stays");

const two: ChroniclerConfig = { ...one, ...withProvider(one, { ...ollama, id: "openai-1", kind: "openai-compat", label: "OpenAI", api_key: "k" }) };
assert.deepEqual(two.providers.filter((p) => p.kind !== "mock").map((p) => p.id), ["ollama-1", "openai-1"], "coming back never drops a service set up before");
const again: ChroniclerConfig = { ...two, ...withProvider(two, { ...ollama, model: "qwen3:14b" }) };
assert.deepEqual(again.providers.filter((p) => p.kind !== "mock").map((p) => p.model), ["qwen3:14b", "qwen3:4b"], "the same service is changed, not added twice");

const roles: ChroniclerConfig = { ...fresh, roles: { chat: "mock" } };
assert.equal(needsProvider({ ...roles, ...withProvider(roles, ollama) }), false, "a chat role pointing at the stand-in moves along");

const me: ChroniclerConfig = { ...fresh, ...withPersona(fresh, " 旅人 ", " 住一周 ") };
assert.deepEqual(me.user_personas, [{ id: "default", name: "旅人", description: "住一周" }], "the nameless default becomes you");
assert.equal(me.active_persona_id, "default");
assert.equal(me.user_persona?.name, "旅人", "older code reads this one");
const other: ChroniclerConfig = { ...me, ...withPersona(me, "林舟", "") };
assert.deepEqual(other.user_personas?.map((p) => p.name), ["旅人", "林舟"], "someone else is added, nobody is overwritten");
assert.notEqual(other.user_personas![1].id, "default");
assert.equal(other.active_persona_id, other.user_personas![1].id);
assert.deepEqual({ ...me, ...withPersona(me, "旅人", "住一个月") }.user_personas, [{ id: "default", name: "旅人", description: "住一个月" }], "the same name is the same person");
assert.deepEqual(withPersona(fresh, "  ", "x"), {}, "no name, nothing saved");
console.log("Welcome: PASS");
