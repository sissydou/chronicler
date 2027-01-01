import { useState } from "react";
import { useI18n } from "../../../lib/i18n";
import type { CanonicalStatus, Tier } from "../../../lib/memory/types";
import { useAsk } from "../../ui/Dialog";
import { Chips, SearchBox } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { useApp } from "../app-context";
import { useDescribe } from "../describe";

const TIERS = ["canon", "heuristic", "reflex"] as const satisfies readonly Tier[];
const PAST = ["dream", "alternate-timeline", "non-canon", "deleted-scene"] as const satisfies readonly CanonicalStatus[];
const PAGE = 40;

/** What they remember, and how sure they are. */
export function MemoriesTab() {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const say = useDescribe();
  const { inspector, characters, sessionId } = app;
  const [tier, setTier] = useState<Tier | null>(null);
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(PAGE);

  // Lorebook entries are edited on the character's or the world's page.
  const mine = new Set([...characters.map((c) => `character:${c.id}`), ...characters.flatMap((c) => [...(c.world_ids ?? []), ...(c.world_id ? [c.world_id] : [])].map((w) => `world:${w}`)), `session:${sessionId}`]);
  const all = inspector.memories.filter((m) => !m.namespace || mine.has(m.namespace));
  const counts = Object.fromEntries(TIERS.map((x) => [x, all.filter((m) => m.tier === x).length])) as Record<Tier, number>;
  const now = tier ?? TIERS.find((x) => counts[x] > 0) ?? "canon";
  const words = find.trim().toLowerCase();
  const list = all.filter((m) => m.tier === now && (!words || m.text.toLowerCase().includes(words)));
  const names = characters.map((c) => c.name).join(t("scene.join"));

  const forget = async (rid: string, text: string) => {
    if (now !== "canon" || (await ask.confirm({ title: t("journal.forgetAsk"), body: text, action: t("journal.forget"), danger: true }))) await inspector.onForget(rid);
  };

  return (
    <>
      {inspector.conflicts.slice(0, 3).map((c) => (
        <section key={c.id} className="c-note j-clash">
          <h2 className="c-h3">{t("journal.clash")}</h2>
          <div className="l-pair even" style={{ marginTop: 10 }}>
            <button type="button" className="c-btn" onClick={() => void inspector.onResolveConflict(c.id, "keep_a")}>
              {c.a?.text ?? t("journal.clashGone")}
            </button>
            <button type="button" className="c-btn" onClick={() => void inspector.onResolveConflict(c.id, "keep_b")}>
              {c.b?.text ?? t("journal.clashGone")}
            </button>
          </div>
          <div className="c-row" style={{ gap: "0 22px" }}>
            <button type="button" className="c-link" onClick={() => void inspector.onResolveConflict(c.id, "merge")}>
              {t("journal.clashBoth")}
            </button>
            <button type="button" className="c-link" onClick={() => void inspector.onResolveConflict(c.id, "dismiss")}>
              {t("journal.clashSkip")}
            </button>
          </div>
        </section>
      ))}

      <section>
        <div className="c-between">
          <h2 className="c-h2">{t("journal.remembers", { names })}</h2>
          <button type="button" className="c-link" disabled={inspector.runningThink} onClick={() => void inspector.onRunThink()}>
            {t(inspector.runningThink ? "journal.tidying" : "journal.tidy")}
          </button>
        </div>
        <p className="c-hint">{t("journal.tidyB")}</p>
        <div className="c-between" style={{ marginTop: 12 }}>
          <Chips<Tier> label={t("journal.sure")} value={now} onChange={(v) => { setTier(v); setShown(PAGE); }} options={TIERS.map((value) => ({ value, label: `${t(`journal.tier.${value}`)} ${counts[value]}` }))} />
          {all.length > 12 && <SearchBox label={t("journal.find")} value={find} onChange={setFind} />}
        </div>
        {list.length === 0 && <p className="c-sub j-empty">{t(words ? "journal.findNone" : `journal.tier.${now}None`)}</p>}
        <ul className="c-list" style={{ marginTop: 10 }}>
          {list.slice(0, shown).map((m) => {
            const past = m.canonical_status && m.canonical_status !== "canon" ? m.canonical_status : null;
            const from = say.memoryFrom(m);
            // The chips already say how sure they are.
            const fresh = from === t("memory.from.card") || from === t("memory.from.lore");
            return (
              <li key={m.rid} className={`j-item${past ? " past" : ""}`}>
                <div>
                  <b>{m.text}</b>
                  <small>{[past && t(`journal.past.${past}`), fresh && from, m.created_at && shortDate(m.created_at), m.why_retrieved?.length ? t("journal.recalled") : ""].filter(Boolean).join(t("home.comma"))}</small>
                </div>
                <div className="c-row" style={{ gap: "0 20px" }}>
                  {m.tier === "canon" ? (
                    <button type="button" className="c-link" onClick={() => void inspector.onDemote(m.rid)}>
                      {t("journal.unsure")}
                    </button>
                  ) : (
                    <button type="button" className="c-link" onClick={() => void inspector.onPromote(m.rid)}>
                      {t(m.tier === "heuristic" ? "journal.right" : "journal.pin")}
                    </button>
                  )}
                  <Menu<CanonicalStatus> label={t("journal.mark")} roomy end value={past ?? "canon"} display={t("journal.mark")} onChange={(v) => void inspector.onRetcon(m.rid, v)} options={[{ value: "canon", label: t("journal.past.canon") }, ...PAST.map((value) => ({ value, label: t(`journal.past.${value}`) }))]} />
                  <button type="button" className="c-link c-danger" onClick={() => void forget(m.rid, m.text)}>
                    {t("journal.forget")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {list.length > shown && (
          <button type="button" className="c-link" onClick={() => setShown(shown + PAGE)}>
            {t("journal.more", { count: list.length - shown })}
          </button>
        )}
      </section>
    </>
  );
}
