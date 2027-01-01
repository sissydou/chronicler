/** Reads a model's "three things you could say" answer: one per line, with or
 *  without numbers, dashes, a preamble or repeats. */
export function parseSuggestions(reply: string, max = 3): string[] {
  const lines = reply.split("\n").map((l) => l.trim()).filter(Boolean);
  const marked = lines.filter((l) => /^(\d+\s*[.)、:：]|[-*•])\s*/.test(l));
  const source = marked.length > 0 ? marked : lines;
  const out: string[] = [];
  for (const line of source) {
    const text = line.replace(/^(\d+\s*[.)、:：]|[-•]|\*(?=\s))\s*/, "").trim();
    if (text && !out.includes(text)) out.push(text);
    if (out.length === max) break;
  }
  return out;
}
