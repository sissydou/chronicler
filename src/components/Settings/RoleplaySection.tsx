import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import type { ChroniclerConfig } from "../../lib/config";
import {
  LabeledInput,
  LabeledSelect,
  SettingsSectionHeading,
  ToggleCard,
} from "./SettingsPrimitives";

interface RoleplaySectionProps {
  draft: ChroniclerConfig;
  onChange: (next: ChroniclerConfig) => void;
}

export const RoleplaySection = memo(function RoleplaySection({
  draft,
  onChange,
}: RoleplaySectionProps) {
  const { t: tr } = useI18n();

  return (
    <div className="space-y-4">
      <ToggleCard
        heading={tr("settings.sceneBoard")}
        title={tr("settings.keepTheSceneBoardUpTo")}
        description={tr("settings.afterEachReplyOneSmallExtra")}
        checked={draft.scene_tracking !== false}
        onChange={(checked) => onChange({ ...draft, scene_tracking: checked })}
      />

      <ToggleCard
        heading={tr("settings.longChatMemory")}
        title={tr("settings.keepARunningStorySoFar")}
        description={tr("settings.olderMessagesAreSummarisedIntoShort")}
        checked={draft.story_summary !== false}
        onChange={(checked) => onChange({ ...draft, story_summary: checked })}
      />

      <ToggleCard
        heading={tr("sceneHud.consequences")}
        title={tr("settings.theWorldRemembersWhatYouDo")}
        description={tr("settings.theftsLiesPromisesViolenceAndSecrets")}
        checked={draft.consequences !== false}
        onChange={(checked) => onChange({ ...draft, consequences: checked })}
      />

      <ToggleCard
        heading={tr("settings.characterIdentity")}
        title={tr("settings.spellOutWhatACharactersCore")}
        description={tr("settings.onceACharacterHasDevelopedCore")}
        checked={draft.enact_traits === true}
        onChange={(checked) => onChange({ ...draft, enact_traits: checked })}
      />

      <div>
        <SettingsSectionHeading title={tr("settings.proactiveMessages")} />
        <div className="border border-neutral-800/90 rounded-xl p-3.5 bg-neutral-950/75 space-y-3">
          <LabeledSelect
            label={tr("settings.characterTakesInitiative")}
            value={draft.proactive_mode ?? "off"}
            options={[
              { value: "off", label: tr("settings.offOnlyReplyToUser") },
              {
                value: "passive",
                label: tr("settings.passiveAfterIdleStrongUrge"),
              },
              {
                value: "aggressive",
                label: tr("settings.aggressiveAnyPendingUrge"),
              },
            ]}
            onChange={(v) =>
              onChange({
                ...draft,
                proactive_mode: v as "off" | "passive" | "aggressive",
              })
            }
          />

          {draft.proactive_mode === "passive" && (
            <LabeledInput
              label={tr("settings.idleThresholdSeconds")}
              type="number"
              value={String(draft.proactive_idle_seconds ?? 180)}
              onChange={(v) =>
                onChange({
                  ...draft,
                  proactive_idle_seconds: Number(v) || 180,
                })
              }
            />
          )}

          <p className="text-[11px] text-neutral-400 leading-relaxed">
            {tr("settings.theCharacterActsOnAccumulatedUrges")}
          </p>
        </div>
      </div>
    </div>
  );
});
