import { memo } from "react";
import { useI18n } from "../../lib/i18n";
import type { ChroniclerConfig } from "../../lib/config";
import {
  LabeledInput,
  LabeledSelect,
  RadioCard,
  SettingsSectionHeading,
} from "./SettingsPrimitives";

interface MemoryBackendSectionProps {
  value: ChroniclerConfig["yantrikdb"];
  onChange: (next: ChroniclerConfig["yantrikdb"]) => void;
}

export const MemoryBackendSection = memo(function MemoryBackendSection({
  value,
  onChange,
}: MemoryBackendSectionProps) {
  const { t: tr } = useI18n();

  return (
    <div>
      <SettingsSectionHeading title={tr("settings.memoryBackend")} />
      <div
        role="radiogroup"
        aria-label={tr("settings.memoryBackend")}
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        <RadioCard
          active={value.kind === "memory"}
          title={tr("settings.inMemory")}
          subtitle={tr("settings.ephemeralForTesting")}
          onClick={() => onChange({ kind: "memory" })}
        />
        <RadioCard
          active={value.kind === "mcp"}
          title="YantrikDB (MCP)"
          subtitle={tr("settings.persistentSemanticRecall")}
          onClick={() =>
            onChange({
              kind: "mcp",
              mcp: value.mcp ?? {
                kind: "streamable-http",
                url: "/api/mcp",
              },
            })
          }
        />
      </div>

      {value.kind === "mcp" && (
        <div className="chr-slide-down mt-3 space-y-2.5 border border-neutral-800/90 rounded-xl p-3.5 bg-neutral-950/75">
          <LabeledSelect
            label={tr("mcp.transport")}
            value={value.mcp?.kind ?? "streamable-http"}
            options={[
              { value: "streamable-http", label: "streamable-http" },
              { value: "sse", label: "sse" },
            ]}
            onChange={(v) =>
              onChange({
                kind: "mcp",
                mcp: {
                  ...(value.mcp ?? { kind: "sse", url: "" }),
                  kind: v as "sse" | "streamable-http",
                },
              })
            }
          />
          <LabeledInput
            label="url"
            value={value.mcp?.url ?? ""}
            onChange={(v) =>
              onChange({
                kind: "mcp",
                mcp: {
                  ...(value.mcp ?? { kind: "sse", url: "" }),
                  url: v,
                },
              })
            }
            placeholder="/api/mcp"
          />
          <LabeledInput
            label={tr("settings.bearerToken")}
            value={value.mcp?.authToken ?? ""}
            onChange={(v) =>
              onChange({
                kind: "mcp",
                mcp: {
                  ...(value.mcp ?? { kind: "sse", url: "" }),
                  authToken: v,
                },
              })
            }
            type="password"
          />
          <p className="text-[11px] text-neutral-400 leading-relaxed">
            {tr("settings.defaultIs")}{" "}
            <code className="text-neutral-200 bg-neutral-900 px-1 rounded">
              /api/mcp
            </code>{" "}
            {tr("settings.theNodeServerProxiesToThe")}{" "}
            <code className="text-neutral-200 bg-neutral-900 px-1 rounded">
              docker-compose.yml
            </code>
            {tr("settings.overrideOnlyIfYouRunYantrikdb")}
          </p>
        </div>
      )}
    </div>
  );
});
