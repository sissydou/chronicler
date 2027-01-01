import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useI18n } from "../lib/i18n";
import { InMemoryTransport } from "../lib/yantrikdb/memory-transport";
import type { YantrikClient, YantrikDBTransport, RecallResult } from "../lib/yantrikdb/client";
import type { CanonicalStatus } from "../lib/yantrikdb/types";
import type { Character } from "../lib/orchestrator/types";
import type { ConflictVerifier, ConflictCheck } from "../lib/orchestrator/verify-conflict";
import type { SkillFormer, FormedSkill } from "../lib/orchestrator/skill-former";
import type { DriftFormer } from "../lib/orchestrator/relationship-drift";
import {
  type PreferenceFormer,
  applyUserDisposition,
} from "../lib/orchestrator/preference-former";
import type { CoreTraitPromoter } from "../lib/skills/core-trait-promoter";
import { listCoreTraitsForCharacter } from "../lib/skills/core-trait-promotions";
import type { SelfModelGenerator } from "../lib/identity/self-model-generator";
import { applyEnactments, ensureEnactments, traitKey } from "../lib/identity/trait-enactment";
import { loadEnactments, saveEnactments } from "../lib/identity/enactment-store";
import { loadSelfModel, writeSelfModel } from "../lib/identity/self-model-substrate";
import type { SelfModel } from "../lib/identity/self-model-types";
import { aggregateIdentity, type InspectorIdentity } from "../lib/identity/aggregator";
import {
  type SkillOutcomeTracker,
  type SkillObservation,
  deriveState,
  decodeNote,
} from "../lib/orchestrator/skill-outcomes";
import type { SkillState } from "../lib/instrumentation/skill-transition-log";
import {
  clearSkillOverride,
  loadSkillOverrides,
  setSkillOverride,
} from "../lib/skills/overrides";
import type { InspectorMemory } from "../components/Inspector/MemoryInspector";
import type { InspectorSkill } from "../components/Inspector/SkillInspector";
import type { ThinkConflict, ThinkTrigger } from "../components/Inspector/ThinkPanel";
import type { InspectorPreference } from "../lib/preferences/types";
import {
  listPreferences,
  updatePreferenceState,
  writePreference,
} from "../lib/preferences/substrate";
import {
  loadCharacterPrefSettings,
  saveCharacterPrefSettings,
  type CharacterPrefSettings,
} from "../lib/preferences/store";
import type { Thread } from "../lib/threads/types";
import {
  type ThreadOverride,
  type ThreadStatus,
  clearThreadOverride,
  isHidden,
  loadThreadOverrides,
  setThreadOverride,
} from "../lib/threads/dismissals";
import { clusterArcs } from "../lib/arcs/cluster";
import type { Arc } from "../lib/arcs/types";
import {
  type ArcOverride,
  type ArcOverrideStatus,
  clearArcOverride,
  loadArcOverrides,
  setArcOverride,
} from "../lib/arcs/overrides";
import {
  buildProvider,
  filterVisibleConflicts,
  filterVisibleTriggers,
  inferTier,
} from "../lib/runtime/factory";
import { providerForRole, type ChroniclerConfig, type UserPersona } from "../lib/config";

export interface InspectorRuntimeRefs {
  transportRef: MutableRefObject<YantrikDBTransport>;
  clientRef: MutableRefObject<YantrikClient>;
  conflictVerifierRef: MutableRefObject<ConflictVerifier | null>;
  skillFormerRef: MutableRefObject<SkillFormer | null>;
  driftFormerRef: MutableRefObject<DriftFormer | null>;
  preferenceFormerRef: MutableRefObject<PreferenceFormer | null>;
  coreTraitPromoterRef: MutableRefObject<CoreTraitPromoter | null>;
  selfModelGeneratorRef: MutableRefObject<SelfModelGenerator | null>;
  skillTrackerRef: MutableRefObject<SkillOutcomeTracker | null>;
}

interface UseInspectorDomainArgs {
  config: ChroniclerConfig;
  characters: Character[];
  sessionId: string | null;
  currentSession: () => string | null;
  currentPersona: () => UserPersona;
  refs: InspectorRuntimeRefs;
  setBusyAction: (msg: string | null) => void;
  proactivelySpeakRef: MutableRefObject<(trigger: ThinkTrigger) => Promise<void>>;
}

export function useInspectorDomain({
  config,
  characters,
  sessionId,
  currentSession,
  currentPersona,
  refs,
  setBusyAction,
  proactivelySpeakRef,
}: UseInspectorDomainArgs) {
  const { t: tr } = useI18n();

  const [memories, setMemories] = useState<InspectorMemory[]>([]);
  const [triggers, setTriggers] = useState<ThinkTrigger[]>([]);
  const [conflicts, setConflicts] = useState<ThinkConflict[]>([]);
  const [runningThink, setRunningThink] = useState(false);

  const [inspectedSkills, setInspectedSkills] = useState<InspectorSkill[]>([]);
  const [formedSkillCount, setFormedSkillCount] = useState(0);
  const [inspectedPreferences, setInspectedPreferences] = useState<InspectorPreference[]>([]);
  const [preferenceStatus, setPreferenceStatus] = useState<string | null>(null);
  const [allThreads, setAllThreads] = useState<Thread[]>([]);
  const [formationRunning, setFormationRunning] = useState(false);
  const [inspectedIdentity, setInspectedIdentity] = useState<InspectorIdentity | null>(null);
  const [isSelfModelRegenerating, setIsSelfModelRegenerating] = useState(false);

  const [characterPrefSettingsVersion, setCharacterPrefSettingsVersion] = useState(0);
  const [threadOverridesVersion, setThreadOverridesVersion] = useState(0);
  const [arcOverridesVersion, setArcOverridesVersion] = useState(0);

  const metaCacheRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const selfModelByCharacterRef = useRef<Map<string, SelfModel>>(new Map());
  const skillStateRef = useRef<Map<string, SkillState>>(new Map());
  const promptedSkillsByTurnRef = useRef<Map<string, string[]>>(new Map());
  const lastWhyRetrievedRef = useRef<Map<string, string[]>>(new Map());
  const formedSkillsRef = useRef<FormedSkill[]>([]);
  const skillOverridesRef = useRef<Map<string, SkillState>>(new Map());
  const characterPrefSettingsRef = useRef<Map<string, CharacterPrefSettings>>(new Map());
  const identityNotesRef = useRef<Map<string, string>>(new Map());
  const threadOverridesRef = useRef<Map<string, ThreadOverride>>(new Map());
  const arcOverridesRef = useRef<Map<string, ArcOverride>>(new Map());

  const charactersRef = useRef(characters);
  charactersRef.current = characters;
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const inspectedSkillsRef = useRef(inspectedSkills);
  inspectedSkillsRef.current = inspectedSkills;
  const inspectedPreferencesRef = useRef(inspectedPreferences);
  inspectedPreferencesRef.current = inspectedPreferences;

  const resetForRebuild = useCallback(() => {
    skillStateRef.current = new Map();
    promptedSkillsByTurnRef.current = new Map();
    skillOverridesRef.current = loadSkillOverrides();
    threadOverridesRef.current = loadThreadOverrides();
    arcOverridesRef.current = loadArcOverrides();
  }, []);

  const getCharSettings = useCallback((character_id: string): CharacterPrefSettings => {
    let s = characterPrefSettingsRef.current.get(character_id);
    if (!s) {
      s = loadCharacterPrefSettings(character_id);
      characterPrefSettingsRef.current.set(character_id, s);
    }
    return s;
  }, []);

  const loadIdentityNotes = useCallback((characterId: string): string => {
    let cached = identityNotesRef.current.get(characterId);
    if (cached !== undefined) return cached;
    try {
      const raw = localStorage.getItem(`chronicler.identity_notes_v1.${characterId}`);
      cached = raw ?? "";
    } catch {
      cached = "";
    }
    identityNotesRef.current.set(characterId, cached);
    return cached;
  }, []);

  const derivePromptedPreferences = useCallback(
    (
      characterId: string
    ): { ordinary: string[]; private: string[]; limits: string[] } | undefined => {
      const active = inspectedPreferencesRef.current.filter(
        (p) => p.character_id === characterId && p.state === "active"
      );
      if (active.length === 0) return undefined;
      const buckets = {
        ordinary: [] as string[],
        private: [] as string[],
        limits: [] as string[],
      };
      for (const p of active) {
        const bucket =
          p.sensitivity === "limit" ? "limits" : (p.sensitivity as "ordinary" | "private");
        buckets[bucket].push(p.statement);
      }
      if (
        buckets.ordinary.length === 0 &&
        buckets.private.length === 0 &&
        buckets.limits.length === 0
      ) {
        return undefined;
      }
      return buckets;
    },
    []
  );

  const deriveCoreTraitsForCharacter = useCallback(
    (characterId: string, opts?: { enact?: boolean }): string[] | undefined => {
      const TOP_K = 7;
      const promotions = listCoreTraitsForCharacter(characterId);
      if (promotions.length === 0) return undefined;
      const skillsById = new Map(
        inspectedSkillsRef.current.map((s) => [s.skill_id, s.body])
      );
      const traits: string[] = [];
      for (const p of promotions) {
        const body = skillsById.get(p.skill_id);
        if (body && body.length > 0) traits.push(body);
        if (traits.length >= TOP_K) break;
      }
      if (traits.length === 0) return undefined;
      return opts?.enact ? applyEnactments(traits, loadEnactments()) : traits;
    },
    []
  );

  const deriveSelfModelForCharacter = useCallback((characterId: string): string | undefined => {
    const model = selfModelByCharacterRef.current.get(characterId);
    const body = model?.body?.trim();
    return body && body.length > 0 ? body : undefined;
  }, []);

  const recomputeIdentity = useCallback(
    (characterId: string, characterName: string): InspectorIdentity => {
      const disabled = new Set<string>();
      for (const [skill_id, state] of skillOverridesRef.current) {
        if (state === "suppressed" || state === "archived") disabled.add(skill_id);
      }
      return aggregateIdentity({
        character_id: characterId,
        character_name: characterName,
        self_model: selfModelByCharacterRef.current.get(characterId) ?? null,
        skills: inspectedSkillsRef.current,
        disabled_skill_ids: disabled,
      });
    },
    []
  );

  const enrichMemories = useCallback(
    async (
      items: InspectorMemory[]
    ): Promise<
      Array<{
        rid: string;
        metadata: Record<string, unknown>;
        certainty?: number;
        source?: string;
      }>
    > => {
      const client = refs.clientRef.current;
      const records = await Promise.all(
        items.map((m) => client.getMemory(m.rid).catch(() => null))
      );
      const out: Array<{
        rid: string;
        metadata: Record<string, unknown>;
        certainty?: number;
        source?: string;
      }> = [];
      for (const r of records) {
        if (!r) continue;
        out.push({
          rid: r.rid,
          metadata: r.metadata,
          certainty: r.certainty,
          source: r.source,
        });
      }
      return out;
    },
    [refs.clientRef]
  );

  const refreshMemories = useCallback(async () => {
    const whyMap = lastWhyRetrievedRef.current;
    if (refs.transportRef.current instanceof InMemoryTransport) {
      const all = refs.transportRef.current.all();
      const view: InspectorMemory[] = all.map((m) => ({
        rid: m.rid,
        text: m.text,
        tier: (m.metadata.tier as InspectorMemory["tier"]) ?? "heuristic",
        canonical_status: m.metadata
          .canonical_status as InspectorMemory["canonical_status"],
        certainty: m.certainty,
        importance: m.importance,
        source: m.source,
        namespace: m.namespace,
        created_at: m.created_at,
        why_retrieved: whyMap.get(m.rid),
      }));
      setMemories(view);
      return;
    }

    const chars = charactersRef.current;
    if (chars.length === 0) {
      setMemories([]);
      return;
    }
    const primary = chars[0];
    const client = refs.clientRef.current;
    const sid = sessionIdRef.current;
    try {
      const requests: Promise<
        Awaited<ReturnType<typeof client.listMemoriesInNamespace>>
      >[] = [];
      for (const c of chars) {
        requests.push(client.listMemoriesInNamespace(`character:${c.id}`, 200));
        requests.push(client.listMemoriesInNamespace(`lorebook:${c.id}`, 100));
      }
      if (primary.world_id) {
        requests.push(client.listMemoriesInNamespace(`world:${primary.world_id}`, 100));
      }
      if (sid) {
        requests.push(client.listMemoriesInNamespace(`session:${sid}`, 60));
      }
      const batches = await Promise.all(requests);
      const seen = new Set<string>();
      const view: InspectorMemory[] = [];
      for (const batch of batches) {
        for (const r of batch) {
          const rid = (r as { rid?: string }).rid;
          if (!rid || seen.has(rid)) continue;
          seen.add(rid);
          const cached = metaCacheRef.current.get(rid) ?? null;
          const meta =
            cached ?? ((r as { metadata?: Record<string, unknown> }).metadata ?? {});
          const ns = (r as { namespace?: string }).namespace ?? "";
          const importance = (r as { importance?: number }).importance ?? 0.5;
          const tier = inferTier(meta.tier as string | undefined, ns, importance);
          view.push({
            rid,
            text: (r as { text?: string }).text ?? "",
            tier,
            canonical_status:
              meta.canonical_status as InspectorMemory["canonical_status"],
            certainty: (r as { certainty?: number }).certainty ?? 0.5,
            importance,
            source: String((r as { source?: string }).source ?? meta.source ?? "user"),
            namespace: ns,
            why_retrieved: whyMap.get(rid),
          });
        }
      }
      const tierOrder: Record<string, number> = {
        canon: 0,
        heuristic: 1,
        reflex: 2,
      };
      const byTierThenImportance = (a: InspectorMemory, b: InspectorMemory) => {
        const t = (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9);
        if (t !== 0) return t;
        return (b.importance ?? 0) - (a.importance ?? 0);
      };
      view.sort(byTierThenImportance);
      setMemories(view);

      const missing = view
        .filter((m) => !metaCacheRef.current.has(m.rid))
        .slice(0, 80);
      if (missing.length > 0) {
        void enrichMemories(missing).then((enrichedAll) => {
          setMemories((prev) => {
            const byRid = new Map(enrichedAll.map((e) => [e.rid, e]));
            const merged = prev.map((m) => {
              const full = byRid.get(m.rid);
              if (!full) return m;
              metaCacheRef.current.set(m.rid, full.metadata);
              const realTier =
                (full.metadata.tier as InspectorMemory["tier"] | undefined) ?? m.tier;
              return {
                ...m,
                tier: realTier,
                canonical_status:
                  (full.metadata
                    .canonical_status as InspectorMemory["canonical_status"]) ??
                  m.canonical_status,
                certainty: full.certainty ?? m.certainty,
                source: full.source ?? m.source,
              };
            });
            merged.sort(byTierThenImportance);
            return merged;
          });
        });
      }
    } catch (err) {
      console.error("[chronicler] refreshMemories failed", err);
    }
  }, [enrichMemories, refs.clientRef, refs.transportRef]);

  const refreshSkills = useCallback(async (): Promise<void> => {
    const chars = charactersRef.current;
    if (chars.length === 0) {
      setInspectedSkills([]);
      return;
    }
    const client = refs.clientRef.current;
    const now = new Date();
    const out: InspectorSkill[] = [];
    for (const char of chars) {
      const list = await client
        .skillList({ applies_to: [char.id], limit: 100 })
        .catch(() => [] as Awaited<ReturnType<typeof client.skillList>>);
      for (const s of list) {
        const full = await client.skillGet(s.skill_id).catch(() => null);
        const outcomes = (full?.outcomes ?? []) as Array<{
          succeeded: boolean;
          note?: string;
          at: string;
        }>;
        const successes = outcomes.filter((o) => o.succeeded).length;
        const trackedOutcomes = outcomes.filter((o) => decodeNote(o.note));
        const derived = deriveState(trackedOutcomes, now, "candidate");
        const override = skillOverridesRef.current.get(s.skill_id);
        const finalState: SkillState = override ?? derived;
        skillStateRef.current.set(s.skill_id, derived);
        out.push({
          skill_id: s.skill_id,
          body: s.body,
          skill_type: s.skill_type,
          applies_to: s.applies_to,
          state: finalState,
          uses: outcomes.length,
          successes,
        });
      }
    }
    const order: Record<SkillState, number> = {
      core_trait: 0,
      active: 1,
      candidate: 2,
      suppressed: 3,
      archived: 4,
    };
    out.sort((a, b) => order[a.state] - order[b.state] || b.uses - a.uses);
    setInspectedSkills(out);
  }, [refs.clientRef]);

  const dismissFalsePositiveConflicts = useCallback(
    async (candidates: ThinkConflict[]): Promise<void> => {
      const client = refs.clientRef.current;
      const trivialNoise = candidates.filter(
        (c) => c.priority === "low" && c.conflict_type === "minor"
      );
      if (trivialNoise.length > 0) {
        await Promise.all(
          trivialNoise.map((c) =>
            client.conflictResolve(c.id, "dismiss").catch(() => undefined)
          )
        );
      }

      const verifier = refs.conflictVerifierRef.current;
      if (!verifier) return;
      const MAX_VERIFY_PER_REFRESH = 12;
      const nontrivial = candidates
        .filter(
          (c) =>
            !(c.priority === "low" && c.conflict_type === "minor") &&
            c.a?.text &&
            c.b?.text
        )
        .slice(0, MAX_VERIFY_PER_REFRESH);
      if (nontrivial.length === 0) return;
      const checks = await verifier
        .verifyBatch(nontrivial.map((c) => ({ id: c.id, a: c.a, b: c.b })))
        .catch(() => [] as ConflictCheck[]);
      const dismissals = checks.filter(
        (v) => v.verdict === "compatible" && v.confidence !== "low"
      );
      if (dismissals.length === 0) return;
      await Promise.all(
        dismissals.map((v) =>
          client.conflictResolve(v.conflict_id, "dismiss").catch(() => undefined)
        )
      );
    },
    [refs.clientRef, refs.conflictVerifierRef]
  );

  const updateConflictsWithVerification = useCallback(
    async (raw: ThinkConflict[]): Promise<void> => {
      const passing = filterVisibleConflicts(raw);
      const verifier = refs.conflictVerifierRef.current;
      if (!verifier) {
        setConflicts(passing);
        return;
      }
      setConflicts(passing);

      const checks: ConflictCheck[] = await verifier
        .verifyBatch(passing.map((c) => ({ id: c.id, a: c.a, b: c.b })))
        .catch(() => [] as ConflictCheck[]);

      const verdictById = new Map(checks.map((v) => [v.conflict_id, v]));
      const verified: ThinkConflict[] = passing
        .map((c) => {
          const v = verdictById.get(c.id);
          if (!v) return c;
          return {
            ...c,
            detection_reason: `${v.verdict}/${v.confidence} — ${v.explanation}`,
            conflict_type:
              v.verdict === "contradiction" ? "contradiction" : c.conflict_type,
            priority:
              v.verdict === "contradiction" && v.confidence === "high"
                ? "high"
                : v.verdict === "contradiction"
                ? "medium"
                : c.priority,
          };
        })
        .filter((c) => {
          const v = verdictById.get(c.id);
          if (!v) return c.priority === "high";
          return v.verdict === "contradiction" && v.confidence !== "low";
        });
      setConflicts(verified);
    },
    [refs.conflictVerifierRef]
  );

  const runSkillFormation = useCallback(
    async (namespaceArg: string, trigs: ThinkTrigger[]): Promise<void> => {
      const former = refs.skillFormerRef.current;
      if (!former) return;
      const characterId = namespaceArg.startsWith("character:")
        ? namespaceArg.slice("character:".length)
        : null;
      if (!characterId) return;
      const candidateKinds = new Set([
        "pattern",
        "lesson",
        "unresolved",
        "contradiction",
      ]);
      const candidates = trigs
        .filter((t) => candidateKinds.has(t.trigger_type))
        .map((t) => ({
          trigger_id: t.id,
          reason: t.reason,
          source_rids: t.source_rids,
          character_id: characterId,
          character_name: charactersRef.current.find((c) => c.id === characterId)?.name,
        }));
      if (candidates.length === 0) return;
      try {
        const formed = await former.formFromCandidates(candidates);
        if (formed.length > 0) {
          const seen = new Set(formedSkillsRef.current.map((s) => s.skill_id));
          const fresh = formed.filter((s) => !seen.has(s.skill_id));
          if (fresh.length > 0) {
            formedSkillsRef.current = [...formedSkillsRef.current, ...fresh];
            setFormedSkillCount(formedSkillsRef.current.length);
            void refreshSkills();
          }
        }
      } catch {
        // verifier failures are already swallowed inside the former
      }
    },
    [refreshSkills, refs.skillFormerRef]
  );

  const refreshThinkPanel = useCallback(
    async (ns: string) => {
      const client = refs.clientRef.current;
      try {
        const [trigs, confs] = await Promise.all([
          client.triggerPending(ns),
          client.conflictList(ns),
        ]);
        const redundant = trigs.filter((t) => t.trigger_type === "redundancy");
        const escalations = trigs.filter(
          (t) => t.trigger_type === "conflict_escalation"
        );
        const trivialCount = confs.filter(
          (c) => c.priority === "low" && c.conflict_type === "minor"
        ).length;

        if (redundant.length > 0 || escalations.length > 0 || trivialCount >= 5) {
          void (async () => {
            await Promise.all(
              redundant.map((t) => client.triggerAct(t.id).catch(() => undefined))
            );
            await dismissFalsePositiveConflicts(confs);
            if (escalations.length > 0) {
              await Promise.all(
                escalations.map((t) => client.triggerAct(t.id).catch(() => undefined))
              );
            }
            await client.think(ns).catch(() => undefined);
            const [freshTrigs, freshConfs] = await Promise.all([
              client.triggerPending(ns),
              client.conflictList(ns),
            ]);
            setTriggers(filterVisibleTriggers(freshTrigs));
            await updateConflictsWithVerification(freshConfs);
          })();
        }

        setTriggers(filterVisibleTriggers(trigs));
        await updateConflictsWithVerification(confs);
        void runSkillFormation(ns, trigs);
      } catch {
        // non-fatal
      }
    },
    [
      dismissFalsePositiveConflicts,
      refs.clientRef,
      runSkillFormation,
      updateConflictsWithVerification,
    ]
  );

  const onRunThink = useCallback(async () => {
    const chars = charactersRef.current;
    if (chars.length === 0 || runningThink) return;
    setRunningThink(true);
    try {
      const primary = chars[0];
      const ns = `character:${primary.id}`;
      await refs.clientRef.current.think(ns).catch(() => undefined);
      await refreshThinkPanel(ns);
      await refreshMemories();
    } finally {
      setRunningThink(false);
    }
  }, [refreshMemories, refreshThinkPanel, refs.clientRef, runningThink]);

  const onActTrigger = useCallback(
    async (id: string) => {
      const target = triggers.find((t) => t.id === id);
      const chars = charactersRef.current;
      if (!target || chars.length === 0) return;
      if (target.trigger_type === "redundancy") {
        await refs.clientRef.current.triggerAct(id).catch(() => undefined);
        const ns = `character:${chars[0].id}`;
        await refs.clientRef.current.think(ns).catch(() => undefined);
        await refreshThinkPanel(ns);
        await refreshMemories();
        return;
      }
      await proactivelySpeakRef.current(target);
      await refs.clientRef.current.triggerAct(id).catch(() => undefined);
      setTriggers((ts) => ts.filter((t) => t.id !== id));
    },
    [proactivelySpeakRef, refreshMemories, refreshThinkPanel, refs.clientRef, triggers]
  );

  const onDismissTrigger = useCallback(
    async (id: string) => {
      await refs.clientRef.current.triggerDismiss(id).catch(() => undefined);
      setTriggers((ts) => ts.filter((t) => t.id !== id));
    },
    [refs.clientRef]
  );

  const onResolveConflict = useCallback(
    async (id: string, strategy: "keep_a" | "keep_b" | "merge" | "dismiss") => {
      await refs.clientRef.current.conflictResolve(id, strategy).catch(() => undefined);
      setConflicts((cs) => cs.filter((c) => c.id !== id));
      await refreshMemories();
    },
    [refreshMemories, refs.clientRef]
  );

  const refreshPreferences = useCallback(async (): Promise<void> => {
    const chars = charactersRef.current;
    if (chars.length === 0) {
      setInspectedPreferences([]);
      return;
    }
    const client = refs.clientRef.current;
    const all: InspectorPreference[] = [];
    for (const char of chars) {
      const prefs = await listPreferences(client, char.id).catch(() => []);
      all.push(...prefs);
    }
    const sensOrder = { limit: 0, private: 1, ordinary: 2 } as const;
    all.sort((a, b) => {
      const s = (sensOrder[a.sensitivity] ?? 9) - (sensOrder[b.sensitivity] ?? 9);
      if (s !== 0) return s;
      return b.created_at.localeCompare(a.created_at);
    });
    setInspectedPreferences(all);
  }, [refs.clientRef]);

  const refreshThreads = useCallback(async (): Promise<void> => {
    const chars = charactersRef.current;
    if (chars.length === 0) {
      setAllThreads([]);
      return;
    }
    const client = refs.clientRef.current;
    try {
      const batches = await Promise.all(
        chars.flatMap((c) => [
          client.listThreads(`character:${c.id}`, "upcoming", { limit: 20 }),
          client.listThreads(`character:${c.id}`, "stale", { days: 14, limit: 20 }),
        ])
      );
      const seen = new Set<string>();
      const out: Thread[] = [];
      for (const batch of batches) {
        for (const t of batch) {
          if (seen.has(t.id)) continue;
          seen.add(t.id);
          out.push(t);
        }
      }
      const overrides = threadOverridesRef.current;
      out.sort((a, b) => {
        const ap = overrides.get(a.id)?.status === "pinned" ? 0 : 1;
        const bp = overrides.get(b.id)?.status === "pinned" ? 0 : 1;
        if (ap !== bp) return ap - bp;
        if (a.kind !== b.kind) return a.kind === "stale" ? -1 : 1;
        return (b.importance ?? 0) - (a.importance ?? 0);
      });
      setAllThreads(out);
    } catch {
      setAllThreads([]);
    }
  }, [refs.clientRef]);

  const runDriftFormation = useCallback(async (): Promise<void> => {
    const former = refs.driftFormerRef.current;
    const chars = charactersRef.current;
    if (!former || chars.length === 0) return;
    const client = refs.clientRef.current;
    try {
      const candidates = await Promise.all(
        chars.map(async (char) => {
          const recall = await client
            .recall({
              query: "recent interactions, relationship signals",
              namespace: `character:${char.id}`,
              speaker: char.id,
              tier: "canon",
              top_k: 20,
            })
            .catch(() => null);
          if (!recall || recall.results.length < 2) return null;
          return {
            character_id: char.id,
            character_name: char.name,
            target: "user",
            target_label: currentPersona().name,
            recent_memories: recall.results,
          };
        })
      );
      const real = candidates.filter((c): c is NonNullable<typeof c> => c !== null);
      if (real.length === 0) return;
      const formed = await former.formFromCandidates(real);
      if (formed.length > 0) {
        void refreshSkills();
      }
    } catch {
      // non-fatal
    }
  }, [currentPersona, refreshSkills, refs.clientRef, refs.driftFormerRef]);

  const runPreferenceFormation = useCallback(async (): Promise<void> => {
    const former = refs.preferenceFormerRef.current;
    const chars = charactersRef.current;
    if (!former) {
      const msg =
        tr("app.formationSkippedNoVerifierProviderConfigured") +
        tr("app.openSettingsAndAddAnExtraction");
      console.warn("[prefs] " + msg);
      setPreferenceStatus(msg);
      return;
    }
    if (chars.length === 0) {
      console.warn("[prefs] formation skipped — no character loaded");
      return;
    }
    for (const c of chars) former.invalidate(c.id);
    const statusParts: string[] = [];
    const client = refs.clientRef.current;
    const sid = sessionIdRef.current;
    for (const char of chars) {
      const settings = getCharSettings(char.id);
      const [charRows, sessionRows] = await Promise.all([
        client.listMemoriesInNamespace(`character:${char.id}`, 60).catch((e) => {
          console.warn("[prefs] character list failed", e);
          return [] as RecallResult[];
        }),
        sid
          ? client.listMemoriesInNamespace(`session:${sid}`, 60).catch((e) => {
              console.warn("[prefs] session list failed", e);
              return [] as RecallResult[];
            })
          : Promise.resolve([] as RecallResult[]),
      ]);
      const seen = new Set<string>();
      const merged: RecallResult[] = [];
      for (const r of charRows) {
        if (seen.has(r.rid)) continue;
        seen.add(r.rid);
        merged.push(r);
      }
      for (const r of sessionRows) {
        if (seen.has(r.rid)) continue;
        seen.add(r.rid);
        merged.push(r);
      }
      console.log(
        `[prefs] ${char.name}: char_ns=${charRows.length} session_ns=${sessionRows.length} merged=${merged.length}`
      );
      if (merged.length < 2) {
        const msg = tr("app.noMemories", { name: char.name });
        console.log(`[prefs] ${msg}`);
        statusParts.push(msg);
        continue;
      }
      try {
        const formed = await former.formFromCandidate(
          {
            character_id: char.id,
            character_name: char.name,
            session_id: sid ?? "no-session",
            recent_memories: merged,
          },
          settings
        );
        const visible = formed.filter(
          (f) => f.preference.interpretation_level !== "observation"
        ).length;
        console.log(
          `[prefs] ${char.name}: verifier formed ${formed.length} (${visible} visible, ${formed.length - visible} observations are hidden)`
        );
        if (formed.length === 0) {
          statusParts.push(
            tr("app.scanEmpty", { name: char.name, memories: merged.length })
          );
        } else if (visible === 0) {
          statusParts.push(
            tr("app.observationsOnly", {
              name: char.name,
              observations: formed.length,
              memories: merged.length,
            })
          );
        } else {
          statusParts.push(
            tr("app.newPreferences", { name: char.name, count: visible })
          );
        }
      } catch (e) {
        console.warn(`[prefs] ${char.name}: verifier threw`, e);
        statusParts.push(tr("app.verifierFailed", { name: char.name }));
      }
    }
    setPreferenceStatus(statusParts.join(" · "));
  }, [getCharSettings, refs.clientRef, refs.preferenceFormerRef, tr]);

  const runCoreTraitPromotion = useCallback(async (): Promise<void> => {
    const promoter = refs.coreTraitPromoterRef.current;
    const chars = charactersRef.current;
    if (!promoter || chars.length === 0) return;
    for (const char of chars) {
      try {
        const result = await promoter.run({
          character_id: char.id,
          character_name: char.name,
        });
        if (result.promoted.length > 0 || result.demoted.length > 0) {
          console.log(
            `[core-traits] ${char.name}: ${result.promoted.length} crystallized, ` +
              `${result.demoted.length} demoted, ${result.rejected.length} rejected ` +
              `(${result.skipped_quantitative} skipped by criteria)`
          );
        }
      } catch (e) {
        console.warn(`[core-traits] ${char.name} promotion failed`, e);
      }
    }
  }, [refs.coreTraitPromoterRef]);

  const runSelfModelFormation = useCallback(
    async (opts: { manualRefresh?: boolean } = {}): Promise<void> => {
      const generator = refs.selfModelGeneratorRef.current;
      const chars = charactersRef.current;
      if (!generator || chars.length === 0) return;
      const client = refs.clientRef.current;
      for (const char of chars) {
        try {
          const existing = await loadSelfModel(client, char.id);
          if (existing) selfModelByCharacterRef.current.set(char.id, existing);

          const coreTraits = listCoreTraitsForCharacter(char.id).map((p) => {
            const skill = inspectedSkillsRef.current.find(
              (s) => s.skill_id === p.skill_id
            );
            return {
              skill_id: p.skill_id,
              body: skill?.body ?? "",
              rank: p.promotion.rank,
            };
          });
          if (coreTraits.length === 0) continue;

          const inputs = {
            character_id: char.id,
            character_name: char.name,
            core_traits: coreTraits.filter((t) => t.body.length > 0),
            canon_excerpts: [] as string[],
            drift_summary: "",
            active_preferences: derivePromptedPreferences(char.id)?.ordinary ?? [],
          };

          const needs = await generator.needsRefresh(existing, inputs, {
            manualRefresh: opts.manualRefresh,
          });
          if (!needs) continue;

          const generated = await generator.generate(inputs);
          if (!generated) {
            console.warn(
              `[self-model] ${char.name}: generation returned null (LLM error or non-first-person output)`
            );
            continue;
          }
          await writeSelfModel(client, generated);
          selfModelByCharacterRef.current.set(char.id, generated);
          console.log(
            `[self-model] ${char.name}: generated ${generated.header.paragraph_count}-paragraph self-model`
          );
        } catch (e) {
          console.warn(`[self-model] ${char.name} formation failed`, e);
        }
      }
    },
    [derivePromptedPreferences, refs.clientRef, refs.selfModelGeneratorRef]
  );

  const onRunFormationNow = useCallback(async (): Promise<void> => {
    const chars = charactersRef.current;
    if (chars.length === 0 || formationRunning) return;
    setFormationRunning(true);
    setBusyAction(tr("app.lookingForPatternsInThisCharacters"));
    const client = refs.clientRef.current;
    const primary = chars[0];
    try {
      await client.think(`character:${primary.id}`).catch(() => undefined);
      await refreshThinkPanel(`character:${primary.id}`);
      await runDriftFormation();
      await runPreferenceFormation();
      await runCoreTraitPromotion();
      await refreshSkills();
      await runSelfModelFormation();
      await refreshPreferences();
    } finally {
      setFormationRunning(false);
      setBusyAction(null);
    }
  }, [
    formationRunning,
    refreshPreferences,
    refreshSkills,
    refreshThinkPanel,
    refs.clientRef,
    runCoreTraitPromotion,
    runDriftFormation,
    runPreferenceFormation,
    runSelfModelFormation,
    setBusyAction,
    tr,
  ]);

  const onSkillApprove = useCallback((skill_id: string): void => {
    skillOverridesRef.current = setSkillOverride(skill_id, "active");
    setInspectedSkills((ss) =>
      ss.map((s) => (s.skill_id === skill_id ? { ...s, state: "active" } : s))
    );
  }, []);

  const onSkillDisable = useCallback((skill_id: string): void => {
    skillOverridesRef.current = setSkillOverride(skill_id, "suppressed");
    setInspectedSkills((ss) =>
      ss.map((s) => (s.skill_id === skill_id ? { ...s, state: "suppressed" } : s))
    );
  }, []);

  const onSkillArchive = useCallback((skill_id: string): void => {
    skillOverridesRef.current = setSkillOverride(skill_id, "archived");
    setInspectedSkills((ss) =>
      ss.map((s) => (s.skill_id === skill_id ? { ...s, state: "archived" } : s))
    );
  }, []);

  const onSkillClearOverride = useCallback((skill_id: string): void => {
    skillOverridesRef.current = clearSkillOverride(skill_id);
    const derived = skillStateRef.current.get(skill_id) ?? "candidate";
    setInspectedSkills((ss) =>
      ss.map((s) => (s.skill_id === skill_id ? { ...s, state: derived } : s))
    );
  }, []);

  const onDisableCoreTrait = useCallback(
    (skill_id: string): void => {
      skillOverridesRef.current = setSkillOverride(skill_id, "suppressed");
      setInspectedIdentity((id) =>
        id ? recomputeIdentity(id.character_id, id.character_name) : id
      );
    },
    [recomputeIdentity]
  );

  const onEnableCoreTrait = useCallback(
    (skill_id: string): void => {
      skillOverridesRef.current = clearSkillOverride(skill_id);
      setInspectedIdentity((id) =>
        id ? recomputeIdentity(id.character_id, id.character_name) : id
      );
    },
    [recomputeIdentity]
  );

  const onRegenerateSelfModel = useCallback(async (): Promise<void> => {
    if (isSelfModelRegenerating) return;
    setIsSelfModelRegenerating(true);
    try {
      await runSelfModelFormation({ manualRefresh: true });
      const primary = charactersRef.current[0];
      if (primary) {
        setInspectedIdentity(recomputeIdentity(primary.id, primary.name));
      }
    } finally {
      setIsSelfModelRegenerating(false);
    }
  }, [isSelfModelRegenerating, recomputeIdentity, runSelfModelFormation]);

  const onThreadAction = useCallback(
    (id: string, status: ThreadStatus, untilIso?: string): void => {
      threadOverridesRef.current = setThreadOverride(id, status, { until: untilIso });
      setThreadOverridesVersion((v) => v + 1);
    },
    []
  );

  const onThreadClearOverride = useCallback((id: string): void => {
    threadOverridesRef.current = clearThreadOverride(id);
    setThreadOverridesVersion((v) => v + 1);
  }, []);

  const onArcAction = useCallback((id: string, status: ArcOverrideStatus): void => {
    arcOverridesRef.current = setArcOverride(id, status);
    setArcOverridesVersion((v) => v + 1);
  }, []);

  const onArcClearOverride = useCallback((id: string): void => {
    arcOverridesRef.current = clearArcOverride(id);
    setArcOverridesVersion((v) => v + 1);
  }, []);

  const onPreferenceKeep = useCallback(
    (pref: InspectorPreference): void => {
      const client = refs.clientRef.current;
      void applyUserDisposition(
        client,
        refs.preferenceFormerRef.current!,
        pref,
        "kept",
        pref.character_id
      ).then(() => refreshPreferences());
    },
    [refreshPreferences, refs.clientRef, refs.preferenceFormerRef]
  );

  const onPreferenceDismiss = useCallback(
    (pref: InspectorPreference): void => {
      const client = refs.clientRef.current;
      void applyUserDisposition(
        client,
        refs.preferenceFormerRef.current!,
        pref,
        "dismissed",
        pref.character_id
      ).then(() => refreshPreferences());
    },
    [refreshPreferences, refs.clientRef, refs.preferenceFormerRef]
  );

  const onPreferenceEdit = useCallback(
    async (pref: InspectorPreference, newStatement: string): Promise<void> => {
      const trimmed = newStatement.trim();
      if (!trimmed || trimmed === pref.statement) return;
      const client = refs.clientRef.current;
      await updatePreferenceState(client, pref.rid, "dismissed", {
        characterId: pref.character_id,
      });
      await writePreference(client, {
        ...pref,
        id: undefined as unknown as string,
        statement: trimmed,
        state: "active",
        created_at: new Date().toISOString(),
      });
      await refreshPreferences();
    },
    [refreshPreferences, refs.clientRef]
  );

  const onIdentityNotesChange = useCallback((characterId: string, notes: string): void => {
    identityNotesRef.current.set(characterId, notes);
    try {
      localStorage.setItem(`chronicler.identity_notes_v1.${characterId}`, notes);
    } catch {
      /* skip */
    }
  }, []);

  const onCharacterPrefSettingsChange = useCallback(
    (characterId: string, next: CharacterPrefSettings): void => {
      characterPrefSettingsRef.current.set(characterId, next);
      saveCharacterPrefSettings(characterId, next);
      setCharacterPrefSettingsVersion((v) => v + 1);
    },
    []
  );

  const onForget = useCallback(
    async (rid: string) => {
      await refs.clientRef.current.forget(rid);
      void refreshMemories();
    },
    [refreshMemories, refs.clientRef]
  );

  const onPromote = useCallback(
    async (rid: string) => {
      await refs.clientRef.current.promoteToCanon(rid, "user_pin");
      void refreshMemories();
    },
    [refreshMemories, refs.clientRef]
  );

  const onDemote = useCallback(
    async (rid: string) => {
      await refs.clientRef.current.demoteToHeuristic(rid, "user_demote");
      void refreshMemories();
    },
    [refreshMemories, refs.clientRef]
  );

  const onRetcon = useCallback(
    async (rid: string, status: CanonicalStatus) => {
      await refs.clientRef.current.setCanonicalStatus(rid, status);
      void refreshMemories();
    },
    [refreshMemories, refs.clientRef]
  );

  const scoreSkillsForTurn = useCallback(
    async (
      turnId: string,
      turnIdx: number,
      obs: Omit<SkillObservation, "surfaced_at_turn">
    ): Promise<void> => {
      const tracker = refs.skillTrackerRef.current;
      const skills = promptedSkillsByTurnRef.current.get(turnId);
      const sid = sessionIdRef.current;
      if (!tracker || !skills || skills.length === 0 || !sid || turnIdx < 0) return;
      const full: SkillObservation = { ...obs, surfaced_at_turn: turnIdx };
      for (const skill_id of skills) {
        try {
          const res = await tracker.record(skill_id, sid, full, {
            currentState: skillStateRef.current.get(skill_id) ?? "candidate",
          });
          skillStateRef.current.set(skill_id, res.state_after);
        } catch {
          // tracker swallows substrate errors
        }
      }
    },
    [refs.skillTrackerRef]
  );

  // Refresh the inspector whenever the character roster or session changes.
  const characterIdsKey = characters.map((c) => c.id).join(",");
  useEffect(() => {
    if (characters.length === 0) {
      setInspectedIdentity(null);
      return;
    }
    void refreshMemories();
    void refreshSkills();
    void refreshPreferences();
    void refreshThreads();
    void refreshThinkPanel(`character:${characters[0].id}`);
    setInspectedIdentity(recomputeIdentity(characters[0].id, characters[0].name));
    void runDriftFormation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterIdsKey, sessionId]);

  // Trait enactment background generation (optional setting).
  const enactRunning = useRef(false);
  const enactCancelled = useRef(false);
  useEffect(() => {
    enactCancelled.current = false;
    return () => {
      enactCancelled.current = true;
    };
  }, []);

  useEffect(() => {
    if (config.enact_traits !== true || enactRunning.current) return;
    const bp = providerForRole(config, "background");
    if (!bp || bp.kind === "mock") return;
    const jobs = characters
      .map((c) => ({ name: c.name, traits: deriveCoreTraitsForCharacter(c.id) ?? [] }))
      .filter((j) => j.traits.length > 0);
    if (jobs.length === 0) return;
    let cache = loadEnactments();
    if (jobs.every((j) => j.traits.every((t) => traitKey(t) in cache))) return;
    enactRunning.current = true;
    const provider = buildProvider({ ...bp, disable_thinking: true }, currentSession);
    void (async () => {
      try {
        for (const j of jobs) {
          const r = await ensureEnactments(provider, bp.model, j.name, j.traits, cache, {
            get cancelled() {
              return enactCancelled.current;
            },
          });
          cache = r.cache;
          if (r.added > 0) saveEnactments(cache);
        }
      } finally {
        enactRunning.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.enact_traits, inspectedSkills, characters]);

  const visibleThreads = useMemo(() => {
    const overrides = threadOverridesRef.current;
    return allThreads.filter((t) => {
      const o = overrides.get(t.id);
      if (o?.status === "pinned") return true;
      return !isHidden(o);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allThreads, threadOverridesVersion]);

  const arcs = useMemo<Arc[]>(() => {
    const canonOnly = memories.filter((m) => m.tier === "canon");
    return clusterArcs(
      canonOnly.map((m) => ({
        rid: m.rid,
        text: m.text,
        importance: m.importance,
        touched_at: m.created_at ?? new Date().toISOString(),
        entities: undefined,
      }))
    );
  }, [memories]);

  const arcVisibleCount = useMemo(() => {
    const overrides = arcOverridesRef.current;
    return arcs.filter((a) => overrides.get(a.id)?.status !== "archived").length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arcs, arcOverridesVersion]);

  const identityCoreTraitCount = inspectedIdentity?.core_traits.length ?? 0;

  return {
    memories,
    triggers,
    setTriggers,
    conflicts,
    runningThink,
    inspectedSkills,
    formedSkillCount,
    inspectedPreferences,
    preferenceStatus,
    allThreads,
    visibleThreads,
    arcs,
    arcVisibleCount,
    formationRunning,
    inspectedIdentity,
    identityCoreTraitCount,
    isSelfModelRegenerating,
    characterPrefSettingsVersion,
    skillStateRef,
    skillOverridesRef,
    promptedSkillsByTurnRef,
    lastWhyRetrievedRef,
    threadOverridesRef,
    arcOverridesRef,
    resetForRebuild,
    getCharSettings,
    loadIdentityNotes,
    derivePromptedPreferences,
    deriveCoreTraitsForCharacter,
    deriveSelfModelForCharacter,
    refreshMemories,
    refreshSkills,
    refreshPreferences,
    refreshThreads,
    refreshThinkPanel,
    onRunThink,
    onActTrigger,
    onDismissTrigger,
    onResolveConflict,
    onRunFormationNow,
    onSkillApprove,
    onSkillDisable,
    onSkillArchive,
    onSkillClearOverride,
    onDisableCoreTrait,
    onEnableCoreTrait,
    onRegenerateSelfModel,
    onThreadAction,
    onThreadClearOverride,
    onArcAction,
    onArcClearOverride,
    onPreferenceKeep,
    onPreferenceDismiss,
    onPreferenceEdit,
    onIdentityNotesChange,
    onCharacterPrefSettingsChange,
    onForget,
    onPromote,
    onDemote,
    onRetcon,
    scoreSkillsForTurn,
  };
}
