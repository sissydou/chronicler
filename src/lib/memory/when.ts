/** A date as ISO text, from whatever a memory server sends: ISO text, seconds
 *  or milliseconds. Undefined when there is none or it can't be read. */
export function isoOf(v: unknown): string | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  if (Number.isFinite(n)) return n > 0 ? new Date(n < 1e11 ? n * 1000 : n).toISOString() : undefined;
  if (typeof v !== "string" || !v.trim()) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}
