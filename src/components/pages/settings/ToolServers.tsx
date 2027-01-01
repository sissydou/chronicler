import { useEffect, useReducer, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import type { McpServerRegistry } from "../../../lib/mcp/registry";
import type { McpServerConfig } from "../../../lib/mcp/types";
import { useAsk } from "../../ui/Dialog";
import { Icon } from "../../ui/icons";
import { SetRow, Switch } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { Field } from "./parts";

const BLANK: McpServerConfig = { id: "", name: "", url: "", transport: "streamable-http", enabled: true };

/** Servers that give characters tools: dice, speech, search. Saved at once, not
 *  with the rest of the settings, because they are kept apart from them. */
export function ToolServers({ registry }: { registry: McpServerRegistry }) {
  const { t } = useI18n();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => registry.subscribe(redraw), [registry]);
  const [draft, setDraft] = useState<McpServerConfig | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const servers = registry.list();
  const change = (o: Partial<McpServerConfig>) => {
    setDraft((d) => d && { ...d, ...o });
    setWrong(null);
  };
  const add = () => {
    if (!draft) return;
    const id = draft.id.trim();
    if (!draft.name.trim()) return setWrong(t("mcp.nameIsRequired"));
    if (!draft.url.trim()) return setWrong(t("mcp.urlIsRequired"));
    if (!/^[a-z0-9_-]+$/.test(id)) return setWrong(t("mcp.idMustBeLowercaseAlphanumericA"));
    if (registry.get(id)) return setWrong(t("mcp.serverIdAlreadyExists", { id }));
    registry.upsert({ ...draft, id, name: draft.name.trim(), url: draft.url.trim() });
    setDraft(null);
  };
  return (
    <>
      <SetRow title={t("mcp.toolServers")} hint={t(servers.length ? "set.toolsB" : "set.toolsNone")}>
        {!draft && (
          <button type="button" className="c-btn sm" onClick={() => setDraft(BLANK)}>
            <Icon name="plus" size={18} />
            {t("set.addServer")}
          </button>
        )}
      </SetRow>
      {draft && (
        <form
          className="c-sub t-open"
          style={{ marginBottom: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <div className="t-fields">
            <Field label={t("char.name")} value={draft.name} placeholder={t("mcp.diceRoller")} onChange={(name) => change({ name })} />
            <Field label={t("set.serverId")} value={draft.id} placeholder="dice" onChange={(id) => change({ id })} hint={t("set.serverIdB")} />
            <Field label={t("set.address")} mode="url" value={draft.url} placeholder="http://localhost:8765/mcp" onChange={(url) => change({ url })} />
            <Field label={t("set.token")} type="password" auto="new-password" value={draft.authToken ?? ""} onChange={(v) => change({ authToken: v || undefined })} />
            <div className="t-field">
              <span className="c-label">{t("set.transport")}</span>
              <Menu label={t("set.transport")} bare width="100%" value={draft.transport} onChange={(transport) => change({ transport })} options={[{ value: "streamable-http", label: "streamable-http" }, { value: "sse", label: "sse" }]} />
            </div>
          </div>
          {wrong && <p className="c-hint c-danger" role="alert">{wrong}</p>}
          <div className="c-row" style={{ marginTop: 16 }}>
            <button type="submit" className="c-btn sm solid">{t("set.addServerYes")}</button>
            <button type="button" className="c-link" onClick={() => setDraft(null)}>{t("common.cancel")}</button>
          </div>
        </form>
      )}
      {servers.map((s) => (
        <Server key={s.id} server={s} registry={registry} />
      ))}
    </>
  );
}

function Server({ server, registry }: { server: McpServerConfig; registry: McpServerRegistry }) {
  const { t } = useI18n();
  const ask = useAsk();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const status = registry.getStatus(server.id);
  const found = registry.getCatalog(server.id);
  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setSaid(null);
    try {
      setSaid(await job());
    } catch (e) {
      setSaid(t("set.failed", { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  };
  const state = !server.enabled ? t("set.server.off") : status.state === "ready" ? t("set.server.ready", { count: found?.tools.length ?? 0 }) : status.state === "connecting" ? t("set.server.connecting") : status.state === "error" ? t("set.failed", { error: status.lastError ?? "" }) : t("set.server.idle");
  return (
    <section className="c-sub t-prov" aria-label={server.name}>
      <div className="c-between" style={{ flexWrap: "nowrap" }}>
        <div className="c-grow">
          <h4 className="c-h3">{server.name}</h4>
          <p className="c-hint" role="status" style={{ overflowWrap: "anywhere" }}>{said ?? state}</p>
          <p className="c-hint" style={{ overflowWrap: "anywhere" }}>{server.url}</p>
        </div>
        <Switch label={t("set.server.use", { name: server.name })} checked={server.enabled} onChange={(enabled) => registry.upsert({ ...server, enabled })} />
      </div>
      {found && found.tools.length + found.resources.length + found.prompts.length > 0 && (
        <details className="t-fold">
          <summary>{t("set.server.has")}</summary>
          {(["tools", "resources", "prompts"] as const).map((kind) => {
            const items: { name?: string; uri?: string; description?: string }[] = found[kind];
            return (
              items.length > 0 && (
                <div key={kind}>
                  <h5 className="c-label" style={{ marginTop: 10 }}>{t(`mcp.${kind}`)}</h5>
                  <ul className="c-list">
                    {items.map((x, i) => (
                      <li key={i} style={{ padding: "8px 0" }}>
                        <b>{x.name ?? x.uri}</b>
                        {(x.description ?? x.uri) && <p className="c-hint">{x.description ?? x.uri}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })}
        </details>
      )}
      <div className="c-row">
        <button
          type="button"
          className="c-link"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const r = await registry.testConnection(server.id);
              return r.ok ? t("set.server.ok") : t("set.failed", { error: r.error ?? "" });
            })
          }
        >
          {t("set.test")}
        </button>
        {server.enabled && (
          <button
            type="button"
            className="c-link"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const c = await registry.initialize(server.id);
                return t("set.server.ready", { count: c.tools.length });
              })
            }
          >
            {t("set.server.refresh")}
          </button>
        )}
        <button
          type="button"
          className="c-link c-danger"
          style={{ marginLeft: "auto" }}
          onClick={() => void ask.confirm({ title: t("set.server.removeAsk", { name: server.name }), body: t("set.server.removeB"), action: t("common.remove"), danger: true }).then((yes) => yes && registry.remove(server.id))}
        >
          {t("common.remove")}
        </button>
      </div>
    </section>
  );
}
