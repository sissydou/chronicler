// "What the model reads", split into parts a player can recognise.
import { withAntiConfabulation } from "../src/lib/orchestrator/anti-confabulation";
import { promptParts } from "../src/lib/orchestrator/prompt-parts";

let failed = 0;
const ok = (name: string, pass: boolean, more = "") => {
  if (!pass) failed++;
  console.log(`  ${pass ? "ok " : "BAD"} ${name}${pass ? "" : ` ${more}`}`);
};

const base = withAntiConfabulation("You are Ren.\n<user> is a traveller. A line with <canon> in it.", {
  userPersona: { name: "Lin", description: "Afraid of the dark." },
  authorNote: "Keep it short.",
  lorebookAfter: '<lore name="Lighthouse">\nThe keeper changed.\n</lore>\n\n<lore>\nThe causeway floods.\n</lore>',
  coreTraits: ["Never raises her voice"],
  intensitySnippet: "Slow burn.",
  consequences: ["Lin lied about the letter"],
});
const system = [base, "<story_so_far>\nChapter one.\n</story_so_far>", "<canon>\n- Lin gets lost at night\n</canon>", "<scene>\nIt is late.\n</scene>", "<heuristic>\n- possibly: Lin knows the writer\n</heuristic>"].join("\n\n");
const parts = promptParts({ system, messages: [{ role: "user", content: "Hello." }, { role: "assistant", content: "Mm." }] });
const text = (id: string) => parts.find((p) => p.id === id)?.text ?? "";

ok("reading order", parts.map((p) => p.id).join() === "card,player,lore,memory,story,scene,notes,rules,talk", parts.map((p) => p.id).join());
ok("the card keeps marks it wrote itself", text("card").includes("<user> is a traveller. A line with <canon> in it."), text("card"));
ok("who they are is part of the card", text("card").includes("Never raises her voice"));
ok("the player", text("player").includes("Afraid of the dark.") && !text("player").includes("<user>"));
ok("every lore entry, named", text("lore").includes("Lighthouse") && text("lore").includes("The keeper changed.") && text("lore").includes("The causeway floods."));
ok("certain and guessed memories", text("memory").includes("gets lost at night") && text("memory").includes("possibly: Lin knows"));
ok("story", text("story") === "Chapter one.");
ok("scene and what is owed", text("scene").includes("It is late.") && text("scene").includes("lied about the letter"));
ok("notes", text("notes").includes("Keep it short.") && text("notes").includes("Slow burn."));
ok("rules", text("rules").startsWith("Ground rules for continuity"));
ok("talk", text("talk").includes("Hello.") && text("talk").includes("Mm."));
ok("every part has a size", parts.every((p) => p.tokens > 0));

const bare = promptParts({ system: "You are Ren.\n\n<canon>\n(no canon yet)\n</canon>", messages: [] });
ok("empty parts are left out", bare.map((p) => p.id).join() === "card", bare.map((p) => p.id).join());

console.log(failed ? `\n--- FAIL: prompt-parts (${failed}) ---` : "\n--- PASS: prompt-parts ---");
process.exit(failed ? 1 : 0);
