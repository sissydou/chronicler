import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { ImageService } from "../lib/images/service";
import { createImageCache } from "../lib/images/cache";
import { proxyPostJson } from "../lib/providers";
import type { ChroniclerConfig } from "../lib/config";
import type { Character } from "../lib/orchestrator/types";
import type { SceneState } from "../lib/scene/state";

interface UseSceneVisualsArgs {
  config: ChroniclerConfig;
  characters: Character[];
  sceneBoard: SceneState;
  sceneBoardRef: MutableRefObject<SceneState>;
}

export function useSceneVisuals({
  config,
  characters,
  sceneBoard,
  sceneBoardRef,
}: UseSceneVisualsArgs) {
  const imageServiceRef = useRef<ImageService | null>(null);
  if (!imageServiceRef.current) {
    imageServiceRef.current = new ImageService(createImageCache(), proxyPostJson);
  }

  const [generatedPortraits, setGeneratedPortraits] = useState<Record<string, string>>({});
  const generatedPortraitsRef = useRef(generatedPortraits);
  generatedPortraitsRef.current = generatedPortraits;

  const [backdropUrl, setBackdropUrl] = useState<string | null>(null);
  const [imageStatus, setImageStatus] = useState<{ busy: string | null; error?: string }>({
    busy: null,
  });

  // Portraits: one per character without an avatar, generated once and cached.
  useEffect(() => {
    const cfg = config.images;
    if (!cfg?.generate || !cfg.backend?.base_url) return;
    let cancelled = false;
    void (async () => {
      for (const c of characters) {
        if (c.avatar_url || generatedPortraitsRef.current[c.id]) continue;
        setImageStatus({ busy: `portrait of ${c.name}` });
        try {
          const r = await imageServiceRef.current!.portrait(
            { name: c.name, description: c.description },
            cfg
          );
          if (cancelled) return;
          setGeneratedPortraits((p) => ({ ...p, [c.id]: r.url }));
          setImageStatus({ busy: null });
        } catch (e) {
          if (!cancelled) {
            setImageStatus({
              busy: null,
              error: e instanceof Error ? e.message : String(e),
            });
          }
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [characters, config.images]);

  // Backdrop: redrawn when the scene moves (location or time of day), debounced.
  useEffect(() => {
    const cfg = config.images;
    if (!cfg?.generate || !cfg.backend?.base_url || !sceneBoard.location) {
      setBackdropUrl(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setImageStatus({ busy: "scene backdrop" });
      imageServiceRef
        .current!.backdrop(sceneBoardRef.current, cfg)
        .then((r) => {
          if (cancelled) return;
          if (r) setBackdropUrl(r.url);
          setImageStatus({ busy: null });
        })
        .catch((e) => {
          if (!cancelled) {
            setImageStatus({
              busy: null,
              error: e instanceof Error ? e.message : String(e),
            });
          }
        });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sceneBoard.location, sceneBoard.time, config.images, sceneBoardRef]);

  const redrawBackdrop = useCallback((): void => {
    const cfg = config.images;
    if (!cfg?.generate || !cfg.backend?.base_url) return;
    setImageStatus({ busy: "scene backdrop" });
    imageServiceRef
      .current!.backdrop(sceneBoardRef.current, cfg, undefined, true)
      .then((r) => {
        if (r) setBackdropUrl(r.url);
        setImageStatus({ busy: null });
      })
      .catch((e) =>
        setImageStatus({
          busy: null,
          error: e instanceof Error ? e.message : String(e),
        })
      );
  }, [config.images, sceneBoardRef]);

  const drawSprite = useCallback(
    async (c: { name: string; description?: string }): Promise<string> => {
      const cfg = config.images;
      if (!cfg?.backend?.base_url) throw new Error("no image backend configured");
      return (await imageServiceRef.current!.sprite(c, cfg)).url;
    },
    [config.images]
  );

  return {
    drawSprite,
    generatedPortraits,
    backdropUrl,
    imageStatus,
    redrawBackdrop,
  };
}
