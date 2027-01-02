# Chronicler iOS 原生客户端（SwiftUI）架构与接口设计文档

> **目标**：为当前 Chronicler 酒馆项目构建一款**个人自用、纯原生 SwiftUI 开发的 iOS 客户端**，通过自托管 API 完整复用后端的长期记忆（YantrikDB）、编排引擎（Orchestrator）与多模型能力，并与现有 Web 端共享数据。
>
> **目标设备与当前环境**：iPhone (iOS 27.0) / Mac (macOS 15.7.8, Xcode 26.3, Node.js 24)。

---

## 1. 核心架构决策

### 1.1 现状分析：为什么不能直接连现有 `server/index.mjs`？

当前仓库的 [`server/index.mjs`](../server/index.mjs) 只是一个薄 HTTP 代理与 KV 存储服务（负责 `/api/llm` 透传、`/api/mcp` 透传、`/api/store/*` KV 读写与图片存取）。Chronicler 真正的核心能力全部位于 [`src/lib/`](../src/lib/)：

- **回合编排器**：`src/lib/orchestrator/`（记忆召回、Token 预算分配、防幻觉、防 AI 味、Lorebook 扫描、MCP 工具循环、回合后事实抽取与自动晋升、关系漂移、技能养成）
- **记忆客户端**：`src/lib/memory/` 与 `src/lib/yantrikdb/`（对接 YantrikDB MCP）
- **角色卡解析**：`src/lib/cards/`（PNG v2/v3 角色卡解析与占位符替换）
- **多供应商适配**：`src/lib/providers/`（OpenAI 兼容、Anthropic、Gemini、Ollama、Thinking 适配）

好消息是：`src/lib/` 下的核心模块本身不依赖浏览器 DOM（项目 80+ 单元测试均直接在 Node + `tsx` 环境下运行）。

### 1.2 目标架构：Headless Node 引擎 + 纯净 SwiftUI 客户端

**核心原则**：不把编排逻辑用 Swift 重写一遍，而是把 `src/lib/` 收进 Node 后端，新增一层面向移动端的领域 API（`/api/v1/*`），SwiftUI 客户端只负责原生 UI、交互与 SSE 流式渲染。

```mermaid
flowchart LR
    iOS["iPhone (SwiftUI 原生 App)<br/>iOS 27.0"]
    Web["Mac 浏览器 (现有 Web UI)"]
    Proxy["Tailscale Serve / HTTPS 反代"]
    Server["Chronicler Node Server<br/>server/index.mjs + /api/v1/*"]
    Engine["复用 src/lib/*<br/>Orchestrator / Cards / Providers"]
    Store["Storage (data/store + attachments)<br/>与 server-config.json"]
    YDB["YantrikDB (Docker :8420)<br/>长期记忆 / 向量 / Skills"]
    LLM["上游 LLM APIs<br/>OpenAI / Anthropic / Gemini / Ollama"]

    iOS -->|"HTTPS + Bearer Token + SSE"| Proxy
    Proxy --> Server
    Web -->|"同源 /api/*"| Server
    Server --> Engine
    Engine --> Store
    Engine --> YDB
    Engine --> LLM
```

**该架构带来的核心收益**：
1. **能力零缩水**：完整保留 YantrikDB 长期记忆、防幻觉、Lorebook、角色成长、MCP 工具调用。
2. **后台不断生成**：生成与记忆抽取在 Node 端运行，手机锁屏或切换 App 不会打断回复，切回前台自动同步完整结果。
3. **Web 与 iOS 数据互通**：共用 `data/store` KV 与 `attachments` 目录，电脑聊一半出门手机接着聊。
4. **Swift 客户端极简**：无需维护复杂提示词与记忆状态机，聚焦 120Hz 原生交互手感。

---

## 2. 后端改造设计（`/api/v1/*`）

### 2.1 模块组织与运行方式

为避免破坏现有 `node server/index.mjs` 的零构建启动体验，建议采用以下组织方式：

```text
server/
├── index.mjs              # 现有入口：挂载 /api/v1/* 路由与鉴权
├── storage.mjs            # 现有 KV + 附件存储（保持不变，供 Web 与 v1 共用）
├── grimoire-plugins.mjs   # 现有插件服务（保持不变）
└── mobile/                # 新增：移动端 Headless 引擎（TS 编写，build 时编译到 dist-server/ 或用 tsx 运行）
    ├── router.ts          # /api/v1/* 路由分发与 Bearer Token 鉴权
    ├── config-store.ts    # 服务端独立配置（API Keys / Providers / Personas）
    ├── kv-adapter.ts      # 将 Storage 类包装为与 src/lib/session/store.ts 兼容的读写层
    ├── pages.ts           # 聊天以外各页要用的接口：内置角色、改卡、世界、搜索、分支、建议、场景、看图
    ├── http.ts            # 读请求、写回答、统一错误格式
    ├── chat-runner.ts     # 封装 Orchestrator + ActiveTurn 任务表（支持流式推送与中止）
    └── sse.ts             # SSE 帧格式化与心跳保活
```

### 2.2 鉴权与安全设计

- **环境变量**：新增 `CHRONICLER_API_TOKEN`（例如 32 位随机字符串）。
- **鉴权范围**：
  - 所有 `/api/v1/*` 请求必须携带 `Authorization: Bearer <TOKEN>`。
  - 当通过移动端访问图片 `/api/attachments/:id` 时，放行带合法 `Authorization: Bearer <TOKEN>` 的请求（不受浏览器 `Origin` 检查限制）。
  - 未配置 `CHRONICLER_API_TOKEN` 时，`/api/v1/*` 默认拒绝非 `127.0.0.1` 来源，防止误暴露。
- **服务端独立配置（不破坏现有安全约束）**：
  - [`server/storage.mjs`](../server/storage.mjs) 明确禁止通过 `/api/store/*` 存取密钥（`DENY_KEYS` 包含 `chronicler.config.v1`）。
  - Mobile API 的 LLM API Keys、Providers 和 Personas 单独存储在 `$CHRONICLER_DATA_DIR/server-config.json`（文件权限 `0600`），**绝不写入 `/api/store` KV**，也不通过 `/api/store/manifest` 暴露给浏览器同步层。

### 2.3 与 Web 端的数据互通机制

Mobile API 直接通过 [`server/storage.mjs`](../server/storage.mjs) 的 `Storage` 实例读写同一份 KV 键，完全复用现有键名规范：

| 数据实体 | KV 键名 | JSON 类型（对应 `src/lib/`） |
| :--- | :--- | :--- |
| 会话索引 | `chronicler.sessions.v1` | `SessionMeta[]` |
| 单会话消息 | `chronicler.session.<id>.turns` | `ChatTurn[]` |
| 角色库 | `chronicler.characters.v1` | `Character[]` |
| 世界书 | `chronicler.worlds.v1` | `World[]` |
| 场景状态板 | `chronicler.scene.v1.<sessionId>` | `SceneBoard` |
| 故事编年史 | `chronicler.chronicle.v1.<sessionId>` | `Chronicle` |
| 附件图片 | `attachments/<h2>/<sha256>.bin` | 原始图片二进制 |

> **并发安全**：后端写入时复用 `storage.put(key, JSON.stringify(val), { base_rev })`，版本号 `rev` 自动递增。Web 端打开时，`SyncEngine` 会自动识别服务端更高的 `rev` 并拉取最新对话，不会发生覆盖丢失。

---

## 3. REST & SSE API 契约（v1）

所有响应统一使用 `application/json; charset=utf-8`（SSE 接口除外）。错误响应统一格式：

```json
{
  "error": {
    "code": "INVALID_TOKEN | NOT_FOUND | CONFLICT | GENERATION_BUSY | UPSTREAM_ERROR",
    "message": "人类可读的错误说明"
  }
}
```

### 3.1 健康检查与能力探测

- **`GET /api/v1/health`**
- **用途**：iOS 端配置服务器地址和 Token 后测试连通性。
- **响应 `200`**：
```json
{
  "ok": true,
  "version": "0.6.7",
  "yantrikdb": {
    "connected": true,
    "mode": "mcp"
  },
  "active_provider": {
    "id": "anthropic-main",
    "label": "Claude Sonnet",
    "model": "claude-sonnet-4-20250514",
    "supports_vision": true
  }
}
```

### 3.2 服务端配置（模型 / Persona / 开关）

- **`GET /api/v1/config`**
  - 返回 `server-config.json` 的脱敏视图（`api_key` 只返回 `has_api_key: true` 和末 4 位掩码，不回传明文密钥）。
- **`PUT /api/v1/config`**
  - 支持部分更新：`active_provider_id`、`extraction_provider_id`、增删改 `providers`（若 `api_key` 留空则保留原值）、`user_personas`、`active_persona_id`、功能开关（`scene_tracking` / `pacing` / `consequences` / `story_summary`）。

### 3.3 角色库

- **`GET /api/v1/characters`**
  - 返回 `Character[]` 精简列表（含 `id`、`name`、`avatar_url` 或附件 ID、`tags`、`greetings`、`description`、`color`）。
- **`GET /api/v1/characters/:id`**
  - 返回单个完整 `Character` 详情。
- **`POST /api/v1/characters/import`**
  - **Content-Type**：`multipart/form-data`（`file` 为 `.png` / `.json` 角色卡）或 `application/json`。
  - 后端调用 `src/lib/cards/` 解析 PNG v2/v3 角色卡，将立绘/头像存入 `attachments`，角色写入 `chronicler.characters.v1`，返回新创建的 `Character`。
- **`DELETE /api/v1/characters/:id`**
  - 从 `chronicler.characters.v1` 移除指定角色。
- **`PATCH /api/v1/characters/:id`**
  - 改角色卡：`name`、`description`、`personality`、`scenario`、`mes_example`、`tags`、`world_ids`、`greetings`、`greeting_moods`、`color`（`#rrggbb`）。只发改过的字段。
- **`POST /api/v1/characters/builtin`** `{ "key": "ren", "locale": "zh-CN" }`
  - 把一个内置角色放进角色库，已经在的直接返回。
- **`GET /api/v1/worlds`** — 世界的名字和介绍（新建世界、写世界书仍在网页上做）。

### 3.4 会话管理

- **`GET /api/v1/sessions`**
  - 返回按 `last_at` 倒序排列的 `SessionMeta[]`。
- **`POST /api/v1/sessions`**
  - **请求体**：
    ```json
    {
      "character_ids": ["char_ren"],
      "greeting_index": 0,
      "persona_id": "default",
      "title": "可选自定义标题",
      "preset_id": "slow_burn",
      "intensity_id": "neutral",
      "author_note": "悄悄告诉模型的话",
      "world_ids": ["..."],
      "story": { "title": "自由故事", "description": "...", "scenario": "...", "greeting": "..." }
    }
    ```
  - `greeting_index` 为 `-1` 时由玩家先开口。`world_ids` 省略就用角色自己的世界，`[]` 表示不放进世界。给了 `story` 就不需要 `character_ids`，由旁白来讲。
  - **行为**：创建新会话，自动写入对应 `greeting_index` 的开场白 turn，返回 `{ "session": SessionMeta, "turns": ChatTurn[] }`。
- **`PATCH /api/v1/sessions/:id`**
  - 更新会话元数据：`title`、`author_note`、`author_note_depth`、`persona_id`、`preset_id`、`intensity_id`。
- **`DELETE /api/v1/sessions/:id`**
  - 删除会话索引及对应 turns。
- **`POST /api/v1/sessions/:id/fork`** `{ "turn_id", "title" }` — 从某一句分出一份新存档，返回 `{ session, turns }`。
- **`POST /api/v1/sessions/:id/suggestions`** `{ "draft" }` — 替玩家想三句话，返回 `{ lines }`。
- **`GET /api/v1/sessions/:id/scene`** — 场景状态板和前情提要，返回 `{ scene, chapters }`。
- **`GET /api/v1/search?q=`** — 在所有存档里找一句话，返回 `{ hits, more }`。

### 3.5 消息记录管理

- **`GET /api/v1/sessions/:id/turns`**
  - **Query**：可选 `?limit=50&before=<turnId>`（便于超长对话分页加载），默认返回完整数组 + `generating: boolean`（标记当前会话是否有进行中的后台生成任务）。
  - **响应**：
    ```json
    {
      "session": { "...": "SessionMeta" },
      "turns": [ { "...": "ChatTurn" } ],
      "generating": false
    }
    ```
- **`PATCH /api/v1/sessions/:id/turns/:turnId`**
  - 编辑消息内容，或切换 assistant 回复的 `swipe_index`：
    ```json
    { "content": "修改后的文本", "swipe_index": 1 }
    ```
- **`DELETE /api/v1/sessions/:id/turns/:turnId`**
  - 删除单条消息（支持 `?truncate_after=true` 一并删掉该条之后的消息，用于回溯重写）。

### 3.6 核心对话流式接口（SSE）

- **`POST /api/v1/sessions/:id/messages`**
- **请求体**：
  ```json
  {
    "mode": "send",
    "content": "我推开书店的木门，把雨伞靠在门边。",
    "attachment_ids": ["<sha256>"],
    "target_turn_id": null,
    "speaker_id": null,
    "ooc": false
  }
  ```
  - `mode` 取值：
    - `"send"`：发送新用户消息并生成角色回复（默认）。
    - `"regenerate"`：对 `target_turn_id`（最后一条 assistant 消息）重新生成，追加到该条的 `swipes[]` 并递增 `swipe_index`。
    - `"continue"`：接着上一条 assistant 消息继续续写。
    - `"speak"`：不发消息，让 `speaker_id` 先开口。
  - `speaker_id`：群聊时指定由哪个角色回复，单聊可省略。

- **响应头**：
  ```http
  HTTP/1.1 200 OK
  Content-Type: text/event-stream; charset=utf-8
  Cache-Control: no-cache, no-transform
  Connection: keep-alive
  X-Accel-Buffering: no
  ```

- **SSE 事件规范**：

  | `event` | 触发时机 | `data` JSON 示例 |
  | :--- | :--- | :--- |
  | `turn_created` | 用户消息已持久化落库 | `{"user_turn": ChatTurn, "assistant_turn_id": "t_123"}` |
  | `status` | 阶段状态变更（展示微弱状态提示） | `{"phase": "retrieving_memory \| composing \| generating \| writing_memory"}` |
  | `thinking` | 推理模型思考片段（可折叠展示） | `{"text": "..."}` |
  | `delta` | 正文流式增量文本 | `{"text": "他抬起头看了你一眼，"}` |
  | `tool` | MCP 工具调用进展 | `{"name": "roll_dice", "state": "running \| done", "summary": "1d20 = 17"}` |
  | `done` | 生成完成且已完成 turns 持久化 | `{"assistant_turn": ChatTurn, "session": SessionMeta, "usage": {"prompt_tokens": 1200, "completion_tokens": 280}}` |
  | `error` | 发生错误 | `{"code": "UPSTREAM_ERROR", "message": "..."}` |
  | `: ping` | 每 15 秒一次 SSE 注释心跳，防止连接被网关断开 | — |

- **后台防断连机制（专为 iPhone 切后台设计）**：
  - 当 iOS 切后台导致 TCP/SSE 连接断开时，**服务端默认不中止正在进行的生成任务**，而是继续跑完并把完整 `assistant_turn` 与记忆写入磁盘。
  - 只有客户端显式调用 **`POST /api/v1/sessions/:id/abort`** 时，服务端才会触发 `AbortController.abort()` 取消上游 LLM 请求。
  - iOS 回到前台后调用 `GET /api/v1/sessions/:id/turns`，即可无缝接上结果（如仍在生成中，可通过 `GET /api/v1/sessions/:id/stream` 重新订阅事件流，二期可选）。

### 3.7 附件上传

- **`POST /api/v1/attachments`**
  - 上传 JPEG / PNG / WebP 原图二进制（`Content-Type: image/jpeg` 等），服务端用 `sniffImage` 校验并按 SHA-256 存入 `attachments/`，返回：
    ```json
    { "id": "<sha256>", "mime": "image/jpeg", "bytes": 148290 }
    ```
- **`GET /api/attachments/:id`**
  - 复用现有附件下载路由，携带 `Authorization: Bearer <TOKEN>` 即可在 SwiftUI 中通过自定义 `AsyncImage` / 缓存加载器显示。

- **`POST /api/v1/sessions/:id/describe`** `{ "attachment_id" }`
  - 让看图的模型把图片写成一句描述，返回 `{ description }`；写不出来时带 `problem`（`refused` / `empty` / `error`）。没有能看图的模型回 409 `NO_VISION_MODEL`。
  - 发消息时用 `attachments: [{ "id", "description" }]` 把描述一起交回来，进故事的只有这句描述。

### 3.8 二期扩展接口（MVP 跑通后再加）

- `GET /api/v1/sessions/:id/memory` — 查看本角色/会话在 YantrikDB 中的 Canon / Heuristic 记忆并支持删除或纠错
- `GET /api/v1/sessions/:id/prompt-capture` — 查看上一轮实际发给模型的 Prompt 与 Token 预算分布

---

## 4. SwiftUI 原生客户端架构设计

### 4.1 技术栈选型（零重型依赖）

- **最低部署目标（Deployment Target）**：`iOS 18.0`（在当前 Mac 的 Xcode 26.3 / iOS 26.2 模拟器和你的 iOS 27.0 真机上均可无缝运行）
- **语言与并发**：Swift 6 + `async/await` + `AsyncThrowingStream`
- **状态管理**：原生 Observation 框架（`@Observable` + `@MainActor`）
- **网络与 SSE**：原生 `URLSession.bytes(for:)` **逐字节**解析 SSE。不能用 `bytes.lines`：它会丢掉空行，而 SSE 正是靠空行分隔事件
- **安全存储**：iOS Keychain 封装（存 `serverURL` 和 `apiToken`）
- **第三方依赖**：没有
- **字体**：站酷庆科黄油体，和网页同一款，启动时由 App 自己注册（`Lettering.load()`）；许可证和字体放在一起

### 4.2 工程目录结构

工程文件用 Xcode 16 起的**同步文件夹**：`Sources` 和 `Resources` 里加减文件，不用再改 `project.pbxproj`。

```text
ios/
├── Checks/                     # 在 Mac 上核对规则和字段，见 main.swift 开头
├── Design/                     # App 图标的矢量原稿
└── ChroniclerApp/
    ├── ChroniclerApp.xcodeproj
    ├── Resources/              # 立绘、场景、图标、字体
    └── Sources/
        ├── App/                # 入口、共享状态 AppState、翻页 Router
        ├── Core/
        │   ├── Networking/     # Server（全部接口）、EventReader（SSE）
        │   ├── Storage/        # 钥匙串、这台手机上的显示设置
        │   ├── Story/          # 从网页移植的规则：切句、表情、旁白、配色
        │   └── UI/             # 颜色、字体、按钮、面板、弹层、翻页动画、立绘
        ├── Models/             # 服务器的回答，以及原样保留未知字段的 Settings
        └── Features/           # Connect Home Start Chat Saves Character Worlds Import Settings
```

### 4.3 和网页保持一致的规则

`Core/Story/` 是 `src/lib/art/`、`src/lib/chat/lines.ts` 等文件的 Swift 版本。改了网页那边的规则，先跑 `npx tsx scripts/ios-fixtures.ts` 更新 `ios/Checks/*.json`，再在 Mac 上跑 `ios/Checks/main.swift`，不一致的地方会逐条列出来。同一份脚本还会启动真的服务器，记下每个接口的回答，用来核对 Swift 模型的字段。

### 4.4 界面

和网页同一套「卡牌 + 视觉小说」的样子：粗墨线、斜切的色块、网点、整屏立绘。

- **聊天**：默认一句一句翻，角色站在场景里，按台词换表情；也能切成整段滚动。长按一条可以改、重说、从这里分支、删掉。
- **翻页**：换页是斜着扫过的色带，进入故事时拉幕布。打开了「减弱动态效果」就直接切换。
- **切后台**：服务器会把回复写完；回到前台时重新取一遍，还在写就接着等。
- **令牌**：只发给玩家自己的服务器，角色卡里写的外部图片地址拿不到它。

**只能在网页上做的事**：世界书、立绘上传、新建世界、记忆的翻看和修改、导出、测试模型连接、备份和清空。网页里上传的立绘存在浏览器里，手机上看不到。

---

## 5. 远程连接与 iOS 27.0 真机部署方案

### 5.1 远程安全访问（强烈推荐 Tailscale Serve）

无需购买公网服务器、无需折腾域名和 SSL 证书，且完全满足 iOS ATS（强制 HTTPS）要求：

1. Mac 和 iPhone 安装并登录同一个 **Tailscale** 账号。
2. Mac 启动 Chronicler 栈（`docker compose up -d` 或 `npm run dev:server`，监听 `127.0.0.1:3001`），并配置环境变量 `CHRONICLER_API_TOKEN`。
3. 在 Mac 上执行：
   ```bash
   tailscale serve --bg http://127.0.0.1:3001
   ```
4. Tailscale 会提供一个仅你设备可访问的 HTTPS 地址（如 `https://your-mac.tailxxxx.ts.net`）。在 iOS App 中填入该地址与 Token 即可随时随地安全使用。

### 5.2 针对本机环境（macOS 15.7.8 + Xcode 26.3 + iOS 27.0 手机）的开发与安装流程

1. **首次初始化命令行工具**：
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
2. **日常开发调试**：
   - 使用 Xcode 26.3 自带的 **iOS 26.2 模拟器**，直接连接本机 `http://127.0.0.1:3001`（开发阶段可在 `Info.plist` 为 `localhost` 开启 `NSAllowsLocalNetworking`）。
3. **安装到 iOS 27.0 真机（三选一）**：
   - **路线 A（最省心）**：Mac 升级系统并安装 **Xcode 27.x**，直接 USB / Wi-Fi 点击 Run 装机。
   - **路线 B（有 $99 Apple Developer 账号，不升系统）**：Xcode 26.3 Archive 上传至 **TestFlight**，在 iOS 27.0 手机通过 TestFlight 安装更新。
   - **路线 C（无付费账号，不升系统）**：Xcode 26.3 导出 IPA，通过 **SideStore / AltStore** 侧载安装到手机。

---

## 6. 分阶段实施路线图与当前进度

> **当前进度（2027-01-02）**：
> - ✅ **Phase 1（后端 `/api/v1/*`）** 完成，并补上了手机各页面要用的接口（`tests/mobile-api.test.ts`、`tests/mobile-pages.test.ts`）。
> - 🟡 **Phase 2（SwiftUI 客户端）** 已按网页的新界面重写。这一版在 Windows 上编写，**还没有编译过**，要在 Mac 上用 Xcode 打开 `ios/ChroniclerApp/ChroniclerApp.xcodeproj` 验证。

### Phase 1：后端 Headless API MVP（✅ 已完成）
- [x] `src/lib/providers/index.ts` 新增 `setDirectProxyFetch`，支持 Node 后端直连上游 LLM
- [x] 新增 `server/mobile/config-store.ts`（独立 `<dataDir>/server-config.json` 0600 权限，API Key 脱敏与留空保留）
- [x] 新增 `server/mobile/kv-adapter.ts` 与 `server/mobile/sse.ts`（复用原 Web KV 键名与乐观锁，SSE 15s 心跳与断连保护）
- [x] 新增 `server/mobile/chat-runner.ts` 与 `server/mobile/router.ts`（Bearer Token 鉴权、JSON/PNG 角色卡导入、`health`/`config`/`characters`/`sessions`/`turns`/`attachments`、`POST /messages` SSE 流式与 `send`/`regenerate`/`continue`/`abort`、锁屏断连后台续写）
- [x] 新增 `scripts/build-server.mjs` 并接入 `server/index.mjs`、`package.json`、`Dockerfile`
- [x] 新增端到端集成测试 `tests/mobile-api.test.ts`（26 项断言全绿）

### Phase 2：SwiftUI 客户端（编写完成，待 Mac 上编译和真机联调）
- [x] 连接、首页、开局、聊天、存档、角色卡、世界、导入、设置九个页面
- [x] 翻页动画、加载页、App 图标（浅色、深色、单色）
- [x] 发图，并真的让模型看图
- [ ] 在 Xcode 里编译，跑一遍 `ios/Checks`
- [ ] 在模拟器和 iOS 27.0 真机上完成全链路联调

### Phase 3：按需迭代
- [ ] 在手机上翻看和修改记忆
- [ ] 世界书、新建世界
- [ ] 网页上传的立绘同步到手机
- [ ] Tailscale 远程连回家 + iOS 27.0 真机日常使用
