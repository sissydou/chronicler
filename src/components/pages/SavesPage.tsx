import { useDeferredValue, useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { castColor, demoBackdrop } from "../../lib/art/cast";
import { useArt, worldKey } from "../../lib/art/store";
import type { Character } from "../../lib/orchestrator/types";
import { loadTurns, type SessionMeta } from "../../lib/session/store";
import { useAsk } from "../ui/Dialog";
import { Icon } from "../ui/icons";
import { Portrait, SearchBox, tagColor, To, TopBar } from "../ui/kit";
import { Menu } from "../ui/Menu";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { plainLine } from "./describe";
import { findLines, Snippet } from "./SearchDialog";

const HITS = 80;

export function SavesPage() {
  const { t } = useI18n();
  const app = useApp();
  const { sessions, libraryCharacters } = app;
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const term = useDeferredValue(q.trim());

  const nameOf = (id: string) => libraryCharacters.find((c) => c.id === id)?.name;
  const list = useMemo(() => sessions.filter((s) => !who || s.character_ids.includes(who)).sort((a, b) => b.last_at.localeCompare(a.last_at)), [sessions, who]);
  const people = [...new Set(sessions.flatMap((s) => s.character_ids))].filter(nameOf);
  const hits = useMemo(() => findLines(term, list, loadTurns), [list, term]);

  return (
    <div className="c-page">
      <Notices />
      <TopBar current="saves" />
      <main className="c-wrap">
        <div className="s-top">
          <h1 className="g-h1">{t("nav.saves")}</h1>
          {sessions.length > 0 && <SearchBox label={t("save.search")} value={q} onChange={setQ} />}
          {people.length > 1 && <Menu bare end width={190} label={t("save.who")} value={who} onChange={setWho} options={[{ value: "", label: t("save.everyone") }, ...people.map((id) => ({ value: id, label: nameOf(id)! }))]} />}
        </div>
        {term ? (
          <>
            <p role="status" className="s-count">{hits.length === 0 ? t("find.none") : hits.length > HITS ? t("find.more", { count: HITS }) : t("find.count", { count: hits.length })}</p>
            <ul className="s-hits">
              {hits.slice(0, HITS).map((h) => (
                <li key={h.turn.id}>
                  <button type="button" onClick={() => void app.onJumpToSessionFromSearch(h.session, h.turn.id)}>
                    <small>
                      {h.title} · {h.turn.role === "user" ? t("play.you") : nameOf(h.turn.speaker) ?? t("play.narrator")}
                    </small>
                    <span>
                      <Snippet text={plainLine(h.turn.content)} term={term} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : sessions.length === 0 ? (
          <div className="c-panel o-none">
            <h2 className="c-title">{t("save.none")}</h2>
            <p>{t("save.noneB")}</p>
            <To to={{ view: "start" }} className="c-btn solid">
              {t("save.start")}
            </To>
          </div>
        ) : (
          <div className="s-slots">
            {list.map((s) => (
              <Slot key={s.id} save={s} cast={s.character_ids.flatMap((id) => libraryCharacters.filter((c) => c.id === id))} />
            ))}
            <To to={{ view: "start" }} className="w-tile">
              <Icon name="plus" size={36} />
              <b>{t("save.new")}</b>
            </To>
          </div>
        )}
      </main>
    </div>
  );
}

function Slot({ save: s, cast }: { save: SessionMeta; cast: Character[] }) {
  const { t, shortDate } = useI18n();
  const app = useApp();
  const ask = useAsk();
  const art = useArt();
  const [name, setName] = useState<string | null>(null);

  const worlds = s.world_ids ?? cast.flatMap((c) => c.world_ids ?? []);
  const backdrop = worlds.map((id) => art.get(worldKey(id))).find(Boolean) ?? cast.map((c) => demoBackdrop(c.id)).find(Boolean);
  const parent = s.parent_session_id && app.sessions.find((x) => x.id === s.parent_session_id);
  const meta = [cast.map((c) => c.name).join(t("scene.join")) || t("save.gone"), t("save.lines", { count: s.turn_count }), shortDate(s.last_at)].join(t("home.comma"));
  const remove = async () => {
    if (await ask.confirm({ title: t("save.deleteAsk", { name: s.title }), body: t("save.deleteBody"), action: t("save.delete"), danger: true })) app.onDeleteSession(s.id);
  };

  return (
    <article className="s-slot" style={tagColor(cast[0] ? castColor(cast[0]) : "#C9C6DA")}>
      <To to={{ view: "chat", id: s.id }} className="c-dots s-pic" label={t("save.open", { name: s.title })}>
        {backdrop && <img className="bg" src={backdrop} alt="" />}
        {cast.slice(0, 2).map((c, i) => (
          <span key={c.id} className="s-stand" style={{ left: cast.length > 1 ? `${32 + i * 36}%` : "50%", ...tagColor(castColor(c)) }}>
            <Portrait who={c} />
          </span>
        ))}
        {s.id === app.sessionId && <span className="w-badge s-now">{t("save.now")}</span>}
      </To>
      <div className="s-info">
        {name === null ? (
          <h2>{s.title}</h2>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) app.onRenameSession(s.id, name.trim());
              setName(null);
            }}
          >
            <input className="c-field" autoFocus aria-label={t("save.newName")} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setName(null)} />
            <button type="submit" className="c-btn sm">{t("save.ok")}</button>
          </form>
        )}
        {s.preview && <p>{plainLine(s.preview)}</p>}
        <p className="c-hint">{meta}</p>
        {parent && <p className="c-hint">{t("save.from", { name: parent.title })}</p>}
        <div className="s-acts">
          <button type="button" className="c-link" onClick={() => setName(s.title)}>{t("save.rename")}</button>
          <button type="button" className="c-link" onClick={() => void app.onExportSession(s.id)}>{t("save.export")}</button>
          <button type="button" className="c-link c-danger" onClick={() => void remove()}>{t("save.delete")}</button>
        </div>
      </div>
    </article>
  );
}
