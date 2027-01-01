import { useLayoutEffect } from "react";
import { useI18n } from "../../../lib/i18n";
import { PRESETS, type PresetId } from "../../../lib/sampling/presets";
import { Icon } from "../../ui/icons";
import { FileButton } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { useApp } from "../app-context";
import { DIRECTIVES } from "./directives";
import type { Composer } from "./use-composer";

const isImage = (f: File) => f.type.startsWith("image/");

/** Lines the player can say with one click. */
export function Picks({ lines, onPick }: { lines: readonly string[]; onPick: (line: string) => void }) {
  const { t } = useI18n();
  if (lines.length === 0) return null;
  return (
    <div className="v-picks" role="group" aria-label={t("play.picks")}>
      {lines.map((line) => (
        <button key={line} type="button" onClick={() => onPick(line)}>
          {line.replace(/\*/g, "")}
        </button>
      ))}
    </div>
  );
}

/** The box the player writes in, with who they are, who answers and how. */
export function ComposerBox({ composer: c, onAgain, nextMenu }: { composer: Composer; onAgain?: () => void; nextMenu?: boolean }) {
  const { t, localize } = useI18n();
  const app = useApp();
  const people = app.config.user_personas ?? [];

  useLayoutEffect(() => {
    const el = c.box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [c.box, c.draft]);

  return (
    <form
      className="v-compose"
      onSubmit={(e) => {
        e.preventDefault();
        void c.send();
      }}
      onDragOver={(e) => {
        if (app.visionProp && [...e.dataTransfer.items].some((i) => i.kind === "file")) e.preventDefault();
      }}
      onDrop={(e) => {
        const f = [...e.dataTransfer.files].find(isImage);
        if (!app.visionProp || !f) return;
        e.preventDefault();
        void c.attach(f);
      }}
    >
      {c.imageError && (
        <p role="alert" className="v-alert">
          {c.imageError}
        </p>
      )}
      {c.pending && (
        <div className="v-pending">
          <img src={c.pending.thumb} alt={c.pending.attachment?.description || t("chat.attachedImage")} />
          {c.pending.status === "describing" ? (
            <p role="status">{t("play.looking", { model: app.visionProp?.label ?? "" })}</p>
          ) : (
            <label>
              {t("play.sees")}
              <textarea rows={2} value={c.pending.attachment?.description ?? ""} onChange={(e) => c.describeAs(e.target.value)} />
              {c.pending.warning && <small>{c.pending.warning}</small>}
            </label>
          )}
          <button type="button" className="c-icon" aria-label={t("chat.removeImage")} onClick={c.detach}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {c.commands.length > 0 && (
        <div className="v-commands" role="group" aria-label={t("chat.slashCommands")}>
          {c.commands.map((x) => (
            <button
              key={x.name}
              type="button"
              onClick={() => {
                c.setDraft(`/${x.name} `);
                c.box.current?.focus();
              }}
            >
              <b>/{x.name}</b> {x.description}
            </button>
          ))}
        </div>
      )}
      <textarea
        data-chat-input
        ref={c.box}
        rows={2}
        className="v-write"
        aria-label={t("play.say")}
        placeholder={t("play.placeholder")}
        value={c.draft}
        onChange={(e) => c.setDraft(e.target.value)}
        onPaste={(e) => {
          const f = [...e.clipboardData.files].find(isImage);
          if (!app.visionProp || !f) return;
          e.preventDefault();
          void c.attach(f);
        }}
        onKeyDown={(e) => {
          // Enter also picks a candidate in Chinese and Japanese input.
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void c.send();
        }}
      />
      <div className="v-tools">
        {people.length > 1 && (
          <Menu dark roomy label={t("play.as")} prefix={t("play.iAm")} value={app.currentPersona().id} onChange={app.onSwitchPersona} options={people.map((p) => ({ value: p.id, label: p.name, hint: p.description?.slice(0, 60) }))} />
        )}
        {nextMenu && app.characters.length > 1 && (
          <Menu dark roomy label={t("play.next")} prefix={t("play.nextIs")} value={app.nextSpeakerId ?? app.characters[0].id} onChange={app.setNextSpeakerId} options={app.characters.map((x) => ({ value: x.id, label: x.name }))} />
        )}
        <div className="v-wide">
          <Menu<PresetId> dark roomy label={t("play.pace")} value={app.activePresetId} onChange={(id) => app.onPickPreset(id)} options={PRESETS.map((p) => ({ value: p.id, label: localize(`preset.${p.id}.label`, p.label), hint: localize(`preset.${p.id}.subtitle`, p.subtitle) }))} />
        </div>
        <Menu dark roomy label={t("play.direct")} prefix={t("play.director")} value={c.director} onChange={c.setDirector} options={[{ value: "", label: t("play.dir.none"), hint: t("play.dir.noneHint") }, ...DIRECTIVES.map((d) => ({ value: d.id, label: t(d.label), hint: t(d.hint) }))]} />
        {app.visionProp && (
          <FileButton accept="image/*" className="v-tool" label={t("play.addImage")} onFiles={([f]) => void c.attach(f)}>
            <Icon name="pic" />
          </FileButton>
        )}
        <button type="button" className="v-tool" disabled={c.thinkingUp || app.thinking} onClick={() => void c.thinkUp()}>
          {c.thinkingUp ? t("play.thinkingUp") : t("play.idea")}
        </button>
        {onAgain && (
          <button type="button" className="v-tool" onClick={onAgain}>
            {t("play.again")}
          </button>
        )}
        {app.thinking ? (
          <button type="button" className="v-send stop" onClick={app.stopGeneration}>
            {t("play.stop")}
          </button>
        ) : (
          <button type="submit" className="v-send" disabled={!c.canSend}>
            {t("play.send")}
          </button>
        )}
      </div>
    </form>
  );
}
