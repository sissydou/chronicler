import { ANTI_CONFABULATION_CLAUSE } from "./anti-confabulation";
import { approxTokens } from "./compose";
import type { PromptCapture } from "./types";

export type PartId = "card" | "player" | "lore" | "memory" | "story" | "scene" | "notes" | "rules" | "talk";

export interface PromptPart {
  id: PartId;
  text: string;
  /** Rough size, in tokens. */
  tokens: number;
}

/** Which part each marked block belongs to. Anything unmarked is the card. */
const BLOCKS: Record<string, PartId> = {
  user: "player",
  lore: "lore",
  canon: "memory",
  heuristic: "memory",
  story_so_far: "story",
  scene: "scene",
  scene_hooks: "scene",
  consequences: "scene",
  story_beat: "scene",
  author_note: "notes",
  director_note: "notes",
  intensity: "notes",
  style_notes: "notes",
  character_identity: "card",
  self_model: "card",
  identity_notes: "card",
  character_patterns: "card",
  character_development: "card",
};
const ORDER: PartId[] = ["card", "player", "lore", "memory", "story", "scene", "notes", "rules", "talk"];
// A block starts and ends on lines of its own, so marks a card uses inside a
// sentence ("<user> is a traveller") stay where they are.
const BLOCK = new RegExp(`^<(${Object.keys(BLOCKS).join("|")})(?: name="([^"\\n]*)"| [^>\\n]*)?>\\n([\\s\\S]*?)\\n</\\1>$`, "gm");

/** What was sent to the model, split into parts a player can recognise. */
export function promptParts({ system, messages }: Pick<PromptCapture, "system" | "messages">): PromptPart[] {
  const found = new Map<PartId, string[]>();
  const add = (id: PartId, text: string) => {
    const clean = text.replace(/\n{3,}/g, "\n\n").trim();
    if (clean && clean !== "(no canon yet)") found.set(id, [...(found.get(id) ?? []), clean]);
  };
  let rest = system;
  const rules = ANTI_CONFABULATION_CLAUSE.trim();
  if (rest.includes(rules)) {
    add("rules", rules);
    rest = rest.replace(rules, () => "");
  }
  const card = rest.replace(BLOCK, (_all, tag: string, name: string | undefined, body: string) => {
    if (BLOCKS[tag] === "card") return body;
    add(BLOCKS[tag], name ? `${name}\n${body}` : body);
    return "";
  });
  add("card", card);
  for (const m of messages) add("talk", m.content);
  return ORDER.flatMap((id) => {
    const text = found.get(id)?.join("\n\n");
    return text ? [{ id, text, tokens: Math.max(1, approxTokens(text)) }] : [];
  });
}
