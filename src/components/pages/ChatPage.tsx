import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor } from "../../lib/art/cast";
import { providerForRole } from "../../lib/config";
import { isPrivateAddress } from "../../lib/providers/where";
import { moodOf, MOODS, type Mood } from "../../lib/art/moods";
import { linesOf, nextDelay, startAt, STREAM_ID } from "../../lib/chat/lines";
import type { Character, ChatTurn } from "../../lib/orchestrator/types";
import { usePref } from "../../lib/ui/prefs";
import { Icon } from "../ui/icons";
import { Chips, NameTag, To } from "../ui/kit";
import { LoadingScreen } from "../ui/Loading";
import { Notices } from "../ui/Notices";
import { useAsk } from "../ui/Dialog";
import { useApp } from "./app-context";
import { ComposerBox, Picks } from "./chat/ComposerBox";
import { OPENERS } from "./chat/directives";
import { Drawer, type DrawerTab } from "./chat/Drawer";
import { Stage } from "./chat/Stage";
import { TurnCard, type TurnActions } from "./chat/TurnCard";
import { useComposer, type Composer } from "./chat/use-composer";

const NARRATOR = "#C9C6DA";
const CAN_HOVER = typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches;
const textOf = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

export function ChatPage() {
  const app = useApp();
  if (!app.sessionId || app.characters.length === 0) return <LoadingScreen />;
  return <Chat key={app.sessionId} />;
}

interface View {
  cast: Character[];
  composer: Composer;
  actions: TurnActions;
  /** Why there is no answer to the player's last words, if there is none. */
  failed: ReactNode;
  drawer: DrawerTab | null;
  setDrawer: (t: DrawerTab | null) => void;
  setMode: (m: "novel" | "scroll") => void;
}

function Chat() {
  const { t } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const composer = useComposer(app);
  const [mode, setMode] = usePref("chat-view", ["novel", "scroll"]);
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);

  const { characters, speakerAvatars } = app;
  const cast = useMemo(() => characters.map((c) => (c.avatar_url || !speakerAvatars[c.id] ? c : { ...c, avatar_url: speakerAvatars[c.id] })), [characters, speakerAvatars]);

  // The same functions for the whole visit, so that a reply being written does
  // not redraw everything said before it.
  const now = useRef({ app, ask, t });
  now.current = { app, ask, t };
  const actions = useMemo<TurnActions>(
    () => ({
      edit: (id, text) => now.current.app.onEditMessage(id, text),
      goOn: (id) => void now.current.app.onContinue(id),
      swipe: (id, to) => now.current.app.onSwipeChange(id, to),
      fork: (id) => void now.current.app.onForkSession(id),
      remove: (turn) => {
        const { app, ask, t } = now.current;
        void ask.confirm({ title: t("turn.deleteAsk"), body: t("turn.deleteBody"), action: t("turn.delete"), danger: true }).then((yes) => yes && app.onDeleteMessage(turn.id));
      },
      redo: (turn) => {
        const { app, ask, t } = now.current;
        const after = app.turns.length - 1 - app.turns.findIndex((x) => x.id === turn.id);
        if (after === 0) void app.onRegenerate(turn.id);
        else void ask.confirm({ title: t("turn.redoAsk"), body: t("turn.redoBody", { count: after }), action: t("turn.redo"), danger: true }).then((yes) => {
          if (yes) void app.onRegenerate(turn.id);
        });
      },
    }),
    []
  );

  const last = app.turns[app.turns.length - 1];
  const speaker = cast.find((c) => c.id === app.nextSpeakerId) ?? cast[0];
  const failed = last?.role === "user" && !app.thinking && (
    <div role="alert">
      <NameTag color={castColor(speaker)}>{speaker.name}</NameTag>
      <div className="c-box">
        <p className="v-line">{app.errorMsg ? t("play.failed") : t("play.stopped")}</p>
        <p className="c-hint" style={{ overflowWrap: "anywhere" }}>{app.errorMsg ?? t("play.stoppedHint")}</p>
        <div className="c-row" style={{ marginTop: 4 }}>
          <button type="button" className="c-link" onClick={() => void app.onRetry()}>
            {t("play.retry")}
          </button>
          {app.errorMsg && (
            <To to={{ view: "settings", tab: "models" }} className="c-link">
              {t("play.settings")}
            </To>
          )}
        </div>
      </div>
    </div>
  );

  // A line found by the search has to be on screen to be shown.
  const { highlightTurnId } = app;
  useEffect(() => {
    if (highlightTurnId && mode === "novel") setDrawer("log");
  }, [highlightTurnId, mode]);

  const view: View = { cast, composer, actions, failed, drawer, setDrawer, setMode };
  return (
    <div className="c-page v-page">
      <Notices quiet={!!failed} />
      {mode === "novel" ? <Novel {...view} /> : <Scroll {...view} />}
    </div>
  );
}

function Hud({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const app = useApp();
  return (
    <header className="v-hud">
      <To to={{ view: "library" }} label={t("play.leave")}>
        <Icon name="back" size={22} />
      </To>
      {children}
      <button type="button" className="v-hud-end" aria-label={t("play.find")} onClick={() => app.setSearchOpen(true)}>
        <Icon name="search" />
      </button>
    </header>
  );
}

function HudButton({ icon, label, onClick, pressed }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-expanded={pressed} onClick={onClick}>
      <Icon name={icon} />
      <span className="v-wide">{label}</span>
    </button>
  );
}

function Log({ cast, actions, turns }: { cast: Character[]; actions: TurnActions; turns: ChatTurn[] }) {
  const { t } = useI18n();
  const app = useApp();
  return turns.map((turn, i) => (
    <TurnCard
      key={turn.id}
      turn={turn}
      who={cast.find((c) => c.id === turn.speaker)}
      name={(app.speakerNames as Record<string, string>)[turn.speaker] ?? app.libraryCharacters.find((c) => c.id === turn.speaker)?.name ?? t("play.someone")}
      last={i === turns.length - 1 && turn.role === "assistant" && !app.thinking}
      found={turn.id === app.highlightTurnId}
      actions={actions}
    />
  ));
}

/** How much longer or shorter a line stays when it plays by itself. */
const PACES = { slow: 1.6, normal: 1, fast: 0.6 } as const;

/** One line at a time, over the picture of whoever is speaking. */
function Novel({ cast, composer, actions, failed, drawer, setDrawer, setMode }: View) {
  const { t } = useI18n();
  const app = useApp();
  const { turns, thinking, streamingText, streamingFor } = app;
  const scene = useMemo(() => linesOf(turns, streamingText && streamingFor ? { text: streamingText, ...streamingFor } : undefined), [turns, streamingText, streamingFor]);
  const [pos, setPos] = useState(() => ({ scene: scene.scene, at: startAt(scene, { opened: true, fresh: turns.length <= 1 }) }));
  const [auto, setAuto] = usePref("chat-auto", ["off", "on"]);
  const [pace] = usePref("auto-pace", ["normal", "slow", "fast"]);
  const [faces] = usePref("chat-faces", ["on", "off"]);
  const [bare, setBare] = useState(false);

  const count = scene.lines.length;
  const at = Math.min(pos.scene === scene.scene ? pos.at : 0, thinking ? Math.max(0, count - 1) : count);
  const line = scene.lines[at];
  const mine = !thinking && !failed && !line;
  const go = (to: number) => setPos({ scene: scene.scene, at: Math.max(0, to) });
  const unfinished = thinking && at === count - 1;

  const shown = line ?? scene.lines[count - 1];
  const speaker =
    cast.find((c) => c.id === (thinking && !line ? streamingFor?.speaker : shown?.turnSpeaker)) ??
    cast.find((c) => c.id === [...turns].reverse().find((x) => x.role === "assistant")?.speaker) ??
    cast.find((c) => c.id === app.nextSpeakerId) ??
    cast[0];
  const opening = turns.length === 1 ? speaker.greeting_moods?.[app.greetingIndex] : undefined;
  let mood: Mood = shown ? moodOf(textOf(shown.beat.parts)) : "calm";
  if (faces === "off") mood = "calm";
  else if (mood === "calm" && opening && (MOODS as readonly string[]).includes(opening)) mood = opening as Mood;

  // Play on by itself.
  const text = line ? textOf(line.beat.parts) : "";
  const playing = auto === "on" && !!line && !unfinished && !drawer && !bare;
  const step = useRef(() => undefined as void);
  step.current = () => go(at + 1);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => step.current(), nextDelay(text) * PACES[pace]);
    return () => window.clearTimeout(timer);
  }, [playing, text, at, pace]);

  useEffect(() => {
    if (mine && CAN_HOVER && !drawer) composer.box.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine]);

  // Arrow keys turn the page wherever the focus is, unless it is in a field.
  useEffect(() => {
    if (drawer || mine) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest("input, textarea, [role=listbox], [role=tablist], dialog")) return;
      const space = (e.key === " " || e.key === "Enter") && !el.closest("button, a");
      if (e.key === "ArrowRight" || space) {
        e.preventDefault();
        if (!unfinished) step.current();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(at - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const lastTurn = turns[turns.length - 1];
  const canSwap = !thinking && line && lastTurn?.role === "assistant" && line.turnId === lastTurn.id;
  const versions = lastTurn?.swipes?.length ?? 1;
  const version = lastTurn?.swipe_index ?? 0;
  const greetings = turns.length === 1 ? cast.find((c) => c.id === lastTurn?.speaker)?.greetings ?? [] : [];
  const swap = () => {
    if (!lastTurn) return;
    if (greetings.length > 1) {
      go(0);
      app.onChangeGreeting((app.greetingIndex + 1) % greetings.length);
      return;
    }
    go(scene.lines.findIndex((l) => l.turnId === lastTurn.id));
    if (version < versions - 1) app.onSwipeChange(lastTurn.id, version + 1);
    else void app.onRegenerate(lastTurn.id);
  };
  const recalled = turns.length > 1 && line?.turnSpeaker && line.turnId !== STREAM_ID ? app.inspector.memories.filter((m) => m.why_retrieved?.length).length : 0;
  const s = app.sceneBoard;
  const openers = turns.length === 0 ? OPENERS.map((k) => t(k)) : [];

  return (
    <div className={`v-novel${drawer ? " with-drawer" : ""}`}>
      <Stage who={speaker} mood={mood} cast={cast} />
      {bare ? (
        <button type="button" className="v-show" onClick={() => setBare(false)}>
          {t("play.show")}
        </button>
      ) : (
        <>
          <Hud>
            <button type="button" aria-expanded={drawer === "scene"} onClick={() => setDrawer(drawer === "scene" ? null : "scene")}>
              <Icon name="scene" />
              <span className="v-place">{s.location ? [s.location, s.time].filter(Boolean).join(t("home.comma")) : cast.map((c) => c.name).join(t("scene.join"))}</span>
            </button>
            <HudButton icon="log" label={t("play.log")} pressed={drawer === "log"} onClick={() => setDrawer(drawer === "log" ? null : "log")} />
            <HudButton icon="mem" label={t("play.mem")} pressed={drawer === "mem"} onClick={() => setDrawer(drawer === "mem" ? null : "mem")} />
            <HudButton icon="hide" label={t("play.hide")} onClick={() => setBare(true)} />
          </Hud>

          <main className="v-talk">
            {failed || (
              <>
                {mine && <Picks lines={composer.ideas.length > 0 ? composer.ideas : openers} onPick={(x) => void composer.say(x)} />}
                <div className="v-head">
                  <NameTag color={mine ? "#FFFFFF" : line && !line.speaker ? NARRATOR : castColor(speaker)}>{mine ? t("play.you") : line && !line.speaker ? t("play.narrator") : speaker.name}</NameTag>
                  {recalled > 0 && (
                    <button type="button" onClick={() => setDrawer("mem")}>
                      <Icon name="mem" size={18} />
                      {t("play.recalledN", { count: recalled })}
                    </button>
                  )}
                </div>
                <div className="c-box v-box">
                  {mine ? (
                    <ComposerBox composer={composer} nextMenu onAgain={count > 0 ? () => go(0) : undefined} />
                  ) : line ? (
                    <>
                      <button type="button" className={`v-line${line.speaker ? "" : " told"}`} aria-live="polite" onClick={() => !unfinished && go(at + 1)}>
                        {line.beat.parts.map((p, i) => (
                          <span key={i} className={p.action ? "act" : undefined}>
                            {p.text}{" "}
                          </span>
                        ))}
                        {unfinished && <i className="v-caret" aria-hidden="true" />}
                      </button>
                      <div className="v-tools">
                        <button type="button" className="v-tool" disabled={at === 0} onClick={() => go(at - 1)}>
                          {t("play.prev")}
                        </button>
                        <button type="button" className="v-tool" aria-pressed={auto === "on"} onClick={() => setAuto(auto === "on" ? "off" : "on")}>
                          {t("play.auto")}
                        </button>
                        {!thinking && (
                          <button type="button" className="v-tool" onClick={() => go(count)}>
                            {t("play.skip")}
                          </button>
                        )}
                        {canSwap && version > 0 && (
                          <button type="button" className="v-tool" onClick={() => app.onSwipeChange(lastTurn.id, version - 1)}>
                            {t("play.swapBack")}
                          </button>
                        )}
                        {canSwap && (
                          <button type="button" className="v-tool" onClick={swap}>
                            {t("play.swap")}
                            {versions > 1 && ` ${version + 1}/${versions}`}
                          </button>
                        )}
                        {thinking && (
                          <button type="button" className="v-tool" onClick={app.stopGeneration}>
                            {t("play.stop")}
                          </button>
                        )}
                        <span className="v-count">
                          {at + 1} / {count}
                          {thinking && "+"}
                          <button type="button" className="v-next" aria-label={t("play.nextLine")} disabled={unfinished} onClick={() => go(at + 1)}>
                            <Icon name="next" size={24} />
                          </button>
                        </span>
                      </div>
                    </>
                  ) : (
                    <Waiting />
                  )}
                </div>
              </>
            )}
          </main>
          {drawer && (
            <Drawer
              tab={drawer}
              onTab={setDrawer}
              onClose={() => {
                setDrawer(null);
                app.setHighlightTurnId(undefined);
              }}
              log={
                <div className="v-log">
                  <Log cast={cast} actions={actions} turns={turns} />
                  <button type="button" className="c-btn wide" onClick={() => {
                      setDrawer(null);
                      setMode("scroll");
                    }}>
                    {t("play.toScroll")}
                  </button>
                </div>
              }
            />
          )}
        </>
      )}
    </div>
  );
}

function Waiting({ name }: { name?: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    const from = performance.now();
    const timer = window.setInterval(() => setWaited(Math.round((performance.now() - from) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const at = providerForRole(app.config, "chat");
  const home = at?.kind === "ollama" || isPrivateAddress(at?.base_url ?? "");
  return (
    <div className="v-wait">
      <span className="v-dots" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span>
        <span role="status">{name ? t("play.thinkingName", { name }) : t("play.thinking")}</span>
        {waited >= 10 && (
          <small>
            {t("play.waited", { n: waited })} {home && t("play.warming")}
          </small>
        )}
      </span>
      <button type="button" className="c-link" onClick={app.stopGeneration}>
        {t("play.stop")}
      </button>
    </div>
  );
}

/** Everything said, top to bottom, with the speaker at the side. */
function Scroll({ cast, composer, actions, failed, drawer, setDrawer, setMode }: View) {
  const { t } = useI18n();
  const app = useApp();
  const [faces] = usePref("chat-faces", ["on", "off"]);
  const { turns, thinking, streamingText, streamingFor, chronicle } = app;
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [away, setAway] = useState(false);

  const talkerId = streamingFor?.speaker ?? [...turns].reverse().find((x) => x.role === "assistant")?.speaker;
  const talker = cast.find((c) => c.id === talkerId) ?? cast[0];
  const lastReply = streamingText || [...turns].reverse().find((x) => x.role === "assistant")?.content || "";
  const lastLine = lastReply.trim().split(/\n+/).pop() ?? "";

  // Stay at the newest line unless the player scrolled up to read.
  const toEnd = (smooth?: boolean) => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    if (app.highlightTurnId) return;
    if (turns[turns.length - 1]?.role === "user") pinned.current = true;
    if (pinned.current) {
      toEnd();
      setAway(false);
    }
  }, [turns, streamingText, thinking, composer.ideas, app.highlightTurnId]);

  // The reply being rewritten is shown in its old place.
  const shown = streamingFor?.replaces && streamingText ? turns.filter((x) => x.id !== streamingFor.replaces) : turns;
  const openers = turns.length === 0 ? OPENERS.map((k) => t(k)) : [];
  const chapters = chronicle.chapters;
  const recap = chapters[chapters.length - 1]?.text ?? app.recap;
  const next = app.nextSpeakerId ?? cast[0].id;

  return (
    <div className={`v-scroll${drawer ? " with-drawer" : ""}`}>
      <div className="v-side">
        <Stage who={talker} mood={faces === "off" ? "calm" : moodOf(lastLine)} cast={cast} />
        <Hud>
          <HudButton icon="next" label={t("play.toNovel")} onClick={() => {
              setDrawer(null);
              setMode("novel");
            }} />
          <HudButton icon="mem" label={t("play.mem")} pressed={drawer === "mem"} onClick={() => setDrawer(drawer === "mem" ? null : "mem")} />
          <HudButton icon="scene" label={t("play.scene")} pressed={drawer === "scene"} onClick={() => setDrawer(drawer === "scene" ? null : "scene")} />
        </Hud>
        {cast.length > 1 && (
          <div className="v-turns">
            <p>{t("play.next")}</p>
            <Chips label={t("play.next")} value={next} onChange={app.setNextSpeakerId} options={cast.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
        )}
      </div>
      <main className="v-main">
        <div
          ref={list}
          className="v-flow"
          role="log"
          aria-label={t("play.log")}
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            setAway(!pinned.current);
          }}
        >
          <div className="v-log">
            {recap && turns.length > 1 && (
              <To to={{ view: "journal", id: app.sessionId ?? undefined, tab: "story" }} className="v-recap">
                <Icon name="log" size={22} />
                <span>
                  <b>{chapters.length > 0 ? t("play.recapN", { count: chapters.length }) : t("play.recap")}</b>
                  <small>{recap.replace(/[*_#>]/g, "")}</small>
                </span>
                <Icon name="fwd" />
              </To>
            )}
            <Log cast={cast} actions={actions} turns={shown} />
            {streamingText && streamingFor && (
              <div className="t-turn theirs">
                <NameTag color={castColor(talker)}>{talker.name}</NameTag>
                <div className="t-card">
                  <div className="t-text live">{streamingText.replace(/\*/g, "")}<i className="v-caret" aria-hidden="true" /></div>
                </div>
              </div>
            )}
            {thinking && !streamingText && <Waiting name={talker.name} />}
            {failed}
          </div>
        </div>
        {away && (
          <button
            type="button"
            className="v-down"
            onClick={() => {
              pinned.current = true;
              toEnd(true);
            }}
          >
            <Icon name="down" size={18} />
            {t("play.newest")}
          </button>
        )}
        <Picks lines={composer.ideas.length > 0 ? composer.ideas : openers} onPick={(x) => void composer.say(x)} />
        <div className="c-box v-box">
          <ComposerBox composer={composer} />
        </div>
      </main>
      {drawer && <Drawer tab={drawer === "log" ? "mem" : drawer} onTab={setDrawer} onClose={() => setDrawer(null)} />}
    </div>
  );
}
