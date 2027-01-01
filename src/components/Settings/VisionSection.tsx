import { useI18n } from "../../lib/i18n";
// Settings → Vision. Which model reads images the player shares.
//
// Chosen from the same provider list as everything else, so a strong text-only
// chat model can be paired with a small vision model (or the chat model can
// serve as its own eyes if it can read images). Nothing is sent anywhere
// unless a vision provider resolves AND the player attaches an image.

import { useState } from "react";
import { providerForRole, type ChroniclerConfig, type ProviderConfigEntry } from "../../lib/config";
import { proxyPostJson } from "../../lib/providers";
import { clearImages } from "../../lib/vision/attachments";
import { detectVision } from "../../lib/vision/capability";

export function VisionSection({
  value,
  onChange,
}: {
  value: ChroniclerConfig;
  onChange: (next: ChroniclerConfig) => void;
}) {
  const { t: tr } = useI18n();
  const [detect, setDetect] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const effective = providerForRole(value, "vision");
  const chat = providerForRole(value, "chat");

  const setProvider = (id: string, patch: Partial<ProviderConfigEntry>) =>
    onChange({ ...value, providers: value.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  async function runDetect(p: ProviderConfigEntry): Promise<void> {
    setDetect(tr("visionSection.checking"));
    const can = await detectVision(p, proxyPostJson);
    if (can === undefined) {
      setDetect(p.kind === "ollama" ? tr("visionSection.couldNotReachTheModelServer") : tr("visionSection.onlyOllamaModelsCanBeDetected"));
      return;
    }
    setProvider(p.id, { supports_vision: can });
    setDetect(can ? tr("visionSection.thisModelCanReadImages") : tr("visionSection.thisModelCannotReadImages"));
  }

  const select = "w-full rounded-md bg-neutral-900/70 border border-neutral-700 px-2 py-1 text-xs text-neutral-100";
  // The provider whose capability the player is looking at: the one chosen for
  // vision, else the chat model (which may serve as its own eyes).
  const target = value.providers.find((p) => p.id === (value.roles?.vision ?? "")) ?? chat;

  return (
    <div>
      <h3 className="text-sm font-semibold text-neutral-200 mb-2">{tr("visionSection.vision")}</h3>
      <div className="border border-neutral-800 rounded-md p-3 bg-neutral-950 space-y-2">
        <p className="text-[11px] text-neutral-500 leading-relaxed">
          {tr("visionSection.letsYouAttachAnImageTo")}
        </p>
        <label className="block text-[10px] uppercase tracking-wider text-neutral-500">
          {tr("visionSection.visionModel")}
          <select
            className={select}
            value={value.roles?.vision ?? ""}
            onChange={(e) => {
              const roles = { ...(value.roles ?? {}) };
              if (e.target.value) roles.vision = e.target.value;
              else delete roles.vision;
              onChange({ ...value, roles });
              setDetect(null);
            }}
          >
            <option value="">{tr("visionSection.sameAsChatIfItCan")}</option>
            {value.providers
              .filter((p) => p.kind !== "mock")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.model}
                  {p.supports_vision ? tr("visionSection.readsImages") : ""}
                </option>
              ))}
          </select>
        </label>

        {target && target.kind !== "mock" && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[12px] text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={target.supports_vision === true}
                onChange={(e) => setProvider(target.id, { supports_vision: e.target.checked })}
              />
              {target.label} {tr("visionSection.canReadImages")}
            </label>
            {target.kind === "ollama" && (
              <button
                type="button"
                onClick={() => void runDetect(target)}
                className="rounded-md border border-neutral-700 hover:border-emerald-500/60 px-2.5 py-1 text-xs text-neutral-200"
              >
                {tr("visionSection.detect")}
              </button>
            )}
            {detect && <span className="text-[11px] text-neutral-400">{detect}</span>}
          </div>
        )}

        <p className={`text-[11px] ${effective ? "text-emerald-300" : "text-neutral-500"}`}>
          {effective
            ? tr("visionSection.visionEnabled", { label: effective.label, model: effective.model })
            : tr("visionSection.offNoVisionModelIsSet")}
        </p>

        <button
          type="button"
          onClick={async () => {
            await clearImages();
            setCleared(true);
          }}
          className="rounded-md border border-neutral-700 hover:border-neutral-500 px-2.5 py-1 text-xs text-neutral-400"
        >
          {cleared ? tr("visionSection.storedImagesCleared") : tr("visionSection.clearStoredImages")}
        </button>
      </div>
    </div>
  );
}
