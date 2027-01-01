// Dates on memories: servers send ISO text, seconds or milliseconds.
import { isoOf } from "../src/lib/memory/when";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`  ${ok ? "ok " : "BAD"} ${name}${ok ? "" : ` got ${String(got)}, want ${String(want)}`}`);
};

const iso = "2026-12-10T10:00:00.000Z";
const ms = Date.parse(iso);
eq("ISO text stays", isoOf(iso), iso);
eq("seconds", isoOf(ms / 1000), iso);
eq("milliseconds", isoOf(ms), iso);
eq("seconds as text", isoOf(String(ms / 1000)), iso);
eq("missing", isoOf(undefined), undefined);
eq("empty", isoOf(""), undefined);
eq("zero means unknown", isoOf(0), undefined);
eq("nonsense", isoOf("yesterday-ish"), undefined);

console.log(failed ? `\n--- FAIL: when (${failed}) ---` : "\n--- PASS: when ---");
process.exit(failed ? 1 : 0);
