# Agents 参考

> 基线 v4.2.0；v4.16.0 版本恢复 §7.6；v4.17.0 可逆归档 §7.7；v4.18.0 复制 §7.8；v4.38.0 答复模式 §7.9 · v4.65.0 原生联网工具入默认八项 · 2026-12-23 · 本页说明 Cloud API 中 Agent 的创建、查询、更新、归档、版本快照、模型/工具/技能绑定，以及哪些配置会真正进入运行时。相关：[文档中心](../README.md) · [API 门户](./api.md) · [通用约定](./api-conventions.md) · [模型目录与选择](#4-模型选择与模型目录) · [Sessions](./api-sessions.md) · [Agent 编写指南](../guide/agent-authoring.md)。

Agent 是一份可复用的工作区级配置：名称、系统提示词、模型与可选 effort/context window、工具配置、技能绑定、元数据等。它本身不会主动运行；只有在创建 Session 时冻结一份快照，由该 Session 的 turn 执行。路由实现见 `server/src/routes/cloud/agents.ts`，序列化见 `server/src/serialize.ts`，模型解析见 `server/src/services/agent-service.ts`。示例中的 ID、名称与说明均为占位。

## 1. 最小可用流程

```bash
BASE=http://127.0.0.1:4310
API_KEY="<控制台创建的 API Key>"
# 1) 确认可用模型（只读，不需要先建 Agent）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/models"
# 2) 创建 Agent（返回 200，不是 201）
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"代码审查助手","model":"<上一步的模型 id>","system":"你是代码审查助手，先阅读再修改。","description":"示例 Agent"}' \
  "$BASE/api/v1/cloud/agents"
# 3) 列出 Agent（分页默认 20，不含已归档）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents?limit=20&page=0"
# 4) 读取单个 Agent
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents/$AGENT_ID"
```

`$AGENT_ID` 从创建响应或列表响应中获取，形如 `agent_…`。下文所有示例都假设 `BASE`、`API_KEY`、`AGENT_ID` 已设置；示例响应中的 ID、时间、`_ui` 展示值只是示意，实际由服务端生成。使用 Cookie 时把 `-H "Authorization: Bearer $API_KEY"` 换成 `-b yc.cookies` 即可。

## 2. 资源对象与字段

### 2.1 `agent` 公开对象（`publicAgent`）

创建、读取、更新、归档以及列表中的单个 Agent 都使用以下形态。所有列出的键都会出现（除非另有说明），缺省值由序列化层补齐：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `agent_` + 24 位十六进制，工作区内唯一标识 |
| `type` | string | 固定 `"agent"` |
| `name` | string | 1–256 字符，必填 |
| `description` | string | 描述；创建时为非字符串则存为空串；更新时若提供须 0–2000 字符。未提供默认 `""` |
| `model` | string | 模型 key（见 §4） |
| `system` | string | 系统提示词（存于 `system_prompt` 列）；未设默认 `""`；长度上限 100,000 字符 |
| `tools` | array | 存储的工具配置；若为空数组，读取时返回默认工具集（见 §3）；非空数组原样返回 |
| `mcp_servers` | array | 仅存储，默认 `[]`；当前不接入模型调用（见 §3.3） |
| `skills` | array | 规范化后的技能绑定 `[{type:"custom", skill_id, version?}]`，默认 `[]`；见 §5 |
| `metadata` | object | 调用方元数据，默认 `{}`；创建时必须是对象，更新时不校验类型 |
| `multiagent` | any | 仅存储；默认 `null`，提供非 `null` 值则原样 JSON 化保存，当前无执行语义 |
| `version` | integer | 创建为 `1`；每次更新成功后加 1；归档不变 |
| `archived_at` | string \| null | 归档时间（ISO 8601），未归档为 `null` |
| `created_at` / `updated_at` | string | ISO 8601 UTC 时间；更新、归档会刷新 `updated_at` |
| `effort` | string \| null | 推理强度等模型参数，默认 `null`；创建/换模型时取自 `modelSpec`，之后可通过更新直接设置（不校验） |
| `context_window` | integer \| null | 自定义上下文窗口；未设时回退为模型目录的 `context_window`，都没有才为 `null` |
| `_ui` | object | 控制台展示辅助字段，不建议程序依赖，见 §2.2 |

权限与范围：每个 Agent 属于创建时认证身份所在的当前工作区；查询、更新、归档都带 `workspace_id = 当前工作区`，其它工作区的 Agent 一律按 `404` `Agent 不存在。` 处理。

### 2.2 `_ui` 展示辅助

`_ui` 由服务端按当前模型目录与 Agent 配置补全，可能在控制台迭代中变化：

| `_ui` 字段 | 说明 |
|---|---|
| `color` / `icon` | 控制台显示颜色与图标名，默认 `emerald` / `bot`；更新时 `String(...).slice(0,30)` |
| `temperature` | 创建时固定写入 `0.7`；旧数据缺省时读取为 `0.7`（当前接口没有设置入口） |
| `model_name`、`provider`、`provider_name`、`availability` | 由模型目录按 `model` 查出的展示名与姿态；模型不在目录时回退 `model_name` 为模型 key，其余为空串/`unknown` |

公开对象不包含 `workspace_id`、`system_prompt` 等内部列名；字段名以本表与 §2.1 的公开名为准。

### 2.3 工具集读取形态（`agentToolset`）

- 存入的 `tools` 解码后若是**非空数组**，读出的 `tools` 就是该数组原样；
- 若存入为空或缺失，读出的 `tools` 是默认值：

```json
[{"type":"agent_toolset_20260401","enabled_tools":["Bash","Read","Write","Edit","Glob","Grep","WebSearch","WebFetch"]}]
```

因此“创建时省略 `tools` 或传 `[]`，读取得到一段默认工具集描述”是正常行为。

## 3. 工具、技能与运行时语义

### 3.1 实际可执行的工具

运行在每会话 Docker 沙箱中的 Runtime 认识八个核心工具，另有一个按需激活的 `Skill` 工具。`WebSearch` 与 `WebFetch` 为 v4.65.0 新增，仍须真实运行在启用模型工具的 Agent，以及允许联网的 Environment；仅在 `direct`、本回合 `recap` 或自动收尾时无工具：

| 工具 | 运行位置与作用 | 主要参数（模型可见的 schema） |
|---|---|---|
| `Bash` | 在隔离沙箱的 `/data` 工作目录执行命令 | `command`（必填 string）、`timeout`（number，秒，最大 300）、`description`（string） |
| `Read` | 读取 `/data` 内文本文件 | `file_path`（必填）、`offset`（起始行，从 1 开始）、`limit`（行数） |
| `Write` | 写入或覆盖 `/data` 文件，必要时建目录 | `file_path`、`content`（均必填） |
| `Edit` | 精确替换文本，`old_string` 默认须唯一 | `file_path`、`old_string`、`new_string`、`replace_all`（bool） |
| `Glob` | 用 `**`、`*`、`?` 查找文件 | `pattern`（必填）、`path`（可选限定子目录） |
| `Grep` | 用 JavaScript 正则搜索，返回 `文件:行号:内容` | `pattern`（必填）、`path`、`glob`、`case_insensitive`（bool） |
| `WebSearch` | 公开 DuckDuckGo HTML 尽力检索，返回有界标题／URL／摘要并声明外部资料不可信；不存密钥或历史 | `query`（必填，≤300 码点）、`count`（1–10 整数，默认 5） |
| `WebFetch` | 只读公网无凭据页面／文本；DNS 核验与钉扎、逐跳验证重定向、15秒、原始／解压 2 MiB，不执行脚本 | `url`（必填公开 HTTP(S)）、`offset`（0–1000000 默认0）、`max_chars`（1000–20000 默认8000） |
| `Skill` | 仅当本 Agent 在本轮解析出至少一个可用绑定时出现；按 frontmatter `name` 激活绑定技能并返回正文 | `name`（必填） |

`enabledToolNames(agent)` 的规则（`server/src/runner.ts`）：

1. 解析存储的 `tools` JSON（Fail 时为空数组）。
2. 对数组中的每一项取工具名：字符串项直接当作名字；带 `enabled_tools` 数组的对象展开该数组；带 `name` 的对象取 `name`。
3. 去重后只保留 `Bash`、`Read`、`Write`、`Edit`、`Glob`、`Grep`、`WebSearch`、`WebFetch`；
4. 过滤后为空集时，回退为全部八个核心工具。

所以下面这些写法可用来收窄工具（必须至少含一个核心工具名才不会被回退为全部）：

```json
{"name":"只读审查","model":"<模型 id>","tools":["Read","Grep","Glob"]}
{"type":"agent_toolset_20260401","enabled_tools":["Read","Grep"]}
{"name":"只读审查-对象形式","model":"<模型 id>","tools":[{"name":"Read"},{"name":"Grep"}]}
```

需要提醒：`tools` 只检查“若提供必须是数组”，数组元素可以是任意 JSON；`enabled_tools: []` 或只含未知名字的配置会在运行时被过滤为空，随后**回退为全部八个核心工具**，并不会得到“无工具”的 Agent。若目标是限制工具，请明确只写想启用的核心工具名。v4.65.0 把默认读取值与空集回退扩为八项，但**不改写旧 Agent 已保存的六项与冻结版本**；要为旧 Agent 启用原生联网，编辑工具开关并保存新版本，见[原生工具参考](./api-native-web-tools.md)。

### 3.2 哪些 Agent 字段会被执行，哪些只存储

| 字段 | 当前是否影响运行时 | 说明 |
|---|---|---|
| `system` | 是 | 进入系统提示词；为空时使用默认提示“你是一名云端 AI 工程师。” |
| `model`、`effort`、`context_window` | 部分 | 进入该 Agent 的模型选择与上下文信息；`effort` 由上层按模型能力传递，但不做白名单校验；`context_window` 仅用于展示/生效窗口，不校验数值范围 |
| `tools` 中的核心工具名 | 是 | 按 §3.1 过滤，决定模型可见的工具定义 |
| `skills` 绑定 | 是（解析后） | 仅启用中的 `custom` 技能；每轮开始时按冻结快照解析；未绑定/停用/跨租户不加载；解析出绑定时加入 `Skill` 工具，并在系统提示里列出可用技能 |
| `tools` 中非八个核心名、自定义对象 | 否 | 不会执行。模型若仍尝试调用，Runtime 返回工具错误“不支持的客户端工具或当前 Agent 未启用：<name>” |
| `mcp_servers` | 否 | 仅保存/读出；当前没有 MCP 客户端连接或工具注入实现 |
| `multiagent` | 否 | 仅保存/读出；当前没有多 Agent 编排执行 |
| `metadata` | 否 | 调用方自行使用的附加数据 |
| `_ui.color`、`_ui.icon` | 否 | 控制台显示用途 |

会话执行时不会读取 Agent 之后的变更：创建 Session 时冻结 Agent 快照（或指定历史版本快照），该 Session 的模型、系统提示、工具、技能绑定都来自冻结快照。要改变正在使用的 Agent，需要更新 Agent 并新建 Session，见 §6。

### 3.3 `mcp_servers` 与其他边界

- `mcp_servers` 在创建时若未提供保存为 `[]`；更新时只要字段出现就用 `JSON.stringify(b.mcp_servers)` 保存，没有类型校验。读取时是解码后的值或 `[]`。
- 当前源码中没有 MCP 客户端、没有把 `mcp_servers` 转成工具定义，也没有多 Agent 调度器；即使存了这些字段，它们也不会增加可调用工具。
- 沙箱网络为 `disabled` 的 Environment 无法运行 turn（模型请求经容器访问宿主 Model Gateway），见 [Sessions](./api-sessions.md) 与 [Environments](./api-environments.md)。

## 4. 模型选择与模型目录

### 4.1 模型目录接口

`GET /api/v1/cloud/models` 不需要请求体，也不接受有用过滤参数。返回 `{data:[…], has_more:false}`，没有分页（当前目录为内置快照合并，条目数由服务端目录决定）。每个条目字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 模型 key，创建/更新 Agent 时填入 `model` |
| `type` | string | 固定 `"model"` |
| `display_name`、`description`、`provider_name`、`family` | string | 展示与分类信息；`description`/`family` 默认空串 |
| `source` | string | 模型来源/供应商标识 |
| `is_enabled` | boolean | 等价于 `availability === "available"` |
| `availability` | string | 如 `available`、`policy_restricted` 等；`is_enabled` 只是它的投影 |
| `availability_detail` | string \| null | 不可用时的原因说明（可空） |
| `is_new`、`reasoning`、`tools`、`pricing_estimated` | boolean | 是否推荐新模型、是否推理模型、是否声明支持工具、价格是否为估算 |
| `is_vl` | boolean | 是否支持图片输入：`modalities.input` 含 `image` 或以 `image/` 开头 |
| `modalities` | object | 能力模态，例如 `{input:[…], output:[…]}` |
| `efforts` | string[] | 支持的 effort 取值列表（可空） |
| `default_effort` | string \| null | `efforts[0]` 或 `null` |
| `max_input_tokens`、`default_context_window`、`context_window` | number | 上下文窗口相关数值；窗口未知时为 `0`（`context_window` 字段直接取目录值） |
| `available_context_windows` | number[] | 有窗口时为 `[context_window]`，否则 `[]` |
| `max_output` | number | 最大输出 token 数 |
| `input_audio`、`price_factor` | — | 当前固定 `false` / `1` |
| `pricing` | object \| null | 价格信息（可为 `null`） |

```bash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/models"
```

```json
{
  "data": [
    {
      "id": "<模型 key，例如 provider:model-name>",
      "type": "model",
      "display_name": "示例模型",
      "source": "<provider>",
      "is_enabled": true,
      "availability": "available",
      "availability_detail": null,
      "is_vl": false,
      "efforts": ["low", "medium", "high"],
      "default_effort": "low",
      "context_window": 128000,
      "max_output": 8192
    }
  ],
  "has_more": false
}
```

只有 `availability === "available"` 的条目适合被选为聊天 Agent 的 `model`；`is_enabled:false` 的条目仍会出现在目录里以便解释不可用原因。目录的完整刷新由控制台 `POST /api/console/models/refresh` 触发，它会尝试在线获取并缓存；失败时回退到已有快照。

### 4.2 传给 Agent 的 `model` 形态

创建 Agent 时 `model` 必填，创建和更新都经 `modelSpec(input)` 解析，支持两种形态：

```json
{ "model": "<模型 key>" }
```

```json
{ "model": { "id": "<模型 key>", "effort": "high", "context_window": 64000 } }
```

规则与报错（HTTP 400，`invalid_request_error`）：

| 输入情形 | 结果 |
|---|---|
| 创建时 `model` 缺失或为假值 | `400`，消息 `缺少必填字段 model。` |
| 输入不是字符串也不是对象，对象缺少字符串 `id` | `modelSpec` 抛 `400`：`model 必须是模型 ID 或包含 id 的模型对象。` |
| 模型 key 不在当前目录 | `400`：`未知模型：<key>。请从 /api/v1/cloud/models 中选择。` |
| 模型 `availability === "policy_restricted"` | `400`，`type: "invalid_request_error"`，`code: "model_not_available"`；消息取该模型 `availability_detail`，否则 `该模型已被策略限制。`。策略受限模型不能通过换 effort 或绕过目录来选用 |
| `effort` 提供且为真值 | 保存为 `String(effort)`；当前没有对取值做白名单校验 |
| `effort` 省略/为空 | 保存为 `null`（不会自动填 `default_effort`） |
| 对象形态的 `context_window` 为真值 | `Math.trunc(Number(cw)) || null`，即取整，非数字或 0 变 `null`；不校验范围 |
| `context_window` 省略/为空值 | `null`；读取 Agent 时 `context_window` 回退到模型目录的窗口，仍无则为 `null` |

模型对象的**其它字段会被忽略**，不会写入 Agent。传纯字符串时 `effort` 与 `context_window` 初始都为 `null`。

### 4.3 更换模型与直接调整 effort/context window

- 更新时提供 `model`（字符串或对象）会重新走 `modelSpec`，并把 `model`、`effort`、`context_window` 三个字段**一起替换**为本次解析结果。也就是说只传新 `model` 字符串会清空之前的自定义 `effort`/`context_window`。
- 更新时**不传 `model`** 可以单独设置 `effort` 与 `context_window`：`effort` 经 `b.effort || null`（不校验），`context_window` 经 `b.context_window ? Math.trunc(Number(b.context_window)) || null : null`。这些值不会与 `efforts` 列表或窗口上限交叉校验。
- 创建与更新都不会把模型选择传给模型请求之前做二次可用性检查；模型政策变化、被移除等情况最终在 Session 运行期的 `session.error` 中体现，见 [事件与流式](./api-events-and-streaming.md)。若运行期返回 `policy_restricted`，服务端会把该模型标记为不可用。

## 5. 技能绑定（`skills`）

### 5.1 输入形态与规范化

创建或更新时 `skills` 若出现，必须经过 `normalizeSkillBindings(workspaceId, input)`；省略时创建存 `[]`、更新保持原值。可接受：

```json
[{"type":"custom","skill_id":"skill_0123456789abcdef01234567"}]
[{"type":"custom","skill_id":"skill_0123456789abcdef01234567","version":"2"}]
["skill_0123456789abcdef01234567"]
```

旧字符串形式会被归一化为 `{type:"custom",skill_id:<id>}`，但返回对象始终显式带 `type:"custom"`。约束与错误（均为 `400 invalid_request_error`，无 `code`）：

| 情形 | 错误消息 |
|---|---|
| `skills` 不是数组 | `skills 必须是数组。` |
| 项不是字符串/对象（或为数组、`null`） | `skills 的每一项必须是绑定对象。` |
| `type !== "custom"`（例如旧 `builtin` 或任意其它值） | `不支持的技能类型：仅支持 custom。` |
| `skill_id` 缺失、非字符串或空串 | `skills[].skill_id 必填。` |
| `skill_id` 不在当前工作区的 `skills` 表 | `绑定的 Skill 不存在：<skill_id>` |
| `version` 存在且不是 `null`/`"latest"`，却不是纯数字字符串 | `skills[].version 必须为数字字符串、latest 或省略。` |
| 指定了数字版本，但该技能没有此版本 | `绑定的 Skill 版本不存在：<skill_id>@<version>` |

- `version` 为 `undefined`、`null`、`"latest"` 或省略时都表示“跟随最新”；规范化结果**省略** `version` 键（不保存字面 `"latest"`），实际版本在每个 turn 开始时按快照解析。
- 去重键是 `skill_id@<version 或 latest>`，重复项保留首次出现。同一个技能可以同时绑定一个固定版本和一个 latest 引用（键不同）。
- 版本号是十进制数字字符串（技能版本由服务端生成，见 [Skills](./api-skills.md)）；这里不做“版本号存在但已删”之外的额外校验。
- 创建 Agent 与更新 Agent 的 `skills` 错误都会直接返回；创建时若前面的 `skills` 校验失败，不会插入 Agent。

### 5.2 运行期解析

- 解析发生在 Session 的每个 turn 开始（依据冻结快照里的绑定与当前工作区技能状态）。只有 `type === "custom"`、技能属于会话工作区且 `enabled = 1` 的绑定才会进入本轮；其余被静默跳过。
- 绑定省略 `version`（latest）时取技能当前 `latest_version`；指定版本时固定为该版本内容。如果 latest 技能被停用或没有版本，则本轮没有该技能。
- 解析出至少一个技能时，系统提示会列出可用技能的 `name`、版本与 `description`，并加入 `Skill` 工具；模型要真正读取正文，需在工具调用中传 `name` 激活。激活仅在当前 turn 内有效，未激活的技能文件不会被安装到可读路径。
- 删除技能/版本或停用后，新 turn 的解析会失败/跳过；已有 Session 的快照本身仍保留绑定，不会因此删除 Agent 或会话。详见 [Skills](./api-skills.md) 与 [Agent 编写指南](../guide/agent-authoring.md)。

## 6. 快照与版本

### 6.1 版本何时产生

- 创建成功时 `version = 1`，同时 `persistAgentSnapshot` 把**解码为 JSON 原生结构的完整 Agent 行**写入 `agent_versions`（`id` 形如 `agv_…`，含 `agent_id`、`version`、`snapshot`、`created_at`）。同一 `(agent_id, version)` 已存在时不会重复插入。
- 每次更新成功后无条件 `version = 旧版本 + 1`（即使请求只为了更新一个字段或只带 `version`），并写入新版本快照。
- 归档只设置 `archived_at` 与 `updated_at`，**不改变 `version`**，也不产生版本行；归档不可通过 API 撤销。
- `GET /agents/:id/versions` 返回所有保留的版本快照，按 `version` 降序；没有分页参数，也没有删除版本接口。

### 6.2 会话如何固定快照

`POST /api/v1/cloud/sessions` 的 `agent` 可传 Agent ID 字符串，或对象 `{ "id": "agent_…", "version": 2 }`：

- 只传 ID：冻结当前 Agent 行，`agent_version` 记当前版本；之后更新 Agent 不影响该 Session。
- 指定 `version`：从 `agent_versions` 读取对应快照并冻结；版本不存在返回 `404` `Agent 版本不存在。`；指定版本时仍要求 Agent 存在且未归档。
- 归档 Agent 后不能再创建新的 Session（`409` `不能使用已归档的 Agent 创建 Session。`）；已经创建且使用旧快照的 Session 不受影响。

```bash
# 读取版本历史（按版本降序）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents/$AGENT_ID/versions"
# 用指定版本创建会话（只取该版本冻结快照）
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"agent":{"id":"'"$AGENT_ID"'","version":2},"title":"固定版本会话"}' \
  "$BASE/api/v1/cloud/sessions"
```

版本列表响应：

```json
{
  "data": [
    {
      "id": "agv_0123456789abcdef01234567",
      "type": "agent_version",
      "agent_id": "agent_0123456789abcdef01234567",
      "version": 2,
      "created_at": "2026-12-20T08:00:00.000Z",
      "agent": { "id": "agent_0123456789abcdef01234567", "name": "示例 Agent", "model": "<模型 key>" }
    }
  ],
  "has_more": false
}
```

`agent` 是快照解码后的 JSON 原生结构（包含数据库列名的字段集合），不是 `publicAgent` 的展示形态；`snapshot` 为空时 `agent` 为 `null`。该端点没有 `first_id`/`last_id`/`next_page`/`total`，不要按列表分页解析。

## 7. 路由参考

所有路径前缀为 `/api/v1/cloud`，全部需要认证（Bearer Key、`x-api-key` 或登录 Cookie）。

### 7.1 `GET /agents` 列出 Agent

查询参数：

| 参数 | 说明 |
|---|---|
| `limit` | 1–100，默认 20；非整数/越界 `400` `limit 必须是 1–100 的整数。` |
| `page` | 数值 offset，>=0 整数，默认 0；非法 `400` `无效的 page 游标。`（不是页码） |
| `include_archived` | 仅当值严格等于字符串 `true` 时包含已归档 Agent；缺省或其它值只列未归档 |
| `search` | 非空时按 `name` 或 `description` 子串（`LIKE`，转义 `%`、`_`、`!`）匹配，或 `id` 精确匹配；空串等于不过滤 |

排序固定为 `updated_at DESC, rowid DESC`。返回 `paged` 形态：`{data:[publicAgent], first_id, last_id, has_more, next_page, total}`。

```bash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents?include_archived=true&search=%E5%AE%A1%E6%9F%A5&limit=20&page=0"
```

### 7.2 `POST /agents` 创建 Agent

请求体（JSON）：

| 字段 | 必填 | 规则与默认 |
|---|---|---|
| `name` | 是 | 字符串 1–256 字符，`strField` 校验；否则 `400` `name 必须是字符串。` 或长度消息 |
| `model` | 是 | 模型 key 或模型对象，见 §4.2；缺失 `400 缺少必填字段 model。` |
| `system` | 否 | 若出现且不为 `null`，须为 0–100000 字符字符串；`null` 不触发类型检查但 `String(null)` 会存为 `"null"`（不建议） |
| `system_prompt` | 否 | 创建时的兼容别名，仅在 `system` 未出现时作为系统提示存入（无类型校验）；推荐只用 `system` |
| `tools` | 否 | 若出现必须是数组（空数组合法），否则 `400 tools 必须是数组。`；元素内容不校验 |
| `skills` | 否 | 若出现必须通过 §5.1 规范化；省略时为 `[]` |
| `mcp_servers` | 否 | 若提供则 `JSON.stringify(b.mcp_servers || [])` 保存；省略为 `[]` |
| `metadata` | 否 | 若出现必须是普通对象（非 `null`、非数组），否则 `400 metadata 必须是对象。`；省略为 `{}` |
| `multiagent` | 否 | 省略存 `null`；提供则 `JSON.stringify`，不校验 |
| `description` | 否 | 仅当为字符串时保存，否则存空串；创建时无长度上限校验；省略为 `""` |
| `color` / `icon` | 否 | 默认 `emerald` / `bot`；存 `b.color || …` 的值，创建时不做长度裁剪 |

固定值：`version=1`、`temperature=0.7`、`archived_at=null`。`effort`/`context_window` 仅来自 `model` 解析，创建请求里的顶层 `effort`/`context_window` 字段会被忽略。

成功返回 `200`（不是 `201`）与 `publicAgent`，并在同一请求中写入版本快照与 `agent.created` Webhook 事件。示例：

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"代码审查助手","model":{"id":"<模型 key>","effort":"high","context_window":64000},"system":"你是代码审查助手。","description":"示例","tools":["Read","Grep","Glob"],"metadata":{"team":"platform"}}' \
  "$BASE/api/v1/cloud/agents"
```

```json
{
  "id": "agent_0123456789abcdef01234567",
  "type": "agent",
  "name": "代码审查助手",
  "description": "示例",
  "model": "<模型 key>",
  "system": "你是代码审查助手。",
  "tools": ["Read", "Grep", "Glob"],
  "mcp_servers": [],
  "skills": [],
  "metadata": {"team": "platform"},
  "multiagent": null,
  "version": 1,
  "archived_at": null,
  "created_at": "2026-12-20T08:00:00.000Z",
  "updated_at": "2026-12-20T08:00:00.000Z",
  "effort": "high",
  "context_window": 64000,
  "_ui": {"color": "emerald", "icon": "bot", "temperature": 0.7, "model_name": "示例模型", "provider": "<provider>", "provider_name": "<provider 展示名>", "availability": "available"}
}
```

该示例响应中的 `_ui` 与时间均为示意；真实值以模型目录与服务器时间为准。

### 7.3 `GET /agents/:id` 读取 Agent

不存在、已软删或属于其它工作区返回 `404` `Agent 不存在。`；已归档仍可读取，`archived_at` 非空。成功返回 `publicAgent`。

```bash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents/$AGENT_ID"
```

### 7.4 `POST /agents/:id` 更新 Agent

更新使用 `POST`（没有 `PATCH`）。请求体只需给出想修改的字段，未出现字段保持原值；空对象也会成功并推进版本。字段规则：

| 字段 | 提供时的规则 |
|---|---|
| `version` | 若提供，且 `Number(version) !== Number(当前version)`，返回 `409` `Agent 版本冲突，请先获取最新版本。`（`Number` 相等即可，如 `"2"` 与 `2`；不提供则跳过乐观锁） |
| `name` | 字符串 1–256，`400` 同创建 |
| `description` | 字符串 0–2000（与创建不同，更新时做长度校验） |
| `system` | 字符串 0–100000，写入 `system` 列；`system` 与 `system_prompt` 同时出现时，后者覆盖前者 |
| `system_prompt` | 字符串 0–100000，兼容别名，写入同一存储字段 |
| `model` | 模型 key/对象，经 `modelSpec`；同时重置 `effort` 与 `context_window` |
| `effort` | 直接取 `b.effort || null`，不校验；在 `model` 之后处理，若同时提供 `model` 与 `effort`，以 `effort` 为准 |
| `context_window` | `b.context_window ? Math.trunc(Number(b.context_window)) || null : null`，不校验范围；在 `model` 之后处理，同时提供时以它为最终值 |
| `tools` | 若提供必须是数组，否则 `400 tools 必须是数组。`；整组替换 |
| `skills` | 若提供必须通过 §5.1 规范化；整组替换 |
| `mcp_servers` | 若提供直接 `JSON.stringify`，不校验；整组替换 |
| `metadata` | 若提供直接 `JSON.stringify`，不校验；整组替换 |
| `multiagent` | 若提供：`null` 存 `null`，否则 `JSON.stringify`，不校验 |
| `color` / `icon` | 若提供 `String(值).slice(0,30)` |
| `temperature`、`workspace_id`、`created_at`、`archived_at` 等其它字段 | 忽略；创建时的 `system_prompt` 兼容别名仍有效，但没有反向别名 |

成功后 `version` **总是**变成 `旧 version + 1`，`updated_at` 刷新，写入新版本快照并发出 `agent.updated` Webhook，返回最新 `publicAgent`。若 Agent 已归档，任何更新都返回 `409 conflict_error` `已归档的 Agent 不能更新。`，不会先检查版本。

```bash
# 携带当前版本做乐观锁更新：换系统提示并收窄工具
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"version":1,"system":"你是只读审查助手。","tools":["Read","Grep"]}' \
  "$BASE/api/v1/cloud/agents/$AGENT_ID"
# 冲突示例（旧版本）
# HTTP 409：{"type":"error","error":{"type":"conflict_error","message":"Agent 版本冲突，请先获取最新版本。"}}
# 合法但容易误用的更新：只换模型字符串会清空 effort/context_window
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"version":2,"model":"<另一模型 key>"}' "$BASE/api/v1/cloud/agents/$AGENT_ID"
```

### 7.5 `POST /agents/:id/archive` 归档 Agent

不存在/跨工作区返回 `404 Agent 不存在。`。未归档时设置 `archived_at`、刷新 `updated_at`，`version` 不变，写 `agent.archived` Webhook 并返回 `publicAgent`。已归档时重复调用是幂等的：返回当前对象，不改时间、不再发事件、不报错。

归档不会删除 Agent 或其版本快照；归档后：`GET /agents/:id` 仍可读；列表默认不显示（`include_archived=true` 可见）；更新返回 `409`；不能再用于创建新 Session。版本历史仍可查询；v4.17.0 起可调用 §7.7 `POST /agents/:id/unarchive` 解除归档，原配置、版本与已有会话不丢。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents/$AGENT_ID/archive"
```

### 7.6 `POST /agents/:id/versions/:version/restore` 恢复历史版本为新版本（v4.16.0）

路径 `version` 必须是 10 进制正整数（`^[1-9]\d*$` 且安全整数），否则 `400 invalid_agent_version`。JSON 体仅需 `expected_version`：必须是 ≥1 的整数并与 Agent 当前 `version` 相等，缺失/类型错误/非正/小数 `400 expected_version_required`，陈旧值 `409 agent_version_conflict`。先按工作区解析 Agent（未知/跨租户统一 `404 not_found_error`），归档 `409 agent_archived`；不存在的源版本 `404 agent_version_not_found`，源快照非对象、空名称、无模型或 JSON 损坏 `409 agent_version_invalid`，模型未知或策略受限 `400 model_not_available`。

成功后返回 `200 publicAgent(next)`，`version` 为当前版本加一、写入完整只读新快照，原快照与固定旧版本的既有会话不变；事件 `agent.updated` 沿用既有 Webhook。恢复字段为 `name,description,model,system_prompt,temperature,color,icon,skills,tools,mcp_servers,metadata,multiagent,effort,context_window`，不恢复 `id/workspace_id/created_at/archived_at/version`。GUI 先显示可滚动只读差异并支持确认；相同配置禁用，未保存编辑先保存或还原。不提供版本删除、会话/聊天/文件回滚或模型调用保证；并发两请求只有一次追加成功。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"expected_version":3}' \
  "$BASE/api/v1/cloud/agents/$AGENT_ID/versions/1/restore"
```

完整设计与真实隔离验收见 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md)。

### 7.7 `POST /agents/:id/unarchive` 恢复已归档 Agent（v4.17.0）

路径 `$BASE/api/v1/cloud/agents/<id>/unarchive`，无请求体。只按当前工作区查找（`existsOr404`）；不存在、跨租户或已软删除统一 `404 not_found_error`，不会泄露名称或版本。

- 已归档的 Agent：清空 `archived_at`、刷新 `updated_at`；`version` 不增加、不追加版本快照，配置、技能绑定与旧版本原样保留。成功后发既有 `agent.updated` Webhook，不新增事件类型，返回 `200` 与最新 `publicAgent`。
- 已活跃的 Agent（含首次归档前状态）：幂等空操作，`200`，不刷新任何时间、不发事件。外部并发已恢复时以数据库条件更新结果为准。
- 恢复后回到活跃列表，可继续编辑（下一次保存才追加新版本），并可用于新建 Session；归档期间被拒的更新/版本恢复不会自动重放。
- 不改变既有已建 Session 固定的 Agent 快照、工作区归属或 API Key 权限；没有批量恢复、物理删除、文件回滚或备份还原。GUI 归档智能体卡和只读编辑器显示「恢复使用」，具体见[可逆归档架构](../architecture/reversible-archive.md)。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents/$AGENT_ID/unarchive"
```

### 7.8 `POST /agents/:id/duplicate` 从当前配置复制新 Agent（v4.18.0）

路径 `$BASE/api/v1/cloud/agents/<id>/duplicate`（归属当前工作区，可复制活动或已归档源；未知/跨租户/已软删统一 404 `not_found_error`，匿名 401）。JSON 体可选 `name` 字符串，**其他字段即使提供也被忽略**，不会覆盖模型、提示词或版本：

- 省略 `name`：默认名称 = 去首尾空白的源名（空白则「智能体」）截取到 256 减去后缀长度，再拼接 ` · 副本`，总长不超过 256；源名称本身很长时保留前缀并截断源部分，不丢后缀。
- 显式 `name`：必须字符串，去空白后长度 1–256；非字符串、空串、纯空白、过长等返回 `400 invalid_request_error`，`code: invalid_agent_name`。

服务端在一个事务中验证源当前模型仍存在且 `availability` 不是 `policy_restricted`（否则 400 `model_not_available`，未知模型提示原模型不在目录），并规范化当前 Skill 绑定（不存在/不可用绑定拒绝）。任一步失败不改变源、不创建新 Agent 或快照。成功创建新 id、活动状态、`version: 1`，复制源当前 v 的完整保存配置：`name`（指定或建议）、`description`、`model` 及 effort/context_window、`system_prompt`、`temperature`、`color`、`icon`、`skills`、`tools`、`mcp_servers`、`metadata`、`multiagent`；初始版本快照与这些配置一致。**不复制**源 id、版本历史、聊天记录、附件、运行内存或部署；源版本与固定旧版本的会话保持原样。成功后返回 `200 publicAgent(created)`，发既有 `agent.created` Webhook；没有新事件类型或表。

副本从 v1 开始，之后可独立更新（产生自己的 v2…）、归档、恢复或固定给新 Session。重名不阻止创建，也没有去重/配额/合并。控制台活动与归档卡更多菜单的「复制智能体」调用此接口，建议名完整选中；空名、失败保留弹窗，放弃修改前确认，关闭回焦行菜单。详见 [ADR-0042](../decisions/0042-agent-duplication.md)、[复制架构](../architecture/agent-duplication.md)。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"策略研究副本"}' "$BASE/api/v1/cloud/agents/$AGENT_ID/duplicate"
```

### 7.9 Agent 答复模式：既有 `metadata.response_mode`（v4.38.0 基础；历史口径）

> **当前口径（v4.46.0；三模式自 v4.45.0）：** 本节保留 v4.38.0 的两种默认模式与真实验收，后面两段“两张互斥卡／只认 consult”是该版本的历史边界。现在 Agent 默认与 Session 有效 `response_mode` 支持第三个值 **`direct`（纯对话）**：宿主和 Runtime 不提供任何工具、Skill 或 TodoWrite，只根据当前对话、真实附件与已有知识回答，一个逻辑步骤并正常 `end_turn`。Agent 编辑器已是三张互斥卡。Session 还可显式覆盖 `execute｜consult｜direct` 或清除覆盖继承 Agent 快照，规则见同目录的 [Session API](./api-sessions.md)；新增模式与草稿撤回见[纯对话与流撤回架构](../architecture/direct-mode-and-stream-retraction.md)与 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)。

本版没有新增名为 `response_mode` 的顶层字段、专用子资源或配置端点；模式保存在已有任意对象 `metadata` 的一个可选键内。创建、更新、读取、版本快照/恢复与复制均无需换接口，且仍保留其他 metadata 键（如模板来源）。`metadata` 整体仍须是对象；模式值本身不会在保存时拒绝未知字符串，运行时只认精确的 `"consult"`。

| `metadata.response_mode` | 含义 | 生效边界 |
|---|---|---|
| 缺省、其他字符串、其他类型 | `execute`，原「执行任务」行为 | 默认与历史配置兼容；未知值安全回退，不应写入非字符串期望值 |
| `"consult"` | 「咨询答复」：优先回答当前问题，必要时才用工具 | 只对之后用该 Agent 配置创建的会话；已存在会话的快照、运行中 turn 都不热改 |

咨询模式的实现契约：Runtime 不向模型提供 TodoWrite；把该 turn 的逻辑步骤上界设为 `min(maxSteps, 5)`（原本更小保留，至少 1，仍包括最后一个无工具收尾步）。系统提示要求先基于现有信息作答、只在确有价值时核验、合并调用且避免重复/无关操作；它不是工具白名单，该 Agent `tools` 中启用的八种执行工具仍可使用（含可选的两种原生联网工具），也不能保证模型每次判断都正确或一定更便宜。若最终答复被完整性校验拒收，同一步最多两次重试不推进逻辑步骤，但仍是真实模型调用、可令请求数与费用超过 5 步口径，带 usage 的失败尝试照常记账。`YANGCLOUD_MAX_STEPS` 仍是总上限配置，无新环境项。

编辑是普通更新（带当前 `version`，成功后产生下一版本）；例如创建或更新对象的 metadata 部分可以写 `{"metadata":{"response_mode":"consult"}}`，不要用局部 PATCH 语义想当然——更新是替换该 Agent 的配置，需保留不想丢的必填字段和 metadata 键。控制台保存会克隆已有 metadata 后仅设置该键；选择器为两张互斥卡。只改 Agent 不会自动切换现有会话的模式，要用更新后的 Agent 新建 Session；复制/恢复版本则按复制或恢复时得到的完整配置继续。不新增 agent Webhook 事件或错误码。

结构化说明与真实对照见[答复模式架构](../architecture/response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)；模型差距与边界见[验收报告](../verification/acceptance-report.md)。

## 8. 错误与校验汇总

| 状态 | `error.type` | 消息/`code` | 触发 |
|---|---|---|---|
| 400 | `invalid_request_error` | `缺少必填字段 model。` | 创建缺少 `model` |
| 400 | `invalid_request_error` | `name 必须是字符串。` / `name 长度必须在 1 到 256 之间。` | 名称为空、类型错误或过长 |
| 400 | `invalid_request_error` | `model 必须是模型 ID 或包含 id 的模型对象。` | `model` 形态不对 |
| 400 | `invalid_request_error` | `未知模型：<key>。请从 /api/v1/cloud/models 中选择。` | 模型不在目录 |
| 400 | `invalid_request_error` | `模型不可用消息`，`code: model_not_available` | 选了策略受限模型 |
| 400 | `invalid_request_error` | `tools 必须是数组。` / `metadata 必须是对象。` | 创建时类型错误 |
| 400 | `invalid_request_error` | `skills …` 系列消息，见 §5.1 | 技能绑定校验失败 |
| 400 | `invalid_request_error` | 通用 `… 长度必须在 … 之间。` | `description`（更新）/`system` 等长度越界 |
| 404 | `not_found_error` | `Agent 不存在。` | 不存在或不在当前工作区 |
| 404 | `not_found_error` | `Agent 版本不存在。` | 创建会话指定了不存在的版本 |
| 409 | `conflict_error` | `Agent 版本冲突，请先获取最新版本。` | 更新时 `version` 与当前不一致 |
| 409 | `conflict_error` | `已归档的 Agent 不能更新。` | 更新已归档 Agent |
| 409 | `conflict_error` | `不能使用已归档的 Agent 创建 Session。` | 会话创建用了已归档 Agent |
| 401 | `authentication_error` | 见 [通用约定](./api-conventions.md) | 未提供有效凭据 |

错误信封统一为 `{type:"error", request_id, error:{type, message, code?}}`，`code` 只在部分错误上出现。成功更新/归档的 HTTP 状态均为 `200`。

## 9. 集成建议与边界

- 保存 Agent 的 `id` 与 `version`；更新时带上 `version` 做乐观锁，冲突后重新 `GET` 再改。不要假设 `version` 只在内容改变时才增加。
- 列表 `include_archived` 只认字符串 `true`，分页 `page` 是 offset；需要全部 Agent 时循环 `next_page`，或使用足够大的 `limit`（最大 100）。
- 不要把“字段被接受”当成“模型能使用它”：只有八个核心工具与已启用的 `skills` 在运行时可用；`WebSearch`／`WebFetch` 只是 Runtime 原生工具，`mcp_servers`、`multiagent`、未知工具名都没有执行实现。
- 模型可用性最终以目录与运行期结果为准；`effort`、`context_window` 直接编辑不做范围/白名单校验，错误值可能到上游请求时才失败。
- 复制是快照当前配置生成新角色，不是备份或回滚：需要复现旧版本仍用历史版本或恢复为新版本；副本的后续演进与原 Agent 无关，且不携带旧会话或文件。
- 归档与更新会影响所有基于“当前 Agent”新建的 Session，但不会回溯修改已创建 Session 的冻结快照；需要复现历史行为时请用版本选择创建会话。
- 工具与技能的完整机制见 [事件与流式](./api-events-and-streaming.md) 与 [Skills](./api-skills.md)；尚未实现的能力范围见 [API 与运行边界](./api-boundaries.md)。
