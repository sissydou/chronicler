import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import { Logo, Mark } from "../Brand/Logo";
import { PresetPicker } from "../Settings/PresetPicker";
import { MoreMenu, SyncBadge, ThemeMenu } from "../Chat/HeaderMenus";
import type { Character } from "../../lib/orchestrator/types";
import type { ProviderConfigEntry } from "../../lib/config";
import type { PresetId } from "../../lib/sampling/presets";

interface AppHeaderProps {
  characters: Character[];
  speakerAvatars: Record<string, string>;
  headerTitle: string;
  headerSubtitle: string;
  backendLabel: string;
  providerLabel: string;
  formedSkillCount: number;
  activePresetId: PresetId;
  isSamplingCustom: boolean;
  activeProviderEntry: ProviderConfigEntry | undefined;
  drawerOpen: boolean;
  desktopSidebarOpen: boolean;
  onBackToLibrary: () => void;
  onOpenSearch: () => void;
  onOpenSkillsTab: () => void;
  onPickPreset: (id: PresetId) => void;
  onOpenSettings: () => void;
  onImportCard: (file: File) => void;
  onOpenPrompt: () => void;
  onOpenGrimoire: () => void;
  onOpenHelp: () => void;
  onOpenAudit: () => void;
  onOpenMobileDrawer: () => void;
  onToggleDesktopSidebar: () => void;
}

export const AppHeader = memo(function AppHeader({
  characters,
  speakerAvatars,
  headerTitle,
  headerSubtitle,
  backendLabel,
  providerLabel,
  formedSkillCount,
  activePresetId,
  isSamplingCustom,
  activeProviderEntry,
  drawerOpen,
  desktopSidebarOpen,
  onBackToLibrary,
  onOpenSearch,
  onOpenSkillsTab,
  onPickPreset,
  onOpenSettings,
  onImportCard,
  onOpenPrompt,
  onOpenGrimoire,
  onOpenHelp,
  onOpenAudit,
  onOpenMobileDrawer,
  onToggleDesktopSidebar,
}: AppHeaderProps) {
  const { t: tr } = useI18n();

  return (
    <header className="relative z-20 px-3 sm:px-5 py-2.5 border-b border-neutral-800/80 bg-neutral-950/75 backdrop-blur-md flex items-center justify-between gap-2 min-h-[54px]">
      {/* Left: Brand / Library nav + active character identity */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onBackToLibrary}
          title={tr("app.backToLibrary")}
          aria-label={tr("app.backToLibrary")}
          className="group flex items-center gap-1.5 rounded-lg p-1 -ml-1 hover:bg-neutral-800/70 transition-colors shrink-0"
        >
          {characters.length === 0 ? (
            <Logo size={26} />
          ) : (
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="text-neutral-500 group-hover:text-neutral-200 text-xs transition-transform group-hover:-translate-x-0.5"
              >
                ‹
              </span>
              <Mark size={24} />
            </div>
          )}
        </button>

        {characters.length > 0 && (
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Compact avatar stack */}
            <div className="hidden xs:flex items-center -space-x-1.5 shrink-0">
              {characters.slice(0, 3).map((c) => {
                const avatar = speakerAvatars[c.id];
                return avatar ? (
                  <img
                    key={c.id}
                    src={avatar}
                    alt=""
                    className="w-7 h-7 rounded-full object-cover ring-2 ring-neutral-950"
                  />
                ) : (
                  <span
                    key={c.id}
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full bg-neutral-800 ring-2 ring-neutral-950 flex items-center justify-center text-[10px] font-semibold text-neutral-300"
                  >
                    {c.name.slice(0, 2).toUpperCase()}
                  </span>
                );
              })}
            </div>

            <div className="min-w-0 max-w-[36ch]">
              <h1 className="text-[15px] font-semibold text-neutral-100 leading-tight truncate tracking-tight">
                {headerTitle}
              </h1>
              {headerSubtitle && (
                <p
                  className="text-[11px] text-neutral-400 mt-0.5 truncate"
                  title={headerSubtitle}
                >
                  {headerSubtitle}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Actions cluster */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {formedSkillCount > 0 && (
          <button
            type="button"
            className="text-[10px] font-mono rounded-full border border-amber-700/60 bg-amber-950/40 text-amber-300 hover:bg-amber-900/40 px-2 py-1 transition-colors"
            onClick={onOpenSkillsTab}
            title={tr("app.skillCountHint", { count: formedSkillCount })}
          >
            {tr("app.newSkills", { count: formedSkillCount })}
          </button>
        )}

        <div className="hidden md:block">
          <PresetPicker
            presetId={activePresetId}
            isCustom={isSamplingCustom}
            provider={activeProviderEntry}
            onSelect={onPickPreset}
            onReapply={() => onPickPreset(activePresetId)}
          />
        </div>

        <SyncBadge />

        {characters.length > 0 && (
          <button
            type="button"
            onClick={onOpenSearch}
            title={tr("app.searchMessages")}
            aria-label={tr("app.searchMessages")}
            className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg border border-neutral-700/70 bg-neutral-900/40 hover:border-emerald-500/60 text-neutral-300 hover:text-neutral-100 text-xs flex items-center justify-center gap-1.5"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span className="hidden xl:inline text-[10px] font-mono text-neutral-500">
              ⌘K
            </span>
          </button>
        )}

        <ThemeMenu />

        <button
          type="button"
          className="text-xs rounded-lg border border-neutral-700/70 bg-neutral-900/40 hover:border-emerald-500/60 text-neutral-300 hover:text-neutral-100 px-2.5 py-1.5"
          onClick={onOpenSettings}
          title={tr("app.settingsStatus", { backendLabel, providerLabel })}
        >
          {tr("common.settings")}
        </button>

        <MoreMenu
          onImportCard={onImportCard}
          onOpenPrompt={onOpenPrompt}
          onOpenGrimoire={onOpenGrimoire}
          onOpenHelp={onOpenHelp}
          onOpenAudit={onOpenAudit}
        />

        {/* Desktop collapsible sidebar toggle */}
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          aria-pressed={desktopSidebarOpen}
          aria-label={tr("app.toggleSidebar")}
          title={desktopSidebarOpen ? tr("app.hideSidebar") : tr("app.showSidebar")}
          className="hidden lg:inline-flex items-center justify-center h-8 w-8 rounded-lg border border-neutral-700/70 bg-neutral-900/40 hover:border-emerald-500/60 text-neutral-300 hover:text-neutral-100"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="15" y1="4" x2="15" y2="20" />
          </svg>
        </button>

        {/* Mobile slide-over drawer trigger */}
        <button
          type="button"
          className="lg:hidden text-xs rounded-lg border border-neutral-700/70 bg-neutral-900/40 hover:border-emerald-500/60 text-neutral-200 px-2.5 py-1.5"
          onClick={onOpenMobileDrawer}
          aria-label={tr("app.openMemoryAndSessionsPanel")}
          aria-expanded={drawerOpen}
        >
          {tr("app.panel")}
        </button>
      </div>
    </header>
  );
});
