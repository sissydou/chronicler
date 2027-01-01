import { useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { pieceFor } from "../../../lib/art/cast";
import { cutSprite, readSprite } from "../../../lib/art/image";
import { MOODS, type Mood } from "../../../lib/art/moods";
import { putArt, removeArt, spriteKey, useArt } from "../../../lib/art/store";
import type { Character } from "../../../lib/orchestrator/types";
import { Icon } from "../../ui/icons";
import { FileButton, Portrait, To } from "../../ui/kit";
import { useApp } from "../app-context";
import { useBackdrop } from "../chat/Stage";

type Note = "cut" | "noCut" | "flat" | "added" | "notKept" | "unreadable" | "removed" | "drawFailed";

/** The pictures a character stands on the stage with: one for each face, and
 *  how big and how high they stand. Saved as soon as they are chosen. */
export function SpritesTab({ who, mood, onMood }: { who: Character; mood: Mood; onMood: (m: Mood) => void }) {
  const { t } = useI18n();
  const app = useApp();
  const art = useArt();
  const backdrop = useBackdrop([who]);
  const [busy, setBusy] = useState<"read" | "draw" | null>(null);
  const [note, setNote] = useState<{ kind: Note; detail?: string } | null>(null);

  const piece = pieceFor(who, mood, art);
  const own = (m: Mood) => art.has(spriteKey(who.id, m));
  const place = who.art ?? {};
  const keepPlace = (o: Partial<NonNullable<Character["art"]>>) => app.onSaveEditedCharacter({ ...who, art: { ...place, ...o } });
  const canDraw = !!app.config.images?.generate && !!app.config.images.backend?.base_url;

  const put = async (blob: Blob, clear: boolean, said: Note) => {
    const flat = (place.flat ?? []).filter((m) => m !== mood);
    const kept = await putArt(spriteKey(who.id, mood), blob);
    keepPlace({ flat: clear ? flat : [...flat, mood] });
    setNote({ kind: kept ? said : "notKept" });
  };
  const work = async (kind: "read" | "draw", job: () => Promise<void>) => {
    setBusy(kind);
    setNote(null);
    try {
      await job();
    } catch (err) {
      console.error("[chronicler] sprite:", err);
      setNote(kind === "draw" ? { kind: "drawFailed", detail: err instanceof Error ? err.message : String(err) } : { kind: "unreadable" });
    } finally {
      setBusy(null);
    }
  };
  /** A picture with a plain background is cut out. Any other is framed. */
  const add = async (file: Blob) => {
    const { blob, clear } = await readSprite(file);
    if (clear) return put(blob, true, "added");
    const cut = await cutSprite(file);
    return cut ? put(cut, true, "cut") : put(blob, false, "flat");
  };
  const fetched = async (url: string) => (await fetch(url)).blob();
  const fromCard = () =>
    work("read", async () => {
      const cut = await cutSprite(await fetched(who.avatar_url!));
      if (cut) await put(cut, true, "cut");
      else setNote({ kind: "noCut" });
    });
  const draw = () => work("draw", async () => add(await fetched(await app.drawSprite({ name: who.name, description: who.description }))));
  const drop = async () => {
    await removeArt(spriteKey(who.id, mood));
    keepPlace({ flat: (place.flat ?? []).filter((m) => m !== mood) });
    setNote({ kind: "removed" });
  };

  return (
    <>
      <div>
        <h2 className="c-h2">{t("sprite.title")}</h2>
        <p className="c-hint">{t("sprite.lead")}</p>
      </div>
      <div className="p-stage" role="img" aria-label={t("sprite.preview", { name: who.name, mood: t(`mood.${mood}`) })} style={{ ["--s" as string]: (place.scale ?? 100) / 100, ["--l" as string]: `${place.lift ?? 0}%` }}>
        {backdrop && <img className="bg" src={backdrop} alt="" />}
        <div className="v-stand">
          <Portrait who={who} mood={mood} />
        </div>
      </div>
      <div>
        <h2 className="c-label">{t("sprite.faces")}</h2>
        <div className="p-faces" role="group" aria-label={t("sprite.faces")}>
          {MOODS.map((m) => (
            <button key={m} type="button" aria-pressed={m === mood} onClick={() => { onMood(m); setNote(null); }}>
              <span className="c-art">
                <Portrait who={who} mood={m} />
              </span>
              <span>
                {t(`mood.${m}`)}
                {own(m) && <Icon name="check" size={16} />}
              </span>
            </button>
          ))}
        </div>
        <p className="c-hint" style={{ marginTop: 8 }}>{t("sprite.facesHint")}</p>
      </div>
      <div className="c-row">
        <FileButton accept="image/png,image/webp,image/jpeg,image/svg+xml" className="c-btn solid" onFiles={([f]) => void work("read", () => add(f))}>
          <Icon name="pic" size={20} />
          {t("sprite.upload", { mood: t(`mood.${mood}`) })}
        </FileButton>
        {who.avatar_url && (
          <button type="button" className="c-btn" disabled={!!busy} onClick={() => void fromCard()}>
            <Icon name="cut" size={20} />
            {t("sprite.fromCard")}
          </button>
        )}
        {canDraw && (
          <button type="button" className="c-btn" disabled={!!busy} onClick={() => void draw()}>
            <Icon name="wand" size={20} />
            {t("sprite.draw")}
          </button>
        )}
        {own(mood) && (
          <button type="button" className="c-link c-danger" disabled={!!busy} onClick={() => void drop()}>
            {t("sprite.remove")}
          </button>
        )}
      </div>
      {(busy || note) && (
        <p role="status" className="c-note">
          {busy ? t(busy === "draw" ? "sprite.drawing" : "sprite.reading") : t(`sprite.note.${note!.kind}`)}
          {note?.detail && ` ${note.detail}`}
        </p>
      )}
      <p className="c-hint">
        {t("sprite.advice")} {!canDraw && (
          <>
            {t("sprite.noDraw")} <To to={{ view: "settings", tab: "looks" }}>{t("sprite.toDraw")}</To>
          </>
        )}
      </p>
      {piece.kind === "cutout" && (
        <div>
          <h2 className="c-label">{t("sprite.place")}</h2>
          <div className="p-sliders">
            <label>
              {t("sprite.size")}
              <input type="range" min={60} max={160} value={place.scale ?? 100} onChange={(e) => keepPlace({ scale: Number(e.target.value) })} />
            </label>
            <label>
              {t("sprite.height")}
              <input type="range" min={-30} max={30} value={place.lift ?? 0} onChange={(e) => keepPlace({ lift: Number(e.target.value) })} />
            </label>
            {(place.scale !== undefined || place.lift !== undefined) && (
              <button type="button" className="c-link" onClick={() => keepPlace({ scale: undefined, lift: undefined })}>
                {t("sprite.reset")}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
