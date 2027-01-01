import type { ChroniclerConfig, ProviderConfigEntry, UserPersona } from "../config";

// What the welcome page saves. Someone can come back to it (Back, a bookmark),
// so it only ever adds to or updates what is there.

/** Connect a model service and use it for the chat. */
export function withProvider(cfg: ChroniclerConfig, entry: ProviderConfigEntry): Partial<ChroniclerConfig> {
  const made = { ...entry, base_url: entry.base_url?.trim(), api_key: entry.api_key.trim(), model: entry.model.trim() };
  const known = cfg.providers.some((p) => p.id === made.id);
  return {
    providers: known ? cfg.providers.map((p) => (p.id === made.id ? made : p)) : [...cfg.providers, made],
    active_provider_id: made.id,
    ...(cfg.roles?.chat ? { roles: { ...cfg.roles, chat: made.id } } : {}),
  };
}

const isNobody = (p: UserPersona) => !p.name.trim() || p.name === "You";

/** Who the player is. Takes the place of the nameless default. */
export function withPersona(cfg: ChroniclerConfig, name: string, description: string): Partial<ChroniclerConfig> {
  const as = name.trim();
  if (!as) return {};
  const list = cfg.user_personas ?? [];
  const old = list.find((p) => p.name === as) ?? list.find(isNobody);
  const about = description.trim();
  const me: UserPersona = { id: old?.id ?? `persona-${Date.now().toString(36)}`, name: as, ...(about ? { description: about } : {}) };
  return {
    user_personas: old ? list.map((p) => (p === old ? me : p)) : [...list, me],
    active_persona_id: me.id,
    user_persona: me,
  };
}
