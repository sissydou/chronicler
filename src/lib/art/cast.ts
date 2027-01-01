// Which picture stands for a character. In order: a sprite the player added,
// the drawn sprite of a built-in character, the card's own picture framed as a
// card, and last a sign with the first letter of the name.

import type { Character } from "../orchestrator/types";
import { characterIdFor } from "../cards/decompose";
import { DEMOS, demoCard, type DemoKey } from "../cards/demos";
import { MOODS, type Mood } from "./moods";
import { colorFor, demoColor } from "./palette";
import { spriteKey } from "./store";

const DEMO_IDS: ReadonlyMap<string, DemoKey> = new Map(
  (Object.keys(DEMOS) as DemoKey[]).flatMap((key) =>
    ["en", "zh-CN"].map((locale) => {
      const card = demoCard(key, locale);
      return [characterIdFor(card.data.name, JSON.stringify(card)), key] as const;
    })
  )
);

/** A built-in character before the player has met them. */
export function demoCast(key: DemoKey, locale: string): Cast {
  const card = demoCard(key, locale);
  return { id: characterIdFor(card.data.name, JSON.stringify(card)), name: card.data.name };
}

/** The built-in character behind this id, if it is one. */
export const demoKeyOf = (characterId: string): DemoKey | undefined => DEMO_IDS.get(characterId);

const DRAWN: Partial<Record<DemoKey, readonly Mood[]>> = { ren: MOODS, adira: ["calm"], vex: ["calm"], mei: ["calm"] };

export function demoArt(key: DemoKey, mood: Mood): string | undefined {
  const faces = DRAWN[key];
  if (!faces) return undefined;
  return faces.length > 1 ? `/art/${key}-${faces.includes(mood) ? mood : "calm"}.svg` : `/art/${key}.svg`;
}

export type ArtPiece = { kind: "cutout" | "card"; url: string } | { kind: "sign" };
export type Cast = Pick<Character, "id" | "name" | "avatar_url" | "art" | "color">;

export function pieceFor(c: Cast, mood: Mood, saved: ReadonlyMap<string, string>): ArtPiece {
  for (const face of mood === "calm" ? (["calm"] as const) : ([mood, "calm"] as const)) {
    const url = saved.get(spriteKey(c.id, face));
    if (url) return { kind: c.art?.flat?.includes(face) ? "card" : "cutout", url };
  }
  const demo = demoKeyOf(c.id);
  const drawn = demo && demoArt(demo, mood);
  if (drawn) return { kind: "cutout", url: drawn };
  return c.avatar_url ? { kind: "card", url: c.avatar_url } : { kind: "sign" };
}

export function castColor(c: Cast): string {
  const demo = demoKeyOf(c.id);
  return c.color || !demo ? colorFor(c) : demoColor(demo);
}

/** The backdrop a built-in character comes with. */
export const demoBackdrop = (characterId: string): string | undefined =>
  ["ren", "mei"].includes(demoKeyOf(characterId) ?? "") ? "/art/bookstore.svg" : undefined;
