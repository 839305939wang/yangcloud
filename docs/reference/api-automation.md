# 自动化 API：定时部署、API Key 与 Webhook

> 基线 v4.2.0；API Key 按 v4.12.0、Webhook 最终失败事件人工重投按 v4.14.0 更新；v4.18.0 说明 Agent 复制的自动化边界 · 2026-12-21 · 本页说明通过控制台 BFF 管理定时部署、立即运行、API Key、Webhook 端点与投递记录的精确契约，以及调度、签名、重试和自动停用的边界。返回 [文档中心](../README.md)。相关：[控制台 API 参考](./console-api.md) · [API 约定](./api-conventions.md) · [Webhook 架构](../architecture/webhooks.md) · [Session API](./api-sessions.md) · [事件与流式输出](./api-events-and-streaming.md)。

## 1. 先确认接口面与鉴权

> **v4.18.0 Agent 复制与自动化**：自动化可以调用公开 `POST /api/v1/cloud/agents/:id/duplicate`（请求体可选 `name`）从现有 Agent 的当前配置派生独立角色，见 [Agents §7.8](./api-agents.md)。副本不继承部署/定时任务、API Key、旧会话或历史版本；它发既有的 `agent.created` Webhook，订阅端仍按原有事件筛选与签名验证接收（不是新事件类型）。失败不会部分创建，重试前先查当前 Agent 列表确认是否已有同名副本；本页没有新增控制台自动化端点或去重机制。


部署、API Key 和 Webhook 的管理接口**只存在于控制台 BFF**，前缀是 `/api/console`：

| 能力 | 路径 | 所属接口面 |
| --- | --- | --- |
| 定时部署的创建、更新、删除、立即运行、运行预览 | `/api/console/deployments…` | Console BFF |
| API Key 的列表、创建、到期、轮换、吊销 | `/api/console/api-keys…` | Console BFF |
| Webhook 端点与投递记录 | `/api/console/webhooks…` | Console BFF |
| 请求日志元数据 | `/api/console/observability/logs` | Console BFF |
| Session、事件、Agent、Environment 等核心资源 | `/api/v1/cloud/…` | Cloud API |

**Cloud API 没有部署、API Key 或 Webhook 端点**（例如 `/api/v1/cloud/deployments` 并不存在）。Console BFF 与 Cloud API 共享数据库、领域服务和当前工作区身份，但它是控制台自用的第一方产品 API，字段可能随界面需要调整；长期脚本应尽量使用它的稳定资源字段并做容错。

鉴权方式与 Cloud API 相同：`Authorization: Bearer $API_KEY`、`x-api-key: $API_KEY`，或已登录浏览器的 cookie。API Key 只代表创建它的工作区；跨工作区的 ID 一律 404。浏览器用 cookie 发非 GET 请求会受同源校验约束，服务端脚本应直接带 Bearer 头调用。完整错误信封、安全头和请求体 4 MiB 上限见 [API 约定](./api-conventions.md) 与 [错误参考](./api-errors.md)。

控制台集合接口使用**从 1 开始的页码**：`page` 最小 1，`page_size` 按端点有不同默认值和上限。响应形如 `{ "data": [...], "pagination": { "page": 1, "page_size": 12, "total": 3, "total_pages": 1, "has_previous": false, "has_next": false } }`。非法页码/页大小返回 400；不要把它和 Cloud API 的 `limit` + 从 0 开始的 `page` offset 混用。

```bash
# 所有示例都把密钥放在环境变量里；不要把真实密钥写进命令历史或提交到仓库。
curl -sS "$BASE/api/console/deployments?page=1&page_size=12" \
  -H "Authorization: Bearer $API_KEY"
```

## 2. 部署对象

`publicDeployment` 的字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `dep_…` |
| `type` | string | 恒为 `deployment` |
| `name` | string | 1–200 字符 |
| `description` | string | 最多 1000 字符，缺省 `""` |
| `agent_id` | string | 本工作区未归档 Agent 的 ID |
| `agent_name` | string | 读取时按当前 Agent 行查询得到，不是创建时的快照；Agent 行找不到时为 `""` |
| `environment_id` | string \| null | 创建时绑定；本版本创建必有一个有效环境 |
| `prompt` | string | 每次运行提交给 Session 的提示，最多 20000 字符，缺省 `""` |
| `interval_minutes` | number \| null | 周期（分钟），1–10080；`null` 表示只可手动运行 |
| `enabled` | boolean | 是否允许自动调度；手动运行不看它 |
| `last_run_at` | string \| null | 最近一次触发（含启动失败）的时间 |
| `next_run_at` | string \| null | 下次自动触发时间；只是计划时间，不是保证 |
| `created_at` / `updated_at` | string | 时间戳 |

部署不是 Agent 的版本快照：每次运行会以 `deployment.agent_id` 调用创建 Session，Session 再按当时的 Agent 内容生成自己的 `agent_snapshot`。因此修改 Agent 会影响之后的部署运行，但不会改变已创建 Session 的快照。部署的标题、提示词等改动也只影响之后触发的运行。

## 3. 部署端点

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `GET /api/console/deployments` | 分页列出部署，并带每项最近最多 3 次运行的平铺预览 | `{ data, runs, pagination }` |
| `POST /api/console/deployments` | 创建部署（**200**） | `publicDeployment` |
| `POST /api/console/deployments/:id` | 部分更新；不是 PATCH | `publicDeployment` |
| `DELETE /api/console/deployments/:id` | 删除部署定义 | `{ id, deleted: true }` |
| `POST /api/console/deployments/:id/run` | 立即运行一次 | `{ session, session_id }` |

没有 `GET /deployments/:id` 详情、没有完整运行历史端点、没有取消运行或暂停运行的单独动作（`enabled: false` 即暂停自动调度）。

### 3.1 创建字段与校验

| 请求字段 | 必填 | 规则与默认 |
| --- | --- | --- |
| `name` | 是 | 字符串 1–200 字符；非法长度 400，例如 `name 长度必须在 1 到 200 之间。` |
| `agent_id` | 是 | 必须属于当前工作区且 `archived_at IS NULL`；否则 404 `Agent 不存在。` |
| `environment_id` | 否 | 省略（或空字符串/null）时取当前工作区 `is_default=1` 且未归档、按 `created_at ASC` 第一个环境；没有则 400 `当前工作区没有可用环境。`。显式提供时必须存在、属于当前工作区且未归档，否则 404 `Environment 不存在。` |
| `prompt` | 否 | 字符串 0–20000 字符；省略或 null 为 `""` |
| `description` | 否 | 字符串化后截断到 1000 字符；缺省 `""`，超长不报错 |
| `interval_minutes` | 否 | `null`/省略/空串表示无周期；否则 `Math.trunc(Number(n))` 后必须在 1–10080，否则 400 `interval_minutes 必须在 1–10080 之间。`。小数会被截断（如 1.9 → 1），不要依赖这一点 |
| `enabled` | 否 | 省略时默认启用；按 truthy/falsy 转成 0/1，不要求严格布尔 |

`next_run_at` 在创建时这样决定：`interval_minutes` 非空且 `enabled` 为真 → 当前时间 + 周期分钟；否则为 `null`。`last_run_at` 初始为 `null`。

```bash
curl -sS -X POST "$BASE/api/console/deployments" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"每日巡检","agent_id":"$AGENT_ID","prompt":"检查昨日指标并输出摘要","interval_minutes":1440}'
```

```json
{
  "id": "dep_…",
  "type": "deployment",
  "name": "每日巡检",
  "description": "",
  "agent_id": "agent_…",
  "agent_name": "巡检助手",
  "environment_id": "env_general",
  "prompt": "检查昨日指标并输出摘要",
  "interval_minutes": 1440,
  "enabled": true,
  "last_run_at": null,
  "next_run_at": "2026-12-21T08:00:00.000Z",
  "created_at": "2026-12-20T08:00:00.000Z",
  "updated_at": "2026-12-20T08:00:00.000Z"
}
```

创建成功会发出 `deployment.created` webhook 事件。

### 3.2 部分更新与 `next_run_at` 重算

`POST /api/console/deployments/:id` 只修改请求里出现的字段，可更新 `name`、`agent_id`、`environment_id`、`prompt`、`description`、`interval_minutes`、`enabled`，校验规则同创建。`environment_id` 传空字符串/null 会重新落到默认环境。更新时提供的 Agent、Environment 仍必须属于当前工作区且未归档；修改已归档 Agent 的部署会 404。

请求带 `interval_minutes` 时：若新周期非空且**生效的** `enabled` 为真 → `next_run_at = now + 新周期`；否则 `next_run_at = null`。请求带 `enabled` 时（即使值没有变化）：为真 → `next_run_at = now + (本次传入的周期 ?? 已有周期 ?? 60) 分钟`；为假 → `next_run_at = null`。

由此有两个容易踩的实现细节：

- 把一个 `interval_minutes: null` 的部署设为 `enabled: true`，接口仍会把 `next_run_at` 写成约 60 分钟后；但调度查询要求 `interval_minutes IS NOT NULL`，所以它**不会自动运行**，只有手动运行会触发。
- 请求只带 `enabled: true` 也会重置已有周期部署的 `next_run_at`（从当前时间重新加周期），可能把已接近的下一次触发推后。

更新成功后：`enabled` 由真变假发出 `deployment.paused`，由假变真发出 `deployment.unpaused`；其他情况发出 `deployment.updated`。不会取消已经在运行的 Session 或 turn。

```bash
curl -sS -X POST "$BASE/api/console/deployments/$DEPLOYMENT_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"enabled":false}'
```

### 3.3 删除

`DELETE /api/console/deployments/:id` 直接删除当前工作区的部署行并返回 `{ "id": "dep_…", "deleted": true }`。它不校验存在性，也不级联删除 `deployment_runs` 或已创建的 Session；没有 `deployment.deleted` webhook 事件。删除后，已排队但尚未投递的 `deployment.created` 等事件仍可能送达订阅端。

## 4. 立即运行、运行记录与状态

### 4.1 `POST /api/console/deployments/:id/run`

成功时返回 200：

```json
{
  "session": { "id": "sess_…", "type": "session", "status": "idle", "…": "…" },
  "session_id": "sess_…"
}
```

`session` 是 `sessionPublic` 的完整 Session 对象。立即运行的行为：

- **不要求 `enabled` 为真**；已暂停的部署仍可手动运行。
- 用 `deployment.agent_id`、`deployment.environment_id` 创建 Session，标题取部署名前 120 字符，`metadata` 中带 `{ "deployment_id": "dep_…" }`。
- 插入一条 `deployment_runs`，`status` 为 `started`；把部署的 `last_run_at` 设为当前时间，`next_run_at` 设为 `interval_minutes ? now + interval : null`（即使部署被禁用，也会重算），并更新 `updated_at`。
- 通过正常的 Session 用户消息路径提交 `deployment.prompt`；若提示词为空，使用 `请按照部署配置执行本次任务。`。
- 返回的 `started` 只表示 Session 已创建且提示已提交，**不表示任务执行成功**；后续用 `session_id` 查看 [Session API](./api-sessions.md) 与 [事件流](./api-events-and-streaming.md)。

以下情况返回 409 `该部署正在运行，请稍后再试。`：

1. 当前 Node 进程内同一部署正在执行 `runDeploymentNow`（进程内 `Set` 去重）；
2. 数据库里该部署的某条 `deployment_runs` 所关联 Session 仍有 `turns.status IN ('queued','running')` 的 turn；
3. 创建 Session 或提交提示时抛错。该错误被捕获并写成一条 `deployment_runs`：`session_id = null`、`status = "failed: " + 错误消息前 120 字符`，路由仍返回同一个 409 消息。例如 Agent 已归档、环境不可用或没有可用默认环境都会落到这里。

手动运行会重新安排下一次周期；若 `interval_minutes` 为 null 则把 `next_run_at` 清空。

### 4.2 运行记录能从哪里看

`GET /api/console/deployments?page=1&page_size=12` 除 `data` 外还返回 `runs`：按 `data` 中部署的顺序，把**每个部署最近最多 3 条** `deployment_runs` 平铺在一起，均按 `created_at DESC, rowid DESC`。它不是全量运行历史，也没有 `runs` 的 `total` 或分页。

```json
{
  "data": [
    {
      "id": "dep_…", "type": "deployment", "name": "每日巡检",
      "agent_id": "agent_…", "environment_id": "env_general",
      "interval_minutes": 1440, "enabled": true,
      "last_run_at": "2026-12-20T08:00:03.000Z",
      "next_run_at": "2026-12-21T08:00:03.000Z"
    }
  ],
  "runs": [
    {
      "id": "deprun_…",
      "deployment_id": "dep_…",
      "session_id": "sess_…",
      "status": "started",
      "created_at": "2026-12-20T08:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "page_size": 12, "total": 1, "total_pages": 1, "has_previous": false, "has_next": false }
}
```

`runs[].status` 只有两种形态：`started`，或 `failed: <消息前 120 字符>`。失败但已创建 Session 的路径可能先后留下记录；如果 `sendPromptToSession` 在 `started` 行插入之后抛错，还会再插入一条 `session_id: null` 的失败行。不要把它当成严格一次运行一行的审计账本。

没有完整的部署运行列表、运行详情、手工取消或手工重试 API。要追查某次运行，只能用 `session_id` 读取 Session 事件与状态；`session_id` 为 null 的失败只有截断后的错误摘要。

## 5. 自动调度器真正做什么

服务进程启动后有一个 `setInterval(..., 20_000)`（第一次 tick 在约 20 秒后）。每次 tick 查询：

```text
enabled = 1 AND interval_minutes IS NOT NULL AND next_run_at IS NOT NULL AND next_run_at <= now
```

对每条命中的部署调用与“立即运行”相同的 `runDeploymentNow`。因此：

- 只有**周期非空且已启用**的部署会进入自动调度；没有 cron 表达式、时区字段、开始/结束日期或单次未来时刻。
- `next_run_at` 到点才触发，触发后按实际开始时间重算为 `now + interval`，不是固定整点对齐；`next_run_at` 只是计划时间，进程未运行或线程繁忙时可能延后。
- 停机期间错过的多个周期**不会补跑**；恢复后第一个 tick 最多为每个到期部署启动一次，然后按当前时间重排下一次。
- 单次运行失败不会即时重试；若部署有周期，`next_run_at` 仍会被推进到下一次周期。要即时重试只能再手动 `POST …/run`。
- 调度是同一 Node 进程内的定时器，没有跨进程锁或 leader 选举；多个服务进程共享同一数据库时可能重复触发，部署应运行在单调度进程的自托管拓扑中。
- 调度使用内部系统上下文创建工作区 Session；这些自动运行同样会产生 `session.*` webhook 事件。

## 6. API Key 管理

### 6.1 端点

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `GET /api/console/api-keys` | 分页列出密钥元数据，默认 10、最大 100，按 `created_at DESC, rowid DESC` | `{ data, pagination }` |
| `POST /api/console/api-keys` | 创建密钥（**200**），可指定 `expires_in_days` | `{ data, token }` |
| `POST /api/console/api-keys/:id/rotate` | 同一事务以同名新 Key 替换旧 Key，可重置期限 | `{ data, token, rotated_from }` |
| `DELETE /api/console/api-keys/:id` | 吊销密钥 | `{ id, deleted: true }` |

列表项为 `id`、`name`、`prefix`、`last4`、`created_at`、`last_used_at`、`expires_at`，**永远不返回**完整 token 或哈希。`id` 形如 `key_…`，`last_used_at` 初始为 `null`，之后只有成功的 API Key 鉴权才更新；`expires_at` 为 ISO 绝对时间或 `null`（永不过期）。到期行仍保留在列表，只有有效且未过期的 Key 才能通过认证。

### 6.2 创建与到期

创建时可省略请求体或传 `{ "name": "CI 报表" }`；可选 `expires_in_days` 必须是整数 1–365 或 null，省略/null 永不过期。`name` 是 1–100 字符，缺省或 null 时为 `未命名 API Key`。非法 `expires_in_days` 返回 400 `invalid_expires_in_days`，不插入记录。服务端生成 `yc_live_` 加 48 位十六进制随机字符的 token，只保存 SHA-256 摘要；`prefix` 是前 14 字符，`last4` 是后 4 字符。

```bash
curl -sS -X POST "$BASE/api/console/api-keys" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"CI 报表","expires_in_days":30}'
```

```json
{
  "data": {
    "id": "key_…",
    "name": "CI 报表",
    "prefix": "yc_live_ab12cd",
    "last4": "9f0e",
    "created_at": "2026-12-21T08:10:00.000Z",
    "last_used_at": null,
    "expires_at": "2027-01-20T08:10:00.000Z"
  },
  "token": "yc_live_…"
}
```

### 6.3 轮换、撤销与边界

**明文 `token` 只在创建或轮换响应里出现这一次**，之后无法取回。轮换响应 `data` 是新 Key 元数据，`token` 是新明文，`rotated_from` 是旧 id；旧行与旧 token 立即失效，新 token 可立即使用。请求体 `expires_in_days` 省略时保留原绝对到期时刻（已过期 Key 轮换后仍过期），null 清为永不过期，1–365 从轮换时刻重算；非法值 400 且不撤销旧 Key。未知 id 404 `api_key_not_found`，归属按当前工作区限定。没有双 Key 并行宽限期；调用方要计划在轮换后更新秘密配置。

列表/轮换/删除按当前工作区限定，删除不校验存在性，重复删除同样返回成功。撤销或轮换后旧 token 后续请求得到 401；过期或存储的日期格式异常同样 401，过期尝试不更新 `last_used_at`。管理接口沿用控制台认证并受同源写约束。

API Key 可以放在 `Authorization: Bearer <token>` 或 `x-api-key: <token>`。它只代表创建时的工作区，没有 scope、角色细分、用量配额、IP 白名单或到期前通知，也不能用来登录浏览器终端（终端 WebSocket 只接受同源 cookie）。API Key 的创建、轮换和撤销不会产生 webhook 事件。

## 7. Webhook

### 7.1 端点对象与列表响应

`GET /api/console/webhooks` 默认 `page_size=10`、最大 100，按创建时间倒序。返回 `data`、`pagination`，以及工作区级 `summary: { enabled, pending, deliveries, failed_outbox }`（启用端点数、outbox 中 pending 的条数、全部已尝试投递数、持久在最终失败状态的 outbox 行数）。每个端点对象由数据库行展开并附加统计：

| 字段 | 说明 |
| --- | --- |
| `id` | `whk_…` |
| `workspace_id` | 所属工作区 |
| `name` / `url` | 显示名与接收地址 |
| `events` | 已订阅事件类型数组 |
| `enabled` | 布尔值；是否参与**新事件**的入队 |
| `secret` | `whsec_…` 签名密钥；**列表、创建、更新响应都会返回它**，按秘密处理 |
| `last_status` / `last_delivery_at` / `last_error` | 最近一次投递的 HTTP 状态（可为 null）、时间、错误摘要 |
| `disabled_reason` | 自动停用或手动停用的原因（可为 null） |
| `created_at` / `updated_at` | 时间戳 |
| `deliveries` | 最近最多 3 条投递记录 |
| `deliveries_total` | 该端点的投递记录总数（只算已尝试的投递，不含尚未执行的 outbox） |
| `pending_deliveries` | 该端点当前 `webhook_outbox.status='pending'` 的条数 |
| `failed_outbox` | 该端点当前 `webhook_outbox.status='failed'` 的条数，包含耗尽自动尝试和人工重投后仍失败的事件 |

`GET /api/console/webhooks/:id/deliveries` 默认 10、最大 100，最新在前；先确认端点属于当前工作区，否则 404 `Webhook 不存在。`。每条投递记录字段：`id`（`whd_…`）、`webhook_id`、`event_type`、`event_id`（等于 outbox ID，也等于发送时的 `webhook-id`）、`attempt`（从 1 开始）、`status_code`（number \| null）、`ok`（boolean）、`duration_ms`（number \| null）、`error`（string \| null，最多约 1000 字符）、`created_at`。

没有单条投递详情、投递正文、手工重发/重试、测试 ping 或清理历史接口。删除端点只删 `webhooks` 行，不删投递记录；这些历史不再能通过 API 读取，未完成的 outbox 行也会因 JOIN 不到端点而永远不再投递。

**v4.14.0 最终失败事件清单与人工单次重投**：`GET /api/console/webhooks/:id/outbox` 默认 `status=failed`、`page=1`、`page_size=10`（最大 100）；`status` 可为 `failed|pending|delivered|all`，其他值 400 `invalid_outbox_status`，越界分页 400。端点须属于当前工作区，否则 404。响应 `{ data, pagination }`，行按 `updated_at DESC, rowid DESC`，公共字段为 `id`（原 `whe_…`）、`webhook_id`、`event_type`、`resource_id`、`created_at`、`attempts`、`max_attempts`、`next_attempt_at`、`status`、`last_status`、`last_error`、`delivered_at`、`updated_at`、`replay_count`、`last_replayed_at`；不回传 URL、secret 或 workspace_id。

```bash
curl -sS -X POST "$BASE/api/console/webhooks/$WEBHOOK_ID/outbox/$EVENT_ID/replay" \
  -H "Authorization: Bearer $API_KEY"
```

请求无 body；成功 200 `{ "replayed": true, "outbox": { … } }`，行现为 `pending`、`next_attempt_at` 立即、`max_attempts=attempts+1`、`replay_count` 加一并有 `last_replayed_at`。保持原事件 ID、原事件体/入队时间，投递时由 worker 以当前端点 URL/secret 和新时间戳重新签名；旧投递记录不删除。错误：未知/跨租户 Webhook 404 `webhook_not_found`，端点下没有该事件 404 `outbox_event_not_found`，端点暂停或停用 409 `webhook_disabled`，行不是最终 `failed`（含 pending/delivered）409 `outbox_event_not_failed`，并发重查失配 409 `outbox_state_changed`。每次成功人工动作只追加一次尝试，再次失败仍回 `failed`，不恢复自动重排；这不是批量接口、自动修复或 exactly-once。设计与真实验收见 [Webhook 重投架构](../architecture/webhook-replay.md) 与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。

### 7.2 创建、更新与校验

| 字段 | 创建规则 | 更新规则 |
| --- | --- | --- |
| `name` | 必填，字符串 1–200 | 省略则不变；提供时重新校验 |
| `url` | 必填，字符串 1–2000；`new URL()` 可解析且协议为 `http:` 或 `https:`，否则 400 `url 必须是有效的 http(s) URL。` | 同创建 |
| `events` | 省略时默认 `["session.status_idled"]`；提供时必须是非空数组，元素转字符串去重，且都在事件目录中，否则 400 `events 必须是非空数组。` 或 `events 包含不支持的事件类型：<ev>` | 同创建；省略则保留 |
| `enabled` | 仅显式 `false` 关闭，否则默认 true | 省略则不变；truthy 启用、falsy 关闭 |

创建时服务端生成 `secret`（`whsec_` + 24 个随机字节的 Base64），不能由客户端指定。更新不能修改 secret；没有轮换接口。`POST /webhooks/:id` 显式传 `enabled: true` 会清空 `disabled_reason`，但不会清除 `last_error`、不会重放已耗尽的历史投递；下一次成功投递后 `last_error` 才会被清空。更新 URL/secret 后，**尚未投递的 outbox 行在投递时读取的是端点当前 URL 与 secret**（它们不是入队时的快照）。

```bash
curl -sS -X POST "$BASE/api/console/webhooks" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"运营通知","url":"https://hooks.example.com/yangcloud","events":["session.status_idled"]}'
```

```json
{
  "id": "whk_…",
  "workspace_id": "ws_…",
  "name": "运营通知",
  "url": "https://hooks.example.com/yangcloud",
  "events": ["session.status_idled"],
  "enabled": true,
  "secret": "whsec_…",
  "last_status": null,
  "last_delivery_at": null,
  "last_error": null,
  "disabled_reason": null,
  "created_at": "2026-12-20T08:20:00.000Z",
  "updated_at": "2026-12-20T08:20:00.000Z",
  "deliveries": [],
  "deliveries_total": 0,
  "pending_deliveries": 0
}
```

### 7.3 支持的 20 种事件

`events` 只能填下列值（没有通配符）：

- Session：`session.created`、`session.updated`、`session.archived`、`session.deleted`、`session.status_run_started`、`session.status_idled`、`session.status_rescheduled`；
- Agent：`agent.created`、`agent.updated`、`agent.archived`；
- 部署：`deployment.created`、`deployment.updated`、`deployment.paused`、`deployment.unpaused`；
- Environment：`environment.created`、`environment.updated`、`environment.archived`、`environment.deleted`；
- Memory Store：`memory_store.created`、`memory_store.deleted`。

状态类事件由 Session 状态变化映射：SSE 的 `session.status_running` → `session.status_run_started`，`session.status_idle` → `session.status_idled`，`session.status_rescheduled` 同名；`session.status_terminated` 虽在映射表中，但不在事件目录里，不会入队。

**没有**部署运行（run）事件、turn 事件、技能/文件/记忆条目事件、API Key 事件或 webhook 自身的事件。`deployment.created` 等只表示部署定义发生变化，不表示某次执行开始或成功。

### 7.4 投递负载与签名

事件入队时，服务端为每个启用且订阅了该事件的端点插入一条 outbox 行（`whe_…`）。投递时 POST 的正文是：

```json
{
  "id": "whe_…",
  "created_at": "2026-12-20T08:05:00.000Z",
  "type": "event",
  "data": {
    "id": "sess_…",
    "type": "session.status_idled"
  }
}
```

`id` 是 outbox ID，也是 `webhook-id` 头；重试时保持不变。`created_at` 是入队时间；`data.id` 是触发事件的资源 ID；`data.type` 是事件类型，不是资源类型。正文没有资源快照、变更字段或前值/后值；收到时资源可能已被修改或删除，需要时用 ID 回查 Cloud API。

请求头：`content-type: application/json; charset=utf-8`、`user-agent: YangCloudAgents-Webhook/2.0`、`webhook-id`、`webhook-timestamp`（秒级 Unix 时间字符串）、`webhook-signature`、`webhook-event-type`。签名按 Standard Webhooks v1 风格：

```text
key       = base64_decode(secret 去掉前缀 "whsec_")
message   = webhook-id + "." + webhook-timestamp + "." + 原始请求体
signature = "v1," + base64(HMAC-SHA256(key, message))
```

校验时使用**原始请求体字节**（不要 JSON 重新序列化），常量时间比较签名；建议拒绝时间戳偏差超过 300 秒的请求，并按 `webhook-id` 去重。重试会生成新的时间戳和签名，但 `webhook-id` 和正文不变。

```js
import crypto from 'node:crypto';

export function verifyWebhook({ secret, id, timestamp, rawBody, signature }) {
  const expected = 'v1,' + crypto.createHmac('sha256',
    Buffer.from(secret.replace(/^whsec_/, ''), 'base64'))
    .update(id + '.' + timestamp + '.' + rawBody).digest('base64');
  const a = Buffer.from(expected); const b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;
}
```

### 7.5 重试、超时与自动停用

后台 worker 是 Node 进程内的定时器（默认每 1000 ms 一次，可用 `YANGCLOUD_WEBHOOK_POLL_MS` 调整，最小 20）。每次 tick 取 `status='pending'` 且 `next_attempt_at <= now` 的 outbox 行，按创建顺序每次最多 20 条、逐条串行投递；同一进程用 `ticking` 标志防重入。自动入队时每条 outbox 的 `max_attempts` 为 3；人工重投可将该行上限设为当前 `attempts+1`，只加一次尝试：

| 投递结果 | 处理 |
| --- | --- |
| HTTP 2xx | 成功，outbox 置 `delivered`；清空端点的 `last_error` 和 `disabled_reason` |
| HTTP 3xx | 不跟随重定向；不重试，outbox 置 `failed`，并**自动停用**端点，`disabled_reason` 为 `接收端返回重定向（HTTP <status>），已自动暂停该 Webhook。` |
| 其他非 2xx（包括多数 4xx） | 本次失败，若 `attempts < max_attempts` 则回到 pending 等待自动重试；达到上限后 outbox 置 `failed`，端点保持启用，`last_error` 记录摘要。人工重投后再次失败时 attempts 已等于新上限，直接终态 |
| 超时、网络错误、DNS 失败 | 同上，按剩余次数重试 |
| 解析到非公网 IP | 不投递；永久失败并自动停用，原因 `接收地址解析到非公网 IP，已自动暂停该 Webhook。` |
| URL 内嵌用户名/密码 | 永久失败，不重试；`last_error` 为 `接收地址不能包含内嵌用户名或密码。`，但不会自动停用 |

重试延迟是随机的：第 1 次失败后 5–10 秒，第 2 次失败后 10–20 秒，再做第 3 次尝试；`YANGCLOUD_WEBHOOK_RETRY_SCALE`（默认 1，最小 0）会缩放这两个区间。单次 HTTP 请求超时默认 30000 ms，可由 `YANGCLOUD_WEBHOOK_TIMEOUT_MS` 配置，但被限制在 100–30000 ms。每次尝试都会写一条 `webhook_deliveries`（包括失败）；`attempt` 为该 outbox 的第几次尝试。

SSRF 防护：投递前解析主机全部地址；默认（未设置 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1`）只要有任一地址属于私网/回环/链路本地/保留网段，就永久失败并自动停用。检查通过后会把连接固定到已解析的一个地址（优先 IPv4），不跟随重定向；因此不要在验证后又依赖 DNS 变化。`YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 仅供受控的本地开发/自托管联调，生产不要打开。

投递语义是**至少一次**：不保证顺序、不保证 exactly-once。发送后进程在写库前崩溃会再次投递；请按 `webhook-id` 幂等去重。v4.14.0 仅有人工对最终失败行的单次重投；同一失败行重复确认可各获得一次新尝试，不能保证只送达一次，也没有自动重放死信队列。

另外两个实现边界：

- 入队时只给 `enabled=1` 的端点建 outbox；但 worker 查询 outbox 时不检查端点 `enabled`。因此手动停用或自动停用后，已经排队且未到最终失败的 outbox 行仍可能继续尝试投递。`pending_deliveries` 统计的是 outbox 行，不是“保证还会发出的数量”。人工重投是例外守卫：它在创建新尝试前要求端点当前启用，所以暂停端点必须显式修正并重新启用，人工清单/API 才允许操作。
- 自动停用只更新端点状态与原因，不会删除 outbox 或历史投递；重新启用不会重放它们。

### 7.6 常见集成做法

1. 创建端点后把响应里的 `secret` 存入秘密管理器；不要记录或截图整个响应。
2. 接收端用原始请求体验签；失败返回 4xx 让发送端按策略重试也可以，但 3xx 会被立即永久停用，所以重定向应由接收端自己处理，不要返回 3xx。
3. 收到事件后先按 `webhook-id` 去重，再按 `data.type` 分发；`data.id` 回查资源时允许 404（事件可能在资源删除之后才送到）。
4. 用 `GET /api/console/webhooks/:id/deliveries` 看失败尝试和 `last_error`；看 `disabled_reason` 判断是否被自动停用。自动耗尽后在 `GET …/outbox?status=failed` 定位事件；修正接收端并确保端点启用，确认只补一次后调用 `POST …/outbox/:eventId/replay`，再用清单与投递历史核对最终 attempts/HTTP 结果。暂停端点不能直接重投。

## 8. 自动化闭环里的观测

- 部署是否触发：`GET /api/console/deployments` 的 `runs` 只给最近 3 条/部署，`started` 或 `failed: …`；更完整的执行结果在 `session_id` 对应的 [Session API](./api-sessions.md) 与 [事件流](./api-events-and-streaming.md)。
- 外部回调是否成功：`webhook_deliveries` 与端点 `last_status` / `last_error` / `disabled_reason`；记录不含请求正文。
- HTTP 层请求日志：`GET /api/console/observability/logs` 只返回脱敏元数据（不含 cookie、Authorization、请求体、响应体）。带 `page` 或 `page_size` 时是分页模式（默认 20、最大 200，含 `pagination`；有界扫描被截断时 `pagination.complete=false`）；两者都不带时是旧预览模式，用 `limit`（默认 100、最大 200）。过滤器 `q` 最长 120 字符、`method` 为 HTTP 方法、`status_class` 为 `2xx|3xx|4xx|5xx`、`scope` 默认 `api`（可选 `all`）。字段细节见 [控制台 API 参考](./console-api.md) §10。

```bash
curl -sS "$BASE/api/console/observability/logs?page=1&page_size=50&method=POST&status_class=5xx&q=deployments" \
  -H "Authorization: Bearer $API_KEY"
```

## 9. 没有提供的能力

| 想法 | 当前事实 |
| --- | --- |
| 用 Cloud API 管理部署、API Key 或 Webhook | 没有对应 `/api/v1/cloud` 路由；只能用 `/api/console` |
| cron 表达式、时区、指定日期、单次未来运行 | 只有 `interval_minutes`（1–10080）周期和 `next_run_at` |
| 查看某部署的完整运行历史、取消运行、失败后立即重试 | 只有每项最近 3 条预览；取消 Session/turn 需走 Session API；重试只能再次 `/run` |
| 每次运行使用不同提示词 | 只能修改部署 `prompt` 后再运行 |
| 给 API Key 设 scope、额度或细粒度权限 | 没有；v4.12 已提供可选到期（1–365 天或永不过期）与显式一次性轮换，但没有 scope 或用量配额 |
| Webhook 测试 ping、批量重放、payload 模板、自定义头 | 没有；格式固定，只有已启用端点的单条最终失败事件可人工补一次重投（v4.14.0） |
| 轮换 Webhook 签名密钥 | 没有；只能新建端点并更换订阅 |
| 事件顺序或恰好一次 | 只承诺至少一次；不保证顺序，按 `webhook-id` 去重 |
| 自动运行失败的即时重试 | 没有；下一次只由周期 `next_run_at` 决定 |

Webhook 的设计取舍见 [Webhook 架构](../architecture/webhooks.md)；部署的 Session 创建细节见 [Session API](./api-sessions.md)。
