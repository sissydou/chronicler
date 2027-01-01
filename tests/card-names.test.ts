// Community cards write {{char}} and {{user}} for the two names. They are filled
// in before anyone reads them. Run: npx tsx tests/card-names.test.ts
import assert from "node:assert/strict";
import { fillNames } from "../src/lib/cards/names";

console.log("--- card names test ---");
assert.equal(fillNames("*{{char}}看着{{user}}* 坐吧，{{User}}。", "沈渡", "旅人"), "*沈渡看着旅人* 坐吧，旅人。");
assert.equal(fillNames("<BOT> nods at <USER>.", "Ren", "Lin"), "Ren nods at Lin.", "the older spelling too");
assert.equal(fillNames("{{ char }} waits", "$&", "x"), "$& waits", "a name is never read as a pattern");
assert.equal(fillNames("{{random:a,b}} {char}", "Ren", "Lin"), "{{random:a,b}} {char}", "anything else is left alone");
console.log("Card names: PASS");
