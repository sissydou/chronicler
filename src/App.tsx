import { lazy, Suspense, useCallback, useMemo } from "react";
import "./App.css";
import { useI18n } from "./lib/i18n";
import { activeProvider, needsProvider } from "./lib/config";
import { ambientFor } from "./lib/images/ambient";
import { summarizeActiveArcs } from "./lib/arcs/cluster";
import { openDeeds } from "./lib/scene/ledger";
import { BEATS, turnsUntilBeat } from "./lib/scene/pacing";
import { exchangeNo, pacingLevel } from "./lib/runtime/factory";
import { useChroniclerApp } from "./hooks/useChroniclerApp";
import { ChatPane } from "./components/Chat/ChatPane";
import { SceneHud } from "./components/Chat/SceneHud";
import { StoryHud } from "./components/Chat/StoryHud";
import { EmptyState } from "./components/Brand/EmptyState";
import { UpdateBar } from "./components/Notices/UpdateBar";
import { NoModelBar } from "./components/Notices/NoModelBar";
import { AppHeader } from "./components/Shell/AppHeader";
import { SceneStrip } from "./components/Shell/SceneStrip";
import { StatusBanners } from "./components/Shell/StatusBanners";
import { InspectorSidebar } from "./components/Shell/InspectorSidebar";
import { ModalHost } from "./components/Shell/ModalHost";

// Lazy-load the Character Library so chat-first sessions don't pay for it upfront.
const CharacterLibrary = lazy(() =>
  import("./components/Library/CharacterLibrary").then((m) => ({
    default: m.CharacterLibrary,
  }))
);

function App() {
  const { t: tr } = useI18n();
  const app = useChroniclerApp();

  const {
    config,
    view,
    setView,
    setSettingsOpen,
    setPromptInspectorOpen,
    setBrowseGrimoireOpen,
    setHelpOpen,
    setSearchOpen,
    setEditingCharacterId,
    setLorebookCharacterId,
    setDrawerOpen,
    setInspectorTab,
    setHighlightTurnId,
    setErrorMsg,
    setPresetToast,
    setAuthorNoteOpen,
    onImportCard,
    loadDemoCharacter,
    dismissWizard,
    characters,
    sessions,
    libraryCharacters,
    worlds,
    turns,
    sceneBoard,
    ledger,
    chronicle,
    backdropUrl,
    imageStatus,
    inspector,
    audit,
  } = app;

  const {
    refreshSkills,
    refreshMemories,
  } = inspector;
  const {
    extractAuditTraits,
    startAudit,
    setAuditOpen,
  } = audit;

  const activeProviderEntry = useMemo(() => activeProvider(config), [config]);
  const showNoModel = useMemo(() => needsProvider(config), [config]);

  const backendLabel =
    config.yantrikdb.kind === "mcp" ? "yantrikdb" : tr("app.inMemoryBackend");
  const providerLabel = activeProviderEntry?.label ?? "mock";

  const headerTitle =
    characters.length === 0
      ? "Chronicler"
      : characters.length === 1
      ? characters[0].name
      : characters.map((c) => c.name).join(" & ");

  const headerSubtitle =
    characters.length === 0
      ? tr("app.localFirstRoleplayWithLivingMemory")
      : characters.length === 1
      ? characters[0].description ?? ""
      : tr("app.groupScene", { count: characters.length });

  const activeCharacterName =
    characters.length === 1
      ? characters[0].name
      : characters.length > 1
      ? characters.find((c) => c.id === app.nextSpeakerId)?.name
      : undefined;

  const activeArcsLine = useMemo(
    () => summarizeActiveArcs(inspector.arcs),
    [inspector.arcs]
  );

  const ambientBg = useMemo(
    () => (config.images?.ambient !== false ? ambientFor(sceneBoard) : null),
    [config.images?.ambient, sceneBoard]
  );

  const consequencesProp = useMemo(() => {
    if (config.consequences === false || !app.ledgerTrackerRef.current) {
      return undefined;
    }
    return {
      deeds: openDeeds(ledger),
      turn: exchangeNo(turns),
      answered: ledger.deeds.filter((d) => d.status === "answered").length,
      onDismiss: app.onDismissDeed,
    };
  }, [app.ledgerTrackerRef, app.onDismissDeed, config.consequences, ledger, turns]);

  const imagesProp = useMemo(() => {
    if (!config.images?.generate) return undefined;
    return {
      busy: imageStatus.busy,
      error: imageStatus.error,
      hasBackdrop: !!backdropUrl,
      onRedraw: app.redrawBackdrop,
    };
  }, [app.redrawBackdrop, backdropUrl, config.images?.generate, imageStatus.busy, imageStatus.error]);

  const pacingProp = useMemo(() => {
    const level = pacingLevel(config);
    return {
      level,
      turnsUntil: turnsUntilBeat(sceneBoard, level),
      lastBeat: BEATS.find((b) => b.id === sceneBoard.last_beat)?.label,
      onChange: app.onPacingChange,
    };
  }, [app.onPacingChange, config, sceneBoard]);

  const handleOpenSettings = useCallback(() => setSettingsOpen(true), [setSettingsOpen]);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), [setSettingsOpen]);
  const handleBackToLibrary = useCallback(() => setView("library"), [setView]);
  const handleOpenSearch = useCallback(() => setSearchOpen(true), [setSearchOpen]);
  const handleOpenSkillsTab = useCallback(() => {
    setInspectorTab("skills");
    setDrawerOpen(true);
    void refreshSkills();
  }, [refreshSkills, setDrawerOpen, setInspectorTab]);
  const handleOpenPrompt = useCallback(() => setPromptInspectorOpen(true), [setPromptInspectorOpen]);
  const handleClosePrompt = useCallback(() => setPromptInspectorOpen(false), [setPromptInspectorOpen]);
  const handleOpenGrimoire = useCallback(() => setBrowseGrimoireOpen(true), [setBrowseGrimoireOpen]);
  const handleCloseGrimoire = useCallback(() => setBrowseGrimoireOpen(false), [setBrowseGrimoireOpen]);
  const handleOpenHelp = useCallback(() => setHelpOpen(true), [setHelpOpen]);
  const handleCloseHelp = useCallback(() => setHelpOpen(false), [setHelpOpen]);
  const handleOpenMobileDrawer = useCallback(() => setDrawerOpen(true), [setDrawerOpen]);
  const handleCloseMobileDrawer = useCallback(() => setDrawerOpen(false), [setDrawerOpen]);
  const handleToggleAuthorNote = useCallback(
    () => setAuthorNoteOpen((v) => !v),
    [setAuthorNoteOpen]
  );
  const handleDismissError = useCallback(() => setErrorMsg(null), [setErrorMsg]);
  const handleDismissToast = useCallback(() => setPresetToast(null), [setPresetToast]);
  const handleCloseCharacterEditor = useCallback(
    () => setEditingCharacterId(null),
    [setEditingCharacterId]
  );
  const handleCloseAudit = useCallback(() => setAuditOpen(false), [setAuditOpen]);
  const handleAuditExtract = useCallback(() => {
    void extractAuditTraits();
  }, [extractAuditTraits]);
  const handleAuditRun = useCallback(() => {
    void startAudit();
  }, [startAudit]);

  const handleEmptyStateImport = useCallback(() => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".png,.json";
    inp.onchange = () => {
      const f = inp.files?.[0];
      if (f) void onImportCard(f);
    };
    inp.click();
  }, [onImportCard]);

  const handleWizardImportCard = useCallback(
    (f: File) => {
      void onImportCard(f);
      dismissWizard();
    },
    [dismissWizard, onImportCard]
  );

  const handleWizardTryDemo = useCallback(() => {
    void loadDemoCharacter("ren");
    dismissWizard();
  }, [dismissWizard, loadDemoCharacter]);

  const handleOpenCharacterLorebook = useCallback(
    (id: string) => {
      setLorebookCharacterId(id);
      setEditingCharacterId(null);
    },
    [setEditingCharacterId, setLorebookCharacterId]
  );

  const handleCloseLorebook = useCallback(() => {
    setLorebookCharacterId(null);
    void refreshMemories();
  }, [refreshMemories, setLorebookCharacterId]);

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
    setHighlightTurnId(undefined);
  }, [setHighlightTurnId, setSearchOpen]);

  const modalHost = (
    <ModalHost
      config={config}
      characters={characters}
      libraryCharacters={libraryCharacters}
      worlds={worlds}
      turns={turns}
      sessionId={app.sessionId}
      lastPromptCapture={app.lastPromptCapture}
      mcpRegistry={app.mcpRegistryRef.current}
      yantrikClient={app.clientRef.current}
      settingsOpen={app.settingsOpen}
      onCloseSettings={handleCloseSettings}
      onSaveSettings={app.onSaveSettings}
      onExportBackup={app.onExportBackup}
      onImportBackup={app.onImportBackup}
      wizardOpen={app.wizardOpen}
      onApplyWizardPatch={app.applyWizardPatch}
      onWizardImportCard={handleWizardImportCard}
      onWizardTryDemo={handleWizardTryDemo}
      onDismissWizard={dismissWizard}
      editingCharacterId={app.editingCharacterId}
      onCloseCharacterEditor={handleCloseCharacterEditor}
      onOpenCharacterLorebook={handleOpenCharacterLorebook}
      onSaveEditedCharacter={app.onSaveEditedCharacter}
      lorebookCharacterId={app.lorebookCharacterId}
      onCloseLorebook={handleCloseLorebook}
      promptInspectorOpen={app.promptInspectorOpen}
      onClosePromptInspector={handleClosePrompt}
      browseGrimoireOpen={app.browseGrimoireOpen}
      onCloseBrowseGrimoire={handleCloseGrimoire}
      searchOpen={app.searchOpen}
      onCloseSearch={handleCloseSearch}
      onJumpToTurn={app.onJumpToTurnFromSearch}
      onJumpToSession={app.onJumpToSessionFromSearch}
      helpOpen={app.helpOpen}
      onCloseHelp={handleCloseHelp}
      auditOpen={audit.auditOpen}
      auditTraits={audit.auditTraits}
      auditExtracting={audit.auditExtracting}
      auditReport={audit.auditReport}
      auditRunning={audit.auditRunning}
      auditJudgeLabel={audit.auditJudge()?.label ?? null}
      onAuditTraitsChange={audit.setAuditTraits}
      onAuditExtract={handleAuditExtract}
      onAuditRun={handleAuditRun}
      onAuditCancel={audit.cancelAudit}
      onAuditJump={audit.jumpToTurn}
      onCloseAudit={handleCloseAudit}
    />
  );

  if (view === "library") {
    return (
      <div className="h-dvh text-sm flex flex-col">
        <UpdateBar />
        {showNoModel && <NoModelBar onOpenSettings={handleOpenSettings} />}
        <div className="flex-1 min-h-0">
          <Suspense
            fallback={
              <div className="h-full flex items-center justify-center text-xs text-neutral-500">
                {tr("app.loadingView")}
              </div>
            }
          >
            <CharacterLibrary
              characters={libraryCharacters}
              sessions={sessions}
              worlds={worlds}
              onPickCharacter={app.onPickCharacterFromLibrary}
              onNewSessionFor={app.onNewSessionForCharacter}
              onImportFile={(f) => {
                setView("chat");
                void app.onImportCard(f);
              }}
              onDemo={(key) => {
                setView("chat");
                void app.loadDemoCharacter(key);
              }}
              onDeleteCharacter={app.onDeleteLibraryCharacter}
              onEditCharacter={(id) => app.setEditingCharacterId(id)}
              onOpenSettings={handleOpenSettings}
              onCreateWorld={app.onCreateWorld}
              onEditWorld={app.onEditWorld}
              onEditWorldLorebook={app.onEditWorldLorebook}
              onDeleteWorld={app.onDeleteWorld}
              onStartStory={() => void app.onStartStory()}
            />
          </Suspense>
        </div>
        {modalHost}
      </div>
    );
  }

  return (
    <div
      className={`grid h-dvh grid-cols-1 text-sm ${
        app.desktopSidebarOpen ? "lg:grid-cols-[1fr_360px]" : "lg:grid-cols-1"
      }`}
    >
      {/* Ambient scene mood wash */}
      {ambientBg && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 transition-[background] duration-1000"
          style={{ background: ambientBg }}
        />
      )}

      {/* Main Workspace Column */}
      <div className="relative isolate flex flex-col min-h-0 min-w-0">
        {backdropUrl && (
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-cover bg-center opacity-45"
            style={{ backgroundImage: `url("${backdropUrl}")` }}
          />
        )}

        <AppHeader
          characters={characters}
          speakerAvatars={app.speakerAvatars}
          headerTitle={headerTitle}
          headerSubtitle={headerSubtitle}
          backendLabel={backendLabel}
          providerLabel={providerLabel}
          formedSkillCount={inspector.formedSkillCount}
          activePresetId={app.activePresetId}
          isSamplingCustom={app.isSamplingCustom}
          activeProviderEntry={activeProviderEntry}
          drawerOpen={app.drawerOpen}
          desktopSidebarOpen={app.desktopSidebarOpen}
          onBackToLibrary={handleBackToLibrary}
          onOpenSearch={handleOpenSearch}
          onOpenSkillsTab={handleOpenSkillsTab}
          onPickPreset={app.onPickPreset}
          onOpenSettings={handleOpenSettings}
          onImportCard={app.onImportCard}
          onOpenPrompt={handleOpenPrompt}
          onOpenGrimoire={handleOpenGrimoire}
          onOpenHelp={handleOpenHelp}
          onOpenAudit={audit.openAudit}
          onOpenMobileDrawer={handleOpenMobileDrawer}
          onToggleDesktopSidebar={app.toggleDesktopSidebar}
        />

        <SceneStrip
          characters={characters}
          speakerAvatars={app.speakerAvatars}
          personas={config.user_personas ?? []}
          currentPersonaId={app.currentPersona().id}
          greetingIndex={app.greetingIndex}
          nextSpeakerId={app.nextSpeakerId}
          activePresetId={app.activePresetId}
          isSamplingCustom={app.isSamplingCustom}
          activeProviderEntry={activeProviderEntry}
          activeIntensityId={app.activeIntensityId}
          intensitySnippetsVersion={app.intensitySnippetsVersion}
          currentIntensitySnippet={app.effectiveIntensitySnippet(app.activeIntensityId)}
          isIntensityDefault={app.isIntensityDefault(app.activeIntensityId)}
          authorNote={app.authorNote}
          authorNoteDepth={app.authorNoteDepth}
          authorNoteOpen={app.authorNoteOpen}
          onLoadDemo={app.loadDemoCharacter}
          onSwitchPersona={app.onSwitchPersona}
          onChangeGreeting={app.onChangeGreeting}
          onChangeNextSpeaker={app.setNextSpeakerId}
          onPickPreset={app.onPickPreset}
          onIntensitySelect={app.onIntensitySelect}
          onIntensitySaveSnippet={app.onIntensitySaveSnippet}
          onIntensityResetSnippet={app.onIntensityResetSnippet}
          onToggleAuthorNote={handleToggleAuthorNote}
          onChangeAuthorNote={app.setAuthorNote}
          onChangeAuthorNoteDepth={app.setAuthorNoteDepth}
        />

        <StatusBanners
          showNoModel={showNoModel}
          errorMsg={app.errorMsg}
          presetToast={app.presetToast}
          busyAction={app.busyAction}
          onOpenSettings={handleOpenSettings}
          onDismissError={handleDismissError}
          onDismissToast={handleDismissToast}
        />

        <main className="flex-1 min-h-0">
          {characters.length === 0 ? (
            <EmptyState
              onImport={handleEmptyStateImport}
              onDemo={(key) => void app.loadDemoCharacter(key)}
              onOpenSettings={handleOpenSettings}
              hasPriorSessions={sessions.length > 0}
            />
          ) : (
            <div className="flex h-full min-h-0 flex-col">
              {config.story_summary !== false && app.chronicleWriterRef.current && (
                <StoryHud
                  chronicle={chronicle}
                  busy={app.chronicleBusy}
                  onEditChapter={app.onEditChapter}
                  onDeleteChapter={app.onDeleteChapter}
                  onEditEarlier={app.onEditEarlier}
                  onRebuild={app.onRebuildChronicle}
                />
              )}

              <SceneHud
                state={sceneBoard}
                tracking={
                  config.scene_tracking === false
                    ? "off"
                    : app.sceneTrackerRef.current
                    ? "on"
                    : "needs-model"
                }
                updating={app.sceneUpdating}
                consequences={consequencesProp}
                images={imagesProp}
                pacing={pacingProp}
                onChange={app.onChangeSceneBoard}
                onClear={app.onClearSceneBoard}
              />

              <div className="flex-1 min-h-0">
                <ChatPane
                  turns={turns}
                  onSend={app.onSend}
                  vision={app.visionProp}
                  isThinking={app.thinking}
                  onStop={app.stopGeneration}
                  streamingText={app.streamingText}
                  slashCommands={app.grimoireSlashCommands}
                  onSlashCommand={app.onSlashCommand}
                  recap={app.recap}
                  activeArcsLine={activeArcsLine}
                  characterName={activeCharacterName}
                  speakerNames={app.speakerNames}
                  speakerAvatars={app.speakerAvatars}
                  hasBackdrop={!!backdropUrl}
                  highlightTurnId={app.highlightTurnId}
                  onEditMessage={app.onEditMessage}
                  onDeleteMessage={app.onDeleteMessage}
                  onRegenerate={app.onRegenerate}
                  onContinue={app.onContinue}
                  onImpersonate={app.onImpersonate}
                  onSwipeChange={app.onSwipeChange}
                  onFork={app.onForkSession}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Right Inspector & Sessions Sidebar / Mobile Drawer */}
      <InspectorSidebar
        drawerOpen={app.drawerOpen}
        desktopSidebarOpen={app.desktopSidebarOpen}
        onCloseDrawer={handleCloseMobileDrawer}
        sessions={sessions}
        sessionId={app.sessionId}
        characterAvatars={app.characterAvatars}
        onSelectSession={app.switchSession}
        onNewSession={app.startNewSession}
        onDeleteSession={app.onDeleteSession}
        onRenameSession={app.onRenameSession}
        onExportSession={app.onExportSession}
        characters={characters}
        triggers={inspector.triggers}
        conflicts={inspector.conflicts}
        runningThink={inspector.runningThink}
        onActTrigger={inspector.onActTrigger}
        onDismissTrigger={inspector.onDismissTrigger}
        onResolveConflict={inspector.onResolveConflict}
        onRunThink={inspector.onRunThink}
        inspectorTab={app.inspectorTab}
        onSelectTab={app.setInspectorTab}
        memories={inspector.memories}
        onForget={inspector.onForget}
        onPromote={inspector.onPromote}
        onDemote={inspector.onDemote}
        onRetcon={inspector.onRetcon}
        inspectedSkills={inspector.inspectedSkills}
        formationRunning={inspector.formationRunning}
        onRefreshSkills={inspector.refreshSkills}
        onSkillApprove={inspector.onSkillApprove}
        onSkillDisable={inspector.onSkillDisable}
        onSkillArchive={inspector.onSkillArchive}
        onSkillClearOverride={inspector.onSkillClearOverride}
        onRunFormationNow={inspector.onRunFormationNow}
        inspectedPreferences={inspector.inspectedPreferences}
        preferenceStatus={inspector.preferenceStatus}
        characterPrefSettingsVersion={inspector.characterPrefSettingsVersion}
        getCharSettings={inspector.getCharSettings}
        loadIdentityNotes={inspector.loadIdentityNotes}
        onRefreshPreferences={inspector.refreshPreferences}
        onPreferenceKeep={inspector.onPreferenceKeep}
        onPreferenceDismiss={inspector.onPreferenceDismiss}
        onPreferenceEdit={inspector.onPreferenceEdit}
        onIdentityNotesChange={inspector.onIdentityNotesChange}
        onCharacterPrefSettingsChange={inspector.onCharacterPrefSettingsChange}
        visibleThreads={inspector.visibleThreads}
        allThreadsCount={inspector.allThreads.length}
        threadOverrides={inspector.threadOverridesRef.current}
        onRefreshThreads={inspector.refreshThreads}
        onThreadAction={inspector.onThreadAction}
        onThreadClearOverride={inspector.onThreadClearOverride}
        arcs={inspector.arcs}
        arcVisibleCount={inspector.arcVisibleCount}
        arcOverrides={inspector.arcOverridesRef.current}
        onArcAction={inspector.onArcAction}
        onArcClearOverride={inspector.onArcClearOverride}
        inspectedIdentity={inspector.inspectedIdentity}
        identityCoreTraitCount={inspector.identityCoreTraitCount}
        isSelfModelRegenerating={inspector.isSelfModelRegenerating}
        onRegenerateSelfModel={inspector.onRegenerateSelfModel}
        onDisableCoreTrait={inspector.onDisableCoreTrait}
        onEnableCoreTrait={inspector.onEnableCoreTrait}
        grimoireHost={app.grimoireHostRef.current}
        grimoireVersion={app.grimoireVersion}
      />

      {modalHost}
    </div>
  );
}

export default App;
