import { useI18n, type MessageKey } from "../../lib/i18n";
import type { Character } from "../../lib/orchestrator/types";
import type { SessionMeta } from "../../lib/session/store";
import { demoKeyOf } from "../../lib/art/cast";
import { demoCard, DEMOS, type DemoKey } from "../../lib/cards/demos";
import type { InspectorMemory } from "../../lib/memory/inspect";
import { isStoryCharacter } from "../../lib/story/factory";

/** Short words for a character: one line about them, their tags. */
export function useDescribe() {
  const { t } = useI18n();
  const demoLine = (key: DemoKey) => t(`cast.${key}` as MessageKey);
  const demoTag = (key: DemoKey) => t(`cast.tag.${DEMOS[key].category}` as MessageKey);
  return {
    /** Where something they remember comes from. */
    memoryFrom(m: InspectorMemory): string {
      if (m.canonical_status && m.canonical_status !== "canon") return t("memory.from.past");
      if (m.namespace?.startsWith("lorebook:")) return t("memory.from.lore");
      if (/card|import/i.test(m.source)) return t("memory.from.card");
      return m.tier === "reflex" ? t("memory.from.scene") : m.tier === "canon" ? t("memory.from.sure") : t("memory.from.guess");
    },
    demoLine,
    demoTag,
    line(c: Character): string {
      const demo = demoKeyOf(c.id);
      // Until the player rewrites it, a built-in character has a shorter line.
      if (demo && ["en", "zh-CN"].some((l) => demoCard(demo, l).data.description === c.description)) return demoLine(demo);
      if (isStoryCharacter(c)) return t("start.storyBlurb");
      const first = (c.description ?? c.personality ?? "").trim().match(/^[^\n。！？!?]*?(?:[。！？!?]|\.(?=\s|$)|\n|$)/)?.[0]?.trim() ?? "";
      return first.replace(/[。.]$/, "");
    },
    tags(c: Character): string[] {
      const demo = demoKeyOf(c.id);
      if (isStoryCharacter(c)) return [t("cast.tag.story")];
      const own = (c.tags ?? []).map((x) => x.trim()).filter(Boolean);
      return own.length === 0 && demo ? [demoTag(demo)] : own;
    },
  };
}

export const savesWith = (sessions: readonly SessionMeta[], characterId: string): SessionMeta[] =>
  sessions.filter((s) => s.character_ids.includes(characterId)).sort((a, b) => b.last_at.localeCompare(a.last_at));

/** A line of chat without its *action* marks, for previews. */
export const plainLine = (text: string): string => text.replace(/\(\([\s\S]*?(\)\)|$)/g, "").replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim();
