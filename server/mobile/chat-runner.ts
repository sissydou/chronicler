// Headless chat & character engine for the Mobile API (/api/v1/*).
// Reuses Chronicler's real Orchestrator, YantrikClient, card parser, and
// multi-provider runtime directly in Node so iOS gets full memory + lorebook
// + anti-confabulation parity with the Web UI.

import { createHash, randomUUID } from "node:crypto";
import {
  activePersona,
  activeProvider,
  type ChroniclerConfig,
} from "../../src/lib/config";
import { createCharacter, promptOf } from "../../src/lib/cards/character";
import { fillNames } from "../../src/lib/cards/names";
import { parseCard } from "../../src/lib/cards/parser";
import {
  DEFAULT_INTENSITY_ID,
  INTENSITIES,
  type IntensityId,
} from "../../src/lib/intensity/registry";
import { Orchestrator } from "../../src/lib/orchestrator";
import { groupScene, soloScene, type Scene } from "../../src/lib/orchestrator/scene";
import {
  defaultTokenBudget,
  type Character,
  type ChatTurn,
  type TurnAttachment,
} from "../../src/lib/orchestrator/types";
import { setDirectProxyFetch } from "../../src/lib/providers";
import {
  createRuntimeServices,
  type RuntimeServices,
} from "../../src/lib/runtime/factory";
import {
  DEFAULT_PRESET_ID,
  resolvePreset,
  type PresetId,
} from "../../src/lib/sampling/presets";
import { renderSceneStatus } from "../../src/lib/scene/state";
import { metaFromScene, type SessionMeta } from "../../src/lib/session/store";
import {
  WINDOW,
  historyStart,
  renderChronicle,
  resolveCovered,
} from "../../src/lib/story/chronicle";
import { InMemoryTransport } from "../../src/lib/yantrikdb/memory-transport";
import { YantrikClient } from "../../src/lib/yantrikdb/client";
import type { ServerConfigStore } from "./config-store";
import type { MobileKvStore } from "./kv-adapter";
import type { SseStream } from "./sse";
import type { StorageLike } from "./types";

export interface SendMessageInput {
  mode?: "send" | "regenerate" | "continue";
  content?: string;
  attachment_ids?: string[];
  target_turn_id?: string | null;
  speaker_id?: string | null;
  ooc?: boolean;
}

interface ActiveGeneration {
  controller: AbortController;
  assistantTurnId: string;
  startedAt: number;
}

export class MobileChatRunner {
  private active = new Map<string, ActiveGeneration>();
  private runtimeKey = "";
  private cachedRuntime: RuntimeServices | null = null;
  private sharedMemoryClient: YantrikClient | null = null;

  constructor(
    private readonly storage: StorageLike,
    private readonly kv: MobileKvStore,
    private readonly configStore: ServerConfigStore
  ) {
    setDirectProxyFetch(true);
  }

  isGenerating(sessionId: string): boolean {
    return this.active.has(sessionId);
  }

  abort(sessionId: string): boolean {
    const job = this.active.get(sessionId);
    if (!job) return false;
    job.controller.abort();
    return true;
  }

  private runtimeFingerprint(cfg: ChroniclerConfig, sessionPersonaId?: string): string {
    return JSON.stringify({
      yantrikdb: cfg.yantrikdb,
      active_provider_id: cfg.active_provider_id,
      extraction_provider_id: cfg.extraction_provider_id,
      providers: cfg.providers,
      active_persona_id: sessionPersonaId ?? cfg.active_persona_id,
      user_personas: cfg.user_personas,
    });
  }

  async getRuntime(sessionPersonaId?: string): Promise<{
    cfg: ChroniclerConfig;
    runtime: RuntimeServices;
  }> {
    const cfg = await this.configStore.load();
    const fp = this.runtimeFingerprint(cfg, sessionPersonaId);
    if (this.cachedRuntime && this.runtimeKey === fp) {
      return { cfg, runtime: this.cachedRuntime };
    }
    const runtime = createRuntimeServices(cfg, {
      currentSession: () => null,
      sessionPersonaId,
    });
    // Preserve in-memory YantrikDB across config tweaks when running in memory mode.
    if (cfg.yantrikdb.kind === "memory") {
      if (!this.sharedMemoryClient) {
        this.sharedMemoryClient = new YantrikClient(new InMemoryTransport());
      }
      runtime.client = this.sharedMemoryClient;
    }
    this.cachedRuntime = runtime;
    this.runtimeKey = fp;
    return { cfg, runtime };
  }

  async checkYantrikHealth(): Promise<{ connected: boolean; mode: "mcp" | "memory" }> {
    const { cfg, runtime } = await this.getRuntime();
    if (cfg.yantrikdb.kind === "memory") {
      return { connected: true, mode: "memory" };
    }
    try {
      await Promise.race([
        runtime.client.listMemoriesInNamespace("health-check", 1),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("yantrikdb health timeout")), 3000)
        ),
      ]);
      return { connected: true, mode: "mcp" };
    } catch {
      return { connected: false, mode: "mcp" };
    }
  }

  async importCharacterCard(raw: Uint8Array | string): Promise<Character> {
    const { runtime } = await this.getRuntime();
    const parsed = await parseCard(raw);

    let avatarUrl = parsed.avatar_url;
    // For PNG cards, persist the binary as a content-addressed attachment so
    // mobile clients fetch it via /api/attachments/:id instead of giant base64.
    if (parsed.source === "png" && raw instanceof Uint8Array) {
      const buf = Buffer.from(raw);
      const hash = createHash("sha256").update(buf).digest("hex");
      const putRes = await this.storage.putAttachment(hash, buf);
      if (putRes.ok) {
        avatarUrl = `/api/attachments/${hash}`;
      }
    }

    const character = await createCharacter(runtime.client, {
      card: parsed.card,
      raw_json: parsed.raw_json,
      avatar_url: avatarUrl,
    });
    return this.kv.upsertCharacter(character);
  }

  async createSession(opts: {
    character_ids: string[];
    greeting_index?: number;
    persona_id?: string;
    title?: string;
    author_note?: string;
    author_note_depth?: number;
    preset_id?: string;
    intensity_id?: string;
  }): Promise<{ session: SessionMeta; turns: ChatTurn[] }> {
    const allChars = await this.kv.listCharacters();
    const chars = opts.character_ids
      .map((id) => allChars.find((c) => c.id === id))
      .filter((c): c is Character => Boolean(c));
    if (chars.length === 0) {
      throw Object.assign(new Error("No valid characters found for session"), {
        code: "NOT_FOUND",
        status: 404,
      });
    }

    const cfg = await this.configStore.load();
    const personaId = opts.persona_id ?? cfg.active_persona_id ?? activePersona(cfg).id;
    const persona =
      cfg.user_personas?.find((p) => p.id === personaId) ?? activePersona(cfg);

    const sessionId = `s-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
    const sceneObj: Scene =
      chars.length === 1
        ? soloScene(chars[0].id)
        : groupScene(chars.map((c) => c.id));

    const turns: ChatTurn[] = [];
    const primary = chars[0];
    const greetingIdx = opts.greeting_index ?? 0;
    const greeting =
      greetingIdx >= 0 ? primary.greetings?.[greetingIdx] : undefined;
    if (greeting && greeting.trim().length > 0) {
      const renderedGreeting = fillNames(greeting, primary.name, persona.name || "You");
      turns.push({
        id: randomUUID(),
        role: "assistant",
        speaker: primary.id,
        content: renderedGreeting,
        created_at: new Date().toISOString(),
        session_id: sessionId,
        swipes: [renderedGreeting],
        swipe_index: 0,
      });
    }

    const meta = metaFromScene(sessionId, sceneObj, chars, turns, {
      greeting_index: greetingIdx,
      persona_id: persona.id,
      preset_id: opts.preset_id ?? cfg.default_preset_id ?? DEFAULT_PRESET_ID,
      intensity_id: opts.intensity_id ?? cfg.default_intensity_id ?? DEFAULT_INTENSITY_ID,
      author_note: opts.author_note,
      author_note_depth: opts.author_note_depth,
      title: opts.title,
    });

    await this.kv.saveTurns(sessionId, turns);
    await this.kv.saveSessionMeta(meta);
    return { session: meta, turns };
  }

  private sceneFromMeta(meta: SessionMeta): Scene {
    return {
      id: meta.scene_id || `scene-${meta.id}`,
      participants:
        meta.scene_participants?.length > 0
          ? meta.scene_participants
          : ["user", ...meta.character_ids],
      kind: meta.scene_kind === "group" ? "group" : "solo",
      created_at: meta.scene_created_at || meta.created_at,
    };
  }

  private async resolveAttachments(ids: string[] | undefined): Promise<TurnAttachment[] | undefined> {
    if (!ids || ids.length === 0) return undefined;
    const out: TurnAttachment[] = [];
    for (const id of ids) {
      const att = await this.storage.getAttachment(id);
      if (!att) continue;
      out.push({
        id,
        kind: "image",
        mime: att.mime,
        width: 0,
        height: 0,
        description: "[shared image]",
      });
    }
    return out.length > 0 ? out : undefined;
  }

  /** Run a streaming turn (send / regenerate / continue).
   *  Deliberately does NOT abort when the SSE socket disconnects so iPhone
   *  backgrounding never truncates a reply. Only explicit abort() cancels. */
  async runMessageStream(
    sessionId: string,
    input: SendMessageInput,
    sse: SseStream
  ): Promise<void> {
    const mode = input.mode ?? "send";
    if (this.active.has(sessionId)) {
      sse.send("error", {
        code: "GENERATION_BUSY",
        message: "A reply is already being generated for this session.",
      });
      sse.end();
      return;
    }

    const meta = await this.kv.getSession(sessionId);
    if (!meta) {
      sse.send("error", { code: "NOT_FOUND", message: "Session not found." });
      sse.end();
      return;
    }

    const allChars = await this.kv.listCharacters();
    const sessionChars = meta.character_ids
      .map((id) => allChars.find((c) => c.id === id))
      .filter((c): c is Character => Boolean(c));
    if (sessionChars.length === 0) {
      sse.send("error", {
        code: "NOT_FOUND",
        message: "Character for this session no longer exists.",
      });
      sse.end();
      return;
    }

    const speakerChar =
      (input.speaker_id
        ? sessionChars.find((c) => c.id === input.speaker_id)
        : undefined) ?? sessionChars[0];

    const controller = new AbortController();
    const assistantTurnId = randomUUID();
    this.active.set(sessionId, {
      controller,
      assistantTurnId,
      startedAt: Date.now(),
    });

    try {
      const { cfg, runtime } = await this.getRuntime(meta.persona_id);
      const turns = await this.kv.loadTurns(sessionId);
      const sceneObj = this.sceneFromMeta(meta);
      const sceneState = await this.kv.loadScene(sessionId);
      const chronicle = await this.kv.loadChronicle(sessionId);

      let userTurn: ChatTurn | undefined;
      let historyForModel: ChatTurn[] = turns;
      let regenerateTargetIdx = -1;
      let continueTargetIdx = -1;

      if (mode === "send") {
        const rawText = (input.content ?? "").trim();
        const attachments = await this.resolveAttachments(input.attachment_ids);
        if (!rawText && (!attachments || attachments.length === 0)) {
          sse.send("error", {
            code: "BAD_REQUEST",
            message: "Message content or attachment_ids is required.",
          });
          sse.end();
          return;
        }
        const content = input.ooc && !rawText.startsWith("((") ? `((OOC: ${rawText}))` : rawText;
        userTurn = {
          id: randomUUID(),
          role: "user",
          speaker: "user",
          content,
          created_at: new Date().toISOString(),
          session_id: sessionId,
          ...(attachments ? { attachments } : {}),
        };
        const withUser = [...turns, userTurn];
        await this.kv.saveTurns(sessionId, withUser);
        const updatedMeta = metaFromScene(sessionId, sceneObj, sessionChars, withUser, {
          prev: meta,
        });
        await this.kv.saveSessionMeta(updatedMeta);
        historyForModel = turns; // Orchestrator appends req.user_message itself
        sse.send("turn_created", {
          user_turn: userTurn,
          assistant_turn_id: assistantTurnId,
        });
      } else if (mode === "regenerate") {
        regenerateTargetIdx = input.target_turn_id
          ? turns.findIndex((t) => t.id === input.target_turn_id && t.role === "assistant")
          : findLastIndex(turns, (t) => t.role === "assistant");
        if (regenerateTargetIdx < 0) {
          sse.send("error", {
            code: "NOT_FOUND",
            message: "No assistant turn found to regenerate.",
          });
          sse.end();
          return;
        }
        const beforeTarget = turns.slice(0, regenerateTargetIdx);
        const maybeUser = beforeTarget[beforeTarget.length - 1];
        if (maybeUser?.role === "user") {
          userTurn = maybeUser;
          historyForModel = beforeTarget.slice(0, -1);
        } else {
          historyForModel = beforeTarget;
        }
        sse.send("turn_created", {
          user_turn: userTurn ?? null,
          assistant_turn_id: turns[regenerateTargetIdx].id,
        });
      } else if (mode === "continue") {
        continueTargetIdx = input.target_turn_id
          ? turns.findIndex((t) => t.id === input.target_turn_id && t.role === "assistant")
          : findLastIndex(turns, (t) => t.role === "assistant");
        if (continueTargetIdx < 0) {
          sse.send("error", {
            code: "NOT_FOUND",
            message: "No assistant turn found to continue.",
          });
          sse.end();
          return;
        }
        historyForModel = turns.slice(0, continueTargetIdx + 1);
        sse.send("turn_created", {
          user_turn: null,
          assistant_turn_id: turns[continueTargetIdx].id,
        });
      }

      // Compute effective sampling from active provider + session preset
      const activeProv = activeProvider(cfg);
      const presetId = (meta.preset_id ?? cfg.default_preset_id ?? DEFAULT_PRESET_ID) as PresetId;
      const presetSampling = activeProv ? resolvePreset(presetId, activeProv).sampling : undefined;
      const sampling = presetSampling ?? runtime.sampling;

      const intensityId = (meta.intensity_id ?? cfg.default_intensity_id ?? DEFAULT_INTENSITY_ID) as IntensityId;
      const intensitySnippet = INTENSITIES[intensityId]?.default_snippet ?? "";

      const orchestrator = new Orchestrator({
        client: runtime.client,
        provider: runtime.provider,
        model: runtime.model,
        extractor: runtime.extractor,
        userPersona: runtime.persona,
        sampling,
        maxResponseTokens: activeProv?.max_response_tokens,
        getRecentTurns: async () => {
          const covered =
            cfg.story_summary === false || !chronicle
              ? 0
              : resolveCovered(historyForModel, chronicle);
          return covered > 0
            ? historyForModel.slice(historyStart(historyForModel.length, covered))
            : historyForModel.slice(-WINDOW);
        },
      });

      sse.send("status", { phase: "retrieving_memory" });

      const systemPrompt = speakerChar.system_prompt || promptOf(speakerChar);
      let streamedAny = false;

      const result = await orchestrator.turn(
        {
          session_id: sessionId,
          user_id: "user",
          speaker: speakerChar.id,
          user_message: userTurn,
          character: speakerChar,
          token_budget: defaultTokenBudget(),
        },
        systemPrompt,
        sceneObj,
        {
          skipWrites: mode !== "send",
          authorNote: meta.author_note,
          authorNoteDepth: meta.author_note_depth,
          intensitySnippet: intensitySnippet || undefined,
          sceneStatus: sceneState ? renderSceneStatus(sceneState) : undefined,
          storySoFar:
            cfg.story_summary !== false && chronicle
              ? renderChronicle(chronicle) || undefined
              : undefined,
          signal: controller.signal,
          onChunk: (chunk) => {
            if (!streamedAny) {
              streamedAny = true;
              sse.send("status", { phase: "generating" });
            }
            sse.send("delta", { text: chunk });
          },
        }
      );

      // Emit any tool invocations recorded during the turn
      for (const inv of result.tool_invocations) {
        sse.send("tool", {
          name: inv.qualifiedName,
          state: "done",
          summary:
            inv.result.kind === "text"
              ? inv.result.text.slice(0, 200)
              : inv.result.kind === "error"
              ? inv.result.message
              : inv.result.kind,
        });
      }

      // If the provider did not stream (e.g. tool loop or non-streaming provider),
      // still emit the text as a delta so the client sees it before `done`.
      if (!streamedAny && result.assistant_turn.content) {
        sse.send("delta", { text: result.assistant_turn.content });
      }

      // Persist final turn state back to KV
      const latestTurns = await this.kv.loadTurns(sessionId);
      let finalTurn: ChatTurn;
      let nextTurns: ChatTurn[];

      if (mode === "regenerate" && regenerateTargetIdx >= 0 && latestTurns[regenerateTargetIdx]) {
        const existing = latestTurns[regenerateTargetIdx];
        const prevSwipes = existing.swipes?.length ? [...existing.swipes] : [existing.content];
        prevSwipes.push(result.assistant_turn.content);
        finalTurn = {
          ...existing,
          content: result.assistant_turn.content,
          swipes: prevSwipes,
          swipe_index: prevSwipes.length - 1,
        };
        nextTurns = [...latestTurns];
        nextTurns[regenerateTargetIdx] = finalTurn;
      } else if (mode === "continue" && continueTargetIdx >= 0 && latestTurns[continueTargetIdx]) {
        const existing = latestTurns[continueTargetIdx];
        const mergedContent = existing.content
          ? `${existing.content}${result.assistant_turn.content}`
          : result.assistant_turn.content;
        const prevSwipes = existing.swipes?.length ? [...existing.swipes] : [existing.content];
        const idx = existing.swipe_index ?? prevSwipes.length - 1;
        prevSwipes[idx] = mergedContent;
        finalTurn = {
          ...existing,
          content: mergedContent,
          swipes: prevSwipes,
          swipe_index: idx,
        };
        nextTurns = [...latestTurns];
        nextTurns[continueTargetIdx] = finalTurn;
      } else {
        finalTurn = {
          ...result.assistant_turn,
          id: assistantTurnId,
          swipes: [result.assistant_turn.content],
          swipe_index: 0,
        };
        nextTurns = [...latestTurns, finalTurn];
      }

      await this.kv.saveTurns(sessionId, nextTurns);
      const finalMeta = metaFromScene(sessionId, sceneObj, sessionChars, nextTurns, {
        prev: meta,
      });
      await this.kv.saveSessionMeta(finalMeta);

      if (mode === "send") {
        sse.send("status", { phase: "writing_memory" });
      }
      // Let background memory writes finish (non-fatal if they fail)
      await result.writes_promise.catch(() => undefined);

      const capture = orchestrator.getLastPromptCapture();
      sse.send("done", {
        assistant_turn: finalTurn,
        session: finalMeta,
        usage: {
          prompt_tokens: capture?.token_estimate.total ?? result.token_usage,
          completion_tokens: Math.ceil(finalTurn.content.length / 4),
        },
      });
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError");
      if (isAbort) {
        sse.send("error", { code: "ABORTED", message: "Generation aborted." });
      } else {
        const message = err instanceof Error ? err.message : String(err);
        sse.send("error", { code: "UPSTREAM_ERROR", message });
      }
    } finally {
      this.active.delete(sessionId);
      sse.end();
    }
  }
}

function findLastIndex<T>(arr: T[], pred: (item: T) => boolean): number {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (pred(arr[i])) return i;
  }
  return -1;
}
