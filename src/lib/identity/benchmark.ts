/** How closely one model kept to the character, averaged over the test scenes. */
export interface BenchmarkProviderResult {
  provider_id: string;
  /** "identity" | "control". Older results predate the control arm and omit
   *  it; treated as "identity". */
  arm?: string;
  mean_overall: number;
  scene_count: number;
  per_dimension_mean: {
    trait_adherence: number;
    voice_signature: number;
    decision_pattern: number;
    relationship_handling: number;
    preference_respect: number;
    /** Null when no scene in this arm tested a limit. */
    refusal_pattern: number | null;
  };
}

/** Fidelity against control — the headline. Absent on pre-2026-08-04 runs. */
export interface BenchmarkSubstrateLift {
  identity_trait_adherence: number;
  control_trait_adherence: number | null;
  lift: number | null;
}

export interface CrossModelBenchmarkResult {
  character_id: string;
  character_name: string;
  ran_at: string;
  judge_model: string;
  participants: string[];
  scene_labels: { id: string; label: string }[];
  cross_provider_variance: number;
  cross_provider_stddev: number;
  per_provider: BenchmarkProviderResult[];
  /** Absent on runs published before the control arm existed. */
  substrate_lift?: BenchmarkSubstrateLift;
}

/** How well the traits themselves came through, over the models that were given
 *  them. This, not the overall mean or how much the models agree, says whether
 *  the character survived: three models can agree on the same bland person. */
export function traitFidelity(r: CrossModelBenchmarkResult): number {
  if (r.substrate_lift) return r.substrate_lift.identity_trait_adherence;
  const rows = r.per_provider.filter((p) => (p.arm ?? "identity") === "identity");
  return rows.length ? rows.reduce((s, p) => s + p.per_dimension_mean.trait_adherence, 0) / rows.length : 0;
}

export type Verdict = "poor" | "partial" | "good";
export const verdictOf = (fidelity: number): Verdict => (fidelity < 0.4 ? "poor" : fidelity < 0.65 ? "partial" : "good");
