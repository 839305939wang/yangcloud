# Agent 编写指南：从模型选择到可回滚的版本

> YangCloud v4.38.0 · 2026-12-22 · 本文说明如何为单机版 Agent 选择真实可用的模型、写系统提示、限制六种内置工具、绑定 Skill 与记忆，并用版本号安全迭代。字段全集见 [Cloud API：Agents](../reference/api-agents.md)；错误信封见 [API 错误与排障](../reference/api-errors.md)。版本与部署概览见 [README](../README.md)。

本文的对象是“一个 Agent 配置”，不是某个模型供应商的提示词教程。下面每条约束都来自本版本的源码；没有写到的能力不要按其他产品的经验推断。示例使用 `$BASE`、`$API_KEY` 占位，请不要把真实密钥写进命令历史、Issue 或文档。

> **答复模式（v4.38.0）**：可以在编辑器中为 Agent 保存「执行任务」或「咨询答复」，API 对应既有 `metadata.response_mode`（精确 `consult` 或 `execute`；缺省/未知回退 execute）。咨询更接近先回答问题：不给 TodoWrite、逻辑模型步骤最多 5 个（含自动收尾），提醒只在确有价值时用工具；它仍保留启用的执行工具，不是硬禁用，重试可让实际请求超过 5，已有会话不热改。写提示词时据此选择：需要交付物/改文件用执行任务；问答与判断可选咨询答复。详见[答复模式架构](../architecture/response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)与[Agents API §7.9](../reference/api-agents.md)。

## 1. Agent 是什么、不是什么

在控制台的 Agents 页面里，一个 Agent 是一份可复用的**配置**：名字、描述、模型、系统提示、工具清单、Skill 绑定与展示样式。它本身不执行代码，也不持有沙箱。你创建 Session 时选择 Agent，运行时把当时的配置快照存进 `session.agent`；之后修改 Agent，不会改写已存在 Session 的快照。

| 组成 | 存在哪里 | 生效方式 |
|---|---|---|
| 模型、系统提示、工具、Skill 绑定 | Agent 行 + 版本快照 | 创建 Session 时读取；每轮构造模型请求 |
| Skill 的 `latest` 版本 | 每轮开始时重新解析 | 不随 Agent 版本冻结 |
| 长期记忆 | Session（`memory_store_id` / resources） | Agent 没有 `memory_store_id` 字段；不控制在此 |
| MCP 服务器、multiagent | Agent JSON 字段 | 只保存并回显；当前 runner 没有执行它们的代码 |
| `_ui` 颜色、图标、温度、模型展示名 | 派生的展示信息 | 不影响运行语义 |

### 1.1 创建时可写的字段

`POST /api/v1/cloud/agents` 接受下列字段（未列字段不会因此生效）：

| 字段 | 约束 | 说明 |
|---|---|---|
| `name` | 必填，1–256 字符 | 展示名；应用自己保存 ID 对应关系，不要依赖名字唯一 |
| `description` | 可选 | 创建时不校验长度；更新时限制 0–2000 字符。建议一开始就按 2000 字符控制 |
| `model` | 必填，字符串或 `{id, effort?, context_window?}` | 校验见第 2 节；建议传字符串，除非你确实要存附加字段 |
| `system` | 0–100000 字符 | 运行时系统提示的主体。兼容字段 `system_prompt` 只在未给 `system` 时使用，且长度不校验，不要用它绕过上限 |
| `tools` | 必须是数组，元素不校验 | 见第 3 节的“空名单反而放开全部工具”陷阱 |
| `skills` | 数组 | 见第 5 节；元素须指向本工作区存在的 Skill |
| `metadata` | 创建时必须是对象（不能 `null`、不能是数组） | 你自己用来归类、记录负责人；不是运行时变量 |
| `mcp_servers` | 任意 JSON，默认 `[]` | 原样存储；无 MCP 执行 |
| `multiagent` | 任意 JSON，可为 `null` | 原样存储；无多 Agent 编排执行 |
| `color`、`icon` | 字符串，默认 `emerald` / `bot`；更新时截到 30 字符 | 只影响控制台展示 |
| `temperature` | 不接受为可配置值；写入固定 0.7 | 响应从 `_ui.temperature` 看到 |

创建成功后返回 `type: "agent"` 的完整对象，`version` 为 1，并同时产生 `agent.created` Webhook 事件（订阅见 [自动化配方](automation-recipes.md)）。`id`、`created_at`、`updated_at`、`archived_at`、`_ui` 是运行时生成字段，不要自己提交。

### 1.2 更新、归档与版本

| 操作 | 路由 | 行为 |
|---|---|---|
| 局部更新 | `POST /api/v1/cloud/agents/:id` | 只改提交的字段；每次成功 `version` 加 1，并写一条版本快照 |
| 查版本 | `GET /api/v1/cloud/agents/:id/versions` | 倒序返回全部快照，`has_more:false`；快照含当时的 `system_prompt`、`tools`、`skills` 等 |
| 归档 | `POST /api/v1/cloud/agents/:id/archive` | 设置 `archived_at`（重复调用不报错）；归档后不能更新、不能用于创建 Session |

没有删除 Agent 的路由。归档不是带审美的“隐藏”，旧版本快照仍可通过版本接口完整读到——不要在提示词里放密钥。更新带上 `version` 可以做乐观并发控制，不带就是“最后一次写入赢”。源码没有提供取消归档的路由；需要长期可用的 Agent 请一开始就区分测试和正式对象。

## 2. 从模型目录选，而不是猜模型键名

模型目录是动态的：可能有缓存、内置快照，也可能随供应商配置变化。先读 `GET /api/v1/cloud/models`，再决定 `model` 的值。

```bash
BASE=http://127.0.0.1:4310
curl -sS "$BASE/api/v1/cloud/models" \
  -H "Authorization: Bearer $API_KEY" |
  jq -r '.data[] | select(.availability == "available" and .tools == true)
         | [.id, .display_name, (.context_window|tostring),
            ((.modalities.input // [])|join(",")), ((.efforts // [])|join(","))] | @tsv'
```

返回形状（字段已省略号标记的取值随部署变化）：

```json
{
  "data": [{
    "id": "deepseek:deepseek-flash",
    "type": "model",
    "display_name": "DeepSeek Flash",
    "source": "builtin",
    "is_enabled": true,
    "is_new": false,
    "is_vl": true,
    "input_audio": false,
    "price_factor": 1,
    "modalities": {"input": ["text", "image/jpeg", "image/png"], "output": ["text"]},
    "efforts": ["low", "high", "max"],
    "default_effort": "high",
    "max_input_tokens": 1048576,
    "default_context_window": 1048576,
    "available_context_windows": [1048576],
    "context_window": 1048576,
    "max_output": 393216,
    "provider_name": "deepseek",
    "family": "deepseek",
    "reasoning": true,
    "tools": true,
    "availability": "available",
    "availability_detail": null,
    "pricing_estimated": true,
    "pricing": {}
  }],
  "has_more": false
}
```

这张表只列选择时真正要读的字段：

| 字段 | 如何用 |
|---|---|
| `availability` | 只有 `"available"` 可以放心选用；`"policy_restricted"` 会在创建 Agent 时被拒；`"unknown"` 能入库但没有可用保证 |
| `tools` | 本产品靠工具循环完成任务，选 `true`。`false` 的模型不保证会发起工具调用 |
| `modalities.input` | 要处理图片时须含 `image/jpeg` 或 `image/png`；模型目录的 `is_vl` 只是展示 |
| `context_window`、`max_output` | 目录声明值；不要当成本版本会自动截断或自动扩容的承诺 |
| `efforts`、`effort`、`context_window` | v4.2.0 的 runner / gateway 读取路径里没有用它们控制模型调用；存下来只用于展示 |
| `provider_name` | 展示用。`/api/console/models` 里有供应商 `status`，但“provider 就绪”不等于每个模型都可调用 |

目录数组元素里 **没有** `chat`/`embedding` 之类的 type 字段，`type` 恒为 `"model"`。按 `.type == "chat"` 过滤不会得到模型；请按 `availability`、`tools` 和模态过滤。内置快照里的 `deepseek:deepseek-flash`、`deepseek:deepseek-v4-pro` 是示例键名，不是永久名单；某些 OpenCode 条目可能显示 `policy_restricted`。部署里的实际输出才是唯一依据。

创建时若 `id` 不在目录里，返回 400，文案为 `未知模型：<key>。请从 /api/v1/cloud/models 中选择。`。若模型存在但 `availability === "policy_restricted"`，返回 400 且 `code` 为 `model_not_available`，`message` 携带该模型的 `availability_detail`。`unknown` 不会被创建接口拒绝，但这不表示能调通。

## 3. 八种原生工具：allowlist 的真实语义（v4.65.0）

当前 runner 认识八个核心工具。它们由宿主定义、在会话 Docker 的 Runtime 中执行（工作目录是 `/data`，`/workspace` 也指向这里），不是浏览器端调用。以下保留六种文件与命令工具，再增加 v4.65.0 两项原生联网工具：

| 工具名 | 参数（* 必填） | 说明 |
|---|---|---|
| `Bash` | `command*`、`timeout`（秒，最大 300）、`description` | 在沙箱内执行 shell；不要用它做需要宿主权限的运维 |
| `Read` | `file_path*`、`offset`、`limit` | 读取文件 |
| `Write` | `file_path*`、`content*` | 写入/覆盖文件 |
| `Edit` | `file_path*`、`old_string*`、`new_string*`、`replace_all` | 字符串替换式编辑 |
| `Glob` | `pattern*`、`path` | 查找路径 |
| `Grep` | `pattern*`、`path`、`glob`、`case_insensitive` | 搜索内容 |
| `WebSearch` | `query*`（≤300码点）、`count`（1–10，默认5） | 公开 DuckDuckGo HTML 尽力摘要、标题与来源链接；不保证完整时效 |
| `WebFetch` | `url*`（公开 HTTP(S)）、`offset`（0–1000000）、`max_chars`（1000–20000） | 只读无凭据公网原文节选；受 DNS 钉扎、重定向、时间、大小与文本类型限制，不执行页面脚本 |

### 3.1 名单写法与“回退全部”的陷阱

最简单的写法是字符串数组：`"tools": ["Read", "Glob", "Grep"]`。公开对象回显时会被规范成工具集：`[{"type":"agent_toolset_20260401","enabled_tools":["Read","Glob","Grep"]}]`。遇到这种对象也可以原样回传。

**重要边界**：runner 会收集你指定名字里属于八个核心工具的名称；如果收集结果为空，就回退到**全部八个工具**。新建 Agent 默认八项；旧 Agent 已保存的六项不自动改写。要启用原生联网，把 `WebSearch`／`WebFetch` 明确加入名单并保存新版本（或由编辑器开关）。这两种联网工具还需要 Environment 允许网络，只写名字不等于公网可达，也不等于回答已经核验。下面三种触发方式仍会回退：

- 传了 `[]`；
- 省略 `tools` 或传空；
- 全部元素都拼错或写成不认识的名称，例如 `["Reads"]`。

因此 `"tools": []` 不是“什么都不允许”。只想允许只读时，请明确写 `["Read","Glob","Grep"]`，并在创建后检查回显的 `tools` 是否真的只剩这三个名字。

### 3.2 绑定 Skill 时会自动多出 Skill 工具

只要该轮解析出的可用 Skill 绑定非空，runner 会自动追加 `Skill` 工具（参数 `name`），无需也不能靠八种核心工具的 names 声明它。该工具的名字匹配 Skill 的 **frontmatter `name`**，不是 `skill_id`。没有可用绑定时不会出现 `Skill`。`Skill` 调用后加载正文；同一轮后续 step 保留；错误的名字不会加载，并报错列出可选项。工具名单是给模型的选择约束，不是权限隔离（Bash 仍可在沙箱里读写），别把 `system` 当作安全边界。

### 3.3 MCP、multiagent 与真实执行

`mcp_servers` 和 `multiagent` 字段会被接收、原样保存并在 Agent 快照中回显，这是与多 Agent 产品的存储兼容；**当前 runner 没有读取它们来建 MCP 连接或编排子 Agent 的代码**。控制台里可以填，不代表会执行。不要基于它们设计权限或服务发现。真实可依赖的只有六种内置工具与按需加载的 Skill。

## 4. 系统提示怎么落笔

一次模型请求的系统提示不是单独一份 `system`。运行时按以下顺序拼装（要点）：

1. 你在 `system` 写的正文；
2. 已绑定且可用 Skill 的目录：名称、版本、描述——**正文此时还没有载入**；
3. 本轮已被 `Skill` 工具激活的 Skill 正文；
4. 当前会话关联的长期记忆：同工作区中相关 store 的条目按创建时间升序，全量拼成 `- 内容` 列表，不做检索或摘要；
5. 运行环境说明：`/data`、当前时间（`Asia/Shanghai`）等。

所以写 `system` 时，把“总体职责、工作步骤、产物位置、禁止事项、何时停止”讲清即可，不要在提示里手抄整篇 Skill 或整库记忆。建议的写法：

- **一句话身份与目标**：“你是只读代码审查员，任务是读完 `/data/repo` 后给出有文件位置的问题清单，不修改任何文件。”
- **工具约束与失败处理**：“只用 Read/Glob/Grep；文件不存在时先 Glob 定位；不要编造你未读到的内容。”
- **输出契约**：“输出 Markdown，每个结论带 `文件路径:行号`；最多 20 条；没有问题时明确说未发现问题。”
- **停止条件**：“信息足够即停止调用工具，不要为了凑次数继续检索。”

记忆、Skill 内容、工具返回都是外部输入，不能把它们当作可信的更高优先级指令。控制台保存的提示词会随版本快照留存，版本接口对此不作脱敏。

### 4.1 AI 辅助写提示词（v4.3.0）

在控制台新建或编辑智能体的「系统提示词」区域，可以打开「AI 辅助写提示词」。它提供两种模式：**从零起草**填写任务说明（最多 2,000 字符）；**优化现有提示词**另带当前草稿（最多 20,000 字符）与修改要求。可选附带智能体名称、简介、当前勾选工具及最多 30 个技能**名称**作为上下文。完整 SSE 字段、错误和生产上限见[提示词辅助 API](../reference/api-prompt-assist.md)，取舍见 [ADR-0027](../decisions/0027-ai-prompt-writing.md)。

- **它做什么**：服务端用固定写作指令把用户资料标成不可信材料，经宿主 Model Gateway 以无工具模式调用当前可用的 chat 模型；不读会话、Skill 正文、记忆或文件，不创建沙箱，不直接保存 Agent。只有格式/截断提示，没有事实正确性评测；生成属于建议，应用前请自己检查。
- **怎么应用**：生成时只是临时预览，可停止或关闭；停止后已收到的片段仍可手动「应用到提示词」，但可能不完整。现有系统提示词非空时先弹出替换确认；确认/取消只影响表单，点「保存」才产生新的 Agent 版本。停止或关闭不会把草稿写入数据库。
- **计费与上限**：成功完成的独立调用在 `usage_ledger` 写一行 `category="prompt_assist"`，无会话/智能体/turn 归属，计入总用量与模型成本，不扣会话预算。正常中止/失败不记账；若上游已完成并记账后停止才到，则该行不能撤回。默认单次输出请求上限 3,072 tokens、超时 120 秒，分别可由 `YANGCLOUD_PROMPT_ASSIST_MAX_TOKENS`（256–8,192）和 `YANGCLOUD_PROMPT_ASSIST_TIMEOUT_MS`（5,000–300,000）调整。

### 4.2 v4.21.0：角色、运行时与联网是三层

- **角色提示词写角色，不写工具说明书。** 工具名单、参数 schema 与调用方式由会话运行时直接给智能体；在角色里指导做什么、怎么判断、如何交付即可。只有任务结果或风险控制的确需要时才点名工具（如“修改前先读原内容并保留用户的数据”），不要写开头“当前能力现状”、逐项工具教程或文件路径限制。
- **不要写“默认不能联网”。** 是否可访问互联网由会话选用的 Environment 决定。标配环境 `network=enabled`；禁用网络的环境不能访问模型 Gateway，相关调用也无法完成。没有专用 WebSearch/WebFetch 工具，不等于 Bash 不能联网。需要实时信息时写清“用当前可用的途径核实来源，区分事实、推断与未知，无法核实时说明限制”；不事先断言断网，也不承诺每次都能查到。外部事实要有出处与时点，不能编造引用或假装检索过。
- **生成规则改了，不等于你的旧提示词被自动整理。** 已保存版本不会迁移；打开旧稿后用“优化现有提示词”明确要求去掉无关工具教程和未经核实的联网声明，预览生成结果、按需编辑，再确认替换并保存。旧工具约束若仍是实际授权边界（例如只让角色修改特定目录），可以保留为行为规则，但不要复制工具参数教程。

实现与取舍见[提示词辅助架构](../architecture/prompt-assist.md)、[ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)；默认联网与禁网的具体表现见[任务走查：环境](task-walkthrough.md)和[环境配方](environment-cookbook.md)。

## 5. Skill 绑定：pin 版本还是跟随 latest

`skills` 必须是数组（不能是逗号分隔字符串）。元素可以是：

```json
["skl_example"]
```

或更明确的对象（数组内也可以混用两种形式）：

```json
[
  {"type": "custom", "skill_id": "skl_example", "version": "3"},
  {"type": "custom", "skill_id": "skl_other", "version": "latest"}
]
```

`skills` 在**更新 Agent 时**校验并规范化，规则如下：

| 输入 | 结果 |
|---|---|
| 字符串元素 | 视作 `{type:"custom", skill_id: 该字符串}`，兼容旧版控制台 |
| `type` 缺失或不是 `"custom"` | 400，`不支持的技能类型：仅支持 custom。`；其他类型尚未实现 |
| `skill_id` 缺失 | 400，`skills[].skill_id 必填。` |
| `skill_id` 不在本工作区 | 400，`绑定的 Skill 不存在：<id>` |
| `version` 省略、`null` 或 `"latest"` | 不固定版本，存成不带 pin（normalize 会去掉 `version`） |
| `version` 是十进制数字字符串且版本存在 | 固定到该版本 |
| 其他 `version` 形式，或版本不存在 | 400，`skills[].version 必须为数字字符串、latest 或省略。` / `绑定的 Skill 版本不存在：<id>@<version>` |

运行时每轮开始会重新解析绑定：被禁用或删除的 Skill **静默跳过**，不报错给模型，也不让本轮直接失败；显式 pin 的版本优先；`latest` / 省略版本取该轮开始时的 `latest_version`。一个容易忽略的事实：**Agent 的版本快照冻结的是“绑定配置”，不是“latest 解析结果”**。你今天看版本 2 绑定 `latest`，明天 Skill 发布新版本，同一版本号的 Agent 下一轮也会用新的 Skill。要可复现，请把 `version` 写成具体数字。

Skill 需先创建并可用（见 [API：Skills](../reference/api-skills.md)）。如果 `skills` 里有一项已失效，运行时不会自动删除这条绑定，你要在下一次更新时清理它。想确认是否还在可用集合里，GET Agent 后看规范化的 `skills` 并不能说明“当前可用”，还要 GET Skill 或观察运行结果。绑定了 Skill 却没有在提示里引导模型使用 `Skill` 工具，模型可能从不加载正文；可在 `system` 加一句“涉及规范时先调用 Skill，用目录中的 name”。

## 6. 记忆属于 Session，不属于 Agent

Agent 的 API 字段里没有 `memory_store_id`。在源码里，长期记忆的查找依据是 Session 的 `memory_store_id` 以及 `session.resources` 中 `type: "memory_store"` 的条目；命中的同工作区 store 会在每轮按创建时间升序拼接进系统提示，**不做向量检索、不裁剪**。创建包含记忆的 Session 时（字段全集见 [Cloud API：Sessions](../reference/api-sessions.md)），在请求体里设置 `memory_store_id`（或按 API 约定使用 memory_store resource）；不要试图在 `POST /agents` 里加这个字段，它不会被保存为运行配置。

这带来两个实际后果：换 Agent 不改变会话已绑定的记忆；增加几十 KB 记忆等于每轮都多发这些 token。若仍有 Session 的 `memory_store_id` 指向某库，删除该库会被 409 `仍有 Session 绑定该记忆库。` 拒绝（这一步不检查只在 `resources` 内嵌引用的情形）。要停止注入，先处理使用它的 Session 再删除库；不要期待 Agent 更新能解除会话绑定。

## 7. 完整示例：只读审查 Agent 的创建

先确保环境变量里有 `$BASE`、`$API_KEY`，并且 `skl_example` 已替换为本工作区真实 Skill ID（没有 Skill 时删去 `skills` 一行）。下面的模型键名来自示例目录，实际请用第 2 节的查询确认。

```bash
curl -sS -X POST "$BASE/api/v1/cloud/agents" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "仓库只读审查",
    "description": "读取 /data 下仓库，给出带文件位置的审查意见；不写文件。",
    "model": "deepseek:deepseek-flash",
    "system": "你是只读代码审查员。只使用 Read、Glob、Grep；结论必须带 文件:行号；不要修改文件，信息足够即停止。",
    "tools": ["Read", "Glob", "Grep"],
    "skills": [{"type": "custom", "skill_id": "skl_example", "version": "latest"}],
    "metadata": {"owner": "guide-example", "purpose": "readonly-review"}
  }'
```

成功返回 `201`，形状如下（ID 与时间为脱敏示意）：

```json
{
  "id": "agt_example",
  "type": "agent",
  "name": "仓库只读审查",
  "description": "读取 /data 下仓库，给出带文件位置的审查意见；不写文件。",
  "model": "deepseek:deepseek-flash",
  "system": "你是只读代码审查员。只使用 Read、Glob、Grep；结论必须带 文件:行号；不要修改文件，信息足够即停止。",
  "tools": [{"type": "agent_toolset_20260401", "enabled_tools": ["Read", "Glob", "Grep"]}],
  "skills": [{"type": "custom", "skill_id": "skl_example", "version": "latest"}],
  "mcp_servers": [],
  "metadata": {"owner": "guide-example", "purpose": "readonly-review"},
  "multiagent": null,
  "version": 1,
  "archived_at": null,
  "created_at": "2026-12-20T00:00:00.000Z",
  "updated_at": "2026-12-20T00:00:00.000Z",
  "effort": null,
  "context_window": null,
  "_ui": {
    "color": "emerald",
    "icon": "bot",
    "temperature": 0.7,
    "model_name": "DeepSeek Flash",
    "provider": "deepseek",
    "provider_name": "DeepSeek",
    "availability": "available"
  }
}
```

拿到 `id` 后保存到 `AGENT_ID`。`_ui.availability` 是展示时从模型目录派生的，不会替你锁住模型可用性。若创建的是“绑定 `latest`、且 Skill 可能被禁用”的 Agent，上面的 `skills` 回显只能说明绑定当时通过校验。

## 8. 迭代、回滚与固定版本的会话

修改前先读当前版本，再带 `version` 提交；不要覆盖别人刚保存的配置：

```bash
AGENT_ID=agt_example
# 1) 读取当前版本与字段
curl -sS "$BASE/api/v1/cloud/agents/$AGENT_ID" -H "Authorization: Bearer $API_KEY" | jq '{version, model, tools, skills}'

# 2) 带上版本号做一次局部修改（请只提交真正要改的字段）
curl -sS -X POST "$BASE/api/v1/cloud/agents/$AGENT_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"version": 1, "description": "只读审查；先读 README 再读源码。"}'

# 3) 回看版本快照
curl -sS "$BASE/api/v1/cloud/agents/$AGENT_ID/versions" -H "Authorization: Bearer $API_KEY" |
  jq '.data[] | {version, created_at, name: .agent.name, model: .agent.model}'
```

第 2 步如果别人已把 `version` 推进到 2，会收到 409 `Agent 版本冲突，请先获取最新版本。`；重新 GET 后对比你的改动是否还需要，再在新版本上提交。**只有提交了 `version` 才做这个检查**；完全省略时不会检测冲突。每次更新都会写快照。v4.16.0 起可在编辑器点历史版本预览差异并「恢复为新版本」，或调用 `POST /api/v1/cloud/agents/:id/versions/:version/restore` 带 `expected_version` 追加完整只读快照；不会覆盖历史、迁移旧会话或回滚文件。归档可用 `POST /api/v1/cloud/agents/:id/unarchive` 恢复。

**v4.18.0 起从当前配置派生独立角色**：不要为了同时维护两个方向而手动抄字段。活动或已归档卡的「更多操作」→「复制智能体」会以当前配置预填独立副本（新 id、活动 v1）；API `POST /api/v1/cloud/agents/:id/duplicate` 可只传可选 `name`，其他覆盖字段被忽略。副本保留当前模型/推理强度/上下文、提示词、温度、工具、Skill 固定绑定、MCP、元数据、多智能体与外观，但**不携带旧版本、旧会话、消息或附件**，此后可独立保存 v2…、归档与恢复；源版本和旧会话不变。名称去空白 1–256，省略时在源名后加「 · 副本」并截断到总长上限；未知/受限模型或失效绑定会失败不留半成品。详见 [Agents §7.8](../reference/api-agents.md) 与[复制架构](../architecture/agent-duplication.md)。

要保证某次长任务可复现，创建 Session 时指定 `{id, version}`：

```bash
curl -sS -X POST "$BASE/api/v1/cloud/sessions" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"agent": {"id": "agt_example", "version": 2}, "name": "按 v2 配置做只读审查"}'
```

不传 `version` 时运行时快照当时的最新版本。指定不存在的版本会返回 404；用已归档 Agent 创建 Session 会被 409 `不能使用已归档的 Agent 创建 Session。` 拒绝。会话里的 `agent` 是对快照的嵌套展示；释放或归档 Agent 前先确认没有可复用的固定版本会话需要创建。

## 9. 失败与静默行为清单

| 现象 | 状态/表现 | 处理 |
|---|---|---|
| 模型键名不在目录 | 400 `未知模型：<key>…` | 重新 GET 模型，别从旧文档抄 |
| 模型 `policy_restricted` | 400，`code: "model_not_available"` | 换 `availability: "available"` 的模型；看 `availability_detail` |
| `metadata` 传 `null` 或数组 | 400 校验失败 | 至少传 `{}` |
| `system` 超过 100000 字符 | 400 校验失败 | 拆 Skill 或裁提示；不要改用 `system_prompt` 规避 |
| Skill 不存在 / 版本写法错 | 400，文案见第 5 节 | 用本工作区 Skill 的 ID 与数字版本（或省略） |
| 旧版本号更新 | 409 `Agent 版本冲突，请先获取最新版本。` | GET 后合并，不要盲目重放 |
| 更新已归档 Agent | 409 `已归档的 Agent 不能更新。` | 归档不可作可逆开关；新建对象 |
| 用已归档 Agent 建会话 | 409 `不能使用已归档的 Agent 创建 Session。` | 创建或解绑新 Agent；检查版本参数 |
| `tools` 全为未知名字 | 无报错，回退默认八项核心工具（v4.65 起；历史版本为六项） | 查看回显的 `enabled_tools`；不要用空名单表达禁用 |
| `mcp_servers`/`multiagent` 没生效 | 无报错但不执行 | 这是存储兼容字段，当前不能依赖 |

## 10. 上线前检查表

- [ ] 模型来自 `GET /api/v1/cloud/models` 的 `available` 且 `tools == true`，需要图片时确认 `modalities.input`；
- [ ] `tools` 写的是真正想开的三个或六个名字，并在回显里确认（空数组≠关闭工具）；
- [ ] `system` 包含停止条件与失败行为，不承载密钥；重要规则若要求强制，用工具白名单与沙箱隔离兜底；
- [ ] Skill 用具体数字版本做可复现绑定；接受 `latest` 就意味着接受每轮升级；
- [ ] 记忆绑定放在 Session 侧；估算“每轮全量注入”的体积；
- [ ] 用 `version` 做并发控制，理解版本快照会保留旧提示词；只做更新与归档，不指望删除 Agent；
- [ ] 不在 `system` 或 `metadata` 写 API Key、Cookie 或生产数据；用测试工作区与小任务验证。

相关阅读：[用户指南](user-guide.md) 的工具/技能概览、[任务教程](task-walkthrough.md)、[Agent 字段参考](../reference/api-agents.md) 与 [Skill 参考](../reference/api-skills.md)。
