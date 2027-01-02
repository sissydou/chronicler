// Which characters in a library are the built-in ones. They are added from a
// card like any other, so their id is the one that card gives.

import type { Character } from "../orchestrator/types";
import { characterIdFor } from "./decompose";
import { DEMOS, demoCard, type DemoKey } from "./demos";

const LOCALES = ["en", "zh-CN"];

const DEMO_IDS: ReadonlyMap<string, DemoKey> = new Map(
  (Object.keys(DEMOS) as DemoKey[]).flatMap((key) =>
    LOCALES.map((locale) => {
      const card = demoCard(key, locale);
      return [characterIdFor(card.data.name, JSON.stringify(card)), key] as const;
    })
  )
);

/** The built-in character behind this id, if it is one. */
export const demoKeyOf = (characterId: string): DemoKey | undefined => DEMO_IDS.get(characterId);

/** True until the player rewrites what the card says about them. */
export const isAsShipped = (c: Pick<Character, "description">, key: DemoKey): boolean => LOCALES.some((l) => demoCard(key, l).data.description === c.description);
