import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, type MessageKey } from "./en";
import { zhCN } from "./zh-CN";

export type { MessageKey };
const catalogs = { en, "zh-CN": zhCN };
export type Locale = keyof typeof catalogs;
export const LOCALE_LABELS: Record<Locale, string> = { en: "English", "zh-CN": "简体中文" };
// A per-browser UI preference, outside the synced `chronicler.` keys.
const STORAGE_KEY = "chronicler:locale";

export function resolveLocale(stored: string | null, browserLanguage?: string): Locale {
  if (stored === "en" || stored === "zh-CN") return stored;
  return /^zh(?:-|$)/i.test(browserLanguage ?? "") ? "zh-CN" : "en";
}

export function getStoredLocale(): Locale {
  let stored = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage may be blocked, but the browser's language is still usable.
  }
  return resolveLocale(stored, typeof navigator !== "undefined" ? navigator.language : undefined);
}

type Values = Record<string, string | number>;
const pluralRules = { en: new Intl.PluralRules("en"), "zh-CN": new Intl.PluralRules("zh-CN") };

/** {name} inserts a value; {count|one form|other form} selects a phrase.
 * The count can be reused, or omitted from the phrase in languages without plurals. */
export function translate(locale: Locale, key: MessageKey, values?: Values): string {
  const template = catalogs[locale][key] ?? en[key];
  if (!values) return template;
  return template.replace(/\{(\w+)(?:\|([^|{}]+)\|([^|{}]+))?\}/g, (match, name, one, other) => {
    if (!Object.prototype.hasOwnProperty.call(values, name)) return match;
    const value = values[name];
    if (one === undefined) return String(value);
    return pluralRules[locale].select(Number(value)) === "one" ? one : other;
  });
}

/** Day boundaries follow the device's calendar, not 24-hour intervals. */
export function formatShortDate(locale: Locale, iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  const calendarDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const days = calendarDay(date) - calendarDay(now);
  return Math.abs(days) < 30
    ? new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" }).format(days, "day")
    : date.toLocaleDateString(locale);
}

interface I18nContextValue {
  locale: Locale;
  shortDate: (iso: string) => string;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, values?: Values) => string;
  /** Registry labels have stable IDs; unknown IDs keep the original label. */
  localize: (key: string, fallback: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(getStoredLocale);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, "app.title");
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => ({
    locale,
    setLocale(next) {
      setLocale(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Language changes still work for this tab without storage.
      }
    },
    t: (key, values) => translate(locale, key, values),
    shortDate: (iso) => formatShortDate(locale, iso),
    localize: (key, fallback) => Object.prototype.hasOwnProperty.call(en, key)
      ? translate(locale, key as MessageKey)
      : fallback,
  }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <label className="flex items-center justify-between gap-2 text-sm font-medium text-neutral-200">
      <span className={compact ? "sr-only" : undefined}>{t("settings.language")}</span>
      <select
        value={locale}
        onChange={(e) => setLocale(e.currentTarget.value as Locale)}
        className="rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-200"
      >
        {Object.entries(LOCALE_LABELS).map(([id, name]) => (
          <option key={id} value={id} lang={id}>{name}</option>
        ))}
      </select>
    </label>
  );
}
