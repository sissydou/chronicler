// Removes a plain background from a picture, in place. Works on raw RGBA
// pixels so it can be tested without a browser. It only tries what it can do
// well: one even colour behind the character. Anything busier is refused.

const TOLERANCE = 42;

const near = (d: Uint8ClampedArray, i: number, c: readonly number[]) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]) < TOLERANCE;

function borderPixels(w: number, h: number): number[] {
  const out: number[] = [];
  // The bottom edge is left out: that is where the character is cut off.
  for (let x = 0; x < w; x++) out.push(x);
  for (let y = 1; y < Math.floor(h * 0.8); y++) out.push(y * w, y * w + w - 1);
  return out;
}

/** True when the top corners are see-through, i.e. the picture is a cut-out. */
export function hasClearCorners(d: Uint8ClampedArray, w: number, h: number): boolean {
  const s = Math.max(1, Math.floor(Math.min(w, h) * 0.04));
  let clear = 0;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) clear += Number(d[(y * w + x) * 4 + 3] < 16) + Number(d[(y * w + w - 1 - x) * 4 + 3] < 16);
  return clear > s * s;
}

export function cutPlainBackground(d: Uint8ClampedArray, w: number, h: number): boolean {
  const border = borderPixels(w, h);
  const middle = (channel: number) => border.map((p) => d[p * 4 + channel]).sort((a, b) => a - b)[border.length >> 1];
  const back = [middle(0), middle(1), middle(2)];
  const matching = border.filter((p) => near(d, p * 4, back));
  if (matching.length < border.length * 0.8) return false;

  const gone = new Uint8Array(w * h);
  const queue = [...matching];
  for (const p of queue) gone[p] = 1;
  let count = queue.length;
  while (queue.length > 0) {
    const p = queue.pop() as number;
    const x = p % w;
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (n < 0 || n >= gone.length || gone[n] || !near(d, n * 4, back)) continue;
      gone[n] = 1;
      count++;
      queue.push(n);
    }
  }
  if (count > w * h * 0.95) return false;

  for (let p = 0; p < gone.length; p++) {
    if (gone[p]) {
      d[p * 4 + 3] = 0;
      continue;
    }
    // Soften the rim, where the old background still shows through.
    const x = p % w;
    const open = Number(x > 0 && gone[p - 1]) + Number(x < w - 1 && gone[p + 1]) + Number(p >= w && gone[p - w]) + Number(p + w < gone.length && gone[p + w]);
    if (open >= 2) d[p * 4 + 3] = Math.min(d[p * 4 + 3], 150);
  }
  return true;
}
