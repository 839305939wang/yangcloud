# 02 · 技术架构

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


- 版本：v1.0.0 · 2026-12-19（第二轮自验更新）
- 适用代码：/Users/mac/Desktop/AI/YangCloud/yangcloud
- 关联：[产品设计](01-PRODUCT.md) · [API 契约](04-API-AND-COMPATIBILITY.md) · [ADR](../../decisions/README.md)

## 1. 设计约束

今晚的交付要留下一个真的能跑、能看、能复测的系统，而不是模块壳子。因此按以下优先级取舍：

1. 完整闭环优先：能创建 Agent → 能聊 → 真模型调工具 → 真沙箱改文件 → 有事件、用量、产物可追溯。
2. 对外契约优先：外部公开云 Agent 参考 Managed API 的路径、主要字段、错误信封、状态机与 SSE 语义尽量对齐；内部实现完全重写。
3. 单进程 + 本地存储优先于微服务：Express 5 + node:sqlite（Node 22 内置 SQLite，WAL）+ 本机 Docker。一个命令 pnpm start 就能起来，不依赖 Postgres / Redis / S3。
4. 数据库是事实源，事件也是公开投影：事件持久化到 events，SSE 广播与 UI 从事件重建；状态行（sessions / turns）保存当前值用于查询与一致性。
5. 工作区文件留在宿主：宿主 data/workspaces/<session_id>/ 是规范文件树，文件页与沙箱通过同步访问它。容器使用 Docker named volume 而非 host bind mount（见 `6）。

这里的「1:1」是计划中定义的对外契约等价，不是逐行抄写 外部参考平台。

## 2. 运行时拓扑

```text
 Browser (React 19) ── fetch / EventSource ──▶ 127.0.0.1:4310
                                      │
                Node 22 · Express 5 · server/src/index.ts
                 web/dist 静态资源 + SPA fallback
                 /api/health  cookie convenience
                 /api/v1/cloud/*  外部参考平台-compatible Managed API (authenticate)
                 /api/console/*   控制台聚合 API (authenticate)
                         │
          ┌──────────────┼────────────────┐
          ▼              ▼                ▼
      runner.ts      api.ts 路由       EventEmitter bus → SSE
          │              │
          │         SQLite WAL data/yangcloud.db
          │         agents / sessions / turns / events / usage_ledger …
          │
          ├─▶ gateway.ts ─▶ OpenCode Go or DeepSeek 官方 (streaming)
          └─▶ sandbox.ts ─▶ Docker yc-sbx-<sid> + named volume yc-vol-<sid>
                           /workspace · uid 1000 · CPU/内存/PIDs 限额
       index.ts 定时 20s tick ─▶ runDueDeployments()
```

同一浏览器用 cookie 访问 /api/console（bootstrap 聚合、文件和用量）以及 /api/v1/cloud（Agent、Session、事件，与外部 API 是同一套代码）。外部客户端用 Authorization: Bearer <API Key> 或 x-api-key。

## 3. 代码地图

| 文件 | 职责 |
|---|---|
| server/src/index.ts | initDb → recoverTurns → createApp → listen；20s 部署 tick（unref）；启动时 cleanupOrphanSandboxes；SIGINT/SIGTERM 优雅关闭 runner 与 HTTP server |
| server/src/api.ts | cloudRouter（/api/v1/cloud）、consoleRouter（/api/console）、health、静态托管、错误处理、runDueDeployments、用量聚合 |
| server/src/db.ts | DatabaseSync 打开 data/yangcloud.db；建表、索引、seed、all/get/run/tx；WORKSPACES_DIR；getAgent/hydrateAgent/listAgents |
| server/src/runner.ts | 每 session 的 Turn 调度（drain + 25ms setTimeout）；模型循环、重试/预算/轮数限制；六工具执行；事件发射；recordModelUsage；recoverTurns/shutdownRunners |
| server/src/gateway.ts | OpenAI 兼容 /chat/completions 流式调用：content、reasoning、tool_calls 增量聚合、usage 解析、GatewayError 分类和 retryable |
| server/src/model-catalog.ts | OpenCode 在线目录快照 + DeepSeek 官方两个模型；availability / policy_restricted；价格估算；refreshCatalog 与 settings 缓存；providers 配置状态 |
| server/src/sandbox.ts | Docker start/inspect/rm；named volume；host ↔ sandbox 同步；exec 超时与输出截断；路径保护；文件树/读/写/删 |
| server/src/events.ts | appendEvent 落库与 EventEmitter 广播；newEventId（evt_ + 16 字节 hex）；event_start/event_delta 帧；订阅/回放查询 |
| server/src/serialize.ts | publicAgent / publicSession / publicEnvironment 等 外部参考平台 形状与 _ui 扩展字段 |
| server/src/util.ts | now/rid/sleep/数字/截断/AppError；providerCredential：环境变量优先，再只读 ~/.dsh/.credentials.yaml，不输出值 |
| web/src | React 19 + React Router 7；15 页面；api.ts；types.ts；util.ts；components.tsx；store.tsx |
| web/src/styles.css | 设计令牌、布局、全部组件与页面样式 |
| tests/contract.test.ts | 不依赖测试框架的 18 项端到端 HTTP 契约测试（临时数据目录 + 随机端口；含部署并发守卫） |
| sandbox/Dockerfile、build.sh | 可复现沙箱镜像：Node 22 bookworm slim + bash/git/python3/rg/jq/file 等，uid 1000 agent，工作目录 /workspace |

## 4. 请求管线与认证

```text
HTTP → express.json({limit:'4mb'}) → 请求 ID → x-request-id 响应头
     → 路由（/api/health ｜ /api/v1/cloud ｜ /api/console ｜ /api 404）
     → authenticate → 字段校验 → SQLite 读写 → JSON / SSE
     → 统一 error handler → { type:'error', request_id, error:{type,message,code?} }
```

- **请求 ID**：每个请求生成 uuid 并在 x-request-id 回应；错误信封与日志可关联。
- **认证**：authenticate 接受三种方式——本机/浏览器便利 cookie（GET /api/health 设置 yc_console=1，HttpOnly）、Authorization: Bearer、x-api-key。Bearer / x-api-key 对应 api_keys 表 token 的 SHA-256 哈希与 prefix/last4；不存明文，只有创建时返回一次完整 yc_live_… token。鉴权失败 401 authentication_error。
- **4MB 限制**：express.json limit 4mb，超限返回 413 invalid_request_error；JSON 语法错 400，message 为 Request body must be valid JSON.。
- **路由边界**：/api/health 无需 key；cloudRouter 和 consoleRouter 均挂 authenticate；未知 /api 路径返回 404 JSON；非 /api 请求尝试 web/dist，找不到回退 SPA index.html。
- **输入校验**：手写验证函数（strField / 数字 clamp / 枚举 / body 形状）；非法 ID、找不到资源、状态冲突分别抛 AppError(400/404/409/503)；没有 zod 等额外依赖，也还不是 OpenAPI 生成器。

## 5. 数据层与模型

Node 原生 node:sqlite 的 DatabaseSync，文件 data/yangcloud.db；PRAGMA journal_mode=WAL、foreign_keys=ON、busy_timeout。启动 initDb() 用 CREATE TABLE IF NOT EXISTS 建表并种入默认 workspace / agents / envs / skills / memory；没有独立迁移框架（schema 0.1）。时间统一存 ISO UTC 字符串；credits 到两位。

| 域 | 表 | 关键字段与约束 |
|---|---|---|
| 身份 | workspaces、api_keys | ws_local 单工作区种子；api_keys(token_hash,prefix,last4,name,last_used_at) |
| Agent | agents、agent_versions | model、system_prompt、temperature、tools/mcp_servers/skills/metadata JSON、version、archived_at、effort、context_window；version 乐观锁冲突 409；更新写版本快照 |
| Session | sessions、turns、chat_messages | status、archived_at、deleted_at、budget、agent_snapshot/agent_version、environment_id/memory_store_id、用量列、stop_reason、active_seconds、metadata/resources、last_message_at；turns queued/running + 同 session 至多一个活跃 turn 的部分唯一索引；chat_messages 含 role、tool_calls、tool_call_id |
| 事件与用量 | events、usage_ledger | events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id UNIQUE,workspace_id,session_id,turn_id,type,payload JSON,created_at)，按 session_id,seq 索引；usage_ledger 一次模型调用一行（model_key、provider、model、request_id、tokens、credits、cost_usd、latency_ms、created_at） |
| 资源 | environments、skills、memory_stores、memories、secrets | 环境 image/cpu/memory_mb/network/timeout_s/is_default/archived_at；技能 enabled/content/version；memory 库与条目；secrets 表预留（本版未用它存用户密钥） |
| 自动化 | deployments、deployment_runs、webhooks、webhook_deliveries | deployments 的 interval_minutes/enabled/last_run_at/next_run_at、prompt、environment_id、agent_version；runs 记 session_id；webhooks events JSON/secret/last_status 等（deliveries 尚未写入） |
| 缓存 | model_status、settings | 模型不可用标记；settings(workspace_id,key,value) 存模型目录缓存 |

**一致性**：创建 turn 在一个事务里检查 activeTurn 并写入；数据库部分唯一索引兜底。Agent 更新用 WHERE version 条件并检查受影响行数，失败返 409。环境被会话使用/记忆库被绑定等跨表约束由 API 层 409 保护。归档、软删、缺失资源有各自状态检查。**重置**：停服务移动 data/ 到备份再启动得到新种子；种子不含 Key。

**单工作区的含义**：主要资源表有 workspace_id，DEFAULT_WORKSPACE='ws_local' 灌入种子；查询用该常量过滤，但目前没有登录、租户切换、成员/RBAC。这是为将来留的数据结构，不是已交付的多租户。

## 6. 模型网关

```text
runner.streamChat({modelKey,messages,tools,signal,onDelta})
  → getModelInfo(modelKey) 读取最新缓存目录
  → provider：opencode-go → https://opencode.ai/inference/go/openai/v1/chat/completions
               deepseek    → https://api.deepseek.com/chat/completions
  → fetch(stream:true, stream_options:{include_usage:true}, tools: OpenAI function 格式)
  → 手写 SSE 解析：逐行 data:，忽略 [DONE] 与注释
  → 聚合 content / reasoning_content / tool_calls(index 拼接)
  → 返回 {content,reasoning,toolCalls,usage,finish_reason,request_id,model}
```

- **OpenCode Go**：同一个 OpenAI-compatible 入口路由 30 个 chat 类型条目，其中 28 个当前 availability=available，2 个 policy_restricted 会被目录标记和 Gateway 发送前拒绝（包含推荐 api 为 responses / messages / interactions 的条目也统一映射到 chat/completions；对代表性模型做过流式探测，2026-12-19）。每个请求带 x-opencode-session 随机 ses_ 值。Key 来自 OPENCODE_GO_API_KEY。
- **DeepSeek 官方**：deepseek-flash、deepseek-v4-pro 走 api.deepseek.com，同 OpenAI 兼容 chat completions + 流式 usage；不需要 session 头。Key 来自 DEEPSEEK_API_KEY。
- **Tool calls**：runner 把 Agent 启用的六个工具转为 OpenAI function schema 随请求发；gateway 按 index 聚合流式参数再 JSON.parse，不让 arguments 碎片丢。
- **usage 归一化**：prompt_tokens→input_tokens；completion_tokens→output_tokens；prompt_tokens_details.cached_tokens→cached_input_tokens；completion_tokens_details.reasoning_tokens→reasoning_tokens；OpenCode 的 usage.opencode.list_cost 作 list cost USD（缺失则按目录估算）。DeepSeek 价格静态估算 pricing_estimated:true。
- **错误分类**：未配置 Key→provider_not_configured（不重试）；policy_restricted（不重试，并 markModelUnavailable）；401/403→provider_auth_failed（不重试）；408/409/425/429/5xx→gateway_http_<n>（可重试）；网络错→network_error（可重试）；非 chat 类型/参数错→model_not_chat 等（不重试）。每个模型调用最多再试 2 次，延迟 800ms×retry。全部失败发 session.error 并把 stop 置 retries_exhausted/error。

**目录刷新**：服务启动先看 settings 的 model_catalog 缓存，没有则内置 snapshot。POST /api/console/models/refresh 向 https://opencode.ai/inference/go/v1/models 发 GET（15 秒 timeout、最多 3 次、Bearer Key），将 opencode-go 条目与手动 DeepSeek 两条合并存缓存。失败保留快照并响应注记。目录只包含这两个服务商。

## 7. 沙箱与文件

### 7.1 为什么不是 bind mount

早期实现用 docker run -v 宿主目录:/workspace ... sleep infinity。在 macOS Docker Desktop 多次出现容器停在 Created、docker CLI 子进程挂起、60 秒超时也杀不死的现象。隔离实验（简单目录、镜像、无挂载）对比后选择了 named volume：

- **规范工作区** = data/workspaces/<session_id>/（宿主文件，文件页直接读写，不用先启动沙箱）。
- **容器工作区** = Docker named volume yc-vol-<sanitized session_id> 挂到 /workspace。
- 每次 exec 前 **host→volume**：chmod（目录 0777，普通文件补 0666，符号链接跳过）以让 uid 1000 可写；docker exec 清空 /workspace 顶层，docker cp 宿主目录/. 到 容器:/workspace。
- exec 后 **volume→host**：docker cp 到相邻 staging 目录，再删旧目录并 rename，避免半写。
- docker() 的 execFile 加 killSignal:'SIGKILL'，Docker 卡死时能按时回收子进程，不留永远 pending 的 Promise。ensureSandbox 有 per-session promise 锁。
- 容器启动参数：--name yc-sbx-<sid> --label yangcloud.sandbox=1 --label yangcloud.session=<sid> --init --memory <n>m --memory-swap <n>m --cpus <cpu> --pids-limit 256 --user 1000:1000 --security-opt no-new-privileges --cap-drop ALL --workdir /workspace --volume yc-vol-<sid>:/workspace yangcloud-sandbox:latest sleep infinity；network=disabled 时插 --network none。
- startSandbox 镜像不存在 → 503 sandbox_image_missing，提示执行 pnpm run sandbox。启动后 inspect 确认 State.Running 才返回。cleanupOrphanSandboxes 启动时查 label 容器，没有对应未归档 session 的 rm -f；归档时移除沙箱。

**代价**：每次 exec 前有复制成本（大工作区会慢），不像 bind mount 实时同步 host 侧。我们保留 host 规范 + exec 前完整同步；生产可用对象存储快照或更复杂同步。

### 7.2 exec 与文件 API

- execInSandbox: docker exec -i -w /workspace <name> timeout --signal=TERM --kill-after=2s <sec>s bash -lc <command>。runner 用 environment timeout_s clamp 到 20s–300s 作为每次工具超时（底座下限 1000ms）；Node 安全定时器 timeout+12s 到点 SIGKILL docker CLI。stdout/stderr 合并上限 60000 字符并标截断；exitCode 非 0 或同步失败 → isError；超时 timedOut。空输出 exit0 → 「（命令完成，无输出）」。
- resolveWorkspacePath 接受 /workspace 前缀或相对路径，拒绝其它绝对路径与 .. 越界（规范化后必须位于 root）。这只约束文件 API；容器内 Bash 可写自身 /workspace。
- 读文件预览截至 131072 字节；前 4KB 含 NUL → binary（只读提示）；truncated 也只读。写文件 mkdir 递归 UTF-8；删可递归但拒删根；列表跳过 .git/node_modules/.next/__pycache__/.venv/venv/.cache，最多 600 条，目录在前。FileEntry 含 path/name/size/updated_at/ext/kind/session_id；session_title 由 API 层补。
- Read/Write/Edit/Glob/Grep 等 runner 工具走真实文件操作或沙箱执行；每次调用写 agent.tool_use 与 agent.tool_result，evaluated_permission 固定 allow。

## 8. 事件与 SSE

### 8.1 生成

- appendEvent(sessionId,type,fields,{id?,turnId?,processed?})：newEventId 生成 evt_<32hex>，INSERT events（seq AUTOINCREMENT、workspace_id 从 session 子查询、payload JSON、created_at），读出 seq 后广播 bus.emit('event:'+sessionId,{seq,event})。实时落库事件默认带 processed_at；processed:false 时省略。
- 正常一轮事件顺序：session.status_running → span.model_request_start → 可选 event_start/event_delta（agent.message、agent.thinking）→ agent.thinking（仅当 reasoning，内容不公开）→ agent.message → span.model_request_end → 循环中 agent.tool_use → agent.tool_result（tool_use_id = tool_use 的 evt id，不是模型 call id）→ … → 最终 session.usage（累计快照）→ session.status_idle{stop_reason}。错误有 session.error；重试有 status_rescheduled / status_running。
- 用户事件 POST /events 只允许白名单 7 类：user.message、user.interrupt、user.tool_confirmation、user.tool_result、user.custom_tool_result、user.define_outcome、system.message。user.message 必须有非空 text 且（非忙碌时）写 chat_messages；system.message 等只写事件。
- 公开文档有 36 种事件 schema；本实现只产生以上 Runner 相关类型，不承诺 thread/outcome_evaluation/mcp/custom 等。

### 8.2 SSE 读取

GET /api/v1/cloud/sessions/:id/events/stream：

1. 验证 session 与 event_deltas[]（只允许 agent.message / agent.thinking）。
2. 没有 Last-Event-ID：cursor=当前 MAX(seq)，**不从历史开始**，只推之后事件（外部参考平台 2026-08-24 起同类行为）；客户端必须先 GET /events 拉历史再连。
3. 有 Last-Event-ID：必须以 evt_ 开头、存在且属于该 session（否则 400/404）；cursor=该 event.seq，先回放 seq>cursor 再推实时。
4. 每帧形如 id: <evt id>
 event: <type>
 data: JSON
 空行；连接建立后写 : connected，每 15 秒 : heartbeat。
5. 先注册订阅再 eventsForCursor(cursor) 回放，订阅回调 if seq<=cursor 忽略，防订阅与回放窗口漏事件/重复。
6. event_start 帧仅当对应类型在 allowed 里；event_delta 仅在允许且 knownTypes 识别来源时；data {type:'event_delta',event_id,delta:{type:'content_delta',index,content:{type:'text',text}}}；最终完整 agent.message/agent.thinking 也落库，id 相同。
7. 连接关闭清理心跳与订阅（req.close/res.close/req.aborted）。

**前端恢复**：SessionDetail.tsx 先取最新 100 条事件（order desc 再反序）显示，再建 EventSource 收实时；delta 先占位、最终事件到后全文替换；6 秒轮询兜底。若 EventSource 自动重连带 Last-Event-ID 而中途 id 404，则新连接无回放，靠轮询/重新拉列表补齐。chat_messages 是另一历史来源，刷新可重建。

## 9. Turn Runner 生命周期

POST user.message → 若活跃 turn 且默认 busy_mode reject → 409；否则写事件、chat_messages(user)、INSERT turns(queued,user_event_id)、scheduleRunner。

```text
queued
  ↓ 25ms 延时 + per-session draining 锁
running  ── 最多 MAX_STEPS=12 个工具回合 ──
  ├─ 预算检查：budget.type=limit 且 model_credits >= max_credit_cost → stop budget_reached（步边界）
  ├─ streamChat（onDelta 推 event_start / event_delta）
  ├─ recordModelUsage → usage_ledger → sessions.model_credits / total_credits
  ├─ tool_calls：assistant chat message + 顺序执行 → tool_use / tool_result → chat(tool)
  ├─ 最后一步后 → stop max_turns
  └─ 无 tools 的最终回答 → end_turn，或 length → max_tokens
  可重试模型错误 → rescheduling → sleep 800ms×retry → running → 同 turn 重试，最多 2 次
  重试耗尽/不可重试 → session.error → stop retries_exhausted / error
  AbortController 或 cancel_requested → stop cancelled（下一边界）
  ↓ finally
  emitUsage（若 model_credits>0）→ turn 终态 → session idle、active_seconds 累加、stop_reason、last_message_at → session.status_idle
```

- **重试**：GatewayError.retryable 且 retry<2；每次重试发新的 message/think event id，前一次部分流内容丢弃不重放；发 rescheduled→running 状态事件。不重发 user.message。
- **取消**：POST cancel 活跃 202 {id,type:'session',status:'canceling'}，设 cancel_requested 并 abort 正在等模型流；idle cancel 200 no-op；archive 后 404。'canceling' 只是响应值，不是持久状态。v1.0 起取消会传入 AbortSignal：sandbox.execInSandbox 收到 signal 后对 docker exec 进程发 SIGKILL，并用 YANGCLOUD_EXEC_TOKEN 环境变量在容器 /proc/*/environ 中定位本次命令的进程组，先 TERM、350ms 后 KILL；清理后同步工作区，runner 写一条 is_error 的 tool_result 并立即停止追加模型步。实测 UI 点击到 idle/cancelled 638ms；详见 [07-SELF-AUDIT.md](07-SELF-AUDIT.md)。
- **崩溃恢复**：启动 recoverTurns 把上次 running turn 的非 user chat messages 删除、turn 重置 queued、cancel_requested=0，再 schedule 所有 queued。不重发用户消息；已记账用量不回滚（at-least-once 该轮）。
- **预算**：只在发起下一步前检查 model_credits 是否已达 max，不中断进行中的调用；不计当前为 0 的 sandbox_runtime_credits/tool_credits。max_credit_cost 必须正数。
- **最大步数**：YANGCLOUD_MAX_STEPS 可覆盖默认 12。每 session 串行 drain；全局无 worker pool 上限，适合小规模。
- **关闭**：shutdownRunners abort 所有 controller 后 finally 通常置 cancelled；server.close。等 Docker exec 的仍会先完成工具（同上限制）。

## 10. 计量与用量

- 1 credit = $0.01 list cost。单次模型 credits = floor2(cost_usd*100)（以分为粒度向下保留两位）；cost_usd 取 OpenCode usage.opencode.list_cost（有限 >=0），否则用目录价估算。recordModelUsage 写 usage_ledger 的一行并 UPDATE sessions.model_credits += credits；total_credits 重新 = model+sandbox+tool 的两位 round（当前只有模型）。
- session.usage 事件在最终 idle 前（有模型消耗时）发累计快照 {model_credits,sandbox_runtime_credits:0,tool_credits:{},total_credits}。**total_credits 是权威快照**。span.model_request_end.model_usage.credits 是单次；不要用 span 求和来替代 total（外部参考平台 也如此）。
- usage_ledger 每行还存 tokens（input/cached_input/output/reasoning）、model、provider、request_id、latency_ms、created_at。console usageSummary 返回总量、by_day（最近 30 天升序）、by_model、最近 200 条 ledger（含 session_title/model_name）。dashboard 再聚合 sessions active_seconds 与 usage credits。
- **缺口**：sandbox_runtime_credits 与 tool_credits 未计量；未复刻 外部参考平台「按运行秒计 credits、失败不扣」的机制。DeepSeek 价格是静态估算，不是官方账单；OpenCode list_cost 也未必等于最终实际扣费。

## 11. 关键取舍与风险

| 决策 | 好处 | 代价/后续 |
|---|---|---|
| Express + SQLite 单进程 | 零外依赖、启动快、测试隔离方便 | 无多副本/HA；SQLite 写串行。扩展可迁 Postgres + outbox |
| EventEmitter 内存广播 + 持久化事件 | 简单可靠、断线可回放 | 不跨进程；多实例需 Redis Streams/NATS |
| Named volume + docker cp | 绕过本机 Docker Desktop bind-mount 挂起，实测恢复 | 每次 exec 有复制成本；大仓库慢。后续增量同步/快照 |
| 手写校验与类型 | 无框架依赖、形状可控 | 覆盖取决于测试；不是完整 OpenAPI SDK |
| 工具全部 allow | 今晚能交互闭环 | 未实现 allow/ask/deny 审批界面，不能作强安全策略 |
| 统一 OpenAI 网关、目录 40 模型 | OpenCode 30 个 chat 类型条目统一路由（当前 28 个可用，2 个 policy_restricted），无需每模型 SDK；DeepSeek 官方 2 个可用 | 图像/电脑操作/响应格式等原生特性未接入；未对每个可选模型逐条做完整真实会话验收 |
| 本地 cookie | 浏览器开箱即用 | 非生产 SSO；外网暴露需反向代理或只听 127.0.0.1 |
| 单工作区 | 专注核心闭环 | 用户长期多租户方向未达；workspace_id 仅预留 |

## 12. 生产化建议（超出本晚交付）

外置认证/OIDC/SSO + 租户级资源隔离限流；Turn 持久队列 + 独立 worker、租约、幂等、事件网关多副本与压测 SLO；gVisor/microVM 与出网默认拒绝、配额；对象存储工作区快照与预签名下载；完整 OpenAPI + 外部参考平台 parity golden fixture 逐条校验；沙箱秒级计费与账务对账；结构化日志、OpenTelemetry trace、告警、破产保护。

## 13. 复现验证

pnpm typecheck、pnpm build、pnpm test（18 项）。真实 E2E 记录与截图在 [05-TEST-ACCEPTANCE.md](05-TEST-ACCEPTANCE.md) 与 docs/evidence/。关键决策见 [docs/adr/README.md](../../decisions/README.md)。
