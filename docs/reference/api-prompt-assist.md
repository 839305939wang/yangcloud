# 提示词辅助 API：`POST /api/console/agents/prompt-assist`

> v4.3.0 首版（2026-12-20）；**v4.21.0 修订写作范围**（2026-12-21）· 控制台认证的同源临时 SSE 写作接口。它不是 Agent 运行、会话创建或公开 Cloud API 的一部分。相关：[控制台 API](./console-api.md) · [Agent 编写指南](../guide/agent-authoring.md) · [ADR-0027](../decisions/0027-ai-prompt-writing.md) · [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md) · [提示词辅助架构](../architecture/prompt-assist.md) · [配置参考](./configuration.md)。

## 1. 用途与认证

根据当前编辑器的名称、描述、工具白名单与已绑定技能名称，起草新的系统提示词或改写已有提示词。服务端只将任务说明、现有提示词和这些元数据交给所选模型；不读会话、记忆、技能正文、文件，不调用任何工具。生成内容不落库；唯一写入是成功完成后的独立用量账本行。

- 路径：`POST /api/console/agents/prompt-assist`，与控制台共享登录 Cookie（或已有控制台 Bearer 能力）和同源写保护。
- 请求头：`Content-Type: application/json`；流式响应需要 `Accept: text/event-stream`。
- 成功调用前返回 `200` 与 SSE；参数/模型/认证等在发 SSE 头前被拒绝时返回普通 JSON 错误信封 `{type:'error',request_id,error:{type,message,code}}`，沿用控制台错误约定。
- `model` 必须是当前模型目录 `type=chat` 且 `availability=available` 的模型键；`policy_restricted`、不可用或非 chat 模型在调用上游前返回 400 `model_not_available`/`model_not_found`，不会改用其他模型。provider Key 留在宿主。

### 1.1 v4.21.0 写作范围（请求/响应不变）

- 写作模型只收到已启用工具的**名称**，不收到工具参数教程。指令要求输出角色、职责、工作流程、质量边界与交付；工具调用由会话运行时直接说明，确有任务风险时才角色级点名工具，不堆“能力现状”或“可用工具”。这是生成指引，不是输出过滤，不能保证所有模型每次都不出现工具名。
- 不得根据工具名单断言“默认无法联网”“没有搜索工具所以不能核实实时信息”。联网由会话选用的环境决定；外部事实任务应使用当前可用途径核实、区分事实/推断/未知，无法核实时说明限制，不编造引用或声称做过未做的检索。没有新增 WebSearch、网络开关或权限。
- `refine` 可清理现有草稿中过时的工具教程和断网声明，保留用户角色与任务目标；旧草稿留在预览，只有用户显式应用（非空时确认替换）到表单并保存才会改变 Agent。`create`/`refine` 的字段、长度上限、模型目录、SSE 事件、取消与计费均不变，见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)。

## 2. 请求体

```json
{
  "model": "opencode-go/deepseek-v4.1-flash",
  "mode": "create",
  "brief": "做一个面向运营团队的周报助手：核对指标变化与原因，给出下周行动建议。",
  "context": {
    "name": "周报助手",
    "description": "整理运营周报",
    "tools": ["Read", "Glob", "Grep"],
    "skills": ["周报格式"]
  }
}
```

示意模型键请以 `GET /api/v1/cloud/models` 或控制台模型页当前可用项为准；示例不是对所有环境可用的保证。

| 字段 | 规则 |
|---|---|
| `model` | 必填非空字符串，长度 ≤200（trim 后判断）。只接受模型目录中可用 chat。 |
| `mode` | `create` 从零起草；`refine` 基于 `draft` 改写。 |
| `brief` | `create` 必填，trim 后 2–2,000 字符；`refine` 可选 0–2,000 字符，空表示保留原意并做通用优化。 |
| `draft` | `refine` 必填非空，trim 后 ≤20,000 字符；`create` 时被忽略。它只是本次请求资料，不改写编辑器值。 |
| `context.name` | 可选，trim 后 ≤256 字符。 |
| `context.description` | 可选，trim 后 ≤2,000 字符。 |
| `context.tools` | 可选字符串数组；仅允许 `Bash`、`Read`、`Write`、`Edit`、`Glob`、`Grep`、`WebSearch`、`WebFetch`，重复项归一化；未知名整个请求 400。省略不表示允许所有工具，服务端提示为未选择工具；新模板与草稿编辑器的工具开关默认八项。 |
| `context.skills` | 可选字符串数组，最多 30 项；每项必须文本、trim 后 ≤120 字符，空项被忽略。仅传名称，不读取技能正文。 |

不合法 JSON/非对象输入按无效输入处理，缺字段/空字符串的策略见上表。超限或错误类型返回 400，错误消息指出字段与限制；客户端可修正后重试，但不要循环重试确定性 400。

## 3. SSE 响应

`200` 后响应为 `text/event-stream; charset=utf-8`，`Cache-Control: no-cache, no-transform`，`X-Accel-Buffering: no`。首先发注释 `: connected`；服务每 15 秒发 `: heartbeat`。每个帧以空行结束：

```text
event: delta
data: {"text":"你是一名"}

event: done
data: {"content":"完整的提示词正文","finish_reason":"stop","truncated":false,"model":{"key":"...","id":"...","name":"...","provider":"...","provider_name":"..."},"usage":{"input_tokens":475,"cached_input_tokens":0,"output_tokens":918,"reasoning_tokens":0,"credits":0.05,"cost_usd":0.00058,"latency_ms":9200},"category":"prompt_assist"}
```

- `delta`：`{text}` 增量，可能被切分为多个帧；只用于预览，最终以 `done.content` 为准（服务端可能去除了包裹整份回答的外层代码围栏）。
- `done`：成功且已写账本后发出一次。`content` 非空正文；`finish_reason` 为上游原因；当其为 `length`/`max_tokens`/`max_output_tokens`（忽略大小写）时 `truncated:true`，表示回答可能触达上限而未完整收束，调用方应提示用户检查后重新生成。`usage.credits` 是两位小数向下取整后的独立 credits，`cost_usd` 是原始 USD 成本（可能为 0），其余 token 数是非负整数归零结果。
- `error`：`{message,code,type}`；可能因超时 `prompt_assist_timeout`、上游/目录错误的安全消息或内部安全文案 `prompt_assist_internal_error`。SSE 已开始后失败不再改 HTTP 状态码，也不会发 `done` 或写成功账本。无 `id`、重放游标或历史补发；客户端取消/断开由服务端传播 AbortSignal。
- 成功调用内部最多输出 3,072 tokens（可配），没有工具调用；`delta`/`done` 均不持久化，也没有草稿读取 API。

## 4. 失败、计量与重试语义

| 情况 | 结果 |
|---|---|
|---|
| 未认证 | `401` JSON；浏览器客户端触发全局重新认证事件。 |
| 跨源写/校验失败 | 沿用同源 Origin 守卫 403 与错误信封，不发生模型调用或扣费。 |
| 输入或模型策略拒绝 | 在任何 SSE 头/上游调用前 400 JSON（模型可用性可查目录）；不会回退到别的模型。 |
| 生成成功 | 写一条 `usage_ledger`：`category='prompt_assist'`，`session_id/agent_id/turn_id` 为 null；随后发 `done`。不占任何会话预算。 |
| 超时或上游失败 | 发 SSE `error` 并结束；不发送 `done`，不写账本。错误文案不含凭据；provider 原始错误细节不应假设会返回给浏览器。 |
| 客户端停止/断开 | 取消上游流，已流片段留在界面；正常中止不写账本。竞态：若上游完成且宿主已插入账本，之后到达的停止不能撤回该行，刷新用量可见；不能承诺“停止绝对零计费”。 |
| 应用与保存 | 应用仅写浏览器当前表单，已有内容需确认替换；保存是独立的 Agent 创建/更新接口，本接口不会自动保存或覆盖已有版本。 |

## 5. 配置与相关读取

- `YANGCLOUD_PROMPT_ASSIST_MAX_TOKENS`：正整数，夹在 256–8,192，默认 3,072；输出达到上限时可能 `truncated`。
- `YANGCLOUD_PROMPT_ASSIST_TIMEOUT_MS`：正整数，夹在 5,000–300,000，默认 120,000；由宿主传播到上游请求的 abort。
- `GET /api/console/usage/ledger`（见[控制台 API](./console-api.md)）返回含 `category` 的账本行；普通 Agent 行为 `agent`，提示词辅助为 `prompt_assist` 且无会话/智能体/turn 关联。它的调用计入总 calls/credits/cost，但不进入任一会话侧栏用量。 v4.9.0 起 `/api/console/usage` 和 `/dashboard.usage` 的 `by_category` 明确列出 `prompt_assist` 的 calls、credits、原始成本与 tokens，首页账本累计包含该项并显示金额；旧快照合计字段仍不代表账本。见[按用途核对](../guide/console-field-guide.md)。
- 本接口不新增模型目录、环境变量 provider、工具类型、公开 `/api/v1/cloud` 路由、Webhook 事件或数据库表；只在 `usage_ledger` 做 `category` 向后兼容列迁移。
