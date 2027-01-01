import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { exchangeNo, pacingLevel } from "../../../lib/runtime/factory";
import { openDeeds } from "../../../lib/scene/ledger";
import { THRESHOLD, turnsUntilBeat, type PacingLevel } from "../../../lib/scene/pacing";
import { editScene, isEmptyScene } from "../../../lib/scene/state";
import { useAsk } from "../../ui/Dialog";
import { Icon } from "../../ui/icons";
import { Chips, To } from "../../ui/kit";
import { useApp } from "../app-context";
import { useBackdrop } from "../chat/Stage";

const FIELDS = [
  ["location", "scene.place"],
  ["time", "scene.time"],
  ["mood", "scene.mood"],
  ["present", "scene.present"],
  ["goals", "scene.goal"],
  ["inventory", "scene.carry"],
] as const;
type FieldId = (typeof FIELDS)[number][0];

export function NowTab() {
  const { t } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const { config, sceneBoard: s } = app;
  const backdrop = useBackdrop(app.characters);
  const tracked = config.scene_tracking === false ? "off" : app.sceneTrackerRef.current ? "on" : "model";
  const deeds = config.consequences !== false && app.ledgerTrackerRef.current ? openDeeds(app.ledger) : null;
  const turn = exchangeNo(app.turns);
  const pace = pacingLevel(config);
  const until = turnsUntilBeat(s, pace);
  const place = app.characters.flatMap((c) => c.world_ids ?? [])[0];

  const text = (id: FieldId) => {
    const v = s[id];
    return Array.isArray(v) ? v.join(t("scene.join")) : (v ?? "");
  };
  const change = (id: FieldId, v: string) => {
    const list = id === "present" || id === "goals" || id === "inventory";
    app.onChangeSceneBoard(editScene(s, { [id]: list ? v.split(/[,;\n，、；]/).map((x) => x.trim()).filter(Boolean) : v }));
  };
  const clear = async () => {
    if (await ask.confirm({ title: t("journal.clearAsk"), body: t("journal.clearB"), action: t("journal.clearYes"), danger: true })) app.onClearSceneBoard();
  };

  return (
    <>
      <section>
        <div className="c-between">
          <h2 className="c-h2">{t("play.now")}</h2>
          {!isEmptyScene(s) && (
            <button type="button" className="c-link" onClick={() => void clear()}>
              {t("journal.clear")}
            </button>
          )}
        </div>
        <p className="c-hint" role="status">
          {app.sceneUpdating ? t("journal.updating") : t(`journal.track.${tracked}`)}{" "}
          {tracked !== "on" && <To to={{ view: "settings", tab: tracked === "off" ? "story" : "models" }}>{t("sprite.toDraw")}</To>}
        </p>
        <div className="l-pair even j-fields">
          {FIELDS.map(([id, label]) => (
            <SceneField key={id} label={t(label)} value={text(id)} onChange={(v) => change(id, v)} />
          ))}
        </div>
      </section>

      {deeds && (
        <section>
          <h2 className="c-h2">{t("journal.debts")}</h2>
          {deeds.length === 0 && <p className="c-hint">{t("journal.debtsNone")}</p>}
          <ul className="c-list">
            {deeds.map((d) => {
              const ago = Math.max(0, turn - d.turn);
              return (
                <li key={d.id} className="j-item">
                  <div>
                    <b>{d.text}</b>
                    <small>{[ago === 0 ? t("journal.justNow") : t("journal.ago", { count: ago }), d.witnesses.length > 0 && t("journal.seen", { names: d.witnesses.join(t("scene.join")) })].filter(Boolean).join(t("home.comma"))}</small>
                  </div>
                  <button type="button" className="c-link" onClick={() => app.onDismissDeed(d.id)}>
                    {t("journal.forgive")}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="c-h2" style={{ marginBottom: 8 }}>{t("journal.pace")}</h2>
        <Chips<PacingLevel> label={t("journal.pace")} value={pace} onChange={app.onPacingChange} options={(["off", "gentle", "lively"] as const).map((value) => ({ value, label: t(`journal.pace.${value}`) }))} />
        <p className="c-hint" style={{ marginTop: 8 }} role="status">
          {t(`journal.pace.${pace}B`, { count: THRESHOLD[pace] })}{" "}
          {until !== null && tracked === "on" && (until === 0 ? t("journal.paceNow") : t("journal.paceIn", { count: until }))}
          {s.last_beat && ` ${t("journal.paceLast", { what: t(`beat.${s.last_beat}` as "beat.arrival") })}`}
        </p>
      </section>

      <section>
        <h2 className="c-h2" style={{ marginBottom: 10 }}>{t("journal.backdrop")}</h2>
        <div className="c-row">
          {backdrop && <img className="j-bg" src={backdrop} alt={t("journal.backdropAlt")} />}
          {config.images?.generate ? (
            <button type="button" className="c-btn sm" disabled={!s.location || !!app.imageStatus.busy} onClick={app.redrawBackdrop}>
              <Icon name="redo" size={18} />
              {t(app.imageStatus.busy ? "play.drawing" : app.backdropUrl ? "journal.redraw" : "journal.draw")}
            </button>
          ) : (
            <p className="c-hint c-grow">
              {t("journal.backdropOff")} <To to={{ view: "settings", tab: "looks" }}>{t("sprite.toDraw")}</To>
              {place && (
                <>
                  {" "}
                  {t("journal.backdropWorld")} <To to={{ view: "worlds", id: place }}>{t("journal.toWorld")}</To>
                </>
              )}
            </p>
          )}
        </div>
        {config.images?.generate && !s.location && <p className="c-hint">{t("journal.needPlace")}</p>}
        {app.imageStatus.error && <p className="c-hint c-danger" role="status">{app.imageStatus.error}</p>}
      </section>
    </>
  );
}

/** Kept when the field is left. Until then the scene, which may be updated at
 *  any moment, does not write over what is being typed. */
function SceneField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  const leave = () => {
    typing.current = false;
    if (text.trim() !== value) onChange(text);
  };
  // Leaving the page counts as leaving the field.
  const last = useRef(leave);
  last.current = leave;
  useEffect(() => () => last.current(), []);
  return (
    <label>
      <span className="c-label">{label}</span>
      <input
        className="c-field"
        value={text}
        onChange={(e) => {
          typing.current = true;
          setText(e.target.value);
        }}
        onBlur={leave}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
      />
    </label>
  );
}
