// Fetch tiered memories, triggers, conflicts, skills and opted-in resources
// concurrently. The memory adapter handles backend-specific response formats.

import { splitOoc } from "./ooc";
import type { MemoryReader, SurfacedSkill } from "../memory/service";
import type { RecallResult } from "../memory/types";
import { ns } from "../memory/types";
import type { TurnRequest } from "./types";

export type { SurfacedSkill } from "../memory/service";

export interface RetrievalResult {
  canon: RecallResult[];
  scene: RecallResult[];
  heuristic: RecallResult[];
  graph: RecallResult[];
  temporal_triggers: string[];
  pending_conflicts: number;
  /** Skills surfaced from skill_substrate ranked by relevance. State
   *  filtering (suppressed/archived hidden) happens in compose so the
   *  pipeline stays I/O-only. */
  surfaced_skills: SurfacedSkill[];
  latency_ms: number;
}

export interface RetrievalOpts {
  /** Opted-in MCP resources for this character (qualified
   *  "serverId::uri" form). When set, their contents fetch in parallel
   *  with memory recalls and merge into canon-equivalent retrieval. */
  mcpEnabledResources?: string[];
  /** MCP server registry — required when mcpEnabledResources is set. */
  mcpRegistry?: import("../mcp/registry").McpServerRegistry;
  /** Recent chat turns, oldest first. Used to give short replies ("ok",
   *  "yes, go on") enough context to retrieve something relevant. */
  recentTurns?: import("./types").ChatTurn[];
}

/** Below this many characters a message is anaphoric ("ok", "why?", "go on")
 *  and carries no signal of its own. Anything longer is a real question and
 *  is used as-is: prepending prior turns to it dilutes what was asked. */
const SHORT_QUERY_CHARS = 18;
const CONTEXT_CHARS = 240;

/** Build the recall query for a turn. A substantive user message is used
 *  as-is. A very short one retrieves noise on its own, so it is anchored to
 *  the most recent assistant turn — what the message is replying to. */
export function buildRecallQuery(
  userMessage: string,
  recentTurns: import("./types").ChatTurn[] = []
): string {
  const msg = userMessage.trim();
  if (msg.length >= SHORT_QUERY_CHARS) return msg;
  for (let i = recentTurns.length - 1; i >= 0; i--) {
    const t = recentTurns[i];
    if (t.role !== "assistant" || t.content.trim() === msg) continue;
    const ctx = t.content.trim().slice(0, CONTEXT_CHARS);
    return msg ? `${ctx}\n${msg}` : ctx;
  }
  return msg;
}

/** Retrieve everything the orchestrator needs for a given turn. Recall is
 *  filtered by the `speaker` so a character can only see memories whose
 *  visible_to includes them (or is "*"). See scene.ts for the ACL model. */
export async function retrieveForTurn(
  client: MemoryReader,
  req: TurnRequest,
  opts: RetrievalOpts = {}
): Promise<RetrievalResult> {
  const t0 = performance.now();
  // Directives steer the story; they are not what the reply is about, so
  // they never drive recall.
  const spokenMessage = splitOoc(req.user_message?.content ?? "").spoken;
  const query = buildRecallQuery(spokenMessage, opts.recentTurns);
  // When a CHARACTER is the speaker (it's their turn), retrieval must be
  // scoped to what that character can see. When the USER is the speaker,
  // we use the character-being-replied-to as the visibility subject (the
  // user sees everything their characters see via the inspector anyway).
  const visibilitySubject =
    req.speaker === "user" ? req.character.id : req.speaker;
  const speaker = visibilitySubject;
  const charNs = ns.character(req.character.id);
  // Union the character's legacy single-world field with the new
  // world_ids[] array — characters can belong to multiple worlds and
  // every world's namespace contributes canon recalls.
  const worldIds = new Set<string>();
  if (req.character.world_id) worldIds.add(req.character.world_id);
  for (const w of req.character.world_ids ?? []) worldIds.add(w);
  const sessionNs = ns.session(req.session_id);

  // Fan out per-world canon recalls in parallel with the main calls.
  const worldRecallPromise = Promise.all(
    [...worldIds].map((wid) =>
      client.recall({
        query,
        namespace: ns.world(wid),
        speaker,
        tier: "canon",
        top_k: 8,
        expand_entities: true,
      })
    )
  );

  // MCP resource fetch — third-party servers exposing URI-addressable
  // canon content (lore databases, sourcebook scrapers, etc). Fetched
  // in parallel with memory recalls; merges into canon-equivalent
  // retrieval. Empty when no resources are opted in.
  const mcpResourcesPromise =
    opts.mcpEnabledResources && opts.mcpEnabledResources.length > 0 && opts.mcpRegistry
      ? import("../mcp/resource-fetcher").then((m) =>
          m.fetchOptedInResources(opts.mcpRegistry!, opts.mcpEnabledResources!)
        )
      : Promise.resolve([]);

  const [canonChar, worldRecalls, mcpResources, scene, heuristic, triggers, conflicts, skills] =
    await Promise.all([
      // Canon memories for active character
      client.recall({
        query,
        namespace: charNs,
        speaker,
        tier: "canon",
        top_k: 12,
        expand_entities: true,
      }),
      worldRecallPromise,
      mcpResourcesPromise,
      // Recent scene state (reflex tier, session-scoped)
      client.recall({
        query: query || "recent scene",
        namespace: sessionNs,
        speaker,
        tier: ["reflex", "heuristic"],
        top_k: 10,
      }),
      // Heuristic candidates for character
      client.recall({
        query,
        namespace: charNs,
        speaker,
        tier: "heuristic",
        top_k: 8,
      }),
      client.upcomingTriggers(charNs).catch(() => []),
      client.pendingConflictCount(charNs).catch(() => 0),
      // Surfaced skills — query is the raw user message (never the anchored
      // recall query: a skill fires on what was just said), scoped to the
      // active character. Returns top 10; compose filters by derived state.
      client.skillSurface(spokenMessage || "current scene", {
        applies_to: [req.character.id],
        top_k: 10,
      }),
    ]);

  const t1 = performance.now();

  return {
    canon: mergeRankByScore([
      canonChar.results,
      ...worldRecalls.map((w) => w.results),
      mcpResources,
    ]),
    scene: scene.results,
    heuristic: heuristic.results,
    graph: [], // filled later by graph.depth from current turn entities (Phase 2)
    temporal_triggers: triggers,
    pending_conflicts: conflicts,
    surfaced_skills: skills,
    latency_ms: Math.round(t1 - t0),
  };
}

function mergeRankByScore(batches: RecallResult[][]): RecallResult[] {
  const seen = new Set<string>();
  const flat: RecallResult[] = [];
  for (const batch of batches) {
    for (const r of batch) {
      if (!seen.has(r.rid)) {
        seen.add(r.rid);
        flat.push(r);
      }
    }
  }
  return flat.sort((a, b) => b.score - a.score);
}
