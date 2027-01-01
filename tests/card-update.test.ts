// Importing a newer version of a card onto the character you already have, the
// lorebook behind a character page, and the card's hidden instruction.
// Run: npx tsx tests/card-update.test.ts
import assert from "node:assert/strict";
import { YantrikClient } from "../src/lib/yantrikdb/client";
import { InMemoryTransport } from "../src/lib/yantrikdb/memory-transport";
import { createCharacter, hiddenInstruction, promptOf, rawCardOf, updateCharacter } from "../src/lib/cards/character";
import { blankLore, loadLore, saveLore, splitKeys } from "../src/lib/cards/lore";
import type { AnyCard } from "../src/lib/cards/types";

console.log("--- card update test ---");
const card = (over: Record<string, unknown> = {}, entries: unknown[] = []): AnyCard =>
  ({
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: "沈渡",
      description: "潮汐测量员。",
      personality: "谨慎。",
      first_mes: "*合上表册* 你来早了。",
      system_prompt: "永远用第二人称。",
      character_book: { entries },
      ...over,
    },
  }) as AnyCard;
const parsed = (c: AnyCard, avatar_url?: string) => ({ card: c, raw_json: JSON.stringify(c), avatar_url });
const texts = async (client: YantrikClient, ns: string) => (await client.listMemoriesInNamespace(ns, 200)).map((m) => m.text);

const client = new YantrikClient(new InMemoryTransport());
const v1 = parsed(card({}, [{ name: "海堤", keys: ["海堤"], content: "大潮会封路。" }]), "data:one");
const made = await createCharacter(client, v1);
assert.equal(made.name, "沈渡");
assert.deepEqual(made.greetings, ["*合上表册* 你来早了。"]);
assert.equal(made.avatar_url, "data:one");

// The hidden instruction: on by default, can be refused.
assert.equal(hiddenInstruction(made), "永远用第二人称。");
assert.match(promptOf(made), /永远用第二人称/);
assert.match(made.system_prompt ?? "", /永远用第二人称/);
const quiet = await createCharacter(client, v1, { hidden: false });
assert.equal(quiet.id, made.id, "the same file is the same character");
assert.doesNotMatch(quiet.system_prompt ?? "", /第二人称/, "refused: never sent to the model");
assert.match(promptOf(quiet), /You are 沈渡/);
console.log("  ok  hidden instruction");

// The lorebook.
assert.deepEqual(splitKeys("灯塔， 潮汐、封路, , x"), ["灯塔", "潮汐", "封路", "x"], "Chinese and English commas both separate");
let rows = await loadLore(client, made.id);
assert.deepEqual(rows.map((r) => [r.meta.name, r.text]), [["海堤", "大潮会封路。"]]);
const own = { ...blankLore(), text: "沈渡怕黑。", meta: { ...blankLore().meta, name: "秘密", keys: ["夜里"], insertion_order: 5 } };
await saveLore(client, made.id, rows, [...rows, own]);
rows = await loadLore(client, made.id);
assert.deepEqual(rows.map((r) => r.meta.name), ["秘密", "海堤"], "added, in order");
await saveLore(client, made.id, rows, rows.map((r) => (r.meta.name === "秘密" ? { ...r, text: "沈渡怕水。", meta: { ...r.meta, enabled: false } } : r)));
rows = await loadLore(client, made.id);
assert.deepEqual([rows[0].text, rows[0].meta.enabled], ["沈渡怕水。", false], "edited in place");
assert.equal(rows.length, 2);
await saveLore(client, made.id, rows, [...rows, { ...blankLore(), text: "  " }]);
assert.equal((await loadLore(client, made.id)).length, 2, "an empty entry is not stored");
console.log("  ok  lorebook");

// A newer version of the card.
const kept = { ...made, color: "#45CDB4", world_ids: ["w1"], art: { scale: 110 } };
const v2 = parsed(card({ description: "潮汐测量员，十一年前来到镇上。" }, [{ name: "海堤", keys: ["海堤", "封路"], content: "大潮会封路，天亮才开。" }, { name: "表册", keys: ["表册"], content: "一共十一本。" }]), "data:two");
const next = await updateCharacter(client, kept, v2);
assert.equal(next.id, made.id, "saves and memories still belong to the character");
assert.equal(next.description, "潮汐测量员，十一年前来到镇上。");
assert.equal(next.avatar_url, "data:two");
assert.deepEqual([next.color, next.world_ids, next.art], ["#45CDB4", ["w1"], { scale: 110 }], "what the player set up stays");
const canon = await texts(client, `character:${made.id}`);
assert.ok(canon.some((t) => t.includes("十一年前来到镇上")), "the new description is remembered");
assert.ok(!canon.some((t) => t === "Description of 沈渡: 潮汐测量员。"), "the old one no longer contradicts it");
assert.ok(canon.some((t) => t === "Personality of 沈渡: 谨慎。"), "an unchanged field is left alone");
assert.equal(canon.filter((t) => t.startsWith("Personality")).length, 1, "and not written twice");
rows = await loadLore(client, made.id);
assert.deepEqual(rows.map((r) => [r.meta.name, r.text]).sort(), [["海堤", "大潮会封路，天亮才开。"], ["秘密", "沈渡怕水。"], ["表册", "一共十一本。"]].sort(), "entries from the card are updated, the player's own stays");
const noPicture = await updateCharacter(client, next, { ...v2, avatar_url: undefined });
assert.equal(noPicture.avatar_url, "data:two", "a JSON without a picture keeps the picture");
// Exporting: the player's words, their lorebook, and everything else the card had.
{
  const c = new YantrikClient(new InMemoryTransport());
  const mine = await createCharacter(c, parsed(card({ creator: "潮间带", character_book: { scan_depth: 4, entries: [{ name: "海堤", keys: ["海堤"], content: "大潮会封路。" }] } })));
  const rows = await loadLore(c, mine.id);
  const out = JSON.parse(rawCardOf({ ...mine, personality: "话少。", greetings: ["早。", "晚。"] }, [{ ...rows[0], text: "海堤修好了。" }]));
  assert.equal(out.data.personality, "话少。");
  assert.equal(out.data.first_mes, "早。");
  assert.deepEqual(out.data.alternate_greetings, ["晚。"]);
  assert.equal(out.data.creator, "潮间带", "what the page does not show is kept");
  assert.equal(out.data.character_book.scan_depth, 4);
  assert.equal(out.data.character_book.entries.length, 1);
  assert.equal(out.data.character_book.entries[0].content, "海堤修好了。");
  assert.deepEqual(out.data.character_book.entries[0].keys, ["海堤"]);
}

console.log("  ok  update\n\n--- PASS: card update ---");
