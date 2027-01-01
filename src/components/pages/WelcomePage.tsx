import { useEffect, useRef, useState } from "react";
import { providerForRole, type ProviderConfigEntry } from "../../lib/config";
import { castColor, demoCast } from "../../lib/art/cast";
import type { Mood } from "../../lib/art/moods";
import type { DemoKey } from "../../lib/cards/demos";
import { LOCALE_LABELS, useI18n, type Locale } from "../../lib/i18n";
import { chatModels, isInstalled, pickModel, probeOllama, type OllamaProbe } from "../../lib/providers/ollama-models";
import { PROVIDER_TEMPLATES } from "../../lib/providers/templates";
import { withPersona, withProvider } from "../../lib/ui/welcome";
import { hostOf, isPrivateAddress } from "../../lib/providers/where";
import { Menu } from "../ui/Menu";
import { NameTag, Portrait, tagColor } from "../ui/kit";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { useDescribe } from "./describe";
import { addressOf, ModelField, needsKey } from "./settings/ModelsTab";
import { Field } from "./settings/parts";

const MAIN = ["ollama", "openai", "anthropic"] as const;
const OTHERS = PROVIDER_TEMPLATES.filter((x) => !(MAIN as readonly string[]).includes(x.key));
const draftOf = (key: string): ProviderConfigEntry => {
  const made = PROVIDER_TEMPLATES.find((x) => x.key === key)!.build();
  // Always the same id, so going back and forth changes it, not adds another.
  return { ...made, id: `${key}-main` };
};
const MOODS: Mood[] = ["calm", "wow", "smile"];
/** The ones that come with a drawn sprite. */
const FIRST: DemoKey[] = ["ren", "adira", "vex", "mei"];

/** First visit: connect a model, say who you are, pick someone to talk to.
 *  A guide, not a gate: every step can be skipped. */
export function WelcomePage() {
  const { t, locale, setLocale } = useI18n();
  const app = useApp();
  const say = useDescribe();
  const { config, go, applyWizardPatch, dismissWizard } = app;
  const [step, setStep] = useState(0);
  const [key, setKey] = useState("ollama");
  const [draft, setDraft] = useState(() => draftOf("ollama"));
  const [noKey, setNoKey] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [pick, setPick] = useState<DemoKey>("ren");
  const [busy, setBusy] = useState(false);
  const ready = (providerForRole(config, "chat")?.kind ?? "mock") !== "mock";

  const choose = (k: string) => {
    if (k === key) return;
    setKey(k);
    // A fresh start, so a key typed for one service never goes to another.
    setDraft(draftOf(k));
    setNoKey(false);
  };
  const edit = (o: Partial<ProviderConfigEntry>) => {
    setDraft((d) => ({ ...d, ...o }));
    setNoKey(false);
  };
  const next = () => {
    if (step === 0) {
      if (needsKey(draft)) return setNoKey(true);
      applyWizardPatch(withProvider(config, draft));
    }
    if (step === 1) applyWizardPatch(withPersona(config, name, about));
    setStep(step + 1);
  };
  const leave = (to: "library" | "import") => {
    dismissWizard();
    go({ view: to }, { replace: true });
  };
  const start = async () => {
    setBusy(true);
    const who = await app.addDemo(pick);
    if (who) {
      dismissWizard();
      await app.startGame({ cast: [who] }).catch(() => undefined);
    }
    setBusy(false);
  };

  const called = name.trim();
  const line = [
    t(noKey ? "welcome.say.key" : "welcome.say.model"),
    called ? t("welcome.say.named", { name: called }) : t("welcome.say.name"),
    t(ready ? "welcome.say.cast" : "welcome.say.castNoModel", { name: called || t("welcome.guest") }),
  ][step];
  const ren = demoCast("ren", locale);

  return (
    <div className="c-page f-page">
      <img className="f-bg" src="/art/bookstore.svg" alt={t("welcome.scene")} />
      <img className="f-who" src={`/art/ren-${MOODS[step]}.svg`} alt="" draggable={false} />
      <div className="f-top">
        <span className="c-brand">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" style={{ flex: "none" }}>
            <path d="M6 2h26l-4 30H2z" />
            <path d="M12 11h12M11 17h12M10 23h12" />
          </svg>
          <span>Chronicler</span>
        </span>
        <Menu<Locale> label={t("settings.language")} end width="auto" value={locale} onChange={setLocale} options={(Object.keys(LOCALE_LABELS) as Locale[]).map((value) => ({ value, label: LOCALE_LABELS[value] }))} />
        <button type="button" className="c-btn sm" onClick={() => leave("library")}>
          {t("welcome.skipAll")}
        </button>
      </div>
      <Notices settingUp />
      <main className="f-ask">
        {step === 0 && (
          <>
            <div className={(MAIN as readonly string[]).includes(key) ? "f-picks" : "f-picks two"} role="group" aria-label={t("welcome.which")}>
              {MAIN.map((k) => (
                <button key={k} type="button" className="f-pick" aria-pressed={key === k} onClick={() => choose(k)}>
                  <b>{k === "ollama" ? "Ollama" : k === "openai" ? "OpenAI" : "Anthropic"}</b>
                  <span>{t(`welcome.p.${k}`)}</span>
                </button>
              ))}
              <button type="button" className="f-pick" aria-pressed={!(MAIN as readonly string[]).includes(key)} onClick={() => (MAIN as readonly string[]).includes(key) && choose(OTHERS[0].key)}>
                <b>{t("welcome.p.otherName")}</b>
                <span>{t("welcome.p.other")}</span>
              </button>
            </div>
            <div className="f-card">
              {!(MAIN as readonly string[]).includes(key) && (
                <>
                  <Menu label={t("set.pickProvider")} bare roomy width="100%" value={key} onChange={choose} options={OTHERS.map((x) => ({ value: x.key, label: t(`set.p.${x.key}.name` as "set.p.ollama.name"), hint: t(`set.p.${x.key}` as "set.p.ollama") }))} />
                  {draft.kind !== "gemini" && <Field label={t("welcome.address")} mode="url" value={draft.base_url ?? ""} onChange={(base_url) => edit({ base_url })} />}
                </>
              )}
              {draft.kind === "ollama" ? <OllamaCheck p={draft} edit={edit} /> : <Keyed p={draft} edit={edit} missing={noKey} />}
            </div>
          </>
        )}
        {step === 1 && (
          <div className="f-card" style={{ marginTop: 0 }}>
            <label style={{ display: "block" }}>
              <span className="c-label">{t("welcome.name")}</span>
              <input
                className="c-field f-name"
                value={name}
                maxLength={60}
                autoFocus
                placeholder={t("welcome.nameEg")}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) next();
                }}
              />
            </label>
            <label style={{ display: "block" }}>
              <span className="c-label">{t("welcome.about")}</span>
              <textarea className="c-field" rows={3} value={about} placeholder={t("welcome.aboutEg")} onChange={(e) => setAbout(e.target.value)} style={{ display: "block", resize: "vertical" }} />
            </label>
          </div>
        )}
        {step === 2 && (
          <>
            <div className="f-cast" role="group" aria-label={t("welcome.who")}>
              {FIRST.map((k) => {
                const who = demoCast(k, locale);
                return (
                  <button key={k} type="button" className="f-one" aria-pressed={pick === k} onClick={() => setPick(k)} style={tagColor(castColor(who))}>
                    <span className="c-art c-dots">
                      <Portrait who={who} />
                    </span>
                    <b>{who.name}</b>
                    <small>{say.demoLine(k)}</small>
                  </button>
                );
              })}
            </div>
            <button type="button" className="c-btn f-own" onClick={() => leave("import")}>
              {t("welcome.ownCard")}
            </button>
          </>
        )}
      </main>
      <div className="f-talk">
        <NameTag color={castColor(ren)}>{ren.name}</NameTag>
        <div className="c-box f-box">
          <p aria-live="polite">{line}</p>
          <div className="f-nav">
            {step > 0 && (
              <button type="button" className="c-link" disabled={busy} onClick={() => setStep(step - 1)}>
                {t("welcome.prev")}
              </button>
            )}
            {step < 2 && (
              <button type="button" className="c-link" onClick={() => setStep(step + 1)}>
                {t("welcome.skip")}
              </button>
            )}
            <small>{step + 1} / 3</small>
            {step < 2 ? (
              <button type="button" className="c-btn hot" onClick={next}>
                {t("welcome.next")}
              </button>
            ) : (
              <button type="button" className="c-btn hot" disabled={busy} onClick={() => void start()}>
                {t(busy ? "welcome.starting" : "welcome.start")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PartProps {
  p: ProviderConfigEntry;
  edit: (o: Partial<ProviderConfigEntry>) => void;
}

function Keyed({ p, edit, missing }: PartProps & { missing: boolean }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (missing) box.current?.querySelector("input")?.focus();
  }, [missing]);
  const name = hostOf(addressOf(p)) || p.label;
  const home = isPrivateAddress(addressOf(p));
  return (
    <>
      <div ref={box}>
        <Field
          label={home ? t("welcome.keyMaybe") : t("welcome.keyOf", { name: p.label })}
          type="password"
          auto="new-password"
          value={p.api_key}
          placeholder={home ? undefined : t("welcome.keyWhere")}
          onChange={(api_key) => edit({ api_key })}
          hint={home ? t("welcome.homeNote") : t("welcome.keyNote", { name })}
        />
      </div>
      <ModelField p={p} onPick={(model) => edit({ model })} />
    </>
  );
}

/** Says right here whether Ollama answers and has a model. Otherwise the first
 *  message would simply never get a reply. */
function OllamaCheck({ p, edit }: PartProps) {
  const { t } = useI18n();
  const url = p.base_url ?? "";
  const [found, setFound] = useState<OllamaProbe | "busy">("busy");
  const [again, setAgain] = useState(0);
  const now = useRef({ p, edit, touched: false });
  now.current = { ...now.current, p, edit };
  useEffect(() => {
    const stop = new AbortController();
    setFound("busy");
    const timer = window.setTimeout(async () => {
      const r = await probeOllama(url, stop.signal);
      if (stop.signal.aborted) return;
      setFound(r);
      const { p: cur, edit: change, touched } = now.current;
      // Keep what was picked; only the untouched default gives way.
      if (r.ok) {
        const model = pickModel(cur.model, draftOf("ollama").model, r.models, touched);
        if (model !== cur.model) change({ model });
      }
    }, 600);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [url, again]);

  let status;
  if (found === "busy" || (!found.ok && found.code === "cancelled")) status = t("welcome.checking");
  else if (!found.ok && found.code === "unreachable") {
    // Inside Docker "this computer" has another name, so one of the two works.
    const inDocker = found.url.includes("host.docker.internal");
    const other = inDocker ? "http://127.0.0.1:11434" : "http://host.docker.internal:11434";
    status = (
      <>
        {t("welcome.unreachable", { url: found.url })} {t(inDocker ? "welcome.ifNotDocker" : "welcome.ifDocker")}{" "}
        <button type="button" className="c-link" onClick={() => edit({ base_url: other })}>
          {other}
        </button>
      </>
    );
  } else if (!found.ok) status = found.code === "invalidAddress" ? t("welcome.badAddress") : t("welcome.checkFailed", { url: found.url, detail: found.detail });
  else if (!found.models.length)
    status = (
      <>
        {t("welcome.empty")} <code>ollama pull {p.model}</code>
      </>
    );
  else if (!isInstalled(p.model, found.models)) status = t("welcome.pickOne", { model: p.model });
  else status = t("welcome.found", { count: found.models.length, model: p.model });
  const choices = found !== "busy" && found.ok ? chatModels(found.models) : [];
  return (
    <>
      <div className="t-model">
        <Field label={t("welcome.where")} mode="url" value={url} onChange={(base_url) => edit({ base_url })} />
        <button type="button" className="c-btn sm" disabled={found === "busy"} onClick={() => setAgain(again + 1)}>
          {t("welcome.check")}
        </button>
      </div>
      <div className="c-hint" role="status">
        {status}
      </div>
      {choices.length > 1 && (
        <Menu
          label={t("set.model")}
          bare
          width="100%"
          value={p.model}
          display={p.model}
          onChange={(model) => {
            now.current.touched = true;
            edit({ model });
          }}
          options={choices.map((value) => ({ value, label: value }))}
        />
      )}
    </>
  );
}
