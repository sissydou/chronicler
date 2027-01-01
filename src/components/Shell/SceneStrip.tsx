import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import { IntensityPicker } from "../Settings/IntensityPicker";
import { PresetPicker } from "../Settings/PresetPicker";
import type { Character } from "../../lib/orchestrator/types";
import type { ProviderConfigEntry, UserPersona } from "../../lib/config";
import type { IntensityId } from "../../lib/intensity/registry";
import type { PresetId } from "../../lib/sampling/presets";
import type { DemoKey } from "../../lib/cards/demos";

interface SceneStripProps {
  characters: Character[];
  speakerAvatars: Record<string, string>;
  personas: UserPersona[];
  currentPersonaId: string;
  greetingIndex: number;
  nextSpeakerId: string | null;
  activePresetId: PresetId;
  isSamplingCustom: boolean;
  activeProviderEntry: ProviderConfigEntry | undefined;
  activeIntensityId: IntensityId;
  intensitySnippetsVersion: number;
  currentIntensitySnippet: string;
  isIntensityDefault: boolean;
  authorNote: string;
  authorNoteDepth: number;
  authorNoteOpen: boolean;
  onLoadDemo: (key: DemoKey) => void;
  onSwitchPersona: (id: string) => void;
  onChangeGreeting: (index: number) => void;
  onChangeNextSpeaker: (id: string) => void;
  onPickPreset: (id: PresetId) => void;
  onIntensitySelect: (id: IntensityId) => void;
  onIntensitySaveSnippet: (id: IntensityId, snippet: string) => void;
  onIntensityResetSnippet: (id: IntensityId) => void;
  onToggleAuthorNote: () => void;
  onChangeAuthorNote: (value: string) => void;
  onChangeAuthorNoteDepth: (depth: number) => void;
}

export const SceneStrip = memo(function SceneStrip({
  characters,
  speakerAvatars,
  personas,
  currentPersonaId,
  greetingIndex,
  nextSpeakerId,
  activePresetId,
  isSamplingCustom,
  activeProviderEntry,
  activeIntensityId,
  intensitySnippetsVersion,
  currentIntensitySnippet,
  isIntensityDefault,
  authorNote,
  authorNoteDepth,
  authorNoteOpen,
  onLoadDemo,
  onSwitchPersona,
  onChangeGreeting,
  onChangeNextSpeaker,
  onPickPreset,
  onIntensitySelect,
  onIntensitySaveSnippet,
  onIntensityResetSnippet,
  onToggleAuthorNote,
  onChangeAuthorNote,
  onChangeAuthorNoteDepth,
}: SceneStripProps) {
  const { t: tr } = useI18n();

  if (characters.length === 0) return null;

  const hasAuthorNote = authorNote.trim().length > 0;

  return (
    <div
      className="relative z-10 border-b border-neutral-800/70 bg-neutral-950/55 backdrop-blur-sm"
      aria-label={tr("app.sceneControls")}
    >
      <div className="px-3 sm:px-5 py-1.5 flex items-center gap-2 flex-wrap">
        {/* Participants */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
            {tr("app.scene")}
          </span>
          {characters.map((c) => {
            const avatar = speakerAvatars[c.id];
            return (
              <span
                key={c.id}
                className="text-xs px-2 py-0.5 rounded-full bg-neutral-800/80 border border-neutral-700/60 text-neutral-200 flex items-center gap-1.5"
              >
                {avatar && (
                  <img
                    src={avatar}
                    alt=""
                    className="w-4 h-4 rounded-full object-cover"
                  />
                )}
                <span className="max-w-[16ch] truncate">{c.name}</span>
              </span>
            );
          })}

          {characters.length === 1 && characters[0].id.startsWith("ren-") && (
            <button
              type="button"
              className="text-[11px] px-2 py-0.5 rounded-full border border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:border-emerald-500 hover:text-emerald-200"
              onClick={() => onLoadDemo("mei")}
              title={tr("app.addMeiToMakeThisA")}
            >
              {tr("app.meiTryGroup")}
            </button>
          )}
        </div>

        {/* Inline session selectors */}
        {personas.length > 1 && (
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-neutral-500">
              {tr("app.as")}
            </span>
            <select
              className="text-xs bg-neutral-900/80 border border-neutral-800 rounded-md px-2 py-0.5 text-neutral-200"
              value={currentPersonaId}
              onChange={(e) => onSwitchPersona(e.currentTarget.value)}
              title={tr("app.userPersonaForThisSession")}
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {characters.length === 1 && (characters[0].greetings?.length ?? 0) > 1 && (
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-neutral-500">
              {tr("app.greeting")}
            </span>
            <select
              className="text-xs bg-neutral-900/80 border border-neutral-800 rounded-md px-2 py-0.5 text-neutral-200"
              value={greetingIndex}
              onChange={(e) => onChangeGreeting(Number(e.currentTarget.value))}
            >
              {characters[0].greetings?.map((_, i) => (
                <option key={i} value={i}>
                  {i + 1} / {characters[0].greetings?.length}
                </option>
              ))}
            </select>
          </div>
        )}

        {characters.length > 1 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-neutral-500">
              {tr("app.nextToSpeak")}
            </span>
            <select
              className="text-xs bg-neutral-900/80 border border-neutral-800 rounded-md px-2 py-0.5 text-neutral-200"
              value={nextSpeakerId ?? ""}
              onChange={(e) => onChangeNextSpeaker(e.currentTarget.value)}
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Right controls: Preset (on small screens) + Intensity + Author's Note */}
        <div className="ml-auto flex items-center gap-1.5 flex-wrap">
          <div className="md:hidden">
            <PresetPicker
              presetId={activePresetId}
              isCustom={isSamplingCustom}
              provider={activeProviderEntry}
              onSelect={onPickPreset}
              onReapply={() => onPickPreset(activePresetId)}
            />
          </div>

          <IntensityPicker
            key={`intensity-${intensitySnippetsVersion}`}
            intensityId={activeIntensityId}
            provider={
              activeProviderEntry
                ? {
                    kind: activeProviderEntry.kind,
                    model: activeProviderEntry.model,
                  }
                : undefined
            }
            currentSnippet={currentIntensitySnippet}
            isDefault={isIntensityDefault}
            onSelect={onIntensitySelect}
            onSaveSnippet={onIntensitySaveSnippet}
            onResetSnippet={onIntensityResetSnippet}
          />

          <button
            type="button"
            onClick={onToggleAuthorNote}
            aria-expanded={authorNoteOpen}
            aria-pressed={authorNoteOpen}
            className={`text-[11px] px-2.5 py-0.5 rounded-md border flex items-center gap-1 ${
              hasAuthorNote
                ? "border-amber-700/60 bg-amber-900/20 text-amber-200"
                : "border-neutral-800 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200"
            }`}
            title={tr("app.authorsNotePersistentSteeringForThe")}
          >
            <span>{tr("app.authorsNote")}</span>
            {hasAuthorNote && (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-amber-400"
              />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Author's Note steering panel */}
      {authorNoteOpen && (
        <div className="chr-slide-down px-3 sm:px-5 pb-3 pt-1 space-y-2 border-t border-neutral-800/60 bg-neutral-950/60">
          <textarea
            value={authorNote}
            onChange={(e) => onChangeAuthorNote(e.currentTarget.value)}
            placeholder={tr("app.steeringNotesInjectedEveryTurnE")}
            rows={2}
            className="w-full bg-neutral-900/90 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 resize-y"
          />
          <div className="flex flex-wrap items-center gap-3 text-[10px] text-neutral-500">
            <span className="uppercase tracking-wider font-semibold">
              {tr("app.depth")}
            </span>
            <input
              type="range"
              min={0}
              max={5}
              step={1}
              value={authorNoteDepth}
              onChange={(e) =>
                onChangeAuthorNoteDepth(Number(e.currentTarget.value))
              }
              className="flex-1 max-w-[180px] accent-emerald-500"
            />
            <span className="font-mono text-neutral-300 min-w-[68px]">
              {authorNoteDepth === 0
                ? tr("app.systemPrompt")
                : tr("app.turnsBack", { count: authorNoteDepth })}
            </span>
            <span
              className="text-neutral-500 hover:text-neutral-300 cursor-help"
              title={tr("app.authorNoteDepthHint")}
            >
              (?)
            </span>
          </div>
        </div>
      )}
    </div>
  );
});
