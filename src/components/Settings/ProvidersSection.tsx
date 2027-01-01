import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { BackgroundModelHint } from "./BackgroundModelHint";
import { limitFrom } from "../../lib/limits";
import { guessThinkingStyle } from "../../lib/providers/thinking";
import { PROVIDER_TEMPLATES } from "../../lib/providers/templates";
import { isOpenCodeGo } from "../../lib/providers/opencode-go";
import type { ChroniclerConfig, ProviderConfigEntry } from "../../lib/config";
import type { TestResult } from "../../lib/providers/test-connection";
import {
  LabeledInput,
  LabeledSelect,
  NumInput,
  SettingsSectionHeading,
} from "./SettingsPrimitives";

interface ProvidersSectionProps {
  draft: ChroniclerConfig;
  onChange: (next: ChroniclerConfig) => void;
  onTestProvider?: (p: ProviderConfigEntry) => Promise<TestResult>;
}

export const ProvidersSection = memo(function ProvidersSection({
  draft,
  onChange,
  onTestProvider,
}: ProvidersSectionProps) {
  const { t: tr, localize } = useI18n();

  function updateProvider(id: string, patch: Partial<ProviderConfigEntry>) {
    onChange({
      ...draft,
      providers: draft.providers.map((p) =>
        p.id === id ? { ...p, ...patch } : p
      ),
    });
  }

  function addProviderFromTemplate(templateKey: string) {
    const tpl = PROVIDER_TEMPLATES.find((t) => t.key === templateKey);
    if (!tpl) return;
    const entry = tpl.build();
    if (draft.providers.some((p) => p.id === entry.id)) {
      entry.id = `${entry.id}-${Math.random().toString(36).slice(2, 5)}`;
    }
    onChange({
      ...draft,
      providers: [...draft.providers, entry],
      active_provider_id: entry.id,
    });
  }

  const realProvidersCount = draft.providers.filter(
    (p) => p.kind !== "mock"
  ).length;

  return (
    <div className="space-y-4">
      <SettingsSectionHeading
        title={tr("settings.llmProviders")}
        action={
          <select
            className="text-xs bg-neutral-900 border border-neutral-700 hover:border-emerald-500/60 text-neutral-200 rounded-lg px-2.5 py-1.5"
            value=""
            onChange={(e) => {
              const key = e.currentTarget.value;
              if (!key) return;
              addProviderFromTemplate(key);
              e.currentTarget.value = "";
            }}
            title={tr("settings.pickFromCommonProvidersBaseUrl")}
          >
            <option value="">{tr("settings.addProvider")}</option>
            {PROVIDER_TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {localize(`provider.${t.key}.label`, t.label)}
              </option>
            ))}
          </select>
        }
      />

      {realProvidersCount > 0 && (
        <div className="border border-neutral-800/90 rounded-xl p-3.5 bg-neutral-950/75">
          <LabeledSelect
            label={tr("settings.extractionProviderOptional")}
            value={draft.extraction_provider_id ?? ""}
            options={[
              { value: "", label: tr("settings.useActiveProvider") },
              ...draft.providers.map((p) => ({ value: p.id, label: p.label })),
            ]}
            onChange={(v) =>
              onChange({
                ...draft,
                extraction_provider_id: v || undefined,
              })
            }
          />
          <p className="text-[11px] text-neutral-400 leading-relaxed mt-2">
            {tr("settings.theFactExtractorRunsAfterEach")}
          </p>
        </div>
      )}

      <BackgroundModelHint value={draft} onChange={onChange} />

      <div className="space-y-3">
        {draft.providers.map((p) => {
          const isActive = draft.active_provider_id === p.id;
          return (
            <div
              key={p.id}
              className={`rounded-xl border p-4 transition-colors ${
                isActive
                  ? "border-emerald-500/80 bg-emerald-500/5"
                  : "border-neutral-800/90 bg-neutral-950/75"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <input
                    type="radio"
                    name="active-provider"
                    checked={isActive}
                    onChange={() =>
                      onChange({ ...draft, active_provider_id: p.id })
                    }
                    className="accent-emerald-500 shrink-0"
                  />
                  <input
                    className="bg-transparent text-sm font-semibold text-neutral-100 focus:outline-none min-w-0 flex-1 rounded px-1 -ml-1 hover:bg-neutral-900/60"
                    value={p.label}
                    onChange={(e) =>
                      updateProvider(p.id, { label: e.currentTarget.value })
                    }
                  />
                  <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-mono bg-neutral-900 border border-neutral-800 rounded px-1.5 py-0.5 shrink-0">
                    {p.kind}
                  </span>
                  {isActive && (
                    <span className="hidden sm:inline-flex shrink-0 text-[10px] uppercase tracking-wider font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2 py-0.5">
                      {tr("settings.activeBadge")}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...draft,
                      providers: draft.providers.filter((x) => x.id !== p.id),
                    })
                  }
                  className="text-xs text-neutral-500 hover:text-red-400 px-1.5 py-0.5 rounded hover:bg-red-950/40 shrink-0"
                >
                  {tr("common.remove")}
                </button>
              </div>

              {p.kind !== "mock" && (
                <div className="space-y-2.5">
                  {p.kind === "openai-compat" && isOpenCodeGo(p.base_url) && (
                    <p className="text-[11px] leading-relaxed text-amber-300 bg-amber-950/30 border border-amber-800/40 rounded-lg px-2.5 py-2">
                      {tr("provider.opencode-go.hint")}
                    </p>
                  )}

                  {(p.kind === "openai-compat" ||
                    p.kind === "ollama" ||
                    p.kind === "anthropic") && (
                    <LabeledInput
                      label={
                        p.kind === "anthropic"
                          ? tr("settings.baseUrlOptionalEmptyUsesApi")
                          : tr("settings.baseUrl")
                      }
                      value={p.base_url ?? ""}
                      onChange={(v) => updateProvider(p.id, { base_url: v })}
                    />
                  )}

                  <LabeledInput
                    label={tr("settings.model")}
                    value={p.model}
                    onChange={(v) => updateProvider(p.id, { model: v })}
                  />

                  <ProviderModelPicker
                    provider={p}
                    onPick={(m) => updateProvider(p.id, { model: m })}
                    onTest={onTestProvider}
                  />

                  <LabeledInput
                    label={tr("settings.apiKey")}
                    value={p.api_key}
                    onChange={(v) => updateProvider(p.id, { api_key: v })}
                    type="password"
                  />

                  {p.kind === "ollama" && (
                    <label className="flex items-start gap-2.5 text-[11px] text-neutral-300 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-emerald-500"
                        checked={p.disable_thinking ?? false}
                        onChange={(e) =>
                          updateProvider(p.id, {
                            disable_thinking: e.currentTarget.checked,
                          })
                        }
                      />
                      <span className="leading-relaxed">
                        {tr("settings.turnThinkingOff")}{" "}
                        <span className="text-neutral-500">
                          {tr("settings.stronglyRecommendedForQwen335")}{" "}
                          <code className="bg-neutral-900 border border-neutral-800 rounded px-1">
                            think: false
                          </code>{" "}
                          {tr("settings.gptOssCantBeTurnedOff")}
                        </span>
                      </span>
                    </label>
                  )}

                  {p.kind === "openai-compat" && (
                    <div className="pt-1 space-y-1.5">
                      <label className="flex items-start gap-2.5 text-[11px] text-neutral-300 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-emerald-500"
                          checked={p.disable_thinking ?? false}
                          onChange={(e) =>
                            updateProvider(p.id, {
                              disable_thinking: e.currentTarget.checked,
                            })
                          }
                        />
                        <span className="leading-relaxed">
                          {tr("settings.turnThinkingOff")}{" "}
                          <span className="text-neutral-500">
                            {tr("settings.forReasoningModelsServedThroughAn")}
                          </span>
                        </span>
                      </label>
                      {(p.disable_thinking ?? false) && (
                        <label className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400 pl-6">
                          <span>{tr("settings.how")}</span>
                          <select
                            className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1 text-[11px] text-neutral-200"
                            value={p.thinking_style ?? "auto"}
                            onChange={(e) =>
                              updateProvider(p.id, {
                                thinking_style:
                                  e.currentTarget.value === "auto"
                                    ? undefined
                                    : (e.currentTarget.value as
                                        | "none"
                                        | "reasoning_effort"
                                        | "template_kwargs"),
                              })
                            }
                          >
                            <option value="auto">
                              {tr("settings.auto")}
                              {guessThinkingStyle(p.base_url ?? "") ===
                              "reasoning_effort"
                                ? "Ollama /v1"
                                : tr("settings.sendNothing")}
                              )
                            </option>
                            <option value="reasoning_effort">
                              Ollama /v1 — reasoning_effort: none
                            </option>
                            <option value="template_kwargs">
                              vLLM / llama.cpp / LM Studio — chat_template_kwargs
                            </option>
                            <option value="none">
                              {tr("settings.sendNothing")}
                            </option>
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  <details className="pt-1.5 border-t border-neutral-800/70">
                    <summary className="text-xs text-neutral-400 cursor-pointer hover:text-neutral-200 select-none">
                      {tr("settings.samplingLimitsAdvanced")}
                    </summary>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                      <NumInput
                        label={tr("settings.maxReplyTokens")}
                        value={p.max_response_tokens}
                        onChange={(v) =>
                          updateProvider(p.id, { max_response_tokens: v })
                        }
                        placeholder={String(
                          limitFrom(draft.limits, "reply.default_tokens")
                        )}
                        step={64}
                      />
                      {p.kind === "ollama" && (
                        <NumInput
                          label={tr("settings.contextWindowNumCtx")}
                          value={p.context_window}
                          onChange={(v) =>
                            updateProvider(p.id, { context_window: v })
                          }
                          placeholder={tr("settings.serverDefault")}
                          step={1024}
                        />
                      )}
                      <NumInput
                        label={tr("settings.temperature")}
                        value={p.temperature}
                        onChange={(v) =>
                          updateProvider(p.id, { temperature: v })
                        }
                        placeholder="0.9"
                        step={0.05}
                      />
                      <NumInput
                        label="top_p"
                        value={p.top_p}
                        onChange={(v) => updateProvider(p.id, { top_p: v })}
                        placeholder="0.95"
                        step={0.01}
                      />
                      {p.kind === "ollama" && (
                        <>
                          <NumInput
                            label="top_k"
                            value={p.top_k}
                            onChange={(v) => updateProvider(p.id, { top_k: v })}
                            placeholder="40"
                            step={1}
                          />
                          <NumInput
                            label="min_p"
                            value={p.min_p}
                            onChange={(v) => updateProvider(p.id, { min_p: v })}
                            placeholder="0.05"
                            step={0.01}
                          />
                          <NumInput
                            label={tr("settings.repPenalty")}
                            value={p.repetition_penalty}
                            onChange={(v) =>
                              updateProvider(p.id, { repetition_penalty: v })
                            }
                            placeholder="1.1"
                            step={0.05}
                          />
                        </>
                      )}
                    </div>
                    {p.kind === "ollama" &&
                      p.context_window !== undefined &&
                      limitFrom(draft.limits, "prompt.total_tokens") +
                        (p.max_response_tokens ??
                          limitFrom(draft.limits, "reply.default_tokens")) >
                        p.context_window && (
                        <p
                          className="mt-2 text-[11px] leading-relaxed text-amber-300 bg-amber-950/30 border border-amber-800/40 rounded-lg px-2.5 py-1.5"
                          role="status"
                        >
                          {tr("settings.contextOverflow", {
                            budget: limitFrom(
                              draft.limits,
                              "prompt.total_tokens"
                            ),
                            reply:
                              p.max_response_tokens ??
                              limitFrom(draft.limits, "reply.default_tokens"),
                            window: p.context_window,
                          })}
                        </p>
                      )}
                  </details>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
