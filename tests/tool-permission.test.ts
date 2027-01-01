// Switching one tool off for a character who has never been set up.
// Run: npx tsx tests/tool-permission.test.ts
import assert from "node:assert/strict";
import { setTools } from "../src/lib/mcp/character-gating";

console.log("--- tool permission test ---");
const all = ["a__x", "a__y", "b__z"];
const fresh = { configured: false, allowedTools: [] };

// Until something is chosen every tool is allowed, so the first switch turns
// off that one tool and leaves the others on.
assert.deepEqual(setTools(fresh, all, ["a__x"], false), { configured: true, allowedTools: ["a__y", "b__z"] });
assert.deepEqual(setTools(fresh, all, ["a__x", "a__y"], false), { configured: true, allowedTools: ["b__z"] });

const some = { configured: true, allowedTools: ["a__y", "gone__q"] };
assert.deepEqual(setTools(some, all, ["a__x"], true), { configured: true, allowedTools: ["a__y", "gone__q", "a__x"] }, "a tool whose server is off for now is kept");
assert.deepEqual(setTools(some, all, ["a__y"], false), { configured: true, allowedTools: ["gone__q"] });
console.log("Tool permission: PASS");
