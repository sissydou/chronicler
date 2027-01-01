import type { ChroniclerConfig } from "../config";

const DISMISS_KEY = "chronicler.onboarding_v1_dismissed";

export function hasDismissedWizard(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function markWizardDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Detect first-run state — no real providers wired, no persona set.
 *  We treat the mock-only default config as "untouched": if the user added
 *  any provider beyond Mock or set a non-"You" persona, the wizard stays
 *  out of the way. */
export function shouldShowWizard(cfg: ChroniclerConfig): boolean {
  if (hasDismissedWizard()) return false;
  const realProviders = (cfg.providers ?? []).filter((p) => p.kind !== "mock");
  const personaConfigured = (cfg.user_personas ?? []).some(
    (p) => p.name && p.name !== "You" && p.name !== "Untitled persona"
  );
  return !realProviders.length && !personaConfigured;
}
