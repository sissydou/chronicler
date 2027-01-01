import { useI18n, LanguagePicker } from "../../lib/i18n";
// First-run wizard. Three steps: provider → persona → first character.
//
// Triggered exactly once per machine — a localStorage flag dismisses it
// permanently (unless the user clears storage). Each step is skippable
// because power users want to dive into Settings directly; the wizard
// is a guide, not a gate.
//
// We do NOT validate provider credentials here — Settings handles that.
// The wizard just makes "where do I even start" obvious for new users.
//
// One exception: for Ollama we check the address and list the installed
// models, because "the default model isn't installed" and "Ollama isn't
// reachable from Docker" are what make a brand-new install silently never
// reply. Saying so here is far kinder than a failed first message.

import { useEffect, useRef, useState } from "react";
import { chatModels, isInstalled, pickModel, probeOllama, type OllamaProbe } from "../../lib/providers/ollama-models";
import { getProviderTemplate } from "../../lib/providers/templates";
import { ProviderModelPicker } from "../Settings/ProviderModelPicker";
import type {
  ChroniclerConfig,
  ProviderConfigEntry,
  UserPersona,
} from "../../lib/config";
import {
  hasDismissedWizard,
  markWizardDismissed,
  shouldShowWizard,
} from "../../lib/ui/wizard";
export { hasDismissedWizard, markWizardDismissed, shouldShowWizard };

type ProviderQuickPick = "ollama" | "opencode-go" | "openai" | "anthropic" | "skip";

// Use the same defaults as Settings. Switching providers starts a fresh draft,
// so a key entered for one host never follows the user to another.
function providerDraft(kind: ProviderQuickPick) {
  const defaults = getProviderTemplate(kind)?.build();
  return { kind, defaults, url: defaults?.base_url ?? "", model: defaults?.model ?? "", apiKey: "" };
}

interface Props {
  onComplete: (patch: Partial<ChroniclerConfig>) => void;
  onImportCard: (file: File) => void;
  onTryDemo: () => void;
  onSkip: () => void;
}

export function FirstRunWizard({
  onComplete,
  onImportCard,
  onTryDemo,
  onSkip,
}: Props) {
  const { t: tr } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState(() => providerDraft("ollama"));
  const { kind: providerKind, url: providerUrl } = draft;
  const [probe, setProbe] = useState<OllamaProbe | "checking" | null>(null);
  const modelTouched = useRef(false);
  const [personaName, setPersonaName] = useState<string>("");
  const [personaDesc, setPersonaDesc] = useState<string>("");

  // Check the Ollama address shortly after the person stops typing, and if the
  // untouched default model isn't installed, switch to one that is.
  useEffect(() => {
    if (step !== 1 || providerKind !== "ollama") {
      setProbe(null);
      return;
    }
    const ctl = new AbortController();
    setProbe("checking");
    const t = setTimeout(async () => {
      const r = await probeOllama(providerUrl, ctl.signal);
      if (ctl.signal.aborted) return;
      setProbe(r);
      if (r.ok) setDraft((cur) => cur.kind !== "ollama" || !cur.defaults ? cur : {
        ...cur, model: pickModel(cur.model, cur.defaults.model, r.models, modelTouched.current),
      });
    }, 600);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [step, providerKind, providerUrl]);

  function finishProviderStep(): Partial<ChroniclerConfig> {
    if (!draft.defaults) return {};
    const provider: ProviderConfigEntry = {
      ...draft.defaults,
      id: providerKind === "ollama" ? "ollama-local" : `${providerKind}-main`,
      base_url: providerUrl.trim() || draft.defaults.base_url,
      model: draft.model.trim() || draft.defaults.model,
      api_key: draft.apiKey.trim(),
    };
    return {
      providers: [
        { id: "mock", kind: "mock", label: "Mock (scripted)", api_key: "", model: "mock" },
        provider,
      ],
      active_provider_id: provider.id,
    };
  }

  function finishPersonaStep(): Partial<ChroniclerConfig> {
    if (!personaName.trim()) return {};
    const persona: UserPersona = {
      id: "default",
      name: personaName.trim(),
      description: personaDesc.trim() || undefined,
    };
    return {
      user_personas: [persona],
      active_persona_id: persona.id,
      user_persona: persona, // legacy back-compat field
    };
  }

  function next() {
    if (step === 1) {
      onComplete(finishProviderStep());
      setStep(2);
    } else if (step === 2) {
      onComplete(finishPersonaStep());
      setStep(3);
    }
  }

  function finish() {
    markWizardDismissed();
    onSkip();
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-neutral-900 border border-neutral-800 rounded-lg w-[560px] max-h-[88vh] flex flex-col">
        <header className="px-5 py-3 border-b border-neutral-800 flex items-center justify-between flex-wrap gap-2">
          <div className="flex-1">
            <h2 className="text-base font-semibold text-neutral-100">
              {tr("wizard.welcome")}
            </h2>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              {tr("wizard.step", { step })}
            </p>
          </div>
          <LanguagePicker compact />
          <button
            onClick={finish}
            className="text-[11px] text-neutral-500 hover:text-neutral-200"
          >
            {tr("wizard.skipTheRest")}
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {step === 1 && (
            <StepProvider
              draft={draft}
              probe={probe}
              onKind={(k) => {
                if (k === providerKind) return;
                modelTouched.current = false;
                setDraft(providerDraft(k));
              }}
              onUrl={(url) => setDraft({ ...draft, url })}
              onModel={(model) => {
                modelTouched.current = true;
                setDraft({ ...draft, model });
              }}
              onApiKey={(apiKey) => setDraft({ ...draft, apiKey })}
            />
          )}
          {step === 2 && (
            <StepPersona
              name={personaName}
              description={personaDesc}
              onName={setPersonaName}
              onDescription={setPersonaDesc}
            />
          )}
          {step === 3 && (
            <StepCharacter
              onImport={onImportCard}
              onDemo={() => {
                onTryDemo();
                finish();
              }}
            />
          )}
        </div>
        <footer className="px-5 py-3 border-t border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`w-2 h-2 rounded-full ${
                  n === step
                    ? "bg-emerald-500"
                    : n < step
                    ? "bg-emerald-700/50"
                    : "bg-neutral-700"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step < 3 ? (
              <>
                <button
                  onClick={() => {
                    if (step === 1) setStep(2);
                    else setStep(3);
                  }}
                  className="text-[11px] text-neutral-500 hover:text-neutral-200 px-2 py-1"
                >
                  {tr("wizard.skipThisStep")}
                </button>
                <button
                  onClick={next}
                  disabled={step === 1 && providerKind === "opencode-go" && !draft.apiKey.trim()}
                  className="text-sm rounded bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 disabled:opacity-50"
                >
                  {tr("wizard.next")}
                </button>
              </>
            ) : (
              <button
                onClick={finish}
                className="text-sm rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-3 py-1"
              >
                {tr("common.close")}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

function StepProvider({
  draft,
  onKind,
  onUrl,
  onModel,
  onApiKey,
  probe,
}: {
  draft: ReturnType<typeof providerDraft>;
  probe: OllamaProbe | "checking" | null;
  onKind: (k: ProviderQuickPick) => void;
  onUrl: (v: string) => void;
  onModel: (v: string) => void;
  onApiKey: (v: string) => void;
}) {
  const { t: tr } = useI18n();
  const { kind, defaults, url, model, apiKey } = draft;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-neutral-100 mb-1">
          {tr("wizard.pickAnLlmProvider")}
        </h3>
        <p className="text-[11px] text-neutral-500 leading-relaxed">
          {tr("wizard.chroniclerIsByoModelPointIt")}
        </p>
      </div>
      <div className="space-y-1.5">
        <ProviderChoice
          id="ollama"
          selected={kind}
          onSelect={onKind}
          title={tr("wizard.ollamaLocal")}
          subtitle={tr("wizard.runsModelsOnYourMachineFree")}
        />
        <ProviderChoice
          id="opencode-go"
          selected={kind}
          onSelect={onKind}
          title="OpenCode Go"
          subtitle={tr("provider.opencode-go.hint")}
        />
        <ProviderChoice
          id="openai"
          selected={kind}
          onSelect={onKind}
          title="OpenAI"
          subtitle={tr("wizard.gpt4OGpt41Etc")}
        />
        <ProviderChoice
          id="anthropic"
          selected={kind}
          onSelect={onKind}
          title="Anthropic"
          subtitle={tr("wizard.claudeSonnetOpusRequiresAnAnthropic")}
        />
        <ProviderChoice
          id="skip"
          selected={kind}
          onSelect={onKind}
          title={tr("wizard.skipIllConfigureLater")}
          subtitle={tr("wizard.theMockProviderStaysActiveNothing")}
        />
      </div>
      {defaults && (
        <div className="space-y-2 pt-2 border-t border-neutral-800">
          {kind !== "anthropic" && (
            <LabeledField
              label={tr("wizard.apiUrl")}
              value={url}
              onChange={onUrl}
              placeholder={defaults.base_url}
            />
          )}
          <LabeledField
            label={tr("wizard.model")}
            value={model}
            onChange={onModel}
            placeholder={defaults.model}
          />
          {kind === "ollama" && <OllamaStatus probe={probe} model={model} onPick={onModel} />}
          {kind === "opencode-go" && (
            <ProviderModelPicker provider={{ ...defaults, base_url: url, model }} onPick={onModel} />
          )}
          {kind !== "ollama" && (
            <LabeledField
              label={tr("wizard.apiKey")}
              value={apiKey}
              onChange={onApiKey}
              placeholder={kind === "opencode-go" ? "OpenCode Go" : "sk-…"}
              type="password"
            />
          )}
          {kind === "opencode-go" && !apiKey.trim() && (
            <p className="text-[11px] text-neutral-400">{tr("provider.opencode-go.keyRequired")}</p>
          )}
        </div>
      )}
    </div>
  );
}

function OllamaStatus({
  probe,
  model,
  onPick,
}: {
  probe: OllamaProbe | "checking" | null;
  model: string;
  onPick: (m: string) => void;
}) {
  const { t: tr } = useI18n();
  if (!probe) return null;
  if (probe === "checking") {
    return <p className="text-[11px] text-neutral-500" role="status">{tr("wizard.checkingOllama")}</p>;
  }
  if (!probe.ok) {
    if (probe.code === "cancelled") return null;
    const failure = probe.code === "invalidAddress"
      ? tr("wizard.enterOllamaAddress")
      : tr(probe.code === "unreachable" ? "wizard.couldNotReachOllama" : "wizard.couldNotCheckOllama", {
          url: probe.url, detail: probe.detail,
        });
    return (
      <p className="text-[11px] leading-relaxed text-amber-300" role="status">
        ⚠ {failure}
        <span className="block text-neutral-500">{tr("wizard.youCanContinueAnywayAndFix")}</span>
      </p>
    );
  }
  if (probe.models.length === 0) {
    return (
      <p className="text-[11px] leading-relaxed text-amber-300" role="status">
        {tr("wizard.connectedButThisOllamaHasNo")} <code className="font-mono">ollama pull {model || "qwen3.5:4b"}</code> {tr("wizard.inATerminalThenComeBack")}
      </p>
    );
  }
  if (!isInstalled(model, probe.models)) {
    return (
      <div className="text-[11px] leading-relaxed" role="status">
        <p className="text-amber-300">{tr("wizard.modelUnavailable", { model: model || tr("wizard.noModel") })}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {chatModels(probe.models).slice(0, 12).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onPick(m)}
              className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-200 hover:border-emerald-500/60"
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <p className="text-[11px] text-emerald-300" role="status">
      {tr("wizard.connected", { model, count: probe.models.length })}
    </p>
  );
}

function ProviderChoice({
  id,
  selected,
  onSelect,
  title,
  subtitle,
}: {
  id: ProviderQuickPick;
  selected: ProviderQuickPick;
  onSelect: (id: ProviderQuickPick) => void;
  title: string;
  subtitle: string;
}) {
  const isActive = selected === id;
  return (
    <button
      onClick={() => onSelect(id)}
      aria-pressed={isActive}
      className={`w-full text-left rounded-md border p-2.5 transition-colors ${
        isActive
          ? "border-emerald-600 bg-emerald-950/30"
          : "border-neutral-800 bg-neutral-950 hover:border-neutral-700"
      }`}
    >
      <div className="text-sm font-medium text-neutral-100">{title}</div>
      <div className="text-[11px] text-neutral-500 leading-relaxed mt-0.5">
        {subtitle}
      </div>
    </button>
  );
}

function StepPersona({
  name,
  description,
  onName,
  onDescription,
}: {
  name: string;
  description: string;
  onName: (v: string) => void;
  onDescription: (v: string) => void;
}) {
  const { t: tr } = useI18n();
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-neutral-100 mb-1">
          {tr("wizard.whoAreYouInTheScene")}
        </h3>
        <p className="text-[11px] text-neutral-500 leading-relaxed">
          {tr("wizard.optionalLetsTheCharacterKnowWho")}
        </p>
      </div>
      <LabeledField
        label={tr("wizard.yourName")}
        value={name}
        onChange={onName}
        placeholder={tr("wizard.eGAlexVolkovAnonymousTraveler")}
      />
      <label className="block">
        <span className="text-[11px] text-neutral-500 uppercase tracking-wider">
          {tr("wizard.descriptionOptional")}
        </span>
        <textarea
          value={description}
          onChange={(e) => onDescription(e.currentTarget.value)}
          rows={3}
          placeholder={tr("wizard.aTravelerVisitingTheCoastalTown")}
          className="mt-0.5 w-full bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-sm text-neutral-100 resize-y focus:outline-none focus:border-neutral-600"
        />
      </label>
    </div>
  );
}

function StepCharacter({
  onImport,
  onDemo,
}: {
  onImport: (file: File) => void;
  onDemo: () => void;
}) {
  const { t: tr } = useI18n();
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-neutral-100 mb-1">
          {tr("wizard.addACharacter")}
        </h3>
        <p className="text-[11px] text-neutral-500 leading-relaxed">
          {tr("wizard.dropInASillytavernV2V3")}
        </p>
      </div>
      <label className="block rounded-md border border-dashed border-neutral-700 hover:border-neutral-600 px-4 py-6 text-center cursor-pointer">
        <span className="text-sm text-neutral-200">{tr("wizard.importACard")}</span>
        <p className="text-[11px] text-neutral-500 mt-1">
          {tr("wizard.pngWithEmbeddedCardMetadataOr")}
        </p>
        <input
          type="file"
          accept=".png,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) onImport(f);
          }}
        />
      </label>
      <button
        onClick={onDemo}
        className="w-full text-sm rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-4 py-2"
      >
        {tr("wizard.tryTheDemoCharacterRenSalt")}
      </button>
    </div>
  );
}

function LabeledField({
  label,
  value,
  onChange,
  placeholder,
  type,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: "text" | "password";
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-neutral-500 uppercase tracking-wider">
        {label}
      </span>
      <input
        type={type ?? "text"}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        placeholder={placeholder}
        className="mt-0.5 w-full bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-sm text-neutral-100 focus:outline-none focus:border-neutral-600"
      />
    </label>
  );
}
