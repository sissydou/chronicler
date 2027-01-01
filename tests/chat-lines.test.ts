// The visual-novel view plays everything said since the player last spoke, one
// line at a time. Run: npx tsx tests/chat-lines.test.ts
import assert from "node:assert/strict";
import type { ChatTurn } from "../src/lib/orchestrator/types";
import { linesOf, nextDelay, startAt } from "../src/lib/chat/lines";

console.log("--- chat lines test ---");
const turn = (id: string, role: ChatTurn["role"], content: string, speaker = role === "user" ? "user" : role === "system" ? "narrator" : "ren"): ChatTurn => ({ id, role, speaker, content, created_at: "2027-01-01T00:00:00Z", session_id: "s" });
const said = (x: ReturnType<typeof linesOf>) => x.lines.map((l) => `${l.speaker ?? "-"}:${l.beat.parts.map((p) => p.text).join("")}`);

const greeting = turn("a", "assistant", "坐吧。\n\n*他推来一盏灯。*");
assert.deepEqual(said(linesOf([greeting])), ["ren:坐吧。", "-:他推来一盏灯。"], "with nothing said yet, the greeting plays; a pure action is the narrator's");
assert.equal(linesOf([greeting]).lines[1].turnSpeaker, "ren", "the narrator's line still knows whose reply it is, so their picture stays");

const me = turn("b", "user", "谢谢。");
const two = [greeting, me, turn("c", "assistant", "不客气。"), turn("d", "assistant", "我也要一杯。", "mei")];
assert.deepEqual(said(linesOf(two)), ["ren:不客气。", "mei:我也要一杯。"], "only what came after the player's last words");
assert.notEqual(linesOf(two).scene, linesOf([greeting]).scene, "speaking starts a new scene");
assert.equal(linesOf(two).scene, linesOf([...two, turn("e", "assistant", "嗯。")]).scene, "another reply belongs to the same scene");

assert.deepEqual(said(linesOf([greeting, me, turn("r", "system", "🎲 1d20 = 17")])), ["-:🎲 1d20 = 17"], "a dice roll is read out by the narrator");
assert.deepEqual(said(linesOf([greeting, me])), [], "nothing to read while waiting for the first words");

const live = linesOf([greeting, me], { text: "不客", speaker: "ren" });
assert.deepEqual(said(live), ["ren:不客"], "a reply shows while it is being written");
assert.equal(live.writing, 0, "and says which line is unfinished");
assert.deepEqual(said(linesOf(two, { text: "换个说法。", speaker: "ren", replaces: "c" })), ["ren:换个说法。", "mei:我也要一杯。"], "another version stands where the old one was");
assert.deepEqual(said(linesOf(two.slice(0, 3), { text: "慢用。", speaker: "ren", extends: "c" })), ["ren:不客气。", "ren:慢用。"], "going on adds to what is there");
assert.equal(linesOf(two).writing, -1);

// Where to start reading
assert.equal(startAt(linesOf(two), { opened: true, fresh: false }), 1, "an old save opens on the last line, not at its start");
assert.equal(startAt(linesOf([greeting]), { opened: true, fresh: true }), 0, "a new story opens on its first line");
assert.equal(startAt(linesOf(two), { opened: false, fresh: false }), 0, "a new reply is read from its start");

assert.ok(nextDelay("坐吧。") >= 1500 && nextDelay("坐吧。") < nextDelay("信等了十一年，不差这一晚，你先坐下来喝口热的再说。"), "longer lines stay longer when playing by themselves");
assert.ok(nextDelay("长".repeat(900)) <= 12000, "but never for ever");
console.log("Chat lines: PASS");
