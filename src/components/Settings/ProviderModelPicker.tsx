import { useI18n } from "../../lib/i18n";
// "Load models" for a provider: asks the server what it has and lets you click one.
// Works for Ollama, OpenAI-compatible servers (vLLM, llama.cpp incl. Vulkan builds, LM Studio,
// Ollama's /v1, OpenRouter…), Anthropic and Gemini — see lib/providers/list-models.ts.

import { useState } from "react";
import type { ProviderConfigEntry } from "../../lib/config";
import { listModels, type ListKind, type ModelList } from "../../lib/providers/list-models";
import { isOpenCodeGo } from "../../lib/providers/opencode-go";
import type { TestResult } from "../../lib/providers/test-connection";

const DEFAULT_BASE: Record<ListKind, string> = {
  ollama: "http://host.docker.internal:11434",
  "openai-compat": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

export function ProviderModelPicker({
  provider,
  onPick,
  onTest,
}: {
  provider: ProviderConfigEntry;
  onPick: (model: string) => void;
  /** Makes one real call with this provider's current (even unsaved) settings. */
  onTest?: (p: ProviderConfigEntry) => Promise<TestResult>;
}) {
  const { t: tr } = useI18n();
  const [state, setState] = useState<ModelList | "loading" | null>(null);
  const [test, setTest] = useState<TestResult | "testing" | null>(null);
  async function runTest() {
    if (!onTest) return;
    setTest("testing");
    setTest(await onTest(provider));
  }
  if (provider.kind === "mock") return null;
  const kind = provider.kind as ListKind;
  const go = kind === "openai-compat" && isOpenCodeGo(provider.base_url);
  const needsKey = go && !provider.api_key.trim();

  async function load() {
    setState("loading");
    setState(await listModels(kind, provider.base_url ?? DEFAULT_BASE[kind], provider.api_key ?? ""));
  }
  const missing = state && state !== "loading" && state.ok && provider.model.trim() !== "" && !state.models.some((m) => m.id === provider.model.trim());

  return (
    <div className="pt-0.5">
      <button
        type="button"
        onClick={() => void load()}
        disabled={state === "loading"}
        className="text-[11px] rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:border-emerald-500/60 disabled:opacity-50"
      >
        {state === "loading" ? tr("providerModelPicker.loading") : tr(go ? "provider.opencode-go.browse" : "providerModelPicker.loadModelsFromThisServer")}
      </button>
      {onTest && (
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={test === "testing" || provider.model.trim() === "" || needsKey}
          title={needsKey ? tr("provider.opencode-go.keyRequired") : undefined}
          className="ml-2 text-[11px] rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:border-emerald-500/60 disabled:opacity-50"
        >
          {test === "testing" ? tr("providerModelPicker.testing") : tr("providerModelPicker.testConnection")}
        </button>
      )}
      {test && test !== "testing" && (
        <div className="mt-1.5 text-[11px] leading-relaxed" role="status">
          {test.ok ? (
            <>
              <p className="text-emerald-300">
                {tr("providerModelPicker.works", {
                  model: provider.model, seconds: (test.ms / 1000).toFixed(1),
                  reply: test.reply ? ` “${test.reply}”` : "",
                })}
              </p>
              {test.note && <p className="text-amber-300">⚠ {test.note}</p>}
            </>
          ) : (
            <p className="text-amber-300">✗ {test.error}</p>
          )}
          {test.adapted.length > 0 && (
            <p className="text-neutral-400">{tr("providerModelPicker.adaptedForThisModelAndRemembered")} {test.adapted.join("; ")}.</p>
          )}
        </div>
      )}
      {state && state !== "loading" && !state.ok && (
        <p className="mt-1 text-[11px] leading-relaxed text-amber-300" role="status">
          ⚠ {state.reason}
        </p>
      )}
      {state && state !== "loading" && state.ok && (
        <div className="mt-1.5" role="status">
          {state.models.length === 0 ? (
            <p className="text-[11px] text-amber-300">{tr("providerModelPicker.connectedButTheServerListsNo")}</p>
          ) : (
            <>
              <p className={`text-[11px] ${missing ? "text-amber-300" : "text-emerald-300"}`}>
                {missing
                  ? tr("providerModelPicker.modelMissing", { model: provider.model, count: state.models.length })
                  : tr("providerModelPicker.availableModels", { count: state.models.length })}
              </p>
              <div className="mt-1 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {state.models.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPick(m.id)}
                    title={m.note ? `${m.id} · ${m.note}` : m.id}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      m.id === provider.model ? "border-emerald-500 text-emerald-200" : "border-neutral-700 text-neutral-200 hover:border-emerald-500/60"
                    }`}
                  >
                    {m.id}
                    {m.note ? <span className="ml-1 text-neutral-500">{m.note}</span> : null}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
