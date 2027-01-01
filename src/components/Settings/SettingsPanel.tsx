import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useI18n, LanguagePicker, type MessageKey } from "../../lib/i18n";
import {
  needsProvider,
  saveConfig,
  type ChroniclerConfig,
  type ProviderConfigEntry,
} from "../../lib/config";
import { limitDef, type LimitKey } from "../../lib/limits";
import type { McpServerRegistry } from "../../lib/mcp/registry";
import type { YantrikClient } from "../../lib/yantrikdb/client";
import type { TestResult } from "../../lib/providers/test-connection";
import { ThemePicker } from "./ThemePicker";
import { PersonasSection } from "./PersonasSection";
import { ProvidersSection } from "./ProvidersSection";
import { RoleplaySection } from "./RoleplaySection";
import { MemoryBackendSection } from "./MemoryBackendSection";
import { StorageSection } from "./StorageSection";
import { SettingsSectionHeading } from "./SettingsPrimitives";

// Lazy-load secondary category panels so opening Settings stays instant.
const VisionSection = lazy(() =>
  import("./VisionSection").then((m) => ({ default: m.VisionSection }))
);
const VisualsSection = lazy(() =>
  import("./VisualsSection").then((m) => ({ default: m.VisualsSection }))
);
const AdvancedLimits = lazy(() =>
  import("./AdvancedLimits").then((m) => ({ default: m.AdvancedLimits }))
);
const McpServersSection = lazy(() =>
  import("./McpServersSection").then((m) => ({ default: m.McpServersSection }))
);
const DangerZone = lazy(() =>
  import("./DangerZone").then((m) => ({ default: m.DangerZone }))
);

type SettingsTab =
  | "general"
  | "models"
  | "story"
  | "media"
  | "memory"
  | "advanced";

const LAST_TAB_KEY = "chronicler:settings-tab";

function readInitialTab(cfg: ChroniclerConfig): SettingsTab {
  if (needsProvider(cfg)) return "models";
  try {
    const saved = window.sessionStorage.getItem(LAST_TAB_KEY) as SettingsTab | null;
    if (
      saved === "general" ||
      saved === "models" ||
      saved === "story" ||
      saved === "media" ||
      saved === "memory" ||
      saved === "advanced"
    ) {
      return saved;
    }
  } catch {
    /* ignore */
  }
  return "general";
}

interface Props {
  config: ChroniclerConfig;
  onClose: () => void;
  onSave: (cfg: ChroniclerConfig) => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void | Promise<void>;
  mcpRegistry?: McpServerRegistry;
  /** Required for the Danger Zone wipe-memories action. When omitted,
   *  the danger zone is hidden entirely. */
  yantrikClient?: YantrikClient;
  /** One real call with a provider's current settings (Settings → Providers → test connection). */
  onTestProvider?: (p: ProviderConfigEntry) => Promise<TestResult>;
}

function PanelFallback() {
  const { t: tr } = useI18n();
  return (
    <div className="py-10 text-xs text-neutral-500 flex items-center justify-center gap-2">
      <span
        className="inline-block w-3.5 h-3.5 rounded-full border-2 border-neutral-600 border-t-emerald-400 animate-spin"
        aria-hidden="true"
      />
      <span>{tr("app.loadingView")}</span>
    </div>
  );
}

function TabIcon({ id }: { id: SettingsTab }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    className: "shrink-0 opacity-85",
  };
  switch (id) {
    case "general":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case "models":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <rect x="9" y="9" width="6" height="6" rx="1" />
          <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3" />
        </svg>
      );
    case "story":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
    case "media":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="8.5" cy="10.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      );
    case "memory":
      return (
        <svg {...common}>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
        </svg>
      );
    case "advanced":
      return (
        <svg {...common}>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
      );
  }
}

export function SettingsPanel({
  config,
  onClose,
  onSave,
  onExportBackup,
  onImportBackup,
  mcpRegistry,
  yantrikClient,
  onTestProvider,
}: Props) {
  const { t: tr } = useI18n();
  const [draft, setDraft] = useState<ChroniclerConfig>(config);
  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    readInitialTab(config)
  );

  const selectTab = useCallback((tab: SettingsTab) => {
    setActiveTab(tab);
    try {
      window.sessionStorage.setItem(LAST_TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }, []);

  const isDirty = useMemo(() => {
    try {
      return JSON.stringify(draft) !== JSON.stringify(config);
    } catch {
      return true;
    }
  }, [config, draft]);

  const missingModel = useMemo(() => needsProvider(draft), [draft]);

  const realProviderCount = useMemo(
    () => draft.providers.filter((p) => p.kind !== "mock").length,
    [draft.providers]
  );

  const changedLimitsCount = useMemo(
    () =>
      Object.keys(draft.limits ?? {}).filter((k) => limitDef(k as LimitKey))
        .length,
    [draft.limits]
  );

  const commit = useCallback(() => {
    saveConfig(draft);
    onSave(draft);
    onClose();
  }, [draft, onClose, onSave]);

  const discard = useCallback(() => {
    setDraft(config);
  }, [config]);

  // Save on Cmd/Ctrl+S inside the modal; Escape closes.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commit, onClose]);

  const navItems: Array<{
    id: SettingsTab;
    labelKey: MessageKey;
    badge?: string | number;
    warning?: boolean;
  }> = [
    { id: "general", labelKey: "settings.tabGeneral" },
    {
      id: "models",
      labelKey: "settings.tabModels",
      badge: realProviderCount > 0 ? realProviderCount : undefined,
      warning: missingModel,
    },
    { id: "story", labelKey: "settings.tabStory" },
    { id: "media", labelKey: "settings.tabMedia" },
    { id: "memory", labelKey: "settings.tabMemory" },
    {
      id: "advanced",
      labelKey: "settings.tabAdvanced",
      badge: changedLimitsCount > 0 ? changedLimitsCount : undefined,
    },
  ];

  const handlePersonasChange = useCallback(
    (personas: NonNullable<ChroniclerConfig["user_personas"]>, activeId: string) => {
      setDraft((prev) => ({
        ...prev,
        user_personas: personas,
        active_persona_id: activeId,
        user_persona: personas.find((p) => p.id === activeId) ??
          personas[0] ?? { id: "default", name: "You" },
      }));
    },
    []
  );

  const handleYantrikChange = useCallback(
    (next: ChroniclerConfig["yantrikdb"]) => {
      setDraft((prev) => ({ ...prev, yantrikdb: next }));
    },
    []
  );

  const handleVisualsChange = useCallback(
    (images: ChroniclerConfig["images"]) => {
      setDraft((prev) => ({ ...prev, images }));
    },
    []
  );

  return (
    <div
      className="chr-fade-in fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr("settings.title")}
        className="chr-slide-down flex flex-col w-full max-w-[920px] h-[92dvh] sm:h-[84vh] max-h-[760px] rounded-2xl border border-neutral-800/90 bg-neutral-900/95 backdrop-blur-xl shadow-2xl shadow-black/50 overflow-hidden"
      >
        {/* Top bar */}
        <header className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-neutral-800/80 bg-neutral-950/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-base font-semibold text-neutral-100 tracking-tight truncate">
              {tr("settings.title")}
            </h2>
            <span
              className="text-[10px] font-mono text-neutral-400 bg-neutral-900 border border-neutral-800 rounded-full px-2 py-0.5 shrink-0"
              title={tr("settings.theVersionOfThisPage")}
            >
              v{__APP_VERSION__}
            </span>
            {isDirty && (
              <span className="hidden xs:inline-flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-full px-2.5 py-0.5 shrink-0">
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-amber-400"
                />
                {tr("settings.unsavedChanges")}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr("common.close")}
            className="text-xs text-neutral-400 hover:text-neutral-100 rounded-lg border border-neutral-800 hover:border-neutral-700 px-2.5 py-1"
          >
            {tr("common.close")}
          </button>
        </header>

        {/* Body: Responsive Left Sidebar (desktop) + Horizontal Pill Rail (mobile) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <nav
            role="tablist"
            aria-label={tr("settings.title")}
            className="shrink-0 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto chr-no-scrollbar border-b md:border-b-0 md:border-r border-neutral-800/80 bg-neutral-950/45 p-2 md:p-3 md:w-[220px]"
          >
            {navItems.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => selectTab(item.id)}
                  className={`shrink-0 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap text-left ${
                    selected
                      ? "text-neutral-100 border border-emerald-500/40"
                      : "text-neutral-400 hover:text-neutral-100 hover:bg-neutral-900/70 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <TabIcon id={item.id} />
                    <span>{tr(item.labelKey)}</span>
                  </span>
                  {item.warning ? (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
                    />
                  ) : item.badge !== undefined ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-neutral-800/90 text-neutral-300 shrink-0">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Content pane */}
          <div
            role="tabpanel"
            className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5"
          >
            <div className="max-w-2xl space-y-6">
              {activeTab === "general" && (
                <>
                  <LanguagePicker />
                  <ThemePicker />
                  <PersonasSection
                    personas={draft.user_personas ?? []}
                    activeId={draft.active_persona_id}
                    onChange={handlePersonasChange}
                  />
                </>
              )}

              {activeTab === "models" && (
                <ProvidersSection
                  draft={draft}
                  onChange={setDraft}
                  onTestProvider={onTestProvider}
                />
              )}

              {activeTab === "story" && (
                <RoleplaySection draft={draft} onChange={setDraft} />
              )}

              {activeTab === "media" && (
                <Suspense fallback={<PanelFallback />}>
                  <VisionSection value={draft} onChange={setDraft} />
                  <VisualsSection
                    value={draft.images}
                    onChange={handleVisualsChange}
                  />
                </Suspense>
              )}

              {activeTab === "memory" && (
                <>
                  <MemoryBackendSection
                    value={draft.yantrikdb}
                    onChange={handleYantrikChange}
                  />
                  <StorageSection />
                  {(onExportBackup || onImportBackup) && (
                    <div>
                      <SettingsSectionHeading
                        title={tr("settings.backupSection")}
                        description={tr("settings.backupHint")}
                      />
                      <div className="border border-neutral-800/90 rounded-xl p-3.5 bg-neutral-950/75 flex flex-wrap items-center gap-2">
                        {onExportBackup && (
                          <button
                            type="button"
                            onClick={onExportBackup}
                            className="text-xs px-3 py-1.5 rounded-lg border border-neutral-700 bg-neutral-900 hover:border-emerald-500/60 text-neutral-200"
                            title={tr("settings.downloadEverythingAsASingleJson")}
                          >
                            {tr("settings.exportBackup")}
                          </button>
                        )}
                        {onImportBackup && (
                          <label className="text-xs px-3 py-1.5 rounded-lg border border-neutral-700 bg-neutral-900 hover:border-emerald-500/60 text-neutral-200 cursor-pointer">
                            {tr("settings.importBackup")}
                            <input
                              type="file"
                              accept=".json"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.currentTarget.files?.[0];
                                if (f && onImportBackup) {
                                  void onImportBackup(f);
                                  onClose();
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {activeTab === "advanced" && (
                <Suspense fallback={<PanelFallback />}>
                  <AdvancedLimits value={draft} onChange={setDraft} />
                  {mcpRegistry && <McpServersSection registry={mcpRegistry} />}
                  {yantrikClient && <DangerZone client={yantrikClient} />}
                </Suspense>
              )}
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <footer className="shrink-0 px-4 sm:px-6 py-3 border-t border-neutral-800/80 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-2 chr-safe-bottom">
          <div className="flex items-center gap-1.5">
            {onExportBackup && (
              <button
                type="button"
                onClick={onExportBackup}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900/70 hover:border-neutral-700 text-neutral-300 hover:text-neutral-100"
                title={tr("settings.downloadEverythingAsASingleJson")}
              >
                {tr("settings.exportBackup")}
              </button>
            )}
            {onImportBackup && (
              <label className="text-xs px-2.5 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900/70 hover:border-neutral-700 text-neutral-300 hover:text-neutral-100 cursor-pointer">
                {tr("settings.importBackup")}
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.currentTarget.files?.[0];
                    if (f && onImportBackup) {
                      void onImportBackup(f);
                      onClose();
                    }
                  }}
                />
              </label>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {isDirty && (
              <button
                type="button"
                onClick={discard}
                className="px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/80 rounded-lg"
              >
                {tr("settings.discardChanges")}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs sm:text-sm text-neutral-300 hover:bg-neutral-800 rounded-lg"
            >
              {tr("common.cancel")}
            </button>
            <button
              type="button"
              onClick={commit}
              className="px-4 py-1.5 text-xs sm:text-sm font-medium bg-gradient-to-br from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-white rounded-lg shadow-md shadow-black/25"
            >
              {tr("common.save")}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
