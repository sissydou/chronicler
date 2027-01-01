import { useI18n } from "../../lib/i18n";
import { tagColor, To, TopBar } from "../ui/kit";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { LikenessTab } from "./backstage/LikenessTab";
import { ModelsTab } from "./backstage/ModelsTab";
import { PluginsTab } from "./backstage/PluginsTab";
import { PromptTab } from "./backstage/PromptTab";

const TABS = { prompt: PromptTab, likeness: LikenessTab, models: ModelsTab, plugins: PluginsTab } as const;
type TabId = keyof typeof TABS;
const IDS = Object.keys(TABS) as TabId[];

/** What goes on behind a chat: what the model reads, whether the character
 *  stays themselves, and add-ons. */
export function BackstagePage() {
  const { t } = useI18n();
  const { route, go, sessionId, sessions } = useApp();
  const asked = route?.tab as TabId | undefined;
  const tab: TabId = asked && IDS.includes(asked) ? asked : "prompt";
  const save = sessions.find((s) => s.id === sessionId);
  const pick = (id: TabId) => go({ view: "backstage", id: sessionId ?? undefined, tab: id }, { replace: true });
  const Body = TABS[tab];
  return (
    <div className="c-page">
      <Notices />
      <TopBar current="saves">
        {save && (
          <To to={{ view: "chat", id: save.id }} className="c-btn sm solid">
            {t("journal.back")}
          </To>
        )}
      </TopBar>
      <main className="t-page">
        <div className="t-side b-side c-dots" style={tagColor("#ff86ac")}>
          <h1>{t("back.title")}</h1>
          <div
            className="t-tabs"
            role="tablist"
            aria-label={t("back.title")}
            aria-orientation="vertical"
            onKeyDown={(e) => {
              const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = (IDS.indexOf(tab) + step + IDS.length) % IDS.length;
              pick(IDS[next]);
              (e.currentTarget.children[next] as HTMLElement).focus();
            }}
          >
            {IDS.map((id) => (
              <button key={id} type="button" role="tab" aria-selected={id === tab} tabIndex={id === tab ? 0 : -1} onClick={() => pick(id)}>
                {t(`back.tab.${id}`)}
              </button>
            ))}
          </div>
          <p className="t-say">{t(`back.say.${tab}`)}</p>
          <img className="t-guide" src="/art/vex.svg" alt="" draggable={false} />
        </div>
        <section className="t-body" role="tabpanel" aria-label={t(`back.tab.${tab}`)}>
          <h2 className="c-title">{t(`back.tab.${tab}`)}</h2>
          <Body />
        </section>
      </main>
    </div>
  );
}
