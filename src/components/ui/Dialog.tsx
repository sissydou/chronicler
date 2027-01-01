import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";

/** A modal box. The browser's <dialog> keeps focus inside and the page behind
 *  it inert; Esc closes only the box, not whatever is under it. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="c-dialog"
      style={wide ? { width: "min(760px, calc(100vw - 32px))" } : undefined}
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
        }
      }}
    >
      <h2 className="c-h2">{title}</h2>
      {children}
    </dialog>
  );
}

interface Ask {
  title: string;
  body?: ReactNode;
  /** What the confirming button says, e.g. "Delete". */
  action: string;
  danger?: boolean;
}
interface AskText extends Omit<Ask, "danger"> {
  value?: string;
  placeholder?: string;
  /** Allow an empty answer. */
  optional?: boolean;
}
interface Asker {
  confirm: (q: Ask) => Promise<boolean>;
  text: (q: AskText) => Promise<string | null>;
}

const AskContext = createContext<Asker | null>(null);

export function useAsk(): Asker {
  const ask = useContext(AskContext);
  if (!ask) throw new Error("useAsk must be used inside AskProvider");
  return ask;
}

type Open = { q: Ask; kind: "confirm"; done: (v: boolean) => void } | { q: AskText; kind: "text"; done: (v: string | null) => void };

/** Yes/no and one-line questions in the app's own look, in place of the
 *  browser's confirm() and prompt(). */
export function AskProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Open | null>(null);
  const [text, setText] = useState("");
  const confirm = useCallback((q: Ask) => new Promise<boolean>((done) => setOpen({ q, kind: "confirm", done })), []);
  const askText = useCallback(
    (q: AskText) =>
      new Promise<string | null>((done) => {
        setText(q.value ?? "");
        setOpen({ q, kind: "text", done });
      }),
    []
  );
  const [asker] = useState<Asker>(() => ({ confirm, text: askText }));

  const close = (yes: boolean) => {
    if (!open) return;
    setOpen(null);
    if (open.kind === "confirm") open.done(yes);
    else open.done(yes ? text.trim() : null);
  };
  const blocked = open?.kind === "text" && !open.q.optional && !text.trim();

  return (
    <AskContext.Provider value={asker}>
      {children}
      {open && (
        <Dialog title={open.q.title} onClose={() => close(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!blocked) close(true);
            }}
          >
            {open.q.body && <div style={{ marginTop: 8 }}>{open.q.body}</div>}
            {open.kind === "text" && (
              <input
                className="c-field"
                style={{ marginTop: 16 }}
                aria-label={open.q.title}
                autoFocus
                value={text}
                placeholder={open.q.placeholder}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setText(e.target.value)}
              />
            )}
            <div className="c-dialog-foot">
              <button type="button" className="c-btn sm" autoFocus={open.kind === "confirm"} onClick={() => close(false)}>
                {t("common.cancel")}
              </button>
              <button type="submit" disabled={blocked} className={`c-btn sm solid${open.kind === "confirm" && open.q.danger ? " danger" : ""}`}>
                {open.q.action}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </AskContext.Provider>
  );
}
