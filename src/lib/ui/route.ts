// Page addresses. The app is one page; which screen it shows lives in the URL
// hash so that Back works, a reload stays put and a screen can be linked to.
//   #/library   #/character/<id>/<tab>   #/chat/<session id>   #/settings/<tab>

export const VIEWS = [
  "library",
  "chat",
  "welcome",
  "start",
  "import",
  "character",
  "worlds",
  "saves",
  "journal",
  "backstage",
  "settings",
] as const;
export type View = (typeof VIEWS)[number];

export interface Route {
  view: View;
  /** Character, world or session id, depending on the view. */
  id?: string;
  tab?: string;
}

/** Views whose first segment is an id; for the others it is a tab. */
const HAS_ID: ReadonlySet<View> = new Set<View>(["character", "chat", "worlds", "start", "journal", "backstage"]);

export function parseRoute(hash: string): Route | null {
  if (!hash.startsWith("#/")) return null;
  let parts: string[];
  try {
    parts = hash.slice(2).split("/").map(decodeURIComponent);
  } catch {
    return null;
  }
  const view = parts[0] as View;
  if (!VIEWS.includes(view)) return null;
  const route: Route = { view };
  if (HAS_ID.has(view)) {
    if (parts[1]) route.id = parts[1];
    if (parts[2]) route.tab = parts[2];
  } else if (parts[1]) {
    route.tab = parts[1];
  }
  return route;
}

export function formatRoute(route: Route): string {
  const parts: string[] = [route.view];
  if (HAS_ID.has(route.view)) {
    if (route.id || route.tab) parts.push(encodeURIComponent(route.id ?? ""));
    if (route.tab) parts.push(encodeURIComponent(route.tab));
  } else if (route.tab) {
    parts.push(encodeURIComponent(route.tab));
  }
  return "#/" + parts.join("/");
}
