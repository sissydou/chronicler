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
      "title": "可选自定义标题"
    }
    ```
  - **行为**：创建新会话，自动写入对应 `greeting_index` 的开场白 turn，返回 `{ "session": SessionMeta, "turns": ChatTurn[] }`。
- **`PATCH /api/v1/sessions/:id`**
  - 更新会话元数据：`title`、`author_note`、`author_note_depth`、`persona_id`、`preset_id`、`intensity_id`。
- **`DELETE /api/v1/sessions/:id`**
  - 删除会话索引及对应 turns。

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

### 3.8 二期扩展接口（MVP 跑通后再加）

- `GET /api/v1/sessions/:id/memory` — 查看本角色/会话在 YantrikDB 中的 Canon / Heuristic 记忆并支持删除或纠错
- `GET /api/v1/sessions/:id/scene` — 查看场景状态板、后果账本（Ledger）、故事编年史（Chronicle）
- `GET /api/v1/sessions/:id/prompt-capture` — 查看上一轮实际发给模型的 Prompt 与 Token 预算分布

---

## 4. SwiftUI 原生客户端架构设计

### 4.1 技术栈选型（零重型依赖）

- **最低部署目标（Deployment Target）**：`iOS 18.0`（在当前 Mac 的 Xcode 26.3 / iOS 26.2 模拟器和你的 iOS 27.0 真机上均可无缝运行）
- **语言与并发**：Swift 6 + `async/await` + `AsyncThrowingStream`
- **状态管理**：原生 Observation 框架（`@Observable` + `@MainActor`）
- **网络与 SSE**：原生 `URLSession.shared.bytes(for:)` 逐行解析 SSE（不引入 Alamofire）
- **安全存储**：iOS Keychain 封装（存 `serverURL` 和 `apiToken`）
- **本地离线缓存（轻量）**：仅缓存最近打开的会话 JSON 与图片磁盘缓存（`Caches/` 目录），服务端始终为单一事实来源（Single Source of Truth）
- **Markdown 渲染**：
  - MVP 阶段：原生 `AttributedString(markdown:options:)` 处理斜体动作（`*...*`）、加粗、行内代码
  - 进阶排版：SPM 引入 `swift-markdown-ui` 支持多段落、引用块、代码块高亮

### 4.2 工程目录结构

建议放在本仓库的 `ios/` 目录（与前端/后端同仓管理，便于接口类型同步演进）：

```text
ios/
└── ChroniclerApp/
    ├── ChroniclerApp.xcodeproj
    └── Sources/
        ├── App/
        │   ├── ChroniclerApp.swift          # App 入口、根导航与环境注入
        │   └── AppState.swift               # 全局连接状态、当前配置、错误提示
        ├── Core/
        │   ├── Networking/
        │   │   ├── APIClient.swift          # 统一 REST 请求、Bearer Token、错误解码
        │   │   ├── SSEClient.swift          # URLSession.bytes SSE 解析器 -> AsyncThrowingStream
        │   │   └── AuthenticatedImage.swift # 带 Token 的图片异步加载与内存/磁盘缓存
        │   ├── Storage/
        │   │   └── KeychainStore.swift      # 读写 serverURL 与 apiToken
        │   └── Utilities/
        │       ├── Haptics.swift            # 触觉反馈封装（发送/收到首字/报错）
        │       └── ImageCompressor.swift    # 发图前压缩至 1024px JPEG
        ├── Models/
        │   ├── Character.swift              # 对应 src/lib/orchestrator/types.ts Character
        │   ├── SessionMeta.swift            # 对应 src/lib/session/store.ts SessionMeta
        │   ├── ChatTurn.swift               # 对应 ChatTurn & TurnAttachment
        │   ├── StreamEvent.swift            # SSE 事件枚举
        │   └── ServerConfig.swift           # Provider / Persona 配置模型
        └── Features/
            ├── Setup/
            │   └── ServerSetupView.swift    # 首次连接：填 URL + Token + 测试连接
            ├── Library/
            │   ├── LibraryView.swift        # 角色卡片网格/列表
            │   ├── CharacterDetailView.swift# 角色简介、开场白选择、发起新对话
            │   └── CardImporter.swift       # PhotosPicker + fileImporter 导入 PNG/JSON 卡
            ├── Sessions/
            │   └── SessionListView.swift    # 历史会话列表（按角色/时间分组、左滑删除）
            ├── Chat/
            │   ├── ChatView.swift           # 核心对话页（列表、贴底滚动、输入框、键盘交互）
            │   ├── ChatViewModel.swift      # 流式状态机、节流刷新、重说/编辑/中止/前台恢复
            │   ├── MessageBubbleView.swift  # 角色气泡、思考块折叠、Swipe 切换 (< 2/3 >)
            │   └── ComposerBarView.swift    # 多行自增长输入栏、选图预览、发送/停止按钮
            └── Settings/
                └── SettingsView.swift       # 切换模型、采样参数、Persona、作者注、切换服务器
```

### 4.3 核心 Swift 模型定义（与后端字段精确对齐）

```swift
struct SessionMeta: Codable, Identifiable, Hashable {
    let id: String
    var title: String
    var characterIds: [String]
    var createdAt: String
    var lastAt: String
    var preview: String
    var turnCount: Int
    var greetingIndex: Int?
    var authorNote: String?
    var authorNoteDepth: Int?
    var sceneKind: String        // "solo" | "group"
    var personaId: String?
    var presetId: String?
    var intensityId: String?

    enum CodingKeys: String, CodingKey {
        case id, title, preview
        case characterIds = "character_ids"
        case createdAt = "created_at"
        case lastAt = "last_at"
        case turnCount = "turn_count"
        case greetingIndex = "greeting_index"
        case authorNote = "author_note"
        case authorNoteDepth = "author_note_depth"
        case sceneKind = "scene_kind"
        case personaId = "persona_id"
        case presetId = "preset_id"
        case intensityId = "intensity_id"
    }
}

struct ChatTurn: Codable, Identifiable, Hashable {
    let id: String
    var role: String             // "user" | "assistant" | "system"
    var speaker: String
    var content: String
    var createdAt: String
    var sessionId: String
    var swipes: [String]?
    var swipeIndex: Int?
    var attachments: [TurnAttachment]?

    enum CodingKeys: String, CodingKey {
        case id, role, speaker, content, swipes, attachments
        case createdAt = "created_at"
        case sessionId = "session_id"
        case swipeIndex = "swipe_index"
    }
}

struct TurnAttachment: Codable, Identifiable, Hashable {
    let id: String               // SHA-256
    let kind: String             // "image"
    let mime: String
    let width: Int
    let height: Int
    var description: String
}

enum StreamEvent {
    case turnCreated(userTurn: ChatTurn, assistantTurnId: String)
    case status(phase: String)
    case thinking(String)
    case delta(String)
    case tool(name: String, state: String, summary: String?)
    case done(assistantTurn: ChatTurn, session: SessionMeta)
    case error(code: String, message: String)
}
```

### 4.4 ChatView 关键体验设计（iOS 原生打磨点）

1. **流式渲染防掉帧（Throttling）**：
   - 不要每收到 1 个 token 就触发整张 `LazyVStack` 重绘。
   - 在 `ChatViewModel` 中把 `delta` 先 append 到缓冲区，每 `30~50ms` 合并刷新一次正在生成的单条草稿气泡（独立子 View 观察 `streamingText`），保证 120Hz 丝滑滚动。
2. **智能滚动贴底**：
   - 仅当用户本来就在底部附近时自动跟随新文字滚动；用户向上翻看历史记录时立刻停止自动拉回底部，并浮现一个「回到底部」小按钮。
3. **思考过程（Thinking）折叠**：
   - 推理模型输出 `thinking` 事件时，默认展示可点击展开的「思考过程」胶囊卡片，避免长推理淹没正文。
4. **酒馆高频手势**：
   - 长按任意气泡：复制 / 编辑 / 重新生成 / 删除（及从此回溯）
   - Assistant 气泡底部（当 `swipes.count > 1`）：原生左右箭头 `< 2 / 3 >` 快速切换不同版本回复，并同步 `PATCH /api/v1/sessions/:id/turns/:turnId`。
5. **前后台切换自愈**：
   - 监听 `scenePhase == .active`：若离开前有正在生成的会话，回到前台自动调用 `GET /api/v1/sessions/:id/turns` 拉取最新完整回复。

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

> **当前进度（2027-01-01）**：
> - ✅ **Phase 1（后端 `/api/v1/*` Headless API）已完成并验证通过**（`npm run build`、`tests/mobile-api.test.ts` 26 项断言、`tests/server-store.test.ts` 全部通过）。
> - ✅ **环境升级已完成**：已原地升级至 **macOS Tahoe 26.7.5 (`25G450`)**，正在安装 **Xcode 27.3**。
> - ✅ **Phase 2（SwiftUI 原生客户端 MVP）已完成编码并通过 Swift 6 严格类型检查（0 error / 0 warning）**，位于 `ios/ChroniclerApp/ChroniclerApp.xcodeproj`。
> - ⏭️ **下一步**：装完 Xcode 27.3 后直接双击打开 `ios/ChroniclerApp/ChroniclerApp.xcodeproj`，选签名团队并点 Run 装到 **iOS 27.0 真机**完成端到端联调！

### Phase 1：后端 Headless API MVP（✅ 已完成）
- [x] `src/lib/providers/index.ts` 新增 `setDirectProxyFetch`，支持 Node 后端直连上游 LLM
- [x] 新增 `server/mobile/config-store.ts`（独立 `<dataDir>/server-config.json` 0600 权限，API Key 脱敏与留空保留）
- [x] 新增 `server/mobile/kv-adapter.ts` 与 `server/mobile/sse.ts`（复用原 Web KV 键名与乐观锁，SSE 15s 心跳与断连保护）
- [x] 新增 `server/mobile/chat-runner.ts` 与 `server/mobile/router.ts`（Bearer Token 鉴权、JSON/PNG 角色卡导入、`health`/`config`/`characters`/`sessions`/`turns`/`attachments`、`POST /messages` SSE 流式与 `send`/`regenerate`/`continue`/`abort`、锁屏断连后台续写）
- [x] 新增 `scripts/build-server.mjs` 并接入 `server/index.mjs`、`package.json`、`Dockerfile`
- [x] 新增端到端集成测试 `tests/mobile-api.test.ts`（26 项断言全绿）

### Phase 2：SwiftUI 客户端 MVP（✅ 编码与 Swift 6 编译校验已完成，待 Xcode 27.3 真机联调）
- [x] 创建 `ios/ChroniclerApp/ChroniclerApp.xcodeproj`（Deployment Target iOS 18.0，Swift 6.0）
- [x] 实现 `APIClient`、`SSEClient`、`KeychainStore`、`AuthenticatedImage`
- [x] 实现 `ServerSetupView`、`LibraryView`（含 PNG/JSON 角色卡导入）、`SessionListView`
- [x] 实现 `ChatView` + `ChatViewModel`（流式打字机节流、思考块折叠、停止生成、重说/Swipe 切换、续写、编辑/回溯删除、发图、场景设置、前台恢复）
- [x] 实现 `SettingsView`（服务端状态、模型供应商管理、Persona、记忆/叙事开关）
- [ ] 在 Xcode 27.3 中打开并运行到 iOS 27.0 真机完成全链路联调

### Phase 3：酒馆进阶体验与真机打磨（按需迭代）
- [ ] 相册/文件导入 PNG v2/v3 角色卡
- [ ] 聊天发图（压缩上传 + Vision 描述）
- [ ] 思考块折叠、Markdown 富文本排版升级（`swift-markdown-ui`）
- [ ] 记忆检查器 / 场景状态板 / 编年史原生页面
- [ ] Tailscale 远程连回家 + iOS 27.0 真机日常使用
