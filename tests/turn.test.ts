// Which way the page turns. Going deeper sweeps one way, coming back sweeps the
// other, and walking into a story gets the big curtain.
// Run: npx tsx tests/turn.test.ts
import assert from "node:assert/strict";
import { VIEWS } from "../src/lib/ui/route";
import { turnOf } from "../src/lib/ui/turn";

console.log("--- turn test ---");
for (const v of VIEWS) assert.equal(turnOf(v, v), null, `${v}: a tab or another id is not a new page`);
assert.equal(turnOf(undefined, "library"), "on", "the first page opens forward");
assert.equal(turnOf("library", "settings"), "on");
assert.equal(turnOf("settings", "library"), "back");
assert.equal(turnOf("character", "library"), "back");
assert.equal(turnOf("library", "chat"), "stage");
assert.equal(turnOf("start", "chat"), "stage");
assert.equal(turnOf("welcome", "chat"), "stage");
assert.equal(turnOf("chat", "journal"), "on");
assert.equal(turnOf("journal", "chat"), "back", "back to a story that never stopped");
assert.equal(turnOf("backstage", "chat"), "back");
assert.equal(turnOf("chat", "library"), "back");
assert.equal(turnOf("worlds", "saves"), "on", "side by side counts as forward");
console.log("  ok  directions\n\n--- PASS: turn ---");
