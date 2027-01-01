import { useI18n, type MessageKey } from "../../lib/i18n";
// Settings → Advanced: every tunable limit (lib/limits.ts) in one place.
// Nothing here is required — each field shows its default and an empty field uses it.

import { useEffect, useState } from "react";
import type { ChroniclerConfig } from "../../lib/config";
import { LIMITS, LIMIT_GROUPS, limitDef, sanitizeLimit, type LimitDef, type LimitKey } from "../../lib/limits";

const UNIT = { tokens: "tokens", seconds: "s", ms: "ms", count: "×" };
const GROUP_KEYS: Record<LimitDef["group"], MessageKey> = {
  Replies: "advancedLimits.replies",
  "Prompt budget": "advancedLimits.promptBudget",
  "Background tasks": "advancedLimits.backgroundTasks",
  Timeouts: "advancedLimits.timeouts",
  Scheduling: "advancedLimits.scheduling",
};

function LimitField({ def, value, onCommit }: { def: LimitDef; value: number | undefined; onCommit: (v: number | undefined) => void }) {
  const { t: tr, localize } = useI18n();
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setText(value === undefined ? "" : String(value)), [value]);

  // A valid number is saved the moment it is typed, so an edit can never be lost by pressing Save (or Enter)
  // without clicking away first. An out-of-range number is held as text and only tidied when you leave the field —
  // clamping on every keystroke would turn "9" into the minimum before you could finish typing "900".
  function onType(raw: string) {
    setText(raw);
    if (raw.trim() === "") {
      setNote(null);
      return onCommit(undefined);
    }
    const n = Number(raw);
    if (Number.isFinite(n) && n >= def.min && n <= def.max) {
      setNote(null);
      onCommit(sanitizeLimit(def.key, n));
    }
  }

  function tidy() {
    if (text.trim() === "") return;
    const s = sanitizeLimit(def.key, text);
    if (s === undefined) {
      setText(value === undefined ? "" : String(value));
      return setNote(tr("advancedLimits.notANumberKeptThePrevious"));
    }
    setNote(Number(text) !== s ? tr("advancedLimits.limitAdjusted", { value: s, min: def.min, max: def.max }) : null);
    setText(String(s));
    onCommit(s);
  }

  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-0.5 py-1.5 border-b border-neutral-900 last:border-0">
      <div>
        <div className="text-xs text-neutral-200">{localize(`limits.${def.key}.label`, def.label)}</div>
        <div className="text-[11px] leading-relaxed text-neutral-500">{localize(`limits.${def.key}.help`, def.help)}</div>
        {note && <div className="text-[11px] text-amber-300">{note}</div>}
      </div>
      <div className="flex items-center gap-1.5 pt-0.5">
        <input
          type="number"
          inputMode="decimal"
          step={def.step ?? 1}
          min={def.min}
          max={def.max}
          value={text}
          placeholder={String(def.default)}
          aria-label={localize(`limits.${def.key}.label`, def.label)}
          onChange={(e) => onType(e.currentTarget.value)}
          onBlur={tidy}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          className={`w-24 bg-neutral-900 border rounded px-2 py-0.5 text-xs text-right text-neutral-100 focus:outline-none focus:border-neutral-500 ${
            value === undefined ? "border-neutral-800" : "border-emerald-700"
          }`}
        />
        <span className="w-14 text-[10px] text-neutral-500">{def.unit === "share" ? tr("advancedLimits.ofBudget") : UNIT[def.unit]}</span>
        <button
          type="button"
          onClick={() => {
            setNote(null);
            onCommit(undefined);
          }}
          disabled={value === undefined}
          title={tr("advancedLimits.useTheDefault")}
          className="text-[10px] text-neutral-500 hover:text-neutral-200 disabled:opacity-30"
        >
          {tr("common.reset")}
        </button>
      </div>
    </div>
  );
}

export function AdvancedLimits({ value, onChange }: { value: ChroniclerConfig; onChange: (cfg: ChroniclerConfig) => void }) {
  const { t: tr } = useI18n();
  const overrides = value.limits ?? {};
  const changed = Object.keys(overrides).filter((k) => limitDef(k as LimitKey)).length;

  function set(key: LimitKey, v: number | undefined) {
    const next = { ...overrides };
    if (v === undefined) delete next[key];
    else next[key] = v;
    onChange({ ...value, limits: Object.keys(next).length ? next : undefined });
  }

  return (
    <div>
      <details className="border border-neutral-800 rounded-md bg-neutral-950">
        <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-neutral-200 hover:text-white">
          {tr("advancedLimits.advancedLimits")} {changed > 0 && <span className="ml-2 text-[11px] font-normal text-emerald-400">{changed} {tr("advancedLimits.changed")}</span>}
        </summary>
        <div className="px-3 pb-3">
          <p className="text-[11px] leading-relaxed text-neutral-500 pb-2">
            {tr("advancedLimits.everyNumberChroniclerUsesToCap")}
            <em> {tr("advancedLimits.samplingLimits")}</em>{tr("advancedLimits.separator")}
          </p>
          {LIMIT_GROUPS.map((group) => {
            const rows = LIMITS.filter((l) => l.group === group);
            const body = rows.map((def) => <LimitField key={def.key} def={def} value={overrides[def.key]} onCommit={(v) => set(def.key as LimitKey, v)} />);
            return group === "Background tasks" ? (
              <details key={group} className="mt-2">
                <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-neutral-400 hover:text-neutral-200">
                  {tr(GROUP_KEYS[group])} {tr("advancedLimits.mostTokensEachCallMayWrite", { count: rows.length })}
                </summary>
                <div className="mt-1">{body}</div>
              </details>
            ) : (
              <div key={group} className="mt-2">
                <h4 className="text-[11px] uppercase tracking-wider text-neutral-400 pb-0.5">{tr(GROUP_KEYS[group])}</h4>
                {body}
              </div>
            );
          })}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onChange({ ...value, limits: undefined })}
              disabled={changed === 0}
              className="text-[11px] rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:border-neutral-500 disabled:opacity-40"
            >
              {tr("advancedLimits.resetAllToDefaults")}
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
