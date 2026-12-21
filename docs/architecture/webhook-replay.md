# Webhook 最终失败事件：一次性人工重投

> 发布于 **v4.14.0** · 返回 [文档中心](../README.md) · 相关：[Webhook 投递基础](./webhooks.md)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)、[控制台 API](../reference/console-api.md)、[验收报告](../verification/acceptance-report.md)。自动重试与 outbox 基础见 [ADR-0012](../decisions/0012-webhook-outbox-delivery.md)。

![Webhook 投递：业务事务写 outbox，worker 领取、签名并钉住已验证 IP 的 POST，尝试写历史，重试/禁用形成闭环](./../diagrams/10-webhook-outbox.png)

*图 10 是 v2.1 的自动投递与暂停主链路；v4.14 在终态 failed 行上增加由已认证用户发起的单次重投，不改变自动 worker 的领取与签名步骤。*

## 1. 问题与边界

每个匹配端点的事件一行 `webhook_outbox`（`whe_…`），每次 HTTP 尝试一行 `webhook_deliveries`（`whd_…`）。自动失败达到原上限后，行状态为 `failed`。v4.14 提供的是**单条最终失败事件的一次手动重投**：使用同一事件身份与请求体，目标当前地址、当前签名密钥；只多一次尝试。它不把死信变回三次重试，也不自动修复端点。

## 2. 数据与状态

`server/src/db.ts` 用 `ensureColumn` 为旧数据库自动补 `webhook_outbox.replay_count INTEGER NOT NULL DEFAULT 0` 与可空 `last_replayed_at TEXT`，无新表。首次投递前 attempts=0,max_attempts=3。重投不重置 attempts，不改 `created_at` 或 `resource_id`。

| 时点 | status | attempts / max_attempts | 可见记录 |
|---|---|---|---|
| 自动三次失败后 | failed | 3 / 3 | replay_count 0，last_replayed_at 空；重定向可能为 1 / 3，同样 failed |
| 人工重投成功排队 | pending | 3 / 4（或原 attempts / attempts+1） | replay_count 加 1，last_replayed_at=本次时间，next_attempt_at=now；旧 last_status/last_error 留到新尝试 |
| 本次尝试 2xx | delivered | 4 / 4 | delivered_at 写入，last_status 2xx、last_error 清空；累计重投次数保留 |
| 本次尝试再次失败 | failed | 4 / 4 | 新状态/错误入 outbox 和 attempt 4 的 delivery；不再自动发第 5 次 |

worker 领取 due pending 时，用同一 outbox 原始事件体投递。若新尝试被永久安全拒绝或重定向，按既有规则暂停端点并写失败。并发请求由 SQLite 条件更新串行化：UPDATE 带 `status=failed`、启用端点 EXISTS、工作区/端点/事件匹配和 `max_attempts=attempts+1`，`changes` 不为 1 时重读并返回明确 404/409，不追加请求。

## 3. 控制台 HTTP 接口

均要求控制台登录 Cookie，沿用 `/api/console` 工作区隔离；跨工作区与未知资源统一 404。错误使用统一信封 `type:"error",request_id,error:{type,message,code}`。

| 方法与路径 | 行为 | 成功响应 |
|---|---|---|
| GET `/api/console/webhooks/:id/outbox` | `status=failed`（默认）或 pending/delivered/all；`page`/`page_size` 复用分页校验（默认 10，最大 100），按 updated_at DESC,rowid DESC | 200 `{data:[webhookOutboxPublic…],pagination}` |
| POST `/api/console/webhooks/:id/outbox/:eventId/replay` | 单条 failed 事件条件改 pending 并立即交给 worker | 200 `{replayed:true,outbox:{…}}`，outbox 为新 pending 快照 |

`webhookOutboxPublic` 字段：`id,webhook_id,event_type,resource_id,created_at,attempts,max_attempts,next_attempt_at,status,last_status,last_error,delivered_at,updated_at,replay_count,last_replayed_at`。不返回 `url`、签名密钥、签名配置或 `workspace_id`；它不是端点配置或历史事件正文接口。

| 情况 | HTTP | error.code |
|---|---|---|
| 未认证 | 401 | 既有认证错误 |
| 当前工作区无此端点 / 重投端点不匹配 | 404 | `webhook_not_found` |
| 端点存在但无此事件 | 404 | `outbox_event_not_found` |
| 不支持的列表筛选 | 400 | `invalid_outbox_status` |
| 端点暂停或已删除（无 enabled 配置） | 409 | `webhook_disabled` |
| 行不是 failed（pending、请求在途、delivered） | 409 | `outbox_event_not_failed` |
| 条件写回时状态/端点变化竞争 | 409 | `outbox_state_changed` |

Webhook 列表与详情摘要新增失败计数供 UI 与 API 对账；既有 `enabled` 开关对暂停端点的恢复行为不变。

## 4. 请求身份、签名与安全

- **事件身份稳定**：收到的仍是入队时的 raw body（`id`、`created_at`、`type`、`data{id,type}` 均非重写）；`Webhook-Id` 还是原 `whe_…`。接收方必须按该 ID 幂等，而不是按尝试编号或时间戳。
- **签名使用当前配置**：`webhook-timestamp` 是本次尝试的新时间；按 Standard Webhooks v1 对 `id.timestamp.rawBody` 用 receiver 当前密钥计算 HMAC-SHA256。若期间轮换过密钥则用新密钥，不保存多版本密钥供旧时间戳签名。
- **仍经过原 SSRF 防线**：每次投递重新解析/钉住公网地址，私有地址需仅本机验收的 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1`；不跟随 3xx，不向客户端透露目标 URL/密钥。
- **用户可控范围有限**：可主动多试一次仍有故障的接收端（每次 `replay_count` 与 attempt 审计），因此不是自动恢复保证。多次人工操作是多个独立单次动作，不提供排程、批量、删除失败历史或重写事件内容。

## 5. 控制台体验

- Webhooks 页摘要卡与端点卡片暴露最终失败计数；取消失败端点重投入口为「查看失败事件」，与「投递记录」区分。
- 打开共享 `Modal` 的 outbox 视图：端点地址/幂等说明、`最终失败/待投递/已送达/全部事件`筛选、分页，失败行显示事件 id/资源/尝试与上限/最近 HTTP/错误和重投次数/时间。
- 仅 failed 且端点启用时可点「重新投递一次」；共享 `ConfirmModal` 说明目标、事件 ID、原请求体不变、当前密钥、只加一次，再次失败不自动重试。取消/Esc/关闭不请求重投；确认后才 POST，toast 回执后由轮询推进到 delivered 或再次 failed。暂停端点显示原因，按钮禁用；须先到端点编辑修正地址并启用。
- 手机 390×844：指标单列、按钮与确认层底栏 ≥44px、Modal 自身滚动；outbox 不强迫用户横滚表格，分页/新事件状态通过轮询更新。

## 6. 自动验证与真实浏览器证据

- `tests/webhook-replay.test.ts` **4/4**（临时数据/随机端口/真实 HTTP receiver，无付费模型）：最终失败与敏感字段不泄露；权限/启用/终态/分页非法输入/跨租户守卫；修正 URL 并启用后重定向事件重投成功且原 ID/raw body 相同、当前密钥验签；再次失败保持最终终态且不自动续投；slow 在途时 GET pending、第二次 POST 409 且总请求不增加。
- 隔离真实 Chrome/接收端 `.research/qa/qa-v414-webhook-replay.mjs`：**45/45 checks、completed:true、错误数组为空**，归档脱敏 JSON [v4.14.0-webhook-replay-live.json](../evidence/v4.14.0-webhook-replay-live.json) 与 11 PNG（见[图库](../verification/evidence-gallery.md)）。实际接收端 `/terminal` 4 次固定 ID 全部 500 后仍 failed，`/recover` 前三次 500、人工重投后第四次 202 delivered，`/redirect` 302 自动暂停、未启用前 API/UI 重投均拒绝且没有请求。
- 6 个 axe 状态 violations 为空，但 color-contrast incomplete 未人工判定、不当通过。只证明本机隔离实例与该 Chrome 两视口，不证明外网 SLA、其他浏览器读屏或跨实例一致性。
