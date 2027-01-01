import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./icons";

export interface MenuOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

interface Props<T extends string> {
  /** What is being chosen. Read out, and shown on top of the list. */
  label: string;
  value: T;
  options: readonly MenuOption<T>[];
  onChange: (value: T) => void;
  /** Words in front of the current choice, e.g. "I am". */
  prefix?: string;
  /** Shown instead of the current choice's label. */
  display?: ReactNode;
  dark?: boolean;
  /** Line the list up with the button's right edge. */
  end?: boolean;
  /** Give the list room for hints, however narrow the button is. */
  roomy?: boolean;
  /** Hide the heading when a visible label already sits next to the button. */
  bare?: boolean;
  width?: number | string;
  disabled?: boolean;
  id?: string;
}

/** A drop-down drawn by the app, so its list matches the page around it. Opens
 *  upwards when there is no room below. Arrow keys, Home/End and typing a
 *  letter move; Enter picks; Esc closes. */
export function Menu<T extends string>({
  label,
  value,
  options,
  onChange,
  prefix = "",
  display,
  dark,
  end,
  roomy,
  bare,
  width,
  disabled,
  id,
}: Props<T>) {
  const auto = useId();
  const listId = `${id ?? auto}-list`;
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    const list = root.current?.querySelector<HTMLElement>("[role=listbox]");
    (list?.querySelector<HTMLElement>("[aria-selected=true]") ?? list?.querySelector<HTMLElement>("[role=option]"))?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Keep the list on the screen, however close to its edge the button is.
  useLayoutEffect(() => {
    const list = open && root.current?.querySelector<HTMLElement>("[role=listbox]");
    if (!list) return;
    list.style.translate = "";
    const r = list.getBoundingClientRect();
    const room = document.documentElement.clientWidth - 8;
    const shift = r.right > room ? room - r.right : r.left < 8 ? 8 - r.left : 0;
    if (shift) list.style.translate = `${shift}px 0`;
  }, [open]);

  function show() {
    const box = button.current?.getBoundingClientRect();
    if (box) {
      const below = window.innerHeight - box.bottom;
      const above = box.top - (document.querySelector(".c-bar")?.getBoundingClientRect().bottom ?? 0);
      setUp(below < Math.min(360, options.length * 60 + 50) && above > below);
    }
    setOpen(true);
  }

  function hide() {
    setOpen(false);
    button.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      hide();
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        show();
      }
      return;
    }
    const items = [...(root.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    let to = -1;
    if (e.key === "ArrowDown") to = (at + 1) % items.length;
    else if (e.key === "ArrowUp") to = (at - 1 + items.length) % items.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = items.length - 1;
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      to = [...items.keys()].map((i) => (at + 1 + i) % items.length).find((i) => options[i].label.toLowerCase().startsWith(k)) ?? -1;
    }
    if (to >= 0) {
      e.preventDefault();
      items[to].focus();
    }
  }

  return (
    <div ref={root} className={`c-menu${dark ? " dark" : ""}`} style={{ width }} onKeyDown={onKeyDown}>
      <button
        ref={button}
        id={id}
        type="button"
        className="c-menu-btn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${prefix}${current?.label ?? ""}`}
        onClick={() => (open ? hide() : show())}
      >
        <span>
          {prefix}
          {display ?? current?.label ?? "—"}
        </span>
        <Icon name="down" size={18} />
      </button>
      {open && (
        <div id={listId} role="listbox" aria-label={label} className={`c-pop${up ? " up" : ""}${end ? " end" : ""}${roomy ? " roomy" : ""}`}>
          {!bare && (
            <p aria-hidden="true" className="c-pop-head">
              {label}
            </p>
          )}
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className="c-opt"
              onClick={() => {
                onChange(o.value);
                hide();
              }}
            >
              <span>
                <b>{o.label}</b>
                {o.hint && <small>{o.hint}</small>}
              </span>
              <span>{o.value === value && <Icon name="check" />}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
