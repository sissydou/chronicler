import { useI18n, type MessageKey } from "../../lib/i18n";
import { Dialog } from "./Dialog";

const KEYS: [MessageKey, string][] = [
  ["keys.send", "Enter"],
  ["keys.line", "Shift + Enter"],
  ["keys.turn", "→  ←"],
  ["keys.stop", "Esc"],
  ["keys.focus", "Ctrl + K"],
  ["keys.find", "Ctrl + F"],
  ["keys.redo", "Ctrl + G"],
  ["keys.save", "Ctrl + Enter"],
  ["keys.help", "?"],
];

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog title={t("keys.title")} onClose={onClose}>
      <dl className="k-list">
        {KEYS.map(([what, key]) => (
          <div key={what}>
            <dt>{t(what)}</dt>
            <dd>
              <kbd>{key}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <div className="c-dialog-foot">
        <button type="button" className="c-btn sm solid" autoFocus onClick={onClose}>
          {t("common.close")}
        </button>
      </div>
    </Dialog>
  );
}
