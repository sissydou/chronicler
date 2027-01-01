// Cutting a character out of a plain background, and telling when that is not
// possible. Run: npx tsx tests/cutout.test.ts
import assert from "node:assert/strict";
import { cutPlainBackground, hasClearCorners } from "../src/lib/art/cutout";

console.log("--- cutout test ---");
const W = 40, H = 60;
type Px = [number, number, number, number?];
const image = (at: (x: number, y: number) => Px) => {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b, a = 255] = at(x, y); d.set([r, g, b, a], (y * W + x) * 4); }
  return d;
};
const alpha = (d: Uint8ClampedArray, x: number, y: number) => d[(y * W + x) * 4 + 3];
const body = (x: number, y: number) => x >= 10 && x < 30 && y >= 12;
const noise = (x: number, y: number) => ((x * 7 + y * 13) % 9) - 4;

const plain = image((x, y) => (body(x, y) ? (x === 20 && y === 30 ? [250, 250, 250] : [90, 40, 60]) : [248 + noise(x, y) / 2, 250, 246]));
assert.equal(hasClearCorners(plain, W, H), false);
assert.equal(cutPlainBackground(plain, W, H), true);
assert.equal(alpha(plain, 2, 2), 0, "the background is gone");
assert.equal(alpha(plain, 20, 40), 255, "the character is not");
assert.equal(alpha(plain, 20, 30), 255, "a white spot inside the character stays: it is not connected to the edge");
assert.equal(hasClearCorners(plain, W, H), true);

const busy = image((x, y) => (body(x, y) ? [90, 40, 60] : [(x * 37) % 255, (y * 53) % 255, (x * y * 11) % 255]));
const before = busy.slice();
assert.equal(cutPlainBackground(busy, W, H), false, "a detailed background is refused");
assert.deepEqual(busy, before, "and the picture is left as it was");
assert.equal(cutPlainBackground(image(() => [255, 255, 255]), W, H), false, "a blank picture has no character to keep");
console.log("  ok  cut and refuse\n\n--- PASS: cutout ---");
