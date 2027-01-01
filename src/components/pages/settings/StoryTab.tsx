import { useI18n } from "../../../lib/i18n";
import { SetRow } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { SwitchRow, type TabProps } from "./parts";

const WAITS = [180, 600, 1800, 7200];
type Mode = "off" | "passive" | "aggressive";

export function StoryTab({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const mode: Mode = cfg.proactive_mode ?? "off";
  const wait = cfg.proactive_idle_seconds ?? 180;
  const waits = WAITS.includes(wait) ? WAITS : [...WAITS, wait].sort((a, b) => a - b);
  const span = (s: number) => (s % 3600 === 0 ? t("set.hours", { n: s / 3600 }) : s % 60 === 0 ? t("set.minutes", { n: s / 60 }) : t("set.seconds", { n: s }));
  return (
    <>
      <SwitchRow title={t("set.scene")} hint={t("set.sceneB")} checked={cfg.scene_tracking !== false} onChange={(v) => set({ scene_tracking: v })} />
      <SwitchRow title={t("set.debts")} hint={t("set.debtsB")} checked={cfg.consequences !== false} onChange={(v) => set({ consequences: v })} />
      <SwitchRow title={t("set.recap")} hint={t("set.recapB")} checked={cfg.story_summary !== false} onChange={(v) => set({ story_summary: v })} />
      <SwitchRow title={t("set.enact")} hint={t("set.enactB")} checked={cfg.enact_traits === true} onChange={(v) => set({ enact_traits: v })} />
      <SetRow title={t("set.reach")} hint={t("set.reachB")}>
        <Menu<Mode> label={t("set.reach")} roomy end width={220} value={mode} onChange={(v) => set({ proactive_mode: v })} options={(["off", "passive", "aggressive"] as const).map((value) => ({ value, label: t(`set.reach.${value}`), hint: t(`set.reach.${value}B`) }))} />
      </SetRow>
      {mode === "passive" && (
        <SetRow title={t("set.quiet")} hint={t("set.quietB")}>
          <Menu label={t("set.quiet")} end width={220} value={String(wait)} onChange={(v: string) => set({ proactive_idle_seconds: Number(v) })} options={waits.map((s) => ({ value: String(s), label: span(s) }))} />
        </SetRow>
      )}
    </>
  );
}
