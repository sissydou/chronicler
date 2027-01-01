// The seven card colours. Each is light enough for dark ink to sit on, so a
// character's name tag reads the same whichever one they get.

export const CARD_COLORS = [
  { id: "mustard", hex: "#FFCB45" },
  { id: "mint", hex: "#45CDB4" },
  { id: "peach", hex: "#FF86AC" },
  { id: "sky", hex: "#5DB9FF" },
  { id: "grass", hex: "#9AD65A" },
  { id: "wisteria", hex: "#C9A8FF" },
  { id: "orange", hex: "#FF9E62" },
] as const;

export const CARD_INK = "#1D1A33";

const BY_DEMO: Record<string, string> = {
  ren: "#FFCB45",
  adira: "#45CDB4",
  vex: "#FF86AC",
  mei: "#5DB9FF",
  brennan: "#9AD65A",
  whitstable: "#C9A8FF",
  marcus: "#FF9E62",
};

export const demoColor = (key: string): string => BY_DEMO[key] ?? CARD_COLORS[0].hex;

/** The character's own colour, or one picked from their id that never changes. */
export function colorFor(c: { id: string; name: string; color?: string }): string {
  if (c.color) return c.color;
  const seed = Array.from(c.id + c.name).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return CARD_COLORS[seed % CARD_COLORS.length].hex;
}
