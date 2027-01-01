import { useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n";
import type { ChatTurn } from "../../lib/orchestrator/types";
import { loadTurns } from "../../lib/session/store";
import { Dialog } from "../ui/Dialog";
import { Chips, SearchBox } from "../ui/kit";
import { useApp } from "./app-context";
import { plainLine } from "./describe";

const SHOWN = 60;

export interface Hit {
  session: string;
  title: string;
  turn: ChatTurn;
}

/** The words around the place where the search matched. */
export function Snippet({ text, term }: { text: string; term: string }) {
  const at = text.toLowerCase().indexOf(term.toLowerCase());
  if (at < 0) return <>{text.slice(0, 90)}</>;
  const from = Math.max(0, at - 24);
  return (
    <>
      {from > 0 && "…"}
      {text.slice(from, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length, at + term.length + 70)}
      {text.length > at + term.length + 70 && "…"}
    </>
  );
}

export function findLines(term: string, saves: readonly { id: string; title: string }[], turnsOf: (id: string) => readonly ChatTurn[]): Hit[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  return saves.flatMap((s) => turnsOf(s.id).filter((x) => plainLine(x.content).toLowerCase().includes(q)).map((turn) => ({ session: s.id, title: s.title, turn })));
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const app = useApp();
  const here = app.route?.view === "chat" ? app.sessionId : null;
  const [q, setQ] = useState("");
  const [where, setWhere] = useState<"here" | "all">(here ? "here" : "all");
  const hits = useMemo(
    () => findLines(q, where === "here" ? app.sessions.filter((s) => s.id === here) : app.sessions, (id) => (id === app.sessionId ? app.turns : loadTurns(id))),
    [app.sessionId, app.sessions, app.turns, here, q, where]
  );
  const nameOf = (x: ChatTurn) => (x.role === "user" ? t("play.you") : app.libraryCharacters.find((c) => c.id === x.speaker)?.name ?? t("play.narrator"));
  return (
    <Dialog title={t("find.title")} onClose={onClose} wide>
      <div className="c-row" style={{ margin: "14px 0" }}>
        <SearchBox label={t("find.placeholder")} value={q} onChange={setQ} />
        {here && <Chips label={t("find.title")} value={where} onChange={setWhere} options={[{ value: "here", label: t("find.here") }, { value: "all", label: t("find.all") }]} />}
      </div>
      {q.trim() && (
        <p role="status" className="c-hint">
          {hits.length === 0 ? t("find.none") : hits.length > SHOWN ? t("find.more", { count: SHOWN }) : t("find.count", { count: hits.length })}
        </p>
      )}
      <ul className="c-list f-list">
        {hits.slice(0, SHOWN).map((h) => (
          <li key={h.turn.id}>
            <button
              type="button"
              onClick={() => {
                app.setSearchOpen(false);
                if (h.session === app.sessionId && here) app.onJumpToTurnFromSearch(h.turn.id);
                else void app.onJumpToSessionFromSearch(h.session, h.turn.id);
              }}
            >
              <small>{where === "all" ? `${h.title} · ${nameOf(h.turn)}` : nameOf(h.turn)}</small>
              <span>
                <Snippet text={plainLine(h.turn.content)} term={q.trim()} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
