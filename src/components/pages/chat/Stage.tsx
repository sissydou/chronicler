import type { CSSProperties } from "react";
import { castColor, demoBackdrop } from "../../../lib/art/cast";
import type { Mood } from "../../../lib/art/moods";
import { useArt, worldKey } from "../../../lib/art/store";
import { ambientFor } from "../../../lib/images/ambient";
import type { Character } from "../../../lib/orchestrator/types";
import { usePref } from "../../../lib/ui/prefs";
import { Portrait, tagColor } from "../../ui/kit";
import { useApp } from "../app-context";

/** The picture behind a scene: the one drawn for it, else the world's, else the
 *  one a built-in character comes with. */
export function useBackdrop(cast: readonly Character[]): string | undefined {
  const app = useApp();
  const art = useArt();
  if (app.backdropUrl) return app.backdropUrl;
  for (const c of cast) {
    for (const id of [...(c.world_ids ?? []), c.world_id]) {
      const url = id && art.get(worldKey(id));
      if (url) return url;
    }
  }
  return cast.map((c) => demoBackdrop(c.id)).find(Boolean);
}

/** Where the scene plays and who is speaking. */
export function Stage({ who, mood, cast }: { who?: Character; mood: Mood; cast: readonly Character[] }) {
  const app = useApp();
  const backdrop = useBackdrop(cast);
  const [stand] = usePref("no-sprite", ["card", "sign"]);
  const wash = app.config.images?.ambient === false ? null : ambientFor(app.sceneBoard);
  return (
    <>
      <div className={`v-bg${backdrop ? "" : " c-dots"}`} style={backdrop ? { backgroundImage: `url("${backdrop}")` } : who && { ...tagColor(castColor(who)) }} aria-hidden="true" />
      {wash && <div className="v-wash" style={{ background: wash }} aria-hidden="true" />}
      {who && (
        <div key={who.id} className="v-stand" style={{ "--s": (who.art?.scale ?? 100) / 100, "--l": `${who.art?.lift ?? 0}%`, ...tagColor(castColor(who)) } as CSSProperties}>
          <Portrait who={stand === "sign" ? { ...who, avatar_url: undefined } : who} mood={mood} alt={who.name} />
        </div>
      )}
    </>
  );
}
