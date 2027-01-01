import assert from "node:assert/strict";
import { keysToClear } from "../src/lib/storage/reset";

console.log("--- reset test ---");
const keys = [
  "chronicler.config.v1", "chronicler.mcp.servers.v1", "chronicler.provider.compat.v1", "chronicler.onboarding_v1_dismissed",
  "chronicler.characters.v1", "chronicler.sessions.v1", "chronicler.session.abc.turns", "chronicler.worlds.v1", "chronicler.scene.v1.abc",
  "chronicler.identity_notes_v1.ren", "chronicler.sync.meta", "chronicler:theme", "another-app",
];
const settings = keysToClear(keys, "settings");
assert.deepEqual(settings, ["chronicler.config.v1", "chronicler.mcp.servers.v1", "chronicler.provider.compat.v1", "chronicler.onboarding_v1_dismissed"], "resetting the settings keeps every character, world and conversation");
const stories = keysToClear(keys, "stories");
assert.deepEqual(stories, ["chronicler.characters.v1", "chronicler.sessions.v1", "chronicler.session.abc.turns", "chronicler.worlds.v1", "chronicler.scene.v1.abc", "chronicler.identity_notes_v1.ren"], "deleting the stories keeps the model settings");
for (const k of ["chronicler.sync.meta", "chronicler:theme", "another-app"]) assert.ok(![...settings, ...stories].includes(k), `${k} is left alone`);
console.log("\n--- PASS: reset ---");
