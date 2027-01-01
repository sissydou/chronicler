import { useEffect, useRef, useState } from "react";
import type { TurnAttachment } from "../../../lib/orchestrator/types";
import type { DescribeUi } from "../../../lib/vision/types";
import type { App } from "../app-context";
import { DIRECTIVES } from "./directives";

/** What was typed and not sent, kept while the player looks at another page. */
const drafts = new Map<string, string>();

export interface PendingImage {
  status: "describing" | "ready";
  thumb: string;
  attachment?: TurnAttachment;
  original?: string;
  warning?: string;
}

/** Everything about what the player is about to say. Shared by both ways of
 *  showing the chat, so switching loses nothing. */
export function useComposer(app: App) {
  const session = app.sessionId ?? "";
  const [draft, setDraftState] = useState(() => drafts.get(session) ?? "");
  const [director, setDirector] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [thinkingUp, setThinkingUp] = useState(false);
  const [pending, setPending] = useState<PendingImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const token = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const setDraft = (text: string) => {
    drafts.set(session, text);
    setDraftState(text);
  };

  const attach = async (file: Blob | null | undefined) => {
    if (!file || !app.visionProp) return;
    const mine = ++token.current;
    setImageError(null);
    setPending({ status: "describing", thumb: URL.createObjectURL(file) });
    const r: DescribeUi = await app.visionProp.describe(file);
    if (mine !== token.current) return;
    if (!r.ok) {
      setPending(null);
      setImageError(r.error);
      return;
    }
    setPending({ status: "ready", thumb: r.thumb, attachment: r.attachment, original: r.attachment.description, warning: r.warning });
  };
  const detach = () => {
    token.current++;
    setPending(null);
    setImageError(null);
  };
  const describeAs = (text: string) =>
    setPending((p) => (p?.attachment ? { ...p, attachment: { ...p.attachment, description: text, user_edited: text.trim() !== (p.original ?? "").trim() } } : p));

  const attachment = pending?.status === "ready" && pending.attachment?.description.trim() ? pending.attachment : undefined;
  const canSend = !app.thinking && (!pending || !!attachment) && (!!draft.trim() || !!attachment || !!director);

  const say = async (text: string) => {
    setIdeas([]);
    const sent = await app.onSend(text);
    if (sent === false && live.current) setDraft(text);
  };

  const send = async () => {
    if (!canSend) return;
    const text = draft.trim();
    if (!attachment && text.startsWith("/")) {
      const [, name, args] = text.match(/^\/(\S*)\s*([\s\S]*)$/) ?? [];
      setDraft("");
      await app.onSlashCommand(name ?? "", args ?? "");
      return;
    }
    const aside = DIRECTIVES.find((d) => d.id === director);
    const before = { director, pending };
    setDraft("");
    setDirector("");
    setPending(null);
    setIdeas([]);
    const sent = await app.onSend([text, aside && `((${aside.text}))`].filter(Boolean).join(" "), attachment ? [attachment] : undefined);
    if (sent === false && live.current) {
      // Refused, for instance with no model connected: nothing typed is lost.
      setDraft(text);
      setDirector(before.director);
      setPending(before.pending);
    }
  };

  const thinkUp = async () => {
    if (thinkingUp || app.thinking) return;
    setThinkingUp(true);
    const lines = await app.onSuggestLines(draft.startsWith("/") ? "" : draft.trim());
    if (!live.current) return;
    setIdeas(lines);
    setThinkingUp(false);
  };

  const commands =
    draft.startsWith("/") && !draft.includes(" ")
      ? app.grimoireSlashCommands.filter((c) => c.name.toLowerCase().startsWith(draft.slice(1).toLowerCase())).slice(0, 6)
      : [];

  return { box, draft, setDraft, director, setDirector, ideas, setIdeas, thinkUp, thinkingUp, pending, imageError, attach, detach, describeAs, canSend, send, say, commands };
}

export type Composer = ReturnType<typeof useComposer>;
