// Which picture stands for a character, and the built-in cast in two languages.
// Run: npx tsx tests/cast.test.ts
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { demoArt, demoKeyOf, pieceFor } from "../src/lib/art/cast";
import { spriteKey } from "../src/lib/art/store";
import { MOODS } from "../src/lib/art/moods";
import { DEMOS, demoCard, type DemoKey } from "../src/lib/cards/demos";
import { characterIdFor } from "../src/lib/cards/decompose";

console.log("--- cast test ---");
const keys = Object.keys(DEMOS) as DemoKey[];
for (const key of keys) {
  for (const locale of ["en", "zh-CN"] as const) {
    const card = demoCard(key, locale);
    const id = characterIdFor(card.data.name, JSON.stringify(card));
    assert.equal(demoKeyOf(id), key, `${key} is recognised in ${locale}`);
    for (const field of ["name", "description", "personality", "scenario", "first_mes"] as const) assert.ok(card.data[field].trim(), `${key}.${field} in ${locale}`);
  }
  assert.equal(demoCard(key, "en"), DEMOS[key].card, "the English card is the one that shipped before, so its id and memories stay");
  assert.match(demoCard(key, "zh-CN").data.description, /[\u4e00-\u9fff]/);
}
assert.equal(demoKeyOf("ren-deadbeef"), undefined, "another card called Ren is not the demo");
for (const url of keys.flatMap((k) => MOODS.map((m) => demoArt(k, m)).filter((u): u is string => !!u)))
  assert.ok(existsSync("public" + url), `${url} exists`);
console.log("  ok  built-in cast");

const none = new Map<string, string>();
const renId = characterIdFor("Ren", JSON.stringify(DEMOS.ren.card));
assert.deepEqual(pieceFor({ id: renId, name: "Ren" }, "shy", none), { kind: "cutout", url: "/art/ren-shy.svg" });
assert.deepEqual(pieceFor({ id: "x", name: "沈渡" }, "calm", none), { kind: "sign" }, "nothing at all: a name sign");
assert.deepEqual(pieceFor({ id: "x", name: "沈渡", avatar_url: "data:a" }, "shy", none), { kind: "card", url: "data:a" }, "the card picture stands in");
const saved = new Map([[spriteKey("x", "calm"), "blob:calm"], [spriteKey("x", "sad"), "blob:sad"]]);
const du = { id: "x", name: "沈渡", avatar_url: "data:a" };
assert.deepEqual(pieceFor(du, "sad", saved), { kind: "cutout", url: "blob:sad" }, "the player's own sprite wins");
assert.deepEqual(pieceFor(du, "shy", saved), { kind: "cutout", url: "blob:calm" }, "a missing face falls back to the calm one");
assert.deepEqual(pieceFor({ ...du, art: { flat: ["sad"] } }, "sad", saved), { kind: "card", url: "blob:sad" }, "a sprite with a background is framed like a card");
console.log("  ok  fallbacks\n\n--- PASS: cast ---");
