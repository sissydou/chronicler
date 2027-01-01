import { useState } from "react";
import { activePersona, type UserPersona } from "../../../lib/config";
import { LOCALE_LABELS, useI18n, type Locale } from "../../../lib/i18n";
import { usePref } from "../../../lib/ui/prefs";
import { applyTheme, getStoredThemeId, THEMES } from "../../../lib/ui/theme";
import { Icon } from "../../ui/icons";
import { Chips, SetRow } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import type { TabProps } from "./parts";

export function GeneralTab({ cfg, set }: TabProps) {
  const { t, locale, setLocale } = useI18n();
  const [view, setView] = usePref("chat-view", ["novel", "scroll"]);
  const [pace, setPace] = usePref("auto-pace", ["normal", "slow", "fast"]);
  return (
    <>
      <SetRow title={t("settings.language")} hint={t("set.languageHint")}>
        <Menu<Locale> label={t("settings.language")} width={220} value={locale} onChange={setLocale} options={(Object.keys(LOCALE_LABELS) as Locale[]).map((value) => ({ value, label: LOCALE_LABELS[value] }))} />
      </SetRow>

      <div className="t-part">
        <h3 className="c-h3">{t("set.view")}</h3>
        <div className="t-views">
          <button type="button" className="t-pick" aria-pressed={view === "novel"} onClick={() => setView("novel")}>
            <span className="t-shot" aria-hidden="true">
              <img src="/art/bookstore.svg" alt="" className="back" />
              <img src="/art/ren-smile.svg" alt="" className="who" />
              <span className="box">
                <i style={{ width: "84%" }} />
                <i style={{ width: "52%" }} />
              </span>
            </span>
            <b>{t("set.view.novel")}</b>
            <small>{t("set.view.novelB")}</small>
          </button>
          <button type="button" className="t-pick" aria-pressed={view === "scroll"} onClick={() => setView("scroll")}>
            <span className="t-shot talk" aria-hidden="true">
              <span><i style={{ width: "90%" }} /><i style={{ width: "96%" }} /><i style={{ width: "58%" }} /></span>
              <span className="mine"><i style={{ width: "72%" }} /></span>
              <span><i style={{ width: "88%" }} /><i style={{ width: "44%" }} /></span>
            </span>
            <b>{t("set.view.scroll")}</b>
            <small>{t("set.view.scrollB")}</small>
          </button>
        </div>
      </div>

      {view === "novel" && (
        <SetRow title={t("set.auto")} hint={t("set.autoHint")}>
          <Chips label={t("set.auto")} value={pace} onChange={setPace} options={(["slow", "normal", "fast"] as const).map((value) => ({ value, label: t(`set.auto.${value}`) }))} />
        </SetRow>
      )}

      <Themes />
      <Personas cfg={cfg} set={set} />
    </>
  );
}

/** Applies at once and is remembered on this device, so it needs no saving. */
function Themes() {
  const { t, localize } = useI18n();
  const [active, setActive] = useState(getStoredThemeId);
  return (
    <div className="t-part">
      <h3 className="c-h3">{t("settings.theme")}</h3>
      <p className="c-hint">{t("set.themeHint")}</p>
      <div className="t-themes">
        {THEMES.map((x) => (
          <button
            key={x.id}
            type="button"
            className="t-pick"
            aria-pressed={x.id === active}
            onClick={() => {
              applyTheme(x.id, { persist: true });
              setActive(x.id);
            }}
          >
            <span className="t-swatch" aria-hidden="true">
              {(x.id === "card" ? ["#ffcb45", "#45cdb4", "#ff86ac"] : x.swatch).map((c, i) => (
                <i key={i} style={{ background: c }} />
              ))}
            </span>
            <b>{localize(`theme.${x.id}.name`, x.name)}</b>
            <small>{localize(`theme.${x.id}.blurb`, x.blurb)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function Personas({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const people = cfg.user_personas?.length ? cfg.user_personas : [activePersona(cfg)];
  const main = people.find((p) => p.id === cfg.active_persona_id) ?? people[0];
  const [open, setOpen] = useState<string | null>(null);
  const keep = (next: UserPersona[], id = main.id) => set({ user_personas: next, active_persona_id: id, user_persona: next.find((p) => p.id === id) ?? next[0] });
  const change = (id: string, o: Partial<UserPersona>) => keep(people.map((p) => (p.id === id ? { ...p, ...o } : p)));

  return (
    <div className="t-part">
      <div className="c-between">
        <div>
          <h3 className="c-h3">{t("start.me")}</h3>
          <p className="c-hint">{t("set.meHint")}</p>
        </div>
        <button
          type="button"
          className="c-btn sm"
          onClick={() => {
            const id = `persona-${Date.now().toString(36)}`;
            keep([...people, { id, name: t("set.newMe") }]);
            setOpen(id);
          }}
        >
          <Icon name="plus" size={18} />
          {t("set.addMe")}
        </button>
      </div>
      <ul className="c-list" style={{ marginTop: 12 }}>
        {people.map((p) => (
          <li key={p.id} className="t-me">
            <div className="c-between">
              <div className="c-grow">
                <b>{p.name}</b>
                {p.id === main.id && <span className="t-badge">{t("set.meDefault")}</span>}
                {open !== p.id && p.description && <p className="c-hint">{p.description}</p>}
              </div>
              <button type="button" className="c-link" aria-expanded={open === p.id} aria-label={t(open === p.id ? "set.foldOf" : "set.editOf", { name: p.name })} onClick={() => setOpen(open === p.id ? null : p.id)}>
                {t(open === p.id ? "set.fold" : "set.edit")}
              </button>
            </div>
            {open === p.id && (
              <div className="c-sub t-open">
                <label className="t-field">
                  <span className="c-label">{t("char.name")}</span>
                  <input className="c-field" autoFocus value={p.name} onChange={(e) => change(p.id, { name: e.target.value })} />
                </label>
                <label className="t-field">
                  <span className="c-label">{t("set.meWho")}</span>
                  <textarea className="c-field" rows={3} placeholder={t("set.mePh")} value={p.description ?? ""} onChange={(e) => change(p.id, { description: e.target.value })} />
                </label>
                <div className="c-between">
                  {p.id === main.id ? (
                    <span className="c-hint">{t("set.meIsDefault")}</span>
                  ) : (
                    <button type="button" className="c-link" onClick={() => keep(people, p.id)}>
                      {t("set.meMakeDefault")}
                    </button>
                  )}
                  {people.length > 1 && (
                    <button
                      type="button"
                      className="c-link c-danger"
                      onClick={() => {
                        const rest = people.filter((x) => x.id !== p.id);
                        keep(rest, p.id === main.id ? rest[0].id : main.id);
                        setOpen(null);
                      }}
                    >
                      {t("set.meRemove")}
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
