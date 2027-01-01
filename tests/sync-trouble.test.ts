// The app keeps retrying while the server is away. A retry is not a recovery,
// so it must not restart the count of how long the server has been away.
// Run: npx tsx tests/sync-trouble.test.ts
import assert from "node:assert/strict";
import { troubleSince } from "../src/lib/ui/use-sync";

console.log("--- sync trouble test ---");
assert.equal(troubleSince(null, undefined, 100), null, "no server, no trouble");
assert.equal(troubleSince(null, "syncing", 100), null, "saving is not trouble");
assert.equal(troubleSince(null, "offline", 100), 100);
assert.equal(troubleSince(100, "syncing", 3100), 100, "a retry keeps the count");
assert.equal(troubleSince(100, "offline", 3200), 100);
assert.equal(troubleSince(100, "error", 3300), 100);
assert.equal(troubleSince(100, "idle", 9000), null, "saved again");
console.log("--- PASS: sync-trouble ---");
