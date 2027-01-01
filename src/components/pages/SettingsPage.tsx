import { useEffect, useState } from "react";
import { needsProvider, type ChroniclerConfig } from "../../lib/config";
import { useI18n } from "../../lib/i18n";
import { usePatch } from "../../lib/ui/use-patch";
import { tagColor, TopBar } from "../ui/kit";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { AdvancedTab } from "./settings/AdvancedTab";
import { GeneralTab } from "./settings/GeneralTab";
import { LooksTab } from "./settings/LooksTab";
import { MemoryTab } from "./settings/MemoryTab";
import { ModelsTab } from "./settings/ModelsTab";
import { StoryTab } from "./settings/StoryTab";

const TABS = { general: GeneralTab, models: ModelsTab, story: StoryTab, looks: LooksTab, memory: MemoryTab, advanced: AdvancedTab } as const;
type TabId = keyof typeof TABS;
const IDS = Object.keys(TABS) as TabId[];
let lastTab: TabId = "general";

export function SettingsPage() {
  const { t } = useI18n();
  const app = useApp();
  const { config, route, go, onSaveSettings } = app;
  const edit = usePatch<ChroniclerConfig>("settings", config);
  const [said, setSaid] = useState<string | null>(null);

  const asked = route?.tab as TabId | undefined;
  const tab: TabId = asked && IDS.includes(asked) ? asked : needsProvider(config) ? "models" : lastTab;
  useEffect(() => {
    lastTab = tab;
    setSaid(null);
  }, [tab]);

  const set = (o: Partial<ChroniclerConfig>) => {
    edit.set(o);
    setSaid(null);
  };
  const save = () => {
    try {
      onSaveSettings(edit.value);
      edit.clear();
      setSaid(t("set.saved"));
    } catch (e) {
      setSaid(t("set.saveFailed", { error: e instanceof Error ? e.message : String(e) }));
    }
  };
  const saveNow = { dirty: edit.dirty, save };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (saveNow.dirty) saveNow.save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const Body = TABS[tab];
  const pick = (id: TabId) => go({ view: "settings", tab: id }, { replace: true });
  return (
    <div className="c-page">
      <Notices />
      <TopBar current="settings" />
      <main className="t-page">
        <div className="t-side c-dots" style={tagColor("#5db9ff")}>
          <h1>{t("settings.title")}</h1>
          <div
            className="t-tabs"
            role="tablist"
            aria-label={t("set.tabs")}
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
                {t(`set.tab.${id}`)}
              </button>
            ))}
          </div>
          <p className="t-say">{t(`set.say.${tab}`)}</p>
          <img className="t-guide" src="/art/mei.svg" alt="" draggable={false} />
          <p className="t-version">Chronicler {__APP_VERSION__}</p>
        </div>

        <section className="t-body" role="tabpanel" aria-label={t(`set.tab.${tab}`)}>
          <h2 className="c-title">{t(`set.tab.${tab}`)}</h2>
          <Body cfg={edit.value} set={set} />
          {(edit.dirty || said) && (
            <div className="c-savebar">
              <p role="status">{said ?? t("lore.unsaved")}</p>
              {edit.dirty && (
                <>
                  <button
                    type="button"
                    className="c-link"
                    onClick={() => {
                      edit.clear();
                      setSaid(null);
                    }}
                  >
                    {t("lore.revert")}
                  </button>
                  <button type="button" className="c-btn sm hot" onClick={save}>
                    {t("lore.save")}
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
