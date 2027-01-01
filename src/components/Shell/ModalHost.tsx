import { lazy, memo, Suspense } from "react";
import { useI18n } from "../../lib/i18n";
import { testProvider } from "../../lib/providers/test-connection";
import { buildProvider } from "../../lib/runtime/factory";
import type { ChroniclerConfig } from "../../lib/config";
import type { Character, ChatTurn, PromptCapture } from "../../lib/orchestrator/types";
import type { World } from "../../lib/worlds/store";
import type { McpServerRegistry } from "../../lib/mcp/registry";
import type { YantrikClient } from "../../lib/yantrikdb/client";
import type { AuditReport } from "../../lib/audit/run";

// Lazy-load all modal & overlay surfaces so they never bloat initial load.
const SettingsPanel = lazy(() =>
  import("../Settings/SettingsPanel").then((m) => ({ default: m.SettingsPanel }))
);
const AuditModal = lazy(() =>
  import("../Chat/AuditModal").then((m) => ({ default: m.AuditModal }))
);
const PromptInspector = lazy(() =>
  import("../Inspector/PromptInspector").then((m) => ({
    default: m.PromptInspector,
  }))
);
const BrowseGrimoireModal = lazy(() =>
  import("../Grimoire/BrowseModal").then((m) => ({
    default: m.BrowseGrimoireModal,
  }))
);
const ChatSearch = lazy(() =>
  import("../Chat/ChatSearch").then((m) => ({ default: m.ChatSearch }))
);
const HelpOverlay = lazy(() =>
  import("../Brand/HelpOverlay").then((m) => ({ default: m.HelpOverlay }))
);
const FirstRunWizard = lazy(() =>
  import("../Onboarding/FirstRunWizard").then((m) => ({
    default: m.FirstRunWizard,
  }))
);
const CharacterEditor = lazy(() =>
  import("../Library/CharacterEditor").then((m) => ({
    default: m.CharacterEditor,
  }))
);
const LorebookEditor = lazy(() =>
  import("../Library/LorebookEditor").then((m) => ({
    default: m.LorebookEditor,
  }))
);

interface ModalHostProps {
  config: ChroniclerConfig;
  characters: Character[];
  libraryCharacters: Character[];
  worlds: World[];
  turns: ChatTurn[];
  sessionId: string | null;
  lastPromptCapture: PromptCapture | null;
  mcpRegistry: McpServerRegistry;
  yantrikClient: YantrikClient;

  settingsOpen: boolean;
  onCloseSettings: () => void;
  onSaveSettings: (cfg: ChroniclerConfig) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;

  wizardOpen: boolean;
  onApplyWizardPatch: (patch: Partial<ChroniclerConfig>) => void;
  onWizardImportCard: (file: File) => void;
  onWizardTryDemo: () => void;
  onDismissWizard: () => void;

  editingCharacterId: string | null;
  onCloseCharacterEditor: () => void;
  onOpenCharacterLorebook: (characterId: string) => void;
  onSaveEditedCharacter: (updated: Character) => Promise<void>;

  lorebookCharacterId: string | null;
  onCloseLorebook: () => void;

  promptInspectorOpen: boolean;
  onClosePromptInspector: () => void;

  browseGrimoireOpen: boolean;
  onCloseBrowseGrimoire: () => void;

  searchOpen: boolean;
  onCloseSearch: () => void;
  onJumpToTurn: (turnId: string) => void;
  onJumpToSession: (newSessionId: string, turnId: string) => Promise<void>;

  helpOpen: boolean;
  onCloseHelp: () => void;

  auditOpen: boolean;
  auditTraits: string[];
  auditExtracting: boolean;
  auditReport: AuditReport | null;
  auditRunning: { done: number; total: number } | null;
  auditJudgeLabel: string | null;
  onAuditTraitsChange: (traits: string[]) => void;
  onAuditExtract: () => void;
  onAuditRun: () => void;
  onAuditCancel: () => void;
  onAuditJump: (turnId: string) => void;
  onCloseAudit: () => void;
}

export const ModalHost = memo(function ModalHost({
  config,
  characters,
  libraryCharacters,
  worlds,
  turns,
  sessionId,
  lastPromptCapture,
  mcpRegistry,
  yantrikClient,
  settingsOpen,
  onCloseSettings,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  wizardOpen,
  onApplyWizardPatch,
  onWizardImportCard,
  onWizardTryDemo,
  onDismissWizard,
  editingCharacterId,
  onCloseCharacterEditor,
  onOpenCharacterLorebook,
  onSaveEditedCharacter,
  lorebookCharacterId,
  onCloseLorebook,
  promptInspectorOpen,
  onClosePromptInspector,
  browseGrimoireOpen,
  onCloseBrowseGrimoire,
  searchOpen,
  onCloseSearch,
  onJumpToTurn,
  onJumpToSession,
  helpOpen,
  onCloseHelp,
  auditOpen,
  auditTraits,
  auditExtracting,
  auditReport,
  auditRunning,
  auditJudgeLabel,
  onAuditTraitsChange,
  onAuditExtract,
  onAuditRun,
  onAuditCancel,
  onAuditJump,
  onCloseAudit,
}: ModalHostProps) {
  const { t: tr } = useI18n();

  const editingTarget = editingCharacterId
    ? libraryCharacters.find((c) => c.id === editingCharacterId) ?? null
    : null;

  const lorebookCharTarget = lorebookCharacterId
    ? libraryCharacters.find((c) => c.id === lorebookCharacterId) ?? null
    : null;
  const lorebookWorldTarget =
    lorebookCharacterId && !lorebookCharTarget
      ? worlds.find((w) => w.id === lorebookCharacterId) ?? null
      : null;

  return (
    <Suspense fallback={null}>
      {wizardOpen && (
        <FirstRunWizard
          onComplete={onApplyWizardPatch}
          onImportCard={onWizardImportCard}
          onTryDemo={onWizardTryDemo}
          onSkip={onDismissWizard}
        />
      )}

      {editingTarget && (
        <CharacterEditor
          character={editingTarget}
          client={yantrikClient}
          worlds={worlds}
          mcpRegistry={mcpRegistry}
          onOpenLorebook={() => onOpenCharacterLorebook(editingTarget.id)}
          onClose={onCloseCharacterEditor}
          onSave={onSaveEditedCharacter}
        />
      )}

      {lorebookCharTarget && (
        <LorebookEditor
          characterId={lorebookCharTarget.id}
          characterName={lorebookCharTarget.name}
          worldId={lorebookCharTarget.world_id}
          client={yantrikClient}
          onClose={onCloseLorebook}
        />
      )}

      {lorebookWorldTarget && (
        <LorebookEditor
          characterId={lorebookWorldTarget.id}
          characterName={tr("app.worldName", { name: lorebookWorldTarget.name })}
          client={yantrikClient}
          onClose={onCloseLorebook}
        />
      )}

      {auditOpen && (
        <AuditModal
          characterName={characters[0]?.name ?? tr("app.characterFallback")}
          traits={auditTraits}
          onTraitsChange={onAuditTraitsChange}
          onExtract={onAuditExtract}
          extracting={auditExtracting}
          report={auditReport}
          running={auditRunning}
          judgeLabel={auditJudgeLabel}
          onRun={onAuditRun}
          onCancel={onAuditCancel}
          onJump={onAuditJump}
          onClose={onCloseAudit}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          onTestProvider={(p) => testProvider(buildProvider(p), p.model)}
          config={config}
          onClose={onCloseSettings}
          onSave={onSaveSettings}
          onExportBackup={onExportBackup}
          onImportBackup={onImportBackup}
          mcpRegistry={mcpRegistry}
          yantrikClient={yantrikClient}
        />
      )}

      {promptInspectorOpen && (
        <PromptInspector
          capture={lastPromptCapture}
          onClose={onClosePromptInspector}
        />
      )}

      {browseGrimoireOpen && (
        <BrowseGrimoireModal onClose={onCloseBrowseGrimoire} />
      )}

      {searchOpen && (
        <ChatSearch
          currentTurns={turns}
          currentSessionId={sessionId}
          onClose={onCloseSearch}
          onJumpToTurn={onJumpToTurn}
          onJumpToSession={onJumpToSession}
        />
      )}

      {helpOpen && <HelpOverlay onClose={onCloseHelp} />}
    </Suspense>
  );
});
