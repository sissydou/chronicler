import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { blankLore, loadLore, saveLore, splitKeys, type LoreRow } from "../../lib/cards/lore";
import { Icon } from "../ui/icons";
import { Switch } from "../ui/kit";
import { Busy } from "../ui/Loading";
import { Menu } from "../ui/Menu";
import { useApp } from "./app-context";

type Row = LoreRow & { key: string; typed: string; typed2: string };
const toRow = (r: LoreRow): Row => ({ ...r, key: r.rid ?? crypto.randomUUID(), typed: r.meta.keys.join("，"), typed2: (r.meta.secondary_keys ?? []).join("，") });
const toLore = ({ rid, text, meta }: Row): LoreRow => ({ rid, text, meta });

/** Things known to one character, or to everyone in a world, that come to mind
 *  when a keyword is spoken. */
export function LoreList({ ownerId, title, hint, empty }: { ownerId: string; title: string; hint: string; empty: string }) {
  const { t } = useI18n();
  const app = useApp();
  const client = app.clientRef.current;
  const [saved, setSaved] = useState<LoreRow[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");

  const load = async () => {
    const list = await loadLore(client, ownerId);
    setSaved(list);
    setRows(list.map(toRow));
  };
  const dirty = saved !== null && JSON.stringify(rows.map(toLore)) !== JSON.stringify(saved);

  // What is not saved when the player leaves is saved then.
  const left = useRef({ dirty, saved, rows });
  left.current = { dirty, saved, rows };
  useEffect(() => {
    void load().catch(() => setSaved([]));
    return () => {
      const x = left.current;
      if (x.dirty && x.saved) void saveLore(client, ownerId, x.saved, x.rows.map(toLore)).catch((err) => app.setErrorMsg(t("lore.failed", { msg: String(err) })));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerId]);

  const save = async () => {
    if (!saved) return;
    setState("saving");
    try {
      await saveLore(client, ownerId, saved, rows.map(toLore));
      await load();
      setState("idle");
      void app.inspector.refreshMemories();
    } catch (err) {
      console.error("[chronicler] lorebook:", err);
      setState("failed");
    }
  };
  const change = (key: string, o: Partial<Row>) => setRows((xs) => xs.map((x) => (x.key === key ? { ...x, ...o } : x)));
  const meta = (r: Row, o: Partial<LoreRow["meta"]>) => change(r.key, { meta: { ...r.meta, ...o } });

  return (
    <div>
      <div className="c-between" style={{ marginBottom: 12 }}>
        <div className="c-grow">
          <h2 className="c-h2">{title}</h2>
          <p className="c-hint">{hint}</p>
        </div>
        <button
          type="button"
          className="c-btn sm"
          onClick={() => {
            const row = toRow(blankLore());
            setRows((xs) => [...xs, row]);
            setOpen(row.key);
          }}
        >
          <Icon name="plus" size={18} />
          {t("lore.add")}
        </button>
      </div>
      {saved === null && <Busy>{t("lore.loading")}</Busy>}
      {saved !== null && rows.length === 0 && <p className="c-sub" style={{ padding: "18px 20px" }}>{empty}</p>}
      <ul className="l-list">
        {rows.map((r) => (
          <li key={r.key} className="c-sub">
            <button type="button" className="l-head" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
              <span>
                <b>{r.meta.name || r.meta.keys[0] || t("lore.unnamed")}</b>
                <small>{!r.meta.enabled ? t("lore.off") : r.meta.constant ? t("lore.always") : r.meta.keys.length > 0 ? t("lore.when", { keys: r.meta.keys.join(t("lore.or")) }) : t("lore.noKeys")}</small>
              </span>
              <Icon name="down" />
            </button>
            {open === r.key && (
              <div className="l-body">
                <div className="l-pair">
                  <label>
                    {t("lore.name")}
                    <input className="c-field" value={r.meta.name ?? ""} onChange={(e) => meta(r, { name: e.target.value })} />
                  </label>
                  <label>
                    {t("lore.keys")}
                    <input className="c-field" value={r.typed} placeholder={t("lore.keysPh")} onChange={(e) => change(r.key, { typed: e.target.value, meta: { ...r.meta, keys: splitKeys(e.target.value) } })} />
                  </label>
                </div>
                <label>
                  {t("lore.text")}
                  <textarea className="c-field" rows={4} value={r.text} onChange={(e) => change(r.key, { text: e.target.value })} />
                </label>
                <div className="l-switches">
                  <Flag label={t("lore.enabled")} on={r.meta.enabled} set={(v) => meta(r, { enabled: v })} />
                  <Flag label={t("lore.constant")} on={!!r.meta.constant} set={(v) => meta(r, { constant: v })} />
                </div>
                <details>
                  <summary>{t("lore.more")}</summary>
                  <div className="l-body">
                    <label>
                      {t("lore.second")}
                      <input className="c-field" value={r.typed2} placeholder={t("lore.keysPh")} onChange={(e) => change(r.key, { typed2: e.target.value, meta: { ...r.meta, secondary_keys: splitKeys(e.target.value) } })} />
                    </label>
                    <div className="l-switches">
                      <Flag label={t("lore.selective")} on={!!r.meta.selective} set={(v) => meta(r, { selective: v })} />
                      <Flag label={t("lore.case")} on={!!r.meta.case_sensitive} set={(v) => meta(r, { case_sensitive: v })} />
                    </div>
                    <div className="l-pair even">
                      <div>
                        <span aria-hidden="true">{t("lore.where")}</span>
                        <Menu bare width="100%" label={t("lore.where")} value={r.meta.position} onChange={(v) => meta(r, { position: v })} options={[{ value: "before_char", label: t("lore.before") }, { value: "after_char", label: t("lore.after") }]} />
                      </div>
                      <label>
                        {t("lore.order")}
                        <input className="c-field" type="number" value={r.meta.insertion_order} onChange={(e) => meta(r, { insertion_order: Number(e.target.value) || 0 })} />
                      </label>
                    </div>
                  </div>
                </details>
                <button type="button" className="c-link c-danger" onClick={() => setRows((xs) => xs.filter((x) => x.key !== r.key))}>
                  {t("lore.delete")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {(dirty || state !== "idle") && (
        <div className="c-savebar">
          <p role="status">{state === "failed" ? t("lore.failedShort") : t("lore.unsaved")}</p>
          <button type="button" className="c-link" disabled={state === "saving"} onClick={() => { setState("idle"); setRows((saved ?? []).map(toRow)); }}>
            {t("lore.revert")}
          </button>
          <button type="button" className="c-btn sm hot" disabled={state === "saving"} onClick={() => void save()}>
            {state === "saving" ? t("lore.saving") : t("lore.save")}
          </button>
        </div>
      )}
    </div>
  );
}

function Flag({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div>
      <span aria-hidden="true">{label}</span>
      <Switch label={label} checked={on} onChange={set} />
    </div>
  );
}
