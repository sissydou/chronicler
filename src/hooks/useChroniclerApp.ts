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
import type { DescribeUi } from "../components/Chat/ChatPane";
import { parseCard } from "../lib/cards/parser";
import { decomposeCard, buildSystemPrompt } from "../lib/cards/decompose";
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
import { DEMOS, type DemoKey } from "../lib/cards/demos";
import {
  DEFAULT_PRESET_ID,
  PRESETS,
  resolvePreset,
  samplingMatchesPreset,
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
import { soloScene, addParticipant, type Scene } from "../lib/orchestrator/scene";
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
  type SessionMeta,
} from "../lib/session/store";
import {
  exportSessionMarkdown,
  downloadText,
  buildBackup,
  parseBackup,
} from "../lib/session/export";
import type { ThinkTrigger } from "../components/Inspector/ThinkPanel";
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

const SIDEBAR_STORAGE_KEY = "chronicler:desktop-sidebar-open";

function readDesktopSidebarOpen(): boolean {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    return raw === null ? true : raw !== "0";
  } catch {
    return true;
  }
}

export function useChroniclerApp() {
  const { t: tr, localize } = useI18n();

  // Core app & UI shell state
  const [config, setConfig] = useState<ChroniclerConfig>(defaultConfig);
  const [view, setView] = useState<"library" | "chat">("chat");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptInspectorOpen, setPromptInspectorOpen] = useState(false);
  const [browseGrimoireOpen, setBrowseGrimoireOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingCharacterId, setEditingCharacterId] = useState<string | null>(null);
  const [lorebookCharacterId, setLorebookCharacterId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(
    readDesktopSidebarOpen
  );
  const [inspectorTab, setInspectorTab] = useState<string>("memory");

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
  const [highlightTurnId, setHighlightTurnId] = useState<string | undefined>(undefined);
  const [recap, setRecap] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [presetToast, setPresetToast] = useState<string | null>(null);

  // Per-session controls
  const [activePresetId, setActivePresetId] = useState<PresetId>(DEFAULT_PRESET_ID);
  const [activeIntensityId, setActiveIntensityId] =
    useState<IntensityId>(DEFAULT_INTENSITY_ID);
  const [intensitySnippetsVersion, setIntensitySnippetsVersion] = useState(0);
  const [activePersonaId, setActivePersonaId] = useState<string | null>(null);
  const [authorNote, setAuthorNote] = useState<string>("");
  const [authorNoteDepth, setAuthorNoteDepth] = useState<number>(0);
  const [authorNoteOpen, setAuthorNoteOpen] = useState(false);
  const [greetingIndex, setGreetingIndex] = useState<number>(0);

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

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // Sub-hooks
  const { grimoireHostRef, grimoireSlashCommands, grimoireVersion, onSlashCommand } =
    useGrimoireHost({
      clientRef,
      providerRef,
      modelRef,
      sessionId,
      setTurns,
    });

  const { generatedPortraits, backdropUrl, imageStatus, redrawBackdrop } =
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
    setHighlightTurnId,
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
    if (chars.length > 0) setView("library");
    if (shouldShowWizard(cfg)) {
      setWizardOpen(true);
    }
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
  ]);

  // Dismiss preset toast after 2.4s
  useEffect(() => {
    if (!presetToast) return;
    const t = setTimeout(() => setPresetToast(null), 2400);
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
    setWizardOpen(false);
  }, []);

  // Worlds CRUD
  const onCreateWorld = useCallback((): void => {
    const name = prompt(tr("app.nameThisWorld"), "Salt Coast")?.trim();
    if (!name) return;
    const world: World = {
      id: newWorldId(),
      name,
      created_at: new Date().toISOString(),
    };
    saveWorld(world);
    setWorlds(listWorlds());
  }, [tr]);

  const onEditWorld = useCallback(
    (id: string): void => {
      const w = worlds.find((x) => x.id === id);
      if (!w) return;
      const name = prompt(tr("app.renameWorld"), w.name)?.trim();
      if (!name || name === w.name) return;
      saveWorld({ ...w, name });
      setWorlds(listWorlds());
    },
    [tr, worlds]
  );

  const onDeleteWorld = useCallback(
    (id: string): void => {
      storeDeleteWorld(id);
      const updated = libraryCharacters.map((c) =>
        (c.world_ids ?? []).includes(id)
          ? { ...c, world_ids: (c.world_ids ?? []).filter((w) => w !== id) }
          : c
      );
      for (const c of updated) {
        if (c.world_ids !== libraryCharacters.find((x) => x.id === c.id)?.world_ids) {
          storeSaveCharacter(c);
        }
      }
      setLibraryCharacters(listCharacters());
      setWorlds(listWorlds());
    },
    [libraryCharacters]
  );

  const onEditWorldLorebook = useCallback((id: string): void => {
    setLorebookCharacterId(id);
  }, []);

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

  const isSamplingCustom = useMemo((): boolean => {
    const provider = activeProvider(config);
    if (!provider) return false;
    const resolved = resolvePreset(activePresetId, provider);
    const current = {
      temperature: provider.temperature,
      top_p: provider.top_p,
      top_k: provider.top_k,
      min_p: provider.min_p,
      repetition_penalty: provider.repetition_penalty,
    };
    return !samplingMatchesPreset(current, resolved);
  }, [activePresetId, config]);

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
  const addCharacter = useCallback(
    async (char: Character, systemPrompt: string) => {
      storeSaveCharacter({ ...char, system_prompt: systemPrompt });
      setLibraryCharacters(listCharacters());
      setCharacters((prev) => {
        if (prev.some((c) => c.id === char.id)) return prev;
        const next = [...prev, char];
        if (prev.length === 0) {
          const s = soloScene(char.id);
          setScene(s);
          setNextSpeakerId(char.id);
          startSession(clientRef.current, {
            user_id: "user",
            character_ids: [char.id],
            world_id: char.world_id,
          }).then((ss) => {
            setSessionId(ss.id);
            const greetings = char.greetings ?? [];
            if (greetings.length > 0) {
              setGreetingIndex(0);
              setTurns([
                {
                  id: crypto.randomUUID(),
                  role: "assistant",
                  speaker: char.id,
                  content: greetings[0],
                  created_at: new Date().toISOString(),
                  session_id: ss.id,
                },
              ]);
            }
          });
          void refreshRecapFor(char);
        } else {
          setScene((s) => (s ? addParticipant(s, char.id) : s));
        }
        return next;
      });
      setSystemPrompts((prev) => ({ ...prev, [char.id]: systemPrompt }));
    },
    [refreshRecapFor]
  );

  const startNewSessionForCharacter = useCallback(
    async (primary: Character): Promise<void> => {
      const s = soloScene(primary.id);
      setScene(s);
      setNextSpeakerId(primary.id);
      setAuthorNote("");
      setGreetingIndex(0);
      setRecap("");
      const ss = await startSession(clientRef.current, {
        user_id: "user",
        character_ids: [primary.id],
        world_id: primary.world_id,
      });
      setSessionId(ss.id);
      const greetings = primary.greetings ?? [];
      setTurns(
        greetings.length > 0
          ? [
              {
                id: crypto.randomUUID(),
                role: "assistant",
                speaker: primary.id,
                content: greetings[0],
                created_at: new Date().toISOString(),
                session_id: ss.id,
              },
            ]
          : []
      );
      await inspector.refreshMemories();
      await inspector.refreshThinkPanel(`character:${primary.id}`);
      void refreshRecapFor(primary);
    },
    [inspector, refreshRecapFor]
  );

  const onStartStory = useCallback(async (): Promise<void> => {
    const title = prompt(tr("app.titleThisStoryOptional"), "Untitled story")?.trim();
    if (title === undefined) return;
    const story = buildStoryCharacter({ title: title || undefined });
    storeSaveCharacter(story);
    setLibraryCharacters(listCharacters());
    setCharacters([story]);
    setSystemPrompts((p) => ({ ...p, [story.id]: story.system_prompt ?? "" }));
    setView("chat");
    await startNewSessionForCharacter(story);
  }, [startNewSessionForCharacter, tr]);

  const startNewSession = useCallback(async (): Promise<void> => {
    if (characters.length === 0) return;
    const primary = characters[0];
    const s = soloScene(primary.id);
    setScene(s);
    setNextSpeakerId(primary.id);
    setAuthorNote("");
    setGreetingIndex(0);
    const ss = await startSession(clientRef.current, {
      user_id: "user",
      character_ids: [primary.id],
      world_id: primary.world_id,
    });
    setSessionId(ss.id);
    const greetings = primary.greetings ?? [];
    setTurns(
      greetings.length > 0
        ? [
            {
              id: crypto.randomUUID(),
              role: "assistant",
              speaker: primary.id,
              content: greetings[0],
              created_at: new Date().toISOString(),
              session_id: ss.id,
            },
          ]
        : []
    );
    await refreshRecapFor(primary);
  }, [characters, refreshRecapFor]);

  const switchSession = useCallback(
    async (id: string): Promise<void> => {
      const meta = sessions.find((s) => s.id === id);
      if (!meta) return;
      await getSyncEngine()?.ensureLocal(`chronicler.session.${meta.id}.turns`);
      const stored = listCharacters();
      const chars = meta.character_ids
        .map((cid) => stored.find((c) => c.id === cid))
        .filter((c): c is Character => !!c);
      if (chars.length === 0) {
        setErrorMsg(tr("app.sessionOrphan", { title: meta.title }));
        return;
      }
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
    },
    [config, onPickPreset, refreshRecapFor, sessions, tr]
  );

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
        setSessionId(null);
        setTurns([]);
        setScene(null);
      }
    },
    [sessionId]
  );

  const onChangeGreeting = useCallback(
    (nextIdx: number) => {
      if (characters.length === 0) return;
      const primary = characters[0];
      const greetings = primary.greetings ?? [];
      if (!greetings[nextIdx]) return;
      setGreetingIndex(nextIdx);
      if (turns.length === 1 && turns[0].role === "assistant") {
        setTurns([{ ...turns[0], content: greetings[nextIdx] }]);
      }
    },
    [characters, turns]
  );

  const onImportCard = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setBusyAction(tr("app.importingCard", { file: file.name }));
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const parsed = await parseCard(bytes);
        const decomposed = await decomposeCard(
          clientRef.current,
          parsed.card,
          parsed.raw_json,
          { session_id: "import", user_id: "user" }
        );
        const char: Character = {
          id: decomposed.character_id,
          name: decomposed.name,
          world_id: decomposed.world_id,
          description: parsed.card.data.description,
          personality: parsed.card.data.personality,
          scenario: parsed.card.data.scenario,
          mes_example: parsed.card.data.mes_example,
          tags: parsed.card.data.tags,
          avatar_url: parsed.avatar_url,
          greetings: decomposed.greetings,
          raw_card: parsed.raw_json,
        };
        await addCharacter(char, buildSystemPrompt(parsed.card));
        void inspector.refreshMemories();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[chronicler] card import failed:", err);
        setErrorMsg(
          `${tr("app.cardImportFailed", { msg })} ${
            config.yantrikdb.kind === "mcp" ? tr("app.checkMemoryBackend") : ""
          }`.trim()
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addCharacter, config.yantrikdb.kind, inspector, tr]
  );

  const loadDemoCharacter = useCallback(
    async (which: DemoKey = "ren") => {
      const meta = DEMOS[which];
      if (!meta) return;
      setBusyAction(tr("app.demoLoading", { name: meta.label }));
      const fakeCard = meta.card;
      const rawJson = JSON.stringify(fakeCard);
      setErrorMsg(null);
      try {
        const decomposed = await decomposeCard(
          clientRef.current,
          fakeCard,
          rawJson,
          { session_id: "import", user_id: "user" }
        );
        const char: Character = {
          id: decomposed.character_id,
          name: fakeCard.data.name,
          world_id: decomposed.world_id,
          description: fakeCard.data.description,
          greetings: decomposed.greetings,
        };
        await addCharacter(char, buildSystemPrompt(fakeCard));
        void inspector.refreshMemories();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[chronicler] demo load failed:", err);
        setErrorMsg(
          `${tr("app.demoLoadFailed", { msg })} ${
            config.yantrikdb.kind === "mcp" ? tr("app.checkDemoBackend") : ""
          }`.trim()
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addCharacter, config.yantrikdb.kind, inspector, tr]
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
      const abort = new AbortController();
      abortRef.current = abort;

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
            onChunk: (_chunk, accumulated) => setStreamingText(accumulated),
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
        if (abort.signal.aborted) return;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[chronicler] turn failed:", err);
        setErrorMsg(tr("app.turnFailed", { msg }));
      } finally {
        if (abortRef.current === abort) abortRef.current = null;
        setThinking(false);
        setStreamingText(undefined);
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
          ok = window.confirm(
            tr("app.sendImageConfirm", { provider: vp.label, model: vp.model })
          );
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
    [config, currentSession, tr]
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
        title: `${sessions.find((s) => s.id === sessionId)?.title ?? "session"} ↱ fork`,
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
    },
    [authorNote, characters, greetingIndex, scene, sessionId, sessions]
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

  const onImpersonate = useCallback(
    async (currentDraft: string): Promise<string | null> => {
      if (characters.length === 0 || !scene) return null;
      const speakerChar = characters.find(
        (c) => c.id === (nextSpeakerId ?? characters[0].id)
      );
      if (!speakerChar) return null;
      const cur = currentPersona();
      const personaName = cur.name;
      const personaDesc = cur.description ?? "";
      const history = turnsRef.current
        .slice(-8)
        .map((t) => {
          const label = t.role === "user" ? personaName : speakerChar.name;
          return `${label}: ${t.content}`;
        })
        .join("\n\n");
      const system =
        `You are writing the next message for a USER playing as "${personaName}" in a roleplay scene with "${speakerChar.name}". ` +
        (personaDesc
          ? `Character info for the user you are playing: ${personaDesc}. `
          : "") +
        "Output ONLY the user's next message — no quotes, no meta commentary, no narration headers. " +
        "Keep it natural and in-scene, roughly 1-3 sentences. " +
        (currentDraft
          ? `Continue or rewrite this partial draft:\n${currentDraft}`
          : "Invent a natural next line.");
      try {
        const reply = await providerRef.current.chat({
          model: modelRef.current,
          system,
          session_id: sessionId ?? undefined,
          messages: [
            {
              role: "user",
              content:
                "SCENE SO FAR (last few turns):\n\n" +
                (history || "(no prior turns yet — open the scene)"),
            },
          ],
          max_tokens: limit("reply.impersonate_tokens"),
          sampling: samplingRef.current,
        });
        return reply.content.trim();
      } catch (err) {
        setErrorMsg(
          tr("app.impersonateError", {
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return null;
      }
    },
    [characters, currentPersona, nextSpeakerId, scene, sessionId, tr]
  );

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
        meta.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "session";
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
        alert(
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

  const onPickCharacterFromLibrary = useCallback(
    (id: string) => {
      const latest = sessions
        .filter((s) => s.character_ids.includes(id))
        .sort((a, b) => b.last_at.localeCompare(a.last_at))[0];
      if (latest) {
        setView("chat");
        void switchSession(latest.id);
      } else {
        const ch = libraryCharacters.find((c) => c.id === id);
        if (ch) {
          setCharacters([ch]);
          setSystemPrompts((p) => ({ ...p, [ch.id]: ch.system_prompt ?? "" }));
          setView("chat");
          void startNewSessionForCharacter(ch);
        }
      }
    },
    [libraryCharacters, sessions, startNewSessionForCharacter, switchSession]
  );

  const onNewSessionForCharacter = useCallback(
    (id: string) => {
      const ch = libraryCharacters.find((c) => c.id === id);
      if (!ch) return;
      setCharacters([ch]);
      setSystemPrompts((p) => ({ ...p, [ch.id]: ch.system_prompt ?? "" }));
      setView("chat");
      void startNewSessionForCharacter(ch);
    },
    [libraryCharacters, startNewSessionForCharacter]
  );

  const onDeleteLibraryCharacter = useCallback((id: string) => {
    deleteCharacter(id);
    setLibraryCharacters(listCharacters());
  }, []);

  const onSaveEditedCharacter = useCallback(async (updated: Character) => {
    storeSaveCharacter(updated);
    setLibraryCharacters(listCharacters());
    setCharacters((cs) => cs.map((c) => (c.id === updated.id ? updated : c)));
    if (updated.system_prompt) {
      setSystemPrompts((p) => ({
        ...p,
        [updated.id]: updated.system_prompt as string,
      }));
    }
  }, []);

  // Global keyboard shortcuts
  useKeyboardShortcuts({
    onEscape: () => {
      if (helpOpen) setHelpOpen(false);
      else if (searchOpen) {
        setSearchOpen(false);
        setHighlightTurnId(undefined);
      } else if (lorebookCharacterId) setLorebookCharacterId(null);
      else if (editingCharacterId) setEditingCharacterId(null);
      else if (promptInspectorOpen) setPromptInspectorOpen(false);
      else if (audit.auditOpen) audit.setAuditOpen(false);
      else if (browseGrimoireOpen) setBrowseGrimoireOpen(false);
      else if (settingsOpen) setSettingsOpen(false);
      else if (drawerOpen) setDrawerOpen(false);
      else if (authorNoteOpen) setAuthorNoteOpen(false);
    },
    onFocusInput: () => {
      const ta = document.querySelector<HTMLTextAreaElement>(
        "textarea[data-chat-input]"
      );
      ta?.focus();
    },
    onRegenerateLast: () => {
      const last = [...turnsRef.current]
        .reverse()
        .find((t) => t.role === "assistant");
      if (last) void onRegenerate(last.id);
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

  const characterAvatars = useMemo(
    () =>
      Object.fromEntries(
        libraryCharacters
          .filter((c) => c.avatar_url)
          .map((c) => [c.id, c.avatar_url as string])
      ),
    [libraryCharacters]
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
      await switchSession(newSessionId);
      setTimeout(() => {
        setHighlightTurnId(turnId);
        const el = document.getElementById(`turn-${turnId}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    },
    [switchSession]
  );

  return {
    // State
    config,
    view,
    setView,
    settingsOpen,
    setSettingsOpen,
    promptInspectorOpen,
    setPromptInspectorOpen,
    browseGrimoireOpen,
    setBrowseGrimoireOpen,
    helpOpen,
    setHelpOpen,
    searchOpen,
    setSearchOpen,
    wizardOpen,
    editingCharacterId,
    setEditingCharacterId,
    lorebookCharacterId,
    setLorebookCharacterId,
    drawerOpen,
    setDrawerOpen,
    desktopSidebarOpen,
    toggleDesktopSidebar,
    inspectorTab,
    setInspectorTab,
    lastPromptCapture,
    characters,
    sessionId,
    nextSpeakerId,
    setNextSpeakerId,
    turns,
    thinking,
    streamingText,
    highlightTurnId,
    setHighlightTurnId,
    recap,
    errorMsg,
    setErrorMsg,
    busyAction,
    presetToast,
    setPresetToast,
    activePresetId,
    isSamplingCustom,
    activeIntensityId,
    intensitySnippetsVersion,
    authorNote,
    setAuthorNote,
    authorNoteDepth,
    setAuthorNoteDepth,
    authorNoteOpen,
    setAuthorNoteOpen,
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
    characterAvatars,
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
    currentPersona,
    applyWizardPatch,
    dismissWizard,
    onCreateWorld,
    onEditWorld,
    onDeleteWorld,
    onEditWorldLorebook,
    onStartStory,
    effectiveIntensitySnippet,
    isIntensityDefault,
    onIntensitySelect,
    onIntensitySaveSnippet,
    onIntensityResetSnippet,
    onPickPreset,
    onSwitchPersona,
    startNewSession,
    switchSession,
    onRenameSession,
    onDeleteSession,
    onChangeGreeting,
    onImportCard,
    loadDemoCharacter,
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
    onImpersonate,
    onExportSession,
    onExportBackup,
    onImportBackup,
    onSaveSettings,
    onPickCharacterFromLibrary,
    onNewSessionForCharacter,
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
