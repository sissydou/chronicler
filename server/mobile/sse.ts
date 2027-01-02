// Server-Sent Events (SSE) helper for streaming chat replies to iOS.
// Designed so client disconnects (e.g. iPhone locking / backgrounding) do NOT
// throw or abort the caller — writes become safe no-ops after disconnect.

import type { ServerResponse } from "node:http";

export class SseStream {
  private closed = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly res: ServerResponse, heartbeatMs = 15_000) {
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.flushHeaders?.();

    res.on("close", () => {
      this.closed = true;
      this.stopHeartbeat();
    });

    if (heartbeatMs > 0) {
      this.heartbeat = setInterval(() => {
        if (this.closed || this.res.writableEnded) {
          this.stopHeartbeat();
          return;
        }
        try {
          this.res.write(": ping\n\n");
        } catch {
          this.closed = true;
          this.stopHeartbeat();
        }
      }, heartbeatMs);
      this.heartbeat.unref?.();
    }
  }

  get isClosed(): boolean {
    return this.closed || this.res.writableEnded;
  }

  send(event: string, data: unknown): void {
    if (this.isClosed) return;
    try {
      const payload = typeof data === "string" ? data : JSON.stringify(data);
      this.res.write(`event: ${event}\ndata: ${payload}\n\n`);
    } catch {
      this.closed = true;
      this.stopHeartbeat();
    }
  }

  end(): void {
    this.stopHeartbeat();
    if (!this.isClosed) {
      try {
        this.res.end();
      } catch {
        // already closed
      }
    }
    this.closed = true;
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }
}
