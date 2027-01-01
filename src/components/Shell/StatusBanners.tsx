import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import { UpdateBar } from "../Notices/UpdateBar";
import { NoModelBar } from "../Notices/NoModelBar";

interface StatusBannersProps {
  showNoModel: boolean;
  errorMsg: string | null;
  presetToast: string | null;
  busyAction: string | null;
  onOpenSettings: () => void;
  onDismissError: () => void;
  onDismissToast: () => void;
}

export const StatusBanners = memo(function StatusBanners({
  showNoModel,
  errorMsg,
  presetToast,
  busyAction,
  onOpenSettings,
  onDismissError,
  onDismissToast,
}: StatusBannersProps) {
  const { t: tr } = useI18n();

  return (
    <div className="relative z-10 flex flex-col">
      <UpdateBar />
      {showNoModel && <NoModelBar onOpenSettings={onOpenSettings} />}

      {errorMsg && (
        <div
          role="alert"
          className="chr-slide-down px-3 sm:px-5 py-2 bg-red-950/75 border-b border-red-800/70 text-red-100 text-xs flex items-start justify-between gap-4 backdrop-blur-sm"
        >
          <span className="font-mono leading-relaxed">{errorMsg}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 text-red-200 hover:text-white rounded px-1.5 py-0.5 hover:bg-red-900/50"
          >
            {tr("app.dismiss")}
          </button>
        </div>
      )}

      {presetToast && (
        <div
          role="status"
          className="chr-slide-down px-3 sm:px-5 py-1.5 bg-emerald-950/65 border-b border-emerald-800/60 text-emerald-100 text-[11px] flex items-center justify-between gap-4 backdrop-blur-sm"
        >
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-emerald-400"
            />
            {presetToast}
          </span>
          <button
            type="button"
            onClick={onDismissToast}
            aria-label={tr("app.dismiss")}
            className="text-emerald-300 hover:text-white text-xs px-1"
          >
            ×
          </button>
        </div>
      )}

      {busyAction && (
        <div
          role="status"
          className="chr-slide-down px-3 sm:px-5 py-1.5 bg-neutral-900/80 border-b border-neutral-800 text-neutral-200 text-[11px] flex items-center gap-2.5 backdrop-blur-sm"
        >
          <span
            className="inline-block w-3 h-3 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{busyAction}</span>
        </div>
      )}
    </div>
  );
});
