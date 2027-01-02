# Chronicler iOS 原生 `.pu` 地图引擎（学院模式）功能需求与架构设计

> 状态：需求与设计定稿（待实施）
> 目标平台：iOS 27.0+ 原生 SwiftUI（`ios/ChroniclerApp/`）+ Chronicler 自托管 Docker 后端（`server/mobile/`）
> 兼容范围：**通用 Project University `.pu` 标准地图引擎**（不绑定单一地图，支持任意中/英文及第三方社区 `.pu` 地图导入与多图切换）
> 验证样本：`tests/fixtures/smu-v08.pu`（UTF-8 JSON，13 MB，含 171 张内嵌封面图）+ 合成跨地图边界测试集

---

## 1. 背景与目标

### 1.1 背景
Project University 社区地图（`.pu` 文件）是一种自包含的校园/任务沙盒数据格式，通常需要在第三方网页（`projectuniversity.net`）上导入并依赖浏览器本地存储（IndexedDB）运行。浏览器方案存在以下痛点：
- 依赖第三方站点，离线不可用、随时可能失效；
- 手机浏览器切换后台后倒计时容易被杀、无系统通知提醒；
- 进度存在浏览器缓存中，容易丢失且无法跨设备同步；
- 无法与 Chronicler 的角色扮演与长期记忆联动。

### 1.2 核心目标
1. **通用 `.pu` 协议兼容（不写死任何单一地图）**：在 Chronicler 原生 iOS App 中完整解析、渲染并运行**任意符合 `.pu` 格式的社区地图**（含中/英文地图、不同作者版本、精简地图或完整地图），彻底脱离原网站与第三方脚本。
2. **后端托管 + 本地缓存（方案 1A）**：地图与游玩进度按 `mapId` 隔离存储在用户的 Chronicler Docker 后端（复用现有 `server/storage.mjs` 原子 KV 与内容寻址附件存储），支持多地图并存、同地图升级保留进度、iOS 本地缓存与跨设备同步。
3. **底部独立「学院」Tab（方案 2A）**：在现有 4 格底部导航（`角色 / 世界 / 存档 / 设置`）基础上扩展为 5 格，新增独立 **`学院`** 入口，延续 Chronicler 现有的 Card/海报视觉风格（`Theme.swift` / `Screen.swift`）。
4. **原生移动端体验升级**：提供系统级倒计时（后台保活 + 本地通知/触觉反馈）、一键计数器、平滑动画轮盘与图片按需缓存。
5. **预留 Chronicler AI 联动（二期）**：支持将当前课程、任务打卡或轮盘结果一键发送到 Chronicler 角色对话，由 AI 角色担任导师/助教并写入 YantrikDB 长期记忆。

---

## 2. `.pu` 文件格式规范（基于实测样本）

实测 `smu-v08.pu.pu` 为标准 UTF-8 JSON 文件，无加密、无外链逻辑脚本，由 8 个顶级字段组成：

```jsonc
{
  "mapId": "uuid",
  "general": {
    "title": "SMU v0.8",
    "description": "...",
    "help": [{ "id": 0, "title": "入学通知", "text": "...<br>..." }]
  },
  "classes": { "<id>": { ... } },         // 样本：97 门课程
  "majors": { "<id>": { ... } },          // 样本：10 个专业
  "partners": { "<id>": { ... } },        // 样本：11 位导师/伙伴
  "clubs": { "<id>": { ... } },           // 样本：20 个社团
  "punishments": { "<id>": { ... } },     // 样本：33 项处分
  "rouletteOptions": { "<id>": { ... } }  // 样本：6 个轮盘选项
}
```

### 2.1 各实体数据结构

| 模块 | 核心字段 | 枚举 / 特殊规则 |
|---|---|---|
| **`classes`** | `id`, `type`, `name`, `name2`, `comment`, `description`, `tier`, `days`, `prerequisites`, `image`, `tasks`, `disableBonusAttendance?`, `taskListSize?` | `tier`: `beginner` \| `intermediate` \| `advanced` \| `master`<br>`days`: `0`（周日）~ `6`（周六）数组<br>`prerequisites`: 前置课程 ID 列表（数字或字符串兼容）<br>选修课带 `disableBonusAttendance: true` 与 `taskListSize: 1` |
| **`majors`** | `id`, `type`, `name`, `name2`, `description`, `prerequisites`, `image`, `tasks` | `prerequisites`: 该专业包含的必修课程 ID 列表<br>`tasks`: 专业毕业论文/考核任务（通常 `isExam: true`） |
| **`clubs`** | `id`, `type`, `name`, `comment`, `tier`, `description`, `image`, `perks` | `tier`: `normal` \| `elite` |
| **`partners`** | `id`, `type`, `name`, `name2`, `tier`, `description`, `image`, `perks` | `tier`: 等级字符串（如 `"1"`） |
| **`punishments`** | `id`, `type`, `name`, `tier`, `image`, `tasks` | `tier`: `light` \| `hard` \| `hardcore` |
| **`rouletteOptions`** | `id`, `type`, `title`, `description`, `probability`, `rollPunishment` | `probability`: 权重小数（总和约 `1.0`，解析时做归一化兜底）<br>`rollPunishment`: `true` 时触发处分抽取 |

### 2.2 任务（`tasks`）与动态参数（`parameters`）
每条任务结构：
```jsonc
{
  "id": "4",
  "task": "...文本内容$param5。...",
  "tags": ["女装", "课程"],
  "isExam": false,
  "parameters": {
    "5": {
      "value": 60,
      "unit": "minutes",              // minutes / seconds / 次 / punishments / 个 / 行 / 张 / 根 / 毫升 / 名 / 餐 / 节
      "timerInfo": "",                // 计时器副标题说明
      "applyMultiplier": true,        // 是否受难度系数与社团/伙伴加成影响
      "spawnTimer": true,             // 是否生成原生倒计时控件
      "startTimerAutomatically": true,// 进入任务时是否提示/自动启动计时
      "provideCounter": false,        // 是否生成原生 +1/-1 计数器控件
      "hiddenTask": false,            // 是否为隐藏任务（需点击揭晓）
      "punTier": "",                  // "" | "light" | "hard" | "hardcore"（关联抽取对应等级处分）
      "punishTime": false,
      "punishTimeMinutes": 0
    }
  }
}
```
- **占位符规则**：任务文本中的 `$param<id>` 替换为经过难度倍率换算后的 `<computedValue> <displayUnit>`，并高亮为可点击胶囊（计时器/计数器/处分入口）。
- **富文本处理**：`general.help[].text`、`task` 中包含 `<br>` 换行标签，解析器将其规范转换为换行符或安全 `AttributedString`，不执行任何脚本或未知 HTML 标签。
- **图片兼容性**：大多数 `image` 为 `data:image/jpeg;base64,...`（样本中占 13.13 MB / 171 张）；个别条目可能为相对占位路径（如 `"img/unknown.jpg"`），需优雅降级为本地默认占位图。

### 2.3 加成（`perks`）结构（社团 & 伙伴共有）
```jsonc
{
  "id": "740",
  "job": "社团/导师布置的职责或任务描述",
  "perk": "加成效果的文字说明",
  "tags": ["课程"],           // 匹配的任务标签；空数组表示全局/手动生效
  "modType": "text",          // "text" | "difficulty"（未知类型降级为文本展示）
  "modVal": "...",            // modType=="difficulty" 时为数字（如 25 表示 +25% 难度）；"text" 时为附加条件文本
  "perkType": "difficulty",   // "difficulty" | "attendance" | "text"（未知类型降级为文本展示）
  "perkVal": -15              // difficulty: 难度百分比增减(如 -15)；attendance: 额外学分(+1)；text: 文本奖励说明
}
```

### 2.4 跨地图通用兼容规范（Universal Compatibility Contract）
为确保任意 `.pu` 地图（不仅限于 `smu-v08.pu`）均能正常导入与稳定运行，后端规范化层与 iOS 引擎必须严格遵守以下兼容约束：

| 维度 | 通用兼容规则 |
|---|---|
| **顶级字段缺失 / 为空** | 仅 `general` 或 `classes` 存在即可合法导入；若 `mapId` 缺失则基于内容 SHA-256 生成稳定 UUID；`majors`、`clubs`、`partners`、`punishments`、`rouletteOptions` 任一缺失或为空对象/空数组时，自动视为空集合并隐藏对应 UI 分区，绝不报错。 |
| **集合形态兼容** | 实体集合（`classes` / `majors` / `clubs` / `partners` / `punishments` / `rouletteOptions` / `tasks` / `parameters` / `perks` / `help`）既兼容 **字典（`{ "<id>": {...} }`）** 也兼容 **数组（`[{ id, ... }]`）**，后端导入时统一规范为确定性结构。 |
| **宽松值类型解码** | `id`、`prerequisites[]`、`tier` 统一兼容 `Int` / `String`；`value`、`probability`、`perkVal`、`modVal`、`punishTimeMinutes` 统一兼容 `Int` / `Double` / `String`（数字字符串自动尝试转换，无法转换时按文本展示）；布尔字段兼容 `true`/`false`/`0`/`1`。 |
| **多语言单位自适应** | 不硬编码中文单位：时间类单位统一识别中英文别名（`seconds`/`second`/`sec`/`s`/`秒`、`minutes`/`minute`/`min`/`m`/`分钟`/`分`、`hours`/`hour`/`hr`/`h`/`小时`/`时`、`days`/`day`/`天`）并驱动原生倒计时器；处分类单位识别 `punishments`/`punishment`/`处分`/`惩罚`；其余任意自定义单位（如 `reps`、`pages`、`次`、`毫升`）原样渲染。 |
| **全量编辑器属性支持** | 覆盖样本未启用但编辑器存在的字段：<br>· `punishTime` + `punishTimeMinutes`：任务计时超时/失败时自动弹出惩罚计时器或追加惩罚时长；<br>· `punTier`：完整支持 `light` / `hard` / `hardcore` 及任意自定义 tier 名；<br>· `taskListSize`：支持任意正整数 $N$（按出勤轮转或抽取 $N$ 条任务，而非写死 `1`）；<br>· `partners.tier` / `clubs.tier` / `classes.tier`：已知档位映射标准配色，未知档位自动分配默认分组与徽章，不丢数据；<br>· 未知 `modType` / `perkType`：保留原始字段并自动降级为卡片文字提示。 |
| **图片多源兼容** | 同时支持：① `data:image/*;base64,...`（拆离存入附件库）；② `http://` / `https://` 外链图片（按需加载缓存）；③ 空值或本地相对路径（如 `img/unknown.jpg`，降级为内置风格化占位图）。 |
| **安全富文本渲染** | 任务正文、课程说明、学生手册统一经过安全轻量 HTML 解析器：支持 `<br>`、`<p>`、`<b>`/`<strong>`、`<i>`/`<em>`、`<ul>`/`<ol>`/`<li>`、`<a href="https://...">`（可安全外跳浏览器），自动剥离 `<script>` / `<iframe>` / 内联事件等不安全标签。 |
| **多地图隔离与同图升级** | · 不同 `mapId` 的地图完全隔离，支持多图并存与一键切换；<br>· 导入**相同 `mapId`** 的新版本地图（如 `v0.8` → `v0.9`）时，更新地图定义但**完整保留 `PuSaveState` 已有学分、考试通过状态与打卡历史**（对已删除的旧课程 ID 温和忽略）。 |

---

## 3. 功能需求清单（PRD）

### M1：地图导入与多地图管理
- **文件导入**：支持在 iOS 端通过系统文件选择器（`UIDocumentPicker` / SwiftUI `.fileImporter`）选择 `.pu` 或 `.json` 文件上传至后端解析入库。
- **大文件与图片拆离**：后端解析 `.pu` 时自动提取所有内嵌 Base64 图片并存入内容寻址附件库，剥离后的地图 JSON 体积从 ~13 MB 降至 ~200 KB，确保列表与页面切换零卡顿。
- **多地图管理**：支持同时存放多个 `.pu` 地图（如不同版本或不同主题地图），自由切换当前激活地图、查看地图统计（课程数/专业数/进度）、删除地图（连同确认提示）。
- **学生手册（Help）**：随时可打开当前地图的 `general.title`、`general.description` 与 `general.help` 章节（如入学通知、学生手册）。

### M2：学院首页 & 今日课表
- **顶部概览卡**：显示当前激活地图名、当前模拟/真实星期（默认跟随系统星期，允许手动切换星期查看或补课）、当前难度倍率、已修学分总数、待完成处分数。
- **今日课程列表**：
  - 自动筛选 `days` 包含当天的已选修课程（以及推荐可修课程）；
  - 区分展示：**进行中（在修）** / **可参加考试** / **已完成（已毕业）** / **未解锁（展示缺少的前置课程名）**。
- **快捷入口**：一键跳转「课程目录」「专业」「社团与导师」「轮盘与处分」「学生手册」「全局难度设置」。

### M3：课程详情与原生任务执行器
- **课程信息**：展示封面图、课程名（`name` + `name2`）、难度等级徽章（入门/中级/高级/大师）、开放日标签（周一~周日）、前置课程列表（可点击跳转）、当前学分进度条（`attendance / requiredAttendance`）。
- **出勤与考试切换**：
  - 普通上课：按规则展示该课程的非考试任务（`isExam != true`）；选修课若设置了 `taskListSize`（如 `1`），按已参加次数推进或抽取对应数量任务。
  - 结课考试：当满足学分门槛（或用户主动选择挑战考试）时，展示 `isExam == true` 任务；完成考试即标记该课程「已通过」，自动解锁依赖它的进阶课程与专业进度。
- **动态参数渲染（`$param<id>`）**：
  - 根据全局难度倍率 + 当前生效的社团/伙伴 `difficulty` 加成，自动计算每个参数的最终数值（`applyMultiplier == true` 时生效，最小值保底为 1）；
  - 若存在 `modType == "text"` 或 `perkType == "text"` 且 `tags` 命中的社团/伙伴规则，在任务卡片下方以醒目标签提示附加规则。
- **原生计时器（`spawnTimer == true`）**：
  - 支持多计时器并发或切换、开始/暂停/重置/+1分钟；
  - 基于绝对截止时间戳（`endDate`）计算剩余时间，**切换 App 或锁屏不丢时**；
  - 通过 iOS `UNUserNotificationCenter` 注册本地到期通知 + 触觉反馈（`Feel`），支持 `startTimerAutomatically` 快捷启动或确认后自动开跑（可在设置中关闭自动启动）。
- **原生计数器（`provideCounter == true`）**：
  - 卡片内嵌大按钮计数器（`当前值 / 目标值`、`+1` / `-1` / 重置），到达目标值自动高亮并触发震动反馈。
- **隐藏任务（`hiddenTask == true`）**：
  - 默认折叠遮罩显示「隐藏任务，点击揭晓」，避免剧透或提前看到惩罚。
- **关联处分（`punTier != ""`）**：
  - 当参数 `unit == "punishments"` 或指定了 `punTier` 时，提供「立即抽取 N 项 `<tier>` 处分」按钮，一键抽题并挂载到待办处分列表。
- **完成打卡**：
  - 普通课完成：`attendance += 1 + bonusAttendance`（若 `disableBonusAttendance == true` 则固定 `+1`）；
  - 写入打卡历史日志（时间、课程、完成任务、学分变化）。

### M4：专业系统（Majors）
- 列表展示所有专业封面、`name`、`name2`（必修课提示）、简介与完成度进度条。
- 支持「设定为主修专业」（可关注多个专业，首页置顶展示主修进度）。
- 专业详情页：
  - 列出全部 `prerequisites` 必修课程及通过状态（绿色已通过 / 进行中 / 未解锁），点击可直达对应课程；
  - 展示专业考核/毕业论文 `tasks`，全部必修通过后高亮解锁「开始毕业考核」，完成后标记专业毕业勋章。

### M5：社团（Clubs）与导师/伙伴（Partners）
- **社团页**：按 `normal` / `elite` 分组展示，支持加入/退出社团（可配置同时加入上限，默认不硬锁或按设置限制）。
- **伙伴页**：展示所有导师/伙伴卡片、简介与提供的 `perks`，支持绑定/切换当前激活伙伴。
- **Perk 自动生效引擎**：
  - 展示每条 Perk 的 `job`（需履行的职责）与 `perk`（获得的收益）以及命中的 `tags`；
  - 支持对单条 Perk 开关启用（例如玩家确认本次履行了该 `job` 才启用加成），启用后自动参与课程任务的难度倍率计算与出勤学分加成。

### M6：轮盘（Roulette）与处分中心（Punishments）
- **概率轮盘**：
  - 原生 SwiftUI 扇形/卡片轮盘，按 `rouletteOptions[].probability` 权重随机抽取并播放减速旋转动画；
  - 显示抽中结果的 `title` 与 `description`；
  - 当 `rollPunishment == true` 时，自动弹出处分等级选择（或按默认规则抽取）并一键加入「待执行处分」。
- **处分中心**：
  - 顶部显示「待执行处分队列」，可进入与课程一致的原生任务执行器（同样支持 `$param` 换算、倒计时、计数器），执行完后标记已清除并记入历史；
  - 下方支持按 `light` / `hard` / `hardcore` 分类浏览处分图鉴，以及「随机抽一条」按钮。

### M7：进度存档与设置
- **每张地图独立存档**（`PuSaveState`），记录：
  - 全局难度倍率（默认 `1.0`，支持 `0.5x ~ 3.0x` 调节）
  - 各课程进度：已修学分（`attendance`）、是否已选修（`enrolled`）、是否已通过考试（`passed`）、已完成任务记录
  - 已选/已毕业专业 ID 列表
  - 已加入社团 ID、已激活伙伴 ID、已启用 Perk ID 列表
  - 待执行处分队列（`activePunishments`）
  - 打卡与轮盘历史记录（`logs`，保留最近 200 条）
  - 选项设置（是否自动开始计时器、是否开启到期推送通知、周进度起点等）
- **重置与导出**：支持一键重置当前地图进度（二次确认），以及导出/备份进度 JSON。

### M8（二期规划）：Chronicler AI 导师联动
- 在课程任务页、轮盘结果页、打卡完成弹窗增加「同步给角色」按钮：
  - 选择 Chronicler 中的任意已有存档或角色；
  - 自动生成结构化情境摘要（如「我刚完成了《XX课程》打卡，耗时 30 分钟，目前学分 3/5」或「轮盘抽中了处分：XX」）作为消息发送；
  - 复用现有 `/api/v1/sessions/:id/messages` SSE 流与 YantrikDB 记忆管道，让角色长期记住用户的学院进度。

---

## 4. 核心规则与数值计算规范

为确保行为清晰、可测试且兼容不同社区 `.pu` 地图，引擎遵循以下确定性规则：

1. **前置解锁判断**
   - 课程/专业解锁条件：`prerequisites` 为空，或其中每个课程 ID 均处于 `passed == true` 状态。
   - 兼容 ID 类型：`.pu` 中 `prerequisites` 元素常为数字（如 `[3]`），而 `classes` 键为字符串（如 `"3"`），解析器统一转为 `String` 比较。
2. **标准学分与结课门槛**
   - 普通课程默认满学分门槛：可配置默认 `5`（选修课若 `taskListSize == 1` 且 `disableBonusAttendance == true`，按手册说明默认 `12` 周/次，支持在课程设置里自定义门槛，且允许玩家随时提前参加考试）。
3. **难度倍率计算公式**
   - 设全局难度倍率为 $M_{\text{global}}$（默认 `1.0`）；
   - 遍历当前已激活且 `tags` 与任务 `tags` 有交集（或 Perk `tags` 为空）的 Perk：
     - 若 `perkType == "difficulty"` 且 `perkVal` 为数值，累加 $\Delta_{\text{perk}} += \text{perkVal}$；
     - 若 `modType == "difficulty"` 且 `modVal` 为数值，累加 $\Delta_{\text{mod}} += \text{modVal}$；
   - 最终有效倍率：
     $$M_{\text{eff}} = \max\left(0.25,\; M_{\text{global}} \times \left(1 + \frac{\Delta_{\text{perk}} + \Delta_{\text{mod}}}{100}\right)\right)$$
   - 对 `applyMultiplier == true` 的参数：$\text{finalValue} = \max(1,\; \text{round}(\text{value} \times M_{\text{eff}}))$；否则保持原始 `value`。
4. **出勤学分加成**
   - 设基础出勤分 `+1`；
   - 若课程 `disableBonusAttendance != true`，累加所有匹配 `tags` 且 `perkType == "attendance"` 的数值型 `perkVal`；
   - 否则强制 `bonus = 0`。

---

## 5. 后端 API 与存储设计（`server/mobile/`）

### 5.1 存储布局（零新依赖，完全复用 `server/storage.mjs`）
- **地图列表索引**：KV Key `chronicler.pu.maps.v1`
  - 保存轻量摘要数组：`[{ mapId, title, description, importedAt, stats: { classes, majors, clubs, partners, punishments }, coverUrl }]`
- **地图数据本体**：KV Key `chronicler.pu.map.<mapId>`
  - 保存剥离 Base64 图片后的规范化 JSON（约 150~300 KB，远低于 `MAX_VALUE_BYTES = 8 MB` 限制）。
- **地图内嵌图片**：调用 `storage.putAttachment(sha256, buf)`
  - 将所有 `data:image/*;base64,...` 解码为二进制写入 `attachments/`，JSON 中的 `image` 字段改写为 `/api/v1/attachments/<sha256>`；
  - 同一张图在不同地图或重新导入时自动按 SHA-256 去重。
- **游玩进度存档**：KV Key `chronicler.pu.state.<mapId>`
  - 保存 `PuSaveState` JSON（约 5~50 KB），每次打卡/操作自动带版本保存，享受 `Storage` 的原子写入与 `.prev` 备份保护。

### 5.2 新增 REST API（`/api/v1/pu/*`）
沿用现有 Bearer Token 鉴权（`isAuthorizedMobileRequest`），新增 `server/mobile/pu.ts` 并挂载到 `server/mobile/router.ts`：

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/v1/pu/maps` | 获取已导入的 `.pu` 地图摘要列表（含每张地图的基础进度摘要） |
| `POST` | `/api/v1/pu/maps/import` | 导入 `.pu` 文件（支持 `multipart/form-data` 或原始 JSON，上传上限放宽至 **`64 MB`**），拆离图片、校验结构、返回地图摘要与完整地图 |
| `GET` | `/api/v1/pu/maps/:mapId` | 获取指定地图的完整规范化数据（图片均为 `/api/v1/attachments/<hash>` 相对路径） |
| `DELETE` | `/api/v1/pu/maps/:mapId` | 删除指定地图（可选 `?delete_state=true` 一并清理进度） |
| `GET` | `/api/v1/pu/maps/:mapId/state` | 获取指定地图的游玩进度存档（若首次打开则返回默认初始状态） |
| `PUT` | `/api/v1/pu/maps/:mapId/state` | 保存/同步游玩进度（整量或增量补丁，返回带 `updated_at` 的最新状态） |
| `POST` | `/api/v1/pu/maps/:mapId/state/reset` | 重置指定地图进度（保留历史快照 `.prev`） |

> **说明**：`server/mobile/router.ts` 已有 `GET /api/v1/attachments/:id` 路由（带不可变缓存头 `Cache-Control: private, max-age=31536000, immutable`），地图封面图可直接复用，无需新增图片下载接口。

---

## 6. iOS 原生 SwiftUI 架构与 UI 设计（`ios/ChroniclerApp/`）

### 6.1 导航与入口改动
1. **`Router.swift`**：
   - `Page` 枚举新增 `.academy`（主入口），以及二级页面：
     - `.academyClass(mapId: String, classId: String)`
     - `.academyMajor(mapId: String, majorId: String)`
     - `.academyHelp(mapId: String)`
     - `.academyRoulette(mapId: String)`
   - `Page.places` 扩展为 5 项：`[.home, .worlds, .academy, .saves, .settings]`（配色延用 `Theme.swift` 的 `Tint.wisteria` 紫藤色作为学院专属主题色）。
2. **`Screen.swift`（`PlaceBar`）**：
   - 底部斜切标签栏增加第 5 格：`Place(id: "学院", icon: "graduationcap.fill", page: .academy)`，微调水平内边距与字体字号以适配 5 格在小屏 iPhone 上不换行、不拥挤。
3. **`Server.swift` & `AppState.swift`**：
   - `Server` 新增 `puMaps()`, `importPuMap(_:name:)`, `puMap(_:)`, `deletePuMap(_:)`, `puState(_:)`, `savePuState(_:state:)`；
   - 新增独立 `@Observable @MainActor final class AcademyStore`，负责管理当前加载的地图、进度状态、本地磁盘缓存（`Caches/pu/`，支持断网秒开）、乐观更新防抖同步后端、以及全局活跃倒计时管理器（切换页面计时不中断，底部可浮现紧凑计时条）。

### 6.2 目录结构（`ios/ChroniclerApp/Sources/Features/Academy/`）
```text
Sources/Features/Academy/
├── Models/
│   ├── PuMap.swift              // .pu 完整 Codable 模型（容错兼容数字/字符串 ID、缺省字段）
│   ├── PuState.swift            // 进度存档、待办处分、打卡日志模型
│   └── PuEngine.swift           // 纯函数规则引擎：$param 解析、倍率公式、前置解锁、轮盘抽取
├── Store/
│   ├── AcademyStore.swift       // 状态管理、后端同步、本地 JSON 缓存
│   └── TaskTimerManager.swift   // 后台安全倒计时 + UNUserNotificationCenter 本地通知
└── Views/
    ├── AcademyPage.swift        // 学院首页（顶部分段：今日 / 课程 / 专业 / 社团与导师 / 轮盘处分）
    ├── AcademyEmptyView.swift   // 未导入地图时的引导页 + 一键导入 .pu 按钮
    ├── TodayScheduleView.swift  // 今日课表、快捷统计、主修追踪、活跃倒计时浮条
    ├── ClassCatalogView.swift   // 97 门课程筛选（按 Tier / 星期 / 解锁状态 / 搜索）
    ├── ClassDetailPage.swift    // 课程详情、出勤进度、考试切换、任务卡片列表
    ├── TaskCardView.swift       // 单条任务执行器（富文本参数胶囊、内嵌倒计时器、计数器、隐藏任务）
    ├── MajorsView.swift         // 专业列表 & 毕业进度详情
    ├── ClubsPartnersView.swift  // 社团与伙伴管理、Perk 开关与生效预览
    ├── RoulettePunishView.swift // 概率转盘动画 + 待办处分队列 + 处分图鉴
    └── AcademyHelpPage.swift    // 学生手册与地图信息（管理/切换/导入/重置）
```

### 6.3 视觉风格一致性
- 完全沿用 `Theme.swift` 与 `Kit.swift` 的 Chronicler Card 视觉语言：
  - 标题采用 `Font.poster(...)`（站酷庆科黄油体），正文采用 `Font.text(...)`；
  - 封面卡片、难度徽章、选中态使用 `Slant` 斜切标签与 2pt `Tint.ink` 描边；
  - 颜色语义映射：入门 `Tint.mint`、中级 `Tint.hot`、高级 `Tint.peach`、大师 `Tint.wisteria`、处分/警告 `Tint.alarm`；
  - 图片加载直接复用 `Pictures.shared`（支持 Bearer Token 鉴权下载 + 内存/磁盘缓存）。

---

## 7. 分阶段实施计划与验收标准

### Phase 1：后端 `.pu` 托管与图片拆离（`server/mobile/pu.ts`）
- [ ] 实现通用 `.pu` JSON 规范化与宽松解析器（支持字典/数组集合兼容、缺省字段兜底、最大 64 MB 上传、同 `mapId` 升级保留进度）
- [ ] 自动拆离所有 Base64 图片至 `storage.putAttachment()` 并替换为 `/api/v1/attachments/<hash>`（保留 `https://` 外链，相对路径降级占位）
- [ ] 实现 `/api/v1/pu/maps*` 与 `/api/v1/pu/maps/:mapId/state*` 全部接口
- [ ] 编写单元测试：
  - 真实样本回归：使用 `tests/fixtures/smu-v08.pu` 验证导入、171 张图片拆离去重、状态读写与重置
  - 通用边界测试集：构造英文地图、缺省 `clubs`/`partners`/`rouletteOptions` 的极简地图、含 `punishTime: true` / `hours` 单位 / `hardcore` 处分 / `taskListSize: 3` / 未知 `perkType` / 外链图片 / 同 `mapId` 升级的合成用例，全部通过
- [ ] 验证 `npm run build` 与 Docker 镜像更新

### Phase 2：iOS 核心引擎与数据层（`Academy/Models` + `Store`）
- [ ] 完成通用容错 `PuMap` / `PuState` 解码模型（兼容 `Int`/`String` 混合 ID、宽松数值、缺省字段，实测通过 `smu-v08.pu` 与合成英文/极简地图）
- [ ] 实现 `PuEngine`（`$param<id>` 多语言单位解析、倍率公式、前置解锁、Tag 匹配、`taskListSize` 抽取、`punishTime` 逻辑、轮盘权重归一化抽取、安全 HTML 渲染）
- [ ] 实现 `AcademyStore`（后端同步 + 本地离线缓存 + 多地图切换）与 `TaskTimerManager`（绝对时间倒计时 + 本地通知）

### Phase 3：iOS SwiftUI 全套界面与底部 5 Tab 集成
- [ ] 扩展 `Router.swift` 与 `Screen.swift` 底部栏新增「学院」Tab
- [ ] 完成地图导入（`.fileImporter`）、多地图切换与学生手册页面
- [ ] 完成今日课表、课程目录筛选、课程详情 & 任务执行器（倒计时/计数器/考试/隐藏任务）
- [ ] 完成专业进度、社团/伙伴 Perk 开关、轮盘动画与处分中心
- [ ] 在 iOS 27.0 模拟器与真机验证导入 `smu-v08.pu.pu` 全流程

### Phase 4（二期可选）：Chronicler AI 角色联动
- [ ] 任务打卡与轮盘结果支持「发给角色」快捷发送至 Chronicler 对话
- [ ] 自动记录学院事件到对话上下文与 YantrikDB 记忆
