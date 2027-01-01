import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { PluginHost } from "../lib/grimoire/host";
import { LocalStorageBackend } from "../lib/grimoire/sdk-runtime";
import { loadInTreePlugins } from "../lib/grimoire/loader";
import {
  loadOutOfTreePlugins,
  subscribeToPluginEvents,
} from "../lib/grimoire/dynamic-loader";
import type { YantrikClient } from "../lib/yantrikdb/client";
import type { LlmProvider } from "../lib/providers";
import type { ChatTurn } from "../lib/orchestrator/types";

interface UseGrimoireHostArgs {
  clientRef: MutableRefObject<YantrikClient>;
  providerRef: MutableRefObject<LlmProvider>;
  modelRef: MutableRefObject<string>;
  sessionId: string | null;
  setTurns: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
}

export function useGrimoireHost({
  clientRef,
  providerRef,
  modelRef,
  sessionId,
  setTurns,
}: UseGrimoireHostArgs) {
  const grimoireHostRef = useRef<PluginHost | null>(null);
  const [grimoireSlashCommands, setGrimoireSlashCommands] = useState<
    { name: string; description: string }[]
  >([]);
  const [grimoireVersion, setGrimoireVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const host = new PluginHost({
        client: clientRef.current,
        provider: providerRef.current,
        model: modelRef.current,
        storage: new LocalStorageBackend(),
      });
      grimoireHostRef.current = host;
      const unsubscribe = host.subscribe(() => {
        if (cancelled) return;
        setGrimoireSlashCommands(
          host.commands.list().map((c) => ({
            name: c.name,
            description: c.description,
          }))
        );
        setGrimoireVersion(host.getVersion());
      });
      try {
        await loadInTreePlugins(host);
      } catch (e) {
        console.warn("[grimoire] in-tree loader failed", e);
      }
      try {
        await loadOutOfTreePlugins(host);
      } catch (e) {
        console.warn("[grimoire] out-of-tree initial load failed", e);
      }
      const unsubscribePluginEvents = subscribeToPluginEvents(host);
      if (cancelled) {
        unsubscribe();
        unsubscribePluginEvents();
        return;
      }
      setGrimoireSlashCommands(
        host.commands.list().map((c) => ({
          name: c.name,
          description: c.description,
        }))
      );
      setGrimoireVersion(host.getVersion());
      (
        host as unknown as {
          __unsubscribe?: () => void;
          __unsubscribePluginEvents?: () => void;
        }
      ).__unsubscribe = unsubscribe;
      (
        host as unknown as {
          __unsubscribePluginEvents?: () => void;
        }
      ).__unsubscribePluginEvents = unsubscribePluginEvents;
    })();
    return () => {
      cancelled = true;
      const h = grimoireHostRef.current;
      if (h) {
        const x = h as unknown as {
          __unsubscribe?: () => void;
          __unsubscribePluginEvents?: () => void;
        };
        if (x.__unsubscribe) x.__unsubscribe();
        if (x.__unsubscribePluginEvents) x.__unsubscribePluginEvents();
        void h.unloadAll();
      }
      grimoireHostRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSlashCommand = useCallback(
    async (name: string, args: string): Promise<void> => {
      const host = grimoireHostRef.current;
      if (!host) {
        console.warn("[grimoire] no host available for /" + name);
        return;
      }
      const result = await host.triggerCommand(name, args);
      if (!result) return;
      const synthetic: ChatTurn = {
        id: crypto.randomUUID(),
        role: "system",
        speaker: result.kind === "error" ? "system:error" : "system:slash",
        content: result.kind === "error" ? `⚠ ${result.content}` : result.content,
        created_at: new Date().toISOString(),
        session_id: sessionId ?? "no-session",
      };
      setTurns((prev) => [...prev, synthetic]);
    },
    [sessionId, setTurns]
  );

  return {
    grimoireHostRef,
    grimoireSlashCommands,
    grimoireVersion,
    onSlashCommand,
  };
}
