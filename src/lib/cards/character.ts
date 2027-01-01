// From a parsed card to a character in the library, and back to an updated one.

import { rememberAsCanon } from "../memory/policy";
import type { Character } from "../orchestrator/types";
import type { YantrikClient } from "../yantrikdb/client";
import { buildSystemPrompt, decomposeCard } from "./decompose";
import { blankLore, loadLore, saveLore, type LoreRow } from "./lore";
import type { AnyCard, CardV2Data, CharacterBookEntry } from "./types";

export interface ParsedCard {
  card: AnyCard;
  raw_json: string;
  avatar_url?: string;
}

const greetingsOf = (d: CardV2Data): string[] =>
  [d.first_mes, ...(Array.isArray(d.alternate_greetings) ? d.alternate_greetings : [])].filter((g): g is string => typeof g === "string" && g.trim().length > 0);

const cardData = (rawCard: string | undefined): Partial<CardV2Data> => {
  try {
    return (rawCard && (JSON.parse(rawCard) as { data?: CardV2Data }).data) || {};
  } catch {
    return {};
  }
};

const instructionOf = (d: Partial<CardV2Data>): string => [d.system_prompt, d.post_history_instructions].filter((s) => s?.trim()).join("\n\n");

/** The card author's own instruction to the model. Readers never see it in the
 *  chat, so the pages show it and let the player refuse it. */
export const hiddenInstruction = (c: Pick<Character, "raw_card">): string => instructionOf(cardData(c.raw_card));
export const hiddenInstructionOf = (card: AnyCard): string => instructionOf(card.data);

const withoutInstruction = (card: AnyCard): AnyCard =>
  ({ ...card, data: { ...card.data, system_prompt: undefined, post_history_instructions: undefined } }) as AnyCard;

const fieldsOf = ({ card, raw_json, avatar_url }: ParsedCard, hidden: boolean) => ({
  name: card.data.name,
  description: card.data.description,
  personality: card.data.personality,
  scenario: card.data.scenario,
  mes_example: card.data.mes_example,
  tags: card.data.tags,
  greetings: greetingsOf(card.data),
  raw_card: raw_json,
  system_prompt: buildSystemPrompt(hidden ? card : withoutInstruction(card)),
  ...(hidden ? {} : { hidden_prompt: false }),
  ...(avatar_url ? { avatar_url } : {}),
});

/** Stores the card's facts and lorebook, and returns the character. */
export async function createCharacter(client: YantrikClient, parsed: ParsedCard, opts: { hidden?: boolean } = {}): Promise<Character> {
  const d = await decomposeCard(client, parsed.card, parsed.raw_json, { session_id: "import", user_id: "user" });
  return { id: d.character_id, ...fieldsOf(parsed, opts.hidden !== false) };
}

/** What the model is told about an edited character. */
export function promptOf(c: Character): string {
  const d = cardData(c.raw_card);
  const hidden = c.hidden_prompt !== false;
  return [
    hidden && d.system_prompt,
    `You are ${c.name}.`,
    c.personality && `Personality: ${c.personality}`,
    c.scenario && `Scenario: ${c.scenario}`,
    c.description && `Description: ${c.description}`,
    c.mes_example && `Example dialogue:\n${c.mes_example}`,
    hidden && d.post_history_instructions,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The card JSON with the player's edits in it, for a later export. Fields the
 *  editor does not know are kept. */
export function rawCardOf(c: Character, lore?: readonly LoreRow[]): string {
  let base: { spec?: string; spec_version?: string } = {};
  try {
    base = c.raw_card ? JSON.parse(c.raw_card) : {};
  } catch {
    // Not JSON: start a fresh v2 card.
  }
  const greetings = c.greetings ?? [];
  const data = cardData(c.raw_card);
  return JSON.stringify({
    spec: base.spec ?? "chara_card_v2",
    spec_version: base.spec_version ?? "2.0",
    data: {
      ...data,
      name: c.name,
      description: c.description ?? "",
      personality: c.personality ?? "",
      scenario: c.scenario ?? "",
      first_mes: greetings[0] ?? "",
      alternate_greetings: greetings.slice(1),
      mes_example: c.mes_example ?? "",
      tags: c.tags ?? [],
      ...(lore ? { character_book: { ...data.character_book, entries: lore.map(({ text, meta }) => ({ ...meta, content: text, extensions: {} })) } } : {}),
    },
  });
}

/** Writes a canon memory for each field the player changed. What the card said
 *  originally stays, so the memory page can show where a fact came from. */
export async function rememberEdits(client: YantrikClient, prev: Character, next: Character): Promise<void> {
  const changed = (
    [
      ["Description", prev.description, next.description],
      ["Personality", prev.personality, next.personality],
      ["Scenario", prev.scenario, next.scenario],
      ["Example dialogue", prev.mes_example, next.mes_example],
      ["First message template", prev.greetings?.[0], next.greetings?.[0]],
    ] as const
  ).filter(([, a, b]) => (a ?? "").trim() !== (b ?? "").trim() && (b ?? "").trim());
  if (changed.length === 0) return;
  await client.rememberBatch(
    changed.map(([label, , value]) => ({
      ...rememberAsCanon(`${label} of ${next.name}: ${value}`, "user-edit", { character_id: next.id, world_id: next.world_id, visible_to: ["*"] }),
      source: "user" as const,
    }))
  );
}

const SEEDS: { key: keyof CardV2Data & keyof Character; text: (name: string, v: string) => string }[] = [
  { key: "description", text: (n, v) => `Description of ${n}: ${v}` },
  { key: "personality", text: (n, v) => `Personality of ${n}: ${v}` },
  { key: "scenario", text: (_n, v) => `Scenario: ${v}` },
  { key: "mes_example", text: (_n, v) => `Example dialogues: ${v}` },
];

const sameEntry = (a: CharacterBookEntry, b: CharacterBookEntry) => (a.name || b.name ? a.name === b.name : a.keys?.join() === b.keys?.join());

/** Puts a newer version of a card onto a character that is already here. Saves,
 *  memories, colour, sprites and worlds stay. Facts the card has changed replace
 *  the old ones, and lorebook entries the player edited are only touched if the
 *  card itself changed them. */
export async function updateCharacter(client: YantrikClient, current: Character, parsed: ParsedCard, opts: { hidden?: boolean } = {}): Promise<Character> {
  const data = parsed.card.data;
  const before = cardData(current.raw_card);
  const ns = `character:${current.id}`;
  const stored = await client.listMemoriesInNamespace(ns, 500);

  const stale = new Set<string>();
  const fresh: string[] = [];
  const replace = (was: string | undefined, now: string | undefined, text: (name: string, v: string) => string) => {
    const next = now?.trim() ? text(data.name, now) : "";
    if (was && text(before.name ?? current.name, was) !== next) stale.add(text(before.name ?? current.name, was));
    if (next && !stored.some((m) => m.text === next)) fresh.push(next);
  };
  for (const s of SEEDS) replace(before[s.key] as string | undefined, data[s.key] as string | undefined, s.text);
  replace(before.first_mes, data.first_mes, (_n, v) => `First message template: ${v}`);

  for (const m of stored) if (stale.has(m.text)) await client.forget(m.rid);
  if (fresh.length > 0)
    await client.rememberBatch(fresh.map((text) => rememberAsCanon(text, "import", { character_id: current.id, world_id: current.world_id, visible_to: ["*"], raw_card: parsed.raw_json })));

  const entries = (data.character_book?.entries ?? []).filter((e) => (e.enabled ?? true) && e.content?.trim());
  const oldEntries = before.character_book?.entries ?? [];
  const rows = await loadLore(client, current.id);
  const next: LoreRow[] = [...rows];
  for (const e of entries) {
    const was = oldEntries.find((o) => sameEntry(o, e));
    if (was && JSON.stringify(was) === JSON.stringify(e)) continue;
    const at = next.findIndex((r) => sameEntry({ keys: r.meta.keys, name: r.meta.name, content: r.text }, e));
    const blank = blankLore();
    const row: LoreRow = {
      rid: at >= 0 ? next[at].rid : null,
      text: e.content,
      meta: {
        ...blank.meta,
        keys: e.keys ?? [],
        secondary_keys: e.secondary_keys ?? [],
        selective: e.selective ?? false,
        constant: e.constant ?? false,
        position: e.position === "before_char" ? "before_char" : "after_char",
        insertion_order: e.insertion_order ?? 100,
        case_sensitive: e.case_sensitive ?? false,
        name: e.name,
        comment: e.comment,
      },
    };
    if (at >= 0) next[at] = row;
    else next.push(row);
  }
  await saveLore(client, current.id, rows, next);

  const hidden = opts.hidden ?? current.hidden_prompt !== false;
  return { ...current, hidden_prompt: undefined, ...fieldsOf(parsed, hidden) };
}
