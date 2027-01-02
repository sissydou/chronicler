// What is asked of the model when the player wants ideas for their next line.

import type { Character, ChatTurn } from "../orchestrator/types";

export interface SuggestInput {
  me: { name: string; description?: string };
  cast: readonly Pick<Character, "id" | "name">[];
  turns: readonly ChatTurn[];
  /** What the player has typed so far. */
  draft?: string;
}

export function suggestPrompt({ me, cast, turns, draft }: SuggestInput): { system: string; messages: { role: "user"; content: string }[] } {
  const nameOf = (t: ChatTurn) => (t.role === "user" ? me.name : cast.find((c) => c.id === t.speaker)?.name ?? "Narrator");
  const history = turns
    .slice(-8)
    .map((t) => `${nameOf(t)}: ${t.content}`)
    .join("\n\n");
  return {
    system:
      `You suggest what the USER, playing "${me.name}", could say next in a roleplay scene with ${cast.map((c) => `"${c.name}"`).join(", ")}. ` +
      (me.description ? `About ${me.name}: ${me.description}. ` : "") +
      "Give exactly three options, numbered 1 to 3, one per line, each at most one short sentence. Make them lead to different places: one warm, one that pushes the story, one unexpected. " +
      (draft ? `The user has started typing "${draft}". Every option must finish that line. ` : "") +
      "Write only what the user says or does, in the language of the scene. No explanations.",
    messages: [{ role: "user", content: `SCENE SO FAR:\n\n${history || "(the scene has not begun yet)"}` }],
  };
}
