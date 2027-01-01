import { useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { isHidden } from "../../../lib/threads/dismissals";
import { useApp } from "../app-context";

const DAY = 24 * 3600 * 1000;

/** What is still open: promises, things they want to say, longer lines. */
export function ThreadsTab() {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const { inspector, characters, sessionId, go } = app;
  const marks = inspector.threadOverridesRef.current;
  const arcMarks = inspector.arcOverridesRef.current;
  const [all, setAll] = useState(false);
  const pinned = (id: string) => marks.get(id)?.status === "pinned";
  const open = [...inspector.visibleThreads].sort((a, b) => Number(pinned(b.id)) - Number(pinned(a.id)));
  const put = inspector.allThreads.filter((x) => isHidden(marks.get(x.id)));
  const wishes = inspector.triggers.filter((x) => x.trigger_type !== "redundancy");
  const arcs = inspector.arcs.filter((a) => arcMarks.get(a.id)?.status !== "archived").sort((a, b) => Number(arcMarks.get(b.id)?.status === "pinned") - Number(arcMarks.get(a.id)?.status === "pinned"));
  const arcsPut = inspector.arcs.filter((a) => arcMarks.get(a.id)?.status === "archived");
  const names = characters.map((c) => c.name).join(t("scene.join"));
  const later = (days: number) => new Date(Date.now() + days * DAY).toISOString();

  return (
    <>
      {wishes.length > 0 && (
        <section>
          <h2 className="c-h2">{t("journal.wishes", { names })}</h2>
          <p className="c-hint">{t("journal.wishesB")}</p>
          <ul className="c-list">
            {wishes.slice(0, 5).map((w) => (
              <li key={w.id} className="j-item">
                <div>
                  <b>{w.reason || t("journal.wishNoWords")}</b>
                </div>
                <div className="c-row" style={{ gap: "0 20px" }}>
                  <button
                    type="button"
                    className="c-link"
                    disabled={app.thinking}
                    onClick={() => {
                      if (sessionId) go({ view: "chat", id: sessionId });
                      void inspector.onActTrigger(w.id);
                    }}
                  >
                    {t("journal.letSay")}
                  </button>
                  <button type="button" className="c-link" onClick={() => void inspector.onDismissTrigger(w.id)}>
                    {t("journal.notNow")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="c-h2">{t("journal.open")}</h2>
        <p className="c-hint">{t("journal.openB")}</p>
        {open.length === 0 && <p className="c-sub j-empty">{t(inspector.allThreads.length ? "journal.openDone" : "journal.openNone")}</p>}
        <ul className="c-list" style={{ marginTop: 6 }}>
          {open.map((x) => (
            <li key={x.id} className="j-item">
              <div>
                <b>{x.text}</b>
                <small>{[pinned(x.id) && t("journal.pinned"), t(x.kind === "stale" ? "journal.stale" : "journal.upcoming"), x.last_seen_at && t("journal.last", { date: shortDate(x.last_seen_at) })].filter(Boolean).join(t("home.comma"))}</small>
              </div>
              <div className="c-row" style={{ gap: "0 20px" }}>
                <button type="button" className="c-link" onClick={() => (pinned(x.id) ? inspector.onThreadClearOverride(x.id) : inspector.onThreadAction(x.id, "pinned"))}>
                  {t(pinned(x.id) ? "journal.unpinIt" : "journal.pinIt")}
                </button>
                <button type="button" className="c-link" onClick={() => inspector.onThreadAction(x.id, "resolved")}>
                  {t("journal.done")}
                </button>
                <button type="button" className="c-link" onClick={() => inspector.onThreadAction(x.id, "snoozed", later(1))}>
                  {t("journal.tomorrow")}
                </button>
                <button type="button" className="c-link" onClick={() => inspector.onThreadAction(x.id, "snoozed", later(7))}>
                  {t("journal.nextWeek")}
                </button>
                <button type="button" className="c-link" onClick={() => inspector.onThreadAction(x.id, "dismissed")}>
                  {t("journal.never")}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {put.length > 0 && (
          <details className="t-fold">
            <summary>{t("journal.put", { count: put.length })}</summary>
            <ul className="c-list">
              {put.map((x) => {
                const m = marks.get(x.id)!;
                return (
                  <li key={x.id} className="j-item">
                    <div>
                      <b>{x.text}</b>
                      <small>{m.status === "snoozed" && m.until ? t("journal.until", { date: shortDate(m.until) }) : t(m.status === "resolved" ? "journal.done" : "journal.never")}</small>
                    </div>
                    <button type="button" className="c-link" onClick={() => inspector.onThreadClearOverride(x.id)}>
                      {t("journal.restore")}
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      <section>
        <h2 className="c-h2">{t("journal.arcs")}</h2>
        <p className="c-hint">{t("journal.arcsB")}</p>
        {arcs.length === 0 && <p className="c-sub j-empty">{t("journal.arcsNone")}</p>}
        <div className="l-pair even" style={{ marginTop: 12 }}>
          {arcs.slice(0, all ? undefined : 6).map((a) => {
            const mark = arcMarks.get(a.id)?.status;
            const over = mark === "resolved" || a.status === "resolved";
            return (
              <div key={a.id} className="c-sub j-arc">
                <b>{a.title.replace(/^Arc:\s*/i, "")}</b>
                <p className="c-hint">{[mark === "pinned" && t("journal.pinned"), t("journal.arcCount", { count: a.members.length }), t(over ? "journal.arc.resolved" : `journal.arc.${a.status}`)].filter(Boolean).join(t("home.comma"))}</p>
                <div className="j-bar" aria-hidden="true">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <i key={i} className={i < Math.ceil(a.members.length / 2) ? "on" : ""} />
                  ))}
                </div>
                <details className="t-fold">
                  <summary>{t("journal.arcWhat")}</summary>
                  <ul className="c-list">
                    {a.members.slice(0, 12).map((m) => (
                      <li key={m.rid} style={{ padding: "8px 0", overflowWrap: "anywhere" }}>
                        {m.text}
                      </li>
                    ))}
                  </ul>
                </details>
                <div className="c-row" style={{ gap: "0 20px" }}>
                  <button type="button" className="c-link" onClick={() => (mark === "pinned" ? inspector.onArcClearOverride(a.id) : inspector.onArcAction(a.id, "pinned"))}>
                    {t(mark === "pinned" ? "journal.unpinIt" : "journal.pinIt")}
                  </button>
                  <button type="button" className="c-link" onClick={() => (mark === "resolved" ? inspector.onArcClearOverride(a.id) : inspector.onArcAction(a.id, "resolved"))}>
                    {t(mark === "resolved" ? "journal.reopen" : "journal.done")}
                  </button>
                  <button type="button" className="c-link" onClick={() => inspector.onArcAction(a.id, "archived")}>
                    {t("journal.putAway")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {arcs.length > 6 && !all && (
          <button type="button" className="c-link" onClick={() => setAll(true)}>
            {t("journal.more", { count: arcs.length - 6 })}
          </button>
        )}
        {arcsPut.length > 0 && (
          <details className="t-fold">
            <summary>{t("journal.put", { count: arcsPut.length })}</summary>
            <ul className="c-list">
              {arcsPut.map((a) => (
                <li key={a.id} className="j-item">
                  <div>
                    <b>{a.title.replace(/^Arc:\s*/i, "")}</b>
                  </div>
                  <button type="button" className="c-link" onClick={() => inspector.onArcClearOverride(a.id)}>
                    {t("journal.restore")}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
