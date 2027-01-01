import { useI18n } from "../../../lib/i18n";
import { traitFidelity, verdictOf, type BenchmarkProviderResult } from "../../../lib/identity/benchmark";
import { PUBLISHED_BENCHMARK as R } from "../../../lib/identity/published-benchmark";

const ROWS = ["trait_adherence", "voice_signature", "decision_pattern", "relationship_handling", "preference_respect", "refusal_pattern"] as const satisfies readonly (keyof BenchmarkProviderResult["per_dimension_mean"])[];
const COLORS = ["#45cdb4", "var(--c-ink)", "#ff9e62", "#5db9ff", "#ff86ac", "#c9a8ff"];

/** The same character in the same scenes, played by different models. These
 *  are the project's own published numbers, not a test of the open save. */
export function ModelsTab() {
  const { t, locale } = useI18n();
  const name = (p: BenchmarkProviderResult) => (p.arm === "control" ? t("back.models.control", { model: p.provider_id }) : p.provider_id);
  const grid = { gridTemplateColumns: `minmax(120px, 1.3fr) repeat(${R.per_provider.length}, minmax(0, 1fr))` };
  return (
    <>
      <p className="b-lead">{t("back.models.lead")}</p>
      <p className="c-note">
        {t(`back.models.${verdictOf(traitFidelity(R))}`)} {t("back.models.about", { name: R.character_name.replace(/\s*\(.*\)$/, ""), date: new Date(R.ran_at).toLocaleDateString(locale), model: R.judge_model, count: R.scene_labels.length })}
      </p>
      <div role="table" aria-label={t("back.tab.models")} className="b-table">
        <div role="row" style={grid}>
          <span role="columnheader">{t("back.models.what")}</span>
          {R.per_provider.map((p, i) => (
            <span key={name(p)} role="columnheader">
              <i aria-hidden="true" style={{ background: COLORS[i % COLORS.length] }} />
              {name(p)}
            </span>
          ))}
        </div>
        {ROWS.map((k) => (
          <div key={k} role="row" style={grid}>
            <span role="rowheader">
              <b>{t(`back.dim.${k}`)}</b>
              <small>{t(`back.dim.${k}B`)}</small>
            </span>
            {R.per_provider.map((p, i) => {
              const v = p.per_dimension_mean[k];
              return (
                <span key={name(p)} role="cell">
                  {v !== null && (
                    <i aria-hidden="true" className="b-meter">
                      <i style={{ width: `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`, background: COLORS[i % COLORS.length] }} />
                    </i>
                  )}
                  {v === null ? t("back.models.untested") : v.toFixed(2)}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="c-hint" style={{ marginTop: 14 }}>
        {t("back.models.run")} <code>npx tsx scripts/run-cross-model-benchmark.ts</code>
      </p>
    </>
  );
}
