// The visual-novel view shows a reply a line at a time, tells actions from
// speech, and picks the face the line calls for. Run: npx tsx tests/novel-beats.test.ts
import assert from "node:assert/strict";
import { splitBeats } from "../src/lib/art/beats";
import { moodOf } from "../src/lib/art/moods";
import { parseSuggestions } from "../src/lib/art/suggestions";
import { colorFor, CARD_COLORS } from "../src/lib/art/palette";

console.log("--- novel view test ---");
const plain = (s: string) => splitBeats(s).map((b) => b.parts.map((p) => (p.action ? `[${p.text}]` : p.text)).join(" "));

assert.deepEqual(plain("*looks up from the ledger* Found something?"), ["[looks up from the ledger] Found something?"], "an action and the line it leads into share one beat");
assert.deepEqual(plain("坐吧。我没关灯。\n\n*他把灯推过来。*"), ["坐吧。我没关灯。", "[他把灯推过来。]"], "a new paragraph is a new beat");
assert.equal(splitBeats("*他把灯推过来。*")[0].narration, true, "a beat with no speech belongs to the narrator");
assert.equal(splitBeats("坐吧。")[0].narration, false);
assert.deepEqual(plain("阿任抬起头。“坐吧。”他说。"), ["[阿任抬起头。] “坐吧。” [他说。]"], "with quotation marks, what is outside them is narration");
assert.deepEqual(plain("**Roll:** 17"), ["Roll: 17"], "bold is emphasis, not an action");
assert.deepEqual(plain(""), [], "an empty reply has no beats");
assert.deepEqual(plain("*still typing"), ["[still typing]"], "an action that is still streaming in is already an action");
{
  const long = "信等了十一年，不差这一晚，你先坐下来喝口热的再说。".repeat(9);
  const beats = splitBeats(long);
  assert.ok(beats.length >= 3, `a long paragraph is broken up (${beats.length})`);
  assert.equal(beats.map((b) => b.parts.map((p) => p.text).join("")).join(""), long, "nothing is lost when a paragraph is broken up");
  assert.ok(beats.every((b) => b.parts.map((p) => p.text).join("").endsWith("。")), "it breaks at the end of a sentence");
}
assert.equal(splitBeats("It costs $3.50 at St. Ives.").length, 1, "a dot inside a number does not break the line");
console.log("  ok  beats");

assert.equal(moodOf("他笑了笑。"), "smile");
assert.equal(moodOf("*grins* Well, look who it is."), "smile");
assert.equal(moodOf("等等，那封信……你还没送？！"), "wow");
assert.equal(moodOf("*眼眶红了* 对不起。"), "sad");
assert.equal(moodOf("*slams the book shut* Get out."), "angry");
assert.equal(moodOf("*脸红* 我……我去烧水。"), "shy");
assert.equal(moodOf("坐吧。"), "calm", "nothing in the line means the calm face");
assert.equal(moodOf("*doesn't smile* Sit."), "calm", "a smile that is denied is not a smile");
assert.equal(moodOf("他没有笑。"), "calm");
console.log("  ok  moods");

assert.deepEqual(parseSuggestions('1. 那我明早和你一起去。\n2) “你认得信上的字？”\n- 我睡阁楼就行。'), ["那我明早和你一起去。", "“你认得信上的字？”", "我睡阁楼就行。"]);
assert.deepEqual(parseSuggestions("Here are three options:\n\n1. Hello.\n2. Hello.\n3. Bye."), ["Hello.", "Bye."], "no preamble, no repeats");
assert.deepEqual(parseSuggestions("just one line"), ["just one line"]);
assert.equal(parseSuggestions("1. a\n2. b\n3. c\n4. d").length, 3, "never more than three");
console.log("  ok  suggestions");

assert.equal(colorFor({ id: "x", name: "X", color: "#45CDB4" }), "#45CDB4", "a chosen colour wins");
assert.ok(CARD_COLORS.some((c) => c.hex === colorFor({ id: "abc", name: "沈渡" })), "otherwise one of the seven");
assert.equal(colorFor({ id: "abc", name: "沈渡" }), colorFor({ id: "abc", name: "沈渡" }), "and always the same one");
console.log("  ok  colours\n\n--- PASS: novel view ---");
