import type { ReactNode } from "react";

export function SettingsSectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-2.5">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-neutral-100 tracking-tight">
          {title}
        </h3>
        {description && (
          <p className="text-[11px] text-neutral-400 leading-relaxed mt-0.5">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function ToggleCard({
  title,
  description,
  checked,
  onChange,
  heading,
}: {
  heading?: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div>
      {heading && (
        <h3 className="text-sm font-semibold text-neutral-100 tracking-tight mb-2">
          {heading}
        </h3>
      )}
      <label className="group flex items-start justify-between gap-4 rounded-xl border border-neutral-800/90 bg-neutral-950/75 hover:border-neutral-700 p-3.5 cursor-pointer transition-colors">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-neutral-100 leading-snug">
            {title}
          </span>
          <span className="block text-[11px] text-neutral-400 leading-relaxed mt-1">
            {description}
          </span>
        </span>
        <span className="relative inline-flex shrink-0 items-center pt-0.5">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="h-5 w-9 rounded-full border border-neutral-700 bg-neutral-800 peer-checked:border-emerald-500 peer-checked:bg-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400/70 transition-colors"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0.5 top-1 h-4 w-4 rounded-full bg-neutral-300 peer-checked:translate-x-4 peer-checked:bg-white shadow-sm transition-transform"
          />
        </span>
      </label>
    </div>
  );
}

export function RadioCard({
  active,
  title,
  subtitle,
  onClick,
}: {
  active: boolean;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`text-left rounded-xl border p-3.5 transition-all ${
        active
          ? "border-emerald-500/80 bg-emerald-500/10 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-emerald-500)_25%,transparent)]"
          : "border-neutral-800/90 bg-neutral-950/75 hover:border-neutral-700"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-neutral-100">{title}</p>
        <span
          aria-hidden="true"
          className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
            active ? "border-emerald-400" : "border-neutral-600"
          }`}
        >
          {active && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
        </span>
      </div>
      <p className="text-xs text-neutral-400 mt-1">{subtitle}</p>
    </button>
  );
}

export function LabeledInput({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">
        {label}
      </span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.currentTarget.value)}
        className="mt-1 w-full bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-600"
      />
    </label>
  );
}

export function LabeledSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        className="mt-1 w-full bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-sm text-neutral-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function NumInput({
  label,
  value,
  onChange,
  placeholder,
  step,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">
        {label}
      </span>
      <input
        type="number"
        step={step ?? "any"}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.currentTarget.value;
          onChange(raw === "" ? undefined : Number(raw));
        }}
        className="mt-1 w-full bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-neutral-100 placeholder:text-neutral-600"
      />
    </label>
  );
}
