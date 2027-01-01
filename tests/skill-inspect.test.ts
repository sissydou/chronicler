// A habit the player switched on or off by hand can be handed back to
// automatic judging, so the pages must know which ones those are.

import assert from "node:assert/strict";
import type { SkillState } from "../src/lib/instrumentation/skill-transition-log";
import { loadCharacterSkills } from "../src/lib/skills/inspect";
import { YantrikClient } from "../src/lib/yantrikdb/client";
import { InMemoryTransport } from "../src/lib/yantrikdb/memory-transport";

const client = new YantrikClient(new InMemoryTransport());
for (const id of ["tea.pours", "tea.hums"]) {
  await client.skillDefine({ skill_id: id, body: `Ren ${id}`, skill_type: "procedure", applies_to: ["ren"] });
}
const overrides = new Map<string, SkillState>([["tea.hums", "suppressed"]]);
const skills = new Map((await loadCharacterSkills(client, "ren", overrides)).map((s) => [s.skill_id, s]));

assert.equal(skills.size, 2);
assert.equal(skills.get("tea.hums")?.state, "suppressed");
assert.equal(skills.get("tea.hums")?.manual, true, "set by hand");
assert.equal(skills.get("tea.pours")?.manual, false, "left to automatic judging");
console.log("PASS: skill-inspect");
