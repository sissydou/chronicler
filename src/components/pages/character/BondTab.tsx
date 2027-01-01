import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { aggregateIdentity, type InspectorCoreTrait, type InspectorIdentity } from "../../../lib/identity/aggregator";
import { loadSelfModel } from "../../../lib/identity/self-model-substrate";
import type { Character } from "../../../lib/orchestrator/types";
import { listPreferences } from "../../../lib/preferences/substrate";
import type { InspectorPreference } from "../../../lib/preferences/types";
import { loadCharacterSkills, sortSkills } from "../../../lib/skills/inspect";
import { loadSkillOverrides } from "../../../lib/skills/overrides";
import type { InspectorSkill } from "../../../lib/skills/inspect";
import { NameTag, SetRow, Switch, tagColor } from "../../ui/kit";
import { useAsk } from "../../ui/Dialog";
import { useApp } from "../app-context";

/** What has grown out of playing together: how the character sees themself,
 *  habits that settled, likes and limits. Read for this character alone, so
 *  looking at one card never changes what the open story remembers. */
export function BondTab({ who, color }: { who: Character; color: string }) {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const { inspector } = app;
  const ask = useAsk();
  const [self, setSelf] = useState<InspectorIdentity | null>(null);
  const [skills, setSkills] = useState<InspectorSkill[]>([]);
  const [prefs, setPrefs] = useState<InspectorPreference[]>([]);
  const [notes, setNotes] = useState(() => inspector.loadIdentityNotes(who.id));
  const settings = inspector.getCharSettings(who.id);
  // Only the open story's characters can be looked over again.
  const playing = app.characters.some((c) => c.id === who.id);

  const load = useCallback(async () => {
    const client = app.clientRef.current;
    const overrides = loadSkillOverrides();
    const [learned, model, liked] = await Promise.all([loadCharacterSkills(client, who.id, overrides), loadSelfModel(client, who.id).catch(() => null), listPreferences(client, who.id).catch(() => [])]);
    const off = new Set([...overrides].filter(([, s]) => s === "suppressed" || s === "archived").map(([id]) => id));
    setSelf(aggregateIdentity({ character_id: who.id, character_name: who.name, self_model: model, skills: learned, disabled_skill_ids: off }));
    setSkills(sortSkills(learned));
    setPrefs(liked.filter((p) => p.state !== "dismissed" && p.interpretation_level !== "observation"));
  }, [app.clientRef, who.id, who.name]);
  useEffect(() => {
    if (!inspector.formationRunning && !inspector.isSelfModelRegenerating) void load();
  }, [inspector.formationRunning, inspector.isSelfModelRegenerating, load]);

  const traits = self?.core_traits ?? [];
  const settled = new Set(traits.map((x) => x.skill_id));
  const forming = skills.filter((s) => !settled.has(s.skill_id) && s.state !== "archived");
  const maybe = prefs.filter((p) => p.state !== "active");
  const sure = prefs.filter((p) => p.state === "active");
  const act = (job: unknown) => void Promise.resolve(job).then(load);
  const edit = async (p: InspectorPreference) => {
    const text = await ask.text({ title: t("bond.editTitle"), action: t("lore.save"), value: p.statement });
    if (text?.trim()) act(inspector.onPreferenceEdit(p, text));
  };

  return (
    <>
      <div>
        <NameTag color={color}>{t("bond.self", { name: who.name })}</NameTag>
        <div className="c-box">
          <p className="h-self">{self?.self_model?.body ?? t("bond.noSelf", { name: who.name })}</p>
          <div className="c-between">
            <span className="c-hint">{self?.self_model && t("bond.written", { date: shortDate(self.self_model.header.generated_at) })}</span>
            {playing && traits.length > 0 && (
              <button type="button" className="c-link" disabled={inspector.isSelfModelRegenerating} onClick={() => void inspector.onRegenerateSelfModel()}>
                {t(inspector.isSelfModelRegenerating ? "bond.writing" : "bond.rewrite")}
              </button>
            )}
          </div>
        </div>
      </div>

      <div>
        <h2 className="c-h2">{t("bond.traits")}</h2>
        <p className="c-hint">{t("bond.traitsHint")}</p>
        {traits.length === 0 && <p className="c-sub h-empty">{t("bond.noTraits")}</p>}
        <ul className="c-list">
          {traits.map((x) => (
            <Trait key={x.skill_id} trait={x} onToggle={() => { (x.active_in_prompt ? inspector.onDisableCoreTrait : inspector.onEnableCoreTrait)(x.skill_id); void load(); }} />
          ))}
        </ul>
        {forming.length > 0 && (
          <details className="h-more">
            <summary>{t("bond.forming", { count: forming.length })}</summary>
            <ul className="c-list">
              {forming.map((s) => (
                <li key={s.skill_id} className="h-row">
                  <div>
                    <p className={s.state === "suppressed" ? "off" : undefined}>{s.body}</p>
                    <span className="c-hint">{s.uses === 0 ? t("bond.unused") : t("bond.uses", { uses: s.uses, good: s.successes })}</span>
                  </div>
                  <div className="h-acts">
                    {s.state !== "active" && (
                      <button type="button" className="c-link" onClick={() => { inspector.onSkillApprove(s.skill_id); void load(); }}>
                        {t("bond.use")}
                      </button>
                    )}
                    {s.state === "active" && (
                      <button type="button" className="c-link" onClick={() => { inspector.onSkillDisable(s.skill_id); void load(); }}>
                        {t("bond.pause")}
                      </button>
                    )}
                    {s.manual && (
                      <button type="button" className="c-link" onClick={() => { inspector.onSkillClearOverride(s.skill_id); void load(); }}>
                        {t("bond.auto1")}
                      </button>
                    )}
                    <button type="button" className="c-link" onClick={() => { inspector.onSkillArchive(s.skill_id); void load(); }}>
                      {t("bond.drop")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {maybe.length > 0 && (
        <div>
          <h2 className="c-h2">{t("bond.maybe", { name: who.name })}</h2>
          <ul className="c-list">
            {maybe.map((p) => (
              <li key={p.rid} className="h-row">
                <div>
                  <p>{p.statement}</p>
                  <Why pref={p} />
                </div>
                <div className="h-acts">
                  <button type="button" className="c-link" onClick={() => act(inspector.onPreferenceKeep(p))}>{t("bond.yes")}</button>
                  <button type="button" className="c-link" onClick={() => void edit(p)}>{t("bond.edit")}</button>
                  <button type="button" className="c-link" onClick={() => act(inspector.onPreferenceDismiss(p))}>{t("bond.no")}</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="h-prefs">
        {(
          [
            ["likes", "#9AD65A", sure.filter((p) => p.sensitivity !== "limit" && p.polarity !== "negative")],
            ["dislikes", "#FF9E62", sure.filter((p) => p.sensitivity !== "limit" && p.polarity === "negative")],
            ["limits", "#C9A8FF", sure.filter((p) => p.sensitivity === "limit")],
          ] as const
        ).map(([k, hex, list]) => (
          <section key={k} className="c-sub" style={tagColor(hex)}>
            <h3>{t(`bond.${k}`)}</h3>
            {list.length === 0 ? (
              <p className="c-hint">{t("bond.nothing")}</p>
            ) : (
              <ul>
                {list.map((p) => (
                  <li key={p.rid}>
                    {p.statement}
                    <Why pref={p} />
                    <div className="h-acts">
                      <button type="button" className="c-link" onClick={() => void edit(p)}>{t("bond.edit")}</button>
                      <button type="button" className="c-link" onClick={() => act(inspector.onPreferenceDismiss(p))}>{t("bond.no")}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {playing && (
        <div className="c-between">
          <p className="c-hint c-grow">{inspector.preferenceStatus ?? t("bond.lookHint")}</p>
          <button type="button" className="c-btn sm" disabled={inspector.formationRunning} onClick={() => void inspector.onRunFormationNow()}>
            {t(inspector.formationRunning ? "bond.looking" : "bond.look")}
          </button>
        </div>
      )}

      <div>
        <label className="c-label" htmlFor="bond-notes">{t("bond.notes", { name: who.name })}</label>
        <textarea
          id="bond-notes"
          className="c-field"
          rows={3}
          value={notes}
          placeholder={t("bond.notesPh")}
          onChange={(e) => {
            setNotes(e.target.value);
            inspector.onIdentityNotesChange(who.id, e.target.value);
          }}
        />
        <p className="c-hint">{t("bond.notesHint")}</p>
      </div>

      <div>
        <SetRow title={t("bond.auto")} hint={t("bond.autoHint")}>
          <Switch label={t("bond.auto")} checked={settings.auto_keep_ordinary} onChange={(v) => inspector.onCharacterPrefSettingsChange(who.id, { ...settings, auto_keep_ordinary: v })} />
        </SetRow>
        <SetRow title={t("bond.private")} hint={t("bond.privateHint")}>
          <Switch label={t("bond.private")} checked={settings.trust_private} onChange={(v) => inspector.onCharacterPrefSettingsChange(who.id, { ...settings, trust_private: v })} />
        </SetRow>
      </div>
    </>
  );
}

function Trait({ trait: x, onToggle }: { trait: InspectorCoreTrait; onToggle: () => void }) {
  const { t, shortDate } = useI18n();
  return (
    <li className="h-row">
      <div>
        <p className={x.active_in_prompt ? undefined : "off"}>{x.body || t("bond.noBody")}</p>
        <details>
          <summary className="c-hint">{t("bond.since", { count: x.evidence.distinct_sessions, date: shortDate(x.crystallized_at) })}</summary>
          <p className="c-hint">{x.verifier_reasoning}</p>
        </details>
      </div>
      <button type="button" className="c-link" onClick={onToggle}>
        {t(x.active_in_prompt ? "bond.pause" : "bond.resume")}
      </button>
    </li>
  );
}

function Why({ pref }: { pref: InspectorPreference }) {
  const { t } = useI18n();
  const seen = pref.evidence.filter((e) => e.text_excerpt);
  if (seen.length === 0) return null;
  return (
    <details>
      <summary className="c-hint">{t("bond.why", { count: pref.evidence.length })}</summary>
      {seen.slice(0, 5).map((e, i) => (
        <p key={i} className="c-hint">“{e.text_excerpt}”</p>
      ))}
    </details>
  );
}
