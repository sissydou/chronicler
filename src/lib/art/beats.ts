// Cuts a reply into the lines a visual novel shows one at a time. Roleplay
// replies mark actions with *asterisks*; prose writers put speech in quotation
// marks instead. Both are understood, and nothing in the text is dropped.

export interface BeatPart {
  text: string;
  /** Narration or stage direction, as opposed to something said aloud. */
  action: boolean;
}

export interface Beat {
  parts: BeatPart[];
  /** Nobody speaks in this beat, so it carries the narrator's name. */
  narration: boolean;
}

/** About three lines of the dialogue box. A Chinese character counts double. */
const MAX_WIDTH = 170;

const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/g;
const width = (s: string) => s.length + (s.match(WIDE)?.length ?? 0);

/** Sentence ends, keeping the closing quote with the sentence it closes. A dot
 *  only ends a sentence when a space follows, so 3.50 stays in one piece. */
function sentences(text: string): string[] {
  return text.match(/[\s\S]+?(?:[。！？…]+[”"』」）)]*|[.!?]+[”"')]*(?=\s)\s*|$)/g)?.filter((s) => s !== "") ?? [];
}

function partsOf(paragraph: string): BeatPart[] {
  const text = paragraph.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1");
  const out: BeatPart[] = [];
  const push = (t: string, action: boolean) => {
    if (t) out.push({ text: t, action });
  };
  if (text.includes("*")) {
    // Odd pieces were between asterisks; an unclosed one is still streaming in.
    text.split("*").forEach((piece, i) => push(piece, i % 2 === 1));
  } else if (/[“「『][^”」』]*/.test(text) || /(^|\s)"[^"]+"/.test(text)) {
    let last = 0;
    for (const m of text.matchAll(/“[^”]*”?|「[^」]*」?|『[^』]*』?|"[^"]*"?/g)) {
      push(text.slice(last, m.index), true);
      push(m[0], false);
      last = (m.index ?? 0) + m[0].length;
    }
    push(text.slice(last), true);
  } else {
    push(text, false);
  }
  return out.filter((p) => p.text.trim() !== "");
}

const toBeat = (parts: BeatPart[]): Beat => ({
  parts: parts.map((p, i) => ({ ...p, text: trimEnds(p.text, i === 0, i === parts.length - 1) })),
  narration: parts.every((p) => p.action),
});

function trimEnds(text: string, first: boolean, last: boolean): string {
  let t = text.replace(/\s+/g, " ");
  if (first) t = t.trimStart();
  if (last) t = t.trimEnd();
  return t.trim() === "" ? "" : t.trim();
}

export function splitBeats(content: string): Beat[] {
  const beats: Beat[] = [];
  for (const paragraph of content.split(/\n\s*\n|\n/)) {
    let current: BeatPart[] = [];
    let size = 0;
    const flush = () => {
      if (current.length > 0) beats.push(toBeat(current));
      current = [];
      size = 0;
    };
    for (const part of partsOf(paragraph)) {
      for (const s of sentences(part.text)) {
        const w = width(s);
        if (size > 0 && size + w > MAX_WIDTH) flush();
        const tail = current[current.length - 1];
        if (tail && tail.action === part.action) tail.text += s;
        else current.push({ text: s, action: part.action });
        size += w;
      }
    }
    flush();
  }
  return beats;
}
