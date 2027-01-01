// A PNG card hides its JSON in a tEXt chunk as base64. Decoding that base64
// gives bytes, not text: read one byte per character and every name outside
// ASCII comes out garbled ("沈渡" became "æ²æ¸¡").
// Run: npx tsx tests/card-parser.test.ts

import { parseCard } from "../src/lib/cards/parser";

function check(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`  ok  ${msg}`);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  // The parser skips the CRC, so four zero bytes stand in for it.
  return Buffer.concat([length, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
}

function pngCard(json: Buffer, keyword = "chara"): Uint8Array {
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", Buffer.alloc(13)),
      chunk("tEXt", Buffer.from(`${keyword}\0${json.toString("base64")}`, "ascii")),
      chunk("IEND", Buffer.alloc(0)),
    ])
  );
}

const SHEN_DU = `{"spec":"chara_card_v2","spec_version":"2.0","data":{"name":"沈渡","first_mes":"“最后一班。”她侧身让开 ⛴️"}}`;

async function main(): Promise<void> {
  console.log("--- card parser test ---");

  {
    const { card, raw_json, source } = await parseCard(pngCard(Buffer.from(SHEN_DU, "utf8")));
    check(source === "png", "a PNG card is read as a PNG card");
    check(card.data.name === "沈渡", `a Chinese name survives a PNG card (got ${JSON.stringify(card.data.name)})`);
    check(card.data.first_mes === "“最后一班。”她侧身让开 ⛴️", "curly quotes and emoji in the greeting survive");
    check(raw_json === SHEN_DU, "the stored raw card is the author's JSON, not a garbled copy");
  }

  {
    const { card } = await parseCard(pngCard(Buffer.from(SHEN_DU, "utf8"), "ccv3"));
    check(card.data.name === "沈渡", "the same holds for a card stored under the v3 keyword");
  }

  {
    // Tools that call btoa() on the JSON directly write one byte per character,
    // which is not valid UTF-8. Those cards imported fine before and still must.
    const latin1 = `{"spec":"chara_card_v2","spec_version":"2.0","data":{"name":"Zoé"}}`;
    const { card } = await parseCard(pngCard(Buffer.from(latin1, "latin1")));
    check(card.data.name === "Zoé", `a card written with plain btoa() still reads (got ${JSON.stringify(card.data.name)})`);
  }

  console.log("\n--- PASS: card parser ---");
}

main().catch((err) => {
  console.error("Test threw:", err);
  process.exit(1);
});
