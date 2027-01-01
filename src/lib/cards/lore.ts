// A lorebook as the pages edit it: entries of one character or one world, kept
// in memory under `lorebook:<owner id>`.

import { rememberAsCanon } from "../memory/policy";
import type { LorebookEntryMeta } from "../memory/types";
import type { YantrikClient } from "../yantrikdb/client";

export interface LoreRow {
  /** Null until the entry has been stored. */
  rid: string | null;
  text: string;
  meta: LorebookEntryMeta;
}

export const blankLore = (): LoreRow => ({
  rid: null,
  text: "",
  meta: { keys: [], secondary_keys: [], selective: false, constant: false, position: "after_char", insertion_order: 100, case_sensitive: false, enabled: true, name: "" },
});

/** Keywords as typed, with either kind of comma. */
export const splitKeys = (typed: string): string[] => typed.split(/[,，、]/).map((k) => k.trim()).filter(Boolean);

export async function loadLore(client: YantrikClient, ownerId: string): Promise<LoreRow[]> {
  const list = await client.listMemoriesInNamespace(`lorebook:${ownerId}`, 500);
  // The list is a summary; the entry's settings come with the full record.
  const full = await Promise.all(list.map((m) => client.getMemory(m.rid)));
  return full
    .flatMap((r): LoreRow[] => {
      const meta = r?.metadata?.lorebook_entry as LorebookEntryMeta | undefined;
      return r && meta ? [{ rid: r.rid, text: r.text, meta: { ...meta } }] : [];
    })
    .sort((a, b) => a.meta.insertion_order - b.meta.insertion_order);
}

/** Stores the difference between what was loaded and what is wanted now.
 *  Throws if the memory backend refuses, so the page can say so. */
export async function saveLore(client: YantrikClient, ownerId: string, before: readonly LoreRow[], after: readonly LoreRow[]): Promise<void> {
  const kept = new Set(after.map((r) => r.rid));
  for (const r of before) if (r.rid && !kept.has(r.rid)) await client.forget(r.rid);
  for (const r of after) {
    if (!r.rid) continue;
    const old = before.find((b) => b.rid === r.rid);
    if (!old) continue;
    if (JSON.stringify(old.meta) !== JSON.stringify(r.meta)) await client.updateMemoryMetadata(r.rid, { lorebook_entry: r.meta });
    if (old.text !== r.text) await client.correct(r.rid, r.text);
  }
  const added = after.filter((r) => !r.rid && r.text.trim());
  if (added.length === 0) return;
  await client.rememberBatch(
    added.map((r) => ({
      ...rememberAsCanon(r.text.trim(), "lorebook-edit", { character_id: ownerId, visible_to: ["*"], lorebook_entry: r.meta }),
      namespace: `lorebook:${ownerId}`,
    }))
  );
}
