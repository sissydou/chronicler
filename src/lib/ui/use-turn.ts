import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { readPref } from "./prefs";
import type { View } from "./route";
import { turnOf, type Turn } from "./turn";

const canTurn = () =>
  typeof document.startViewTransition === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && readPref("page-turn", ["on", "off"]) === "on";

/** How long the old page stays up for a new one that is still being fetched. */
const PATIENCE = 250;

/** Turns the page when `want` changes. Until the browser has a picture of the
 *  old page, that page keeps getting the `app` it was drawn with. Where pages
 *  can't turn, or the player doesn't want it, the new one is simply there. */
export function useTurn<T>(app: T, want: View | undefined, fresh: RefObject<boolean>, arrival: (view: View) => Promise<unknown> | undefined): { app: T; view: View | undefined; turn: Turn | null } {
  const [view, setView] = useState(want);
  const [turn, setTurn] = useState<Turn | null>(null);
  const wanted = useRef(want);
  const before = useRef(app);
  const turning = view !== want;
  if (turning && !canTurn()) setView(want);
  if (!turning) before.current = app;

  useLayoutEffect(() => {
    wanted.current = want;
    if (view === want || !want) return;
    const kind = turnOf(view, want);
    const root = document.documentElement;
    const t = document.startViewTransition(async () => {
      await Promise.race([arrival(want), new Promise((go) => window.setTimeout(go, PATIENCE))]);
      flushSync(() => {
        setView(wanted.current);
        setTurn(kind);
      });
    });
    root.dataset.turn = kind ?? "";
    // The bands start when the pictures do, so the two edges stay together.
    t.ready.then(() => (root.dataset.turning = "")).catch(() => undefined);
    const over = () => {
      if (wanted.current !== want) return;
      delete root.dataset.turn;
      delete root.dataset.turning;
      setTurn(null);
    };
    t.finished.then(over, over);
    // `view` is what this effect changes, not what it waits for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  useLayoutEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    window.scrollTo(0, 0);
  }, [fresh, view]);

  return { app: turning ? before.current : app, view, turn };
}
