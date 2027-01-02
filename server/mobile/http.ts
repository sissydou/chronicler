// Reading requests and writing answers, shared by the Mobile API's routes.

import type { IncomingMessage, ServerResponse } from "node:http";

export const MAX_JSON_BYTES = 8 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

export function sendError(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { error: { code, message } });
}

export async function readBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooBig = false;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) tooBig = true;
      else chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooBig) {
        reject(Object.assign(new Error(`Payload exceeds ${maxBytes} bytes`), { status: 413, code: "PAYLOAD_TOO_LARGE" }));
      } else {
        resolve(Buffer.concat(chunks));
      }
    });
    req.on("error", reject);
  });
}

export async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const buf = await readBuffer(req, MAX_JSON_BYTES);
  if (buf.length === 0) return {} as T;
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    throw Object.assign(new Error("Invalid JSON request body"), { status: 400, code: "BAD_REQUEST" });
  }
}
