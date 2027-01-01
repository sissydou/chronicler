import { useI18n } from "../../lib/i18n";
// MCP server registration UI. Lives in the SettingsPanel. Lets users add,
// remove, enable/disable, test-connect, and refresh-catalog for external
// MCP servers — the substrate that lets characters call third-party
// tools (TTS, image gen, dice, web search, summarizers, anything MCP).
//
// v1 surfaces tool / resource / prompt catalogs in browse-only form.
// Tool calling in the chat loop lands in v0.4 (saga #54).

import { useEffect, useMemo, useState } from "react";
import type { McpServerRegistry } from "../../lib/mcp/registry";
import type {
  McpServerConfig,
  McpServerStatus,
  McpToolDescriptor,
} from "../../lib/mcp/types";

interface Props {
  registry: McpServerRegistry;
}

export function McpServersSection({ registry }: Props) {
  const { t: tr } = useI18n();
  // Re-render on registry changes (add / remove / status update).
  const [version, setVersion] = useState(0);
  useEffect(() => registry.subscribe(() => setVersion((v) => v + 1)), [registry]);
  void version; // makes the dep explicit for React's tracking
  const servers = useMemo(() => registry.list(), [registry, version]);

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<McpServerConfig>({
    id: "",
    name: "",
    url: "",
    transport: "streamable-http",
    enabled: true,
  });

  function resetDraft() {
    setDraft({
      id: "",
      name: "",
      url: "",
      transport: "streamable-http",
      enabled: true,
    });
  }

  function commitDraft() {
    const id = draft.id.trim();
    if (!id || !/^[a-z0-9_-]+$/.test(id)) {
      alert(tr("mcp.idMustBeLowercaseAlphanumericA"));
      return;
    }
    if (!draft.name.trim()) {
      alert(tr("mcp.nameIsRequired"));
      return;
    }
    if (!draft.url.trim()) {
      alert(tr("mcp.urlIsRequired"));
      return;
    }
    if (registry.get(id)) {
      alert(tr("mcp.serverIdAlreadyExists", { id }));
      return;
    }
    registry.upsert(draft);
    setAdding(false);
    resetDraft();
  }

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-neutral-200">{tr("mcp.toolServers")}</h3>
          <p className="text-[11px] text-neutral-500 mt-0.5 leading-relaxed">
            {tr("mcp.registerMcpServersAsToolProviders")}
          </p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded border border-emerald-700/60 hover:border-emerald-600 px-2.5 py-1 text-[11px] text-emerald-300 hover:text-emerald-200"
          >
            {tr("mcp.addServer")}
          </button>
        )}
      </header>

      {adding && (
        <div className="rounded-md border border-neutral-700 bg-neutral-900 p-3 space-y-2 text-[12px]">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-neutral-400">id</span>
              <input
                className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1 font-mono text-[11px]"
                value={draft.id}
                onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                placeholder="dice, tts-elevenlabs, …"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-neutral-400">{tr("editor.name")}</span>
              <input
                className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={tr("mcp.diceRoller")}
              />
            </label>
          </div>
          <label className="block space-y-0.5">
            <span className="text-neutral-400">url</span>
            <input
              className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1 font-mono text-[11px]"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              placeholder={tr("mcp.httpLocalhost8765McpOrApi")}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-neutral-400">{tr("mcp.transport")}</span>
              <select
                className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1"
                value={draft.transport}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    transport: e.target.value as McpServerConfig["transport"],
                  })
                }
              >
                <option value="streamable-http">streamable-http</option>
                <option value="sse">sse</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-neutral-400">{tr("mcp.authTokenOptional")}</span>
              <input
                type="password"
                className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1 font-mono text-[11px]"
                value={draft.authToken ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, authToken: e.target.value || undefined })
                }
                placeholder={tr("mcp.bearerToken")}
              />
            </label>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={commitDraft}
              className="rounded bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 text-[11px]"
            >
              {tr("sceneHud.save")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                resetDraft();
              }}
              className="rounded border border-neutral-700 hover:border-neutral-500 px-3 py-1 text-[11px] text-neutral-300"
            >
              {tr("sceneHud.cancel")}
            </button>
          </div>
        </div>
      )}

      {servers.length === 0 && !adding && (
        <p className="text-[11px] text-neutral-600 italic px-2 py-3">
          {tr("mcp.noToolServersRegisteredYet")}
        </p>
      )}

      <div className="space-y-2">
        {servers.map((s) => (
          <McpServerCard key={s.id} server={s} registry={registry} />
        ))}
      </div>
    </section>
  );
}

interface CardProps {
  server: McpServerConfig;
  registry: McpServerRegistry;
}

function McpServerCard({ server, registry }: CardProps) {
  const { t: tr } = useI18n();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const status: McpServerStatus = registry.getStatus(server.id);
  const catalog = registry.getCatalog(server.id);

  async function onTest() {
    setBusy(true);
    setFeedback(null);
    try {
      const r = await registry.testConnection(server.id);
      setFeedback(r.ok ? tr("mcp.connectionOk") : `✗ ${r.error}`);
    } finally {
      setBusy(false);
    }
  }

  async function onRefresh() {
    setBusy(true);
    setFeedback(null);
    try {
      await registry.initialize(server.id);
      setFeedback(tr("mcp.catalogRefreshed"));
    } catch (e) {
      setFeedback(`✗ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function onToggle() {
    registry.upsert({ ...server, enabled: !server.enabled });
  }

  function onRemove() {
    if (!confirm(tr("mcp.removeMcpServer", { name: server.name }))) return;
    registry.remove(server.id);
  }

  const stateChip =
    status.state === "ready"
      ? "bg-emerald-700/60 text-emerald-100"
      : status.state === "connecting"
        ? "bg-amber-700/60 text-amber-100"
        : status.state === "error"
          ? "bg-rose-700/70 text-rose-100"
          : "bg-neutral-700 text-neutral-300";

  return (
    <div className="rounded-md border border-neutral-800 bg-neutral-900/50 p-3 text-[12px]">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-neutral-100 truncate">{server.name}</span>
          <span className="text-[10px] font-mono text-neutral-500 truncate">
            {server.id}
          </span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${stateChip}`}>
            {status.state}
          </span>
          {!server.enabled && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500">
              {tr("mcp.disabled")}
            </span>
          )}
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onToggle}
            className="rounded border border-neutral-700 hover:border-neutral-500 px-2 py-0.5 text-[10px] text-neutral-300"
          >
            {server.enabled ? tr("identity.disable") : tr("identity.enable")}
          </button>
          <button
            type="button"
            onClick={onTest}
            disabled={busy}
            className="rounded border border-neutral-700 hover:border-neutral-500 px-2 py-0.5 text-[10px] text-neutral-300 disabled:opacity-50"
          >
            {tr("mcp.test")}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={busy || !server.enabled}
            className="rounded border border-emerald-700/60 hover:border-emerald-600 px-2 py-0.5 text-[10px] text-emerald-300 disabled:opacity-50"
          >
            {tr("browseModal.refresh")}
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="rounded border border-rose-800/60 hover:border-rose-700 px-2 py-0.5 text-[10px] text-rose-300"
          >
            {tr("common.remove")}
          </button>
        </div>
      </header>

      <p className="text-[10px] font-mono text-neutral-500 mt-1 truncate">
        {server.transport} · {server.url}
      </p>

      {feedback && (
        <p className="text-[11px] mt-2 text-neutral-300">{feedback}</p>
      )}
      {status.lastError && !feedback && (
        <p className="text-[11px] mt-2 text-rose-300">{status.lastError}</p>
      )}

      {catalog && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
          <CatalogSection
            label={tr("mcp.tools")}
            count={catalog.tools.length}
            items={catalog.tools.map((t) => ({
              label: t.name,
              hint: t.description,
            }))}
          />
          <CatalogSection
            label={tr("mcp.resources")}
            count={catalog.resources.length}
            items={catalog.resources.map((r) => ({
              label: r.name ?? r.uri,
              hint: r.description ?? r.uri,
            }))}
          />
          <CatalogSection
            label={tr("mcp.prompts")}
            count={catalog.prompts.length}
            items={catalog.prompts.map((p) => ({
              label: p.name,
              hint: p.description,
            }))}
          />
        </div>
      )}
    </div>
  );
}

interface CatalogSectionProps {
  label: string;
  count: number;
  items: Array<{ label: string; hint?: string }>;
}

function CatalogSection({ label, count, items }: CatalogSectionProps) {
  const { t: tr } = useI18n();
  return (
    <div className="rounded border border-neutral-800 bg-neutral-950/50 p-2">
      <p className="text-[9px] uppercase tracking-wider text-neutral-500 mb-1">
        {label} · {count}
      </p>
      {items.length === 0 ? (
        <p className="text-[10px] text-neutral-600 italic">{tr("mcp.none")}</p>
      ) : (
        <ul className="space-y-0.5">
          {items.slice(0, 6).map((it, i) => (
            <li key={i} className="text-neutral-300 truncate" title={it.hint ?? ""}>
              <code className="text-emerald-400 font-mono text-[10px]">
                {it.label}
              </code>
            </li>
          ))}
          {items.length > 6 && (
            <li className="text-[10px] text-neutral-600">
              {tr("mcp.separator")} {items.length - 6} {tr("mcp.more")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// Re-exported for tests; lets tests poke at the catalog shape without
// instantiating the full component tree.
export type { McpToolDescriptor };
