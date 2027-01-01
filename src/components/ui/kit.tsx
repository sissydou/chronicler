import { useState, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor, pieceFor, type Cast } from "../../lib/art/cast";
import { useArt } from "../../lib/art/store";
import type { Mood } from "../../lib/art/moods";
import { formatRoute, type Route } from "../../lib/ui/route";
import { Icon } from "./icons";

export const tagColor = (color: string): CSSProperties => ({ "--tag": color }) as CSSProperties;

/** A link to another page of the app. A real link, so it can be opened in a
 *  new tab and shows where it goes. */
export function To({ to, className, children, label, current }: { to: Route; className?: string; children: ReactNode; label?: string; current?: boolean }) {
  return (
    <a href={formatRoute(to)} className={className} aria-label={label} aria-current={current ? "page" : undefined}>
      {children}
    </a>
  );
}

const NAV = [
  { view: "library", label: "nav.characters" },
  { view: "worlds", label: "nav.worlds" },
  { view: "saves", label: "nav.saves" },
  { view: "settings", label: "nav.settings" },
] as const;

export function TopBar({ current, children }: { current?: (typeof NAV)[number]["view"]; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <header className="c-top">
      <div className="c-bar">
        <To to={{ view: "library" }} className="c-brand" label="Chronicler">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" style={{ flex: "none" }}>
            <path d="M6 2h26l-4 30H2z" />
            <path d="M12 11h13M11 17h10M10 23h12" fill="none" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <span className="c-wm">Chronicler</span>
        </To>
        <nav className="c-nav" aria-label={t("nav.main")}>
          {NAV.map((n) => (
            <To key={n.view} to={{ view: n.view }} current={n.view === current}>
              {t(n.label)}
            </To>
          ))}
        </nav>
      </div>
      {children && <div className="c-top-right">{children}</div>}
    </header>
  );
}

export function Chips<T extends string>({ label, options, value, onChange, plain }: { label: string; options: readonly { value: T; label: ReactNode }[]; value: T | readonly T[]; onChange: (v: T) => void; plain?: boolean }) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : v === value);
  return (
    <div className={`c-chips${plain ? " plain" : ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="c-chip" aria-pressed={on(o.value)} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div
      className="c-tabs"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = (tabs.findIndex((x) => x.id === value) + step + tabs.length) % tabs.length;
        onChange(tabs[next].id);
        (e.currentTarget.children[next] as HTMLElement).focus();
      }}
    >
      {tabs.map((x) => (
        <button key={x.id} type="button" role="tab" className="c-tab" aria-selected={x.id === value} tabIndex={x.id === value ? 0 : -1} onClick={() => onChange(x.id)}>
          {x.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="c-switch" onClick={() => onChange(!checked)} />;
}

/** One line of settings: what it is on the left, the control on the right. */
export function SetRow({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="c-set">
      <div>
        <h3 className="c-h3">{title}</h3>
        {hint && <p className="c-hint">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export function NameTag({ color, children }: { color: string; children: ReactNode }) {
  return (
    <p className="c-tag" style={tagColor(color)}>
      {children}
    </p>
  );
}

const firstGlyph = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

/** The character's picture, or a sign with their first letter. Fills its box. */
export function Portrait({ who, mood = "calm", alt = "" }: { who: Cast; mood?: Mood; alt?: string }) {
  const saved = useArt();
  const piece = pieceFor(who, mood, saved);
  const [broken, setBroken] = useState<string | null>(null);
  if (piece.kind === "sign" || broken === piece.url) {
    return (
      <span className="c-sign" role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
        <span>{firstGlyph(who.name)}</span>
      </span>
    );
  }
  return <img src={piece.url} alt={alt} draggable={false} className={piece.kind === "cutout" ? "cutout" : "cover"} onError={() => setBroken(piece.url)} />;
}

/** A small square of the character's face. */
export function Face({ who, size = 48 }: { who: Cast; size?: number }) {
  return (
    <span className="c-face" style={{ ...tagColor(castColor(who)), width: size, height: size }} aria-hidden="true">
      <Portrait who={who} />
    </span>
  );
}

export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="c-search">
      <Icon name="search" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** A button that opens the file picker. */
export function FileButton({ accept, multiple, onFiles, className, children, label }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; className?: string; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      onClick={() => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = accept;
        input.multiple = !!multiple;
        input.onchange = () => {
          const files = [...(input.files ?? [])];
          if (files.length) onFiles(files);
        };
        input.click();
      }}
    >
      {children}
    </button>
  );
}
