import { useI18n } from "../../lib/i18n";
// Settings → Storage. Where your chats live and whether they are safe.

import { useEffect, useState } from "react";
import { getSyncEngine, syncAvailable, type SyncStatus } from "../../lib/storage/sync";

interface ServerInfo {
  dir: string;
  keys: number;
  bytes: number;
}

const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function useSyncStatus(): SyncStatus | null {
  const [s, setS] = useState<SyncStatus | null>(() => getSyncEngine()?.status() ?? null);
  useEffect(() => {
    const eng = getSyncEngine();
    if (!eng) return;
    setS(eng.status());
    return eng.onStatus(setS);
  }, []);
  return s;
}

export function StorageSection() {
  const { t: tr, locale } = useI18n();
  const status = useSyncStatus();
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [images, setImages] = useState<{ count: number; bytes: number } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(): Promise<void> {
    try {
      const [a, b] = await Promise.all([fetch("/api/store/info"), fetch("/api/attachments")]);
      if (a.ok) setInfo(await a.json());
      if (b.ok) {
        const j = await b.json();
        setImages({ count: j.hashes.length, bytes: j.bytes });
      }
    } catch {
      /* no server */
    }
  }
  useEffect(() => {
    if (syncAvailable()) void load();
  }, [status?.lastSyncAt]);

  return (
    <div>
      <h3 className="text-sm font-semibold text-neutral-200 mb-2">{tr("storageSection.storage")}</h3>
      <div className="border border-neutral-800 rounded-md p-3 bg-neutral-950 space-y-2">
        {!syncAvailable() ? (
          <p className="text-[12px] text-neutral-400 leading-relaxed">
            {tr("storageSection.yourChatsAreStoredOnlyIn")} <em>{tr("storageSection.exportBackup")}</em> {tr("storageSection.regularly")}
          </p>
        ) : (
          <>
            <p className="text-[12px] text-neutral-300 leading-relaxed">
              {tr("storageSection.chatsCharactersAndSceneStateAre")}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span className={status?.state === "offline" || status?.state === "error" ? "text-amber-300" : "text-emerald-300"}>
                {status?.state === "syncing"
                  ? tr("storageSection.saving")
                  : status?.state === "offline"
                  ? tr("storageSection.offlineChanges", { count: status.pending })
                  : status && status.pending > 0
                  ? tr("storageSection.pendingChanges", { count: status.pending })
                  : tr("storageSection.everythingIsSaved")}
              </span>
              {status?.lastSyncAt && <span className="text-neutral-500">{tr("storageSection.lastSync")} {new Date(status.lastSyncAt).toLocaleTimeString(locale)}</span>}
              {status && status.notCached > 0 && (
                <span className="text-neutral-500" title={tr("storageSection.olderChatsAreKeptOnThe")}>
                  {tr("storageSection.olderChats", { count: status.notCached })}
                </span>
              )}
              {status && status.conflicts > 0 && (
                <span className="text-amber-300" title={tr("storageSection.bothThisBrowserAndTheServer")}>
                  {tr("storageSection.resolvedConflicts", { count: status.conflicts })}
                </span>
              )}
            </div>
            {info && (
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                {tr("storageSection.onTheServer")} {info.keys} {tr("storageSection.items")} {mb(info.bytes)}
                {images ? tr("storageSection.images", { count: images.count, size: mb(images.bytes) }) : ""}{tr("storageSection.folder")}{" "}
                <code className="text-neutral-400">{info.dir}</code>
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await getSyncEngine()?.reconcile();
                await getSyncEngine()?.flush();
                await load();
                setBusy(false);
              }}
              className="rounded-md border border-neutral-700 hover:border-emerald-500/60 px-3 py-1 text-xs text-neutral-200 disabled:opacity-50"
            >
              {busy ? tr("storageSection.syncing") : tr("storageSection.syncNow")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
