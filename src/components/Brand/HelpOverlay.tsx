import { useI18n, type MessageKey } from "../../lib/i18n";

interface Props {
  onClose: () => void;
}

const SHORTCUTS: Array<[string, MessageKey]> = [
  ["⌘K / Ctrl+K", "help.focusChat"],
  ["⌘F / Ctrl+F", "help.search"],
  ["⌘G / Ctrl+G", "help.regenerate"],
  ["help.editShortcut", "help.saveEdit"],
  ["Esc", "help.closeModal"],
  ["Enter", "help.send"],
  ["help.hover", "help.messageToolbar"],
  ["‹ ›", "help.swipe"],
  ["?", "help.show"],
];

export function HelpOverlay({ onClose }: Props) {
  const { t } = useI18n();

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-neutral-900 border border-neutral-800 rounded-lg w-[520px] max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-3 border-b border-neutral-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-100">
            {t("help.title")}
          </h2>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-100 text-sm"
          >
            {t("common.close")}
          </button>
        </header>
        <div className="p-5">
          <dl className="space-y-2">
            {SHORTCUTS.map(([keys, desc]) => (
              <div
                key={keys}
                className="flex items-baseline justify-between gap-4 text-sm"
              >
                <dt>
                  <kbd className="font-mono text-[11px] bg-neutral-800 border border-neutral-700 text-neutral-200 px-1.5 py-0.5 rounded">
                    {keys === "help.editShortcut" || keys === "help.hover" ? t(keys) : keys}
                  </kbd>
                </dt>
                <dd className="text-neutral-400 text-right">{t(desc)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] text-neutral-500 mt-6 pt-3 border-t border-neutral-800">
            {t("help.inputHint")}
          </p>
        </div>
      </div>
    </div>
  );
}
