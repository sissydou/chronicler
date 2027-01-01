// What a character has picked up so far, as the pages show it.

import type { SkillState } from "../instrumentation/skill-transition-log";
import { decodeNote, deriveState } from "../orchestrator/skill-outcomes";
import type { YantrikClient } from "../yantrikdb/client";

export interface InspectorSkill {
  skill_id: string;
  body: string;
  skill_type: string;
  applies_to: string[];
  state: SkillState;
  uses: number;
  successes: number;
  /** Switched on or off by hand, so its own record doesn't decide. */
  manual?: boolean;
}

const ORDER: Record<SkillState, number> = { core_trait: 0, active: 1, candidate: 2, suppressed: 3, archived: 4 };

export const sortSkills = (skills: readonly InspectorSkill[]): InspectorSkill[] => [...skills].sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.uses - a.uses);

/** `onDerived` is told what each skill's own record says, before the player's
 *  override is applied. */
export async function loadCharacterSkills(
  client: YantrikClient,
  characterId: string,
  overrides: ReadonlyMap<string, SkillState>,
  onDerived?: (skillId: string, state: SkillState) => void
): Promise<InspectorSkill[]> {
  const list = await client.skillList({ applies_to: [characterId], limit: 100 }).catch(() => []);
  const now = new Date();
  const out: InspectorSkill[] = [];
  for (const s of list) {
    const full = await client.skillGet(s.skill_id).catch(() => null);
    const outcomes = (full?.outcomes ?? []) as Array<{ succeeded: boolean; note?: string; at: string }>;
    const derived = deriveState(outcomes.filter((o) => decodeNote(o.note)), now, "candidate");
    onDerived?.(s.skill_id, derived);
    out.push({
      skill_id: s.skill_id,
      body: s.body,
      skill_type: s.skill_type,
      applies_to: s.applies_to,
      state: overrides.get(s.skill_id) ?? derived,
      manual: overrides.has(s.skill_id),
      uses: outcomes.length,
      successes: outcomes.filter((o) => o.succeeded).length,
    });
  }
  return out;
}
