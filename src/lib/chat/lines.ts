// What the visual-novel view reads out: everything said since the player last
// spoke, cut into lines, including the reply that is still being written.

import { splitBeats, type Beat } from "../art/beats";
import type { ChatTurn } from "../orchestrator/types";

export interface Line {
  turnId: string;
  /** Who says it. Missing when the narrator does. */
  speaker?: string;
  /** Whose reply the line is part of, so their picture stays during actions. */
  turnSpeaker?: string;
  beat: Beat;
}

export interface Streaming {
  text: string;
  speaker: string;
  /** The turn it is another version of. */
  replaces?: string;
  /** The turn it continues. */
  extends?: string;
}

export interface Scene {
  /** Changes when the player speaks. */
  scene: string;
  lines: Line[];
  /** The line being written right now, or -1. */
  writing: number;
}

export const STREAM_ID = "streaming";

function cut(id: string, role: ChatTurn["role"], speaker: string, content: string): Line[] {
  const cast = role === "assistant";
  return splitBeats(content).map((beat) => ({
    turnId: id,
    speaker: cast && !beat.narration ? speaker : undefined,
    turnSpeaker: cast ? speaker : undefined,
    beat,
  }));
}

export function linesOf(turns: readonly ChatTurn[], streaming?: Streaming): Scene {
  const from = turns.reduce((at, t, i) => (t.role === "user" ? i + 1 : at), 0);
  const lines: Line[] = [];
  let writing = -1;
  const live = () => {
    if (!streaming?.text) return;
    lines.push(...cut(STREAM_ID, "assistant", streaming.speaker, streaming.text));
    writing = lines.length - 1;
  };
  let placed = false;
  for (const t of turns.slice(from)) {
    if (streaming?.text && streaming.replaces === t.id) {
      live();
      placed = true;
      continue;
    }
    lines.push(...cut(t.id, t.role, t.speaker, t.content));
    if (streaming?.extends === t.id) {
      live();
      placed = true;
    }
  }
  if (!placed) live();
  return { scene: turns[from - 1]?.id ?? turns[0]?.session_id ?? "", lines, writing };
}

/** The line to open on. */
export function startAt(scene: Scene, { opened, fresh }: { opened: boolean; fresh: boolean }): number {
  return opened && !fresh ? Math.max(0, scene.lines.length - 1) : 0;
}

/** How long a line stays when lines play by themselves. */
export function nextDelay(text: string): number {
  const wide = text.match(/[\u2e80-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  return Math.min(12000, 1500 + wide * 130 + (text.length - wide) * 45);
}
