import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { limit, setLimitOverrides } from "../lib/limits";
import { useKeyboardShortcuts } from "../lib/ui/keyboard";
import { Orchestrator } from "../lib/orchestrator";
import type {
  Character,
  ChatTurn,
  PromptCapture,
  TurnAttachment,
} from "../lib/orchestrator/types";
import { VisionDescriber } from "../lib/vision/describe";
import { prepareImage } from "../lib/vision/prepare";
import { putImage } from "../lib/vision/attachments";
import type { DescribeUi } from "../lib/vision/types";
import { useRoute } from "../lib/ui/use-route";
import type { View } from "../lib/ui/route";
import { useAsk } from "../components/ui/Dialog";
import { characterIdFor } from "../lib/cards/decompose";
import { createCharacter, updateCharacter, type ParsedCard } from "../lib/cards/character";
import { fillNames } from "../lib/cards/names";
import { loadLore, saveLore } from "../lib/cards/lore";
import { parseSuggestions } from "../lib/art/suggestions";
import { shrinkPicture } from "../lib/art/image";
import { removeArt, worldKey } from "../lib/art/store";
import { YantrikClient, type YantrikDBTransport } from "../lib/yantrikdb/client";
import { InMemoryTransport } from "../lib/yantrikdb/memory-transport";
import { McpTransport } from "../lib/yantrikdb/mcp-transport";
import type { LlmProvider, SamplingOptions } from "../lib/providers";
import { MockProvider } from "../lib/providers/mock";
import { RegexExtractor, type Extractor } from "../lib/orchestrator/extract";
import type { ConflictVerifier } from "../lib/orchestrator/verify-conflict";
import type { SkillFormer } from "../lib/orchestrator/skill-former";
import type { DriftFormer } from "../lib/orchestrator/relationship-drift";
import type { PreferenceFormer } from "../lib/orchestrator/preference-former";
import type { CoreTraitVerifier } from "../lib/skills/core-trait-verifier";
import type { CoreTraitPromoter } from "../lib/skills/core-trait-promoter";
import type { SelfModelGenerator } from "../lib/identity/self-model-generator";
import type { SkillOutcomeTracker } from "../lib/orchestrator/skill-outcomes";
import { McpServerRegistry } from "../lib/mcp/registry";
import { loadCharacterGating, resolveAllowedTools } from "../lib/mcp/character-gating";
import {
  loadCharacterResourceOptIn,
  resolveEnabledResources,
} from "../lib/mcp/resource-opt-in";
import { parseSlash, executeSlash } from "../lib/slash/commands";
import {
  DEFAULT_INTENSITY_ID,
  INTENSITIES,
  type IntensityId,
} from "../lib/intensity/registry";
import {
  clearIntensitySnippet,
  loadIntensitySnippets,
  saveIntensitySnippet,
} from "../lib/intensity/store";
import {
  markWizardDismissed,
  shouldShowWizard,
} from "../lib/ui/wizard";
import {
  type World,
  deleteWorld as storeDeleteWorld,
  listWorlds,
  newWorldId,
  saveWorld,
} from "../lib/worlds/store";
import { buildStoryCharacter } from "../lib/story/factory";
import { demoCard, type DemoKey } from "../lib/cards/demos";
import {
  DEFAULT_PRESET_ID,
  PRESETS,
  resolvePreset,
  type PresetId,
} from "../lib/sampling/presets";
import { startSession } from "../lib/session/lifecycle";
import { generateRecap } from "../lib/recap/generator";
import { hasStoryHistory } from "../lib/recap/history";
import type { SceneTracker } from "../lib/scene/tracker";
import { emptySceneState, renderSceneStatus, type SceneState } from "../lib/scene/state";
import { loadScene, saveScene, clearScene } from "../lib/scene/store";
import { getSyncEngine } from "../lib/storage/sync";
import { type ChapterWriter, stepChronicle } from "../lib/story/chronicler";
import {
  WINDOW,
  deleteChapter,
  editChapter,
  editEarlier,
  emptyChronicle as emptyStory,
  historyStart,
  renderChronicle,
  resolveCovered,
  type Chronicle,
} from "../lib/story/chronicle";
import { loadChronicle, saveChronicle, clearChronicle } from "../lib/story/store";
import type { LedgerTracker } from "../lib/scene/ledger-tracker";
import {
  dismiss as dismissDeed,
  dueDeeds,
  emptyLedger,
  markNudged,
  openDeeds,
  renderConsequences,
  type Ledger,
} from "../lib/scene/ledger";
import { loadLedger, saveLedger } from "../lib/scene/ledger-store";
import {
  advancePacing,
  markBeatUsed,
  pickBeat,
  type PacingLevel,
} from "../lib/scene/pacing";
import {
  activePersona,
  activeProvider,
  providerForRole,
  needsProvider,
  defaultConfig,
  loadConfig,
  saveConfig,
  type ChroniclerConfig,
  type UserPersona,
} from "../lib/config";
import { soloScene, groupScene, addParticipant, type Scene } from "../lib/orchestrator/scene";
import {
  listSessions,
  saveSessionMeta,
  deleteSession as storeDeleteSession,
  loadTurns,
  saveTurns,
  metaFromScene,
  listCharacters,
  deleteCharacter,
  saveCharacter as storeSaveCharacter,
  withWorlds,
  type SessionMeta,
} from "../lib/session/store";
import {
  exportSessionMarkdown,
  downloadText,
  buildBackup,
  parseBackup,
} from "../lib/session/export";
import type { ThinkTrigger } from "../lib/memory/inspect";
import {
  buildProvider,
  createRuntimeServices,
  exchangeNo,
  isLocalProvider,
  pacingLevel,
  renderToolInvocation,
} from "../lib/runtime/factory";
import { useGrimoireHost } from "./useGrimoireHost";
import { useSceneVisuals } from "./useSceneVisuals";
import { useInspectorDomain } from "./useInspectorDomain";
import { useConsistencyAudit } from "./useConsistencyAudit";

/** Everything the player decides before a story begins. */
export interface NewGame {
  cast: Character[];
  /** Worlds for this story. Unset = each character's own. */
  worldIds?: string[];
  personaId?: string;
  presetId?: PresetId;
  intensityId?: IntensityId;
  /** Which of the first character's greetings opens it; -1 = the player does. */
  greetingIndex?: number;
  note?: string;
  noteDepth?: number;
  title?: string;
}

/** What the reply being written belongs to. */
export interface StreamingFor {
  speaker: string;
  /** The turn it is another version of. */
  replaces?: string;
  /** The turn it continues. */
  extends?: string;
}

/** Pages that show one particular save; their address carries its id. */
const SAVE_VIEWS: readonly View[] = ["chat", "journal", "backstage"];

export function useChroniclerApp() {
  const { t: tr, localize, locale } = useI18n();
  const ask = useAsk();
  const { route, go, fresh } = useRoute();

  // Core app & UI shell state
  const [config, setConfig] = useState<ChroniclerConfig>(defaultConfig);
  const [booted, setBooted] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Chat & session state
  const [lastPromptCapture, setLastPromptCapture] = useState<PromptCapture | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [systemPrompts, setSystemPrompts] = useState<Record<string, string>>({});
  const [scene, setScene] = useState<Scene | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [nextSpeakerId, setNextSpeakerId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [thinking, setThinking] = useState(false);
  const [streamingText, setStreamingText] = useState<string | undefined>(undefined);
  const [streamingFor, setStreamingFor] = useState<StreamingFor | null>(null);
  const [highlightTurnId, setHighlightTurnId] = useState<string | undefined>(undefined);
  const [recap, setRecap] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [presetToast, setPresetToast] = useState<string | null>(null);

  // Per-session controls
  const [activePresetId, setActivePresetId] = useState<PresetId>(DEFAULT_PRESET_ID);
  const [activeIntensityId, setActiveIntensityId] =
    useState<IntensityId>(DEFAULT_INTENSITY_ID);
  const [, setIntensitySnippetsVersion] = useState(0);
  const [activePersonaId, setActivePersonaId] = useState<string | null>(null);
  const [authorNote, setAuthorNote] = useState<string>("");
  const [authorNoteDepth, setAuthorNoteDepth] = useState<number>(0);
  const [greetingIndex, setGreetingIndex] = useState<number>(0);
  const [sessionWorldIds, setSessionWorldIds] = useState<string[] | undefined>(undefined);

  // Collections
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [libraryCharacters, setLibraryCharacters] = useState<Character[]>([]);
  const [worlds, setWorlds] = useState<World[]>([]);

  // Scene trackers
  const [sceneBoard, setSceneBoard] = useState<SceneState>(emptySceneState);
  const [sceneUpdating, setSceneUpdating] = useState(false);
  const [ledger, setLedger] = useState<Ledger>(emptyLedger);
  const [chronicle, setChronicle] = useState<Chronicle>(emptyStory);
  const [chronicleBusy, setChronicleBusy] = useState(false);

  // Mutable refs for runtime & async closures
  const abortRef = useRef<AbortController | null>(null);
  const intensitySnippetsRef = useRef<Partial<Record<IntensityId, string>>>({});
  const transportRef = useRef<YantrikDBTransport>(new InMemoryTransport());
  const clientRef = useRef<YantrikClient>(new YantrikClient(transportRef.current));
  const providerRef = useRef<LlmProvider>(new MockProvider());
  const extractorRef = useRef<Extractor>(new RegexExtractor());
  const modelRef = useRef<string>("mock");
  const samplingRef = useRef<SamplingOptions | undefined>(undefined);
  const personaRef = useRef<UserPersona | undefined>(undefined);
  const sessionPersonaIdRef = useRef<string | undefined>(undefined);
  const conflictVerifierRef = useRef<ConflictVerifier | null>(null);
  const skillFormerRef = useRef<SkillFormer | null>(null);
  const driftFormerRef = useRef<DriftFormer | null>(null);
  const preferenceFormerRef = useRef<PreferenceFormer | null>(null);
  const coreTraitVerifierRef = useRef<CoreTraitVerifier | null>(null);
  const coreTraitPromoterRef = useRef<CoreTraitPromoter | null>(null);
  const selfModelGeneratorRef = useRef<SelfModelGenerator | null>(null);
  const sceneTrackerRef = useRef<SceneTracker | null>(null);
  const ledgerTrackerRef = useRef<LedgerTracker | null>(null);
  const chronicleWriterRef = useRef<ChapterWriter | null>(null);
  const skillTrackerRef = useRef<SkillOutcomeTracker | null>(null);
  const mcpRegistryRef = useRef<McpServerRegistry>(new McpServerRegistry());

  const sceneBoardRef = useRef<SceneState>(sceneBoard);
  sceneBoardRef.current = sceneBoard;
  const liveSessionRef = useRef<string | null>(null);
  const ledgerRef = useRef<Ledger>(ledger);
  ledgerRef.current = ledger;
  const chronicleRef = useRef<Chronicle>(chronicle);
  chronicleRef.current = chronicle;
  const chronicleRunning = useRef(false);
  const turnsRef = useRef<ChatTurn[]>(turns);
  turnsRef.current = turns;
  const charactersRef = useRef<Character[]>(characters);
  charactersRef.current = characters;
  const lastUserTurnAtRef = useRef<number>(Date.now());
  const proactivelySpeakRef = useRef<(trigger: ThinkTrigger) => Promise<void>>(
    async () => {}
  );

  const currentSession = useCallback(() => liveSessionRef.current, []);

  const currentPersona = useCallback((): UserPersona => {
    if (activePersonaId) {
      const override = config.user_personas?.find((p) => p.id === activePersonaId);
      if (override) return override;
    }
    return activePersona(config);
  }, [activePersonaId, config]);

  // Sub-hooks
  const { grimoireHostRef, grimoireSlashCommands, grimoireVersion, onSlashCommand } =
    useGrimoireHost({
      clientRef,
      providerRef,
      modelRef,
      sessionId,
      setTurns,
    });

  const { drawSprite, generatedPortraits, backdropUrl, imageStatus, redrawBackdrop } =
    useSceneVisuals({
      config,
      characters,
      sceneBoard,
      sceneBoardRef,
    });

  const inspectorRefs = useMemo(
    () => ({
      transportRef,
      clientRef,
      conflictVerifierRef,
      skillFormerRef,
      driftFormerRef,
      preferenceFormerRef,
      coreTraitPromoterRef,
      selfModelGeneratorRef,
      skillTrackerRef,
    }),
    []
  );

  const inspector = useInspectorDomain({
    config,
    characters,
    sessionId,
    currentSession,
    currentPersona,
    refs: inspectorRefs,
    setBusyAction,
    proactivelySpeakRef,
  });

  const audit = useConsistencyAudit({
    config,
    sessionId,
    currentSession,
    charactersRef,
    turnsRef,
    deriveCoreTraitsForCharacter: inspector.deriveCoreTraitsForCharacter,
  });

  const rebuildRuntime = useCallback(
    (cfg: ChroniclerConfig) => {
      setLimitOverrides(cfg.limits);
      const prev = transportRef.current;
      if (prev instanceof McpTransport) prev.close().catch(() => undefined);

      const services = createRuntimeServices(cfg, {
        currentSession,
        sessionPersonaId: sessionPersonaIdRef.current,
      });

      transportRef.current = services.transport;
      clientRef.current = services.client;
      providerRef.current = services.provider;
      extractorRef.current = services.extractor;
      modelRef.current = services.model;
      samplingRef.current = services.sampling;
      personaRef.current = services.persona;
      conflictVerifierRef.current = services.conflictVerifier;
      skillFormerRef.current = services.skillFormer;
      driftFormerRef.current = services.driftFormer;
      preferenceFormerRef.current = services.preferenceFormer;
      coreTraitVerifierRef.current = services.coreTraitVerifier;
      coreTraitPromoterRef.current = services.coreTraitPromoter;
      selfModelGeneratorRef.current = services.selfModelGenerator;
      sceneTrackerRef.current = services.sceneTracker;
      ledgerTrackerRef.current = services.ledgerTracker;
      chronicleWriterRef.current = services.chronicleWriter;
      skillTrackerRef.current = services.skillTracker;

      inspector.resetForRebuild();
      intensitySnippetsRef.current = loadIntensitySnippets();
      void inspector.refreshMemories();
    },
    [currentSession, inspector]
  );

  // Initial boot load
  useEffect(() => {
    const cfg = loadConfig();
    setConfig(cfg);
    rebuildRuntime(cfg);
    const sess = listSessions();
    setSessions(sess);
    const chars = listCharacters();
    setLibraryCharacters(chars);
    setWorlds(listWorlds());
    if (!route) go({ view: shouldShowWizard(cfg) ? "welcome" : "library" }, { replace: true });
    setBooted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chronicle extension
  const extendChronicle = useCallback(async (): Promise<void> => {
    const writer = chronicleWriterRef.current;
    const sid = liveSessionRef.current;
    if (!writer || !sid || config.story_summary === false || chronicleRunning.current) {
      return;
    }
    chronicleRunning.current = true;
    setChronicleBusy(true);
    try {
      for (let i = 0; i < 60; i++) {
        if (liveSessionRef.current !== sid) return;
        const base = chronicleRef.current;
        const next = await stepChronicle(base, turnsRef.current, writer, {
          userName: activePersona(config).name,
          characterName: charactersRef.current[0]?.name ?? "Character",
        });
        if (!next) return;
        if (liveSessionRef.current !== sid) return;
        if (chronicleRef.current !== base) continue;
        chronicleRef.current = next;
        setChronicle(next);
        saveChronicle(sid, next);
      }
    } finally {
      chronicleRunning.current = false;
      setChronicleBusy(false);
    }
  }, [config]);

  const updateChronicle = useCallback(
    (next: Chronicle): void => {
      chronicleRef.current = next;
      setChronicle(next);
      if (sessionId) saveChronicle(sessionId, next);
    },
    [sessionId]
  );

  // Sync pinned session & hydrate scene/ledger/chronicle on session switch
  useEffect(() => {
    liveSessionRef.current = sessionId;
    getSyncEngine()?.pin(sessionId ? `chronicler.session.${sessionId}.turns` : null);
    setSceneBoard(sessionId ? loadScene(sessionId) : emptySceneState());
    setLedger(sessionId ? loadLedger(sessionId) : emptyLedger());
    const stored = sessionId ? loadChronicle(sessionId) : emptyStory();
    chronicleRef.current = stored;
    setChronicle(stored);
    // It belongs to the save that was open until now.
    setLastPromptCapture(null);
    if (sessionId) {
      const t = window.setTimeout(() => void extendChronicle(), 1500);
      return () => window.clearTimeout(t);
    }
  }, [sessionId, extendChronicle]);

  // Persist turns and session metadata
  useEffect(() => {
    if (!sessionId || !scene) return;
    saveTurns(sessionId, turns);
    if (characters.length > 0) {
      const meta = metaFromScene(sessionId, scene, characters, turns, {
        greeting_index: greetingIndex,
        author_note: authorNote,
        author_note_depth: authorNoteDepth,
        intensity_id: activeIntensityId,
        persona_id: activePersonaId ?? undefined,
        preset_id: activePresetId,
        world_ids: sessionWorldIds,
        prev: listSessions().find((s) => s.id === sessionId),
      });
      saveSessionMeta(meta);
      setSessions(listSessions());
    }
  }, [
    turns,
    sessionId,
    scene,
    characters,
    greetingIndex,
    authorNote,
    authorNoteDepth,
    activeIntensityId,
    activePersonaId,
    activePresetId,
    sessionWorldIds,
  ]);

  // Dismiss preset toast after 3.5s
  useEffect(() => {
    if (!presetToast) return;
    const t = setTimeout(() => setPresetToast(null), 3500);
    return () => clearTimeout(t);
  }, [presetToast]);

  // Memoize orchestrator (reads latest turns via turnsRef so streaming never forces churn)
  const orchestrator = useMemo(
    () =>
      new Orchestrator({
        client: clientRef.current,
        provider: providerRef.current,
        model: modelRef.current,
        extractor: extractorRef.current,
        getRecentTurns: async () => {
          const currentTurns = turnsRef.current;
          const covered =
            config.story_summary === false
              ? 0
              : resolveCovered(currentTurns, chronicleRef.current);
          return covered > 0
            ? currentTurns.slice(historyStart(currentTurns.length, covered))
            : currentTurns.slice(-WINDOW);
        },
        userPersona: personaRef.current,
        sampling: samplingRef.current,
        maxResponseTokens: activeProvider(config)?.max_response_tokens,
        getSkillState: (skill_id) =>
          inspector.skillOverridesRef.current.get(skill_id) ??
          inspector.skillStateRef.current.get(skill_id),
        grimoire: grimoireHostRef.current ?? undefined,
        mcpRegistry: mcpRegistryRef.current,
      }),
    [config, grimoireHostRef, grimoireSlashCommands, inspector.skillOverridesRef, inspector.skillStateRef]
  );

  // Wizard
  const applyWizardPatch = useCallback(
    (patch: Partial<ChroniclerConfig>): void => {
      const next: ChroniclerConfig = { ...config, ...patch };
      setConfig(next);
      saveConfig(next);
      rebuildRuntime(next);
    },
    [config, rebuildRuntime]
  );

  const dismissWizard = useCallback((): void => {
    markWizardDismissed();
  }, []);

  // Worlds CRUD
  const createWorld = useCallback((name: string, description?: string): World => {
    const world: World = { id: newWorldId(), name, description, created_at: new Date().toISOString() };
    saveWorld(world);
    setWorlds(listWorlds());
    return world;
  }, []);

  const updateWorld = useCallback((world: World): void => {
    saveWorld(world);
    setWorlds(listWorlds());
  }, []);

  const setWorldCharacters = useCallback((worldId: string, characterIds: string[]): void => {
    for (const c of listCharacters()) {
      const has = (c.world_ids ?? []).includes(worldId);
      const wanted = characterIds.includes(c.id);
      if (has === wanted) continue;
      storeSaveCharacter({
        ...c,
        world_id: !wanted && c.world_id === worldId ? undefined : c.world_id,
        world_ids: wanted ? [...(c.world_ids ?? []), worldId] : (c.world_ids ?? []).filter((w) => w !== worldId),
      });
    }
    setLibraryCharacters(listCharacters());
  }, []);

  /** Removes the world, its entries and its picture. Characters only leave it. */
  const deleteWorld = useCallback(
    async (id: string): Promise<void> => {
      setWorldCharacters(id, []);
      storeDeleteWorld(id);
      setWorlds(listWorlds());
      await removeArt(worldKey(id));
      await saveLore(clientRef.current, id, await loadLore(clientRef.current, id), []).catch(() => undefined);
    },
    [setWorldCharacters]
  );

  // Scene Intensity
  const effectiveIntensitySnippet = useCallback((id: IntensityId): string => {
    const override = intensitySnippetsRef.current[id];
    if (override !== undefined) return override;
    return INTENSITIES[id].default_snippet;
  }, []);

  const isIntensityDefault = useCallback((id: IntensityId): boolean => {
    return intensitySnippetsRef.current[id] === undefined;
  }, []);

  const onIntensitySelect = useCallback(
    (id: IntensityId): void => {
      setActiveIntensityId(id);
      const next: ChroniclerConfig = {
        ...config,
        default_intensity_id: id,
      };
      setConfig(next);
      saveConfig(next);
    },
    [config]
  );

  const onIntensitySaveSnippet = useCallback((id: IntensityId, snippet: string): void => {
    saveIntensitySnippet(id, snippet);
    intensitySnippetsRef.current = loadIntensitySnippets();
    setIntensitySnippetsVersion((v) => v + 1);
  }, []);

  const onIntensityResetSnippet = useCallback((id: IntensityId): void => {
    clearIntensitySnippet(id);
    intensitySnippetsRef.current = loadIntensitySnippets();
    setIntensitySnippetsVersion((v) => v + 1);
  }, []);

  // Presets & Personas
  const onPickPreset = useCallback(
    (id: PresetId, opts: { silent?: boolean; persist?: boolean } = {}): void => {
      const provider = activeProvider(config);
      const resolved = resolvePreset(id, provider);
      setActivePresetId(id);
      if (provider) {
        const nextProviders = config.providers.map((p) =>
          p.id === provider.id
            ? {
                ...p,
                temperature: resolved.sampling.temperature,
                top_p: resolved.sampling.top_p,
                top_k: resolved.sampling.top_k,
                min_p: resolved.sampling.min_p,
                repetition_penalty: resolved.sampling.repetition_penalty,
              }
            : p
        );
        const nextConfig: ChroniclerConfig = {
          ...config,
          providers: nextProviders,
          default_preset_id:
            opts.persist === false ? config.default_preset_id : id,
        };
        setConfig(nextConfig);
        if (opts.persist !== false) saveConfig(nextConfig);
        samplingRef.current = resolved.sampling;
      }
      if (opts.persist !== false && sessionId) {
        const meta = sessions.find((s) => s.id === sessionId);
        if (meta) {
          saveSessionMeta({ ...meta, preset_id: id });
          setSessions(listSessions());
        }
      }
      if (!opts.silent && provider) {
        const preset = PRESETS.find((p) => p.id === id);
        const label = preset ? localize(`preset.${preset.id}.label`, preset.label) : id;
        const supported = resolved.supported_fields.length;
        if (supported < 5) {
          setPresetToast(
            tr("app.presetAdjusted", {
              preset: label,
              provider: provider.label,
              supported,
            })
          );
        } else {
          setPresetToast(tr("app.presetApplied", { preset: label }));
        }
      }
    },
    [config, localize, sessionId, sessions, tr]
  );

  const onSwitchPersona = useCallback(
    (id: string): void => {
      setActivePersonaId(id);
      sessionPersonaIdRef.current = id;
      const next = config.user_personas?.find((p) => p.id === id);
      if (next) personaRef.current = next;
      if (sessionId) {
        const meta = sessions.find((s) => s.id === sessionId);
        if (meta) {
          saveSessionMeta({ ...meta, persona_id: id });
          setSessions(listSessions());
        }
      }
    },
    [config.user_personas, sessionId, sessions]
  );

  // Recap
  const refreshRecapFor = useCallback(async (char: Character): Promise<void> => {
    if (!hasStoryHistory(listSessions(), char.id)) {
      setRecap("");
      return;
    }
    try {
      const r = await generateRecap(clientRef.current, {
        character_id: char.id,
        world_id: char.world_id,
        speaker: "user",
        provider: providerRef.current,
        model: modelRef.current,
      });
      setRecap(r.text);
    } catch {
      // cosmetic
    }
  }, []);

  // Character & Session Lifecycle

  /** Ends the reply being written. Called before another save opens, so that a
   *  late reply can never land in the wrong one. */
  const cancelRun = useCallback((): void => {
    abortRef.current?.abort();
    abortRef.current = null;
    setThinking(false);
    setStreamingText(undefined);
    setStreamingFor(null);
  }, []);

  const keepCharacter = useCallback(
    (c: Character): Character => {
      if (!storeSaveCharacter(c)) throw new Error(tr("import.storageFull"));
      setLibraryCharacters(listCharacters());
      return c;
    },
    [tr]
  );

  /** Brings a parsed card into the library, or puts it onto a character that is
   *  already there. Throws with a readable message. */
  const addCard = useCallback(
    async (parsed: ParsedCard, opts: { updateId?: string; hidden?: boolean } = {}): Promise<Character> => {
      const small = parsed.avatar_url ? { ...parsed, avatar_url: await shrinkPicture(parsed.avatar_url) } : parsed;
      const all = listCharacters();
      const current = opts.updateId ? all.find((c) => c.id === opts.updateId) : undefined;
      if (current) return keepCharacter(await updateCharacter(clientRef.current, current, small, opts));
      const made = await createCharacter(clientRef.current, small, opts);
      const same = all.find((c) => c.id === made.id);
      return keepCharacter({ ...same, ...made });
    },
    [keepCharacter]
  );

  /** A built-in character, added to the library the first time. */
  const addDemo = useCallback(
    async (key: DemoKey): Promise<Character | null> => {
      const card = demoCard(key, locale);
      const here = listCharacters().find((c) => c.id === characterIdFor(card.data.name, JSON.stringify(card)));
      if (here) return here;
      setErrorMsg(null);
      setBusyAction(tr("app.demoLoading", { name: card.data.name }));
      try {
        return await addCard({ card, raw_json: JSON.stringify(card) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[chronicler] demo load failed:", err);
        setErrorMsg(`${tr("app.demoLoadFailed", { msg })} ${config.yantrikdb.kind === "mcp" ? tr("app.checkDemoBackend") : ""}`.trim());
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addCard, config.yantrikdb.kind, locale, tr]
  );

  const startGame = useCallback(
    async (game: NewGame): Promise<void> => {
      const cast = withWorlds(game.cast, game.worldIds);
      const primary = cast[0];
      if (!primary) return;
      cancelRun();
      setErrorMsg(null);
      setRecap("");
      const ss = await startSession(clientRef.current, {
        user_id: "user",
        character_ids: cast.map((c) => c.id),
        world_id: primary.world_id,
      });
      const newScene = cast.length > 1 ? groupScene(cast.map((c) => c.id)) : soloScene(primary.id);
      const at = game.greetingIndex ?? 0;
      const me = config.user_personas?.find((p) => p.id === game.personaId) ?? activePersona(config);
      const greeting = primary.greetings?.[at] && fillNames(primary.greetings[at], primary.name, me.name);
      const opening: ChatTurn[] = greeting
        ? [{ id: crypto.randomUUID(), role: "assistant", speaker: primary.id, content: greeting, created_at: new Date().toISOString(), session_id: ss.id }]
        : [];
      const presetId = game.presetId ?? (config.default_preset_id as PresetId | undefined) ?? DEFAULT_PRESET_ID;
      const intensityId = game.intensityId ?? (config.default_intensity_id as IntensityId | undefined) ?? DEFAULT_INTENSITY_ID;
      saveTurns(ss.id, opening);
      saveSessionMeta(
        metaFromScene(ss.id, newScene, cast, opening, {
          title: game.title?.trim() || undefined,
          greeting_index: Math.max(0, at),
          author_note: game.note,
          author_note_depth: game.noteDepth,
          intensity_id: intensityId,
          persona_id: game.personaId,
          preset_id: presetId,
          world_ids: game.worldIds,
        })
      );
      setSessions(listSessions());
      setCharacters(cast);
      setSystemPrompts(Object.fromEntries(cast.map((c) => [c.id, c.system_prompt ?? ""])));
      setScene(newScene);
      setSessionWorldIds(game.worldIds);
      setNextSpeakerId(primary.id);
      setAuthorNote(game.note ?? "");
      setAuthorNoteDepth(game.noteDepth ?? 0);
      setGreetingIndex(Math.max(0, at));
      setActiveIntensityId(intensityId);
      setActivePersonaId(game.personaId ?? null);
      sessionPersonaIdRef.current = game.personaId;
      personaRef.current = me;
      onPickPreset(presetId, { silent: true, persist: false });
      setTurns(opening);
      setSessionId(ss.id);
      go({ view: "chat", id: ss.id });
      void inspector.refreshMemories();
      void inspector.refreshThinkPanel(`character:${primary.id}`);
      void refreshRecapFor(primary);
    },
    [cancelRun, config, go, inspector, onPickPreset, refreshRecapFor]
  );

  const startStory = useCallback(
    async (opts: { title?: string; scenario?: string; greeting?: string } & Omit<NewGame, "cast" | "greetingIndex">): Promise<void> => {
      const built = buildStoryCharacter({ title: opts.title?.trim() || tr("start.untitled"), scenario: opts.scenario?.trim() || undefined, world_ids: opts.worldIds });
      const story = keepCharacter({ ...built, description: tr("start.storyBlurb"), greetings: [opts.greeting?.trim() || tr("start.storyOpening")] });
      await startGame({ ...opts, title: undefined, cast: [story] });
    },
    [keepCharacter, startGame, tr]
  );

  /** Someone from the library walks into the scene. They know only what is said
   *  from here on. */
  const inviteCharacter = useCallback(
    (id: string): void => {
      const c = listCharacters().find((x) => x.id === id);
      if (!c || !scene || charactersRef.current.some((x) => x.id === id)) return;
      setCharacters((cs) => [...cs, ...withWorlds([c], sessionWorldIds)]);
      setSystemPrompts((p) => ({ ...p, [id]: c.system_prompt ?? "" }));
      setScene(addParticipant(scene, id));
      setNextSpeakerId(id);
    },
    [scene, sessionWorldIds]
  );

  const switchSession = useCallback(
    async (id: string): Promise<boolean> => {
      const meta = listSessions().find((s) => s.id === id);
      if (!meta) return false;
      cancelRun();
      setErrorMsg(null);
      await getSyncEngine()?.ensureLocal(`chronicler.session.${meta.id}.turns`);
      const stored = listCharacters();
      const known = new Set(listWorlds().map((w) => w.id));
      const worldIds = meta.world_ids?.filter((w) => known.has(w));
      const chars = withWorlds(
        meta.character_ids
          .map((cid) => stored.find((c) => c.id === cid))
          .filter((c): c is Character => !!c),
        worldIds
      );
      if (chars.length === 0) {
        setErrorMsg(tr("app.sessionOrphan", { title: meta.title }));
        return false;
      }
      setSessionWorldIds(worldIds);
      setCharacters(chars);
      const prompts: Record<string, string> = {};
      for (const c of chars) prompts[c.id] = c.system_prompt ?? "";
      setSystemPrompts(prompts);
      setScene({
        id: meta.scene_id,
        participants: meta.scene_participants,
        kind: meta.scene_kind,
        created_at: meta.scene_created_at,
      });
      setSessionId(meta.id);
      setAuthorNote(meta.author_note ?? "");
      setAuthorNoteDepth(meta.author_note_depth ?? 0);
      setActiveIntensityId(
        (meta.intensity_id as IntensityId | undefined) ??
          (config.default_intensity_id as IntensityId | undefined) ??
          DEFAULT_INTENSITY_ID
      );
      sessionPersonaIdRef.current = meta.persona_id ?? undefined;
      setActivePersonaId(meta.persona_id ?? null);
      const personaForSession = meta.persona_id
        ? config.user_personas?.find((p) => p.id === meta.persona_id) ??
          activePersona(config)
        : activePersona(config);
      personaRef.current = personaForSession;
      setGreetingIndex(meta.greeting_index ?? 0);
      setNextSpeakerId(chars[0].id);
      setTurns(loadTurns(meta.id));
      const restored =
        (meta.preset_id as PresetId | undefined) ??
        (config.default_preset_id as PresetId | undefined) ??
        DEFAULT_PRESET_ID;
      setActivePresetId(restored);
      void onPickPreset(restored, { silent: true, persist: false });
      const primary = chars[0];
      void refreshRecapFor(primary);
      return true;
    },
    [cancelRun, config, onPickPreset, refreshRecapFor, tr]
  );

  // The address says which save is open. Opening one is a change of address;
  // this is the only place that follows it, so Back and reload work too.
  const inSave = !!route && SAVE_VIEWS.includes(route.view);
  const wantedSave = inSave ? route.id : undefined;
  const openingSave = useRef<string | null>(null);
  useEffect(() => {
    if (!booted || !inSave || !route) return;
    if (!wantedSave) {
      if (sessionId) go({ ...route, id: sessionId }, { replace: true });
      // Backstage has plugins, which don't need an open save.
      else if (route.view !== "backstage") go({ view: "library" }, { replace: true });
      return;
    }
    if (wantedSave === sessionId || openingSave.current === wantedSave) return;
    openingSave.current = wantedSave;
    void switchSession(wantedSave).then((ok) => {
      openingSave.current = null;
      if (!ok) go({ view: "saves" }, { replace: true });
    });
  }, [booted, go, inSave, route, sessionId, switchSession, wantedSave]);

  const onRenameSession = useCallback(
    (id: string, title: string) => {
      const meta = sessions.find((s) => s.id === id);
      if (!meta) return;
      saveSessionMeta({ ...meta, title });
      setSessions(listSessions());
    },
    [sessions]
  );

  const onDeleteSession = useCallback(
    (id: string) => {
      storeDeleteSession(id);
      setSessions(listSessions());
      if (id === sessionId) {
        cancelRun();
        setSessionId(null);
        setTurns([]);
        setScene(null);
      }
    },
    [cancelRun, sessionId]
  );

  const onChangeGreeting = useCallback(
    (nextIdx: number) => {
      if (characters.length === 0) return;
      const primary = characters[0];
      const greetings = primary.greetings ?? [];
      if (!greetings[nextIdx]) return;
      setGreetingIndex(nextIdx);
      if (turns.length === 1 && turns[0].role === "assistant") {
        setTurns([{ ...turns[0], content: fillNames(greetings[nextIdx], primary.name, currentPersona().name) }]);
      }
    },
    [characters, currentPersona, turns]
  );

  // Scene board & ledger background updates
  const updateSceneBoard = useCallback(
    (
      sid: string,
      char: Character,
      userTurn: ChatTurn | undefined,
      reply: ChatTurn,
      skip?: boolean
    ): void => {
      const tracker = sceneTrackerRef.current;
      if (skip || !tracker || config.scene_tracking === false) return;
      const base = sceneBoardRef.current;
      setSceneUpdating(true);
      void tracker
        .update({
          state: base,
          userName: activePersona(config).name,
          characterName: char.name,
          userText: userTurn?.content,
          replyText: reply.content,
        })
        .then((next) => {
          if (liveSessionRef.current !== sid) return;
          if (sceneBoardRef.current !== base) return;
          const advanced = advancePacing(next, next !== base);
          if (advanced === base) return;
          setSceneBoard(advanced);
          saveScene(sid, advanced);
        })
        .finally(() => setSceneUpdating(false));
    },
    [config]
  );

  const updateLedger = useCallback(
    (
      sid: string,
      char: Character,
      userTurn: ChatTurn | undefined,
      reply: ChatTurn,
      turn: number,
      skip?: boolean
    ): void => {
      const tracker = ledgerTrackerRef.current;
      if (skip || !tracker || config.consequences === false) return;
      const base = ledgerRef.current;
      void tracker
        .update({
          ledger: base,
          turn,
          userName: activePersona(config).name,
          characterName: char.name,
          present: sceneBoardRef.current.present,
          userText: userTurn?.content,
          replyText: reply.content,
        })
        .then((next) => {
          if (next === base || liveSessionRef.current !== sid) return;
          if (ledgerRef.current !== base) return;
          setLedger(next);
          saveLedger(sid, next);
        });
    },
    [config]
  );

  // Core turn execution
  const runAssistantTurn = useCallback(
    async (
      baseTurns: ChatTurn[],
      userTurn: ChatTurn | undefined,
      speakerChar: Character,
      opts: {
        skipWrites?: boolean;
        appendTo?: ChatTurn;
        asSwipeOf?: ChatTurn;
      } = {}
    ): Promise<void> => {
      if (!sessionId || !scene) return;
      if (needsProvider(config)) {
        setErrorMsg(tr("notice.noModel"));
        return;
      }
      setThinking(true);
      setStreamingText("");
      setStreamingFor({ speaker: speakerChar.id, replaces: opts.asSwipeOf?.id, extends: opts.appendTo?.id });
      const abort = new AbortController();
      abortRef.current = abort;
      // Another save may be open by the time the reply is done.
      const current = () => abortRef.current === abort && liveSessionRef.current === sessionId;

      let storyBeat: string | undefined;
      if (
        !opts.skipWrites &&
        sceneTrackerRef.current &&
        config.scene_tracking !== false
      ) {
        const board = sceneBoardRef.current;
        const ledgerOn = ledgerTrackerRef.current && config.consequences !== false;
        const beat = pickBeat(
          board,
          pacingLevel(config),
          Math.random,
          ledgerOn ? { deeds: openDeeds(ledgerRef.current) } : undefined
        );
        if (beat) {
          storyBeat = beat.text(board);
          const marked = markBeatUsed(board, beat);
          sceneBoardRef.current = marked;
          setSceneBoard(marked);
          saveScene(sessionId, marked);
        }
      }

      let consequences: string[] | undefined;
      const turnNo = exchangeNo(baseTurns);
      if (
        !opts.skipWrites &&
        ledgerTrackerRef.current &&
        config.consequences !== false
      ) {
        const due = dueDeeds(ledgerRef.current, turnNo);
        if (due.length > 0) {
          consequences = renderConsequences(due, turnNo);
          const marked = markNudged(
            ledgerRef.current,
            due.map((d) => d.id),
            turnNo
          );
          ledgerRef.current = marked;
          setLedger(marked);
          saveLedger(sessionId, marked);
        }
      }

      try {
        const {
          assistant_turn,
          writes_promise,
          prompted_skill_ids,
          retrieval,
          tool_invocations,
        } = await orchestrator.turn(
          {
            session_id: sessionId,
            user_id: "user",
            speaker: speakerChar.id,
            user_message: userTurn,
            character: speakerChar,
          },
          systemPrompts[speakerChar.id] ?? "",
          scene,
          {
            skipWrites: opts.skipWrites,
            authorNote: authorNote.trim() ? authorNote : undefined,
            authorNoteDepth,
            intensitySnippet: effectiveIntensitySnippet(activeIntensityId),
            preferences: inspector.derivePromptedPreferences(speakerChar.id),
            identityNotes: inspector.loadIdentityNotes(speakerChar.id) || undefined,
            coreTraits: inspector.deriveCoreTraitsForCharacter(speakerChar.id, {
              enact: config.enact_traits === true,
            }),
            selfModel: inspector.deriveSelfModelForCharacter(speakerChar.id),
            allowedTools: resolveAllowedTools(loadCharacterGating(speakerChar.id)),
            mcpEnabledResources: resolveEnabledResources(
              loadCharacterResourceOptIn(speakerChar.id)
            ),
            onChunk: (_chunk, accumulated) => {
              if (current()) setStreamingText(accumulated);
            },
            signal: abort.signal,
            sceneStatus: renderSceneStatus(sceneBoardRef.current),
            storyBeat,
            consequences,
            storySoFar:
              config.story_summary === false
                ? undefined
                : renderChronicle(chronicleRef.current) || undefined,
          }
        );

        if (!current()) return;
        setLastPromptCapture(orchestrator.getLastPromptCapture());
        if (tool_invocations.length > 0) {
          const toolBubbles: ChatTurn[] = tool_invocations.map((inv) => ({
            id: crypto.randomUUID(),
            role: "system",
            speaker: "system:tool",
            content: renderToolInvocation(inv),
            created_at: new Date().toISOString(),
            session_id: sessionId,
          }));
          setTurns((prev) => [...prev, ...toolBubbles]);
        }

        const whyMap = inspector.lastWhyRetrievedRef.current;
        for (const r of [
          ...retrieval.canon,
          ...retrieval.scene,
          ...retrieval.heuristic,
          ...retrieval.graph,
        ]) {
          if (r.why_retrieved && r.why_retrieved.length > 0) {
            whyMap.set(r.rid, r.why_retrieved);
          }
        }

        if (prompted_skill_ids.length > 0) {
          const targetTurnId = opts.asSwipeOf?.id ?? assistant_turn.id;
          inspector.promptedSkillsByTurnRef.current.set(
            targetTurnId,
            prompted_skill_ids
          );
        }

        if (opts.appendTo) {
          setTurns([
            ...baseTurns.slice(0, -1),
            {
              ...opts.appendTo,
              content:
                opts.appendTo.content.trimEnd() +
                " " +
                assistant_turn.content.trimStart(),
            },
          ]);
        } else if (opts.asSwipeOf) {
          const existing = opts.asSwipeOf;
          const existingSwipes = existing.swipes ?? [existing.content];
          const newSwipes = [...existingSwipes, assistant_turn.content];
          setTurns((ts) =>
            ts.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    swipes: newSwipes,
                    swipe_index: newSwipes.length - 1,
                    content: assistant_turn.content,
                    created_at: new Date().toISOString(),
                  }
                : t
            )
          );
        } else {
          setTurns([...baseTurns, assistant_turn]);
        }

        void inspector.refreshMemories();
        updateSceneBoard(sessionId, speakerChar, userTurn, assistant_turn, opts.skipWrites);
        updateLedger(
          sessionId,
          speakerChar,
          userTurn,
          assistant_turn,
          turnNo,
          opts.skipWrites
        );
        window.setTimeout(() => void extendChronicle(), 400);

        if (scene.kind === "group") {
          const idx = characters.findIndex((c) => c.id === speakerChar.id);
          const next = characters[(idx + 1) % characters.length];
          setNextSpeakerId(next.id);
        }

        writes_promise
          .then(async () => {
            await inspector.refreshMemories();
            if ((turnsRef.current.length + 1) % 4 === 0 && charactersRef.current.length > 0) {
              const ns = `character:${charactersRef.current[0].id}`;
              await clientRef.current.think(ns).catch(() => undefined);
              await inspector.refreshThinkPanel(ns);
            }
          })
          .catch(() => undefined);
      } catch (err) {
        if (abort.signal.aborted || !current()) return;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[chronicler] turn failed:", err);
        setErrorMsg(tr("app.turnFailed", { msg }));
      } finally {
        if (abortRef.current === abort) {
          abortRef.current = null;
          setThinking(false);
          setStreamingText(undefined);
          setStreamingFor(null);
        }
      }
    },
    [
      activeIntensityId,
      authorNote,
      authorNoteDepth,
      characters,
      config,
      effectiveIntensitySnippet,
      extendChronicle,
      inspector,
      orchestrator,
      scene,
      sessionId,
      systemPrompts,
      tr,
      updateLedger,
      updateSceneBoard,
    ]
  );

  // Wire proactive speak ref
  proactivelySpeakRef.current = async (trigger: ThinkTrigger) => {
    if (characters.length === 0 || !sessionId || !scene) return;
    const speakerChar = characters.find(
      (c) => c.id === (nextSpeakerId ?? characters[0].id)
    );
    if (!speakerChar) return;
    const hint = trigger.reason || "(follow an inner urge)";
    const priorNote = authorNote;
    setAuthorNote(
      (priorNote ? `${priorNote}\n\n` : "") +
        `You have an urge right now: ${hint}. Act on it naturally this turn without announcing it or breaking character.`
    );
    try {
      await runAssistantTurn(turnsRef.current, undefined, speakerChar, {
        skipWrites: false,
      });
    } finally {
      setAuthorNote(priorNote);
    }
  };

  // Proactive-speak loop
  useEffect(() => {
    if (!config.proactive_mode || config.proactive_mode === "off") return;
    if (characters.length === 0) return;
    const idleMs = (config.proactive_idle_seconds ?? 180) * 1000;
    const check = async () => {
      const idleFor = Date.now() - lastUserTurnAtRef.current;
      if (thinking) return;
      const gate = config.proactive_mode === "passive" ? idleFor >= idleMs : true;
      if (!gate) return;
      const primary = characters[0];
      const trigs = await clientRef.current.triggerPending(`character:${primary.id}`);
      inspector.setTriggers(trigs);
      const urgeKinds = new Set([
        "curiosity",
        "unresolved",
        "emotional",
        "contradiction",
        "unresolved_thread",
      ]);
      const urgeTrigs = trigs.filter((t) => urgeKinds.has(t.trigger_type));
      if (urgeTrigs.length === 0) return;
      const pick = urgeTrigs
        .slice()
        .sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0))[0];
      if (!pick) return;
      if (config.proactive_mode === "passive" && (pick.urgency ?? 0) < 0.5) return;
      await proactivelySpeakRef.current(pick);
      await clientRef.current.triggerAct(pick.id).catch(() => undefined);
      lastUserTurnAtRef.current = Date.now();
    };
    const interval = setInterval(() => void check(), 15000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.proactive_mode, config.proactive_idle_seconds, characters, thinking]);

  // Vision attachment description
  const describeAttachedImage = useCallback(
    async (file: Blob): Promise<DescribeUi> => {
      const vp = providerForRole(config, "vision");
      if (!vp) return { ok: false, error: tr("app.noVisionModelIsSetChoose") };
      if (!isLocalProvider(vp)) {
        const key = `chronicler:vision-ok:${vp.id}`;
        let ok = false;
        try {
          ok = window.localStorage.getItem(key) === "1";
        } catch {
          /* ignore */
        }
        if (!ok) {
          ok = await ask.confirm({
            title: tr("chat.sendImageTitle"),
            body: tr("app.sendImageConfirm", { provider: vp.label, model: vp.model }),
            action: tr("play.send"),
          });
          if (!ok) return { ok: false, error: tr("app.cancelledTheImageWasNotSent") };
          try {
            window.localStorage.setItem(key, "1");
          } catch {
            /* ignore */
          }
        }
      }
      let prepared;
      try {
        prepared = await prepareImage(file);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
      await putImage({ id: prepared.id, mime: prepared.mime, b64: prepared.b64 });
      const describer = new VisionDescriber(
        buildProvider({ ...vp, disable_thinking: true }, currentSession),
        vp.model
      );
      const ctx = renderSceneStatus(sceneBoardRef.current);
      const r = await describer.describe({
        image: prepared.b64,
        sceneContext: ctx.length ? ctx : undefined,
      });
      const base = {
        id: prepared.id,
        kind: "image" as const,
        mime: prepared.mime,
        width: prepared.width,
        height: prepared.height,
      };
      if (r.ok) {
        return {
          ok: true,
          thumb: prepared.dataUrl,
          attachment: { ...base, description: r.text, described_by: vp.model },
        };
      }
      const warning =
        r.reason === "refused"
          ? tr("app.theVisionModelWouldNotDescribe")
          : r.reason === "empty"
          ? tr("app.theVisionModelReturnedNothingWrite")
          : tr("app.visionUnavailable", {
              detail: r.detail ? ` (${r.detail.slice(0, 80)})` : "",
            });
      return {
        ok: true,
        thumb: prepared.dataUrl,
        attachment: { ...base, description: "" },
        warning,
      };
    },
    [ask, config, currentSession, tr]
  );

  const onPacingChange = useCallback(
    (level: PacingLevel): void => {
      const next = { ...config, pacing: level };
      saveConfig(next);
      setConfig(next);
    },
    [config]
  );

  const stopGeneration = useCallback((): void => {
    abortRef.current?.abort();
  }, []);

  // Message actions
  const onSend = useCallback(
    async (text: string, attachments?: TurnAttachment[]): Promise<boolean | void> => {
      setErrorMsg(null);
      lastUserTurnAtRef.current = Date.now();
      const currentTurns = turnsRef.current;
      if (characters.length === 0) {
        setErrorMsg(tr("app.noCharacterLoadedYetClickDemo"));
        return;
      }
      if (!sessionId || !scene) {
        setErrorMsg(tr("app.sessionStillInitializingWaitAMoment"));
        return;
      }
      const parsed = parseSlash(text);
      if (parsed) {
        const result = executeSlash(parsed, {
          participants: characters.map((c) => ({ id: c.id, name: c.name })),
          random: Math.random,
        });
        if (!result) {
          setErrorMsg(
            tr("app.diceError", { expression: parsed.args || tr("app.empty") })
          );
          return;
        }
        const systemTurn: ChatTurn = {
          id: crypto.randomUUID(),
          role: "system",
          speaker: "narrator",
          content: result.output,
          created_at: new Date().toISOString(),
          session_id: sessionId,
        };
        setTurns([...currentTurns, systemTurn]);
        return;
      }
      const speakerId = nextSpeakerId ?? characters[0].id;
      const speakerChar = characters.find((c) => c.id === speakerId);
      if (!speakerChar) {
        setErrorMsg(
          tr("app.speakerNotFound", {
            speaker: speakerId,
            count: characters.length,
          })
        );
        return;
      }
      if (needsProvider(config)) {
        setErrorMsg(tr("notice.noModel"));
        return false;
      }
      const priorIdx = currentTurns.reduce(
        (acc, t, idx) => (t.role === "assistant" ? idx : acc),
        -1
      );
      if (priorIdx >= 0) {
        void inspector.scoreSkillsForTurn(currentTurns[priorIdx].id, priorIdx, {
          turns_observed: 2,
          regenerated_within: Infinity,
          retconned_within: Infinity,
          deleted_related: false,
        });
      }
      const userTurn: ChatTurn = {
        id: crypto.randomUUID(),
        role: "user",
        speaker: "user",
        content: text,
        created_at: new Date().toISOString(),
        session_id: sessionId,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      };
      const nextTurns = [...currentTurns, userTurn];
      setTurns(nextTurns);
      await runAssistantTurn(nextTurns, userTurn, speakerChar);
    },
    [characters, config, inspector, nextSpeakerId, runAssistantTurn, scene, sessionId, tr]
  );

  const onEditMessage = useCallback(
    (turnId: string, newContent: string) => {
      const currentTurns = turnsRef.current;
      const idx = currentTurns.findIndex((t) => t.id === turnId);
      const edited = idx >= 0 ? currentTurns[idx] : undefined;
      setTurns((ts) =>
        ts.map((t) => (t.id === turnId ? { ...t, content: newContent } : t))
      );
      if (edited?.role === "assistant") {
        void inspector.scoreSkillsForTurn(turnId, idx, {
          turns_observed: 1,
          regenerated_within: Infinity,
          retconned_within: 0,
          deleted_related: false,
        });
      }
    },
    [inspector]
  );

  const onDeleteMessage = useCallback(
    (turnId: string) => {
      const currentTurns = turnsRef.current;
      const idx = currentTurns.findIndex((t) => t.id === turnId);
      const deleted = idx >= 0 ? currentTurns[idx] : undefined;
      setTurns((ts) => ts.filter((t) => t.id !== turnId));
      if (deleted?.role === "assistant") {
        void inspector.scoreSkillsForTurn(turnId, idx, {
          turns_observed: 1,
          regenerated_within: Infinity,
          retconned_within: Infinity,
          deleted_related: true,
        });
      }
    },
    [inspector]
  );

  const onForkSession = useCallback(
    async (atTurnId: string) => {
      if (!sessionId || !scene || characters.length === 0) return;
      const currentTurns = turnsRef.current;
      const idx = currentTurns.findIndex((t) => t.id === atTurnId);
      if (idx < 0) return;
      const forkTurns = currentTurns.slice(0, idx + 1).map((t) => ({
        ...t,
        id: crypto.randomUUID(),
      }));
      const forkSessionId = `session-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      const now = new Date().toISOString();
      const meta = {
        ...(sessions.find((s) => s.id === sessionId) ?? {
          title: "session",
          character_ids: characters.map((c) => c.id),
          world_id: characters[0].world_id,
          created_at: now,
          preview: "",
          turn_count: forkTurns.length,
          scene_kind: scene.kind,
          scene_participants: scene.participants,
          scene_id: scene.id,
          scene_created_at: scene.created_at,
        }),
        id: forkSessionId,
        title: `${sessions.find((s) => s.id === sessionId)?.title ?? "session"}${tr("chat.forkSuffix")}`,
        last_at: now,
        turn_count: forkTurns.length,
        preview:
          forkTurns[forkTurns.length - 1]?.content
            .replace(/\s+/g, " ")
            .slice(0, 80) ?? "",
        parent_session_id: sessionId,
        forked_at_turn_id: atTurnId,
        greeting_index: greetingIndex,
        author_note: authorNote,
      } as SessionMeta;
      saveSessionMeta(meta);
      saveTurns(forkSessionId, forkTurns);
      setSessions(listSessions());
      setSessionId(forkSessionId);
      setTurns(forkTurns);
      go({ view: "chat", id: forkSessionId });
      setPresetToast(tr("chat.forked"));
    },
    [authorNote, characters, go, greetingIndex, scene, sessionId, sessions, tr]
  );

  const onRegenerate = useCallback(
    async (turnId: string) => {
      const currentTurns = turnsRef.current;
      const idx = currentTurns.findIndex((t) => t.id === turnId);
      if (idx < 0) return;
      const target = currentTurns[idx];
      if (target.role !== "assistant") return;
      const speakerChar = characters.find((c) => c.id === target.speaker);
      if (!speakerChar || !sessionId) return;

      void inspector.scoreSkillsForTurn(turnId, idx, {
        turns_observed: 1,
        regenerated_within: 0,
        retconned_within: Infinity,
        deleted_related: false,
      });

      const isLast = idx === currentTurns.length - 1;
      const before = currentTurns.slice(0, idx);
      const maybeUser =
        before[before.length - 1]?.role === "user"
          ? before[before.length - 1]
          : undefined;

      if (isLast) {
        await runAssistantTurn(before, maybeUser, speakerChar, {
          skipWrites: true,
          asSwipeOf: target,
        });
      } else {
        setTurns(before);
        await runAssistantTurn(before, maybeUser, speakerChar, {
          skipWrites: true,
        });
      }
    },
    [characters, inspector, runAssistantTurn, sessionId]
  );

  const onSwipeChange = useCallback((turnId: string, newIndex: number) => {
    setTurns((ts) =>
      ts.map((t) => {
        if (t.id !== turnId) return t;
        const s = t.swipes ?? [];
        if (newIndex < 0 || newIndex >= s.length) return t;
        return { ...t, swipe_index: newIndex, content: s[newIndex] };
      })
    );
  }, []);

  const onContinue = useCallback(
    async (turnId: string) => {
      const currentTurns = turnsRef.current;
      const idx = currentTurns.findIndex((t) => t.id === turnId);
      if (idx < 0) return;
      const target = currentTurns[idx];
      if (target.role !== "assistant") return;
      const speakerChar = characters.find((c) => c.id === target.speaker);
      if (!speakerChar || !sessionId) return;
      await runAssistantTurn(currentTurns, undefined, speakerChar, {
        skipWrites: true,
        appendTo: target,
      });
    },
    [characters, runAssistantTurn, sessionId]
  );

  /** Asks again after a reply that never came. */
  const onRetry = useCallback(async (): Promise<void> => {
    const ts = turnsRef.current;
    const last = ts[ts.length - 1];
    const who = characters.find((c) => c.id === nextSpeakerId) ?? characters[0];
    if (last?.role !== "user" || !who) return;
    setErrorMsg(null);
    await runAssistantTurn(ts, last, who);
  }, [characters, nextSpeakerId, runAssistantTurn]);

  /** Lets someone in the scene speak without the player saying anything first. */
  const onLetSpeak = useCallback(
    async (id: string): Promise<void> => {
      const who = characters.find((c) => c.id === id);
      if (!who) return;
      setErrorMsg(null);
      await runAssistantTurn(turnsRef.current, undefined, who);
    },
    [characters, runAssistantTurn]
  );

  /** Three things the player could say next, going on from what they have
   *  typed so far. Empty when the model failed. */
  const onSuggestLines = useCallback(async (draft = ""): Promise<string[]> => {
    if (characters.length === 0) return [];
    if (needsProvider(config)) {
      setErrorMsg(tr("notice.noModel"));
      return [];
    }
    const me = currentPersona();
    const nameOf = (t: ChatTurn) => (t.role === "user" ? me.name : characters.find((c) => c.id === t.speaker)?.name ?? "Narrator");
    const history = turnsRef.current
      .slice(-8)
      .map((t) => `${nameOf(t)}: ${t.content}`)
      .join("\n\n");
    try {
      const reply = await providerRef.current.chat({
        model: modelRef.current,
        system:
          `You suggest what the USER, playing "${me.name}", could say next in a roleplay scene with ${characters.map((c) => `"${c.name}"`).join(", ")}. ` +
          (me.description ? `About ${me.name}: ${me.description}. ` : "") +
          "Give exactly three options, numbered 1 to 3, one per line, each at most one short sentence. Make them lead to different places: one warm, one that pushes the story, one unexpected. " +
          (draft ? `The user has started typing "${draft}". Every option must finish that line. ` : "") +
          "Write only what the user says or does, in the language of the scene. No explanations.",
        session_id: sessionId ?? undefined,
        messages: [{ role: "user", content: `SCENE SO FAR:\n\n${history || "(the scene has not begun yet)"}` }],
        max_tokens: limit("reply.impersonate_tokens"),
        sampling: samplingRef.current,
      });
      return parseSuggestions(reply.content);
    } catch (err) {
      setErrorMsg(tr("app.impersonateError", { error: err instanceof Error ? err.message : String(err) }));
      return [];
    }
  }, [characters, config, currentPersona, sessionId, tr]);

  // Export & Backup
  const onExportSession = useCallback(
    async (id: string) => {
      const meta = sessions.find((s) => s.id === id);
      if (!meta) return;
      await getSyncEngine()?.ensureLocal(`chronicler.session.${id}.turns`);
      const exportTurns = id === sessionId ? turnsRef.current : loadTurns(id);
      const storedChars = listCharacters();
      const chars = meta.character_ids
        .map((cid) => storedChars.find((c) => c.id === cid))
        .filter((c): c is Character => !!c);
      const md = exportSessionMarkdown(
        meta,
        exportTurns,
        chars,
        currentPersona().name
      );
      const safeTitle =
        meta.title.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-|-$/g, "") || "session";
      const date = new Date(meta.last_at).toISOString().slice(0, 10);
      downloadText(`chronicler-${safeTitle}-${date}.md`, md);
    },
    [currentPersona, sessionId, sessions]
  );

  const onExportBackup = useCallback(async () => {
    const allSessions = listSessions();
    await Promise.all(
      allSessions.map((m) =>
        getSyncEngine()?.ensureLocal(`chronicler.session.${m.id}.turns`)
      )
    );
    const bundled = allSessions.map((m) => ({
      meta: m,
      turns: loadTurns(m.id),
    }));
    const backup = buildBackup(config, listCharacters(), bundled);
    const date = new Date().toISOString().slice(0, 10);
    downloadText(
      `chronicler-backup-${date}.json`,
      JSON.stringify(backup, null, 2)
    );
  }, [config]);

  const onImportBackup = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      try {
        const text = await file.text();
        const backup = parseBackup(text);
        saveConfig(backup.config);
        setConfig(backup.config);
        rebuildRuntime(backup.config);
        for (const c of backup.characters) storeSaveCharacter(c);
        for (const s of backup.sessions) {
          saveSessionMeta(s.meta);
          saveTurns(s.meta.id, s.turns);
        }
        setSessions(listSessions());
        setLibraryCharacters(listCharacters());
        setPresetToast(
          tr("app.backupRestored", {
            characters: backup.characters.length,
            sessions: backup.sessions.length,
          })
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(tr("app.backupFailed", { msg }));
      }
    },
    [rebuildRuntime, tr]
  );

  const onSaveSettings = useCallback(
    (cfg: ChroniclerConfig) => {
      saveConfig(cfg);
      setConfig(cfg);
      rebuildRuntime(cfg);
    },
    [rebuildRuntime]
  );

  /** Goes back to the latest save with this character. False if there is none. */
  const continueWith = useCallback(
    (id: string): boolean => {
      const latest = sessions.filter((s) => s.character_ids.includes(id)).sort((a, b) => b.last_at.localeCompare(a.last_at))[0];
      if (latest) go({ view: "chat", id: latest.id });
      return !!latest;
    },
    [go, sessions]
  );

  const onDeleteLibraryCharacter = useCallback((id: string) => {
    deleteCharacter(id);
    setLibraryCharacters(listCharacters());
    void removeArt((k) => k.startsWith(`sprite:${id}:`));
  }, []);

  const onSaveEditedCharacter = useCallback((updated: Character): void => {
    keepCharacter(updated);
    setCharacters((cs) => cs.map((c) => (c.id === updated.id ? withWorlds([updated], sessionWorldIds)[0] : c)));
    if (updated.system_prompt) {
      setSystemPrompts((p) => ({
        ...p,
        [updated.id]: updated.system_prompt as string,
      }));
    }
  }, [keepCharacter, sessionWorldIds]);

  // Global keyboard shortcuts
  useKeyboardShortcuts({
    onEscape: () => {
      if (helpOpen) setHelpOpen(false);
      else if (searchOpen) {
        setSearchOpen(false);
        setHighlightTurnId(undefined);
      } else if (thinking) stopGeneration();
    },
    onFocusInput: () => {
      const ta = document.querySelector<HTMLTextAreaElement>(
        "textarea[data-chat-input]"
      );
      ta?.focus();
    },
    onRegenerateLast: () => {
      if (route?.view !== "chat" || thinking) return;
      const last = turnsRef.current[turnsRef.current.length - 1];
      if (last?.role === "assistant") void onRegenerate(last.id);
      else if (last?.role === "user") void onRetry();
    },
    onSearch: () => setSearchOpen((v) => !v),
    onHelp: () => setHelpOpen(true),
  });

  // Memoized HUD & ChatPane props so streaming text doesn't churn sibling trees
  const speakerNames = useMemo(
    () => ({
      ...Object.fromEntries(characters.map((c) => [c.id, c.name])),
      user: currentPersona().name,
    }),
    [characters, currentPersona]
  );

  const speakerAvatars = useMemo(
    () => ({
      ...generatedPortraits,
      ...Object.fromEntries(
        characters
          .filter((c) => c.avatar_url)
          .map((c) => [c.id, c.avatar_url as string])
      ),
    }),
    [characters, generatedPortraits]
  );

  const visionProp = useMemo(() => {
    const vp = providerForRole(config, "vision");
    if (!vp) return undefined;
    return {
      label: `${vp.model}${isLocalProvider(vp) ? tr("app.local") : ""}`,
      describe: describeAttachedImage,
    };
  }, [config, describeAttachedImage, tr]);

  const onEditChapter = useCallback(
    (id: string, text: string) =>
      updateChronicle(editChapter(chronicleRef.current, id, text)),
    [updateChronicle]
  );

  const onDeleteChapter = useCallback(
    (id: string) => updateChronicle(deleteChapter(chronicleRef.current, id)),
    [updateChronicle]
  );

  const onEditEarlier = useCallback(
    (text: string) => updateChronicle(editEarlier(chronicleRef.current, text)),
    [updateChronicle]
  );

  const onRebuildChronicle = useCallback(() => {
    if (sessionId) clearChronicle(sessionId);
    updateChronicle(emptyStory());
    window.setTimeout(() => void extendChronicle(), 50);
  }, [extendChronicle, sessionId, updateChronicle]);

  const onDismissDeed = useCallback(
    (id: string) => {
      const next = dismissDeed(ledgerRef.current, id);
      ledgerRef.current = next;
      setLedger(next);
      if (sessionId) saveLedger(sessionId, next);
    },
    [sessionId]
  );

  const onChangeSceneBoard = useCallback(
    (next: SceneState) => {
      setSceneBoard(next);
      if (sessionId) saveScene(sessionId, next);
    },
    [sessionId]
  );

  const onClearSceneBoard = useCallback(() => {
    setSceneBoard(emptySceneState());
    if (sessionId) clearScene(sessionId);
  }, [sessionId]);

  const onJumpToTurnFromSearch = useCallback((turnId: string) => {
    setHighlightTurnId(turnId);
    const el = document.getElementById(`turn-${turnId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const onJumpToSessionFromSearch = useCallback(
    async (newSessionId: string, turnId: string) => {
      if (newSessionId !== liveSessionRef.current) await switchSession(newSessionId);
      go({ view: "chat", id: newSessionId });
      setHighlightTurnId(turnId);
      setTimeout(() => document.getElementById(`turn-${turnId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    },
    [go, switchSession]
  );

  return {
    // State
    config,
    route,
    go,
    fresh,
    opening: inSave && booted && !!wantedSave && wantedSave !== sessionId ? wantedSave : undefined,
    booted,
    helpOpen,
    setHelpOpen,
    searchOpen,
    setSearchOpen,
    lastPromptCapture,
    characters,
    sessionId,
    nextSpeakerId,
    setNextSpeakerId,
    turns,
    thinking,
    streamingText,
    streamingFor,
    highlightTurnId,
    setHighlightTurnId,
    recap,
    errorMsg,
    setErrorMsg,
    busyAction,
    presetToast,
    activePresetId,
    activeIntensityId,
    authorNote,
    setAuthorNote,
    authorNoteDepth,
    setAuthorNoteDepth,
    greetingIndex,
    sessions,
    libraryCharacters,
    worlds,
    sceneBoard,
    sceneUpdating,
    ledger,
    chronicle,
    chronicleBusy,
    backdropUrl,
    imageStatus,
    redrawBackdrop,
    speakerNames,
    speakerAvatars,
    drawSprite,
    visionProp,

    // Refs needed by child modals/HUD
    clientRef,
    mcpRegistryRef,
    sceneTrackerRef,
    ledgerTrackerRef,
    chronicleWriterRef,
    grimoireHostRef,
    grimoireSlashCommands,
    grimoireVersion,

    // Sub-domains
    inspector,
    audit,

    // Handlers
    addCard,
    addDemo,
    startGame,
    startStory,
    continueWith,
    inviteCharacter,
    createWorld,
    updateWorld,
    setWorldCharacters,
    deleteWorld,
    onRetry,
    onLetSpeak,
    onSuggestLines,
    currentPersona,
    applyWizardPatch,
    dismissWizard,
    effectiveIntensitySnippet,
    isIntensityDefault,
    onIntensitySelect,
    onIntensitySaveSnippet,
    onIntensityResetSnippet,
    onPickPreset,
    onSwitchPersona,
    onRenameSession,
    onDeleteSession,
    onChangeGreeting,
    onSlashCommand,
    onPacingChange,
    stopGeneration,
    onSend,
    onEditMessage,
    onDeleteMessage,
    onForkSession,
    onRegenerate,
    onSwipeChange,
    onContinue,
    onExportSession,
    onExportBackup,
    onImportBackup,
    onSaveSettings,
    onDeleteLibraryCharacter,
    onSaveEditedCharacter,
    onEditChapter,
    onDeleteChapter,
    onEditEarlier,
    onRebuildChronicle,
    onDismissDeed,
    onChangeSceneBoard,
    onClearSceneBoard,
    onJumpToTurnFromSearch,
    onJumpToSessionFromSearch,
  };
}
