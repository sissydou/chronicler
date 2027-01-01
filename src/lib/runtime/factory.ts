import { YantrikClient, type YantrikDBTransport } from "../yantrikdb/client";
import { InMemoryTransport } from "../yantrikdb/memory-transport";
import { McpTransport } from "../yantrikdb/mcp-transport";
import {
  AnthropicProvider,
  GeminiProvider,
  OllamaProvider,
  OpenAICompatProvider,
  type LlmProvider,
  type SamplingOptions,
} from "../providers";
import { MockProvider } from "../providers/mock";
import { LlmGate, gateBackground, gateChat, shouldGate } from "../providers/gate";
import {
  HybridExtractor,
  LlmExtractor,
  RegexExtractor,
  type Extractor,
} from "../orchestrator/extract";
import { ConflictVerifier } from "../orchestrator/verify-conflict";
import { SkillFormer } from "../orchestrator/skill-former";
import { DriftFormer } from "../orchestrator/relationship-drift";
import { PreferenceFormer } from "../orchestrator/preference-former";
import { CoreTraitVerifier } from "../skills/core-trait-verifier";
import { CoreTraitPromoter } from "../skills/core-trait-promoter";
import { SelfModelGenerator } from "../identity/self-model-generator";
import { SceneTracker } from "../scene/tracker";
import { LedgerTracker } from "../scene/ledger-tracker";
import { ChapterWriter } from "../story/chronicler";
import { SkillOutcomeTracker } from "../orchestrator/skill-outcomes";
import {
  activePersona,
  activeProvider,
  extractionProvider,
  type ChroniclerConfig,
  type ProviderConfigEntry,
  type UserPersona,
} from "../config";
import type { ChatTurn } from "../orchestrator/types";
import type { PacingLevel } from "../scene/pacing";
import type { ToolInvocation } from "../orchestrator/tool-loop";
import type { InspectorMemory } from "../../components/Inspector/MemoryInspector";
import type {
  ThinkConflict,
  ThinkTrigger,
} from "../../components/Inspector/ThinkPanel";

export function buildTransport(cfg: ChroniclerConfig): YantrikDBTransport {
  if (cfg.yantrikdb.kind === "mcp" && cfg.yantrikdb.mcp) {
    return new McpTransport({
      kind: cfg.yantrikdb.mcp.kind,
      url: cfg.yantrikdb.mcp.url,
      authToken: cfg.yantrikdb.mcp.authToken,
    });
  }
  return new InMemoryTransport();
}

/** True for a model server on this machine or the local network — somewhere a
 *  private photo is not leaving the player's own hands. */
export function isLocalProvider(p: ProviderConfigEntry): boolean {
  if (p.kind !== "ollama" && p.kind !== "openai-compat") return false;
  const host = (() => {
    try {
      return new URL(p.base_url ?? "http://localhost").hostname;
    } catch {
      return "";
    }
  })();
  return (
    /^(localhost|127\.|\[?::1\]?|host\.docker\.internal|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
      host
    ) || host.endsWith(".local")
  );
}

export function buildProvider(
  p: ProviderConfigEntry,
  currentSession?: () => string | null
): LlmProvider {
  if (p.kind === "anthropic") {
    return new AnthropicProvider(p.api_key, p.base_url || undefined);
  }
  if (p.kind === "gemini") {
    return new GeminiProvider(
      p.api_key,
      p.base_url ?? "https://generativelanguage.googleapis.com/v1beta"
    );
  }
  if (p.kind === "ollama") {
    return new OllamaProvider(
      p.base_url ?? "http://host.docker.internal:11434",
      p.label,
      p.disable_thinking ?? false,
      p.context_window
    );
  }
  if (p.kind === "openai-compat") {
    return new OpenAICompatProvider(
      p.base_url ?? "https://api.openai.com/v1",
      p.api_key,
      p.label,
      p.disable_thinking ?? false,
      p.thinking_style,
      currentSession
    );
  }
  return new MockProvider();
}

export interface RuntimeServices {
  transport: YantrikDBTransport;
  client: YantrikClient;
  provider: LlmProvider;
  extractor: Extractor;
  model: string;
  sampling: SamplingOptions | undefined;
  persona: UserPersona;
  conflictVerifier: ConflictVerifier | null;
  skillFormer: SkillFormer | null;
  driftFormer: DriftFormer | null;
  preferenceFormer: PreferenceFormer | null;
  coreTraitVerifier: CoreTraitVerifier | null;
  coreTraitPromoter: CoreTraitPromoter | null;
  selfModelGenerator: SelfModelGenerator | null;
  sceneTracker: SceneTracker | null;
  ledgerTracker: LedgerTracker | null;
  chronicleWriter: ChapterWriter | null;
  skillTracker: SkillOutcomeTracker;
}

export function createRuntimeServices(
  cfg: ChroniclerConfig,
  opts: {
    currentSession: () => string | null;
    sessionPersonaId?: string;
  }
): RuntimeServices {
  const transport = buildTransport(cfg);
  const client = new YantrikClient(transport);
  const p = activeProvider(cfg);
  const rawProvider = p ? buildProvider(p, opts.currentSession) : new MockProvider();
  const xp = extractionProvider(cfg);
  const gate = shouldGate(p, xp, isLocalProvider) ? new LlmGate() : null;
  const provider = gate ? gateChat(rawProvider, gate) : rawProvider;
  const model = p?.model ?? "mock";

  let extractor: Extractor = new RegexExtractor();
  let conflictVerifier: ConflictVerifier | null = null;
  let skillFormer: SkillFormer | null = null;
  let driftFormer: DriftFormer | null = null;
  let preferenceFormer: PreferenceFormer | null = null;
  let coreTraitVerifier: CoreTraitVerifier | null = null;
  let coreTraitPromoter: CoreTraitPromoter | null = null;
  let selfModelGenerator: SelfModelGenerator | null = null;
  let sceneTracker: SceneTracker | null = null;
  let ledgerTracker: LedgerTracker | null = null;
  let chronicleWriter: ChapterWriter | null = null;

  if (xp && xp.kind !== "mock") {
    const background = buildProvider(xp, opts.currentSession);
    const vp = gate ? gateBackground(background, gate) : background;
    extractor = new HybridExtractor(new LlmExtractor(vp, xp.model));
    conflictVerifier = new ConflictVerifier(vp, xp.model);
    skillFormer = new SkillFormer(client, vp, xp.model);
    driftFormer = new DriftFormer(client, vp, xp.model);
    preferenceFormer = new PreferenceFormer(client, vp, xp.model);
    coreTraitVerifier = new CoreTraitVerifier(vp, xp.model);
    coreTraitPromoter = new CoreTraitPromoter(client, coreTraitVerifier);
    selfModelGenerator = new SelfModelGenerator(vp, xp.model);
    sceneTracker = new SceneTracker(vp, xp.model);
    ledgerTracker = new LedgerTracker(vp, xp.model);
    chronicleWriter = new ChapterWriter(vp, xp.model);
  } else if (p && p.kind !== "mock") {
    conflictVerifier = new ConflictVerifier(rawProvider, p.model);
    skillFormer = new SkillFormer(client, rawProvider, p.model);
    driftFormer = new DriftFormer(client, rawProvider, p.model);
    preferenceFormer = new PreferenceFormer(client, rawProvider, p.model);
    coreTraitVerifier = new CoreTraitVerifier(rawProvider, p.model);
    coreTraitPromoter = new CoreTraitPromoter(client, coreTraitVerifier);
    selfModelGenerator = new SelfModelGenerator(rawProvider, p.model);
    sceneTracker = new SceneTracker(rawProvider, p.model);
    ledgerTracker = new LedgerTracker(rawProvider, p.model);
    chronicleWriter = new ChapterWriter(rawProvider, p.model);
  }

  const sampling: SamplingOptions | undefined = p
    ? {
        temperature: p.temperature,
        top_p: p.top_p,
        top_k: p.top_k,
        min_p: p.min_p,
        repetition_penalty: p.repetition_penalty,
      }
    : undefined;

  const sessionOverride = opts.sessionPersonaId
    ? cfg.user_personas?.find((entry) => entry.id === opts.sessionPersonaId)
    : undefined;
  const persona = sessionOverride ?? activePersona(cfg);

  return {
    transport,
    client,
    provider,
    extractor,
    model,
    sampling,
    persona,
    conflictVerifier,
    skillFormer,
    driftFormer,
    preferenceFormer,
    coreTraitVerifier,
    coreTraitPromoter,
    selfModelGenerator,
    sceneTracker,
    ledgerTracker,
    chronicleWriter,
    skillTracker: new SkillOutcomeTracker(client),
  };
}

export function filterVisibleTriggers(trigs: ThinkTrigger[]): ThinkTrigger[] {
  return trigs.filter((t) => t.trigger_type !== "redundancy");
}

export function filterVisibleConflicts(confs: ThinkConflict[]): ThinkConflict[] {
  return confs.filter((c) => {
    if (c.priority === "low" && c.conflict_type === "minor") return false;
    return true;
  });
}

export function inferTier(
  metaTier: string | undefined,
  namespace: string,
  importance: number
): InspectorMemory["tier"] {
  if (metaTier === "canon" || metaTier === "heuristic" || metaTier === "reflex") {
    return metaTier;
  }
  if (namespace.startsWith("session:")) return "reflex";
  if (namespace.startsWith("lorebook:")) return "canon";
  if (namespace.startsWith("world:")) return "canon";
  if (namespace.startsWith("character:")) {
    return importance >= 0.65 ? "canon" : "heuristic";
  }
  return "heuristic";
}

export function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

export function renderToolInvocation(inv: ToolInvocation): string {
  const headline = `🔧 **${inv.qualifiedName}** _(${inv.durationMs}ms)_`;
  const argLine =
    Object.keys(inv.args).length > 0
      ? `\n\n\`\`\`json\n${JSON.stringify(inv.args, null, 2)}\n\`\`\``
      : "";
  switch (inv.result.kind) {
    case "text":
      return `${headline}${argLine}\n\n${inv.result.text}`;
    case "image":
      return `${headline}${argLine}\n\n![${inv.toolName}](${inv.result.url})`;
    case "audio":
      return `${headline}${argLine}\n\n[audio: ${inv.result.url}](${inv.result.url})`;
    case "json":
      return `${headline}${argLine}\n\n\`\`\`json\n${safeJson(inv.result.data)}\n\`\`\``;
    case "error":
      return `${headline}${argLine}\n\n⚠ ${inv.result.message}`;
  }
}

export function exchangeNo(ts: ChatTurn[]): number {
  return ts.filter((t) => t.role === "assistant").length + 1;
}

export function pacingLevel(cfg: ChroniclerConfig): PacingLevel {
  return cfg.pacing ?? "gentle";
}
