# 04 · API 契约与兼容性

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


- 版本：v1.0.0 · 2026-12-19（第二轮自验后修订）
- 本地 Base URL：http://127.0.0.1:4310/api/v1/cloud
- 依据：2026-12-19 调研的 Qoder Cloud Agents 文档（docs-qoder-cloud-agents/pages/）与 Cookbook，不声称对真实 Qoder 做过逐请求 golden diff。原始调研见 ../Qoder-Cloud-Agents-1比1复刻-调研与实施计划.md。
- 配套：[技术架构 `4/`8](02-ARCHITECTURE.md) · [测试验收](05-TEST-ACCEPTANCE.md)

## 1. 兼容性的准确含义

本实现对齐的是 Qoder **Managed Cloud API** 的常用 P0/P1 面：路径、HTTP 方法、主要资源形状、错误信封、分页字段、Session 状态机、事件白名单、SSE 不回放历史 / Last-Event-ID。内部没有使用 Qoder 私有服务或代码。
不是完整等价，也不是官方认证：

- 不做 Forward API（Templates / Identities / Schedules / Channels 等）、企业空间 / Service Accounts / SAT、扩展 / QCA Realtime。
- 已支持路径见 `4；Qoder 文档中的其它端点、Beta 头专属能力未实现。
- 36 种公开事件只有 Runner 用到的子集实际产生；thread / outcome_evaluation / mcp / custom tool 等不实现。
- 未全面测 Qoder 的每一参数、错误 code、限流/幂等语义；计划中的 parity.yaml 与 golden fixtures 未建立。此处以「契约接近 + 行为已测」表述，不以「100% 兼容」作过度承诺。
- Qoder 文档的托管域名是 api.qoder.com.cn（Cookbook 另有 api.qoder.com）；本地的 base 换成本地地址，客户端需 base URL 可配置。v1 不加版本 request header。

## 2. 认证与通用约定

- **A. API Key**：在控制台「API Keys」创建，返回一次 yc_live_<48 hex>。之后用 Authorization: Bearer <token> 或 x-api-key: <token>。数据库只存 SHA-256；撤销后立即 401；last_used_at 会更新。
- **B. 浏览器便利 Cookie**：GET /api/health 会设置 yc_console=1 HttpOnly cookie，同源控制台请求自动携带；仅方便本机使用，不是生产认证。外部集成不要依赖它；建议用 Key。
- 所有响应 JSON 除 SSE 外为 application/json。每个响应有 x-request-id。
- 错误统一信封：

```json
{
  "type": "error",
  "request_id": "<uuid>",
  "error": { "type": "invalid_request_error", "message": "可读原因", "code": "可选机器码" }
}
```

常见 HTTP：400 invalid_request_error（字段、JSON、参数）；401 authentication_error（无/错 Key）；404 *_not_found（缺资源，错误说明会写 Agent / Session 等）；409 conflict_error（状态冲突、版本冲突）；413 invalid_request_error（body > 4MB）；500 internal_error（未知）；503（沙箱镜像缺失/不可用）。4MB 超限由 express 限制；错 JSON 的 message 为 Request body must be valid JSON.。
- 时间都是 ISO 8601 UTC 字符串；id 有前缀：Agent agt_、Session sess_、Event evt_、Environment env_、Skill skl_、Memory store 等。Qoder 契约里 Session id 的字符可能更长，客户端不应解析 id。
- body 可有 busy_mode: 'reject' | 'steer'；**本版 UI 只用默认 reject**。steer 目前不会正确入 chat 上下文，不是可用功能，请勿依赖。
- 无应用层 rate limit；多副本/高可用/幂等键不在本版。

## 3. 分页与列表

- 通用 paging：limit（1–100，默认 20）与 page（数字 offset 页）。返回 data（对象数组）、has_more 等。不同列表的辅助字段略有差异；实际响应为准。
- GET /sessions 额外支持 first_id、last_id、next_page；过滤：statuses 逗号分隔、agent_id、environment_id、memory_store_id、order=asc|desc、include_archived=true|false，以及 created_at[gt|gte|lt|lte] 风格的日期条件（如该文档约定已实现；建议传 limit/page 并使用返回不能定义的 next_page 值）。注意：本版未在所有列表上都实现游标，使用 page 最简单。
- GET /sessions/:id/events：limit、order=asc|desc、types（逗号分隔）、after_id、before_id、page；返回 data、first_id、last_id、has_more、next_page。升序默认。事件数据条是公开 object 展开形式 {id,type,...,processed_at?}，不含内部 seq。
- GET /agents 支持 include_archived、search、limit、page；search 匹配 name description 或精确 id。
- 文件、用量等 console 聚合不是 Qoder 公有契约，按 `5 的响应形状即可。

## 4. Cloud API 路径清单（/api/v1/cloud 下）

所有路径需鉴权。粗体是常用核心。

| 资源 | 方法 路径 | 行为 / 要点 |
|---|---|---|
| 模型 | GET /models | data[] + has_more:false；映射内部 40 模型：id=model_key、display_name、source、is_enabled、is_vl、price_factor、efforts、default_effort、max_input_tokens、default_context_window、available_context_windows、context_window、max_output、description、provider_name、family、reasoning、tools、availability、availability_detail、pricing_estimated、pricing |
| Agent | GET /agents | 分页列表，默认不返回 archived；search 过滤；每项带 type:agent、name/description/model/system/tools/skills/metadata/version/archived_at/created_at/updated_at/_ui |
| | POST /agents | 必填 name、model（string 或 {id,effort,context_window}）；可选 description、system（优先于 system_prompt）、tools[]、skills[]、metadata、color、icon、mcp_servers、multiagent。默认启用工具表可传；无效/受限模型 400 model_not_available |
| | GET /agents/:id | 返回 Agent 公开形状；历史归档也可见 |
| | POST /agents/:id | 更新；带 version 时必须匹配否则 409；成功 version+1 并写 agent_versions；可改模型/effort/context_window/tools/skills/system 等 |
| | GET /agents/:id/versions | 版本快照 data[]（含 version、created_at、agent）新→旧 |
| | POST /agents/:id/archive | 把 archived_at 设为当前时间（重复调用幂等）；之后默认列表不显示、不能用于创建新 Session（409）、不能更新（409）；无恢复端点 |
| 环境 | GET/POST /environments | 列表/创建；字段 name、description、image、cpu、memory_mb、network('enabled'|'disabled')、timeout_s、is_default；置默认会清其它 |
| | GET/POST /environments/:id；POST /:id/archive；DELETE /:id | 更新、归档、删除。被 Session 引用时 DELETE 409，请归档。归档的不能更新。 |
| 技能 | GET/POST /skills；GET/POST /skills/:id；DELETE /skills/:id | content 必填；enabled 默认 true；修改 version+1；绑定到 Agent 技能后启用者注入系统提示 |
| 记忆 | GET/POST /memory_stores；GET/POST /memory_stores/:id；DELETE /memory_stores/:id | 列表/创建/读改删；entries_count、entries[]；被 Session 绑定不能删（409） |
| | POST /memory_stores/:id/entries；POST /:id/entries/:mid；DELETE /:id/entries/:mid | 字段 content（也兼容 text），1–20000 字；返回 memory 对象或 deleted:true |
| Session | **GET /sessions；POST /sessions** | POST 必填 agent（id 或 {id,version}）；默认 environment_id=env_general；可选 title、memory_store_id、budget{type:'limit',max_credit_cost>0}、metadata、resources、environment_variables、vault_ids。返回 SessionPublic |
| | GET /sessions/:id；POST /sessions/:id；DELETE /sessions/:id | 读；改 title/metadata/budget（预算仍须 max_credit_cost>0，否则 400 且不写入）；软删仅 idle 且未归档，写 deleted_at、status=terminated，发 session.deleted 事件，GET 变 404，列表默认不返 |
| | **POST /sessions/:id/cancel** | 有活跃 turn → 202 {id,type:'session',status:'canceling'}；无活跃 → 200 的 no-op（持久 status 仍 idle）；idle 非报错。已归档/不存在 404。它是请求字段，不是持久状态 |
| | POST /sessions/:id/archive | 仅 idle 可归档，否则 409；设 archived_at；archive 后拒绝 cancel/delete/发消息；include_archived=true 才能列表返回 |
| | **GET /sessions/:id/events** | 事件分页详见第 3 节；支持 order/types/after_id/before_id |
| | **POST /sessions/:id/events** | 发用户系统事件。body 例如 {events:[{type:'user.message',content:[{type:'text',text:'...'}]}],busy_mode:'reject'}。返回 {data:[event...]}。事件只能 7 种白名单；user.message 必须有内容；忙碌默认 409 |
| | **GET /sessions/:id/events/stream** | SSE；event_deltas[]=agent.message / agent.thinking；无 Last-Event-ID 不回溯，仅从连上后的 tail；有合法 Last-Event-ID 回放其后事件；详情见第 6 节 |

未在此表中的 Qoder 资源（Vaults、Files as managed resources、Deployments、Dreams、Work、Threads、Webhooks、Models 之外的 Forward 等）未在 /api/v1/cloud 提供 Qoder 形状的 API。本项目的部署、Webhooks、文件、用量在 /api/console 私有控制台扩展里（界面使用）。

### 4.1 SessionPublic 形状

顶层：id、type:'session'、title、status('idle'|'running'|'rescheduling'|'terminated')、agent{id,type:'agent',version,name,description,model:{id,effective_context_window},system,tools,skills,mcp_servers}、environment_id、memory_store_id、metadata、resources、vault_ids、stats{active_seconds,duration_seconds}、usage{model_credits,sandbox_runtime_credits,tool_credits:{},total_credits}、stop_reason（对象或 null）、budget、archived_at、created_at、updated_at、last_message_at、input_tokens、output_tokens、_ui{model_key,model_name,provider_name,color,icon,agent_name,active_seconds_raw}。
注意：Session 没有顶层 model 字符串，模型取 agent.model.id 或 _ui.model_key；usage.total_credits 是权威快照不是增量；agent 是创建时快照的版本。下面举 create Session 成功例子（字段省略）：

```json
{ "id": "sess_...", "type": "session", "status": "idle", "title": "...",
  "agent": { "id": "agt_...", "model": { "id": "opencode-go:deepseek-v4.1-flash", "effective_context_window": 200000 } },
  "usage": { "model_credits": 0, "sandbox_runtime_credits": 0, "tool_credits": {}, "total_credits": 0 } }
```

### 4.2 发消息与事件类型

```json
{
  "events": [{ "type": "user.message", "content": [{ "type": "text", "text": "请创建并运行 hello.py" }] }],
  "busy_mode": "reject"
}
```

允许的客户端事件：user.message、user.interrupt、user.tool_confirmation、user.tool_result、user.custom_tool_result、user.define_outcome、system.message。user.interrupt 便于 API 客户端取消活跃 turn；idle 时只写事件没有副作用。error 事件的 error.retry_status.type 可为 exhausted。

主要服务端事件的 payload（其它见 Qoder 文档，本版不产生全部）：

| type | payload 要点 |
|---|---|
| session.status_running / status_rescheduled | {} |
| session.status_idle | {stop_reason:{type: end_turn｜max_tokens｜max_turns｜cancelled｜error｜retries_exhausted｜budget_reached}} |
| session.error | {error:{type,message,retry_status:{type:'exhausted'},qoder_error_code?}} |
| session.usage | {model_credits,sandbox_runtime_credits,tool_credits:{},total_credits} 累计快照 |
| session.updated | 更新 Session 后固定发 {title:next.title}（即使只改 budget/metadata 也一样）；归档发 {archived_at}；首次自动标题也发 {title} |
| agent.message | {content:[{type:'text',text}]}；流式过程中 event_delta 到同 id 的占位 |
| agent.thinking | 无公开思考文本；仅有 event_start/delta 信号 |
| agent.tool_use | {name,input,evaluated_permission:'allow'} |
| agent.tool_result | {tool_use_id:<对应 tool_use event.id>,content:[{type:'text',text}],is_error} |
| span.model_request_start / end | start {}；end {model_request_start_id,is_error,model_usage:{credits}}，credits 是单次不是累计 |
| session.deleted | DELETE 空闲未归档 Session 时产生 {}，同时 deleted_at 置值、status 置 terminated，之后 GET 404。session.status_terminated 在本版软删路径不单独产生 |

## 5. 控制台扩展 API（/api/console，非 Qoder 公有契约）

这些是 UI 的聚合/便利接口，未来可能调整，不应作为第三方长期集成面。鉴权同 `2。主要：

| 方法 路径 | 响应/行为 |
|---|---|
| GET /bootstrap | {workspace,agents,environments,skills,memory_stores,models,models_meta:{refreshed_at,live,note},providers,recent_sessions,counts:{agents,sessions,running},generated_at} |
| GET /dashboard | totals{sessions,running,agents,active_seconds,credits}、recent_sessions、top_models、usage{...by_day}、providers、generated_at |
| GET /usage | calls、input_tokens、cached_input_tokens、output_tokens、reasoning_tokens、credits、cost_usd、by_day[]、by_model[]、ledger[]（最近200，带 session_title、model_name） |
| GET /models；POST /models/refresh | {models,refreshed_at,live,note,providers}；刷新 OpenCode 在线目录，失败回退快照 |
| GET /api-keys；POST /api-keys {name}；DELETE /api-keys/:id | 列表仅 id,name,prefix,last4,created_at,last_used_at；POST 另外返回一次性 token；撤销立即失效 |
| GET /files?session_id=... | {data: FileEntry[]}，必带 session_id（无全局列表）；FileEntry {session_id,session_title,path,name,size,updated_at,ext,kind:'file'|'directory'} |
| GET /files/read?session_id=&path= | {...readSandboxFile,session_id}：path,content,size,binary,truncated；只允许 /workspace 相对路径 |
| POST /files/write {session_id,path,content}；POST /files/delete {session_id,path} | 写/递归删（不可删根）；路径越界 400；文件只读保护在 UI 层 |
| GET /deployments | {data:Deployment[], runs:DeploymentRun[]}；Deployment 带 agent_name、last_run_at、next_run_at 等 |
| POST /deployments；POST /deployments/:id；DELETE /:id | name、agent_id、environment_id、prompt、description、interval_minutes(1–10080 或 null)、enabled；删除确认；手动运行不要求 enabled |
| POST /deployments/:id/run | {session,session_id}；如果正在运行 409；创建 Session 并送 prompt、记录 run |
| GET /webhooks；POST /webhooks；POST /webhooks/:id；DELETE /webhooks/:id | wire：name,url,events[],enabled,secret,last_status,last_delivery_at 等，secret 形 whsec_；这里只有注册，未投递。events 默认 session.status_idle / session.error |

deployment 的 interval 由进程内每 20s tick 检查（仅 while server 活着），不是外部 cron。每部署运行锁防重叠。

## 6. SSE 协议与示例

路径：GET /api/v1/cloud/sessions/{session_id}/events/stream?event_deltas[]=agent.message&event_deltas[]=agent.thinking
- 头：Authorization: Bearer …（或浏览器 cookie）。可选 Last-Event-ID: evt_…。
- 无 Last-Event-ID：从当前 tail 之后推新事件，**不**推历史。要完整看某次操作：先连接 SSE 等 : connected，再 POST 触发事件。
- 有 Last-Event-ID：该事件须属于 session；返回 id 在该事件之后的事件，然后实时。新 SSE 连接若 reId 无效 400、找不到 404。
- 响应：Content-Type text/event-stream; Cache-Control: no-cache, no-transform; X-Accel-Buffering: no。连接发 : connected 注释，15 秒一次 : heartbeat。客户端不要把这些注释当 JSON。
- 帧类型：event 名就是事件 type（agent.message…）；另有两种合成帧 event_start / event_delta，只有 event_deltas 请求了对应类型才发。event_start data {type:'event_start',event:{id,type}}；event_delta data {type:'event_delta',event_id,delta:{type:'content_delta',index,content:{type:'text',text}}}。每帧 id 是 evt 的 id；最终完整事件也以同 id 出现，用其内容替换流式占位。
- 事件幂等处理：以 id 去重/替换；不要假设重复会重发。
- SSE 文本解析按双换行分帧、data 可能跨多行按 SSE 规范拼。本实现的帧 data 为单行 JSON。
- 示例：终端 A 连接

```bash
curl -N -H "Authorization: Bearer $YC_KEY" \
  "http://127.0.0.1:4310/api/v1/cloud/sessions/sess_xxx/events/stream?event_deltas[]=agent.message"
```

终端 B 发消息（若已有历史，先用 GET events 拉完再连 SSE，避免窗口遗漏）

```bash
curl -s -X POST -H "Authorization: Bearer $YC_KEY" -H "Content-Type: application/json" \
  http://127.0.0.1:4310/api/v1/cloud/sessions/sess_xxx/events \
  -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"你好，请用一个文件回答"}]}],"busy_mode":"reject"}'
```

用 curl 手动续传时 Last-Event-ID 从最后一帧的 id 取。上面的反斜杠续行适用于 POSIX shell。

## 7. 典型外部调用顺序（curl 骨架）

```bash
BASE=http://127.0.0.1:4310/api/v1/cloud
KEY=yc_live_...   # 从界面 API Keys 创建，只显示一次
H="Authorization: Bearer $KEY"

# 1. 看模型（只选择 availability=available 且 type=chat 的 model_key）
curl -s -H "$H" $BASE/models

# 2. 创建 Agent（默认全栈工程师可直接用；想用 DeepSeek 官方就把 model 改为 deepseek:deepseek-flash）
curl -s -X POST -H "$H" -H "Content-Type: application/json" $BASE/agents \
  -d '{"name":"我的工程师","model":"opencode-go:deepseek-v4.1-flash","system":"你是严谨的工程师。","tools":[{"type":"agent_toolset_20260401","enabled_tools":["Bash","Read","Write","Edit","Glob","Grep"]}]}'

# 3. 创建 Session（返回 id，如 sess_...）
curl -s -X POST -H "$H" -H "Content-Type: application/json" $BASE/sessions \
  -d '{"agent":"agt_xxx","title":"我的第一个任务"}'

# 4. 发 user.message
curl -s -X POST -H "$H" -H "Content-Type: application/json" $BASE/sessions/sess_xxx/events \
  -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"在 /workspace 写 hello.txt 并读回验证"}]}]}'

# 5. 看事件（asc 或 desc 都可以；拿 AFTER 作续传；轮询直到 session.status_idle）
curl -s -H "$H" "$BASE/sessions/sess_xxx/events?order=desc&limit=20"

# 6. 取会话，查看 status 与 usage.total_credits；取消用 POST .../cancel
curl -s -H "$H" $BASE/sessions/sess_xxx

# 查看生成的文件需控制台扩展（或用你自己的读取方式）：先 bootstrap 找 session_id，再
curl -s -b 'yc_console=1' "http://127.0.0.1:4310/api/console/files?session_id=sess_xxx"
```

关于最后一步：GET /api/console 及 /api/v1/cloud 也可以用 Key 的 Authorization 头（同名 authenticate）；示例用 cookie 只因浏览器。curl 调 /api/health 会得到 Set-Cookie 但不一定自动保存，可 -c /tmp/c.txt 或直接 Bearer。

## 8. 与 Qoder 相比的差距台账（诚实列）

| 主题 | 本版 | 原 Qoder / 计划 |
|---|---|---|
| API 路径 | 常用 Managed P0 路径与 Resources 已实现，见 `4 | 完整 Managed 资源（Vaults、Files 资源、Dreams、Work 等）尚未 |
| 版本头 / Beta 头 | 不要求 | 文档未强制 v1 版本头；beta 有专门功能，本版不提供 |
| 事件 | P0 lifecycle + 文本 + tool + span + usage 等子集 | 36 种公开事件 schema 并非全部生成 |
| SSE | 无 Last-Event-ID 不回放，有则回放；delta 支持；15s 心跳 | 一致的核心语义；未做 Last-Event-ID 压测 |
| 取消 | idle 200 no-op，活跃 202 status canceling；中断模型流，**不即时中断正在执行的 Docker 工具** | Qoder 也可能在工具边界停；不宣称已验证与其一致 |
| Steer | 仅接受 busy_mode 字段，无可用 E2E 语义 | 不交付 |
| approval | evaluated_permission 始终 allow | ask/deny 与 user.tool_confirmation 交互未实现 |
| 沙箱 | Docker 容器 + named volume | 计划想 gVisor / microVM；未实现更强的隔离 |
| 计量 | 模型 list cost→credits，sandbox_runtime/tool 为 0 | 运行秒计费/退款/发票未实现；不宣称对账 1 分不差 |
| 多租户 | workspace_id 留表，单 ws_local | 未交付登录、成员、RBAC、租户切换 |
| Webhooks / Deploy / Files | 项目 /api/console 私有扩展可用（Webhooks 仅注册） | Qoder 公有云契约对应功能不提供，勿把它当同路径 |
| 鉴权 | API Key（SHA256）+ 本机 cookie | 无 OAuth/SSO/SA Key/SAT |
| 幂等与限流 | 无应用层限流、无专门 Idempotency-Key | 未对齐未核实条款 |
| 兼容验收 | 本地 18 项测试、v1.0 浏览器/API 回归与两个真实模型 E2E | 没有对 Qoder 真实请求做差分比对 |

## 9. 文档来源与可复查

- 本地研究快照：/Users/mac/Desktop/AI/YangCloud/docs-qoder-cloud-agents/pages/（320 篇文档的 Markdown）；Cookbook：/Users/mac/Desktop/AI/YangCloud/cookbook-qoder/。
- 原调研/实施计划：/Users/mac/Desktop/AI/YangCloud/Qoder-Cloud-Agents-1比1复刻-调研与实施计划.md（v2，用户确认的范围是 2 人、不含 Forward、多租户、允许采样）。
- 本版没有用体验额度做 Qoder 真实 Session 采样，也没有向 Qoder 发出创建资源的请求；文档中 Qoder 的语义来自公开文档阅读。所有「实测」指本机 YangCloud 对本机服务或模型提供方。
