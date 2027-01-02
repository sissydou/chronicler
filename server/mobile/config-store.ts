// Server-side configuration store for the Mobile API (/api/v1/*).
//
// Stored in `<dataDir>/server-config.json` (mode 0600) — intentionally kept
// completely separate from `server/storage.mjs` KV so browser sync never
// receives or touches API keys (preserving storage.mjs DENY_KEYS guarantees).

import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  defaultConfig,
  withKnownKeys,
  withoutKeys,
  type ChroniclerConfig,
  type ProviderConfigEntry,
} from "../../src/lib/config";

export interface RedactedProviderEntry extends Omit<ProviderConfigEntry, "api_key"> {
  has_api_key: boolean;
  api_key_last4?: string;
}

export interface RedactedConfig extends Omit<ChroniclerConfig, "providers"> {
  providers: RedactedProviderEntry[];
}

export interface ServerConfigStoreOptions {
  dataDir: string;
  yantrikdbUrl: string;
  yantrikdbToken?: string;
  yantrikdbMode?: "mcp" | "memory";
}

export class ServerConfigStore {
  private readonly filePath: string;
  private cached: ChroniclerConfig | null = null;
  private persistedOnDisk: boolean | null = null;
  private writeLock: Promise<void> = Promise.resolve();

  constructor(private readonly opts: ServerConfigStoreOptions) {
    this.filePath = join(opts.dataDir, "server-config.json");
  }

  /** True once server-config.json has been explicitly written on disk (by Web or iOS). */
  async exists(): Promise<boolean> {
    if (this.persistedOnDisk !== null) return this.persistedOnDisk;
    try {
      await readFile(this.filePath, "utf8");
      this.persistedOnDisk = true;
    } catch {
      this.persistedOnDisk = false;
    }
    return this.persistedOnDisk;
  }

  private buildDefaults(): ChroniclerConfig {
    const base = defaultConfig();
    const mode = this.opts.yantrikdbMode ?? (this.opts.yantrikdbUrl ? "mcp" : "memory");
    return {
      ...base,
      yantrikdb:
        mode === "mcp"
          ? {
              kind: "mcp",
              mcp: {
                kind: "streamable-http",
                url: this.opts.yantrikdbUrl,
                ...(this.opts.yantrikdbToken ? { authToken: this.opts.yantrikdbToken } : {}),
              },
            }
          : { kind: "memory" },
    };
  }

  async load(): Promise<ChroniclerConfig> {
    if (this.cached) return this.cached;
    const defaults = this.buildDefaults();
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<ChroniclerConfig>;
      const merged: ChroniclerConfig = {
        ...defaults,
        ...parsed,
        // Keep server's configured YantrikDB connection authoritative unless explicitly overridden.
        yantrikdb: parsed.yantrikdb ?? defaults.yantrikdb,
        providers: Array.isArray(parsed.providers) ? parsed.providers : defaults.providers,
      };
      if (!merged.user_personas || merged.user_personas.length === 0) {
        merged.user_personas = [{ id: "default", name: "You" }];
        merged.active_persona_id = merged.active_persona_id ?? "default";
      }
      this.cached = merged;
      this.persistedOnDisk = true;
      return merged;
    } catch {
      this.cached = defaults;
      this.persistedOnDisk = false;
      return defaults;
    }
  }

  async save(cfg: ChroniclerConfig): Promise<ChroniclerConfig> {
    const run = async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
      await writeFile(tmp, JSON.stringify(cfg, null, 2), { encoding: "utf8", mode: 0o600 });
      await chmod(tmp, 0o600).catch(() => undefined);
      await rename(tmp, this.filePath);
      this.cached = cfg;
      this.persistedOnDisk = true;
    };
    const next = this.writeLock.then(run, run);
    this.writeLock = next.catch(() => undefined);
    await next;
    return cfg;
  }

  /** Merge a partial update from PUT /api/v1/config.
   *  Preserves existing API keys when omitted so clients never need to re-send
   *  secrets to tweak temperature or model. From a client that isn't `trusted`,
   *  a provider that moves to another address loses its key: otherwise moving it
   *  to one's own server would be a way to collect the key. */
  async patch(patch: Partial<ChroniclerConfig>, { trusted = true } = {}): Promise<ChroniclerConfig> {
    const cur = await this.load();
    const filled = withKnownKeys({ ...patch, providers: Array.isArray(patch.providers) ? patch.providers : undefined }, cur, trusted);
    const next: ChroniclerConfig = {
      ...cur,
      ...filled,
      // What a client was told about a key is not a setting.
      providers: filled.providers?.map(({ has_api_key: _has, api_key_last4: _last4, ...p }: ProviderConfigEntry & Partial<RedactedProviderEntry>) => p) ?? cur.providers,
    };
    // Ensure yantrikdb stays valid
    if (!next.yantrikdb || (next.yantrikdb.kind !== "mcp" && next.yantrikdb.kind !== "memory")) {
      next.yantrikdb = cur.yantrikdb;
    }
    return this.save(next);
  }
}

export function redactConfig(cfg: ChroniclerConfig): RedactedConfig {
  return {
    ...withoutKeys(cfg),
    providers: cfg.providers.map(({ api_key, ...rest }) => {
      const trimmed = (api_key ?? "").trim();
      return {
        ...rest,
        has_api_key: trimmed.length > 0,
        ...(trimmed.length >= 4 ? { api_key_last4: trimmed.slice(-4) } : {}),
      };
    }),
  };
}
