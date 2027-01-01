import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor } from "../../lib/art/cast";
import { MOODS, moodOf, type Mood } from "../../lib/art/moods";
import { hiddenInstruction, promptOf, rawCardOf, rememberEdits } from "../../lib/cards/character";
import { loadLore, splitKeys } from "../../lib/cards/lore";
import type { Character } from "../../lib/orchestrator/types";
import { downloadText } from "../../lib/session/export";
import { isStoryCharacter } from "../../lib/story/factory";
import { usePatch } from "../../lib/ui/use-patch";
import { useAsk } from "../ui/Dialog";
import { Icon } from "../ui/icons";
import { NameTag, Portrait, Tabs, tagColor, To, TopBar } from "../ui/kit";
import { Menu } from "../ui/Menu";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { BondTab } from "./character/BondTab";
import { SpritesTab } from "./character/SpritesTab";
import { ToolList } from "./character/ToolList";
import { savesWith, useDescribe } from "./describe";
import { Swatches } from "./ImportPage";
import { LoreList } from "./LoreList";

const TABS = ["about", "lines", "lore", "bond", "sprites"] as const;
type Tab = (typeof TABS)[number];

interface Line {
  text: string;
  mood: Mood;
}

/** What this page edits. Pictures are saved at once, so they are not in here. */
interface Draft {
  name: string;
  tags: string;
  description: string;
  personality: string;
  scenario: string;
  mes_example: string;
  lines: Line[];
  worlds: string[];
  color: string;
  hidden: boolean;
}

const isMood = (m: string | undefined): m is Mood => (MOODS as readonly string[]).includes(m ?? "");

const draftOf = (c: Character): Draft => ({
  name: c.name,
  tags: (c.tags ?? []).join("，"),
  description: c.description ?? "",
  personality: c.personality ?? "",
  scenario: c.scenario ?? "",
  mes_example: c.mes_example ?? "",
  lines: (c.greetings ?? []).map((text, i) => {
    const mood = c.greeting_moods?.[i];
    return { text, mood: isMood(mood) ? mood : moodOf(text) };
  }),
  worlds: c.world_ids ?? [],
  color: castColor(c),
  hidden: c.hidden_prompt !== false,
});

export function CharacterPage() {
  const { t } = useI18n();
  const app = useApp();
  const who = app.libraryCharacters.find((c) => c.id === app.route?.id);
  if (!who)
    return (
      <div className="c-page">
        <Notices />
        <TopBar current="library" />
        <main className="c-wrap">
          <div className="c-panel o-none">
            <h1 className="c-title">{t("char.missing")}</h1>
            <p>{t("char.missingB")}</p>
            <To to={{ view: "library" }} className="c-btn solid">
              {t("import.back")}
            </To>
          </div>
        </main>
      </div>
    );
  return <Editor key={who.id} who={who} />;
}

function Editor({ who }: { who: Character }) {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const { line, tags } = useDescribe();
  const { route, go } = app;
  const tab: Tab = (TABS as readonly string[]).includes(route?.tab ?? "") ? (route!.tab as Tab) : "about";

  const edit = usePatch<Draft>(`character:${who.id}`, draftOf(who));
  const { value: draft, dirty } = edit;
  const [at, setAt] = useState(0);
  const [mood, setMood] = useState<Mood>("calm");
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  const set = (o: Partial<Draft>) => {
    edit.set(o);
    setState("idle");
  };

  const save = async () => {
    setState("saving");
    const lines = draft.lines.filter((l) => l.text.trim());
    const next: Character = {
      ...who,
      name: draft.name.trim() || who.name,
      tags: splitKeys(draft.tags),
      description: draft.description,
      personality: draft.personality,
      scenario: draft.scenario,
      mes_example: draft.mes_example,
      greetings: lines.map((l) => l.text),
      greeting_moods: lines.map((l) => l.mood),
      world_ids: draft.worlds,
      color: draft.color,
      hidden_prompt: draft.hidden ? undefined : false,
    };
    if (!isStoryCharacter(who)) next.system_prompt = promptOf(next);
    try {
      app.onSaveEditedCharacter(next);
      await rememberEdits(app.clientRef.current, who, next);
      edit.clear();
      setAt(0);
      setState("saved");
    } catch (err) {
      setState(err instanceof Error ? err.message : String(err));
    }
  };
  const exportCard = async () => {
    const lore = await loadLore(app.clientRef.current, who.id).catch(() => undefined);
    downloadText(`${who.name}.json`, rawCardOf(who, lore));
  };
  const remove = async () => {
    if (!(await ask.confirm({ title: t("char.removeAsk", { name: who.name }), body: t("char.removeBody", { count: saves.length }), action: t("char.removeYes"), danger: true }))) return;
    app.onDeleteLibraryCharacter(who.id);
    go({ view: "library" });
  };

  const saves = savesWith(app.sessions, who.id);
  const shown: Character = { ...who, name: draft.name || who.name, description: draft.description, tags: splitKeys(draft.tags), color: draft.color };
  const current = draft.lines[Math.min(at, draft.lines.length - 1)];
  const face: Mood = tab === "lines" && current ? current.mood : tab === "sprites" ? mood : "calm";
  const hidden = hiddenInstruction(who);
  const setLine = (o: Partial<Line>) => set({ lines: draft.lines.map((l, i) => (i === at ? { ...l, ...o } : l)) });

  return (
    <div className="c-page">
      <Notices />
      <TopBar current="library" />
      <main className="h-sheet" style={tagColor(draft.color)}>
        <section className="h-poster" aria-label={t("char.card")}>
          <div className="c-art c-dots">
            <Portrait who={shown} mood={face} alt={who.name} />
          </div>
          <div className="h-who">
            <h1>{shown.name}</h1>
            <p>{line(shown)}</p>
            <p className="c-hint">{[...tags(shown).slice(0, 5), t("char.played", { count: saves.length })].join(t("scene.join"))}</p>
            <div className="c-row" style={{ marginTop: 18 }}>
              {saves[0] ? (
                <>
                  <To to={{ view: "chat", id: saves[0].id }} className="c-btn solid c-grow">
                    {t("home.continue")}
                  </To>
                  <To to={{ view: "start", id: who.id }} className="c-btn">
                    {t("char.newStory")}
                  </To>
                </>
              ) : (
                <To to={{ view: "start", id: who.id }} className="c-btn solid c-grow">
                  {t("home.start")}
                </To>
              )}
            </div>
            <h2 className="c-h3" style={{ margin: "22px 0 8px" }}>{t("import.color")}</h2>
            <Swatches value={draft.color} onChange={(color) => set({ color })} />
          </div>
        </section>

        <section className="h-edit" aria-label={t("char.edit")}>
          <Tabs<Tab> label={t("char.tabs")} value={tab} onChange={(id) => go({ view: "character", id: who.id, tab: id }, { replace: true })} tabs={TABS.map((id) => ({ id, label: t(`char.tab.${id}`) }))} />
          <div className="c-panel c-stack h-panel" role="tabpanel">
            {tab === "about" && (
              <>
                <div className="l-pair even">
                  <Text id="name" label={t("char.name")} value={draft.name} onChange={(name) => set({ name })} />
                  <Text id="tags" label={t("char.tags")} value={draft.tags} onChange={(v) => set({ tags: v })} />
                </div>
                <Text id="description" label={t("char.description")} hint={t("char.descriptionHint")} rows={4} value={draft.description} onChange={(description) => set({ description })} />
                <Text id="personality" label={t("char.personality")} hint={t("char.personalityHint")} rows={4} value={draft.personality} onChange={(personality) => set({ personality })} />
                <Text id="scenario" label={t("char.scenario")} rows={3} value={draft.scenario} onChange={(scenario) => set({ scenario })} />
                <div>
                  <h2 className="c-label">{t("char.worlds")}</h2>
                  {app.worlds.length === 0 ? (
                    <p className="c-hint">
                      {t("char.noWorlds")} <To to={{ view: "worlds" }}>{t("char.toWorlds")}</To>
                    </p>
                  ) : (
                    <>
                      <div className="c-chips">
                        {app.worlds.map((w) => (
                          <button key={w.id} type="button" className="c-chip" aria-pressed={draft.worlds.includes(w.id)} onClick={() => set({ worlds: draft.worlds.includes(w.id) ? draft.worlds.filter((x) => x !== w.id) : [...draft.worlds, w.id] })}>
                            {w.name}
                          </button>
                        ))}
                      </div>
                      <p className="c-hint" style={{ marginTop: 8 }}>{t("char.worldsHint", { name: shown.name })}</p>
                    </>
                  )}
                </div>
                {hidden && (
                  <details className="c-note i-hidden">
                    <summary>
                      <Icon name="warn" size={22} />
                      <b>{t("import.hidden")}</b>
                      <span className="c-link">{t("import.look")}</span>
                    </summary>
                    <p>{hidden}</p>
                    <label className="c-check">
                      <input type="checkbox" checked={draft.hidden} onChange={(e) => set({ hidden: e.target.checked })} />
                      {t("import.useHidden")}
                    </label>
                  </details>
                )}
                <ToolList characterId={who.id} name={shown.name} />
                <div className="c-between o-foot">
                  <button type="button" className="c-link" onClick={() => void exportCard()}>
                    {t("char.export")}
                  </button>
                  <button type="button" className="c-link c-danger" onClick={() => void remove()}>
                    {t("char.remove")}
                  </button>
                </div>
              </>
            )}

            {tab === "lines" && (
              <>
                <div>
                  <h2 className="c-h2">{t("char.openings")}</h2>
                  <p className="c-hint">{t("char.openingsHint")}</p>
                </div>
                <div>
                  <div className="c-chips">
                    {draft.lines.map((_, i) => (
                      <button key={i} type="button" className="c-chip" aria-pressed={i === at} onClick={() => setAt(i)}>
                        {t("start.nth", { n: i + 1 })}
                        {i === 0 && t("char.default")}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="c-chip add"
                      onClick={() => {
                        set({ lines: [...draft.lines, { text: "", mood: "calm" }] });
                        setAt(draft.lines.length);
                      }}
                    >
                      <Icon name="plus" size={18} />
                      {t("char.addLine")}
                    </button>
                  </div>
                  {current && (
                    <div style={{ marginTop: 22 }}>
                      <NameTag color={draft.color}>{shown.name}</NameTag>
                      <div className="c-box">
                        <textarea className="h-line" rows={5} aria-label={t("char.lineText")} placeholder={t("char.linePh")} value={current.text} onChange={(e) => setLine({ text: e.target.value })} />
                        <div className="c-row">
                          <Menu dark label={t("char.face")} value={current.mood} onChange={(m: Mood) => setLine({ mood: m })} options={MOODS.map((m) => ({ value: m, label: t(`mood.${m}`) }))} />
                          {at > 0 && (
                            <button
                              type="button"
                              className="c-link"
                              onClick={() => {
                                set({ lines: [current, ...draft.lines.filter((_, i) => i !== at)] });
                                setAt(0);
                              }}
                            >
                              {t("char.makeDefault")}
                            </button>
                          )}
                          <button
                            type="button"
                            className="c-link"
                            style={{ marginLeft: "auto" }}
                            onClick={() => {
                              set({ lines: draft.lines.filter((_, i) => i !== at) });
                              setAt(Math.max(0, at - 1));
                            }}
                          >
                            {t("lore.delete")}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <Text id="example" label={t("char.example")} hint={t("char.exampleHint", { name: shown.name })} rows={7} value={draft.mes_example} onChange={(mes_example) => set({ mes_example })} />
              </>
            )}

            {tab === "lore" && <LoreList ownerId={who.id} title={t("char.tab.lore")} hint={t("char.loreHint", { name: shown.name })} empty={t("char.loreNone")} />}

            {tab === "bond" && (
              <>
                <BondTab who={who} color={draft.color} />
                <div>
                  <h2 className="c-h2">{t("char.saves", { count: saves.length })}</h2>
                  {saves.length === 0 && <p className="c-hint">{t("save.none")}</p>}
                  <ul className="c-list" style={{ marginTop: 8 }}>
                    {saves.slice(0, 5).map((s) => (
                      <li key={s.id}>
                        <To to={{ view: "chat", id: s.id }} className="h-save">
                          <b>{s.title}</b>
                          <span>{[s.id === app.sessionId ? t("save.now") : shortDate(s.last_at), t("save.lines", { count: s.turn_count })].join(t("home.comma"))}</span>
                        </To>
                      </li>
                    ))}
                  </ul>
                  {saves.length > 5 && (
                    <To to={{ view: "saves" }} className="c-link">
                      {t("char.moreSaves", { count: saves.length - 5 })}
                    </To>
                  )}
                </div>
              </>
            )}

            {tab === "sprites" && <SpritesTab who={who} mood={mood} onMood={setMood} />}

            {dirty || (state !== "idle" && state !== "saved") ? (
              <div className="c-savebar">
                <p role="status">{state === "saving" ? t("lore.saving") : state === "idle" || state === "saved" ? t("lore.unsaved") : state}</p>
                <button
                  type="button"
                  className="c-link"
                  onClick={() => {
                    edit.clear();
                    setAt(0);
                    setState("idle");
                  }}
                >
                  {t("lore.revert")}
                </button>
                <button type="button" className="c-btn sm hot" disabled={state === "saving"} onClick={() => void save()}>
                  {t("lore.save")}
                </button>
              </div>
            ) : (
              (tab === "about" || tab === "lines") && (
                <p role="status" className="c-hint">
                  {state === "saved" ? t("char.saved") : t("char.original")}
                </p>
              )
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function Text({ id, label, hint, rows, value, onChange }: { id: string; label: string; hint?: string; rows?: number; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="c-label" htmlFor={`char-${id}`}>
        {label}
      </label>
      {rows ? <textarea id={`char-${id}`} className="c-field" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} /> : <input id={`char-${id}`} className="c-field" value={value} onChange={(e) => onChange(e.target.value)} />}
      {hint && <p className="c-hint">{hint}</p>}
    </div>
  );
}
