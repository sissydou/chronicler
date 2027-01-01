import { useEffect, useRef, useState, type ReactNode } from "react";
import { providerForRole } from "../../../lib/config";
import { useI18n } from "../../../lib/i18n";
import { INTENSITIES, INTENSITY_ORDER, intensityHint, type IntensityId } from "../../../lib/intensity/registry";
import { PRESETS, type PresetId } from "../../../lib/sampling/presets";
import { Icon } from "../../ui/icons";
import { Face, Tabs, To } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { useApp } from "../app-context";
import { useDescribe } from "../describe";

export type DrawerTab = "log" | "mem" | "scene";

/** A side panel over the chat: what was said, what they remember, the scene. */
export function Drawer({ tab, onTab, onClose, log }: { tab: DrawerTab; onTab: (t: DrawerTab) => void; onClose: () => void; log?: ReactNode }) {
  const { t } = useI18n();
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus();
  }, []);
  useEffect(() => {
    if (body.current) body.current.scrollTop = tab === "log" && !body.current.querySelector(".found") ? body.current.scrollHeight : 0;
  }, [tab]);
  return (
    <aside
      ref={root}
      className="v-drawer"
      aria-label={t("play.drawer")}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="v-drawer-top">
        <Tabs<DrawerTab>
          label={t("play.drawer")}
          value={tab}
          onChange={onTab}
          tabs={[...(log ? [{ id: "log" as const, label: t("play.log") }] : []), { id: "mem", label: t("play.mem") }, { id: "scene", label: t("play.scene") }]}
        />
        <button type="button" className="c-icon" aria-label={t("common.close")} onClick={onClose}>
          <Icon name="close" size={22} />
        </button>
      </div>
      <div ref={body} className="v-drawer-body">
        {tab === "log" && log}
        {tab === "mem" && <Remembered />}
        {tab === "scene" && <SceneSheet />}
      </div>
    </aside>
  );
}

function Remembered() {
  const { t } = useI18n();
  const app = useApp();
  const say = useDescribe();
  const recalled = app.inspector.memories.filter((m) => m.why_retrieved?.length);
  const open = app.inspector.visibleThreads.slice(0, 4);
  return (
    <div className="c-stack">
      <section>
        <h2 className="c-h2">{t("play.recalled")}</h2>
        {recalled.length === 0 && <p className="c-hint">{t("play.recalledNone")}</p>}
        <ul className="c-list">
          {recalled.slice(0, 12).map((m) => (
            <li key={m.rid} className="v-item">
              <b>{m.text}</b>
              <small>{say.memoryFrom(m)}</small>
            </li>
          ))}
        </ul>
      </section>
      {open.length > 0 && (
        <section>
          <h2 className="c-h2">{t("play.open")}</h2>
          <ul className="c-list">
            {open.map((x) => (
              <li key={x.id} className="v-item">
                <b>{x.text}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      <To to={{ view: "journal", id: app.sessionId ?? undefined, tab: "memory" }} className="c-btn wide">
        {t("play.journal")}
      </To>
    </div>
  );
}

function SceneSheet() {
  const { t, localize } = useI18n();
  const app = useApp();
  const s = app.sceneBoard;
  const rows = [
    [t("scene.place"), s.location],
    [t("scene.time"), s.time],
    [t("scene.mood"), s.mood],
    [t("scene.present"), s.present.join(t("scene.join"))],
    [t("scene.goal"), s.goals.join(t("scene.join"))],
    [t("scene.carry"), s.inventory.join(t("scene.join"))],
  ].filter(([, v]) => v);
  const greetings = app.characters[0]?.greetings ?? [];
  const untouched = app.turns.length === 1 && app.turns[0].role === "assistant";
  const others = app.libraryCharacters.filter((c) => !app.characters.some((x) => x.id === c.id));
  const people = app.config.user_personas ?? [];
  return (
    <div className="c-stack">
      <section>
        <h2 className="c-h2">{t("play.now")}</h2>
        {rows.length === 0 && <p className="c-hint">{t("play.nowNone")}</p>}
        <dl className="v-facts">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="c-row">
          <To to={{ view: "journal", id: app.sessionId ?? undefined, tab: "now" }} className="c-link">
            {t("play.fix")}
          </To>
          {app.config.images?.generate && s.location && (
            <button type="button" className="c-link" disabled={!!app.imageStatus.busy} onClick={app.redrawBackdrop}>
              {app.imageStatus.busy ? t("play.drawing") : t("play.redraw")}
            </button>
          )}
        </div>
      </section>

      <section>
        <h2 className="c-h2">{t("play.cast")}</h2>
        <ul className="c-list">
          {app.characters.map((c) => (
            <li key={c.id} className="v-person">
              <Face who={c} />
              <b>{c.name}</b>
              <button type="button" className="c-link" disabled={app.thinking} onClick={() => void app.onLetSpeak(c.id)}>
                {t("play.letSpeak")}
              </button>
            </li>
          ))}
        </ul>
        {others.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Menu label={t("play.invite")} bare width="100%" value="" display={t("play.invite")} onChange={app.inviteCharacter} options={others.map((c) => ({ value: c.id, label: c.name }))} />
            <p className="c-hint">{t("play.inviteHint")}</p>
          </div>
        )}
      </section>

      <section className="c-stack" style={{ gap: 14 }}>
        <h2 className="c-h2">{t("play.how")}</h2>
        {untouched && greetings.length > 1 && (
          <Row label={t("play.opening")}>
            <Menu bare width="100%" label={t("play.opening")} value={String(app.greetingIndex)} onChange={(v) => app.onChangeGreeting(Number(v))} options={greetings.map((g, i) => ({ value: String(i), label: t("play.openingN", { n: i + 1 }), hint: g.replace(/[*_]/g, "").slice(0, 44) }))} />
          </Row>
        )}
        {people.length > 1 && (
          <Row label={t("play.as")}>
            <Menu bare width="100%" label={t("play.as")} value={app.currentPersona().id} onChange={app.onSwitchPersona} options={people.map((p) => ({ value: p.id, label: p.name, hint: p.description?.slice(0, 60) }))} />
          </Row>
        )}
        <Row label={t("play.pace")}>
          <Menu<PresetId> bare width="100%" label={t("play.pace")} value={app.activePresetId} onChange={(id) => app.onPickPreset(id)} options={PRESETS.map((p) => ({ value: p.id, label: localize(`preset.${p.id}.label`, p.label), hint: localize(`preset.${p.id}.subtitle`, p.subtitle) }))} />
        </Row>
        <Row label={t("play.intensity")}>
          <Menu<IntensityId> bare width="100%" label={t("play.intensity")} value={app.activeIntensityId} onChange={app.onIntensitySelect} options={INTENSITY_ORDER.map((id) => ({ value: id, label: localize(`intensity.${id}.label`, INTENSITIES[id].label), hint: localize(`intensity.${id}.hint`, INTENSITIES[id].hint) }))} />
        </Row>
        <HeatNote />
        <AuthorNote />
      </section>

      <To to={{ view: "backstage", id: app.sessionId ?? undefined }} className="c-btn wide">
        {t("play.backstage")}
      </To>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="c-label" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

/** What the chosen level tells the model, in words the player can change. */
function HeatNote() {
  const { t, localize } = useI18n();
  const app = useApp();
  const id = app.activeIntensityId;
  const text = app.effectiveIntensitySnippet(id);
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [id, text]);
  const softens = intensityHint(id, providerForRole(app.config, "chat")) !== null;
  if (id === "neutral") return null;
  const save = () => {
    if (!draft.trim()) return setDraft(text);
    if (draft !== text) app.onIntensitySaveSnippet(id, draft);
  };
  return (
    <div>
      {softens && <p className="c-hint">{t("play.softens")}</p>}
      <details className="v-heat">
        <summary>{t("play.heatText")}</summary>
        <textarea className="c-field" rows={6} aria-label={t("play.heatTextOf", { name: localize(`intensity.${id}.label`, INTENSITIES[id].label) })} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save} />
        <p className="c-hint">{t("play.heatHint")}</p>
        {!app.isIntensityDefault(id) && (
          <button type="button" className="c-link" onClick={() => app.onIntensityResetSnippet(id)}>
            {t("play.heatReset")}
          </button>
        )}
      </details>
    </div>
  );
}

/** A standing note to the model for this save. */
export function AuthorNote() {
  const { t } = useI18n();
  const app = useApp();
  return (
    <div>
      <label className="c-label" htmlFor="author-note">
        {t("play.note")}
      </label>
      <textarea id="author-note" className="c-field" rows={3} placeholder={t("play.notePlaceholder")} value={app.authorNote} onChange={(e) => app.setAuthorNote(e.target.value)} />
      {app.authorNote.trim() && (
        <div style={{ marginTop: 10 }}>
          <Menu
            bare
            width="100%"
            label={t("play.noteDepth")}
            value={String(app.authorNoteDepth)}
            onChange={(v) => app.setAuthorNoteDepth(Number(v))}
            options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: n === 0 ? t("play.depth0") : t("play.depthN", { n }), hint: n === 0 ? t("play.depth0Hint") : n === 1 ? t("play.depth1Hint") : undefined }))}
          />
        </div>
      )}
    </div>
  );
}
