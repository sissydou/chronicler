import { useMemo, useState } from "react";
import { useI18n } from "../../../lib/i18n";
import { promptParts, type PartId } from "../../../lib/orchestrator/prompt-parts";
import { useApp } from "../app-context";

const COLOR: Record<PartId, string> = {
  card: "#ffcb45",
  player: "#ff9e62",
  lore: "#ff86ac",
  memory: "#45cdb4",
  story: "#5db9ff",
  scene: "#a5d86b",
  notes: "#f2a0e0",
  rules: "#b9b6cc",
  talk: "#c9a8ff",
};

/** Everything that was sent to the model for the last reply. */
export function PromptTab() {
  const { t, locale } = useI18n();
  const { lastPromptCapture: sent } = useApp();
  const parts = useMemo(() => (sent ? promptParts(sent) : []), [sent]);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const n = (x: number) => x.toLocaleString(locale);
  if (!sent) return <p className="c-sub j-empty">{t("back.prompt.none")}</p>;

  const total = parts.reduce((s, p) => s + p.tokens, 0);
  const copy = async () => {
    const text = [`# ${sent.model}`, sent.system, ...sent.messages.map((m) => `## ${m.role}\n${m.content}`)].join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  return (
    <>
      <p className="b-lead">{t("back.prompt.lead", { model: sent.model, tokens: n(total), time: new Date(sent.captured_at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) })}</p>
      {!!sent.truncated_sections?.length && <p className="c-note">{t("back.prompt.cut")}</p>}
      <div className="b-bar" aria-hidden="true">
        {parts.map((p) => (
          <i key={p.id} style={{ flexGrow: p.tokens, background: COLOR[p.id] }} />
        ))}
      </div>
      <div className="b-parts">
        {parts.map((p) => (
          <details key={p.id}>
            <summary>
              <i aria-hidden="true" style={{ background: COLOR[p.id] }} />
              <span>{t(`back.part.${p.id}`)}</span>
              <small>{t("back.prompt.size", { count: n(p.tokens) })}</small>
            </summary>
            {p.id === "talk" ? (
              sent.messages.map((m, i) => (
                <div key={i} className="b-line">
                  <b>{t(m.role === "user" ? "back.prompt.you" : m.role === "assistant" ? "back.prompt.them" : "back.prompt.note")}</b>
                  <pre>{m.content}</pre>
                </div>
              ))
            ) : (
              <pre>{p.text}</pre>
            )}
          </details>
        ))}
      </div>
      <div className="c-row" style={{ marginTop: 18 }}>
        <button type="button" className="c-btn sm" onClick={() => void copy()}>
          {t("back.prompt.copy")}
        </button>
        <p className="c-hint" role="status">
          {copied && t(copied === "yes" ? "back.prompt.copied" : "back.prompt.copyFailed")}
        </p>
      </div>
    </>
  );
}
