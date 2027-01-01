import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { formatRoute, parseRoute, type Route } from "./route";

/** The current page address and a way to change it. Null until the app has
 *  decided where to open (no address in the URL). `fresh` is true after a move
 *  that should start at the top of the page; Back keeps its place. */
export function useRoute(): { route: Route | null; go: (route: Route, opts?: { replace?: boolean }) => void; fresh: RefObject<boolean> } {
  const fresh = useRef(false);
  const [route, setRoute] = useState<Route | null>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHash = () => {
      const next = parseRoute(window.location.hash);
      fresh.current = false;
      if (next) setRoute(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((next: Route, opts: { replace?: boolean } = {}) => {
    const hash = formatRoute(next);
    const before = window.location.hash;
    if (hash !== window.location.hash) {
      const url = window.location.pathname + window.location.search + hash;
      if (opts.replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    }
    fresh.current = !opts.replace && parseRoute(before)?.view !== next.view;
    setRoute(next);
  }, []);

  return { route, go, fresh };
}
