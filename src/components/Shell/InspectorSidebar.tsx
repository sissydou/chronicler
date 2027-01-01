import { lazy, memo, Suspense } from "react";
import { useI18n } from "../../lib/i18n";
import { SessionList } from "../Sessions/SessionList";
import {
  ThinkPanel,
  type ThinkConflict,
  type ThinkTrigger,
} from "../Inspector/ThinkPanel";
import {
  MemoryInspector,
  type InspectorMemory,
} from "../Inspector/MemoryInspector";
import type { InspectorSkill } from "../Inspector/SkillInspector";
import type { InspectorPreference } from "../../lib/preferences/types";
import type { CharacterPrefSettings } from "../../lib/preferences/store";
import type { Thread } from "../../lib/threads/types";
import type { ThreadOverride, ThreadStatus } from "../../lib/threads/dismissals";
import type { Arc } from "../../lib/arcs/types";
import type { ArcOverride, ArcOverrideStatus } from "../../lib/arcs/overrides";
import type { InspectorIdentity } from "../../lib/identity/aggregator";
import type { Character } from "../../lib/orchestrator/types";
import type { SessionMeta } from "../../lib/session/store";
import type { CanonicalStatus } from "../../lib/yantrikdb/types";
import type { PluginHost } from "../../lib/grimoire/host";
import { PUBLISHED_BENCHMARK } from "../../lib/identity/published-benchmark";

// Lazy-load secondary inspector tabs so initial bundle stays lean.
const SkillInspector = lazy(() =>
  import("../Inspector/SkillInspector").then((m) => ({
    default: m.SkillInspector,
  }))
);
const PreferenceInspector = lazy(() =>
  import("../Inspector/PreferenceInspector").then((m) => ({
    default: m.PreferenceInspector,
  }))
);
const ThreadsInspector = lazy(() =>
  import("../Inspector/ThreadsInspector").then((m) => ({
    default: m.ThreadsInspector,
  }))
);
const ArcInspector = lazy(() =>
  import("../Inspector/ArcInspector").then((m) => ({
    default: m.ArcInspector,
  }))
);
const IdentityInspector = lazy(() =>
  import("../Inspector/IdentityInspector").then((m) => ({
    default: m.IdentityInspector,
  }))
);

function TabFallback() {
  const { t: tr } = useI18n();
  return (
    <div className="p-6 text-xs text-neutral-500 flex items-center gap-2">
      <span
        className="inline-block w-3 h-3 rounded-full border-2 border-neutral-600 border-t-emerald-400 animate-spin"
        aria-hidden="true"
      />
      <span>{tr("app.loadingView")}</span>
    </div>
  );
}

interface InspectorSidebarProps {
  drawerOpen: boolean;
  desktopSidebarOpen: boolean;
  onCloseDrawer: () => void;

  sessions: SessionMeta[];
  sessionId: string | null;
  characterAvatars: Record<string, string>;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => void;
  onExportSession: (id: string) => void;

  characters: Character[];
  triggers: ThinkTrigger[];
  conflicts: ThinkConflict[];
  runningThink: boolean;
  onActTrigger: (id: string) => void;
  onDismissTrigger: (id: string) => void;
  onResolveConflict: (
    id: string,
    strategy: "keep_a" | "keep_b" | "merge" | "dismiss"
  ) => void;
  onRunThink: () => void;

  inspectorTab: string;
  onSelectTab: (tab: string) => void;

  memories: InspectorMemory[];
  onForget: (rid: string) => void;
  onPromote: (rid: string) => void;
  onDemote: (rid: string) => void;
  onRetcon: (rid: string, status: CanonicalStatus) => void;

  inspectedSkills: InspectorSkill[];
  formationRunning: boolean;
  onRefreshSkills: () => void;
  onSkillApprove: (id: string) => void;
  onSkillDisable: (id: string) => void;
  onSkillArchive: (id: string) => void;
  onSkillClearOverride: (id: string) => void;
  onRunFormationNow: () => void;

  inspectedPreferences: InspectorPreference[];
  preferenceStatus: string | null;
  characterPrefSettingsVersion: number;
  getCharSettings: (charId: string) => CharacterPrefSettings;
  loadIdentityNotes: (charId: string) => string;
  onRefreshPreferences: () => void;
  onPreferenceKeep: (pref: InspectorPreference) => void;
  onPreferenceDismiss: (pref: InspectorPreference) => void;
  onPreferenceEdit: (
    pref: InspectorPreference,
    newStatement: string
  ) => Promise<void>;
  onIdentityNotesChange: (charId: string, notes: string) => void;
  onCharacterPrefSettingsChange: (
    charId: string,
    next: CharacterPrefSettings
  ) => void;

  visibleThreads: Thread[];
  allThreadsCount: number;
  threadOverrides: Map<string, ThreadOverride>;
  onRefreshThreads: () => void;
  onThreadAction: (id: string, status: ThreadStatus, untilIso?: string) => void;
  onThreadClearOverride: (id: string) => void;

  arcs: Arc[];
  arcVisibleCount: number;
  arcOverrides: Map<string, ArcOverride>;
  onArcAction: (id: string, status: ArcOverrideStatus) => void;
  onArcClearOverride: (id: string) => void;

  inspectedIdentity: InspectorIdentity | null;
  identityCoreTraitCount: number;
  isSelfModelRegenerating: boolean;
  onRegenerateSelfModel: () => Promise<void>;
  onDisableCoreTrait: (id: string) => void;
  onEnableCoreTrait: (id: string) => void;

  grimoireHost: PluginHost | null;
  grimoireVersion: number;
}

export const InspectorSidebar = memo(function InspectorSidebar({
  drawerOpen,
  desktopSidebarOpen,
  onCloseDrawer,
  sessions,
  sessionId,
  characterAvatars,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onRenameSession,
  onExportSession,
  characters,
  triggers,
  conflicts,
  runningThink,
  onActTrigger,
  onDismissTrigger,
  onResolveConflict,
  onRunThink,
  inspectorTab,
  onSelectTab,
  memories,
  onForget,
  onPromote,
  onDemote,
  onRetcon,
  inspectedSkills,
  formationRunning,
  onRefreshSkills,
  onSkillApprove,
  onSkillDisable,
  onSkillArchive,
  onSkillClearOverride,
  onRunFormationNow,
  inspectedPreferences,
  preferenceStatus,
  characterPrefSettingsVersion,
  getCharSettings,
  loadIdentityNotes,
  onRefreshPreferences,
  onPreferenceKeep,
  onPreferenceDismiss,
  onPreferenceEdit,
  onIdentityNotesChange,
  onCharacterPrefSettingsChange,
  visibleThreads,
  allThreadsCount,
  threadOverrides,
  onRefreshThreads,
  onThreadAction,
  onThreadClearOverride,
  arcs,
  arcVisibleCount,
  arcOverrides,
  onArcAction,
  onArcClearOverride,
  inspectedIdentity,
  identityCoreTraitCount,
  isSelfModelRegenerating,
  onRegenerateSelfModel,
  onDisableCoreTrait,
  onEnableCoreTrait,
  grimoireHost,
  grimoireVersion,
}: InspectorSidebarProps) {
  const { t: tr, localize } = useI18n();
  void grimoireVersion;

  const pendingPrefs = inspectedPreferences.filter(
    (p) => p.state === "candidate"
  ).length;
  const activePrefs = inspectedPreferences.filter(
    (p) => p.state === "active"
  ).length;
  const prefsLabel =
    pendingPrefs > 0
      ? tr("app.pendingPrefs", { pending: pendingPrefs })
      : activePrefs > 0
      ? tr("app.activePrefs", { active: activePrefs })
      : tr("app.prefs");

  const pluginTabs = grimoireHost?.slots.get("inspector:tab") ?? [];

  const tabClass = (active: boolean, accent: "emerald" | "fuchsia" | "violet" = "emerald") => {
    const activeBorder =
      accent === "fuchsia"
        ? "border-fuchsia-500/80 text-neutral-100"
        : accent === "violet"
        ? "border-violet-500/80 text-neutral-100"
        : "border-emerald-500/80 text-neutral-100";
    return `shrink-0 px-2.5 py-2 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap ${
      active
        ? activeBorder
        : "border-transparent text-neutral-500 hover:text-neutral-200 hover:bg-neutral-900/50"
    }`;
  };

  return (
    <>
      {drawerOpen && (
        <div
          className="chr-fade-in fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseDrawer}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label={tr("app.sidebarTitle")}
        className={`flex flex-col bg-neutral-950/95 lg:bg-neutral-950/75 backdrop-blur-md border-l border-neutral-800/80 overflow-hidden
          fixed inset-y-0 right-0 z-40 w-[88vw] max-w-[380px] shadow-2xl shadow-black/50 lg:shadow-none transition-transform duration-200 ease-out
          ${drawerOpen ? "translate-x-0" : "translate-x-full"}
          ${
            desktopSidebarOpen
              ? "lg:static lg:z-auto lg:w-auto lg:max-w-none lg:translate-x-0 lg:h-full"
              : "lg:hidden"
          }`}
      >
        {/* Mobile drawer header */}
        <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-neutral-800/80 bg-neutral-950/90 shrink-0">
          <span className="text-xs font-semibold tracking-tight text-neutral-200">
            {tr("app.sidebarTitle")}
          </span>
          <button
            type="button"
            className="text-xs text-neutral-400 hover:text-neutral-100 border border-neutral-800 hover:border-neutral-700 rounded-md px-2.5 py-1"
            onClick={onCloseDrawer}
          >
            {tr("app.close")}
          </button>
        </div>

        <SessionList
          sessions={sessions}
          activeId={sessionId ?? undefined}
          characterAvatars={characterAvatars}
          onSelect={(id) => {
            onSelectSession(id);
            onCloseDrawer();
          }}
          onNew={() => {
            onNewSession();
            onCloseDrawer();
          }}
          onDelete={onDeleteSession}
          onRename={onRenameSession}
          onExport={onExportSession}
        />

        <ThinkPanel
          characterName={characters[0]?.name}
          triggers={triggers}
          conflicts={conflicts}
          onActTrigger={onActTrigger}
          onDismissTrigger={onDismissTrigger}
          onResolveConflict={onResolveConflict}
          onRunThink={onRunThink}
          isThinking={runningThink}
        />

        {/* Inspector section */}
        <div className="flex-1 min-h-0 flex flex-col bg-neutral-950/60">
          <div
            role="tablist"
            aria-label={tr("app.sidebarTitle")}
            className="flex shrink-0 overflow-x-auto chr-no-scrollbar border-b border-neutral-800/80 bg-neutral-950/80 px-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "memory"}
              className={tabClass(inspectorTab === "memory")}
              onClick={() => onSelectTab("memory")}
            >
              {tr("app.memoryTab")}
              {memories.length > 0 && (
                <span className="ml-1 text-[10px] font-mono opacity-70">
                  {memories.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "skills"}
              className={tabClass(inspectorTab === "skills")}
              onClick={() => {
                onSelectTab("skills");
                onRefreshSkills();
              }}
            >
              {tr("app.character")}
              {inspectedSkills.length > 0 && (
                <span className="ml-1 text-[10px] font-mono opacity-70">
                  {inspectedSkills.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "preferences"}
              className={tabClass(inspectorTab === "preferences")}
              onClick={() => {
                onSelectTab("preferences");
                onRefreshPreferences();
              }}
            >
              {prefsLabel}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "threads"}
              className={tabClass(inspectorTab === "threads")}
              onClick={() => {
                onSelectTab("threads");
                onRefreshThreads();
              }}
            >
              {tr("app.threads")}
              {visibleThreads.length > 0 && (
                <span className="ml-1 text-[10px] font-mono opacity-70">
                  {visibleThreads.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "arcs"}
              className={tabClass(inspectorTab === "arcs")}
              onClick={() => onSelectTab("arcs")}
            >
              {tr("app.arcs")}
              {arcVisibleCount > 0 && (
                <span className="ml-1 text-[10px] font-mono opacity-70">
                  {arcVisibleCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "identity"}
              className={tabClass(inspectorTab === "identity", "fuchsia")}
              onClick={() => onSelectTab("identity")}
              title={tr("app.crystallizedIdentitySelfModelCoreTraits")}
            >
              {tr("app.identity")}
              {identityCoreTraitCount > 0 && (
                <span className="ml-1 text-[10px] font-mono opacity-70">
                  {identityCoreTraitCount}
                </span>
              )}
            </button>

            {pluginTabs.map((c) => {
              const tabId = `grimoire:${c.pluginId}`;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === tabId}
                  className={tabClass(inspectorTab === tabId, "violet")}
                  onClick={() => onSelectTab(tabId)}
                  title={`Grimoire: ${c.pluginId}`}
                >
                  {localize(
                    `plugin.${c.pluginId}.tab`,
                    c.title ?? c.pluginId.split(".").pop() ?? c.pluginId
                  )}
                </button>
              );
            })}
          </div>

          <div role="tabpanel" className="flex-1 min-h-0 chr-safe-bottom">
            {inspectorTab === "memory" ? (
              <MemoryInspector
                memories={memories}
                onForget={onForget}
                onPromote={onPromote}
                onDemote={onDemote}
                onRetcon={onRetcon}
              />
            ) : (
              <Suspense fallback={<TabFallback />}>
                {inspectorTab === "skills" ? (
                  <SkillInspector
                    skills={inspectedSkills}
                    onApprove={onSkillApprove}
                    onDisable={onSkillDisable}
                    onArchive={onSkillArchive}
                    onClearOverride={onSkillClearOverride}
                    onRunFormation={onRunFormationNow}
                    isFormationRunning={formationRunning}
                  />
                ) : inspectorTab === "preferences" ? (
                  (() => {
                    const primary = characters[0];
                    if (!primary) {
                      return (
                        <div className="p-6 text-xs text-neutral-500">
                          {tr("app.loadACharacterToSeePreferences")}
                        </div>
                      );
                    }
                    void characterPrefSettingsVersion;
                    const settings = getCharSettings(primary.id);
                    const forChar = inspectedPreferences.filter(
                      (p) => p.character_id === primary.id
                    );
                    return (
                      <PreferenceInspector
                        characterName={primary.name}
                        preferences={forChar}
                        settings={settings}
                        identityNotes={loadIdentityNotes(primary.id)}
                        isFormationRunning={formationRunning}
                        formationStatus={preferenceStatus}
                        onRunFormation={onRunFormationNow}
                        onKeep={onPreferenceKeep}
                        onDismiss={onPreferenceDismiss}
                        onEdit={onPreferenceEdit}
                        onIdentityNotesChange={(notes) =>
                          onIdentityNotesChange(primary.id, notes)
                        }
                        onSettingsChange={(next) =>
                          onCharacterPrefSettingsChange(primary.id, next)
                        }
                      />
                    );
                  })()
                ) : inspectorTab === "threads" ? (
                  <ThreadsInspector
                    threads={visibleThreads}
                    overrides={threadOverrides}
                    totalBeforeFilter={allThreadsCount}
                    onAction={onThreadAction}
                    onClearOverride={onThreadClearOverride}
                    onJumpToMemory={(rid) => {
                      onSelectTab("memory");
                      void rid;
                    }}
                  />
                ) : inspectorTab === "arcs" ? (
                  <ArcInspector
                    arcs={arcs}
                    overrides={arcOverrides}
                    onAction={onArcAction}
                    onClearOverride={onArcClearOverride}
                    onJumpToMemory={(rid) => {
                      onSelectTab("memory");
                      void rid;
                    }}
                  />
                ) : inspectorTab === "identity" ? (
                  <IdentityInspector
                    identity={inspectedIdentity}
                    onRegenerateSelfModel={onRegenerateSelfModel}
                    isRegenerating={isSelfModelRegenerating}
                    onDisableTrait={onDisableCoreTrait}
                    onEnableTrait={onEnableCoreTrait}
                    benchmarkResult={PUBLISHED_BENCHMARK}
                  />
                ) : inspectorTab.startsWith("grimoire:") ? (
                  (() => {
                    const pluginId = inspectorTab.slice("grimoire:".length);
                    const contrib = pluginTabs.find(
                      (c) => c.pluginId === pluginId
                    );
                    if (!contrib) {
                      return (
                        <div className="p-6 text-xs text-neutral-500">
                          {tr("app.plugin")} {pluginId}{" "}
                          {tr("app.noLongerContributesToThisSlot")}
                        </div>
                      );
                    }
                    const Component = contrib.component;
                    return (
                      <Component
                        pluginId={pluginId}
                        characterId={characters[0]?.id ?? null}
                      />
                    );
                  })()
                ) : null}
              </Suspense>
            )}
          </div>
        </div>
      </aside>
    </>
  );
});
