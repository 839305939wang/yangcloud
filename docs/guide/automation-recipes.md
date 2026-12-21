# 自动化实战手册：API Key、部署运行与签名 Webhook 消费

> YangCloud v4.12.0 · 2026-12-21 · 从零搭一条可运行的自动化闭环：创建仅属于一个工作区的 API Key、配置一次性或周期部署、用 Node.js 内置 crypto 验证 Webhook，并知道失败怎样观察、开关怎样安全使用。端点与字段全集见 [自动化 API 参考](../reference/api-automation.md) 与 [控制台 API 参考](../reference/console-api.md)。版本与总览见 [README](../README.md)。

本页示例用 `$BASE`、`$COOKIE`、`$API_KEY` 占位；默认本地地址为 `http://127.0.0.1:4310`。示例会真实创建资源，请只在自建测试工作区运行。**不要把真实 token、Cookie 或 Webhook secret 写进文档、日志或提交到仓库。**

## 1. 这条链路里到底有什么

| 积木 | 职责 | 明确不提供 |
|---|---|---|
| API Key | 在请求里代表**一个工作区**访问 `/api/console` 与 `/api/v1/cloud`；可选到期，可立即轮换 | 细粒度 scope、只读 key、双 Key 宽限期 |
| Deployment | 保存“用哪个 Agent/Environment、发什么 prompt”，按 `interval_minutes` 周期调度，或手工立即运行 | cron 表达式、时区、失败自动重试、托管函数执行 |
| Webhook | 业务事件发生时就写入 outbox，由服务进程异步签名 POST 给接收方 | 事件内嵌完整业务对象、自定义 payload、批量/自动死信重放、签名密钥轮换（只可对最终失败事件逐条人工确认一次尝试） |
| Session | 每次部署运行实际产生的工作会话 | 跨运行共享的对话上下文与工作区 |

自动化没有“工作流 DSL”或任意代码托管：真正跑模型的是你创建的 Agent 与 Session。部署只是定时向新 Session 发消息；Webhook 只是通知，收到后要自己调 API 查状态并做业务动作。所有相关管理端点在 `/api/console`，`/api/v1/cloud` 没有部署、API Key、Webhook 的管理路由。

## 2. 配方一：创建 API Key 并验证调用

API Key 绑定当前工作区，不跨工作区。创建和轮换需要有效控制台 Cookie 或同工作区有效 API Key（已过期或已撤销的 Key 不能认证）。后续自动化只用新 key：

```bash
curl -sS -X POST "$BASE/api/console/api-keys" \
  -H "Cookie: $COOKIE" -H "Content-Type: application/json" \
  -d '{"name":"recon-automation","expires_in_days":30}'
```

返回（HTTP 200；`token` 只在这一响应中出现）：

```json
{
  "data": {
    "id": "key_example",
    "name": "recon-automation",
    "prefix": "yc_live_ab12cd",
    "last4": "9f3e",
    "created_at": "2026-12-20T02:00:00.000Z",
    "last_used_at": null,
    "expires_at": "2027-01-19T02:00:00.000Z"
  },
  "token": "yc_live_<REDACTED>"
}
```

| 字段 | 说明 |
|---|---|
| `data.id` | 之后停用 key 用；删除后不能复用 |
| `data.prefix` / `last4` | 便于在列表里认出是哪把 key；不能用来认证 |
| `data.last_used_at` | 最近一次成功认证的时间；仅作线索，不证明某次业务成功 |
| `data.expires_at` | UTC ISO 到期时间；`null` 表示永不过期。创建省略 `expires_in_days` 或传 `null` 时永不过期；界面默认选 90 天，可选 30/90/365 天或永不过期 |
| `token` | `yc_live_` 加 48 位十六进制随机串；只返回这一次，数据库只保存哈希 |

把 token 直接放进受控的密钥存储或进程环境变量，不要打印它：

```bash
export BASE='http://127.0.0.1:4310'
# API_KEY 从你的密钥存储注入，不要在这里写真实值
curl -sS "$BASE/api/v1/cloud/models" -H "Authorization: Bearer $API_KEY"
```

认证支持 `Authorization: Bearer <key>`，也可用 `x-api-key`；服务端会优先用 key 而不是 Cookie。写请求若带 `Origin`，非同源会被 403 `cross_origin_forbidden` 拒绝。缺凭据、key 已删或已过期时返回 401。

**“scoped” 的真实边界：** key 只在工作区层面隔离——它不能访问别的工作区，但本版本没有按接口、只读/读写、模型或资源的 scope。拿到 key 的持有者可以调用该工作区允许的 Cloud API 与 `/api/console` 管理路由（实现只为 API Key 认证设置 `role: "api_key"`，没有逐路由角色拦截）。因此把它交给可信的自动化服务，按完整工作区凭据保管；不要放进 Agent 的提示词、Session 的 `environment_variables` 或沙箱内的工具环境。

查看与停用：

```bash
curl -sS "$BASE/api/console/api-keys?page=1&page_size=100" \
  -H "Authorization: Bearer $API_KEY"
curl -sS -X DELETE "$BASE/api/console/api-keys/$KEY_ID" \
  -H "Authorization: Bearer $API_KEY"
```

列表响应是 `{data: [...], pagination: {page, page_size, total, total_pages, has_previous, has_next}}`（默认每页 10，最大 100；这里 `page` 从 1 开始，和 Cloud API 的 offset 分页不同），每项含 `expires_at`（UTC ISO 时间，`null` 为永不过期）。列表**不会**再给 token。创建可带 `expires_in_days`：1–365 的整数，或 `null`/省略永不过期；非法值 400 `invalid_expires_in_days`。过期 Key 的请求 401，过期行仍留在列表里，可撤销或轮换。删除响应 `{"id":"key_example","deleted":true}`；删除当前正在用的 key 后下一次请求即 401。仍未提供改名、scope、配额、到期提醒或双 Key 宽限期。

显式轮换用 `POST /api/console/api-keys/$KEY_ID/rotate`：

```bash
curl -sS -X POST "$BASE/api/console/api-keys/$KEY_ID/rotate" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"expires_in_days":null}'
```

响应 `{data, token, rotated_from}`：`data` 是新 id 的同名元数据，`token` 是新明文（仅此一次），`rotated_from` 是旧 id。服务端在同一事务删除旧行并插入新行，旧 Key 随即 401，**没有宽限期**，旧 id 不能再轮换。省略天数会保留原绝对到期时刻（已过期 Key 换出来仍过期），`null` 清为永不过期，1–365 从本次轮换时刻重算；非法天数 400 且不撤销旧 Key；未知 id 404 `api_key_not_found`。

两条切换路径：

- **先用并行新 Key 平滑切换。** 不调用 rotate，另建一把不同 `name` 的新 Key（名称允许重复，靠 `id`/`last4` 区分），把它部署到消费方并验证（可看 `last_used_at`），确认全部切换后再 DELETE 旧 `id`。期间两把 Key 都有效，便于回滚；若怀疑泄露，立即删除泄露 Key，不等切换。
- **用显式 rotate 立即替换。** 适合能同步更新单个密钥存储或消费方配置的场景；成功后必须马上换成新 token，旧 token 无法恢复，没有“保留旧 Key 验证新 Key”的宽限。多个脚本或节点无法原子换密时，用前一种并行方法，而不是把 rotate 当作可回滚步骤。

## 3. 配方二：一次性运行与周期调度

### 3.1 先看部署能写什么

`POST /api/console/deployments` 创建，`POST /api/console/deployments/:id` 局部更新。字段约束在创建和更新时相同：

| 字段 | 创建时 | 更新时 / 注意 |
|---|---|---|
| `name` | 必填，1–200 字符 | 可改，仍 1–200；不要求唯一 |
| `description` | 可选，截到 1000 字符 | 可改 |
| `agent_id` | 必填，必须属于本工作区且未归档 | 可改；归档 Agent 会在创建/更新时报错 |
| `environment_id` | 省略时用本工作区默认未归档环境；无默认则 400 | 可改；`""` 或 `null` 回到默认；必须未归档 |
| `prompt` | 默认 `""`，0–20000 字符 | 每次运行都发它；为空时运行时会用兜底提示“请按照部署配置执行本次任务。” |
| `interval_minutes` | 省略/`null`/`""` → `null`（一次性）；否则取整数必须在 1–10080 | 改为 `null` 清掉周期；其它值仍须在范围；非数字会被截断后校验 |
| `enabled` | 默认 `true`；传 `false` 才不启用 | 传 `false` 会清 `next_run_at`；具体见 3.3 |

唯一的定期规则是 `interval_minutes`，不支持 cron、指定日期、时区字段，也不能给每次运行准备不同 prompt（要换提示词就先改部署再跑）。创建响应是 `publicDeployment`：

```json
{
  "id": "dep_example",
  "type": "deployment",
  "name": "对账日报",
  "description": "每个周期读入对账文件",
  "agent_id": "agt_example",
  "agent_name": "对账助手",
  "environment_id": "env_example",
  "prompt": "读取 /data/input/recon.csv，把校验摘要写入 /data/output/report.md。",
  "interval_minutes": 60,
  "enabled": true,
  "last_run_at": null,
  "next_run_at": "2026-12-20T03:00:00.000Z",
  "created_at": "2026-12-20T02:00:00.000Z",
  "updated_at": "2026-12-20T02:00:00.000Z"
}
```

创建不会立即执行；响应里的 `next_run_at` 是按当前时间加周期估算的下一次。没有可用的默认环境会 400 `当前工作区没有可用环境。`；Agent/环境不存在或已归档会 404/400 类错误；`interval_minutes` 越界会 400 `interval_minutes 必须在 1–10080 之间。`。

### 3.2 一次性运行：`interval_minutes: null` 加手工 `/run`

```bash
curl -sS -X POST "$BASE/api/console/deployments" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{
    "name": "对账-本次手工",
    "agent_id": "agt_example",
    "description": "手动触发；不设定时器",
    "prompt": "读取 /data/input/recon.csv，把校验摘要写入 /data/output/report.md。",
    "interval_minutes": null
  }'
# 保存返回的 id 为 DEPLOYMENT_ID，然后触发一次
curl -sS -X POST "$BASE/api/console/deployments/$DEPLOYMENT_ID/run" \
  -H "Authorization: Bearer $API_KEY"
```

触发成功返回（HTTP 200；这里的 `session` 是新建的会话，节选）：

```json
{
  "session": {
    "id": "sess_example",
    "type": "session",
    "status": "idle",
    "title": "对账-本次手工",
    "agent": {"id": "agt_example", "version": 3},
    "environment_id": "env_example",
    "metadata": {"deployment_id": "dep_example"},
    "created_at": "2026-12-20T02:05:00.000Z"
  },
  "session_id": "sess_example"
}
```

- 新 Session 的 `metadata.deployment_id` 是部署 id；响应**没有**单独的 run id。记下 `session_id`，它就是这次运行最可靠的结果线索。
- 每次运行（手工或定时）都会新建 Session 并发送部署的 `prompt`。它不自动继承上次运行的对话、文件工作区或预算；需要跨运行延续的事实要自己设计（例如输出到外部系统，或由下一轮显式从数据源读入）。不要依赖部署替你保存会话历史。
- 触发同步创建 Session、插入 `deployment_runs` 运行记录、更新 `last_run_at`/`next_run_at`，然后发用户消息；返回 200 不代表本轮已完成，模型执行在后台继续。
- 该部署此前运行产生的 Session 还有 `queued`/`running` turn 时，再触发会 409 `该部署正在运行，请稍后再试。`。同一部署有一把进程内锁与数据库双查，防止重叠；不阻止你直接通过 Session API 另开会话。
- 即使部署已 `enabled:false`，`POST .../run` 仍会照源码执行（路由只检查部署存在，不检查 enabled）。所以停用并不能阻止持有 API Key 的人手工触发；真正停用要删除部署或收回凭据。
- 一次性部署即使 `enabled:true` 也不会被调度器挑中：调度查询要求 `interval_minutes IS NOT NULL`。它只能靠 `/run` 或你自己放在外部的定时器调用。

### 3.3 周期调度：`interval_minutes` + `enabled`

创建周期部署：

```bash
curl -sS -X POST "$BASE/api/console/deployments" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{
    "name": "对账小时报",
    "agent_id": "agt_example",
    "prompt": "读取 /data/input/recon.csv，把校验摘要写入 /data/output/report.md。",
    "interval_minutes": 60,
    "enabled": true
  }'
```

- 服务进程每 20 秒检查一次：选 `enabled=1`、`interval_minutes` 非空、`next_run_at` 非空且已到期的部署，逐个运行。因此不是准点 cron，触发延迟最长约 20 秒，取决于进程存活和上一条运行是否结束。
- 创建或更新后 `next_run_at` = 当前时间 + `interval_minutes` 分钟（只在启用且有周期时写）；首次运行不会立刻发生。可用 `/run` 先跑一次，但 `/run` 会把 `next_run_at` 推后为运行时刻加周期，周期运行的节奏随之改变。
- 服务停机期间到期的周期不会逐次补跑；恢复后下一次 tick 只对到期部署触发一次，再按运行时刻加周期。没有“错过几次补几次”。
- 每个部署同一时刻只允许一个运行在跑；若上一轮 turn 尚未结束，tick 不会重叠创建，等它结束后后续 tick 再试。周期频率别设得比任务耗时更短。
- 所有 tick 都在主进程内。多实例共享同一数据库不是受支持的分布式调度方式；本仓库按单机服务运行。

更新调度（局部字段，未传的保持不变）：

```bash
# 暂停：enabled=false → next_run_at 清空并停止被调度；不会取消已经在跑的 Session
curl -sS -X POST "$BASE/api/console/deployments/$DEPLOYMENT_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"enabled":false}'
# 恢复（周期部署）：enabled=true 会从当前时刻重新计算 next_run_at
curl -sS -X POST "$BASE/api/console/deployments/$DEPLOYMENT_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"enabled":true}'
# 改周期为 180 分钟
curl -sS -X POST "$BASE/api/console/deployments/$DEPLOYMENT_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"interval_minutes":180}'
```

注意 `enabled:true` 即使没有改周期也会重置 `next_run_at`（周期缺省取已有值，否则按 60 分钟计价——但 `interval_minutes` 仍为 `null` 的一次性部署只是被写上时间，调度查询会跳过它）。更新成功会根据 `enabled` 是否变化发出 `deployment.paused` / `deployment.unpaused`，否则发 `deployment.updated`。暂停不会取消已经在执行的 Session；要终止运行用 [Session 可靠性手册](session-reliability.md) 的取消流程。删除用 `DELETE /api/console/deployments/:id`，返回 `{"id":"dep_...","deleted":true}`；只删部署行，不级联删除 `deployment_runs` 或已建的 Session，也不会取消它们。

### 3.4 查看运行：别把 `deployment_runs.status` 当结果

```bash
curl -sS "$BASE/api/console/deployments?page=1&page_size=50" \
  -H "Authorization: Bearer $API_KEY"
```

响应节选（`pagination` 形如 `{page, page_size, total, total_pages, has_previous, has_next}`）：

```json
{
  "data": [
    {"id": "dep_example", "name": "对账小时报", "enabled": true,
     "interval_minutes": 60, "last_run_at": "2026-12-20T03:00:05.000Z",
     "next_run_at": "2026-12-20T04:00:05.000Z", "agent_id": "agt_example",
     "environment_id": "env_example", "prompt": "读取 /data/input/recon.csv，把校验摘要写入 /data/output/report.md。"}
  ],
  "runs": [
    {"id": "deprun_example", "deployment_id": "dep_example",
     "session_id": "sess_example", "status": "started",
     "created_at": "2026-12-20T03:00:05.000Z"}
  ],
  "pagination": {"page": 1, "page_size": 50, "total": 1, "total_pages": 1,
    "has_previous": false, "has_next": false}
}
```

- `runs` 是顶层数组，不是嵌在 `data` 里；每个返回的部署最多带**最近 3 条** `deployment_runs`，按创建时间倒序。没有独立的 `/deployments/:id/runs` 或全量历史端点。
- 运行记录字段只有 `id`、`deployment_id`、`session_id`、`status`、`created_at`。实现只写 `"started"` 或失败启动时的 `"failed: <message>"`，**不会**把 `started` 后续改成 completed/success。看到 `started` 不等于任务成功，也不等于 Session 已完成。
- 判断结果：拿 `session_id` 调 `GET /api/v1/cloud/sessions/$SESSION_ID`，看 `status`/`stop_reason`，或用事件轮询直到 `session.status_idle`（见 [事件 API](../reference/api-events-and-streaming.md) 与 [Session 可靠性手册](session-reliability.md)）。若 `session_id` 是 `null`（记录状态为 `failed: ...`），说明启动阶段就没建出 Session。
- 启动阶段抛出异常会被 `runDeploymentNow` 转成 `null`，路由一律回 409 `该部署正在运行，请稍后再试。`——这个 409 不只表示“真的正在运行”，也可能是创建 Session 失败（例如所绑 Agent 之后被归档）。若没有活动运行却持续 409，检查 Agent/Environment 是否已归档、默认环境是否存在；不要盲目重复触发。
- `/run` 成功响应无运行 id；从 `GET /deployments` 的 `runs` 按 `session_id` 找对应记录。列表默认 `page_size` 12，最大 100，分页数字用 `page`（从 1 开始）。

## 4. 配方三：Webhook 接收与 HMAC 校验

### 4.1 注册端点

```bash
curl -sS -X POST "$BASE/api/console/webhooks" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{
    "name": "对账完成回调",
    "url": "https://automation.example.test/hooks/yangcloud",
    "events": ["session.status_idled"],
    "enabled": true
  }'
```

创建响应的形状（节选；`secret` 必须保持机密）：

```json
{
  "id": "whk_example",
  "workspace_id": "ws_example",
  "name": "对账完成回调",
  "url": "https://automation.example.test/hooks/yangcloud",
  "events": ["session.status_idled"],
  "enabled": true,
  "secret": "whsec_<REDACTED>",
  "last_status": null,
  "last_delivery_at": null,
  "last_error": null,
  "disabled_reason": null,
  "deliveries": [],
  "deliveries_total": 0,
  "pending_deliveries": 0,
  "created_at": "2026-12-20T02:10:00.000Z",
  "updated_at": "2026-12-20T02:10:00.000Z"
}
```

| 可写字段 | 规则 |
|---|---|
| `name` | 必填，1–200 字符 |
| `url` | 必填，1–2000 字符且是合法 `http(s)` URL；仅创建/更新时校验语法，投递时还会做网络安全检查 |
| `events` | 省略时默认 `["session.status_idled"]`；必须是非空数组，去重后每项都在支持的 20 种事件里，否则 400 `events 必须是非空数组。` / `events 包含不支持的事件类型：<值>` |
| `enabled` | 创建时只有 `false` 会关，其它默认启用；更新可传布尔值启停 |

**secret 不是“只显示一次”：** 当前实现的 Webhook 对象会直接展开数据库行，`POST` 创建、`GET` 列表/单端点更新响应都带 `secret`。请限制谁能读 `/api/console/webhooks`，不要把响应写进日志或工单。系统只在投递时取出它签名，没有单独的 secret 查看/重置端点。可在更新时改 `name`、`url`、`events`、`enabled`，**没有**改 `secret` 的字段或接口。

支持的 Webhook 事件（20 种；订阅名和 SSE 事件名不同）：

| 类别 | 可订阅事件 |
|---|---|
| Session（7） | `session.created`、`session.updated`、`session.archived`、`session.deleted`、`session.status_run_started`、`session.status_idled`、`session.status_rescheduled` |
| Agent（3） | `agent.created`、`agent.updated`、`agent.archived` |
| Deployment（4） | `deployment.created`、`deployment.updated`、`deployment.paused`、`deployment.unpaused` |
| Environment（4） | `environment.created`、`environment.updated`、`environment.archived`、`environment.deleted` |
| Memory store（2） | `memory_store.created`、`memory_store.deleted` |

例如 SSE 的 `session.status_idle` 对应 Webhook 的 `session.status_idled`，`session.status_running` 对应 `session.status_run_started`。不存在 `deployment.run_succeeded`、`session.status_terminated` 这类可订阅项（后者在代码里有映射但不在目录里，订阅会 400）。

### 4.2 投递信封与签名：按原始字节验

Webhook 每次尝试发送的 JSON 形状固定，不内嵌完整 Session：

```json
{
  "id": "whe_example",
  "created_at": "2026-12-20T03:10:05.000Z",
  "type": "event",
  "data": {"id": "sess_example", "type": "session.status_idled"}
}
```

HTTP 头（名称大小写不敏感，Node 里读小写）：

| 请求头 | 含义 |
|---|---|
| `webhook-id` | 等于信封 `id`、outbox 行 id（`whe_...`）；同一事件的每次重试相同 |
| `webhook-timestamp` | 本次尝试的 Unix 秒字符串；重试会重新生成，所以每次都不同 |
| `webhook-signature` | `v1,<Base64(HMAC-SHA256)>`；下面给出验证算法 |
| `webhook-event-type` | 业务事件名，例如 `session.status_idled`（等于 `data.type`） |
| `content-type` / `user-agent` | `application/json; charset=utf-8` / `YangCloudAgents-Webhook/2.0` |

签名算法（与 `signWebhook` 一致）：

```text
key       = Base64Decode(secret 去掉前缀 "whsec_")
signature = "v1," + Base64( HMAC-SHA256( key, webhook-id + "." + webhook-timestamp + "." + raw_request_body ) )
```

密钥是 `whsec_` 后接 Base64 文本；验签时必须先做 Base64 **解码**再用所得字节作 HMAC key。必须对收到的原始请求字节计算 HMAC，不能先 `JSON.parse` 再重新 `JSON.stringify`（空白、键顺序和转义都会变）。时间戳窗口（例如 5 分钟）是接收方自己的防重放策略，服务端不替你拒绝旧时间戳；同一事件重试的 `webhook-id` 不变，用它做幂等去重，用 `webhook-timestamp` 做时间窗检查。

以下接收器只用 Node.js 内置模块，**保留原始 Buffer**，先验签再解析，并在真正处理前按 `webhook-id` 持久去重：

```javascript
import http from "node:http";
import crypto from "node:crypto";

const SECRET = process.env.WH_SECRET;           // "whsec_..."，来自受控密钥存储
const MAX_BODY = 1024 * 1024;                   // 本示例的接收体上限，不是产品承诺
const WINDOW_S = 300;

function verifyRaw(raw, headers) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  const sig = headers["webhook-signature"];
  if (typeof id !== "string" || typeof ts !== "string" || typeof sig !== "string") return false;
  const nowS = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(Number(ts)) || Math.abs(nowS - Number(ts)) > WINDOW_S) return false;
  const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const prefix = id + "." + ts + ".";
  const expected = "v1," + crypto.createHmac("sha256", key).update(prefix).update(raw).digest("base64");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const seen = new Set();                         // 仅演示：生产必须换成持久唯一约束
function enqueueLocally(event) { /* 接入你的持久队列；不要在确认入队前回 2xx */ }

http.createServer((req, res) => {
  if (req.method !== "POST") { res.writeHead(405); res.end(); return; }
  const chunks = []; let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) { req.destroy(); return; }
    chunks.push(chunk);
  });
  req.on("end", () => {
    const raw = Buffer.concat(chunks);
    if (!verifyRaw(raw, req.headers)) { res.writeHead(401); res.end("invalid signature"); return; }
    let event;
    try { event = JSON.parse(raw.toString("utf8")); }
    catch { res.writeHead(400); res.end("invalid json"); return; }
    // 用持久数据库的 UNIQUE(webhook_id) 代替下面的内存 Set：
    // BEGIN; INSERT OR IGNORE INTO webhook_inbox(webhook_id, payload) ...; COMMIT;
    // 只有 rowCount > 0 才继续把事件放入自己的可靠队列，然后再回 2xx。
    if (seen.has(event.id)) { res.writeHead(200); res.end("duplicate"); return; }
    seen.add(event.id);
    enqueueLocally(event);                        // 示例函数：持久入队，不是 YangCloud 的 API
    res.writeHead(202); res.end("accepted");
  });
}).listen(8787, "127.0.0.1", () => console.log("webhook receiver on :8787"));
```

`seen` 需在真实实现里换成带唯一约束的表（例如 `webhook_inbox(webhook_id PRIMARY KEY, payload, received_at)`），**在回 2xx 之前**提交，之后异步处理并再做业务幂等。只放内存 Set 重启会丢；先回 2xx 再写数据库会在两者之间崩溃时永久漏掉这条通知，不能指望系统自动重放最终失败事件；人工单次重投也仍可能重复或失败，不能代替持久幂等。

### 4.3 网络安全与本地测试

`url` 创建时只检查是 `http(s)`。真正投递时服务端会解析主机名，只要任一解析结果是私网/回环/链路本地等非公网地址，就不发送并**自动停用**该端点，写 `disabled_reason`（例如“接收地址解析到非公网 IP，已自动暂停该 Webhook。”）；投递 socket 固定使用已检查的地址，防止 DNS rebinding；**不跟随 3xx 重定向**，收到重定向会记录失败、自动停用并写 `disabled_reason`。内嵌 ``username:password@`` 的 URL 也会被拒绝。因此本地回调地址 `http://127.0.0.1:8787/...` 在默认配置下不会收到请求。

仅为了在开发机测试，可在**只用于本地开发**的服务进程里设 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 后重启（实现只认值 `"1"`），再把测试端点 URL 指向回环地址，例如 `http://127.0.0.1:8787/`。不要在生产设这个变量，否则签名请求可能被引导到内网/回环上的其他服务。投递有默认 30 秒超时（环境变量 `YANGCLOUD_WEBHOOK_TIMEOUT_MS` 可夹在 100–30000，默认 worker 轮询 1 秒）；接收端应在超时内读完整请求体并回 2xx。自动停用的端点要检查 `disabled_reason`，修好地址或规则后用 `POST /api/console/webhooks/:id` 传 `{"enabled":true}` 重新启用；若根因未解，下一个事件还会再次触发停用。

## 5. 观察、停用与轮换

### 5.1 观察投递

```bash
curl -sS "$BASE/api/console/webhooks?page=1&page_size=100" \
  -H "Authorization: Bearer $API_KEY"
curl -sS "$BASE/api/console/webhooks/$WEBHOOK_ID/deliveries?page=1&page_size=50" \
  -H "Authorization: Bearer $API_KEY"
```

列表给每个端点附 `deliveries`（**最近 3 条**，不是 100）、`deliveries_total`、`pending_deliveries`、`last_status`、`last_delivery_at`、`last_error`、`disabled_reason`；顶层还有工作区 `summary: {enabled, pending, deliveries}`。完整尝试历史走 `/webhooks/:id/deliveries`，`page` 从 1 开始，`page_size` 默认 10、最大 100，最新在前。每条记录：

```json
{
  "id": "whd_example",
  "webhook_id": "whk_example",
  "event_type": "session.status_idled",
  "event_id": "whe_example",
  "attempt": 2,
  "status_code": 202,
  "ok": true,
  "duration_ms": 37,
  "error": null,
  "created_at": "2026-12-20T03:10:14.000Z"
}
```

`event_id` 是 outbox 行 id，等于发送的 `webhook-id` 与信封 `id`；同一事件重试看到多条记录，`event_id` 相同而 `attempt` 递增、`id` 是每次尝试的不同 `whd_`。返回的 `ok` 是布尔值（不是 0/1）。这些查询只读记录，不含请求/响应正文。

### 5.2 重试与故障的真实语义

| 接收情况 | 结果 |
|---|---|
| 任意 2xx（200、202 等） | 本次尝试记为成功（`ok:true`），outbox 置 `delivered`，不再投递；端点 `last_error`/`disabled_reason` 清空 |
| 3xx 重定向 | 不跟随，不成功，outbox 直接 `failed`，端点立即 `enabled` 置假并写 `disabled_reason` |
| 其它非 2xx（如 400/500） | 只要还有尝试次数就保持 `pending` 并重试；超时、可重试网络错误同理；用尽则 `failed` |
| 4xx 参数错误 | 当前实现**不会**因其是 4xx 就永久失败；仍会重试到最多 3 次，应尽快修接收端而不是等它自行消失 |
| 非公网/私网目标等安全拒绝 | 不发送，记录失败尝试并自动停用端点 |

- 每次 outbox 行最多 `max_attempts=3` 次（创建时写入 3）。第一次失败后随机等约 **5–10 秒**，第二次失败后约 **10–20 秒**再试；测试环境可用 `YANGCLOUD_WEBHOOK_RETRY_SCALE` 缩短等待，生产不要依赖这个调快节奏。
- 重试沿用同一个 `webhook-id` 和同一份原始事件体，只换 `webhook-timestamp` 并重新签名。worker 每约 1 秒轮询；进程崩溃后从 SQLite 恢复 `pending` outbox。若 HTTP 已送达但记录状态前崩溃，可能再次投递：**at-least-once，不是 exactly-once**，也不保证跨事件的投递顺序。
- 没有手工重试/重放 API、没有测试 ping、没有自定义 payload 模板或自定义请求头。要重驱业务流程，只能由接收方用已持久化的事件做幂等补偿或重新调用相应 API。想在接收端“拒绝后重来几次”不要超过超时窗口，且必须能处理重复。
- 业务事件在触发时同步写 outbox；只有当时 `enabled` 为真且 `events` 包含该类型的端点才会得到新行。worker 的待投查询本身不再按端点 `enabled` 过滤，所以**把端点设为 `enabled:false` 只能阻止以后新入队，已经 pending 的重试仍可能继续到达**；要立刻停止这些投递，只能删除端点（其未完成 outbox 因 JOIN 不到端点而不会再被领取；配置和 API 可见历史也会消失）。停用不是“立即撤销在途请求”的原子操作。

### 5.3 暂停、恢复、删除与轮换 secret

```bash
# 停用：阻止以后的新事件入队；不会召回已在重试队列里的投递
curl -sS -X POST "$BASE/api/console/webhooks/$WEBHOOK_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"enabled":false}'
# 修复接收端后恢复；enabled=true 清 disabled_reason，但不会补发停用期间或已失败的投递
curl -sS -X POST "$BASE/api/console/webhooks/$WEBHOOK_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"enabled":true}'
# 删除（硬删端点配置；不取消旧 API 已产生的业务状态）
curl -sS -X DELETE "$BASE/api/console/webhooks/$WEBHOOK_ID" \
  -H "Authorization: Bearer $API_KEY"
```

恢复端点不会回放历史，也没有改变 secret 的更新字段。**没有签名密钥轮换端点**；要轮换密钥，按下面做整端点替换：

1. 新建一个同名或新名端点，`url` 和 `events` 与旧端点相同。需要暂缓投递可先 `enabled:false`；记下新 `secret`。这时旧端点仍在跑。
2. 把接收端配置成过渡期接受**两把 secret**（或两个端点并行到不同 URL，各自验签）。只换旧端点的 `secret` 做不到。
3. 启用新端点（若创建时禁用，就 `POST /webhooks/:id {"enabled":true}`）。启用后新业务事件可能同时命中新旧两个端点，各自生成不同的 outbox id 与 `webhook-id`；接收端不能只按 `webhook-id` 认为这是重试，业务处理和去重必须容忍两份内容相同但 id 不同的事件，或者尽快进入下一步减少重叠窗口。
4. 停用旧端点，等其 `pending_deliveries` 归零（或用投递列表确认不再重试）再删除旧端点。注意停用不阻止旧 pending 投递，所以过渡期接收端必须同时能验两把 secret。
5. 过渡结束，从接收端移除旧 secret，确认新端点 `deliveries` 有成功记录再清理旧配置。

如果只是 URL 小幅更改且密钥没泄露，可通过更新 `url` 保留同一 secret；这不算密钥轮换。怀疑 secret 泄露才需要上面整组重建，并留意过渡期重复事件。删除或禁用不会取消任何正在执行的部署或 Session。

## 6. 端到端闭环与幂等消费

把上面三块连起来，一个可执行的作业流程如下（所有 ID 都由上一步响应或你的数据库保存）：

1. 用控制台 Cookie 创建工作区 API Key，把 token 存进调用方的密钥存储；之后示例只用 `$API_KEY`。
2. 注册一个订阅 `session.status_idled`（或再订阅 `deployment.*` 只为审核配置变更）的 Webhook，按 4.2 写验签接收器。若只关心部署产生的事件，可在收到通知后查 `GET /api/v1/cloud/sessions/$SESSION_ID` 的 `metadata.deployment_id` 是否等于你的部署 id——本版本 Webhook 事件不会自动过滤到单个部署。
3. 创建一次性部署（`interval_minutes:null`）或周期部署（设 `interval_minutes` 并 `enabled:true`）。一次性部署用 `POST .../run` 触发并保存返回的 `session_id`；周期部署等 `next_run_at` 到期。
4. 接收器对每次 POST 保留原始 Buffer → 验签 → 校验时间窗 → 从 `id` 去重。不要只用 `JSON.parse` 后再序列化的结果验签。
5. 在事务里把 `(webhook-id, payload)` 写入自己的唯一收件表（用一个 `PRIMARY KEY` 或唯一索引保证重放不新增），只在提交后回 2xx；另一个进程从收件表异步处理。去重表要跨重启保留。
6. 处理事件时调用 Session API 看 `status` 与 `stop_reason`。`session.status_idled` 只表示“有一次状态迁移到空闲”，不是成功信号：`stop_reason.type` 可能是 `error`、`budget_reached`、`cancelled` 等。只有 `end_turn` 是正常完成；其余按 [Session 可靠性手册](session-reliability.md) 决定是否重新发消息或提醒人，系统不会替你重试失败的模型调用。
7. 需要外部副作用（写业务库、发通知）时，把 `webhook-id`/`event.id` 作为业务幂等键的一部分持久化，执行与记录结果同一事务；不要假定“只执行一次”。若事件是在不同端点并行送达，还会有不同 `webhook-id` 的重复内容，所以用你的业务幂等键（例如 `deployment_id + session_id + action`）而不仅是 `webhook-id`。

### 6.1 失败与重试决策表

| 现象 | 含义 | 处理 |
|---|---|---|
| 建立 key 返回 401 | 当前 Cookie/旧 key 无效 | 重新登录控制台或用有效 key；删 key 后旧 token 立即 401 |
| `/deployments` 创建 400 `interval_minutes...` | 周期不在 1–10080 或不是可截断数字 | 改成整数分钟；一次性用 `null` |
| `/deployments/:id/run` 409 | 同部署有 queued/running turn；也可能是运行创建抛错（消息相同） | 用 GET `sessions/:id` 或 `runs` 查是否真在跑；排除 Agent/环境归档后再试，别循环触发 |
| GET 部署的 `runs[].status` 是 `started` | 只说明运行已登记，不是成功 | 拿 `session_id` 查 Session 状态/事件与 `stop_reason` |
| 部署下次时间没到 | 调度器每 20 秒轮询、停机不逐次补跑 | 等 `next_run_at`；要立刻做就 `/run`（会把下次推后） |
| Webhook 端点 `enabled:false` 且有 `disabled_reason` | 投递触发了 SSRF/重定向/私网自动暂停，或你手动关的 | 改公网 HTTPS URL、不返回 3xx；然后 `{"enabled":true}` 清原因并重新观察 |
| 端点 `enabled:true` 但 `pending_deliveries>0` 或 `last_error` 非空 | 正在重试或已耗尽 | 先修接收端；控制台可列出最终失败的 outbox 事件，确认端点已启用后逐条“重新投递”，每次仅增加一次尝试，仍失败会回到最终失败；这不同于排障用的 `/deliveries` 历史，不保证成功 |
| 同一 `webhook-id` 收到多次 | 至少一次投递或重试/崩溃恢复 | 持久按 `webhook-id` 去重；多数情况下第一次已经处理过，回 2xx 即可 |
| 同一业务事件的不同 `webhook-id` | 可能来自两个并行订阅端点 | 用业务幂等键（`session_id` + 你的动作）合并；不是服务端重试 |

生成部署和 Webhook 后可先做最小演练：用测试 Agent 和一个立即结束的 prompt，在测试环境设 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 把回调指向本地接收器，`POST /run` 后观察服务器日志的 `202`、`/deliveries` 的 `attempt=1`。不要把这条测试链路带进生产工作区；测试完清掉部署、端点与 API Key（`DELETE` 部署、Webhook、`/api/console/api-keys/:id`），并检查是否有遗留的测试 Session 需要归档或删除。

## 7. 上线最后一遍

- [ ] API Key 只存在调用方密钥存储中；知道它是工作区全权凭据，不是只读/按资源 scope。
- [ ] 轮换用“新建→切换→验证→删除”，没有假装存在的 rotate 接口；删后旧请求 401 已演练。
- [ ] 部署创建后没有立即跑是预期；一次性必须 `/run`；周期用 `enabled:true` + `interval_minutes`，知道通常有最多约 20 秒延迟且停机不会逐次补跑。
- [ ] 每次运行是新 Session（`metadata.deployment_id` 标记），没有共享对话上下文；`deployment_runs.status` 不是执行结果，用 `session_id` 查 Session 与事件。
- [ ] `run` 成功不等于任务成功；运行中手工 `/run` 会 409；停用部署不会取消正在执行的 Session。
- [ ] Webhook URL 公网可达且无 3xx；不要生产启用 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE`；代码里拒绝私网并自动停用。
- [ ] 接收端按原始字节、Base64 解码后的 secret 做 HMAC，比较用 `timingSafeEqual`，检查时间戳窗；按 `webhook-id` 在持久唯一表中防重。
- [ ] 知道自动最多 3 次尝试、at-least-once；最终失败仅能按已启用端点逐条人工确认增加一次尝试，无批量/测试 ping/密钥轮换；停用不撤回 pending 且会阻止人工重投；GET 响应含 secret 要保护。
- [ ] 测试工作区中的演练端点、部署、key 与 Session 已清理或归档，相关 secret 已从接收端移除。

相关阅读：[自动化 API 参考](../reference/api-automation.md) · [控制台 API 参考](../reference/console-api.md) · [API 约定](../reference/api-conventions.md) · [Session 可靠性手册](session-reliability.md) · [Agent 编写指南](agent-authoring.md) · [Environment 配置手册](environment-cookbook.md) · [事件与流式](../reference/api-events-and-streaming.md) · [README](../README.md)
