import { useI18n } from "../../lib/i18n";
// Character consistency audit. Shows whether a character's replies have stayed
// true to who it is supposed to be, and lets the player look at each reply that
// didn't. Deliberately honest about what it is: a model reading each reply
// against a list of traits, which catches plain contradictions more reliably
// than subtle ones and is only as good as the model doing the reading.

import type { AuditReport } from "../../lib/audit/run";
import { consistencyScore } from "../../lib/audit/run";

interface Props {
  characterName: string;
  traits: string[];
  onTraitsChange: (traits: string[]) => void;
  onExtract: () => void;
  extracting: boolean;
  report: AuditReport | null;
  running: { done: number; total: number } | null;
  judgeLabel: string | null;
  onRun: () => void;
  onCancel: () => void;
  onJump: (turnId: string) => void;
  onClose: () => void;
}

export function AuditModal(p: Props) {
  const { t: tr } = useI18n();
  const score = p.report ? consistencyScore(p.report) : null;
  const pct = score === null ? null : Math.round(score * 100);
  const tone = pct === null ? "text-neutral-400" : pct >= 90 ? "text-emerald-300" : pct >= 75 ? "text-amber-300" : "text-rose-300";
  const traitText = p.traits.join("\n");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={tr("auditModal.characterConsistency")}>
      <div className="max-h-[88vh] w-[680px] max-w-[96vw] overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-neutral-800 px-5 py-3">
          <h2 className="text-base font-semibold">{tr("auditModal.consistency")} {p.characterName}</h2>
          <button onClick={p.onClose} className="text-sm text-neutral-400 hover:text-neutral-100">{tr("common.close")}</button>
        </header>

        <section className="space-y-4 p-5">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-200">{tr("auditModal.traitsToCheckAgainst")}</h3>
              <button
                type="button"
                onClick={p.onExtract}
                disabled={p.extracting || !p.judgeLabel}
                className="text-[11px] text-neutral-400 hover:text-neutral-100 disabled:opacity-40"
              >
                {p.extracting ? tr("auditModal.readingTheCard") : tr("auditModal.reReadFromTheCard")}
              </button>
            </div>
            <textarea
              value={traitText}
              onChange={(e) => p.onTraitsChange(e.target.value.split("\n"))}
              rows={5}
              placeholder={tr("auditModal.oneTraitPerLineEG")}
              className="w-full resize-y rounded-md border border-neutral-700 bg-neutral-950/60 px-3 py-2 text-xs leading-relaxed text-neutral-100 placeholder:text-neutral-600"
            />
            <p className="mt-1 text-[11px] text-neutral-500">
              {tr("auditModal.takenFromTheCharacterCardPlus")}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {p.running ? (
              <>
                <span className="text-xs text-emerald-300 animate-pulse">{tr("auditModal.checkingReplies")} {p.running.done} {tr("auditModal.of")} {p.running.total}</span>
                <button onClick={p.onCancel} className="rounded-md border border-neutral-700 px-3 py-1 text-xs text-neutral-300">{tr("auditModal.stop")}</button>
              </>
            ) : (
              <button
                onClick={p.onRun}
                disabled={!p.judgeLabel || p.traits.filter((t) => t.trim()).length === 0}
                className="rounded-md bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-500"
              >
                {p.report ? tr("auditModal.runAgain") : tr("auditModal.checkThisChat")}
              </button>
            )}
            <span className="text-[11px] text-neutral-500">
              {p.judgeLabel ? tr("auditModal.judge", { judgeLabel: p.judgeLabel }) : tr("auditModal.needsARealModelChooseOne")}
            </span>
          </div>

          {p.report && (
            <div className="space-y-3">
              <div className="rounded-lg border border-neutral-800 bg-neutral-950/50 px-4 py-3">
                {pct === null ? (
                  <p className="text-sm text-neutral-400">{tr("auditModal.noRepliesCouldBeChecked")}{p.report.errors ? tr("auditModal.theModelWasUnreachable") : ""}.</p>
                ) : (
                  <>
                    <p className={`text-3xl font-semibold ${tone}`}>{pct}% <span className="text-sm font-normal text-neutral-400">{tr("auditModal.consistent")}</span></p>
                    <p className="text-xs text-neutral-400">
                      {p.report.audited - p.report.flagged} {tr("auditModal.of2")} {p.report.audited} {tr("auditModal.repliesHadNoContradictionWithThe")}
                      {p.report.errors ? tr("auditModal.errors", { count: p.report.errors }) : ""}
                      {p.report.partial ? tr("auditModal.stoppedEarly") : ""}
                    </p>
                  </>
                )}
                <p className="mt-2 text-[11px] leading-snug text-neutral-500">
                  {tr("auditModal.aModelReadEachReplyAgainst")}
                </p>
              </div>

              {p.report.by_trait.some((n) => n > 0) && (
                <div className="space-y-1">
                  {p.report.traits.map((t, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11px]">
                      <span className="w-6 text-right text-neutral-500">{p.report!.by_trait[i] ?? 0}</span>
                      <div className="h-1.5 w-24 overflow-hidden rounded bg-neutral-800">
                        <div className="h-full bg-rose-400/80" style={{ width: `${Math.min(100, ((p.report!.by_trait[i] ?? 0) / Math.max(1, p.report!.audited)) * 400)}%` }} />
                      </div>
                      <span className="truncate text-neutral-400">{t}</span>
                    </div>
                  ))}
                </div>
              )}

              {p.report.findings.length > 0 ? (
                <ul className="space-y-2">
                  {p.report.findings.map((f) => (
                    <li key={f.turn_id} className="rounded-md border border-neutral-800 bg-neutral-950/40 p-2.5">
                      {f.flags.map((fl, i) => (
                        <div key={i} className="text-xs">
                          <p className="text-neutral-500">
                            {tr("auditModal.against")} <span className="text-neutral-300">“{p.report!.traits[fl.trait - 1]}”</span>
                          </p>
                          <p className="mt-0.5 italic text-rose-200">“{fl.quote}”</p>
                          <p className="text-neutral-400">{fl.why}</p>
                        </div>
                      ))}
                      <button onClick={() => p.onJump(f.turn_id)} className="mt-1.5 text-[11px] text-emerald-400 hover:text-emerald-300">
                        {tr("auditModal.showInChat")}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                pct !== null && <p className="text-xs text-neutral-400">{tr("auditModal.noContradictionsFoundInTheReplies")}</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
