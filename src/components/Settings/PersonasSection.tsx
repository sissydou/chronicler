import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import type { UserPersona } from "../../lib/config";
import { SettingsSectionHeading } from "./SettingsPrimitives";

interface PersonasSectionProps {
  personas: UserPersona[];
  activeId: string | undefined;
  onChange: (next: UserPersona[], activeId: string) => void;
}

export const PersonasSection = memo(function PersonasSection({
  personas,
  activeId,
  onChange,
}: PersonasSectionProps) {
  const { t: tr } = useI18n();

  function update(id: string, patch: Partial<UserPersona>): void {
    const next = personas.map((p) => (p.id === id ? { ...p, ...patch } : p));
    onChange(next, activeId ?? next[0]?.id ?? "default");
  }

  function add(): void {
    const id = `persona-${personas.length + 1}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const next = [...personas, { id, name: "Untitled persona" }];
    onChange(next, id);
  }

  function remove(id: string): void {
    if (personas.length <= 1) return;
    const next = personas.filter((p) => p.id !== id);
    const newActive = activeId === id ? next[0].id : activeId ?? next[0].id;
    onChange(next, newActive);
  }

  return (
    <div>
      <SettingsSectionHeading
        title={tr("settings.yourPersonas")}
        description={tr("settings.eachPersonaIsAUserCharacter")}
        action={
          <button
            type="button"
            onClick={add}
            className="text-xs px-2.5 py-1 rounded-lg border border-neutral-700/80 bg-neutral-900/60 text-neutral-200 hover:border-emerald-500/60 hover:text-white"
          >
            {tr("settings.addPersona")}
          </button>
        }
      />

      <div className="space-y-2.5">
        {personas.map((p) => {
          const isActive = p.id === activeId;
          return (
            <div
              key={p.id}
              className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                isActive
                  ? "border-emerald-600/70 bg-emerald-500/5"
                  : "border-neutral-800/90 bg-neutral-950/75"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <input
                    type="radio"
                    name="active-persona"
                    checked={isActive}
                    onChange={() => onChange(personas, p.id)}
                    className="accent-emerald-500 shrink-0"
                    title={tr("settings.makeThisTheDefaultPersonaFor")}
                  />
                  <input
                    type="text"
                    value={p.name}
                    onChange={(e) =>
                      update(p.id, { name: e.currentTarget.value })
                    }
                    placeholder={tr("settings.personaName")}
                    className="flex-1 min-w-0 bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1 text-sm text-neutral-100 placeholder:text-neutral-600"
                  />
                  {isActive && (
                    <span className="hidden sm:inline-flex shrink-0 text-[10px] uppercase tracking-wider font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2 py-0.5">
                      {tr("settings.defaultBadge")}
                    </span>
                  )}
                </div>
                {personas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(p.id)}
                    className="text-xs text-neutral-500 hover:text-red-400 px-1.5 py-0.5 rounded hover:bg-red-950/40 shrink-0"
                    title={tr("settings.removeThisPersona")}
                  >
                    {tr("common.remove")}
                  </button>
                )}
              </div>

              <textarea
                value={p.description ?? ""}
                onChange={(e) =>
                  update(p.id, { description: e.currentTarget.value })
                }
                placeholder={tr("settings.aTravelerVisitingTheCoastalTown")}
                rows={2}
                className="w-full bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-600 resize-y"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});
