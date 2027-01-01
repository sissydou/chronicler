import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { CARD_COLORS, colorFor } from "../../lib/art/palette";
import { castColor } from "../../lib/art/cast";
import { splitBeats } from "../../lib/art/beats";
import { hiddenInstructionOf } from "../../lib/cards/character";
import { characterIdFor } from "../../lib/cards/decompose";
import { takeInbox } from "../../lib/cards/inbox";
import { fillNames } from "../../lib/cards/names";
import { parseCard, type ParseResult } from "../../lib/cards/parser";
import type { Character } from "../../lib/orchestrator/types";
import { Icon } from "../ui/icons";
import { FileButton, NameTag, Portrait, tagColor, To, TopBar } from "../ui/kit";
import { Menu } from "../ui/Menu";
import { Notices } from "../ui/Notices";
import { useApp } from "./app-context";
import { savesWith } from "./describe";

interface Item {
  key: string;
  file: string;
  /** A picture that turned out not to be a card. */
  thumb?: string;
  parsed?: ParseResult;
  /** Why there is no card. */
  bad?: "picture" | "broken" | "format";
  done?: { character: Character; updated: boolean };
}

async function read(file: File): Promise<Item> {
  const item: Item = { key: crypto.randomUUID(), file: file.name };
  const png = /\.png$/i.test(file.name) || file.type === "image/png";
  if (!png && !/\.json$/i.test(file.name) && file.type !== "application/json") return { ...item, bad: "format", thumb: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined };
  try {
    return { ...item, parsed: await parseCard(new Uint8Array(await file.arrayBuffer())) };
  } catch (err) {
    console.warn("[chronicler] not a card:", file.name, err);
    return png ? { ...item, bad: "picture", thumb: URL.createObjectURL(file) } : { ...item, bad: "broken" };
  }
}

export function ImportPage() {
  const { t } = useI18n();
  const app = useApp();
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [reading, setReading] = useState(0);
  const [over, setOver] = useState(false);

  const take = async (files: File[]) => {
    if (files.length === 0) return;
    setReading((n) => n + files.length);
    const fresh = await Promise.all(files.map(read));
    setReading((n) => n - files.length);
    setItems((xs) => [...xs, ...fresh]);
    setCurrent((c) => c ?? fresh[0].key);
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void take(takeInbox());
  });

  const item = items.find((x) => x.key === current);
  const waiting = items.filter((x) => !x.done && x.key !== current);
  const show = (key: string | null) => {
    setCurrent(key);
    window.scrollTo(0, 0);
  };
  const drop = (key: string) => {
    const rest = items.filter((x) => x.key !== key);
    setItems(rest);
    show((rest.find((x) => !x.done) ?? rest[rest.length - 1])?.key ?? null);
  };

  return (
    <div
      className="c-page i-page"
      onDragOver={(e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        void take([...e.dataTransfer.files]);
      }}
    >
      <Notices />
      <TopBar />
      {reading > 0 && (
        <p role="status" className="n-bar">
          <span className="n-busy" aria-hidden="true"><i /></span>
          {t("import.reading", { count: reading })}
        </p>
      )}
      {!item ? (
        <Drop over={over} onFiles={(f) => void take(f)} />
      ) : item.done ? (
        <Done key={item.key} item={item} next={waiting[0]} left={waiting.length} onNext={() => show(waiting[0].key)} />
      ) : (
        <main className="i-sheet">
          {items.length > 1 && (
            <div className="i-queue" role="group" aria-label={t("import.files")}>
              {items.map((x) => (
                <button key={x.key} type="button" aria-pressed={x.key === current} onClick={() => show(x.key)}>
                  {x.parsed?.avatar_url || x.thumb ? <img src={x.parsed?.avatar_url || x.thumb} alt="" /> : <span aria-hidden="true">{(x.parsed?.card.data.name ?? x.file).slice(0, 1)}</span>}
                  <span>
                    <b>{x.parsed?.card.data.name ?? x.file}</b>
                    <small>{x.done ? t(x.done.updated ? "import.updated" : "import.added") : x.bad ? t("import.unread") : app.libraryCharacters.some((c) => c.name === x.parsed?.card.data.name) ? t("import.known") : t("import.newOne")}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          {item.parsed ? (
            <Card key={item.key} parsed={item.parsed} onDone={(done) => { setItems((xs) => xs.map((x) => (x.key === item.key ? { ...x, done } : x))); window.scrollTo(0, 0); }} onSkip={() => drop(item.key)} />
          ) : (
            <Bad key={item.key} item={item} onFiles={(f) => { drop(item.key); void take(f); }} onSkip={() => drop(item.key)} />
          )}
        </main>
      )}
    </div>
  );
}

const FAN = [
  ["/art/vex.svg", "#FF86AC"],
  ["/art/mei.svg", "#5DB9FF"],
  ["/art/adira.svg", "#FFCB45"],
];

function Drop({ over, onFiles }: { over: boolean; onFiles: (f: File[]) => void }) {
  const { t } = useI18n();
  const touch = matchMedia("(hover: none), (max-width: 760px)").matches;
  return (
    <main>
      <section className="i-drop c-dots">
        <div className="i-say">
          <h1>{t("import.title")}</h1>
          <p>{t(touch ? "import.leadTouch" : "import.lead")}</p>
          <div className="c-row">
            <FileButton accept=".png,.json" multiple className="c-btn solid" onFiles={onFiles}>
              <Icon name="plus" />
              {t("import.choose")}
            </FileButton>
            <To to={{ view: "library" }} className="c-btn">
              {t("import.back")}
            </To>
          </div>
        </div>
        <div className="i-slot">
          {FAN.map(([src, color]) => (
            <span key={src} className="i-fan" style={tagColor(color)} aria-hidden="true">
              <img src={src} alt="" />
            </span>
          ))}
          <FileButton accept=".png,.json" multiple className={`i-hole${over ? " over" : ""}`} label={t("import.choose")} onFiles={onFiles}>
            <Icon name="plus" size={64} />
            <b>{over ? t("import.release") : t(touch ? "import.tap" : "import.here")}</b>
            <span>{t("import.kinds")}</span>
          </FileButton>
        </div>
      </section>
      <section className="i-facts">
        {([1, 2, 3] as const).map((n) => (
          <div key={n}>
            <h2 className="c-h2">{t(`import.fact${n}`)}</h2>
            <p>{t(`import.fact${n}b`)}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

function Line({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Poster({ name, intro, meta, picture, children }: { name: string; intro: string; meta: string; picture: ReactNode; children?: ReactNode }) {
  return (
    <section className="i-poster">
      <div className="c-art c-dots">{picture}</div>
      <div className="i-who">
        <h1>{name}</h1>
        {intro && <p>{intro}</p>}
        {meta && <small>{meta}</small>}
      </div>
      {children}
    </section>
  );
}

function Card({ parsed, onDone, onSkip }: { parsed: ParseResult; onDone: (done: NonNullable<Item["done"]>) => void; onSkip: () => void }) {
  const { t } = useI18n();
  const app = useApp();
  const d = parsed.card.data;
  const notes = "creator_notes" in d ? d.creator_notes?.trim() : undefined;
  const namesake = app.libraryCharacters.find((c) => c.name === d.name);
  const twin = app.libraryCharacters.find((c) => c.raw_card === parsed.raw_json);
  const taken = app.libraryCharacters.some((c) => c.id === characterIdFor(d.name, parsed.raw_json));

  const [color, setColor] = useState(() => (namesake ? castColor(namesake) : colorFor({ id: characterIdFor(d.name, parsed.raw_json), name: d.name })));
  const [world, setWorld] = useState("");
  const [hidden, setHidden] = useState(true);
  const [showHidden, setShowHidden] = useState(false);
  const [how, setHow] = useState<"update" | "another">("update");
  const [g, setG] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const me = app.currentPersona().name;
  const greetings = [d.first_mes, ...(d.alternate_greetings ?? [])].filter((x): x is string => !!x?.trim());
  const instruction = hiddenInstructionOf(parsed.card);
  const lore = d.character_book?.entries ?? [];
  const on = lore.filter((e) => (e.enabled ?? true) && e.content?.trim()).length;
  const fields = [
    [d.description, "import.f.description"],
    [d.personality, "import.f.personality"],
    [d.scenario, "import.f.scenario"],
    [d.mes_example, "import.f.example"],
  ] as const;
  const has = fields.filter(([v]) => v?.trim()).map(([, k]) => t(k));
  const lacks = fields.filter(([v]) => !v?.trim()).map(([, k]) => t(k));
  const maker = [d.creator, d.character_version && t("import.version", { v: d.character_version })].filter(Boolean).join(t("home.comma"));
  const intro = (d.description ?? "").trim().match(/^[^\n。！？!?]{0,80}/)?.[0] ?? "";
  const update = !!namesake && how === "update";

  const add = async (play: boolean) => {
    setBusy(true);
    setError(null);
    try {
      let character = await app.addCard(parsed, { updateId: update ? namesake.id : undefined, hidden: instruction ? hidden : undefined });
      if (!update) {
        character = { ...character, color, ...(world ? { world_ids: [...new Set([...(character.world_ids ?? []), world])] } : {}) };
        app.onSaveEditedCharacter(character);
      }
      if (play) app.go({ view: "start", id: character.id });
      else onDone({ character, updated: update });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div style={tagColor(color)}>
        <Poster name={d.name} intro={fillNames(intro, d.name, me)} meta={(d.tags ?? []).slice(0, 6).join(t("scene.join"))} picture={parsed.avatar_url ? <img className="cover" src={parsed.avatar_url} alt={t("import.picOf", { name: d.name })} /> : <Portrait who={namesake ?? { id: "", name: d.name }} />}>
          {!namesake && (
            <div className="i-colors">
              <h2 className="c-h3">{t("import.color")}</h2>
              <Swatches value={color} onChange={setColor} />
            </div>
          )}
        </Poster>
      </div>
      <section className="c-panel c-stack">
        {namesake && (
          <div>
            <h2 className="i-head">{t(twin ? "import.sameTitle" : "import.dupTitle", { name: d.name })}</h2>
            <p>{t(twin ? "import.sameBody" : "import.dupBody", { count: savesWith(app.sessions, namesake.id).length })}</p>
          </div>
        )}
        {namesake && !twin && (
          <dl className="i-lines">
            <Line name={t("import.f.greetings")}>{diff(t, namesake.greetings?.length ?? 0, greetings.length)}</Line>
            {([["description", d.description], ["personality", d.personality], ["scenario", d.scenario]] as const).map(([k, v]) => (
              <Line key={k} name={t(`import.f.${k}`)}>{(namesake[k] ?? "").trim() === (v ?? "").trim() ? t("import.same") : t("import.changed")}</Line>
            ))}
            <Line name={t("import.f.lore")}>{t("import.loreN", { count: on })}</Line>
          </dl>
        )}
        {!namesake && greetings.length > 0 && (
          <div>
            <NameTag color={color}>{d.name}</NameTag>
            <div className="c-box">
              <Spoken text={fillNames(greetings[g], d.name, me)} />
              {greetings.length > 1 && (
                <div className="c-between">
                  <span className="c-hint">{t("import.greetingN", { n: g + 1, count: greetings.length })}</span>
                  <button type="button" className="c-link" onClick={() => setG((g + 1) % greetings.length)}>
                    {t("import.nextGreeting")}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {!namesake && (
          <div>
            <h2 className="c-h2" style={{ marginBottom: 10 }}>{t("import.inside")}</h2>
            <dl className="i-lines">
              <Line name={t("import.f.settings")}>{has.length === 0 ? t("import.noSettings") : t("import.has", { list: has.join(t("scene.join")) }) + (lacks.length > 0 ? t("import.lacks", { list: lacks.join(t("scene.join")) }) : "")}</Line>
              <Line name={t("import.f.lore")}>{on === 0 ? t("import.none") : t("import.loreN", { count: on })}{lore.length > on && t("import.loreOff", { count: lore.length - on })}</Line>
              <Line name={t("import.f.sprites")}>{t(parsed.avatar_url ? "import.noSprites" : "import.noPicture")}</Line>
              {(maker || notes) && (
                <Line name={t("import.f.maker")}>
                  {maker}
                  {notes && <span className="i-notes">{notes}</span>}
                </Line>
              )}
            </dl>
          </div>
        )}
        {instruction && !twin && (
          <div className="c-note i-hidden">
            <button type="button" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
              <Icon name="warn" size={22} />
              <b>{t("import.hidden")}</b>
              <span className="c-link">{showHidden ? t("import.fold") : t("import.look")}</span>
            </button>
            {showHidden && <p>{instruction}</p>}
            <label className="c-check">
              <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
              {t("import.useHidden")}
            </label>
          </div>
        )}
        {namesake && !twin && (
          <div className="c-stack" style={{ gap: 8 }} role="radiogroup" aria-label={t("import.how")}>
            {(["update", "another"] as const).map((k) => (
              <label key={k} className="i-radio">
                <input type="radio" name="how" checked={how === k} disabled={k === "another" && taken} onChange={() => setHow(k)} />
                <span>
                  <b>{t(`import.how.${k}`, { name: d.name })}</b>
                  <small>{t(`import.how.${k}b`, { name: d.name })}</small>
                </span>
              </label>
            ))}
          </div>
        )}
        {!namesake && app.worlds.length > 0 && (
          <div>
            <span className="c-label" aria-hidden="true">{t("import.world")}</span>
            <Menu bare width={260} label={t("import.world")} value={world} onChange={setWorld} options={[{ value: "", label: t("import.noWorld") }, ...app.worlds.map((w) => ({ value: w.id, label: w.name, hint: w.description?.slice(0, 40) }))]} />
          </div>
        )}
        {error && (
          <p role="alert" className="c-note">
            {error}
          </p>
        )}
        <div className="c-row">
          {!twin && (
            <button type="button" className="c-btn solid" disabled={busy} onClick={() => void add(false)}>
              {busy ? t("import.adding") : t(!namesake ? "import.add" : update ? "import.update" : "import.addAnother", { name: d.name })}
            </button>
          )}
          {!namesake && (
            <button type="button" className="c-btn" disabled={busy} onClick={() => void add(true)}>
              {t("import.addPlay")}
            </button>
          )}
          {twin && (
            <To to={{ view: "character", id: twin.id }} className="c-btn solid">
              {t("import.open", { name: d.name })}
            </To>
          )}
          <button type="button" className="c-link" disabled={busy} onClick={onSkip}>
            {t("import.skip")}
          </button>
        </div>
      </section>
    </>
  );
}

const diff = (t: ReturnType<typeof useI18n>["t"], was: number, now: number) => (now > was ? t("import.more", { count: now - was, all: now }) : now < was ? t("import.fewer", { count: was - now, all: now }) : t("import.nowN", { count: now }));

/** A card's line with actions set apart from speech. */
export function Spoken({ text }: { text: string }) {
  return (
    <div className="v-line" style={{ fontSize: 20 }}>
      {splitBeats(text).map((b, i) => (
        <p key={i} style={{ margin: 0 }}>
          {b.parts.map((p, j) => (
            <span key={j} className={p.action ? "act" : undefined}>
              {p.text}{" "}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

export function Swatches({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="i-swatches" role="group" aria-label={t("import.color")}>
      {CARD_COLORS.map((c) => (
        <button key={c.id} type="button" aria-label={t(`color.${c.id}`)} aria-pressed={c.hex === value} style={{ background: c.hex }} onClick={() => onChange(c.hex)}>
          {c.hex === value && <Icon name="check" size={22} />}
        </button>
      ))}
    </div>
  );
}

function Bad({ item, onFiles, onSkip }: { item: Item; onFiles: (f: File[]) => void; onSkip: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <div style={tagColor("#D5D3E2")}>
        <Poster name={item.file} intro={t(`import.bad.${item.bad ?? "broken"}`)} meta="" picture={item.thumb ? <img className="cover" src={item.thumb} alt={item.file} /> : <Portrait who={{ id: "", name: "?" }} />} />
      </div>
      <section className="c-panel c-stack">
        <div>
          <h2 className="i-head">{t(`import.bad.${item.bad ?? "broken"}T`)}</h2>
          <p>{t(`import.bad.${item.bad ?? "broken"}B`)}</p>
        </div>
        {item.bad !== "broken" && (
          <div>
            <h3 className="c-h2" style={{ marginBottom: 10 }}>{t("import.ifCard")}</h3>
            <dl className="i-lines">
              <Line name={t("import.shot")}>{t("import.shotB")}</Line>
              <Line name={t("import.sent")}>{t("import.sentB")}</Line>
              <Line name={t("import.other")}>{t("import.otherB")}</Line>
            </dl>
          </div>
        )}
        <div className="c-row">
          <FileButton accept=".png,.json" multiple className="c-btn solid" onFiles={onFiles}>
            {t("import.another")}
          </FileButton>
          <button type="button" className="c-btn" onClick={onSkip}>
            {t("import.drop")}
          </button>
        </div>
      </section>
    </>
  );
}

function Done({ item, next, left, onNext }: { item: Item; next?: Item; left: number; onNext: () => void }) {
  const { t } = useI18n();
  const app = useApp();
  const { character: c, updated } = item.done!;
  return (
    <main className="i-done c-dots" style={tagColor(castColor(c))}>
      <div className="i-landed c-art" style={tagColor(castColor(c))}>
        <Portrait who={c} alt={c.name} />
      </div>
      <div role="status">
        <h1>{t(updated ? "import.doneUpdated" : "import.doneNew", { name: c.name })}</h1>
        <p>{updated ? t("import.doneUpdatedB", { count: savesWith(app.sessions, c.id).length }) : t("import.doneNewB")}</p>
        <div className="c-row">
          <To to={{ view: "start", id: c.id }} className="c-btn solid">
            {t("home.start")}
          </To>
          <To to={{ view: "character", id: c.id }} className="c-btn">
            {t("import.open", { name: c.name })}
          </To>
        </div>
        {next ? (
          <div className="i-left">
            <span>{t("import.left", { count: left, name: next.parsed?.card.data.name ?? next.file })}</span>
            <button type="button" className="c-btn sm" onClick={onNext}>
              {t("import.next")}
            </button>
          </div>
        ) : (
          <p>
            <To to={{ view: "library" }} className="c-link">
              {t("import.allDone")}
            </To>
          </p>
        )}
      </div>
    </main>
  );
}
