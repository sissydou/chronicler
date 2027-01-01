import { useEffect, useState, type ReactNode } from "react";
import type { ChroniclerConfig } from "../../../lib/config";
import { Switch } from "../../ui/kit";

/** What every settings tab gets: the settings with the unsaved changes on top,
 *  and a way to change them. */
export interface TabProps {
  cfg: ChroniclerConfig;
  set: (patch: Partial<ChroniclerConfig>) => void;
}

export function Field({ label, value, onChange, hint, type = "text", placeholder, mode, auto = "off" }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; type?: "text" | "password"; placeholder?: string; mode?: "url" | "decimal"; auto?: string }) {
  return (
    <label className="t-field">
      <span className="c-label">{label}</span>
      <input className="c-field" type={type} inputMode={mode} autoComplete={auto} spellCheck={false} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="c-hint">{hint}</span>}
    </label>
  );
}

/** A number that may be left empty. The text is kept while it is being typed,
 *  so "0." does not turn into "0". */
export function NumberField({ label, value, onChange, placeholder }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => setText((now) => (now.trim() !== "" && Number(now) === value ? now : value === undefined ? "" : String(value))), [value]);
  return (
    <Field
      label={label}
      mode="decimal"
      placeholder={placeholder}
      value={text}
      onChange={(v) => {
        setText(v);
        if (v.trim() === "") onChange(undefined);
        else if (Number.isFinite(Number(v))) onChange(Number(v));
      }}
    />
  );
}

export function SwitchRow({ title, hint, checked, onChange, children }: { title: string; hint: ReactNode; checked: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <>
      <div className="c-set">
        <div>
          <h3 className="c-h3">{title}</h3>
          <p className="c-hint">{hint}</p>
        </div>
        <Switch label={title} checked={checked} onChange={onChange} />
      </div>
      {children}
    </>
  );
}
