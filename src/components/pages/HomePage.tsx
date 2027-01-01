import { useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor, demoCast, demoKeyOf } from "../../lib/art/cast";
import { demoColor } from "../../lib/art/palette";
import { DEMO_ORDER, DEMOS, type DemoKey } from "../../lib/cards/demos";
import { isCardFile, putInbox } from "../../lib/cards/inbox";
import type { Character } from "../../lib/orchestrator/types";
import type { YantrikClient } from "../../lib/yantrikdb/client";
import { Chips, FileButton, Portrait, SearchBox, tagColor, To, TopBar } from "../ui/kit";
import { Icon } from "../ui/icons";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { plainLine, savesWith, useDescribe } from "./describe";

const URGES = new Set(["curiosity", "unresolved", "emotional", "contradiction", "unresolved_thread"]);

/** Characters whose memory has raised something they want to bring up. */
function useUrges(client: YantrikClient, ids: string[]): ReadonlySet<string> {
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const key = ids.join();
  useEffect(() => {
    let live = true;
    void Promise.all(
      key.split(",").filter(Boolean).map(async (id) => {
        const list = await client.triggerPending(`character:${id}`).catch(() => []);
        return list.some((x) => URGES.has(x.trigger_type)) ? id : null;
      })
    ).then((xs) => live && setFound(new Set(xs.filter((x): x is string => !!x))));
    return () => {
      live = false;
    };
  }, [client, key]);
  return found;
}

/** The name is as large as its length allows. */
function nameSize(name: string): CSSProperties {
  const units = Array.from(name).reduce((n, ch) => n + (/[\u2e80-\u9fff\uac00-\ud7af]/.test(ch) ? 1 : 0.58), 0);
  return { "--name-size": `${Math.min(8.6, Math.max(2.6, 24 / Math.max(units, 2)))}vw` } as CSSProperties;
}

export function HomePage() {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const say = useDescribe();
  const { libraryCharacters: all, sessions, go } = app;
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [over, setOver] = useState(false);

  const lastOf = useMemo(() => new Map(all.map((c) => [c.id, savesWith(sessions, c.id)])), [all, sessions]);
  const byRecent = useMemo(
    () => [...all].sort((a, b) => (lastOf.get(b.id)?.[0]?.last_at ?? "").localeCompare(lastOf.get(a.id)?.[0]?.last_at ?? "")),
    [all, lastOf]
  );
  const stage = byRecent.slice(0, 5);
  const shown = stage.find((c) => c.id === open) ?? stage[0];
  const urges = useUrges(app.clientRef.current, byRecent.filter((c) => lastOf.get(c.id)?.length).slice(0, 12).map((c) => c.id));

  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of all) for (const x of say.tags(c)) n.set(x, (n.get(x) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([x]) => x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, t]);
  const term = q.trim().toLowerCase();
  const list = byRecent.filter((c) => (!tag || say.tags(c).includes(tag)) && (!term || [c.name, c.description, say.line(c), ...say.tags(c)].join(" ").toLowerCase().includes(term)));

  const importFiles = (files: File[]) => {
    putInbox(files);
    go({ view: "import" });
  };
  const drop = {
    onDragOver: (e: DragEvent) => {
      if ([...e.dataTransfer.items].some((i) => i.kind === "file")) {
        e.preventDefault();
        setOver(true);
      }
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const files = [...e.dataTransfer.files].filter(isCardFile);
      if (files.length) importFiles(files);
    },
  };
  const talk = (c: Character) => {
    if (!app.continueWith(c.id)) go({ view: "start", id: c.id });
  };

  if (all.length === 0) {
    return (
      <div className="c-page" {...drop}>
        <Notices />
        <TopBar current="library" />
        <main>
          <section className="e-hero c-dots">
            <div className="e-text">
              <h1>{t("home.emptyTitle")}</h1>
              <p>{t("home.emptyBody")}</p>
              <div className="c-row">
                <FileButton accept=".png,.json" multiple className="c-btn solid" onFiles={importFiles}>
                  <Icon name="plus" />
                  {t("home.import")}
                </FileButton>
                <To to={{ view: "start", tab: "story" }} className="c-btn">
                  {t("home.story")}
                </To>
              </div>
            </div>
            <div className="e-ghosts" aria-hidden="true">
              <i /><i /><i /><i />
            </div>
          </section>
          <section className="c-wrap" style={{ paddingTop: 30 }}>
            <h2 className="c-title" style={{ marginBottom: 20 }}>{t("home.builtin")}</h2>
            <Builtins keys={DEMO_ORDER} start />
          </section>
        </main>
      </div>
    );
  }

  const missing = DEMO_ORDER.filter((k) => !all.some((c) => demoKeyOf(c.id) === k));
  return (
    <div className="c-page" {...drop}>
      <Notices />
      <TopBar current="library">
        <SearchBox label={t("home.search")} value={q} onChange={setQ} />
        <To to={{ view: "import" }} className="c-btn solid">
          <Icon name="plus" />
          {t("home.import")}
        </To>
      </TopBar>
      <main>
        <section aria-label={t("home.recent")} className="w-stage">
          <div className="w-strip">
            {stage.map((c) => {
              const saves = lastOf.get(c.id) ?? [];
              const last = saves[0];
              const line = plainLine(last?.preview ?? c.greetings?.[0] ?? "");
              return c.id === shown.id ? (
                <div key={c.id} className="w-slice open" style={tagColor(castColor(c))}>
                  <div className="c-dots">
                    <Portrait who={c} alt={t("home.look", { name: c.name })} />
                  </div>
                  <div className="w-info">
                    <h1 style={nameSize(c.name)}>{c.name}</h1>
                    <p>{say.line(c)}</p>
                    {line && (
                      <div className="w-last">
                        <small>{last ? t("home.lastTime", { when: shortDate(last.last_at) }) : t("home.opening")}</small>
                        <q>{line}</q>
                      </div>
                    )}
                    <div className="c-row">
                      <button type="button" className="c-btn solid" onClick={() => talk(c)}>
                        {last ? t("home.continue") : t("home.start")}
                      </button>
                      {last && (
                        <To to={{ view: "start", id: c.id }} className="c-btn">
                          {t("home.newChat")}
                        </To>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div key={c.id} className="w-slice" style={tagColor(castColor(c))}>
                  <div className="c-dots">
                    <Portrait who={c} />
                  </div>
                  <button type="button" aria-label={t("home.look", { name: c.name })} onClick={() => setOpen(c.id)}>
                    <span>
                      <span>{c.name}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="all-characters" className="c-wrap" style={{ paddingTop: 48 }}>
          <div className="c-row" style={{ marginBottom: 24 }}>
            <h2 id="all-characters" className="c-title">{t("home.all")}</h2>
            {tags.length > 1 && (
              <Chips plain label={t("home.filter")} value={tag} onChange={setTag} options={[{ value: "", label: t("home.everything") }, ...tags.map((x) => ({ value: x, label: x }))]} />
            )}
          </div>
          <div className="w-grid">
            {list.map((c) => {
              const n = lastOf.get(c.id)?.length ?? 0;
              const first = say.tags(c)[0];
              return (
                <article key={c.id} className="w-card" style={tagColor(castColor(c))}>
                  <button type="button" onClick={() => talk(c)}>
                    <span className="c-art c-dots">
                      <Portrait who={c} />
                      {urges.has(c.id) && <span className="w-badge">{t("home.waiting")}</span>}
                    </span>
                    <span className="name">
                      <b>{c.name}</b>
                      <small>{say.line(c)}</small>
                    </span>
                  </button>
                  <div className="foot">
                    <span>{[first, n > 0 ? t("home.played", { count: n }) : t("home.notYet")].filter(Boolean).join(t("home.comma"))}</span>
                    <To to={{ view: "character", id: c.id }} className="c-link" label={t("home.editName", { name: c.name })}>
                      {t("home.edit")}
                    </To>
                  </div>
                </article>
              );
            })}
            {!term && !tag && (
              <>
                <FileButton accept=".png,.json" multiple className={`w-tile${over ? " over" : ""}`} onFiles={importFiles}>
                  <Icon name="plus" size={36} />
                  <b>{t("home.import")}</b>
                  <span className="c-hint">{t("home.importHint")}</span>
                </FileButton>
                <To to={{ view: "start", tab: "story" }} className="w-tile">
                  <Icon name="log" size={36} />
                  <b>{t("home.story")}</b>
                  <span className="c-hint">{t("home.storyHint")}</span>
                </To>
              </>
            )}
          </div>
          {list.length === 0 && <p style={{ marginTop: 24, fontSize: 17 }}>{t("home.none")}</p>}
          {missing.length > 0 && !term && !tag && (
            <>
              <h2 className="c-h2" style={{ margin: "56px 0 16px" }}>{t("home.more")}</h2>
              <Builtins keys={missing} />
            </>
          )}
        </section>
      </main>
    </div>
  );
}

/** Characters that come with the app and are not in the library yet. */
function Builtins({ keys, start }: { keys: readonly DemoKey[]; start?: boolean }) {
  const { locale } = useI18n();
  const app = useApp();
  const say = useDescribe();
  const meet = async (key: DemoKey) => {
    const c = await app.addDemo(key);
    if (!c) return;
    if (start) await app.startGame({ cast: [c], presetId: DEMOS[key].recommended_preset });
    else app.go({ view: "start", id: c.id });
  };
  return (
    <div className="e-grid">
      {keys.map((key) => {
        const who = demoCast(key, locale);
        return (
          <button key={key} type="button" className="e-card" style={tagColor(demoColor(key))} disabled={!!app.busyAction} onClick={() => void meet(key)}>
            <span className="c-art c-dots">
              <Portrait who={who} />
            </span>
            <span className="name">
              <b>{who.name}</b>
              <small>{say.demoLine(key)}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
