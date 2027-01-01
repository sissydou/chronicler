import { useEffect, useState, type ReactNode } from "react";
import { castColor, demoCast, type Cast } from "../../lib/art/cast";
import { MOODS } from "../../lib/art/moods";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { NameTag, Portrait, tagColor } from "./kit";

const KEYBOARD: readonly MessageKey[] = ["load.tip.find", "load.tip.keys"];
const TOUCH = typeof window !== "undefined" && !!window.matchMedia?.("(hover: none)").matches;
const ALL: readonly MessageKey[] = ["load.tip.find", "load.tip.swipe", "load.tip.fork", "load.tip.memory", "load.tip.drag", "load.tip.sprite", "load.tip.world", "load.tip.keys", "load.tip.note", "load.tip.auto"];
const TIPS = ALL.filter((k) => !TOUCH || !KEYBOARD.includes(k));
const HOSTS = ["ren", "adira", "vex", "mei"] as const;

// One loading screen often follows another. The next one carries on with the
// same person and the same tip, and doesn't fade in again.
const now = { host: Math.floor(Math.random() * HOSTS.length), tip: Math.floor(Math.random() * TIPS.length), left: -Infinity };

/** Shown while something is on its way. It stays out of sight for a moment, so
 *  that quick things don't flash. */
export function LoadingScreen({ who, title }: { who?: Cast; title?: ReactNode }) {
  const { t, locale } = useI18n();
  const [at, setAt] = useState(() => performance.now());
  const [on] = useState(() => at - now.left < 400);
  const [tip, setTip] = useState(now.tip);
  const [hops, setHops] = useState(0);
  useEffect(() => {
    const from = performance.now();
    setAt(from);
    return () => {
      if (on || performance.now() - from > 300) now.left = performance.now();
    };
  }, [on]);
  const host = who ?? demoCast(HOSTS[now.host], locale);
  const poke = () => {
    now.tip = (tip + 1) % TIPS.length;
    setTip(now.tip);
    setHops(hops + 1);
  };
  return (
    <div className={`c-page l-page${on ? " on" : ""}`} style={tagColor(castColor(host))}>
      <div className="l-scene">
        <div className="l-back c-dots" />
        <span className="l-word" aria-hidden="true">
          {t("load.word")}
        </span>
        <button type="button" className="l-who" aria-label={t("load.poke", { name: host.name })} onClick={poke}>
          <span key={hops} className={hops ? "hop" : undefined}>
            <span className="v-stand">
              <Portrait who={host} mood={MOODS[hops % MOODS.length]} />
            </span>
          </span>
        </button>
        <div className="l-talk">
          <NameTag color={castColor(host)}>{host.name}</NameTag>
          <div className="c-box l-box">
            <p role="status">
              {title ?? t("load.page")}
              <span className="l-bar" aria-hidden="true">
                <i /><i /><i /><i /><i /><i />
              </span>
            </p>
            <div className="l-tip">
              <span>
                <b>{t("load.tip")}</b> {t(TIPS[tip])}
              </span>
              <button type="button" className="c-link" onClick={poke}>
                {t("load.another")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A small "on its way" inside a page. */
export function Busy({ children }: { children: ReactNode }) {
  return (
    <p className="l-busy" role="status">
      <span className="v-dots" aria-hidden="true">
        <i /><i /><i />
      </span>
      {children}
    </p>
  );
}
