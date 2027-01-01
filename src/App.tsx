import { lazy, Suspense, useEffect, useState, type ComponentType, type ElementType, type ReactNode } from "react";
import "./App.css";
import { useChroniclerApp } from "./hooks/useChroniclerApp";
import type { View } from "./lib/ui/route";
import { AppContext, type App as AppState } from "./components/pages/app-context";
import { HomePage } from "./components/pages/HomePage";
import { ChatPage } from "./components/pages/ChatPage";
import { SearchDialog } from "./components/pages/SearchDialog";
import { AskProvider } from "./components/ui/Dialog";
import { HelpDialog } from "./components/ui/HelpDialog";
import { Portrait, tagColor } from "./components/ui/kit";
import { LoadingScreen } from "./components/ui/Loading";
import { castColor } from "./lib/art/cast";
import { useI18n } from "./lib/i18n";
import { useTurn } from "./lib/ui/use-turn";

// Pages that are not needed to start playing are fetched once things are quiet,
// or when opened if that comes first. One that has arrived is drawn at once:
// `lazy` alone would show the loading screen for a moment on the first visit.
const later: Partial<Record<View, () => Promise<unknown>>> = {};
function page<K extends string>(view: View, name: K, load: () => Promise<Record<K, ComponentType>>) {
  let here: ComponentType | undefined;
  const fetch = () => load().then((m) => ({ default: (here = m[name]) }));
  const Later = lazy(fetch);
  later[view] = fetch;
  return function Page() {
    const [is] = useState<{ Page: ElementType }>(() => ({ Page: here ?? Later }));
    return <is.Page />;
  };
}
/** Settles when the page can be drawn, or can't be fetched. */
const arrival = (view: View) => later[view]?.().catch(() => undefined);

const ImportPage = page("import", "ImportPage", () => import("./components/pages/ImportPage"));
const StartPage = page("start", "StartPage", () => import("./components/pages/StartPage"));
const CharacterPage = page("character", "CharacterPage", () => import("./components/pages/CharacterPage"));
const WorldsPage = page("worlds", "WorldsPage", () => import("./components/pages/WorldsPage"));
const SavesPage = page("saves", "SavesPage", () => import("./components/pages/SavesPage"));
const JournalPage = page("journal", "JournalPage", () => import("./components/pages/JournalPage"));
const BackstagePage = page("backstage", "BackstagePage", () => import("./components/pages/BackstagePage"));
const SettingsPage = page("settings", "SettingsPage", () => import("./components/pages/SettingsPage"));
const WelcomePage = page("welcome", "WelcomePage", () => import("./components/pages/WelcomePage"));

const PAGES: Record<View, (app: AppState) => ReactNode> = {
  library: () => <HomePage />,
  chat: () => <ChatPage />,
  import: () => <ImportPage />,
  start: (app) => <StartPage key={app.route?.id ?? app.route?.tab} />,
  character: (app) => <CharacterPage key={app.route?.id} />,
  worlds: () => <WorldsPage />,
  saves: () => <SavesPage />,
  journal: () => <JournalPage />,
  backstage: () => <BackstagePage />,
  settings: () => <SettingsPage />,
  welcome: () => <WelcomePage />,
};

function Pages() {
  const latest = useChroniclerApp();
  const { app, view, turn } = useTurn(latest, latest.booted ? latest.route?.view : undefined, latest.fresh, arrival);
  const save = app.sessions.find((s) => s.id === (app.opening ?? app.sessionId));
  const cast = save?.character_ids.map((id) => app.libraryCharacters.find((c) => c.id === id)).filter((c) => !!c) ?? [];
  useEffect(() => {
    if (!latest.booted) return;
    const timer = window.setTimeout(() => Object.values(later).forEach((load) => void load().catch(() => undefined)), 1500);
    return () => window.clearTimeout(timer);
  }, [latest.booted]);
  return (
    <AppContext.Provider value={app}>
      {app.opening ? (
        <LoadingScreen who={cast[0]} title={<OpeningSave title={save?.title} />} />
      ) : (
        <Suspense fallback={<LoadingScreen />}>{view ? PAGES[view](app) : <LoadingScreen />}</Suspense>
      )}
      {turn && (
        <div className="p-wipe" data-kind={turn} style={cast[0] && tagColor(castColor(cast[0]))} aria-hidden="true">
          <i />
          <i />
          <i />
          {turn === "stage" && cast.length > 0 && (
            <div className="p-show">
              {cast.slice(0, 3).map((c) => (
                <span key={c.id} className="v-stand" style={tagColor(castColor(c))}>
                  <Portrait who={c} mood="smile" />
                </span>
              ))}
              <b>{cast.map((c) => c.name).join(" · ")}</b>
            </div>
          )}
        </div>
      )}
      {app.searchOpen && (
        <SearchDialog
          onClose={() => {
            app.setSearchOpen(false);
            app.setHighlightTurnId(undefined);
          }}
        />
      )}
      {app.helpOpen && <HelpDialog onClose={() => app.setHelpOpen(false)} />}
    </AppContext.Provider>
  );
}

function OpeningSave({ title }: { title?: string }) {
  const { t } = useI18n();
  return title ? t("load.save", { title }) : t("load.page");
}

export default function App() {
  return (
    <AskProvider>
      <Pages />
    </AskProvider>
  );
}
