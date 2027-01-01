// Which way the page turns when another one opens.

import type { View } from "./route";

/** Forward, back, or the big curtain on the way into a story. */
export type Turn = "on" | "back" | "stage";

/** How far in a page is. Going to a lower number is coming back. */
const DEPTH: Record<View, number> = { welcome: 0, library: 1, worlds: 2, saves: 2, import: 2, settings: 2, character: 3, start: 4, chat: 5, journal: 6, backstage: 7 };

/** Null when it is the same page: a tab or another id doesn't turn. */
export function turnOf(from: View | undefined, to: View): Turn | null {
  if (from === to) return null;
  if (from && DEPTH[to] < DEPTH[from]) return "back";
  return to === "chat" ? "stage" : "on";
}
