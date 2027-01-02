// The web loads ZCOOL QingKe HuangYou as ~90 small WOFF2 pieces; iOS needs one
// font file. This joins the pieces into a TrueType font for the app.
// Run: node scripts/build-ios-font.mjs

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FROM = join(root, "src/fonts/zcool-qingke-huangyou");
const TO = join(root, "ios/ChroniclerApp/Resources/Fonts/ZCOOLQingKeHuangYou-Regular.ttf");

const TAGS = "cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
  .match(/.{4}(?= |$)/g);

class Reader {
  constructor(buf, pos = 0) { this.buf = buf; this.pos = pos; }
  u8() { return this.buf[this.pos++]; }
  u16() { this.pos += 2; return this.buf.readUInt16BE(this.pos - 2); }
  i16() { this.pos += 2; return this.buf.readInt16BE(this.pos - 2); }
  u32() { this.pos += 4; return this.buf.readUInt32BE(this.pos - 4); }
  take(n) { this.pos += n; return this.buf.subarray(this.pos - n, this.pos); }
  base128() { let v = 0; for (;;) { const b = this.u8(); v = v * 128 + (b & 127); if (!(b & 128)) return v; } }
  short255() { const c = this.u8(); return c === 253 ? this.u16() : c === 255 ? this.u8() + 253 : c === 254 ? this.u8() + 506 : c; }
}

/** The tables of one WOFF2 piece, still in their WOFF2 form. */
function unpack(file) {
  const r = new Reader(readFileSync(file));
  if (r.take(4).toString("latin1") !== "wOF2") throw new Error(`${file} is not WOFF2`);
  r.pos = 12;
  const count = r.u16();
  r.pos = 20;
  const packed = r.u32();
  r.pos = 48;
  const dir = [];
  for (let i = 0; i < count; i++) {
    const flags = r.u8();
    const tag = (flags & 63) === 63 ? r.take(4).toString("latin1") : TAGS[flags & 63];
    const version = flags >> 6;
    const length = r.base128();
    const changed = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    dir.push({ tag, changed, length: changed ? r.base128() : length });
  }
  const data = new Reader(brotliDecompressSync(r.take(packed)));
  return Object.fromEntries(dir.map((t) => [t.tag, { changed: t.changed, data: data.take(t.length) }]));
}

const signed = (flag, v) => (flag & 1 ? v : -v);

/** Glyph outlines, from the packed form (WOFF2 specification, section 5.1). */
function outlines({ changed, data }) {
  if (!changed) throw new Error("expected packed outlines");
  const h = new Reader(data);
  h.u16();
  if (h.u16()) throw new Error("overlap flags are not supported");
  const count = h.u16();
  h.u16();
  const sizes = Array.from({ length: 7 }, () => h.u32());
  const [contours, points, flags, glyphs, parts, boxes] = sizes.map((n) => new Reader(h.take(n)));
  const hasBox = boxes.take(4 * ((count + 31) >> 5));
  const out = [];
  for (let g = 0; g < count; g++) {
    const n = contours.i16();
    const boxed = hasBox[g >> 3] & (128 >> (g & 7));
    if (n === 0) { out.push(null); continue; }
    if (n < 0) {
      const list = [];
      let more = true, hinted = false;
      while (more) {
        const f = parts.u16();
        list.push({ flags: f & ~0x100, glyph: parts.u16(), rest: parts.take((f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 64 ? 4 : f & 128 ? 8 : 0)) });
        more = !!(f & 32);
        hinted ||= !!(f & 256);
      }
      if (hinted) glyphs.short255();
      out.push({ parts: list, box: [boxes.i16(), boxes.i16(), boxes.i16(), boxes.i16()] });
      continue;
    }
    const ends = [];
    let total = 0;
    for (let c = 0; c < n; c++) ends.push((total += points.short255()) - 1);
    const pts = [];
    let x = 0, y = 0;
    for (let p = 0; p < total; p++) {
      const raw = flags.u8(), f = raw & 127, b0 = glyphs.u8();
      let dx = 0, dy = 0;
      if (f < 10) dy = signed(f, ((f & 14) << 7) + b0);
      else if (f < 20) dx = signed(f, (((f - 10) & 14) << 7) + b0);
      else if (f < 84) { const k = f - 20; dx = signed(f, 1 + (k & 48) + (b0 >> 4)); dy = signed(f >> 1, 1 + ((k & 12) << 2) + (b0 & 15)); }
      else if (f < 120) { const k = f - 84; dx = signed(f, 1 + (Math.floor(k / 12) << 8) + b0); dy = signed(f >> 1, 1 + (((k % 12) >> 2) << 8) + glyphs.u8()); }
      else if (f < 124) { const b1 = glyphs.u8(); dx = signed(f, (b0 << 4) + (b1 >> 4)); dy = signed(f >> 1, ((b1 & 15) << 8) + glyphs.u8()); }
      else { dx = signed(f, (b0 << 8) + glyphs.u8()); dy = signed(f >> 1, glyphs.u16()); }
      pts.push([(x += dx), (y += dy), !(raw & 128)]);
    }
    glyphs.short255();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    out.push({ ends, pts, box: boxed ? [boxes.i16(), boxes.i16(), boxes.i16(), boxes.i16()] : [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  return out;
}

function advances(hmtx, hhea, count) {
  const wide = hhea.data.readUInt16BE(34);
  const r = new Reader(hmtx.data);
  if (hmtx.changed) r.u8();
  const adv = [];
  for (let i = 0; i < wide; i++) { adv.push(r.u16()); if (!hmtx.changed) r.u16(); }
  while (adv.length < count) adv.push(adv[wide - 1]);
  return adv;
}

function characters(cmap) {
  const map = new Map();
  const d = cmap.data;
  for (let i = 0; i < d.readUInt16BE(2); i++) {
    const at = d.readUInt32BE(4 + i * 8 + 4);
    const format = d.readUInt16BE(at);
    if (format === 12) {
      for (let g = 0; g < d.readUInt32BE(at + 12); g++) {
        const [from, to, glyph] = [0, 4, 8].map((o) => d.readUInt32BE(at + 16 + g * 12 + o));
        for (let c = from; c <= to; c++) map.set(c, glyph + c - from);
      }
    } else if (format === 4) {
      const n = d.readUInt16BE(at + 6) / 2;
      for (let s = 0; s < n; s++) {
        const end = d.readUInt16BE(at + 14 + s * 2), from = d.readUInt16BE(at + 16 + (n + s) * 2);
        const delta = d.readUInt16BE(at + 16 + (2 * n + s) * 2), rangeAt = at + 16 + (3 * n + s) * 2, range = d.readUInt16BE(rangeAt);
        for (let c = from; c <= end && c < 0xffff; c++) {
          const g = range ? d.readUInt16BE(rangeAt + range + (c - from) * 2) : c;
          if (range ? g : true) map.set(c, (g + delta) & 0xffff);
        }
      }
    }
  }
  return map;
}

const u16 = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16BE(x & 0xffff, i * 2)); return b; };
const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };

function encode(g) {
  if (!g) return Buffer.alloc(0);
  const head = u16(g.parts ? -1 : g.ends.length, ...g.box);
  if (g.parts) return Buffer.concat([head, ...g.parts.flatMap((p) => [u16(p.flags, p.glyph), p.rest])]);
  const flags = [], xs = [], ys = [];
  let px = 0, py = 0;
  for (const [x, y, on] of g.pts) {
    let f = on ? 1 : 0;
    for (const [d, out, short, same] of [[x - px, xs, 2, 16], [y - py, ys, 4, 32]]) {
      if (d === 0) f |= same;
      else if (Math.abs(d) < 256) { f |= short | (d > 0 ? same : 0); out.push(Math.abs(d)); }
      else out.push((d >> 8) & 255, d & 255);
    }
    flags.push(f);
    px = x; py = y;
  }
  return Buffer.concat([head, u16(...g.ends, 0), Buffer.from([...flags, ...xs, ...ys])]);
}

// ---- Join ----
const glyphs = [], adv = [], chars = new Map();
let first;
for (const name of readdirSync(FROM).filter((f) => f.endsWith(".woff2")).sort()) {
  const t = unpack(join(FROM, name));
  const shapes = outlines(t.glyf), wide = advances(t.hmtx, t.hhea, shapes.length), moved = new Map();
  const add = (old) => {
    if (moved.has(old)) return moved.get(old);
    const id = glyphs.length;
    moved.set(old, id);
    glyphs.push(shapes[old]);
    adv.push(wide[old]);
    if (shapes[old]?.parts) glyphs[id] = { ...shapes[old], parts: shapes[old].parts.map((p) => ({ ...p, glyph: add(p.glyph) })) };
    return id;
  };
  if (!first) { first = t; add(0); }
  for (const [c, g] of characters(t.cmap)) if (g && !chars.has(c)) chars.set(c, add(g));
}

const body = glyphs.map((g) => { const b = encode(g); return b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b; });
const loca = [0];
for (const b of body) loca.push(loca.at(-1) + b.length);
const boxes = glyphs.filter(Boolean).map((g) => g.box);
const edge = (i, pick) => boxes.reduce((m, b) => pick(m, b[i]), boxes[0][i]);

const head = Buffer.from(first.head.data);
head.writeUInt32BE(0, 8);
[edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)].forEach((v, i) => head.writeInt16BE(v, 36 + i * 2));
head.writeInt16BE(1, 50);
const hhea = Buffer.from(first.hhea.data);
hhea.writeUInt16BE(adv.length, 34);
const points = Math.max(...glyphs.map((g) => g?.pts?.length ?? 0)), loops = Math.max(...glyphs.map((g) => g?.ends?.length ?? 0));
const maxp = Buffer.concat([u32(0x10000), u16(glyphs.length, points, loops, points * 4, loops * 4, 1, 0, 0, 0, 0, 0, 0, 8, 2)]);

const sorted = [...chars].sort((a, b) => a[0] - b[0]);
const runs = [];
for (const [c, g] of sorted) {
  const r = runs.at(-1);
  if (r && c === r[1] + 1 && g === r[2] + c - r[0]) r[1] = c;
  else runs.push([c, c, g]);
}
const wideMap = Buffer.concat([u16(12, 0), u32(16 + runs.length * 12, 0, runs.length), ...runs.map((r) => u32(...r))]);
const cmap = Buffer.concat([u16(0, 2, 0, 4), u32(20), u16(3, 10), u32(20), wideMap]);

const tables = {
  "OS/2": first["OS/2"].data, cmap, glyf: Buffer.concat(body), head, hhea,
  hmtx: Buffer.concat(glyphs.map((g, i) => u16(adv[i], g?.box[0] ?? 0))),
  loca: u32(...loca), maxp, name: first.name.data, post: Buffer.concat([u32(0x30000), Buffer.alloc(28)]),
};
const names = Object.keys(tables).sort();
const sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
const power = Math.floor(Math.log2(names.length));
let at = 12 + names.length * 16;
const dir = [u32(0x10000), u16(names.length, 16 << power, power, names.length * 16 - (16 << power))], data = [];
for (const n of names) {
  const b = tables[n], pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  dir.push(Buffer.from(n, "latin1"), u32(sum(b), at, b.length));
  data.push(b, pad);
  at += b.length + pad.length;
}
const font = Buffer.concat([...dir, ...data]);
const headAt = font.readUInt32BE(12 + names.indexOf("head") * 16 + 8);
font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8);
writeFileSync(TO, font);
console.log(`${glyphs.length} glyphs, ${chars.size} characters, ${(font.length / 1e6).toFixed(1)} MB`);
