import type { RecallQuery, RecallResponse, RecallResult, RememberInput } from "./types";

export interface Skill {
  skill_id: string;
  body: string;
  skill_type: string;
  applies_to: string[];
}

export interface SurfacedSkill extends Skill {
  score?: number;
  success_rate?: number;
  uses?: number;
}

/** Turn reads are already filtered by speaker, tier and canonical status.
 *  Adapters normalize any wire envelopes before returning to the caller. */
export interface MemoryReader {
  recall(query: RecallQuery): Promise<RecallResponse>;
  upcomingTriggers(namespace: string): Promise<string[]>;
  pendingConflictCount(namespace: string): Promise<number>;
  skillSurface(
    query: string,
    opts?: { applies_to?: string[]; top_k?: number }
  ): Promise<SurfacedSkill[]>;
}

/** Only the actions needed during a turn. No connection, admin or plugin API. */
export interface MemoryService extends MemoryReader {
  rememberBatch(inputs: RememberInput[], opts?: { operation_id?: string }): Promise<string[]>;
  updateImportance(rid: string, importance: number): Promise<void>;
  updateMemoryMetadata(rid: string, patch: Record<string, unknown>): Promise<void>;
  promoteToCanon(rid: string, reason?: string): Promise<void>;
}

/** Background tasks need different capabilities than a chat turn. */
export interface MemoryStore {
  remember(input: RememberInput): Promise<{ rid: string }>;
  listMemoriesInNamespace(namespace: string, limit?: number): Promise<RecallResult[]>;
  forget(rid: string): Promise<void>;
}

export interface SkillStore {
  skillDefine(opts: Skill & {
    skill_type: "procedure" | "reference" | "lesson" | "pattern" | "rule";
    triggers?: string[];
    on_conflict?: "reject" | "replace";
    version?: string;
    supersedes?: string;
  }): Promise<unknown>;
  skillOutcome(id: string, succeeded: boolean, note?: string): Promise<void>;
  skillGet(id: string): Promise<(Skill & {
    outcomes?: Array<{ succeeded: boolean; note?: string; at?: string }>;
  }) | null>;
  skillList(opts?: { applies_to?: string[]; skill_type?: string; limit?: number }): Promise<Skill[]>;
}
