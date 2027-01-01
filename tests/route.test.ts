// Every page has an address, so the browser's back button works and a reload
// stays where it was. Run: npx tsx tests/route.test.ts
import assert from "node:assert/strict";
import { formatRoute, parseRoute } from "../src/lib/ui/route";

console.log("--- route test ---");
assert.deepEqual(parseRoute("#/worlds"), { view: "worlds" });
assert.deepEqual(parseRoute("#/character/ren-1a2b/lore"), { view: "character", id: "ren-1a2b", tab: "lore" });
assert.deepEqual(parseRoute("#/chat/session-1"), { view: "chat", id: "session-1" });
assert.equal(parseRoute(""), null, "no address means the app decides where to open");
assert.equal(parseRoute("#/nowhere"), null, "an unknown page is not an error");
assert.equal(parseRoute("#section"), null);
assert.equal(parseRoute("#/character/%E0%A4%A"), null, "a broken escape does not throw");
for (const r of [{ view: "library" }, { view: "character", id: "-9f3e", tab: "open" }, { view: "settings", tab: "models" }, { view: "character", id: "a/b c#沈" }] as const)
  assert.deepEqual(parseRoute(formatRoute(r)), r, `round trip: ${JSON.stringify(r)}`);
console.log("  ok  parse and format\n\n--- PASS: route ---");
