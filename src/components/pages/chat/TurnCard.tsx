import { memo, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useI18n } from "../../../lib/i18n";
import { castColor } from "../../../lib/art/cast";
import type { Character, ChatTurn, TurnAttachment } from "../../../lib/orchestrator/types";
import { splitOoc } from "../../../lib/orchestrator/ooc";
import { getImage } from "../../../lib/vision/attachments";
import { Icon } from "../../ui/icons";
import { NameTag } from "../../ui/kit";
import { DIRECTIVES } from "./directives";

export interface TurnActions {
  edit: (id: string, text: string) => void;
  remove: (turn: ChatTurn) => void;
  redo: (turn: ChatTurn) => void;
  goOn: (id: string) => void;
  swipe: (id: string, to: number) => void;
  fork: (id: string) => void;
}

interface Props {
  turn: ChatTurn;
  /** The character speaking, for their colour. */
  who?: Character;
  name: string;
  /** The newest reply: it can be continued and has its versions. */
  last: boolean;
  found: boolean;
  actions: TurnActions;
}

/** Something said, with everything that can be done to it. */
export const TurnCard = memo(function TurnCard({ turn, who, name, last, found, actions }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (found) root.current?.scrollIntoView({ block: "center" });
  }, [found]);

  const mine = turn.role === "user";
  const { spoken, directives } = mine ? splitOoc(turn.content) : { spoken: turn.content, directives: [] };
  const asides = directives.map((d) => {
    const known = DIRECTIVES.find((x) => x.text === d);
    return known ? t(known.label) : d;
  });
  const versions = turn.swipes?.length ?? 1;
  const at = turn.swipe_index ?? 0;
  const save = () => {
    if (edit?.trim() && edit.trim() !== turn.content) actions.edit(turn.id, edit.trim());
    setEdit(null);
    setOpen(false);
  };

  const kind = turn.role === "system" ? "aside" : mine ? (spoken || turn.attachments?.length ? "mine" : "aside") : "theirs";
  return (
    <div ref={root} id={`turn-${turn.id}`} className={`t-turn ${kind}${open ? " open" : ""}${found ? " found" : ""}`}>
      {kind === "theirs" && <NameTag color={who ? castColor(who) : "#C9C6DA"}>{name}</NameTag>}
      <div className="t-card">
        {turn.attachments?.map((a) => <Picture key={a.id} a={a} />)}
        {edit === null ? (
          <div
            className="t-text"
            onClick={() => {
              if (!window.getSelection()?.toString()) setOpen(!open);
            }}
          >
            {spoken && <ReactMarkdown>{spoken}</ReactMarkdown>}
            {asides.length > 0 && (
              <p className="t-director">
                <b>{t("play.toDirector")}</b> {asides.join(" · ")}
              </p>
            )}
          </div>
        ) : (
          <div>
            <textarea
              className="c-field"
              autoFocus
              aria-label={t("turn.editThis")}
              rows={Math.min(12, edit.split("\n").length + 2)}
              value={edit}
              onChange={(e) => setEdit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setEdit(null);
                }
              }}
            />
            <div className="t-acts">
              <button type="button" onClick={save}>{t("turn.save")}</button>
              <button type="button" onClick={() => setEdit(null)}>{t("common.cancel")}</button>
            </div>
          </div>
        )}
        {edit === null && last && versions > 1 && (
          <div className="t-versions">
            <button type="button" aria-label={t("turn.prevVersion")} disabled={at === 0} onClick={() => actions.swipe(turn.id, at - 1)}>
              <Icon name="back" size={18} />
            </button>
            <span>
              {at + 1} / {versions}
            </span>
            <button type="button" aria-label={t("turn.nextVersion")} disabled={at >= versions - 1} onClick={() => actions.swipe(turn.id, at + 1)}>
              <Icon name="fwd" size={18} />
            </button>
          </div>
        )}
        {edit === null && (
          <button type="button" className="t-more" aria-expanded={open} aria-label={t("turn.do")} onClick={() => setOpen(!open)}>
            <Icon name={open ? "close" : "edit"} size={17} />
          </button>
        )}
        {open && edit === null && (
          <div className="t-acts">
            {kind !== "aside" && (
              <button type="button" onClick={() => setEdit(turn.content)}>
                <Icon name="edit" size={17} />
                {t("turn.edit")}
              </button>
            )}
            {kind === "theirs" && (
              <button type="button" onClick={() => actions.redo(turn)}>
                <Icon name="redo" size={17} />
                {t("turn.redo")}
              </button>
            )}
            {kind === "theirs" && last && (
              <button type="button" onClick={() => actions.goOn(turn.id)}>
                <Icon name="more" size={17} />
                {t("turn.goOn")}
              </button>
            )}
            <button type="button" onClick={() => actions.fork(turn.id)}>
              <Icon name="fork" size={17} />
              {t("turn.fork")}
            </button>
            <button type="button" className="c-danger" onClick={() => actions.remove(turn)}>
              <Icon name="bin" size={17} />
              {t("turn.delete")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
});

/** A picture the player shared. The file lives on this device only, so what the
 *  model saw stands in for it elsewhere. */
function Picture({ a }: { a: TurnAttachment }) {
  const { t } = useI18n();
  const [src, setSrc] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let live = true;
    void getImage(a.id).then((img) => {
      if (!live) return;
      if (img) setSrc(`data:${img.mime};base64,${img.b64}`);
      else setGone(true);
    });
    return () => {
      live = false;
    };
  }, [a.id]);
  return (
    <span className="t-pic">
      {src && <img src={src} alt={a.description} />}
      <small>{gone ? t("turn.pictureGone", { text: a.description }) : t("turn.seen", { text: a.description })}</small>
    </span>
  );
}
