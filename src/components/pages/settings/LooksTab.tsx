import { useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { makeImageBackend } from "../../../lib/images/backends";
import { createImageCache } from "../../../lib/images/cache";
import { DEFAULT_BACKDROP_SIZE, DEFAULT_PORTRAIT_SIZE, DEFAULT_STYLE, type ImageBackendConfig, type ImagesConfig } from "../../../lib/images/types";
import { proxyPostJson } from "../../../lib/providers";
import { usePref } from "../../../lib/ui/prefs";
import { clearImages } from "../../../lib/vision/attachments";
import { useAsk } from "../../ui/Dialog";
import { SetRow } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { Field, SwitchRow, type TabProps } from "./parts";

const EMPTY: ImageBackendConfig = { kind: "openai", base_url: "", api_key: "", model: "" };

export function LooksTab({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const ask = useAsk();
  const images: ImagesConfig = cfg.images ?? {};
  const backend = images.backend ?? EMPTY;
  const [faces, setFaces] = usePref("chat-faces", ["on", "off"]);
  const [turns, setTurns] = usePref("page-turn", ["on", "off"]);
  const [stand, setStand] = usePref("no-sprite", ["card", "sign"]);
  const [test, setTest] = useState<{ state: "busy" | "ok" | "failed"; words: string; url?: string } | null>(null);
  const [cleared, setCleared] = useState<"drawn" | "sent" | null>(null);

  const change = (o: Partial<ImagesConfig>) => set({ images: { ...images, ...o } });
  const server = (o: Partial<ImageBackendConfig>) => {
    change({ backend: { ...backend, ...o } });
    setTest(null);
  };
  const run = async () => {
    setTest({ state: "busy", words: t("set.drawing") });
    const from = performance.now();
    try {
      const url = await makeImageBackend(backend, proxyPostJson).generate({ prompt: `a lighthouse on a rocky coast at dusk, ${images.style?.trim() || DEFAULT_STYLE}`, width: 256, height: 256 });
      setTest({ state: "ok", url, words: t("set.drew", { seconds: ((performance.now() - from) / 1000).toFixed(1) }) });
    } catch (e) {
      setTest({ state: "failed", words: e instanceof Error ? e.message : String(e) });
    }
  };
  const clear = async (what: "drawn" | "sent") => {
    if (!(await ask.confirm({ title: t(`set.clear.${what}Ask`), body: t(`set.clear.${what}Body`), action: t("set.clearYes"), danger: true }))) return;
    if (what === "drawn") await createImageCache().clear();
    else await clearImages();
    setCleared(what);
  };

  return (
    <>
      <SwitchRow title={t("set.mood")} hint={t("set.moodB")} checked={images.ambient !== false} onChange={(ambient) => change({ ambient })} />
      <SwitchRow title={t("set.turn")} hint={t("set.turnB")} checked={turns === "on"} onChange={(v) => setTurns(v ? "on" : "off")} />
      <SwitchRow title={t("set.faces")} hint={t("set.facesB")} checked={faces === "on"} onChange={(v) => setFaces(v ? "on" : "off")} />
      <SetRow title={t("set.stand")} hint={t("set.standB")}>
        <Menu label={t("set.stand")} end width={220} value={stand} onChange={setStand} options={(["card", "sign"] as const).map((value) => ({ value, label: t(`set.stand.${value}`) }))} />
      </SetRow>
      <SwitchRow title={t("set.draw")} hint={t("set.drawB")} checked={images.generate === true} onChange={(generate) => change({ generate })}>
        {images.generate && (
          <div className="c-sub t-open">
            <div className="t-fields">
              <div className="t-field">
                <span className="c-label">{t("set.painter")}</span>
                <Menu label={t("set.painter")} bare width="100%" value={backend.kind} onChange={(kind) => server({ kind })} options={[{ value: "openai", label: t("set.painter.openai"), hint: "/images/generations" }, { value: "a1111", label: "AUTOMATIC1111", hint: "/sdapi/v1/txt2img" }]} />
              </div>
              <Field label={t("set.painterModel")} value={backend.model ?? ""} onChange={(model) => server({ model })} />
              <Field label={t("set.address")} mode="url" value={backend.base_url} placeholder={backend.kind === "a1111" ? "http://host.docker.internal:7860" : "https://api.openai.com/v1"} onChange={(base_url) => server({ base_url })} />
              <Field label={t("set.key")} type="password" auto="new-password" value={backend.api_key ?? ""} onChange={(api_key) => server({ api_key })} hint={t("set.keyMaybe")} />
              <Field label={t("set.portraitSize")} value={backend.portrait_size ?? ""} placeholder={DEFAULT_PORTRAIT_SIZE} onChange={(portrait_size) => server({ portrait_size })} />
              <Field label={t("set.backdropSize")} value={backend.backdrop_size ?? ""} placeholder={DEFAULT_BACKDROP_SIZE} onChange={(backdrop_size) => server({ backdrop_size })} />
              <label className="t-field wide">
                <span className="c-label">{t("set.style")}</span>
                <textarea className="c-field" rows={2} value={images.style ?? ""} placeholder={DEFAULT_STYLE} onChange={(e) => change({ style: e.target.value })} />
              </label>
            </div>
            <div className="c-row" style={{ marginTop: 16 }}>
              <button type="button" className="c-btn sm" disabled={!backend.base_url.trim() || test?.state === "busy"} onClick={() => void run()}>
                {t("set.tryDraw")}
              </button>
              {test?.url && <img src={test.url} alt={t("set.drawnAlt")} width={56} height={56} style={{ borderRadius: 10, objectFit: "cover" }} />}
              <p role="status" className={`c-hint c-grow${test?.state === "failed" ? " c-danger" : ""}`} style={{ overflowWrap: "anywhere" }}>
                {test?.words ?? t(backend.base_url.trim() ? "set.tryDrawB" : "set.painterFirst")}
              </p>
            </div>
          </div>
        )}
      </SwitchRow>
      <SetRow title={t("set.pictures")} hint={cleared ? t("set.cleared") : t("set.picturesB")}>
        <div className="c-row" style={{ gap: 10 }}>
          <button type="button" className="c-btn sm" onClick={() => void clear("drawn")}>
            {t("set.clear.drawn")}
          </button>
          <button type="button" className="c-btn sm" onClick={() => void clear("sent")}>
            {t("set.clear.sent")}
          </button>
        </div>
      </SetRow>
    </>
  );
}
