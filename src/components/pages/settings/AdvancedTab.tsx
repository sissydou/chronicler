import { useEffect, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { LIMIT_GROUPS, LIMITS, sanitizeLimit, type LimitDef, type LimitKey } from "../../../lib/limits";
import { clearStored } from "../../../lib/storage/reset";
import { SetRow, To } from "../../ui/kit";
import { useApp } from "../app-context";
import { ToolServers } from "./ToolServers";
import type { TabProps } from "./parts";

/** The limits people ask about. The rest are one click away. */
const COMMON: readonly LimitKey[] = ["reply.default_tokens", "prompt.total_tokens", "proxy.first_byte_s"];
const GROUPS = { Replies: "set.g.replies", "Prompt budget": "set.g.budget", "Background tasks": "set.g.background", Timeouts: "set.g.timeouts", Scheduling: "set.g.scheduling" } as const;

export function AdvancedTab({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const app = useApp();
  const limits = cfg.limits ?? {};
  const change = (key: string, v: number | undefined) => {
    const next = { ...limits };
    if (v === undefined) delete next[key];
    else next[key] = v;
    set({ limits: Object.keys(next).length ? next : undefined });
  };
  const rest = LIMITS.filter((l) => !COMMON.includes(l.key));
  const changed = rest.filter((l) => limits[l.key] !== undefined).length;
  return (
    <>
      {LIMITS.filter((l) => COMMON.includes(l.key)).map((def) => (
        <Limit key={def.key} def={def} value={limits[def.key]} onChange={(v) => change(def.key, v)} title={t(`set.limit.${def.key}` as "set.limit.reply.default_tokens")} hint={t(`set.limit.${def.key}.b` as "set.limit.reply.default_tokens.b")} />
      ))}
      <details className="t-fold">
        <summary>
          {t("set.moreLimits", { count: rest.length })}
          {changed > 0 && <span className="t-badge">{t("set.changed", { count: changed })}</span>}
        </summary>
        {LIMIT_GROUPS.map((group) => {
          const mine = rest.filter((l) => l.group === group);
          return (
            mine.length > 0 && (
              <div key={group}>
                <h3 className="c-h2" style={{ marginTop: 18 }}>{t(GROUPS[group])}</h3>
                {mine.map((def) => (
                  <Limit key={def.key} def={def} value={limits[def.key]} onChange={(v) => change(def.key, v)} />
                ))}
              </div>
            )
          );
        })}
      </details>
      {Object.keys(limits).length > 0 && (
        <button type="button" className="c-link" onClick={() => set({ limits: undefined })}>
          {t("set.limitsReset")}
        </button>
      )}

      {app.mcpRegistryRef.current && <ToolServers registry={app.mcpRegistryRef.current} />}

      <SetRow title={t("set.backstage")} hint={t("set.backstageB")}>
        <To to={{ view: "backstage" }} className="c-btn sm">
          {t("set.toBackstage")}
        </To>
      </SetRow>

      <h3 className="c-h2" style={{ marginTop: 34 }}>{t("set.danger")}</h3>
      <Danger word="RESET" title={t("set.reset")} hint={t("set.resetB")} action={t("set.resetYes")} run={async () => {
        await clearStored("settings");
        window.location.assign(window.location.pathname);
      }} />
      <Danger word="WIPE" title={t("set.wipe")} hint={t("set.wipeB")} action={t("set.wipeYes")} run={async (say) => {
        const client = app.clientRef.current;
        if (!client) return;
        const count = await client.wipeAllMemories({ onProgress: (done, total) => say(t("set.wiping", { done, total: Math.max(done, total) })) });
        say(t("set.wiped", { count }));
        void app.inspector.refreshMemories();
      }} />
      <Danger word="DELETE" title={t("set.deleteAll")} hint={t("set.deleteAllB")} action={t("set.deleteAllYes")} run={async () => {
        await clearStored("stories");
        window.location.assign(window.location.pathname);
      }} />
    </>
  );
}

/** One limit. A number in range counts as soon as it is typed; one out of range
 *  is put right when the field is left, not while it is being typed. */
function Limit({ def, value, onChange, title, hint }: { def: LimitDef; value: number | undefined; onChange: (v: number | undefined) => void; title?: string; hint?: string }) {
  const { t, localize } = useI18n();
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setText((now) => (now.trim() !== "" && Number(now) === value ? now : value === undefined ? "" : String(value))), [value]);
  const name = title ?? localize(`limits.${def.key}.label`, def.label);
  const type = (v: string) => {
    setText(v);
    setNote(null);
    if (v.trim() === "") onChange(undefined);
    else if (Number.isFinite(Number(v)) && Number(v) >= def.min && Number(v) <= def.max) onChange(sanitizeLimit(def.key, Number(v)));
  };
  const tidy = () => {
    if (text.trim() === "") return;
    const s = sanitizeLimit(def.key, text);
    if (s === undefined) {
      setText(value === undefined ? "" : String(value));
      setNote(t("set.notNumber"));
      return;
    }
    if (Number(text) !== s) setNote(t("set.adjusted", { value: s, min: def.min, max: def.max }));
    setText(String(s));
    onChange(s);
  };
  return (
    <div className="c-set">
      <div>
        <h3 className="c-h3">{name}</h3>
        <p className="c-hint">{hint ?? localize(`limits.${def.key}.help`, def.help)}</p>
        {note && <p className="c-hint c-danger" role="status">{note}</p>}
      </div>
      <div className="t-limit">
        <input className="c-field" inputMode="decimal" aria-label={name} value={text} placeholder={String(def.default)} onChange={(e) => type(e.target.value)} onBlur={tidy} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        <span className="c-hint">{t(`set.u.${def.unit}`)}</span>
      </div>
    </div>
  );
}

function Danger({ word, title, hint, action, run }: { word: string; title: string; hint: string; action: string; run: (say: (words: string) => void) => Promise<void> }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const armed = typed.trim() === word;
  return (
    <form
      className="t-danger"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!armed || busy) return;
        setBusy(true);
        setSaid("");
        try {
          await run(setSaid);
          setTyped("");
        } catch (err) {
          setSaid(t("set.dangerFailed", { error: err instanceof Error ? err.message : String(err) }));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="c-grow">
        <h4 className="c-h3">{title}</h4>
        <p className="c-hint">{hint}</p>
        {said && <p className="c-hint" role="status"><b>{said}</b></p>}
      </div>
      <label>
        <span className="c-label">{t("set.type", { word })}</span>
        <input className="c-field" autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <button type="submit" className="c-btn sm danger solid" disabled={!armed || busy}>
        {action}
      </button>
    </form>
  );
}
