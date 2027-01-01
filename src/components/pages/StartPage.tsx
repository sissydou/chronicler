import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor, demoKeyOf } from "../../lib/art/cast";
import { useArt, worldKey } from "../../lib/art/store";
import { DEMOS } from "../../lib/cards/demos";
import { fillNames } from "../../lib/cards/names";
import { INTENSITIES, INTENSITY_ORDER, DEFAULT_INTENSITY_ID, type IntensityId } from "../../lib/intensity/registry";
import { DEFAULT_PRESET_ID, PRESETS, type PresetId } from "../../lib/sampling/presets";
import { isStoryCharacter } from "../../lib/story/factory";
import { Icon } from "../ui/icons";
import { Chips, Face, Portrait, tagColor, To, TopBar } from "../ui/kit";
import { Menu } from "../ui/Menu";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { Spoken } from "./ImportPage";

type Mode = "solo" | "group" | "story";
const OWN = "own";
const NONE = "none";

export function StartPage() {
  const { t, localize } = useI18n();
  const app = useApp();
  const art = useArt();
  const { route, config, worlds } = app;
  const people = app.libraryCharacters.filter((c) => !isStoryCharacter(c) || c.id === route?.id);
  const first = people.find((c) => c.id === route?.id) ?? people[0];

  const [mode, setMode] = useState<Mode>(route?.tab === "story" || !first ? "story" : "solo");
  const [who, setWho] = useState<string[]>(first ? [first.id] : []);
  const [world, setWorld] = useState(OWN);
  const personas = config.user_personas ?? [];
  const [persona, setPersona] = useState(config.active_persona_id ?? personas[0]?.id ?? "");
  const [pace, setPace] = useState<PresetId | null>(null);
  const [heat, setHeat] = useState<IntensityId>((config.default_intensity_id as IntensityId | undefined) ?? DEFAULT_INTENSITY_ID);
  const [greeting, setGreeting] = useState(0);
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [opening, setOpening] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cast = mode === "story" ? [] : who.flatMap((id) => people.filter((c) => c.id === id));
  const lead = cast[0];
  const demo = lead && demoKeyOf(lead.id);
  const usual = (demo ? DEMOS[demo].recommended_preset : undefined) ?? (config.default_preset_id as PresetId | undefined) ?? DEFAULT_PRESET_ID;
  const preset = pace ?? usual;
  const greetings = lead?.greetings ?? [];
  const opens = greeting < greetings.length ? greeting : greetings.length > 0 && greeting !== -1 ? 0 : -1;
  const own = (lead?.world_ids ?? []).flatMap((id) => worlds.filter((w) => w.id === id));
  const chosen = world === OWN ? own[0] : worlds.find((w) => w.id === world);
  const backdrop = chosen && art.get(worldKey(chosen.id));
  const me = personas.find((p) => p.id === persona)?.name ?? app.currentPersona().name;
  const ready = mode === "story" || cast.length >= (mode === "group" ? 2 : 1);

  const pick = (id: string) => setWho(mode !== "group" ? [id] : who.includes(id) ? who.filter((x) => x !== id) : [...who, id]);
  const begin = async () => {
    setBusy(true);
    setError(null);
    const common = { worldIds: world === OWN ? undefined : world === NONE ? [] : [world], personaId: persona || undefined, presetId: preset, intensityId: heat, note: note.trim() || undefined };
    try {
      if (mode === "story") await app.startStory({ ...common, title, scenario: opening, greeting: opening });
      else await app.startGame({ ...common, cast, greetingIndex: opens });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="c-page">
      <Notices />
      <TopBar current="library" />
      <main>
        <section className="g-stage c-dots" style={tagColor(lead ? castColor(lead) : "#9AD65A")} aria-hidden="true">
          {backdrop && <img className="g-bg" src={backdrop} alt="" />}
          {cast.map((c, i) => (
            <div key={c.id} className="g-stand" style={{ left: `${((i + 1) * 100) / (cast.length + 1)}%`, ...tagColor(castColor(c)) }}>
              <Portrait who={c} />
            </div>
          ))}
          {mode === "story" && <p className="g-title">{title.trim() || t("start.untitled")}</p>}
        </section>
        <div className="g-two">
          <section className="g-left">
            <h1 className="g-h1">{t("start.title")}</h1>
            <div className="g-modes" role="group" aria-label={t("start.mode")}>
              {(["solo", "group", "story"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  disabled={(m === "solo" && people.length === 0) || (m === "group" && people.length < 2)}
                  onClick={() => {
                    setMode(m);
                    if (m === "solo") setWho(who.slice(0, 1).concat(who.length ? [] : [people[0].id]));
                  }}
                >
                  <b>{t(`start.mode.${m}`)}</b>
                  <small>{t(`start.mode.${m}B`)}</small>
                </button>
              ))}
            </div>
            {mode !== "story" ? (
              <>
                <h2 className="c-label" style={{ marginTop: 26 }}>{t(mode === "group" ? "start.whoGroup" : "start.who")}</h2>
                <div className="g-cast">
                  {people.map((c) => (
                    <button key={c.id} type="button" aria-pressed={who.includes(c.id)} onClick={() => pick(c.id)}>
                      <Face who={c} size={76} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                  <To to={{ view: "import" }} className="g-more" label={t("home.import")}>
                    <Icon name="plus" size={26} />
                  </To>
                </div>
                <p className="c-hint" style={{ marginTop: 10 }}>{t(mode === "group" ? "start.groupHint" : "start.whoHint")}</p>
              </>
            ) : (
              <>
                <label className="c-label" htmlFor="story-title" style={{ marginTop: 26 }}>{t("start.storyName")}</label>
                <input id="story-title" className="c-field" value={title} placeholder={t("start.untitled")} onChange={(e) => setTitle(e.target.value)} />
                <label className="c-label" htmlFor="story-open" style={{ marginTop: 18 }}>{t("start.storyFrom")}</label>
                <textarea id="story-open" className="c-field" rows={4} value={opening} placeholder={t("start.storyFromPh")} onChange={(e) => setOpening(e.target.value)} />
              </>
            )}
          </section>

          <section className="c-panel c-stack g-right">
            {lead && (
              <div>
                <h2 className="c-label">{t("start.first", { name: lead.name })}</h2>
                <Chips label={t("start.first", { name: lead.name })} value={String(opens)} onChange={(v) => setGreeting(Number(v))} options={[...greetings.map((_, i) => ({ value: String(i), label: t("start.nth", { n: i + 1 }) })), { value: "-1", label: t("start.meFirst") }]} />
                {opens >= 0 && (
                  <div className="c-box g-say">
                    <Spoken text={fillNames(greetings[opens], lead.name, me)} />
                  </div>
                )}
              </div>
            )}
            <div className="g-row">
              <div>
                <span className="c-label" aria-hidden="true">{t("start.world")}</span>
                <Menu
                  bare
                  roomy
                  width="100%"
                  label={t("start.world")}
                  value={world}
                  onChange={setWorld}
                  options={[...(mode === "story" ? [] : [{ value: OWN, label: own.length > 0 ? own.map((w) => w.name).join(t("scene.join")) : t("start.worldOwnNone"), hint: t("start.worldOwn") }]), ...(mode === "story" ? [{ value: OWN, label: t("start.worldNone") }] : own.length > 0 ? [{ value: NONE, label: t("start.worldNone") }] : []), ...worlds.filter((w) => !(own.length === 1 && own[0].id === w.id)).map((w) => ({ value: w.id, label: w.name, hint: w.description?.slice(0, 44) }))]}
                />
              </div>
              <div>
                <span className="c-label" aria-hidden="true">{t("start.me")}</span>
                <Menu bare roomy width="100%" label={t("start.me")} value={persona} onChange={setPersona} options={(personas.length ? personas : [app.currentPersona()]).map((p) => ({ value: p.id, label: p.name, hint: p.description?.slice(0, 60) }))} />
              </div>
              <div>
                <span className="c-label" aria-hidden="true">{t("start.pace")}</span>
                <Menu<PresetId> bare roomy end width="100%" label={t("start.pace")} value={preset} onChange={setPace} options={PRESETS.map((p) => ({ value: p.id, label: localize(`preset.${p.id}.label`, p.label), hint: localize(`preset.${p.id}.subtitle`, p.subtitle) }))} />
              </div>
            </div>
            <div>
              <h2 className="c-label">{t("start.heat")}</h2>
              <Chips<IntensityId> label={t("start.heat")} value={heat} onChange={setHeat} options={INTENSITY_ORDER.map((id) => ({ value: id, label: localize(`intensity.${id}.label`, INTENSITIES[id].label) }))} />
              <p className="c-hint" style={{ marginTop: 8 }}>{t(`start.heat.${heat}`)}</p>
            </div>
            <div>
              <label className="c-label" htmlFor="start-note">{t("start.note")}</label>
              <textarea id="start-note" className="c-field" rows={2} value={note} placeholder={t("start.notePh")} onChange={(e) => setNote(e.target.value)} />
              <p className="c-hint">{t("start.noteHint")}</p>
            </div>
            {error && <p role="alert" className="c-note">{error}</p>}
            <div className="g-go">
              <p>{mode === "story" ? title.trim() || t("start.untitled") : cast.length === 0 ? t("start.pickOne") : cast.map((c) => c.name).join(t("scene.join"))}{chosen && t("start.in", { world: chosen.name })}</p>
              <button type="button" className="c-btn solid" disabled={!ready || busy} onClick={() => void begin()}>
                {t("start.go")}
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
