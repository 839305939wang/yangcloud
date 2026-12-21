# Webhook 投递：可靠队列、签名与 SSRF 防线

> 投递域功能基线 **v2.2.0**；v4.14.0 在不改自动重试与事件目录的前提下增加最终失败事件的人工单次重投，精确边界见[Webhook 重投架构](./webhook-replay.md)与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。v2.6–v4.13 的恢复、图片、终端、协作与沙箱生命周期未新增 Webhook 事件类型；图片事件仅引用文件，终端 IO/断开不入业务事件。 · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[数据模型](./data-model.md)、[安全模型](../reference/security-model.md)、[ADR-0012 Webhook outbox](../decisions/0012-webhook-outbox-delivery.md)。

控制台创建的 Webhook 不是只存配置：v2.1 起由同进程的 outbox worker 真正向 URL 发送已签名 HTTP POST，并记录每次尝试。入口在 server/src/webhooks.ts；数据表 webhooks / webhook_outbox / webhook_deliveries 定义在 server/src/db.ts；在资源生命周期与 runner 状态变化处调用 emitWebhookEvent 入队。

![Webhook 投递：业务事务写 outbox，worker 领取、签名并钉住已验证 IP 的 POST，尝试写历史，重试/禁用形成闭环](../diagrams/10-webhook-outbox.png)

*图 10 · outbox 把业务动作与网络 I/O 分开；实际 UI 详细重试历史与自动暂停原因可查。*

## 1. 事件目录（20 种）

目录来自 WEBHOOK_EVENT_TYPES（server/src/webhooks.ts:10–17），在控制台的 Webhook 编辑器以按钮多选。默认新端点只订阅 session.status_idled。

| 类别 | 事件 |
|---|---|
| Session（7） | session.created、session.updated、session.archived、session.deleted、session.status_run_started、session.status_idled、session.status_rescheduled |
| Agent（3） | agent.created、agent.updated、agent.archived |
| Deployment（4） | deployment.created、deployment.updated、deployment.paused、deployment.unpaused |
| Environment（4） | environment.created、environment.updated、environment.archived、environment.deleted |
| Memory store（2） | memory_store.created、memory_store.deleted |

**SSE 名称 ≠ Webhook 名称**：浏览器订阅的是 session.status_running / session.status_idle；Webhook 业务事件为 session.status_run_started / session.status_idled。runner 用映射 emitSessionStatusWebhook 发这些业务事件（session.status_terminated 的映射存在但不在订阅目录中，不能声称它是当前可订阅事件）。订阅数组未知事件创建/更新时 400，空数组 400。

## 2. outbox 模型与队列语义

- 业务变更发生时（资源创建/更新/归档/删除、runner 状态迁移）`emitWebhookEvent(workspaceId,eventType,resourceId)` 查找**当前工作区 enabled=1 且 events 包含该类型**的端点；每个命中端点插入一条 `webhook_outbox` 行：id=`whe_…`、attempts=0、max_attempts=3、status=pending、next_attempt_at=now，event_type 与 resource_id。入队是同步 DB 写，投递由 worker 异步做，因此 API 响应不等接收方。
- worker 由 index.ts 启动/关闭：`startWebhookWorker()` 每 `YANGCLOUD_WEBHOOK_POLL_MS`（默认 1000ms，最小 20）调用 `processDueWebhooks()`；取 `status=pending AND next_attempt_at<=now`，按 created_at,rowid 顺序最多 20 条，逐条 await（非并发风暴）。进程内 ticking 布尔避免重入；不是分布式锁。
- 状态机：pending →（2xx）delivered，写 delivered_at；pending →（可重试失败且 attempts<3）pending 并设置下次时间；→（用尽/不可重试）failed。**同样的 outbox id 与原始事件信封在重试中是同一个 event id**；每次尝试有独立 whd_ 行、写尝试号与时间戳。
- 关端点只阻止之后新入队：已存在的 pending 行仍可能被处理，所以 UI 文案不承诺“立即取消已排投递”。删除端点同样保留其 outbox/delivery 审计。耗尽 failed 后端点本身可以仍 enabled。v4.14.0 仅提供**人工单条重投**：对已启用端点的最终失败行保持原 `whe_…` ID/原始请求体，以当前 URL/密钥与新时间戳重签名；条件更新加一次立即尝试（`max_attempts=attempts+1`、`replay_count+1`），该次失败仍回终态，不恢复自动循环。详见[重投架构](./webhook-replay.md)。
- 重启：状态在 SQLite 中，下一次 worker tick 会继续 due 行。若进程在 HTTP 已送达后、写 delivered 前崩溃，恢复后会再次投递相同 event id——接收方应以 `Webhook-Id` 幂等去重。这是典型的至少一次语义。

## 3. 请求形状、签名和验证

每次尝试发送 JSON：

```json
{
  "id": "whe_…",
  "created_at": "2026-12-20T…Z",
  "type": "event",
  "data": { "id": "<resource id>", "type": "session.status_idled" }
}
```

HTTP 头：`content-type: application/json; charset=utf-8`、`user-agent: YangCloudAgents-Webhook/2.0`、`webhook-id`（同 outbox id；重试相同）、`webhook-timestamp`（本次尝试的 Unix 秒字符串；重试会变）、`webhook-signature`、`webhook-event-type`。HTTP 头大小写不敏感，接收方按规范读取。当前实现不自动重试时改变事件体，body 保持同一字符串。

签名采用 **Standard Webhooks v1** 构造（webhooks.ts 的 signWebhook）：

```text
secret        = 去掉 whsec_ 前缀后的 Base64 解码字节
signature     = "v1," + Base64(HMAC-SHA256(secret, webhook_id + "." + webhook_timestamp + "." + raw_body))
```

验证要点必须使用收到的**原始请求字节**而非重新序列化 JSON；校验时间戳在可接受窗口内（本实现默认 5 分钟，属于签名容差而非安全认证）避免重放；用常量时间比较；同一事件重试依赖 webhook-id 幂等。UI 透传展示的 Secret 属敏感配置，不写入操作日志；docs/evidence 只保留签名是否通过的脚本结果，不含真实 secret。

## 4. 重试、暂停与审计

| 接收结果 | 行为 |
|---|---|
| 2xx（例如 200/202） | delivered；记录 status_code、ok、duration_ms；清端点 last_error/disabled_reason；后续不再投 |
| 3xx | **不跟随 Location**；将重定向作为 3xx 失败记一次尝试，立即设 endpoint enabled=0 与 disabled_reason（“接收端返回重定向（HTTP 302），已自动暂停该 Webhook。”），outbox 直接 failed，不再重试。避免把签名 body 引导到意外主机 |
| 其他非 2xx（如 4xx/5xx） | 若还有次数，pending 后重试；记录错误文本（HTTP code+前 300 字符响应，最多 1000 字符） |
| 网络错误/超时 | 可重试到 attempts=3；超时默认 30000ms（可经 env 夹在 100–30000）记 ETIMEDOUT；除重定向外不是自动停用原因 |
| 非公网 IP 等安全拒绝 | 拒绝发送并自动暂停端点，写 disabled_reason；记录一条失败尝试（不算成功） |

退避从失败时刻起：第 1 次失败后等 **5–10 秒随机**，第 2 次失败后等 **10–20 秒随机**；第 3 次失败 → failed。测试与本地验收可用 YANGCLOUD_WEBHOOK_RETRY_SCALE 缩小随机等待；**生产不要设 YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1**。自动上限是 outbox.max_attempts=3（逐行读取，值至少 1）；每次人工重投把该行上限设为当前 attempts+1，只追加一次尝试，之后无论成功或失败都不恢复自动重试；重复人工确认可各多给一次机会，不是 exactly-once。

**审计可查询**：`GET /api/console/webhooks` 每端点返回最近 100 条 deliveries（id、webhook_id、event_type、event_id、attempt、status_code、ok、duration_ms、error、created_at），并含 pending_deliveries 计数、last_status、last_error、disabled_reason。UI 卡片显示状态/启用开关/次数与最近失败，Modal「查看投递历史」展示每次尝试，包括重试的同一 event id。最近历史窗口以外历史仍留在数据库，但每端点的内嵌历史预览限于最近 100 条。`GET /api/console/webhooks` 汇总 `pending_deliveries`、`deliveries_total` 与本工作区 `failed_outbox`；v4.14.0 另提供 `GET /api/console/webhooks/:id/outbox?status=failed|pending|delivered|all&page&page_size`（默认 failed，1 起分页）与 `POST /api/console/webhooks/:id/outbox/:eventId/replay`，仅返回脱敏公共字段。POST 更新 enabled=true 会清 disabled_reason，使因重定向/私网暂停的端点可由操作者处理后再次启用；旧失败 outbox 不会因启用自动重排，必须逐条人工重投（先启用，暂停端点 409）。

## 5. SSRF、DNS rebinding 与私有地址

- URL 创建/更新时要求 http 或 https、长度上限 2000 字符，不允许内嵌 username/password（URL 对象检查）；不跟随重定向。只有具有对应工作区的已认证用户可通过 console API 管理，跨租户 404。
- 每次投递前用 `dns.lookup(host,{all:true,verbatim:true})` 解析目标所有地址；默认 `isPublicAddress` 拒绝环回、private/链路本地/CGNAT/文档/组播/IPv6 ULA 等；**只要有任一解析结果不是公网就拒绝**（不尝试挑公网）。字面 IP 也走同样检查。
- 解析后选定 IPv4 优先或首个结果，用 Node `http(s).request` 的 `lookup` 自定义回调始终返回已经验证的 `target.address`。这样 socket 连接时不重新查询 DNS，防止验证后 DNS Rebinding 换到 127.0.0.1。设置 `agent:false`、超时 destroy、响应体最多 4000 字符、不自动重定向（node:http 本身不 follow）。
- `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 仅作为**本地验收**开关，允许投递到本机 receiver 并跳过公网拒绝；交付的默认服务启动命令不带它。正式环境应该使用公网 HTTPS 接收端（本机验证的是协议和真实 HTTP 闭环，不证明公网可达性/SLA）。

## 6. 已验证事实（节选自 v2.1 验收）

本地 receiver 在 127.0.0.1:4321 上实际收到并由独立 Node crypto 脚本验签的请求（2026-12-20 本机 UTC+8）：

- 建 Session 触发 session.created → /ok HTTP 200（1 次）；改 Session → 三个 enabled 端点各自收到同一业务事件；/ok 的 session.updated 也有一次初始 200。
- /retry 的前两次 HTTP 500（0ms、3ms），分别等待约 8s 与 15s 后第三次 HTTP 202 成功（5ms）。三次同 webhook-id/event id、webhook-timestamp 不同、均签名有效；outbox delivered，尝试记录 attempt 1/2/3。
- /redirect 第一次 HTTP 302 后立即自动暂停，enabled 变 false，disabled_reason 写明重定向；没有继续重试（仅 1 条尝试记录）。
- 向真模型会话发消息后 worker 收到 session.status_idled，HTTP 200（4ms）；证明 runner 状态到 outbox 再到 HTTP 的闭环，不是只有 CRUD 事件。
- 最终数据库 8 次投递尝试（ok=5，failed/retry 3 条）：session.created 1 success；session.updated 中 /ok 初始 200 ×2、/retry 500×2+202×1、/redirect 302×1；session.status_idled 200×1。历史经历严格重试与自动暂停；之后 UI 把验收端点清理，只剩审计行。共 0 个验收遗留 Webhook 端点。
- 自动契约测试第 24 项用本地 receiver 覆盖旧事件名/ftp 拒绝、member 跨工作区不可见、事件信封/头/HMAC 验证、3 次重试与稳定 event id、连续失败仍 enabled、3xx 只试一次且禁用原因。真实模型/Webhook 验收脚本与截图路径见 [证据索引](../verification/evidence-gallery.md)。

## 7. 运营约束与未来

1. 单 Node 进程 worker，每 tick 顺序送达；大规模端点需要并发限流、队列租约与独立 worker（当前单节点足够自托管）。
2. 不提供 Webhook 管理用户 UI 订阅 RBAC，仅有工作区所有者账号。
3. 自定义 event payload 不是可编程模板：信封只有 id/created_at/type/data{ id,type }，业务数据由接收方用 API 查询。v4.14.0 有成功列表、最终失败清单、重投确认与历史记录，但没有批量重投、自动修复、ping 测试按钮或观测页的 webhook 追踪关联。
4. DNS pinning 降低 SSRF/rebinding，但公网接收方的 HTTPS 证书校验由 Node TLS 默认承担；没有出站代理/allowlist。默认部署必须复查未设 ALLOW_PRIVATE。人工重投仍走相同的网络与 SSRF 校验；实现不证明接收端真实幂等，只保证同一事件 ID 与原始请求体可被去重。
5. 见 [ADR-0012](../decisions/0012-webhook-outbox-delivery.md) 的后果与 [历史路线](../history/roadmap-and-limits.md)。当前质量数值以根 README 与[验收报告](../verification/acceptance-report.md) 为准。

---

继续：[可观测架构](./observability.md) · [运行时流程](./runtime-flows.md) · [API 参考](../reference/api.md) · [文档中心](../README.md)
