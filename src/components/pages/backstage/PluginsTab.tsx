import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useI18n } from "../../../lib/i18n";
import type { GrimoireManifest } from "../../../lib/grimoire/types";
import { useAsk } from "../../ui/Dialog";
import { useApp } from "../app-context";

/** One plugin installed on the server. */
interface Installed {
  id: string;
  manifest: Pick<GrimoireManifest, "id" | "name" | "version" | "description" | "permissions" | "contributes">;
  error?: string;
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function PluginsTab() {
  const { t, localize } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const host = app.grimoireHostRef.current;
  const [added, setAdded] = useState<Installed[] | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/grimoire/plugins", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setAdded(((await res.json()) as { plugins: Installed[] }).plugins);
    } catch (e) {
      setAdded(null);
      setSaid(t("back.plugins.noServer", { error: why(e) }));
    }
  }, [t]);
  useEffect(() => void refresh(), [refresh]);

  const post = async (path: string, body?: unknown) => {
    const res = await fetch(path, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
    if (!res.ok || !json.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
    return json;
  };
  const install = async (e: FormEvent) => {
    e.preventDefault();
    const gitUrl = url.trim();
    if (!gitUrl) return setSaid(t("back.plugins.needUrl"));
    if (!(await ask.confirm({ title: t("back.plugins.installAsk"), body: t("back.plugins.installB", { url: gitUrl }), action: t("back.plugins.install") }))) return;
    setBusy(true);
    setSaid(t("back.plugins.installing"));
    try {
      const { id } = await post("/api/grimoire/install", { gitUrl });
      setUrl("");
      await refresh();
      setSaid(t("back.plugins.installed", { id: id ?? "" }));
    } catch (err) {
      setSaid(t("back.plugins.installFailed", { error: why(err) }));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (p: Installed) => {
    if (!(await ask.confirm({ title: t("back.plugins.removeAsk", { name: p.manifest.name }), body: t("back.plugins.removeB"), action: t("back.plugins.remove"), danger: true }))) return;
    try {
      await post(`/api/grimoire/uninstall/${encodeURIComponent(p.id)}`);
      await refresh();
      setSaid(t("back.plugins.removed", { name: p.manifest.name }));
    } catch (err) {
      setSaid(t("back.plugins.removeFailed", { error: why(err) }));
    }
  };

  const ids = new Set((added ?? []).map((p) => p.id));
  const builtIn: Installed[] = (host?.list() ?? []).filter((p) => !ids.has(p.manifest.id)).map((p) => ({ id: p.manifest.id, manifest: p.manifest }));
  const panels = host?.slots.get("inspector:tab") ?? [];

  const card = (p: Installed, own: boolean) => {
    const { manifest: m } = p;
    const may = m.permissions ?? {};
    const tags: [string, boolean][] = [
      may.network?.length ? [t("back.plugins.net", { hosts: may.network.map((h) => (h === "*" ? t("back.plugins.anyHost") : h)).join(t("scene.join")) }), true] : [t("back.plugins.netNone"), false],
      ...(may.llm ? [[t("back.plugins.llm"), true] as [string, boolean]] : []),
      ...(may.memory ? [[t(/write/.test(String(may.memory)) ? "back.plugins.memoryWrite" : "back.plugins.memoryRead"), true] as [string, boolean]] : []),
      ...(may.filesystem && may.filesystem !== "plugin-data-only" ? [[t("back.plugins.files"), true] as [string, boolean]] : []),
    ];
    const panel = panels.find((x) => x.pluginId === p.id);
    const Panel = panel?.component;
    return (
      <li key={p.id} className="c-sub b-plugin">
        <div className="c-between">
          <h3>{localize(`plugin.${p.id}.name`, m.name)}</h3>
          <small>{m.version}</small>
        </div>
        {m.description && <p>{localize(`plugin.${p.id}.about`, m.description)}</p>}
        {!!m.contributes?.commands?.length && <p className="c-hint">{t("back.plugins.commands", { list: m.contributes.commands.map((c) => `/${c}`).join(" ") })}</p>}
        {p.error && <p className="c-note">{t("back.plugins.broken", { error: p.error })}</p>}
        <div className="c-row b-may">
          {tags.map(([label, care]) => (
            <span key={label} className={care ? "care" : ""}>
              {label}
            </span>
          ))}
          {own && (
            <button type="button" className="c-link c-danger" onClick={() => void remove(p)}>
              {t("back.plugins.remove")}
            </button>
          )}
        </div>
        {Panel && (
          <details className="t-fold">
            <summary>{t("back.plugins.panel")}</summary>
            <div className="c-old">
              <Panel pluginId={p.id} characterId={app.characters[0]?.id ?? null} />
            </div>
          </details>
        )}
      </li>
    );
  };

  return (
    <>
      <p className="b-lead">{t("back.plugins.lead")}</p>
      <form className="c-row" onSubmit={(e) => void install(e)}>
        <input className="c-field c-grow" aria-label={t("back.plugins.url")} placeholder={t("back.plugins.url")} inputMode="url" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} style={{ flexBasis: 240 }} />
        <button type="submit" className="c-btn solid" disabled={busy}>
          {t("back.plugins.install")}
        </button>
      </form>
      <p className="c-hint" role="status" style={{ marginTop: 8, overflowWrap: "anywhere" }}>
        {said}
      </p>
      {added && <h3 className="c-h2" style={{ margin: "20px 0 10px" }}>{t("back.plugins.mine")}</h3>}
      {added?.length === 0 && <p className="c-sub j-empty">{t("back.plugins.none")}</p>}
      {!!added?.length && <ul className="b-plugins">{added.map((p) => card(p, true))}</ul>}
      {builtIn.length > 0 && (
        <>
          <h3 className="c-h2" style={{ margin: "26px 0 10px" }}>{t("back.plugins.builtIn")}</h3>
          <ul className="b-plugins">{builtIn.map((p) => card(p, false))}</ul>
        </>
      )}
    </>
  );
}
