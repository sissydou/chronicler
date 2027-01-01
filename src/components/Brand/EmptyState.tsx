import { Mark } from "./Logo";
import { DEMOS, DEMO_ORDER, type DemoKey } from "../../lib/cards/demos";
import { useI18n } from "../../lib/i18n";

interface Props {
  onImport: () => void;
  onDemo: (key: DemoKey) => void;
  onOpenSettings: () => void;
  hasPriorSessions: boolean;
}

const categoryDot: Record<string, string> = {
  romance: "bg-rose-500",
  companion: "bg-emerald-500",
  fiction: "bg-violet-500",
  ttrpg: "bg-amber-500",
  fandom_ip: "bg-sky-500",
  practice: "bg-teal-500",
};

export function EmptyState({
  onImport,
  onDemo,
  onOpenSettings,
  hasPriorSessions,
}: Props) {
  const { t, localize } = useI18n();

  return (
    <div className="h-full overflow-y-auto bg-neutral-900/55 backdrop-blur-sm">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-10 sm:py-14">
        <div className="text-center">
          <div className="flex justify-center mb-5">
            <div className="p-2 rounded-2xl bg-neutral-950/60 border border-neutral-800/80 shadow-xl shadow-black/25">
              <Mark size={60} />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-neutral-100 tracking-tight">
            Chronicler
          </h1>
          <p className="text-sm text-neutral-400 mt-2 leading-relaxed max-w-md mx-auto">
            {t("empty.tagline")}
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={onImport}
              className="rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-white px-5 py-2.5 text-sm font-medium shadow-lg shadow-black/25"
            >
              {t("empty.importCard")}
            </button>
          </div>
        </div>

        <div className="mt-10">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-semibold mb-3.5 text-center">
            {t("empty.tryDemo")}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DEMO_ORDER.filter((k) => k !== "mei").map((k) => {
              const d = DEMOS[k];
              return (
                <button
                  type="button"
                  key={k}
                  onClick={() => onDemo(k)}
                  className="group text-left rounded-xl border border-neutral-800/90 bg-neutral-950/75 hover:border-emerald-500/50 hover:bg-neutral-900/90 transition-all p-3.5 shadow-sm hover:shadow-md hover:shadow-black/20"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${categoryDot[d.category] ?? "bg-neutral-500"}`}
                      aria-hidden
                    />
                    <span className="text-sm font-semibold text-neutral-100 group-hover:text-emerald-200 transition-colors">
                      {d.label}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-mono ml-auto px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800">
                      {localize(`preset.${d.recommended_preset}.label`, d.recommended_preset.replace("_", " "))}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    {localize(`demo.${d.key}.subtitle`, d.subtitle)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {hasPriorSessions && (
          <p className="text-[11px] text-neutral-500 mt-6 text-center">
            {t("empty.resume")}
          </p>
        )}

        <div className="mt-10 pt-6 border-t border-neutral-800/80 text-[11px] text-neutral-500 space-y-1.5 max-w-md mx-auto text-center">
          <p>
            {t("empty.firstTime")}{" "}
            <button
              type="button"
              onClick={onOpenSettings}
              className="underline text-neutral-300 hover:text-emerald-300"
            >
              {t("empty.addProvider")}
            </button>{" "}
            {t("empty.providerHint")}
          </p>
          <p className="text-neutral-500/80">
            {t("empty.privacy")}
          </p>
        </div>
      </div>
    </div>
  );
}
