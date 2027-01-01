import { useCallback, useRef, useState, type MutableRefObject } from "react";
import { ConsistencyJudge } from "../lib/audit/judge";
import { extractDeclaredTraits } from "../lib/audit/traits";
import { runAudit, type AuditReport } from "../lib/audit/run";
import { loadReport, saveReport, loadTraits, saveTraits } from "../lib/audit/store";
import { providerForRole, type ChroniclerConfig } from "../lib/config";
import type { LlmProvider } from "../lib/providers";
import type { Character, ChatTurn } from "../lib/orchestrator/types";
import { buildProvider } from "../lib/runtime/factory";

interface UseConsistencyAuditArgs {
  config: ChroniclerConfig;
  sessionId: string | null;
  currentSession: () => string | null;
  charactersRef: MutableRefObject<Character[]>;
  turnsRef: MutableRefObject<ChatTurn[]>;
  deriveCoreTraitsForCharacter: (characterId: string, opts?: { enact?: boolean }) => string[] | undefined;
  setHighlightTurnId: (id: string | undefined) => void;
}

export function useConsistencyAudit({
  config,
  sessionId,
  currentSession,
  charactersRef,
  turnsRef,
  deriveCoreTraitsForCharacter,
  setHighlightTurnId,
}: UseConsistencyAuditArgs) {
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditTraits, setAuditTraits] = useState<string[]>([]);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [auditRunning, setAuditRunning] = useState<{ done: number; total: number } | null>(null);
  const [auditExtracting, setAuditExtracting] = useState(false);
  const auditCancel = useRef(false);

  const auditJudge = useCallback((): {
    judge: ConsistencyJudge;
    provider: LlmProvider;
    model: string;
    label: string;
  } | null => {
    const bp = providerForRole(config, "background");
    if (!bp || bp.kind === "mock") return null;
    const provider = buildProvider({ ...bp, disable_thinking: true }, currentSession);
    return {
      judge: new ConsistencyJudge(provider, bp.model),
      provider,
      model: bp.model,
      label: bp.model,
    };
  }, [config, currentSession]);

  const extractAuditTraits = useCallback(async (): Promise<void> => {
    const char = charactersRef.current[0];
    const j = auditJudge();
    if (!char || !j) return;
    setAuditExtracting(true);
    try {
      const declared = await extractDeclaredTraits(
        j.provider,
        j.model,
        char.name,
        char.system_prompt ?? char.description ?? ""
      );
      const core = deriveCoreTraitsForCharacter(char.id) ?? [];
      const seen = new Set<string>();
      const merged = [...declared, ...core].filter(
        (t) => !seen.has(t.toLowerCase()) && !!seen.add(t.toLowerCase())
      );
      setAuditTraits(merged);
      saveTraits(char.id, merged);
    } finally {
      setAuditExtracting(false);
    }
  }, [auditJudge, charactersRef, deriveCoreTraitsForCharacter]);

  const openAudit = useCallback((): void => {
    const char = charactersRef.current[0];
    if (!char) return;
    setAuditReport(sessionId ? loadReport(sessionId) : null);
    const stored = loadTraits(char.id);
    setAuditTraits(stored ?? []);
    setAuditOpen(true);
    if (!stored || stored.length === 0) void extractAuditTraits();
  }, [charactersRef, extractAuditTraits, sessionId]);

  const startAudit = useCallback(async (): Promise<void> => {
    const char = charactersRef.current[0];
    const j = auditJudge();
    if (!char || !j || !sessionId || auditRunning) return;
    const traits = auditTraits.map((t) => t.trim()).filter(Boolean);
    saveTraits(char.id, traits);
    auditCancel.current = false;
    setAuditRunning({ done: 0, total: 0 });
    try {
      const report = await runAudit({
        turns: turnsRef.current,
        sessionId,
        traits,
        judgeModel: j.model,
        judge: (t, reply) => j.judge.judge(t, reply, char.name),
        onProgress: (done, total) => setAuditRunning({ done, total }),
        shouldCancel: () => auditCancel.current,
      });
      setAuditReport(report);
      saveReport(sessionId, report);
    } finally {
      setAuditRunning(null);
    }
  }, [auditJudge, auditRunning, auditTraits, charactersRef, sessionId, turnsRef]);

  const cancelAudit = useCallback((): void => {
    auditCancel.current = true;
  }, []);

  const jumpToTurn = useCallback(
    (turnId: string): void => {
      setAuditOpen(false);
      setHighlightTurnId(turnId);
      window.setTimeout(
        () =>
          document
            .getElementById(`turn-${turnId}`)
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        80
      );
    },
    [setHighlightTurnId]
  );

  return {
    auditOpen,
    setAuditOpen,
    auditTraits,
    setAuditTraits,
    auditReport,
    auditRunning,
    auditExtracting,
    auditJudge,
    extractAuditTraits,
    openAudit,
    startAudit,
    cancelAudit,
    jumpToTurn,
  };
}
