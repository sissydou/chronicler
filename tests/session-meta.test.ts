// A save keeps what the player gave it: its name, its persona, where it was
// branched from. Run: npx tsx tests/session-meta.test.ts
import assert from "node:assert/strict";
import { metaFromScene, type SessionMeta } from "../src/lib/session/store";
import { addParticipant, soloScene } from "../src/lib/orchestrator/scene";
import type { Character, ChatTurn } from "../src/lib/orchestrator/types";

console.log("--- session meta test ---");
const ren: Character = { id: "ren-1", name: "阿任" };
const mei: Character = { id: "mei-1", name: "阿梅" };
const scene = soloScene(ren.id);
const turn = (content: string, at: string): ChatTurn => ({ id: at, role: "user", speaker: "user", content, created_at: at, session_id: "s" });
const one = [turn("你好", "2027-01-01T10:00:00.000Z")];
const two = [...one, turn("信呢？", "2027-01-01T10:05:00.000Z")];

const first = metaFromScene("s", scene, [ren], one, { persona_id: "lin", preset_id: "slow_burn" });
assert.equal(first.title, "阿任", "a new save is named after its character");
assert.equal(first.persona_id, "lin");
assert.equal(first.preset_id, "slow_burn");

const renamed: SessionMeta = { ...first, title: "灯塔的信", parent_session_id: "older", forked_at_turn_id: "t9" };
const next = metaFromScene("s", scene, [ren], two, { prev: renamed });
assert.equal(next.title, "灯塔的信", "a name the player chose survives the next message");
assert.equal(next.persona_id, "lin", "so does the persona");
assert.equal(next.preset_id, "slow_burn", "and the pace");
assert.equal(next.parent_session_id, "older", "and where it was branched from");
assert.equal(next.forked_at_turn_id, "t9");
assert.equal(next.turn_count, 2, "while the rest moves on");
assert.equal(next.preview, "信呢？");

const pair = addParticipant(scene, mei.id);
assert.equal(metaFromScene("s", pair, [ren, mei], two, { prev: first }).title, "阿任 & 阿梅", "an automatic name follows who is there");
assert.equal(metaFromScene("s", pair, [ren, mei], two, { prev: renamed }).title, "灯塔的信", "a chosen one does not");
assert.equal(metaFromScene("s", scene, [ren], two, { prev: renamed, persona_id: "volkov" }).persona_id, "volkov", "a newer choice wins");
assert.deepEqual(metaFromScene("s", scene, [ren], two, { prev: { ...first, world_ids: ["w1"] } }).world_ids, ["w1"]);
console.log("  ok  names, persona, pace, branch\n\n--- PASS: session meta ---");
