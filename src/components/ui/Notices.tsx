import { useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { needsProvider } from "../../lib/config";
import { fetchServerVersion, isUpdateAvailable } from "../../lib/ui/update-check";
import { troubleSince, useSyncStatus } from "../../lib/ui/use-sync";
import { useApp } from "../pages/app-context";
import { Icon } from "./icons";
import { To } from "./kit";

const RECHECK_MS = 5 * 60_000;

/** True when the server is newer than the page that is open. It never reloads
 *  by itself: that could lose a message being typed. */
function useNewerServer(): boolean {
  const [server, setServer] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => void fetchServerVersion().then((v) => alive && v && setServer(v));
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, RECHECK_MS);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
  return isUpdateAvailable(__APP_VERSION__, server);
}

/** How many changes have not reached the server, once it has been out of reach
 *  for a while. A short gap is nobody's business. */
function useUnsaved(): number | null {
  const sync = useSyncStatus();
  const [since, setSince] = useState<number | null>(null);
  const [late, setLate] = useState(false);
  const state = sync?.state;
  useEffect(() => setSince((s) => troubleSince(s, state, Date.now())), [state]);
  useEffect(() => {
    if (since === null) return setLate(false);
    const timer = window.setTimeout(() => setLate(true), 8000);
    return () => window.clearTimeout(timer);
  }, [since]);
  return late && sync && sync.pending > 0 ? sync.pending : null;
}

/** What the player should know, whatever page they are on. `quiet` leaves the
 *  error out, for pages that show it where it happened; `settingUp` leaves out
 *  that there is no model, while the player is busy connecting one. */
export function Notices({ quiet, settingUp }: { quiet?: boolean; settingUp?: boolean }) {
  const { t } = useI18n();
  const app = useApp();
  const newer = useNewerServer();
  const unsaved = useUnsaved();
  return (
    <div className="n-stack">
      {newer && (
        <div role="alert" className="n-bar">
          <Icon name="redo" size={22} />
          <p>
            <b>{t("notice.updated")}</b> {t("notice.updatedHint")}
          </p>
          <button type="button" className="c-link" onClick={() => window.location.reload()}>
            {t("notice.reload")}
          </button>
        </div>
      )}
      {needsProvider(app.config) && !settingUp && (
        <div role="alert" className="n-bar hot">
          <Icon name="warn" size={22} />
          <p>
            <b>{t("notice.mute")}</b> {t("notice.muteHint")}
          </p>
          <To to={{ view: "settings", tab: "models" }} className="c-link">
            {t("notice.connect")}
          </To>
        </div>
      )}
      {unsaved !== null && (
        <div role="status" className="n-bar">
          <Icon name="warn" size={22} />
          <p>{t("notice.unsaved", { count: unsaved })}</p>
          <To to={{ view: "settings", tab: "memory" }} className="c-link">
            {t("notice.look")}
          </To>
        </div>
      )}
      {app.errorMsg && !quiet && (
        <div role="alert" className="n-bar dark">
          <Icon name="warn" size={22} />
          <p>{app.errorMsg}</p>
          <button type="button" className="c-link" onClick={() => app.setErrorMsg(null)}>
            {t("notice.gotIt")}
          </button>
        </div>
      )}
      {app.busyAction && (
        <div role="status" className="n-bar">
          <span className="n-busy" aria-hidden="true"><i /></span>
          <p>{app.busyAction}</p>
        </div>
      )}
      {app.presetToast && (
        <div role="status" className="n-toast">
          <Icon name="check" size={18} />
          {app.presetToast}
        </div>
      )}
    </div>
  );
}
