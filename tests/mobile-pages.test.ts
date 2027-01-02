// What the phone's pages need besides the chat: built-in characters, editing,
// worlds, free stories, branching, suggestions, the scene and the search.
// Run: npx tsx tests/mobile-pages.test.ts

import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMobileApiHandler } from "../server/mobile/index";
import { Storage } from "../server/storage.mjs";
import type { ChroniclerConfig } from "../src/lib/config";

let failed = 0;
function check(ok: boolean, what: string) {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`);
  if (!ok) failed++;
}

// ---- A model that answers by what it is asked ----
interface Asked {
  chat: boolean;
  system: string;
  text: string;
  messages: { role: string; content: string }[];
}
const asked: Asked[] = [];
const model = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const body = JSON.parse(raw || "{}") as { stream?: boolean; messages: { role: string; content: string }[] };
    const all = body.messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
    const system = body.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    asked.push({ chat: !!body.stream, system, text: all, messages: body.messages });
    const reply = /Describe this image/.test(all) ? "The image shows a wet paper lantern on a wooden step."
      : /suggest what the USER/.test(all) ? "1. 我来帮你。\n2. 门外是谁？\n3. *我吹灭了灯。*"
      : /status board/.test(all) ? '{"location":"盐页书店","time":"深夜","present":["Ren"]}'
      : "Ren 从柜台后面抬起头，把马灯往你这边推了推，没有马上说话。";
    if (!body.stream) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: reply }, finish_reason: "stop" }] }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply }, finish_reason: null }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
});
await new Promise<void>((done) => model.listen(0, "127.0.0.1", done));

const dir = mkdtempSync(join(tmpdir(), "chronicler-pages-"));
const storage = new Storage(dir);
await (storage as { init?: () => Promise<void> }).init?.();
const { handle, configStore, kv } = createMobileApiHandler({ storage: storage as never, appVersion: "t", yantrikdbUrl: "", apiToken: "t0ken", yantrikdbMode: "memory" });
const server = http.createServer(async (req, res) => {
  if (!(await handle(req, res))) res.writeHead(404).end();
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

/* eslint-disable @typescript-eslint/no-explicit-any */
async function call(method: string, path: string, body?: unknown, token = "t0ken"): Promise<{ status: number; json: any; raw: Response }> {
  const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const copy = res.clone();
  return { status: res.status, json: await res.json().catch(() => null), raw: copy };
}
async function say(session: string, body: unknown): Promise<Record<string, any>> {
  const res = await fetch(`${base}/sessions/${session}/messages`, { method: "POST", headers: { authorization: "Bearer t0ken", "content-type": "application/json" }, body: JSON.stringify(body) });
  const events: Record<string, any> = {};
  for (const part of (await res.text()).split("\n\n")) {
    const name = /^event: (.+)$/m.exec(part)?.[1];
    const data = /^data: (.+)$/m.exec(part)?.[1];
    if (name && data) events[name] = JSON.parse(data);
  }
  return events;
}
const turnsOf = async (id: string) => (await call("GET", `/sessions/${id}/turns`)).json.turns as any[];

await configStore.patch({
  active_provider_id: "m",
  providers: [{ id: "m", kind: "openai-compat", label: "M", base_url: `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`, api_key: "k", model: "m" }],
  user_personas: [{ id: "lin", name: "林远", description: "来海边住一周的旅人" }],
  active_persona_id: "lin",
} as unknown as Partial<ChroniclerConfig>);

try {
  console.log("--- built-in characters ---");
  const ren = await call("POST", "/characters/builtin", { key: "ren", locale: "zh-CN" });
  check(ren.status === 201 && ren.json.character.builtin === "ren", "one is brought into the library and says which it is");
  check(ren.json.character.as_shipped === true, "it is marked as not rewritten");
  const again = await call("POST", "/characters/builtin", { key: "ren", locale: "zh-CN" });
  check(again.json.character.id === ren.json.character.id && (await kv.listCharacters()).length === 1, "asking twice doesn't add it twice");
  check((await call("POST", "/characters/builtin", { key: "nobody" })).status === 400, "an unknown one is refused");
  const renId = ren.json.character.id as string;
  const mei = (await call("POST", "/characters/builtin", { key: "mei", locale: "zh-CN" })).json.character;

  console.log("--- the list stays light ---");
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await kv.upsertCharacter({ id: "web-1", name: "网页来的", avatar_url: `data:image/png;base64,${PNG}`, raw_card: "{}", system_prompt: "secret prompt", greetings: ["你好，{{user}}。"], world_id: "old-world" });
  const listed = (await call("GET", "/characters")).json.characters.find((c: any) => c.id === "web-1");
  check(/^\/api\/v1\/characters\/web-1\/avatar\?v=\w+$/.test(listed.avatar_url), "a picture kept inside the character becomes a link");
  check(listed.raw_card === undefined && listed.system_prompt === undefined, "what the phone never shows isn't sent");
  check(listed.world_ids?.[0] === "old-world", "a world saved the old way is still there");
  const pic = await fetch(base.replace("/api/v1", "") + listed.avatar_url, { headers: { authorization: "Bearer t0ken" } });
  check(pic.headers.get("content-type") === "image/png" && Buffer.from(await pic.arrayBuffer()).toString("base64") === PNG, "the link gives the picture");
  check((await call("GET", `/characters/${encodeURIComponent(renId)}/avatar`)).status === 404, "no picture: not found");

  console.log("--- editing ---");
  const edited = await call("PATCH", "/characters/web-1", { name: "阿岚", personality: "话少", greetings: ["来了？", "  "], color: "#45CDB4", world_ids: ["w1"], tags: ["海边"], id: "other", avatar_url: "gone", raw_card: "gone" });
  const kept = (await kv.getCharacter("web-1"))!;
  check(edited.json.character?.name === "阿岚" && kept.name === "阿岚" && kept.color === "#45CDB4" && kept.world_ids?.join() === "w1", "edits are saved");
  check(kept.greetings?.length === 1, "an empty opening is dropped");
  check(kept.avatar_url?.startsWith("data:") === true && kept.raw_card === "{}", "the picture and the original card are left alone");
  check(/阿岚/.test(kept.system_prompt ?? "") && /话少/.test(kept.system_prompt ?? ""), "the model is told about the edit");
  check((await call("PATCH", "/characters/web-1", { name: "   " })).json.character?.name === "阿岚", "a name can't be emptied");
  check((await call("PATCH", "/characters/nobody", { name: "x" })).status === 404, "editing nobody: not found");

  console.log("--- worlds ---");
  await storage.put("chronicler.worlds.v1", JSON.stringify([{ id: "w1", name: "盐岸镇", description: "海边的小镇", created_at: "2026-01-01" }]));
  check((await call("GET", "/worlds")).json.worlds?.[0]?.name === "盐岸镇", "the worlds are listed");

  console.log("--- starting ---");
  const game = (await call("POST", "/sessions", { character_ids: [renId], world_ids: ["w1"], author_note: "雨别停", author_note_depth: 2, intensity_id: "tasteful", greeting_index: 0 })).json;
  check(game.session.world_ids?.join() === "w1", "a game remembers the worlds it was put in");
  const story = (await call("POST", "/sessions", { story: { title: "末班缆车", scenario: "缆车停在半山。", greeting: "缆车停在半山。", description: "自由故事，由旁白讲述" } })).json;
  const narrator = (await kv.listCharacters()).find((c) => c.id === story.session?.character_ids[0]);
  check(story.turns?.[0]?.content === "缆车停在半山。" && story.session.title === "末班缆车", "a free story opens with the player's own words");
  check(narrator?.tags?.includes("story") === true && /缆车停在半山/.test(narrator.system_prompt ?? ""), "its narrator knows where it starts");
  check((await call("POST", "/sessions", {})).status === 400, "nobody and no story: refused");

  console.log("--- talking keeps what was chosen ---");
  const first = await say(game.session.id, { content: "有人吗？" });
  const now = (await kv.getSession(game.session.id))!;
  check(now.author_note === "雨别停" && now.author_note_depth === 2, "the note to the model survives a message");
  check(now.intensity_id === "tasteful" && now.greeting_index === 0, "so do the level and the opening");
  check(asked.filter((a) => /雨别停/.test(a.text)).length > 0, "the model was told the note");
  check(first.turn_created?.speaker === renId, "the phone is told who is about to speak");
  check(Array.isArray(first.done?.recalled) && first.done.recalled.every((m: any) => m.text && m.from), "the reply comes with what was remembered");
  const turn = (await turnsOf(game.session.id)).at(-1);
  await call("PATCH", `/sessions/${game.session.id}/turns/${turn.id}`, { content: "他笑了。" });
  check((await kv.getSession(game.session.id))!.author_note === "雨别停", "editing a line keeps it too");

  console.log("--- the scene ---");
  let scene: any = null;
  for (let i = 0; i < 40 && !scene?.location; i++) {
    await new Promise((r) => setTimeout(r, 50));
    scene = (await call("GET", `/sessions/${game.session.id}/scene`)).json.scene;
  }
  check(scene?.location === "盐页书店" && scene?.present?.[0] === "Ren", "the board is kept while playing on the phone");
  check(Array.isArray((await call("GET", `/sessions/${game.session.id}/scene`)).json.chapters), "the chapters so far come along");
  check((await call("GET", "/sessions/nope/scene")).status === 404, "no such save: not found");

  console.log("--- letting someone speak ---");
  const before = (await turnsOf(game.session.id)).length;
  await kv.saveTurns(game.session.id, [...(await turnsOf(game.session.id)), { id: "lost", role: "user", speaker: "user", content: "这句没人回。", created_at: new Date().toISOString(), session_id: game.session.id }]);
  asked.length = 0;
  const retried = await say(game.session.id, { mode: "speak" });
  const after = await turnsOf(game.session.id);
  check(after.length === before + 2 && after.at(-1).role === "assistant" && !!retried.done, "an unanswered line gets its answer, and isn't said twice");
  const chat = asked.find((a) => a.chat);
  check((chat?.text.match(/这句没人回/g) ?? []).length === 1, "the model hears that line once");

  console.log("--- several people ---");
  const group = (await call("POST", "/sessions", { character_ids: [renId, mei.id] })).json.session;
  const spoke = await say(group.id, { mode: "speak", speaker_id: mei.id });
  check(spoke.done?.assistant_turn.speaker === mei.id, "the one asked for speaks");
  await say(group.id, { mode: "regenerate", target_turn_id: spoke.done?.assistant_turn.id });
  const redone = (await turnsOf(group.id)).at(-1);
  check(redone.speaker === mei.id && redone.swipes?.length === 2, "another version is added to the same line");
  check(asked.filter((a) => a.chat).at(-1)?.system.includes(mei.personality.slice(0, 20)) === true, "and it is that person who says it again, not the first one");

  console.log("--- branching ---");
  const src = await turnsOf(game.session.id);
  const fork = (await call("POST", `/sessions/${game.session.id}/fork`, { turn_id: src[1].id, title: "另一条路" })).json;
  check(fork.turns?.length === 2 && fork.turns[1].content === src[1].content && fork.turns[1].id !== src[1].id, "a branch ends at the chosen line");
  check(fork.session?.parent_session_id === game.session.id && fork.session.title === "另一条路" && fork.session.author_note === "雨别停", "it knows where it came from and keeps the setup");
  check((await turnsOf(game.session.id)).length === src.length, "the original is untouched");
  check((await call("POST", `/sessions/${game.session.id}/fork`, { turn_id: "nope" })).status === 404, "no such line: not found");

  console.log("--- ideas ---");
  asked.length = 0;
  const ideas = (await call("POST", `/sessions/${game.session.id}/suggestions`, { draft: "我其实" })).json;
  check(JSON.stringify(ideas?.lines) === JSON.stringify(["我来帮你。", "门外是谁？", "*我吹灭了灯。*"]), "three things to say");
  check(/林远/.test(asked[0]?.text ?? "") && /我其实/.test(asked[0]?.text ?? ""), "they fit the player and what was typed");

  console.log("--- pictures ---");
  const shown = await (await fetch(`${base}/attachments`, { method: "POST", headers: { authorization: "Bearer t0ken", "content-type": "image/png" }, body: Buffer.from(PNG, "base64") })).json() as { id: string };
  const look = (id: string) => call("POST", `/sessions/${game.session.id}/describe`, { attachment_id: id });
  check((await look(shown.id)).json?.error?.code === "NO_VISION_MODEL", "without a model that can see, the phone is told so");
  await configStore.patch({ providers: [{ ...(await configStore.load()).providers[0], supports_vision: true }] } as unknown as Partial<ChroniclerConfig>);
  asked.length = 0;
  const seen = await look(shown.id);
  check(seen.status === 200 && seen.json.description === "A wet paper lantern on a wooden step.", "a picture is put into words");
  check(asked[0]?.text.includes(PNG), "the model was given the picture itself");
  check((await look("0".repeat(64))).status === 404, "a picture that isn't there: not found");
  asked.length = 0;
  const withPicture = await say(game.session.id, { content: "你看这个。", attachments: [{ id: shown.id, description: "台阶上一盏湿掉的纸灯笼" }] });
  check(withPicture.turn_created?.user_turn?.attachments?.[0]?.description === "台阶上一盏湿掉的纸灯笼", "the words, as the player left them, go with the line");
  check(asked.some((a) => a.chat && a.text.includes("台阶上一盏湿掉的纸灯笼")), "and reach the character");

  console.log("--- search ---");
  const hits = (await call("GET", `/search?q=${encodeURIComponent("没人回")}`)).json;
  check(hits?.hits?.length === 1 && hits.hits[0].turn_id === "lost" && hits.hits[0].session_id === game.session.id, "a line is found in all saves");
  check((await call("GET", "/search?q=")).json?.hits?.length === 0, "nothing asked, nothing found");

  console.log("--- the door stays shut ---");
  const doors: [string, string, unknown?][] = [["GET", "/worlds"], ["GET", "/search?q=a"], ["GET", "/characters/web-1/avatar"], ["PATCH", "/characters/web-1", { name: "x" }], ["POST", "/characters/builtin", { key: "vex" }], ["GET", `/sessions/${game.session.id}/scene`], ["POST", `/sessions/${game.session.id}/fork`, { turn_id: "lost" }], ["POST", `/sessions/${game.session.id}/suggestions`, {}], ["POST", `/sessions/${game.session.id}/describe`, {}]];
  for (const [m, p, b] of doors) check((await call(m, p, b, "wrong")).status === 401, `${m} ${p.split("?")[0].replace(/s-[\w-]+/, ":id")} needs the token`);
} finally {
  await new Promise((r) => setTimeout(r, 200));
  server.close();
  model.close();
  server.closeAllConnections();
  model.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n--- FAIL: mobile-pages (${failed}) ---` : "\n--- PASS: mobile-pages ---");
process.exit(failed ? 1 : 0);
