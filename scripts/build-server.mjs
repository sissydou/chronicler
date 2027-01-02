// Bundle server/mobile/index.ts into dist-server/mobile-api.mjs so
// `node server/index.mjs` can mount /api/v1/* without runtime TypeScript
// transpilation overhead.

import * as esbuild from "esbuild";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(__dirname, "..");
const ENTRY = join(ROOT, "server", "mobile", "index.ts");
const OUTFILE = join(ROOT, "dist-server", "mobile-api.mjs");

export async function buildMobileServer() {
  await mkdir(dirname(OUTFILE), { recursive: true });
  await esbuild.build({
    entryPoints: [ENTRY],
    outfile: OUTFILE,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    packages: "external",
    sourcemap: true,
    logLevel: "warning",
  });
  return OUTFILE;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildMobileServer()
    .then((out) => console.log(`[build-server] built ${out}`))
    .catch((err) => {
      console.error("[build-server] failed:", err);
      process.exit(1);
    });
}
