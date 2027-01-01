// What the pages show about memories.

import type { CanonicalStatus, Tier } from "./types";

export interface InspectorMemory {
  rid: string;
  text: string;
  tier: Tier;
  canonical_status?: CanonicalStatus;
  certainty: number;
  importance: number;
  source: string;
  created_at?: string;
  namespace?: string;
  source_turn_id?: string;
  /** Why it came up in the latest reply ("entity:Mara", "query_match:0.84"),
   *  most telling first. Absent when it didn't. */
  why_retrieved?: string[];
}

/** Something the memory service thinks the character should bring up. */
export interface ThinkTrigger {
  id: string;
  trigger_type: string;
  urgency: number;
  reason: string;
  suggested_action?: string;
  source_rids?: string[];
}

/** Two memories that can't both be true. */
export interface ThinkConflict {
  id: string;
  conflict_type: string;
  priority: string;
  entity?: string;
  detection_reason?: string;
  a?: { rid: string; text: string };
  b?: { rid: string; text: string };
}
