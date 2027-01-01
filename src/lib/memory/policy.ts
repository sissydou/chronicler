import type {
  ChroniclerMetadata,
  RememberInput,
} from "./types";
import { TIER_DEFAULTS } from "./types";

/** Build a session-scoped short-lived memory. */
export function rememberAsReflex(
  text: string,
  sessionId: string,
  extra: Partial<ChroniclerMetadata> = {},
): RememberInput {
  return {
    text,
    importance: TIER_DEFAULTS.reflex.importance,
    certainty: TIER_DEFAULTS.reflex.certainty,
    source: TIER_DEFAULTS.reflex.source,
    namespace: `session:${sessionId}`,
    metadata: {
      tier: "reflex",
      canonical_status: "canon",
      visible_to: extra.visible_to ?? ["*"],
      session_id: sessionId,
      ...extra,
    },
  };
}

/** Build a character-scoped candidate memory. */
export function rememberAsHeuristic(
  text: string,
  sessionId: string,
  extra: Partial<ChroniclerMetadata> = {},
): RememberInput {
  return {
    text,
    importance: TIER_DEFAULTS.heuristic.importance,
    certainty: TIER_DEFAULTS.heuristic.certainty,
    source: TIER_DEFAULTS.heuristic.source,
    namespace: extra.character_id
      ? `character:${extra.character_id}`
      : `session:${sessionId}`,
    metadata: {
      tier: "heuristic",
      canonical_status: "canon",
      visible_to: extra.visible_to ?? ["*"],
      session_id: sessionId,
      reinforcement_count: 0,
      first_reinforced_in_session: sessionId,
      ...extra,
    },
  };
}

/** Build a durable fact, preferring character then world scope. */
export function rememberAsCanon(
  text: string,
  sessionId: string,
  extra: Partial<ChroniclerMetadata> = {},
): RememberInput {
  return {
    text,
    importance: TIER_DEFAULTS.canon.importance,
    certainty: TIER_DEFAULTS.canon.certainty,
    source: TIER_DEFAULTS.canon.source,
    namespace: extra.character_id
      ? `character:${extra.character_id}`
      : extra.world_id
        ? `world:${extra.world_id}`
        : `session:${sessionId}`,
    metadata: {
      tier: "canon",
      canonical_status: "canon",
      visible_to: extra.visible_to ?? ["*"],
      session_id: sessionId,
      promotion_history: [
        {
          at: new Date().toISOString(),
          from_tier: "canon",
          to_tier: "canon",
          reason: "imported_seed",
        },
      ],
      ...extra,
    },
  };
}
