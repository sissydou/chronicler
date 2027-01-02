import type { IncomingMessage, ServerResponse } from "node:http";

/** Subset of server/storage.mjs Storage used by the Mobile API. */
export interface StorageLike {
  dir: string;
  get(key: string): Promise<{
    key: string;
    value: string | null;
    rev: number;
    deleted: boolean;
    updated_at: string;
  } | null>;
  put(
    key: string,
    value: string,
    opts?: { base_rev?: number; force?: boolean; deleted?: boolean }
  ): Promise<{
    ok: boolean;
    status: number;
    rev?: number;
    error?: string;
    conflict?: boolean;
  }>;
  putAttachment(
    hash: string,
    buf: Buffer
  ): Promise<{
    ok: boolean;
    status: number;
    existed?: boolean;
    error?: string;
  }>;
  getAttachment(hash: string): Promise<{ buf: Buffer; mime: string } | null>;
  listAttachments(): Promise<{ hashes: string[]; bytes: number }>;
  info(): {
    dir: string;
    keys: number;
    tombstones: number;
    bytes: number;
    max_bytes: number;
  };
}

export interface MobileApiOptions {
  storage: StorageLike;
  appVersion: string;
  yantrikdbUrl: string;
  yantrikdbToken?: string;
  /** Optional explicit token override (defaults to process.env.CHRONICLER_API_TOKEN). */
  apiToken?: string;
  /** Override YantrikDB mode (e.g. "memory" in unit tests). */
  yantrikdbMode?: "mcp" | "memory";
}

export type MobileHandler = (
  req: IncomingMessage,
  res: ServerResponse
) => Promise<boolean>;
