// What the iOS app is checked against (ios/Checks/main.swift, run on a Mac):
// fixtures.json - what the web's own code makes of a few lines, for the phone's
//                 copy of the same rules
// answers.json  - what this server really answers to every call the app makes
// Run: npx tsx scripts/ios-fixtures.ts

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { splitBeats } from "../src/lib/art/beats";
import { moodOf } from "../src/lib/art/moods";
import { colorFor } from "../src/lib/art/palette";
import { fillNames } from "../src/lib/cards/names";
import { linesOf, nextDelay } from "../src/lib/chat/lines";
import { splitOoc } from "../src/lib/orchestrator/ooc";
import type { ChatTurn } from "../src/lib/orchestrator/types";

const TEXTS = [
  "*她抬起头，把书签夹好。* 今天来得真早。外面还在下雨吗？",
  "*Ren 笑了笑，把马灯往你这边推。*\n\n“坐吧。”他说，“茶还热着。”",
  "她没有笑。只是低下头，小声说：「对不起。」",
  "He doesn't smile. \"Wait, what?!\" His eyes widen, and he gasps. \"You can't be serious.\"",
  "“等等！”她猛地站起来，椅子倒在地上。“你说什么？！”",
  "他皱起眉，冷冷地看着你。“出去。”",
  "苦笑。",
  "**重要：** 别碰那本书。__真的__。",
  "这是一段很长的旁白，用来看看一句话太长的时候会从哪里断开。雨从昨天傍晚就开始下，一直没有停过，屋檐下的水滴连成了一条线。街上没有人，只有路灯一盏一盏地亮起来，又一盏一盏地暗下去。她把手里的信翻过来，又翻过去，始终没有拆开。最后她叹了口气，把信放回了抽屉里。",
  "First sentence here. Second one, a bit longer than the first! Third? *She leans against the counter, tapping a rhythm only she can hear, and waits for an answer that does not come.* Fine. Keep your secrets then, but don't come back asking me for help when the tide turns.",
  "*还没写完的动作",
  "",
  "第一行\r\n第二行\n\n\n第三行……好。",
  "你好 ((慢一点)) 在吗 [OOC: 别剧透] (ooc: skip)",
  "{{char}}看着{{user}}，<BOT>点了点头，<USER>没动。",
  "blinks. Wait— what? She laughed, then laughed again.",
];

const turn = (id: string, role: ChatTurn["role"], speaker: string, content: string): ChatTurn => ({ id, role, speaker, content, created_at: "", session_id: "s" });
const talk = [turn("1", "assistant", "ren", "*抬头。* 你来了。"), turn("2", "user", "user", "嗯。"), turn("3", "assistant", "ren", "坐。*指了指椅子。* 喝茶吗？"), turn("4", "assistant", "mei", "“我也要。”她说。")];
const scenes = [
  { turns: talk, streaming: undefined },
  { turns: talk.slice(0, 1), streaming: undefined },
  { turns: talk.slice(0, 2), streaming: { text: "坐。*指了", speaker: "ren" } },
  { turns: talk, streaming: { text: "站着吧。", speaker: "ren", replaces: "3" } },
  { turns: talk, streaming: { text: "还有点心。", speaker: "mei", extends: "4" } },
];

const out = {
  texts: TEXTS.map((text) => ({
    text,
    mood: moodOf(text),
    beats: splitBeats(text).map((b) => b.parts.map((p) => [p.action ? "act" : "say", p.text])),
    delay: nextDelay(text),
    spoken: splitOoc(text).spoken,
    asides: splitOoc(text).directives,
    named: fillNames(text, "Ren$1", "林\\远"),
  })),
  colors: [["ab12", "阿岚"], ["x", "Nora"], ["char-9f", "𠮷野"]].map(([id, name]) => ({ id, name, color: colorFor({ id, name }) })),
  scenes: scenes.map(({ turns, streaming }) => ({
    turns: turns.map(({ id, role, speaker, content, session_id }) => ({ id, role, speaker, content, session_id })),
    streaming,
    id: linesOf(turns, streaming).scene,
    lines: linesOf(turns, streaming).lines.map((l) => [l.turnId, l.speaker ?? "", l.turnSpeaker ?? "", l.beat.parts.map((p) => p.text).join("")]),
  })),
};
writeFileSync(new URL("../ios/Checks/fixtures.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(`ios/Checks/fixtures.json: ${out.texts.length} texts, ${out.scenes.length} scenes`);

// ---- A real server, with a model that says the same thing every time ----
const model = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const reply = /suggest what the USER/.test(raw) ? "1. 我来帮你。\n2. 门外是谁？\n3. *我吹灭了灯。*"
      : /status board/.test(raw) ? '{"location":"盐页书店","time":"深夜","mood":"安静","present":["Ren"],"goals":["找到钥匙"],"inventory":["马灯"]}'
      : "*抬起头，把马灯往你这边推了推。*\n\n“坐吧。”";
    if (!(JSON.parse(raw || "{}") as { stream?: boolean }).stream) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: reply }, finish_reason: "stop" }] }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: reply }, finish_reason: null }] })}\n\ndata: [DONE]\n\n`);
  });
});
await new Promise<void>((done) => model.listen(0, "127.0.0.1", done));
const modelUrl = `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`;
const port = await new Promise<number>((done) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address() as AddressInfo;
    probe.close(() => done(port));
  });
});
const data = mkdtempSync(join(tmpdir(), "chronicler-ios-"));
const server = spawn(process.execPath, [fileURLToPath(new URL("../server/index.mjs", import.meta.url))], {
  env: { ...process.env, CHRONICLER_PORT: String(port), CHRONICLER_BIND: "127.0.0.1", CHRONICLER_DATA_DIR: data, CHRONICLER_API_TOKEN: "check", CHRONICLER_YANTRIKDB_MODE: "memory" },
  stdio: ["ignore", "ignore", "inherit"],
});

const answers: { call: string; type: string; json: unknown }[] = [];
const root = `http://127.0.0.1:${port}/api/v1`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function ask(type: string, method: string, path: string, body?: unknown, raw?: { body: BodyInit; type?: string }): Promise<Json> {
  const res = await fetch(root + path, {
    method,
    headers: { authorization: "Bearer check", ...(raw ? (raw.type ? { "content-type": raw.type } : {}) : { "content-type": "application/json" }) },
    body: raw?.body ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const json = (await res.json()) as Json;
  if (res.ok === (type === "error")) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
  answers.push({ call: `${method} ${path}`, type, json });
  return json;
}
const EVENTS: Record<string, string> = { turn_created: "created", delta: "piece", done: "finished" };
async function say(save: string, body: unknown): Promise<Json> {
  const res = await fetch(`${root}/sessions/${save}/messages`, { method: "POST", headers: { authorization: "Bearer check", "content-type": "application/json" }, body: JSON.stringify(body) });
  let last: Json = null;
  const text = await res.text();
  for (const part of text.split("\n\n")) {
    const type = EVENTS[/^event: (.+)$/m.exec(part)?.[1] ?? ""];
    const found = /^data: (.+)$/m.exec(part)?.[1];
    if (!type || !found) continue;
    last = JSON.parse(found);
    answers.push({ call: `message ${JSON.stringify(body)}`, type, json: last });
  }
  if (!last?.assistant_turn) throw new Error(`no reply to ${JSON.stringify(body)}: ${text.slice(-600)}`);
  return last;
}

try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${root}/health`, { headers: { authorization: "Bearer check" } }).then((r) => r.ok, () => false)) break;
    await new Promise((done) => setTimeout(done, 200));
  }
  await ask("health", "GET", "/health");
  await ask("settings", "GET", "/config");
  await ask("settings", "PUT", "/config", {
    providers: [{ id: "p1", kind: "openai-compat", label: "书店的电脑", base_url: modelUrl, model: "m", api_key: "k", supports_vision: false }],
    active_provider_id: "p1", user_personas: [{ id: "me", name: "林远" }], active_persona_id: "me",
  });
  const { character: ren } = await ask("card", "POST", "/characters/builtin", { key: "ren", locale: "zh-CN" });
  const form = new FormData();
  form.append("file", new Blob([JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "阿岚", description: "灯塔看守。话不多。", first_mes: "*他没回头。* 门关上。", tags: ["海"] } })], { type: "application/json" }), "alan.json");
  const { character: alan } = await ask("card", "POST", "/characters/import", undefined, { body: form });
  const not = new FormData();
  not.append("file", new Blob([readFileSync(new URL("../public/icon-192.png", import.meta.url))], { type: "image/png" }), "not-a-card.png");
  await ask("error", "POST", "/characters/import", undefined, { body: not });
  await ask("card", "PATCH", `/characters/${encodeURIComponent(alan.id)}`, { color: "#5DB9FF", tags: ["海", "灯塔"], greetings: ["门关上。", "你来了。"], greeting_moods: ["calm", "smile"], world_ids: [] });
  await ask("cards", "GET", "/characters");
  await ask("worlds", "GET", "/worlds");
  const game = await ask("game", "POST", "/sessions", { character_ids: [ren.id, alan.id], greeting_index: 0, persona_id: "me", preset_id: "slow_burn", intensity_id: "neutral", author_note: "雨别停" });
  await ask("game", "POST", "/sessions", { title: "末班缆车", story: { title: "末班缆车", description: "自由故事，由旁白讲述", scenario: "", greeting: "*缆车停在半山。*" }, preset_id: "slow_burn", intensity_id: "neutral" });
  const save = game.session.id as string;
  const first = await say(save, { mode: "send", content: "你好 ((慢一点))", speaker_id: ren.id });
  await say(save, { mode: "regenerate", target_turn_id: first.assistant_turn.id });
  await say(save, { mode: "continue", target_turn_id: first.assistant_turn.id });
  await say(save, { mode: "speak", speaker_id: alan.id });
  const { turns } = await ask("turns", "GET", `/sessions/${save}/turns`);
  await ask("turn", "PATCH", `/sessions/${save}/turns/${first.assistant_turn.id}`, { swipe_index: 0 });
  await ask("turn", "PATCH", `/sessions/${save}/turns/${turns[0].id}`, { content: "换一句。" });
  await ask("scene", "GET", `/sessions/${save}/scene`);
  await ask("lines", "POST", `/sessions/${save}/suggestions`, { draft: "" });
  await ask("game", "POST", `/sessions/${save}/fork`, { turn_id: turns[1].id, title: "另一条路" });
  await ask("save", "PATCH", `/sessions/${save}`, { title: "雨夜", author_note: "", author_note_depth: 4, persona_id: "me", preset_id: "slow_burn", intensity_id: "neutral" });
  await ask("search", "GET", `/search?q=${encodeURIComponent("坐吧")}`);
  const picture = await ask("upload", "POST", "/attachments", undefined, { body: readFileSync(new URL("../public/icon-192.png", import.meta.url)), type: "image/png" });
  await ask("error", "POST", `/sessions/${save}/describe`, { attachment_id: picture.id });
  await ask("saves", "GET", "/sessions");
  writeFileSync(new URL("../ios/Checks/answers.json", import.meta.url), JSON.stringify(answers, null, 1) + "\n");
  console.log(`ios/Checks/answers.json: ${answers.length} answers`);
} finally {
  server.kill();
  model.close();
  await new Promise((done) => setTimeout(done, 300));
  rmSync(data, { recursive: true, force: true });
}
process.exit(0);
