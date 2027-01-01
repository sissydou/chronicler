import { useEffect } from "react";
import { useI18n } from "../../../lib/i18n";
import { MAX_REPLIES, repliesToAudit } from "../../../lib/audit/run";
import { saveTraits } from "../../../lib/audit/store";
import { To } from "../../ui/kit";
import { useApp } from "../app-context";

/** Checks the character's replies against what they are supposed to be like. */
export function LikenessTab() {
  const { t } = useI18n();
  const { audit, characters, sessionId, turns, onJumpToSessionFromSearch } = useApp();
  const who = characters[0];
  const { loadAudit } = audit;
  useEffect(() => {
    if (sessionId) loadAudit();
    // Only when another save is opened; the function changes with every setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  if (!who || !sessionId) return <p className="c-sub j-empty">{t("back.like.none")}</p>;

  const judge = audit.auditJudge();
  const count = repliesToAudit(turns).length;
  const written = audit.auditTraits.some((x) => x.trim());
  const run = audit.auditRunning;
  const report = audit.auditReport?.session_id === sessionId ? audit.auditReport : null;
  const fine = report ? report.audited - report.flagged : 0;
  const hits = report ? report.traits.map((trait, i) => ({ trait, n: report.by_trait[i] ?? 0 })).filter((x) => x.n > 0) : [];
  return (
    <>
      <p className="b-lead">{t("back.like.lead", { name: who.name })}</p>
      {!judge && (
        <p className="c-note">
          {t("back.like.needModel")} <To to={{ view: "settings", tab: "models" }}>{t("sprite.toDraw")}</To>
        </p>
      )}
      <label style={{ display: "block", marginTop: 14 }}>
        <span className="c-label">{t("back.like.traits", { name: who.name })}</span>
        <textarea className="c-field" rows={6} disabled={audit.auditExtracting || !!run} value={audit.auditTraits.join("\n")} placeholder={t(audit.auditExtracting ? "back.like.reading" : "back.like.example")} onChange={(e) => audit.setAuditTraits(e.target.value.split("\n"))} onBlur={() => saveTraits(who.id, audit.auditTraits.map((x) => x.trim()).filter(Boolean))} style={{ display: "block", resize: "vertical" }} />
      </label>
      {judge && (
        <button type="button" className="c-link" disabled={audit.auditExtracting || !!run} onClick={() => void audit.extractAuditTraits()}>
          {t(audit.auditExtracting ? "back.like.reading" : "back.like.reread")}
        </button>
      )}
      <div className="c-row" style={{ marginTop: 12 }}>
        {run ? (
          <button type="button" className="c-btn" onClick={audit.cancelAudit}>
            {t("back.like.stop")}
          </button>
        ) : (
          <button type="button" className="c-btn solid" disabled={!judge || !written || count === 0 || audit.auditExtracting} onClick={() => void audit.startAudit()}>
            {t(report ? "back.like.again" : "back.like.start")}
          </button>
        )}
        <p className="c-hint" role="status">
          {run ? t("back.like.running", { done: run.done, total: run.total }) : count === 0 ? t("back.like.noReplies") : judge && t(count === MAX_REPLIES ? "back.like.last" : "back.like.count", { count, model: judge.label })}
        </p>
      </div>

      {report && !run && (
        <section className="b-report">
          {report.audited === 0 ? (
            <p className="c-note">{t("back.like.failed")}</p>
          ) : (
            <div className="b-score">
              <span>
                {fine} / {report.audited}
              </span>
              <p>{report.flagged === 0 ? t("back.like.all") : t("back.like.some", { count: report.flagged })}</p>
            </div>
          )}
          <p className="c-hint">
            {[t("back.like.judged", { model: report.judge_model }), report.errors > 0 && t("back.like.errors", { count: report.errors }), report.partial && t("back.like.partial")].filter(Boolean).join(" ")}
          </p>
          {hits.length > 1 && (
            <ul className="b-hits">
              {hits.map((h) => (
                <li key={h.trait}>
                  {h.trait} <b>{t("back.like.times", { count: h.n })}</b>
                </li>
              ))}
            </ul>
          )}
          {report.findings.map((f) => {
            const at = turns.findIndex((x) => x.id === f.turn_id) + 1;
            return (
              <article key={f.turn_id} className="b-finding">
                {f.flags.map((fl, i) => (
                  <div key={i}>
                    <h3>{[at > 0 && t("back.like.line", { n: at }), t("back.like.against", { trait: report.traits[fl.trait - 1] ?? "" })].filter(Boolean).join(t("home.comma"))}</h3>
                    <p>{fl.quote}</p>
                    {fl.why && <p className="c-hint">{fl.why}</p>}
                  </div>
                ))}
                {at > 0 && (
                  <button type="button" className="c-link" onClick={() => void onJumpToSessionFromSearch(sessionId, f.turn_id)}>
                    {t("back.like.fix")}
                  </button>
                )}
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
