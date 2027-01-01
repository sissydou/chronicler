import { useEffect, useState } from "react";
import type { YantrikConfig } from "../../../lib/config";
import { useI18n } from "../../../lib/i18n";
import { getSyncEngine, syncAvailable } from "../../../lib/storage/sync";
import { useSyncStatus } from "../../../lib/ui/use-sync";
import { useAsk } from "../../ui/Dialog";
import { FileButton, SetRow } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { useApp } from "../app-context";
import { Field, type TabProps } from "./parts";

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function MemoryTab({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const store = cfg.yantrikdb;
  const mcp = store.mcp ?? { kind: "streamable-http" as const, url: "/api/mcp" };
  const change = (o: Partial<NonNullable<YantrikConfig["mcp"]>>) => set({ yantrikdb: { kind: "mcp", mcp: { ...mcp, ...o } } });
  const restore = async (file: File) => {
    if (await ask.confirm({ title: t("set.restoreAsk"), body: t("set.restoreBody"), action: t("set.restoreYes") })) await app.onImportBackup(file);
  };
  return (
    <>
      <SetRow title={t("set.store")} hint={t(store.kind === "mcp" ? "set.store.mcpB" : "set.store.memoryB")}>
        <Menu label={t("set.store")} roomy end width={230} value={store.kind} onChange={(kind) => set({ yantrikdb: kind === "mcp" ? { kind, mcp } : { ...store, kind } })} options={[{ value: "mcp", label: t("set.store.mcp"), hint: t("set.store.mcpH") }, { value: "memory", label: t("set.store.memory"), hint: t("set.store.memoryH") }]} />
      </SetRow>
      {store.kind === "mcp" && (
        <details className="t-fold" open={mcp.url !== "/api/mcp" || undefined}>
          <summary>{t("set.storeWhere")}</summary>
          <p className="c-hint">{t("set.storeWhereB")}</p>
          <div className="t-fields">
            <Field label={t("set.address")} mode="url" value={mcp.url} placeholder="/api/mcp" onChange={(url) => change({ url })} />
            <Field label={t("set.token")} type="password" auto="new-password" value={mcp.authToken ?? ""} onChange={(v) => change({ authToken: v || undefined })} />
            <div className="t-field">
              <span className="c-label">{t("set.transport")}</span>
              <Menu label={t("set.transport")} bare width="100%" value={mcp.kind} onChange={(kind) => change({ kind })} options={[{ value: "streamable-http", label: "streamable-http" }, { value: "sse", label: "sse" }]} />
            </div>
          </div>
        </details>
      )}
      <Stored />
      <SetRow title={t("set.backup")} hint={t("set.backupB")}>
        <div className="c-row" style={{ gap: 10 }}>
          <button type="button" className="c-btn sm" onClick={() => void app.onExportBackup()}>
            {t("settings.exportBackup")}
          </button>
          <FileButton accept=".json,application/json" className="c-btn sm" onFiles={([file]) => void restore(file)}>
            {t("settings.importBackup")}
          </FileButton>
        </div>
      </SetRow>
    </>
  );
}

/** Where the conversations are and whether they are safe. */
function Stored() {
  const { t, locale } = useI18n();
  const sync = useSyncStatus();
  const [info, setInfo] = useState<{ dir: string; keys: number; bytes: number; pictures?: { count: number; bytes: number } } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [a, b] = await Promise.all([fetch("/api/store/info"), fetch("/api/attachments")]);
      if (!a.ok) return;
      const pictures = b.ok ? await b.json() : null;
      setInfo({ ...(await a.json()), pictures: pictures ? { count: pictures.hashes.length, bytes: pictures.bytes } : undefined });
    } catch {
      // No server to ask.
    }
  };
  useEffect(() => {
    if (syncAvailable()) void load();
  }, [sync?.lastSyncAt]);

  if (!syncAvailable()) return <SetRow title={t("set.stored")} hint={t("set.storedHere")} />;
  const words =
    sync?.state === "syncing" ? t("set.syncing")
    : sync?.state === "offline" || sync?.state === "error" ? t("set.offline", { count: sync.pending })
    : sync && sync.pending > 0 ? t("set.pending", { count: sync.pending })
    : t("set.allSaved");
  return (
    <SetRow
      title={t("set.stored")}
      hint={
        <>
          <span role="status">{words}</span> {sync?.lastSyncAt && t("set.lastSync", { time: new Date(sync.lastSyncAt).toLocaleTimeString(locale) })}
          {sync && sync.notCached > 0 && <span className="t-line">{t("set.older", { count: sync.notCached })}</span>}
          {sync && sync.conflicts > 0 && <span className="t-line">{t("set.conflicts", { count: sync.conflicts })}</span>}
          {info && (
            <span className="t-line" style={{ overflowWrap: "anywhere" }}>
              {t("set.onServer", { size: size(info.bytes + (info.pictures?.bytes ?? 0)), dir: info.dir })}
            </span>
          )}
          <span className="t-line">{t("set.keysStay")}</span>
        </>
      }
    >
      <button
        type="button"
        className="c-btn sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await getSyncEngine()?.reconcile();
            await getSyncEngine()?.flush();
            await load();
          } finally {
            setBusy(false);
          }
        }}
      >
        {t(busy ? "set.syncing" : "set.syncNow")}
      </button>
    </SetRow>
  );
}
