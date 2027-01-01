// Spots a large chat model that also does the background work, and finds a small
// one on the same server for it.
//
// After every reply a few background calls run (facts, scene, ledger, summary).
// On a large model they can add most of a minute to each turn; a small model for
// them is the real fix.

import type { ChroniclerConfig, ProviderConfigEntry } from "../config";
import { listModels, type ListKind } from "./list-models";
import { paramBillions, suggestChatModel } from "./ollama-models";

const BIG_B = 12;
const OLLAMA = "http://host.docker.internal:11434";

/** The chat provider when it is a large model that is also doing the background
 *  work, with its size. `reportedB` is the size the server reports, needed for
 *  ":latest" names, which say nothing. */
export function bigSharedModel(cfg: ChroniclerConfig, reportedB?: number): { provider: ProviderConfigEntry; billions: number } | null {
  const active = cfg.providers.find((p) => p.id === cfg.active_provider_id) ?? cfg.providers[0];
  if (!active || active.kind === "mock") return null;
  const billions = paramBillions(active.model) ?? reportedB;
  if (billions === undefined || billions < BIG_B) return null;
  const bg = cfg.extraction_provider_id ? cfg.providers.find((p) => p.id === cfg.extraction_provider_id) : undefined;
  return bg && bg.id !== active.id && bg.kind !== "mock" ? null : { provider: active, billions };
}

/** The size Ollama reports for a model whose name does not say it. */
export async function reportedSize(p: ProviderConfigEntry | undefined): Promise<number | undefined> {
  if (!p || p.kind !== "ollama" || paramBillions(p.model) !== null) return undefined;
  const r = await listModels("ollama", p.base_url ?? OLLAMA, "");
  return r.ok ? r.models.find((m) => m.id === p.model)?.billions : undefined;
}

/** A small chat model on the same server, as a second provider. */
export async function smallHelper(p: ProviderConfigEntry, label: string): Promise<ProviderConfigEntry | { error: string } | null> {
  const list = await listModels(p.kind as ListKind, p.base_url ?? (p.kind === "ollama" ? OLLAMA : ""), p.api_key ?? "");
  if (!list.ok) return { error: list.reason };
  const sizes: Record<string, number> = {};
  for (const m of list.models) if (m.billions !== undefined) sizes[m.id] = m.billions;
  const model = suggestChatModel(list.models.map((m) => m.id).filter((id) => id !== p.model), sizes);
  return model ? { ...p, id: `bg-${Date.now().toString(36)}`, label, model, disable_thinking: true } : null;
}
