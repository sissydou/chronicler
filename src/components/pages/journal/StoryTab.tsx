import { useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { WINDOW } from "../../../lib/story/chronicle";
import { useAsk } from "../../ui/Dialog";
import { To } from "../../ui/kit";
import { useApp } from "../app-context";

/** The story so far, in chapters the player can correct. */
export function StoryTab() {
  const { t } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const { chronicle, chronicleBusy, turns } = app;
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const off = app.config.story_summary === false ? "off" : app.chronicleWriterRef.current ? null : "model";
  const at = (id: string) => turns.findIndex((x) => x.id === id) + 1;
  const edited = chronicle.chapters.filter((c) => c.edited).length;

  const rebuild = async () => {
    if (await ask.confirm({ title: t("journal.rewriteAsk"), body: t(edited ? "journal.rewriteEdited" : "journal.rewriteB", { count: edited }), action: t("journal.rewriteYes"), danger: true })) app.onRebuildChronicle();
  };
  const remove = async (id: string) => {
    if (await ask.confirm({ title: t("journal.chapterAsk"), body: t("journal.chapterAskB"), action: t("turn.delete"), danger: true })) app.onDeleteChapter(id);
  };
  const edit = (id: string, now: string) => {
    setOpen(id);
    setText(now);
  };
  const keep = () => {
    if (open === "earlier") app.onEditEarlier(text);
    else if (open) app.onEditChapter(open, text);
    setOpen(null);
  };
  const entry = (id: string, n: string, range: string, words: string, canDelete: boolean) => (
    <li key={id} className="j-chapter">
      <div className="j-chapter-top">
        <span>{n}</span>
        <small>{range}</small>
      </div>
      {open === id ? (
        <>
          <textarea className="c-field" rows={5} autoFocus aria-label={t("journal.chapterText", { n })} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="c-row">
            <button type="button" className="c-btn sm solid" disabled={!text.trim()} onClick={keep}>
              {t("lore.save")}
            </button>
            <button type="button" className="c-link" onClick={() => setOpen(null)}>
              {t("common.cancel")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{words}</p>
          <div className="c-row" style={{ gap: "0 20px" }}>
            <button type="button" className="c-link" onClick={() => edit(id, words)}>
              {t("set.edit")}
            </button>
            {canDelete && (
              <button type="button" className="c-link c-danger" onClick={() => void remove(id)}>
                {t("turn.delete")}
              </button>
            )}
          </div>
        </>
      )}
    </li>
  );

  let from = 1;
  const ranges = chronicle.chapters.map((c) => {
    const to = at(c.last_id);
    const r = to >= from ? [t("journal.lines", { from, to })] : [];
    from = Math.max(from, to + 1);
    if (c.edited) r.push(t("journal.byYou"));
    else if (c.fallback) r.push(t("journal.extract"));
    return r.join(t("home.comma"));
  });
  const some = chronicle.chapters.length > 0 || !!chronicle.earlier;
  return (
    <section>
      <div className="c-between">
        <h2 className="c-h2">{t("journal.tab.story")}</h2>
        {some && !off && (
          <button type="button" className="c-link" disabled={chronicleBusy} onClick={() => void rebuild()}>
            {t("journal.rewrite")}
          </button>
        )}
      </div>
      <p className="c-hint" role="status">
        {chronicleBusy ? t("journal.writing") : off ? t(`journal.story.${off}`) : t("journal.storyB", { count: WINDOW })}{" "}
        {off && <To to={{ view: "settings", tab: off === "off" ? "story" : "models" }}>{t("sprite.toDraw")}</To>}
      </p>
      {!some && !off && !chronicleBusy && <p className="c-sub j-empty">{t("journal.storyNone")}</p>}
      <ol className="c-list" style={{ marginTop: 10 }}>
        {chronicle.earlier && entry("earlier", t("journal.earlier"), "", chronicle.earlier, false)}
        {chronicle.chapters.map((c, i) => entry(c.id, t("journal.chapter", { n: i + 1 }), ranges[i], c.text, true))}
      </ol>
    </section>
  );
}
