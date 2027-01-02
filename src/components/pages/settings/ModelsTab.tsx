import { useEffect, useRef, useState, type ReactNode } from "react";
import { providerForRole, syncConfigToServer, type ChroniclerConfig, type ProviderConfigEntry } from "../../../lib/config";
import { useI18n } from "../../../lib/i18n";
import { limitFrom } from "../../../lib/limits";
import { bigSharedModel, reportedSize, smallHelper } from "../../../lib/providers/big-model";
import { listModels, type ListKind, type ModelList } from "../../../lib/providers/list-models";
import { isOpenCodeGo } from "../../../lib/providers/opencode-go";
import { proxyPostJson } from "../../../lib/providers";
import { PROVIDER_TEMPLATES } from "../../../lib/providers/templates";
import { testProvider, type TestResult } from "../../../lib/providers/test-connection";
import { guessThinkingStyle } from "../../../lib/providers/thinking";
import { hostOf, isPrivateAddress } from "../../../lib/providers/where";
import { buildProvider } from "../../../lib/runtime/factory";
import { detectVision } from "../../../lib/vision/capability";
import { tagColor } from "../../ui/kit";
import { Menu } from "../../ui/Menu";
import { Field, NumberField, type TabProps } from "./parts";

const SAME = "";
const NONE = "-";
const BASE: Record<ListKind, string> = {
  ollama: "http://host.docker.internal:11434",
  "openai-compat": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

export const addressOf = (p: ProviderConfigEntry) => p.base_url?.trim() || (p.kind === "mock" ? "" : BASE[p.kind]);
export const needsKey = (p: ProviderConfigEntry) => !p.api_key.trim() && (p.kind === "anthropic" || p.kind === "gemini" || (p.kind === "openai-compat" && !isPrivateAddress(addressOf(p))));

export function ModelsTab({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const real = cfg.providers.filter((p) => p.kind !== "mock");
  const chat = providerForRole(cfg, "chat");
  const talking = chat && chat.kind !== "mock" ? chat : undefined;
  const helper = cfg.extraction_provider_id && cfg.extraction_provider_id !== talking?.id ? real.find((p) => p.id === cfg.extraction_provider_id) : undefined;
  const eyes = providerForRole(cfg, "vision");
  const seer = cfg.roles?.vision ? eyes : undefined;
  const [open, setOpen] = useState<string | null>(null);
  const [looked, setLooked] = useState<string | null>(null);
  const [mobileSyncMsg, setMobileSyncMsg] = useState<string | null>(null);

  const pushToMobileServer = async () => {
    setMobileSyncMsg("正在同步到服务端…");
    const r = await syncConfigToServer(cfg);
    setMobileSyncMsg(
      r.ok ? `已同步 ${r.provider_count ?? real.length} 个模型配置到服务端 / iOS` : "同步失败（请确认后端服务在线）"
    );
  };

  const change = (id: string, o: Partial<ProviderConfigEntry>) => set({ providers: cfg.providers.map((p) => (p.id === id ? { ...p, ...o } : p)) });
  const where = (p: ProviderConfigEntry) => (isPrivateAddress(addressOf(p)) ? t("set.staysHome") : t("set.goesTo", { host: hostOf(addressOf(p)) || p.label }));
  const choices = real.map((p) => ({ value: p.id, label: p.model || p.label, hint: p.label }));

  const add = (key: string) => {
    const made = PROVIDER_TEMPLATES.find((x) => x.key === key)?.build();
    if (!made) return;
    if (cfg.providers.some((p) => p.id === made.id)) made.id = `${made.id}-${Date.now().toString(36)}`;
    set({ providers: [...cfg.providers, made], active_provider_id: talking ? cfg.active_provider_id : made.id });
    setOpen(made.id);
  };
  const remove = (id: string) => {
    const rest = cfg.providers.filter((p) => p.id !== id);
    const roles = { ...cfg.roles };
    for (const k of Object.keys(roles) as (keyof typeof roles)[]) if (roles[k] === id) delete roles[k];
    set({
      providers: rest,
      active_provider_id: cfg.active_provider_id === id ? (rest.find((p) => p.kind !== "mock") ?? rest[0])?.id : cfg.active_provider_id,
      extraction_provider_id: cfg.extraction_provider_id === id ? undefined : cfg.extraction_provider_id,
      roles,
    });
  };
  const look = (v: string) => {
    const roles = { ...cfg.roles };
    setLooked(null);
    if (v !== NONE && v !== SAME) {
      set({ roles: { ...roles, vision: v } });
      return;
    }
    delete roles.vision;
    set({ roles, providers: cfg.providers.map((p) => (p.id === talking?.id ? { ...p, supports_vision: v === SAME } : p)) });
  };
  const check = async (p: ProviderConfigEntry) => {
    setLooked(t("set.checking"));
    const can = await detectVision(p, proxyPostJson);
    if (can === undefined) return setLooked(t("set.cantCheck"));
    change(p.id, { supports_vision: can });
    setLooked(t(can ? "set.canSee" : "set.cannotSee", { model: p.model }));
  };

  return (
    <>
      {!talking && (
        <p className="c-note" role="status">
          {t(real.length ? "set.pickVoice" : "set.noModel")}
        </p>
      )}
      {real.length > 0 && (
        <div className="c-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
          <span className="c-hint">{mobileSyncMsg ?? "模型配置会自动同步给 iOS 客户端"}</span>
          <button type="button" className="c-link" onClick={() => void pushToMobileServer()}>
            立即同步到 iOS / 服务端
          </button>
        </div>
      )}
      <div className="t-jobs">
        <Job color="#ffcb45" name={t("set.talk")} what={t("set.talkB")} note={talking ? where(talking) : t("set.addFirst")}>
          <Menu label={t("set.talk")} bare roomy width="100%" disabled={!real.length} display={talking ? undefined : t("set.nobody")} value={talking?.id ?? ""} options={choices} onChange={(id) => set({ active_provider_id: id, roles: cfg.roles?.chat ? { ...cfg.roles, chat: id } : cfg.roles })} />
        </Job>
        <Job color="#45cdb4" name={t("set.write")} what={t("set.writeB")} note={t(helper ? "set.writeOwn" : "set.writeSame")}>
          <Menu
            label={t("set.write")}
            bare
            roomy
            width="100%"
            disabled={!real.length}
            value={helper?.id ?? SAME}
            options={[{ value: SAME, label: t("set.sameAsTalk") }, ...choices.filter((c) => c.value !== talking?.id)]}
            onChange={(id) => set({ extraction_provider_id: id || undefined })}
          />
        </Job>
        <Job color="#ff86ac" name={t("set.look")} what={t("set.lookB")} note={looked ?? t(seer ? "set.lookOwn" : eyes ? "set.lookSame" : "set.lookOff")}>
          <Menu
            label={t("set.look")}
            bare
            roomy
            width="100%"
            disabled={!real.length}
            value={seer?.id ?? (eyes ? SAME : NONE)}
            options={[{ value: NONE, label: t("set.noLook") }, { value: SAME, label: t("set.sameAsTalk") }, ...choices.filter((c) => c.value !== talking?.id)]}
            onChange={look}
          />
          {(seer ?? talking)?.kind === "ollama" && (
            <button type="button" className="c-link" onClick={() => void check((seer ?? talking)!)}>
              {t("set.check")}
            </button>
          )}
        </Job>
      </div>

      <BigModelNote cfg={cfg} set={set} />

      <div className="c-between" style={{ marginTop: 34 }}>
        <h3 className="c-h2">{t("set.providers")}</h3>
        <Menu label={t("set.pickProvider")} end roomy width="auto" value="" display={t("set.addProvider")} options={PROVIDER_TEMPLATES.map((x) => ({ value: x.key, label: t(`set.p.${x.key}.name` as "set.p.ollama.name"), hint: t(`set.p.${x.key}` as "set.p.ollama") }))} onChange={add} />
      </div>
      {real.length === 0 && <p className="c-hint">{t("set.noProviders")}</p>}
      {real.map((p) => (
        <Provider
          key={p.id}
          p={p}
          cfg={cfg}
          jobs={[p.id === talking?.id && (["#ffcb45", t("set.talk")] as const), p.id === (helper ?? talking)?.id && (["#45cdb4", t("set.write")] as const), p.id === eyes?.id && (["#ff86ac", t("set.look")] as const)].filter((x) => !!x)}
          open={open === p.id}
          onOpen={(v) => setOpen(v ? p.id : null)}
          change={(o) => change(p.id, o)}
          remove={() => remove(p.id)}
        />
      ))}
    </>
  );
}

function Job({ color, name, what, note, children }: { color: string; name: string; what: string; note: string; children: ReactNode }) {
  return (
    <section className="t-job" style={tagColor(color)} aria-label={name}>
      <h3 className="c-dots">{name}</h3>
      <div>
        <p>{what}</p>
        {children}
        <p className="c-hint" role="status">{note}</p>
      </div>
    </section>
  );
}

/** A large model that also does the background work makes every turn slow. */
function BigModelNote({ cfg, set }: TabProps) {
  const { t } = useI18n();
  const [size, setSize] = useState<number | undefined>();
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const current = cfg.providers.find((p) => p.id === cfg.active_provider_id) ?? cfg.providers[0];
  const which = `${current?.kind} ${current?.base_url} ${current?.model}`;
  useEffect(() => {
    let live = true;
    setSize(undefined);
    // Wait for the typing to stop before asking the server.
    const timer = window.setTimeout(() => void reportedSize(current).then((n) => live && setSize(n)), 800);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [which]);
  const big = bigSharedModel(cfg, size);
  if (!big) return null;
  const help = async () => {
    setState("busy");
    const made = await smallHelper(big.provider, t("set.helperName", { name: big.provider.label }));
    if (!made) return setState(t("backgroundModelHint.thatServerHasNoSmallChat"));
    if ("error" in made) return setState(made.error);
    set({ providers: [...cfg.providers, made], extraction_provider_id: made.id });
    setState("idle");
  };
  return (
    <div className="c-note" role="status" style={{ marginTop: 18 }}>
      <b>{t("set.big", { model: big.provider.model, size: big.billions })}</b>
      <p style={{ margin: "4px 0 0" }}>{t("set.bigB")}</p>
      <button type="button" className="c-link" disabled={state === "busy"} onClick={() => void help()}>
        {t(state === "busy" ? "set.bigBusy" : "set.bigFix")}
      </button>
      {state !== "idle" && state !== "busy" && <p style={{ margin: 0 }}>{state}</p>}
    </div>
  );
}

interface ProviderProps {
  p: ProviderConfigEntry;
  cfg: ChroniclerConfig;
  jobs: (readonly [string, string])[];
  open: boolean;
  onOpen: (v: boolean) => void;
  change: (o: Partial<ProviderConfigEntry>) => void;
  remove: () => void;
}

function Provider({ p, cfg, jobs, open, onOpen, change, remove }: ProviderProps) {
  const { t } = useI18n();
  const [test, setTest] = useState<TestResult | "busy" | null>(null);
  const go = p.kind === "openai-compat" && isOpenCodeGo(p.base_url);
  const ready = !!p.model.trim() && !needsKey(p);
  const edit = (o: Partial<ProviderConfigEntry>) => {
    change(o);
    setTest(null);
  };
  const run = async () => {
    setTest("busy");
    setTest(await testProvider(buildProvider(p), p.model));
  };
  const status = needsKey(p)
    ? t("set.noKey", { host: hostOf(addressOf(p)) || p.label })
    : !p.model.trim()
      ? t("set.noModelName")
      : test === "busy"
        ? t("set.testing")
        : !test
          ? t("set.untested", { model: p.model })
          : test.ok
            ? t("set.works", { model: p.model, seconds: (test.ms / 1000).toFixed(1) })
            : t("set.failed", { error: test.error ?? "" });
  const reply = limitFrom(cfg.limits, "reply.default_tokens");
  const budget = limitFrom(cfg.limits, "prompt.total_tokens");
  const style = p.thinking_style ?? "auto";

  return (
    <section className="c-sub t-prov" aria-label={p.label}>
      <div className="c-between">
        <div className="c-grow">
          <h4 className="c-h3">
            {p.label}
            {jobs.map(([color, name]) => (
              <span key={name} className="t-badge" style={{ background: color, color: "#1d1a33" }}>
                {name}
              </span>
            ))}
          </h4>
          <p className={`c-hint${test && test !== "busy" && !test.ok ? " c-danger" : ""}`} role="status" style={{ overflowWrap: "anywhere" }}>
            {status}
          </p>
          {test && test !== "busy" && test.ok && test.note && <p className="c-hint">{test.note}</p>}
          {test && test !== "busy" && test.adapted.length > 0 && <p className="c-hint">{t("set.adapted", { what: test.adapted.join("; ") })}</p>}
        </div>
        <div className="c-row" style={{ gap: 8 }}>
          {ready && (
            <button type="button" className="c-btn sm" disabled={test === "busy"} onClick={() => void run()}>
              {t("set.test")}
            </button>
          )}
          <button type="button" className={`c-btn sm${ready ? "" : " solid"}`} aria-expanded={open} aria-label={t(open ? "set.foldOf" : ready ? "set.editOf" : "set.fillOf", { name: p.label })} onClick={() => onOpen(!open)}>
            {t(open ? "set.fold" : ready ? "set.edit" : "set.fill")}
          </button>
        </div>
      </div>

      {open && (
        <div className="t-fields">
          {go && <p className="c-note wide">{t("provider.opencode-go.hint")}</p>}
          <Field label={t("set.label")} value={p.label} onChange={(label) => change({ label })} />
          {p.kind !== "gemini" && <Field label={t("set.address")} mode="url" value={p.base_url ?? ""} placeholder={p.kind === "anthropic" ? BASE.anthropic : undefined} onChange={(base_url) => edit({ base_url })} hint={p.kind === "anthropic" ? t("set.addressEmpty") : undefined} />}
          <Field label={t("set.key")} type="password" auto="new-password" value={p.api_key} onChange={(api_key) => edit({ api_key })} hint={t(p.kind === "ollama" ? "set.keyOllama" : "set.keyHint")} />
          <ModelField p={p} onPick={(model) => edit({ model })} />

          {(p.kind === "ollama" || p.kind === "openai-compat") && (
            <div className="wide">
              <label className="c-check">
                <input type="checkbox" checked={!!p.disable_thinking} onChange={(e) => edit({ disable_thinking: e.target.checked })} />
                {t("set.noThink")}
              </label>
              <p className="c-hint">{t("set.noThinkB")}</p>
              {p.kind === "openai-compat" && p.disable_thinking && (
                <div className="t-field" style={{ marginTop: 10 }}>
                  <span className="c-label">{t("set.noThinkHow")}</span>
                  <Menu
                    label={t("set.noThinkHow")}
                    bare
                    width="min(100%, 420px)"
                    value={style}
                    onChange={(v: string) => edit({ thinking_style: v === "auto" ? undefined : (v as NonNullable<ProviderConfigEntry["thinking_style"]>) })}
                    options={[
                      { value: "auto", label: t("set.think.auto"), hint: guessThinkingStyle(p.base_url ?? "") === "reasoning_effort" ? "Ollama /v1" : t("set.think.none") },
                      { value: "reasoning_effort", label: "Ollama /v1", hint: "reasoning_effort: none" },
                      { value: "template_kwargs", label: "vLLM, llama.cpp, LM Studio", hint: "chat_template_kwargs" },
                      { value: "none", label: t("set.think.none") },
                    ]}
                  />
                </div>
              )}
            </div>
          )}

          <details className="wide t-fold">
            <summary>{t("set.tuning")}</summary>
            <div className="t-fields">
              <NumberField label={t("set.replyMax")} value={p.max_response_tokens} placeholder={String(reply)} onChange={(v) => edit({ max_response_tokens: v })} />
              {p.kind === "ollama" && <NumberField label={t("set.window")} value={p.context_window} placeholder={t("set.serverSays")} onChange={(v) => edit({ context_window: v })} />}
              <NumberField label={t("set.temperature")} value={p.temperature} placeholder="0.9" onChange={(v) => edit({ temperature: v })} />
              <NumberField label="top_p" value={p.top_p} placeholder="0.95" onChange={(v) => edit({ top_p: v })} />
              {p.kind === "ollama" && (
                <>
                  <NumberField label="top_k" value={p.top_k} placeholder="40" onChange={(v) => edit({ top_k: v })} />
                  <NumberField label="min_p" value={p.min_p} placeholder="0.05" onChange={(v) => edit({ min_p: v })} />
                  <NumberField label={t("set.repeat")} value={p.repetition_penalty} placeholder="1.1" onChange={(v) => edit({ repetition_penalty: v })} />
                </>
              )}
            </div>
          </details>
          {p.kind === "ollama" && p.context_window !== undefined && budget + (p.max_response_tokens ?? reply) > p.context_window && (
            <p className="c-note wide" role="status">
              {t("set.overflow", { budget, reply: p.max_response_tokens ?? reply, window: p.context_window })}
            </p>
          )}
          <div className="wide">
            <button type="button" className="c-link c-danger" onClick={remove}>
              {t("set.removeProvider")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The model's name, typed or picked from what the server says it has. */
export function ModelField({ p, onPick }: { p: ProviderConfigEntry; onPick: (model: string) => void }) {
  const { t } = useI18n();
  const [list, setList] = useState<ModelList | "busy" | null>(null);
  const asked = useRef("");
  const from = `${p.kind} ${p.base_url} ${p.api_key}`;
  if (p.kind === "mock") return null;
  const load = async () => {
    setList("busy");
    asked.current = from;
    setList(await listModels(p.kind as ListKind, addressOf(p), p.api_key));
  };
  const models = list && list !== "busy" && list.ok && asked.current === from ? list.models : null;
  const missing = !!models?.length && !!p.model.trim() && !models.some((m) => m.id === p.model.trim());
  return (
    <div className="wide">
      <div className="t-model">
        <Field label={t("set.model")} value={p.model} onChange={onPick} />
        <button type="button" className="c-btn sm" disabled={list === "busy"} onClick={() => void load()}>
          {t(list === "busy" ? "set.asking" : "set.whichModels")}
        </button>
      </div>
      {list && list !== "busy" && !list.ok && asked.current === from && (
        <p className="c-hint c-danger" role="status">
          {list.reason}
        </p>
      )}
      {models && (
        <>
          <p className="c-hint" role="status">
            {models.length === 0 ? t("set.emptyServer") : missing ? t("set.missing", { model: p.model }) : t("set.found", { count: models.length })}
          </p>
          {models.length > 0 && (
            <div className="c-chips t-models">
              {models.map((m) => (
                <button key={m.id} type="button" className="c-chip" aria-pressed={m.id === p.model} onClick={() => onPick(m.id)}>
                  {m.id}
                  {m.note && <small>{m.note}</small>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
