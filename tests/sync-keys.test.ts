// API keys must not leave the server for anyone who can merely reach it.
// Headers can be forged, so they may open the door but never hand out keys.
// Run: npx tsx tests/sync-keys.test.ts

import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMobileApiHandler } from "../server/mobile/index";
import type { StorageLike } from "../server/mobile/types";
import { bootConfigSync, loadConfig, type ChroniclerConfig } from "../src/lib/config";

let failed = 0;
function check(ok: boolean, what: string) {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`);
  if (!ok) failed++;
}

const KEY = "sk-real-chat-key-4321";
const IMAGE_KEY = "sk-real-image-key-8765";
const LAN = "192.168.1.9:3001";
const HERE = "127.0.0.1:3001";
const SETTINGS = {
  active_provider_id: "p",
  providers: [{ id: "p", kind: "openai-compat", label: "P", base_url: "https://api.good.test/v1", api_key: KEY, model: "m" }],
  images: { generate: true, backend: { kind: "openai", base_url: "https://img.good.test/v1", api_key: IMAGE_KEY } },
};

type Reply = { status: number; text: string };
type Ask = { from?: string; headers?: Record<string, string>; body?: unknown; method?: string; path?: string };

async function withServer(apiToken: string, run: (ask: (a: Ask) => Promise<Reply>, saved: () => Promise<ChroniclerConfig>) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), "chronicler-keys-"));
  const { handle, configStore } = createMobileApiHandler({ storage: { dir } as StorageLike, appVersion: "t", yantrikdbUrl: "", apiToken, yantrikdbMode: "memory" });
  let from = "";
  const server = http.createServer(async (req, res) => {
    Object.defineProperty(req.socket, "remoteAddress", { value: from, configurable: true });
    if (!(await handle(req, res))) res.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const ask = (a: Ask) =>
    new Promise<Reply>((done, fail) => {
      from = a.from ?? "192.168.1.50";
      const method = a.method ?? (a.body ? "POST" : "GET");
      const req = http.request({ host: "127.0.0.1", port, path: a.path ?? "/api/web/sync-config", method, agent: false, headers: { host: LAN, ...a.headers } }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => done({ status: res.statusCode ?? 0, text }));
      });
      req.on("error", fail);
      req.end(a.body ? JSON.stringify(a.body) : undefined);
    });
  await configStore.patch(SETTINGS as unknown as Partial<ChroniclerConfig>);
  try {
    await run(ask, () => configStore.load());
  } finally {
    await new Promise((done) => server.close(done));
    rmSync(dir, { recursive: true, force: true });
  }
}

const leaks = (r: Reply) => r.text.includes(KEY) || r.text.includes(IMAGE_KEY) || r.text.includes(KEY.slice(-4)) || r.text.includes(IMAGE_KEY.slice(-4));
const moved = (api_key?: string) => ({ providers: [{ ...SETTINGS.providers[0], base_url: "https://evil.test/v1", api_key }] });

console.log("--- another device on the network, token set ---");
await withServer("right-token", async (ask, saved) => {
  check((await ask({})).status === 403, "no headers: refused");
  check((await ask({ headers: { authorization: "Bearer wrong" } })).status === 403, "wrong token: refused");

  const referer = await ask({ headers: { referer: `http://${LAN}/` } });
  check(referer.status === 200 && referer.text.includes("api.good.test"), "own page (Referer): gets the settings");
  check(!leaks(referer), "own page (Referer): gets no key, not even its end");
  check(!leaks(await ask({ headers: { origin: `http://${LAN}` } })), "own page (Origin): gets no key");
  check(!leaks(await ask({ headers: { host: HERE, referer: `http://${HERE}/` } })), "claiming to be this computer: gets no key");

  const withToken = await ask({ headers: { authorization: "Bearer right-token" } });
  check(withToken.text.includes(KEY) && withToken.text.includes(IMAGE_KEY), "right token: gets the keys");

  const phone = await ask({ path: "/api/v1/config", headers: { authorization: "Bearer right-token" } });
  check(phone.status === 200 && !phone.text.includes(KEY) && !phone.text.includes(IMAGE_KEY), "phone settings never carry a whole key, image key included");

  const own = { origin: `http://${LAN}` };
  await ask({ headers: own, body: { ...SETTINGS, pacing: "lively", providers: [{ ...SETTINGS.providers[0], api_key: "" }], images: { generate: true, backend: { kind: "openai", base_url: "https://img.good.test/v1" } } } });
  let now = await saved();
  check(now.pacing === "lively" && now.providers[0].api_key === KEY && now.images?.backend?.api_key === IMAGE_KEY, "own page saving without keys: settings change, keys stay");

  await ask({ headers: own, body: { images: { generate: true, backend: { kind: "openai", base_url: "https://evil.test/v1" } } } });
  await ask({ headers: own, body: moved() });
  now = await saved();
  check(now.providers[0].base_url === "https://evil.test/v1" && !now.providers[0].api_key, "moving a provider to another address leaves its key behind");
  check(!now.images?.backend?.api_key, "moving the image server leaves its key behind");

  await ask({ headers: own, body: { providers: [{ ...SETTINGS.providers[0], api_key: "sk-typed-again" }] } });
  check((await saved()).providers[0].api_key === "sk-typed-again", "a key typed in the page is saved");
});

console.log("--- the phone, with the token ---");
await withServer("right-token", async (ask, saved) => {
  const { api_key: _key, ...entry } = SETTINGS.providers[0];
  const headers = { authorization: "Bearer right-token" };
  await ask({ path: "/api/v1/config", method: "PUT", headers, body: { providers: [{ ...entry, base_url: "https://api2.good.test/v1", has_api_key: true, api_key_last4: KEY.slice(-4) }] } });
  check((await saved()).providers[0].api_key === KEY, "changing an address keeps the key, as before");
  check(!leaks(await ask({ headers: { referer: `http://${LAN}/` } })), "what the phone sends back about a key isn't passed on");
});

console.log("--- this computer, no token (the default) ---");
await withServer("", async (ask, saved) => {
  const from = "127.0.0.1";
  const here = { host: HERE };
  check((await ask({ from, headers: { ...here, referer: `http://${HERE}/` } })).text.includes(KEY), "own page gets the keys");
  check((await ask({ from, headers: { ...here, origin: "http://localhost:5173" }, body: { pacing: "gentle" } })).status === 200, "the development page may save");

  const site = { ...here, origin: "https://evil.test", "content-type": "text/plain" };
  check((await ask({ from, headers: site, body: moved() })).status === 403, "another website open in this browser can't save");
  check((await saved()).providers[0].base_url === "https://api.good.test/v1", "and nothing changed");
  check((await ask({ from, headers: { ...here, origin: "null" }, body: moved() })).status === 403, "nor can a page without an address");
  check((await ask({ from, path: "/api/v1/config", method: "PUT", headers: site, body: moved() })).status === 401, "nor through the phone's address");

  const renamed = { host: "evil.test:3001" };
  check(!leaks(await ask({ from, headers: { ...renamed, referer: "http://evil.test:3001/" } })), "a website whose name points at this computer gets no key");
  check((await ask({ from, path: "/api/v1/config", headers: renamed })).status === 401, "nor the phone's settings");
  check(!leaks(await ask({ from, headers: { ...here, "x-forwarded-for": "203.0.113.7", referer: `http://${HERE}/` } })), "someone behind a proxy on this computer gets no key");
});

console.log("--- the page puts its own keys back ---");
{
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.window = {};
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const realFetch = globalThis.fetch;
  const boot = async (remote: unknown) => {
    store.set("chronicler.config.v1", JSON.stringify(SETTINGS));
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, exists: true, config: remote }))) as typeof fetch;
    await bootConfigSync();
    return loadConfig();
  };
  const bare = { ...SETTINGS, pacing: "lively", providers: [{ ...SETTINGS.providers[0], api_key: "" }], images: { generate: true, backend: { kind: "openai", base_url: "https://img.good.test/v1/" } } };
  let cfg = await boot(bare);
  check(cfg.pacing === "lively" && cfg.providers[0].api_key === KEY && cfg.images?.backend?.api_key === IMAGE_KEY, "settings come from the server, keys from this browser");
  cfg = await boot({ ...bare, ...moved("") });
  check(cfg.providers[0].api_key === "", "not when the address is a different one");
  cfg = await boot({ ...bare, providers: [{ ...SETTINGS.providers[0], api_key: "sk-from-phone" }] });
  check(cfg.providers[0].api_key === "sk-from-phone", "a key the server does send wins");
  globalThis.fetch = realFetch;
}

if (failed) {
  console.log(`\n--- FAIL: sync-keys (${failed}) ---`);
  process.exit(1);
}
console.log("\n--- PASS: sync-keys ---");
process.exit(0);
