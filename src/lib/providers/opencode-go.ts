// Go is subscription-backed. Never fall back to the pay-as-you-go endpoint.
// https://opencode.ai/docs/console/go/#endpoints
const GO_ROOT = "https://opencode.ai/inference/go";
export const OPENCODE_GO_BASE = `${GO_ROOT}/openai/v1`;
export const OPENCODE_GO_MODELS = `${GO_ROOT}/v1/models`;

/** Accept the Go root copied from the docs as well as the OpenAI-compatible base URL. */
export function normalizeOpenCodeGoBase(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (base === GO_ROOT || base === `${GO_ROOT}/v1`) return OPENCODE_GO_BASE;
  return base;
}

/** Match the endpoint, not an editable display name or a model shared by other hosts. */
export function isOpenCodeGo(baseUrl?: string): boolean {
  return normalizeOpenCodeGoBase(baseUrl ?? "") === OPENCODE_GO_BASE;
}

// Go expects the client's own identity and one stable ID per conversation.
// Use a separate ID for a standalone call such as a connection test.
export function goChatHeaders(sessionId?: string | null): Record<string, string> {
  return {
    "user-agent": `Chronicler/${typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev"}`,
    "x-opencode-session": sessionId || crypto.randomUUID(),
  };
}

/** Go translates text models across protocols. The public catalog also contains
 *  decision/embedding models, region-blocked entries and free-only models. */
export function isGoChatModel(model: Record<string, unknown>): boolean {
  const go = model.go as { unavailable_in_region?: boolean; monthly_usage?: unknown } | undefined;
  return model.type === "chat" && !go?.unavailable_in_region && go?.monthly_usage !== null;
}
