import { useEffect } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor } from "../../lib/art/cast";
import { Portrait, Tabs, tagColor, To, TopBar } from "../ui/kit";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { useBackdrop } from "./chat/Stage";
import { MemoriesTab } from "./journal/MemoriesTab";
import { NowTab } from "./journal/NowTab";
import { StoryTab } from "./journal/StoryTab";
import { ThreadsTab } from "./journal/ThreadsTab";

const TABS = ["now", "story", "memory", "threads"] as const;
type Tab = (typeof TABS)[number];

/** What is going on in one save: the scene, the story so far, what they
 *  remember, what is still open. */
export function JournalPage() {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const { route, go, characters, sessionId, sceneBoard, inspector } = app;
  const backdrop = useBackdrop(characters);
  const tab: Tab = (TABS as readonly string[]).includes(route?.tab ?? "") ? (route!.tab as Tab) : "now";
  const save = app.sessions.find((s) => s.id === sessionId);
  const lead = characters[0];
  const { refreshMemories, refreshThreads } = inspector;
  useEffect(() => {
    void refreshMemories();
    void refreshThreads();
  }, [refreshMemories, refreshThreads, sessionId]);
  if (!lead || !sessionId) return null;

  const here = [sceneBoard.location, sceneBoard.time].filter(Boolean).join(t("home.comma"));
  const Body = { now: NowTab, story: StoryTab, memory: MemoriesTab, threads: ThreadsTab }[tab];
  return (
    <div className="c-page">
      <Notices />
      <TopBar current="saves" />
      <main className="h-sheet" style={tagColor(castColor(lead))}>
        <section className="h-poster j-poster" aria-label={t("journal.this")}>
          <div className={`c-art${backdrop ? "" : " c-dots"}`} style={backdrop ? { backgroundImage: `url("${backdrop}")` } : undefined}>
            <Portrait who={lead} alt={lead.name} />
          </div>
          <div className="h-who">
            <h1>{save?.title ?? lead.name}</h1>
            {here && <p>{here}</p>}
            <p className="c-hint">{[t("journal.with", { names: characters.map((c) => c.name).join(t("scene.join")) }), t("save.lines", { count: app.turns.length }), save && shortDate(save.last_at)].filter(Boolean).join(t("home.comma"))}</p>
            <To to={{ view: "chat", id: sessionId }} className="c-btn solid wide j-back">
              {t("journal.back")}
            </To>
            <To to={{ view: "backstage", id: sessionId }} className="c-link">
              {t("play.backstage")}
            </To>
          </div>
        </section>
        <section className="h-edit" aria-label={t("journal.title")}>
          <Tabs<Tab> label={t("journal.title")} value={tab} onChange={(id) => go({ view: "journal", id: sessionId, tab: id }, { replace: true })} tabs={TABS.map((id) => ({ id, label: t(`journal.tab.${id}`) }))} />
          <div className="c-panel c-stack h-panel" role="tabpanel">
            <Body />
          </div>
        </section>
      </main>
    </div>
  );
}
