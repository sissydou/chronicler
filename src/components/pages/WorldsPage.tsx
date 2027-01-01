import { useEffect } from "react";
import { useI18n } from "../../lib/i18n";
import { readCover } from "../../lib/art/image";
import { CARD_COLORS, colorFor } from "../../lib/art/palette";
import { putArt, removeArt, useArt, worldKey } from "../../lib/art/store";
import type { World } from "../../lib/worlds/store";
import { isStoryCharacter } from "../../lib/story/factory";
import { useAsk } from "../ui/Dialog";
import { Icon } from "../ui/icons";
import { Face, FileButton, tagColor, TopBar } from "../ui/kit";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { LoreList } from "./LoreList";

const READY = ["/art/w-salt.svg", "/art/w-rain.svg", "/art/w-fair.svg"];
const worldColor = (w: World) => colorFor({ id: w.id, name: w.name }) ?? CARD_COLORS[0].hex;

export function WorldsPage() {
  const { t } = useI18n();
  const app = useApp();
  const art = useArt();
  const { worlds, route, go } = app;
  const world = worlds.find((w) => w.id === route?.id) ?? worlds[0];

  useEffect(() => {
    if (world && route?.id !== world.id) go({ view: "worlds", id: world.id }, { replace: true });
  }, [go, route?.id, world]);

  const add = () => go({ view: "worlds", id: app.createWorld(t("world.fresh")).id });
  return (
    <div className="c-page">
      <Notices />
      <TopBar current="worlds" />
      <main className="c-wrap o-sheet">
        <section aria-label={t("world.all")} className="o-list">
          <h1 className="g-h1">{t("nav.worlds")}</h1>
          <p className="o-lead">{t("world.lead")}</p>
          {worlds.length > 0 && (
            <div className="o-tiles">
              {worlds.map((w) => {
                const url = art.get(worldKey(w.id));
                return (
                  <button key={w.id} type="button" className="c-dots" style={tagColor(worldColor(w))} aria-pressed={w.id === world?.id} onClick={() => go({ view: "worlds", id: w.id }, { replace: true })}>
                    {url && <img src={url} alt="" />}
                    <span>{w.name || t("world.unnamed")}</span>
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" className="c-btn wide" onClick={add}>
            <Icon name="plus" />
            {t("world.add")}
          </button>
        </section>
        {world ? (
          <Editor key={world.id} world={world} />
        ) : (
          <section className="c-panel o-none">
            <h2 className="c-title">{t("world.none")}</h2>
            <p>{t("world.noneB")}</p>
            <button type="button" className="c-btn solid" onClick={add}>
              {t("world.addFirst")}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

function Editor({ world }: { world: World }) {
  const { t } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const art = useArt();
  const url = art.get(worldKey(world.id));
  const folk = app.libraryCharacters.filter((c) => !isStoryCharacter(c));
  const here = folk.filter((c) => (c.world_ids ?? []).includes(world.id)).map((c) => c.id);

  const setPicture = async (from: Blob) => {
    try {
      if (await putArt(worldKey(world.id), await readCover(from))) return;
    } catch (err) {
      console.error("[chronicler] world picture:", err);
    }
    app.setErrorMsg(t("world.pictureFailed"));
  };
  const remove = async () => {
    if (!(await ask.confirm({ title: t("world.deleteAsk", { name: world.name }), body: t("world.deleteBody"), action: t("world.deleteYes"), danger: true }))) return;
    await app.deleteWorld(world.id);
    app.go({ view: "worlds" }, { replace: true });
  };

  return (
    <section className="c-panel o-edit" aria-label={t("world.edit")}>
      <div className="o-hero c-dots" style={tagColor(worldColor(world))}>
        {url ? <img src={url} alt={t("world.pictureOf", { name: world.name })} /> : <b aria-hidden="true">{world.name}</b>}
        <div className="o-pics">
          <FileButton accept="image/*" className="c-btn sm" onFiles={([f]) => void setPicture(f)}>
            <Icon name="pic" size={18} />
            {t(url ? "world.changePicture" : "world.addPicture")}
          </FileButton>
          {READY.map((src, i) => (
            <button key={src} type="button" className="o-ready" aria-label={t("world.ready", { n: i + 1 })} onClick={() => void fetch(src).then((r) => r.blob()).then(setPicture)}>
              <img src={src} alt="" />
            </button>
          ))}
          {url && (
            <button type="button" className="c-btn sm" onClick={() => void removeArt(worldKey(world.id))}>
              {t("world.noPicture")}
            </button>
          )}
        </div>
      </div>
      <div className="o-body">
        <div>
          <label className="c-label" htmlFor="world-name">{t("world.name")}</label>
          <input id="world-name" className="c-field o-name" value={world.name} onChange={(e) => app.updateWorld({ ...world, name: e.target.value })} />
        </div>
        <div>
          <label className="c-label" htmlFor="world-what">{t("world.what")}</label>
          <textarea id="world-what" className="c-field" rows={2} value={world.description ?? ""} onChange={(e) => app.updateWorld({ ...world, description: e.target.value })} />
          <p className="c-hint">{t("world.whatHint")}</p>
        </div>
        <div>
          <h2 className="c-h2" style={{ marginBottom: 10 }}>{t("world.folk")}</h2>
          {folk.length === 0 && <p className="c-hint">{t("world.folkNone")}</p>}
          <div className="c-chips">
            {folk.map((c) => (
              <button key={c.id} type="button" className="c-chip o-person" aria-pressed={here.includes(c.id)} onClick={() => app.setWorldCharacters(world.id, here.includes(c.id) ? here.filter((x) => x !== c.id) : [...here, c.id])}>
                <Face who={c} size={34} />
                {c.name}
              </button>
            ))}
          </div>
        </div>
        <LoreList key={world.id} ownerId={world.id} title={t("world.lore")} hint={t("world.loreHint")} empty={t("world.loreNone")} />
        <div className="c-between o-foot">
          <p className="c-hint">{t("world.saved")}</p>
          <button type="button" className="c-link c-danger" onClick={() => void remove()}>
            {t("world.delete")}
          </button>
        </div>
      </div>
    </section>
  );
}
