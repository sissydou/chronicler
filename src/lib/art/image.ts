// Picture work that needs a browser canvas.

import { cutPlainBackground, hasClearCorners } from "./cutout";

async function pixels(source: Blob, maxHeight: number): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; data: ImageData }> {
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // An SVG may have no size of its own.
    const w = img.naturalWidth || 800;
    const h = img.naturalHeight || 1200;
    // A drawing is redrawn at the size asked for, a photo is never blown up.
    const k = source.type.includes("svg") ? maxHeight / h : Math.min(1, maxHeight / h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, ctx, data: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not save the picture"))), type, quality));

/** Card pictures are kept with the character in localStorage, which holds about
 *  5 MB in all, and a card PNG alone can be 2 MB. Returns the original if it is
 *  already small or cannot be read. */
export async function shrinkPicture(dataUrl: string, maxHeight = 1000): Promise<string> {
  if (dataUrl.length < 220_000) return dataUrl;
  try {
    const { canvas } = await pixels(await (await fetch(dataUrl)).blob(), maxHeight);
    const small = canvas.toDataURL("image/webp", 0.86);
    return small.length < dataUrl.length ? small : dataUrl;
  } catch {
    return dataUrl;
  }
}

/** A sprite ready to store: no taller than the stage needs, and whether its
 *  background is see-through. */
export async function readSprite(file: Blob): Promise<{ blob: Blob; clear: boolean }> {
  const { canvas, data } = await pixels(file, 1800);
  return { blob: await toBlob(canvas, "image/webp", 0.92), clear: hasClearCorners(data.data, data.width, data.height) };
}

/** Cuts the character out of a plain background. Null when the background is
 *  too detailed to do that well. */
export async function cutSprite(file: Blob): Promise<Blob | null> {
  const { canvas, ctx, data } = await pixels(file, 1800);
  if (!cutPlainBackground(data.data, data.width, data.height)) return null;
  ctx.putImageData(data, 0, 0);
  return toBlob(canvas, "image/webp", 0.92);
}

/** A wide picture for a world. */
export async function readCover(file: Blob): Promise<Blob> {
  const { canvas } = await pixels(file, 1100);
  return toBlob(canvas, "image/webp", 0.86);
}
