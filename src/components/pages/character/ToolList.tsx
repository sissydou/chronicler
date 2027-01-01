import { useEffect, useReducer, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { loadCharacterGating, saveCharacterGating, setTools, type CharacterGating } from "../../../lib/mcp/character-gating";
import { loadCharacterResourceOptIn, qualifyResourceUri, saveCharacterResourceOptIn } from "../../../lib/mcp/resource-opt-in";
import { Switch, To } from "../../ui/kit";
import { useApp } from "../app-context";

/** Which tools and reference material of the connected servers this character
 *  may use. */
export function ToolList({ characterId, name }: { characterId: string; name: string }) {
  const { t } = useI18n();
  const registry = useApp().mcpRegistryRef.current;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => registry?.subscribe(redraw), [registry]);
  const [gating, setGating] = useState(() => loadCharacterGating(characterId));
  const [read, setRead] = useState(() => loadCharacterResourceOptIn(characterId).enabledResources);

  const servers = (registry?.list() ?? []).flatMap((s) => {
    const c = s.enabled && registry ? registry.getCatalog(s.id) : undefined;
    return c ? [{ id: s.id, name: s.name, tools: c.tools, resources: c.resources }] : [];
  });
  const all = servers.flatMap((s) => s.tools.map((x) => `${s.id}__${x.name}`));
  const save = (g: CharacterGating) => {
    setGating(g);
    saveCharacterGating(characterId, g);
  };
  const on = (tool: string) => !gating.configured || gating.allowedTools.includes(tool);

  return (
    <div>
      <div className="c-between">
        <h2 className="c-label" style={{ margin: 0 }}>{t("tools.title")}</h2>
        {gating.configured && (
          <button type="button" className="c-link" onClick={() => save({ configured: false, allowedTools: [] })}>
            {t("tools.reset")}
          </button>
        )}
      </div>
      {servers.length === 0 ? (
        <p className="c-hint">
          {t("tools.none")} <To to={{ view: "settings", tab: "advanced" }}>{t("tools.add")}</To>
        </p>
      ) : (
        <p className="c-hint">{t(gating.configured ? "tools.chosen" : "tools.all", { name })}</p>
      )}
      {servers.map((s) => {
        const mine = s.tools.map((x) => `${s.id}__${x.name}`);
        return (
          <details key={s.id} className="c-sub h-server">
            <summary>
              <b>{s.name}</b>
              <span>{t("tools.count", { on: mine.filter(on).length, all: mine.length })}</span>
            </summary>
            {mine.length > 1 && (
              <div className="c-row">
                <button type="button" className="c-link" onClick={() => save(setTools(gating, all, mine, true))}>
                  {t("tools.allOn")}
                </button>
                <button type="button" className="c-link" onClick={() => save(setTools(gating, all, mine, false))}>
                  {t("tools.allOff")}
                </button>
              </div>
            )}
            {s.tools.map((x) => (
              <div key={x.name} className="c-set">
                <div>
                  <h3 className="c-h3">{x.name}</h3>
                  {x.description && <p className="c-hint">{x.description}</p>}
                </div>
                <Switch label={x.name} checked={on(`${s.id}__${x.name}`)} onChange={(v) => save(setTools(gating, all, [`${s.id}__${x.name}`], v))} />
              </div>
            ))}
            {s.resources.length > 0 && <h3 className="c-label" style={{ marginTop: 14 }}>{t("tools.material")}</h3>}
            {s.resources.map((r) => {
              const id = qualifyResourceUri(s.id, r.uri);
              return (
                <div key={r.uri} className="c-set">
                  <div>
                    <h3 className="c-h3">{r.name ?? r.uri}</h3>
                    {r.description && <p className="c-hint">{r.description}</p>}
                  </div>
                  <Switch
                    label={r.name ?? r.uri}
                    checked={read.includes(id)}
                    onChange={(v) => {
                      const next = v ? [...read, id] : read.filter((x) => x !== id);
                      setRead(next);
                      saveCharacterResourceOptIn(characterId, { configured: true, enabledResources: next });
                    }}
                  />
                </div>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}
