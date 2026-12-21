# ADR-0038：Webhook 最终失败事件的一次性人工重投

> Accepted · 2026-12-21 · v4.14.0 · 返回 [ADR 索引](./README.md) · [验收报告](../verification/acceptance-report.md) · [Webhook 重投架构](../architecture/webhook-replay.md) · [Webhook outbox](./0012-webhook-outbox-delivery.md)

## 背景

v2.1 起 Webhook 经持久化 outbox 自动投递，每个事件最多尝试 3 次。最终失败的行仍留在 `webhook_outbox`，自动重试不会继续；端点因重定向/非公网目标被暂停后，即使修正并重新启用，旧失败事件也不会再发。缺少的是「接收端已恢复，只把这一条按原事件再投一次」的操作。自动重发会改变既有语义，直接新建事件则可能让接收方把同一业务变化处理成两条。

## 决定

1. **只重投已最终失败的既有 outbox 行。** 新增 `POST /api/console/webhooks/:id/outbox/:eventId/replay`，要求登录、工作区匹配且端点属于该工作区。端点须已启用；仅 `status=failed` 可重投，`pending`（包括正在等待或 HTTP 请求中）和 `delivered` 都返回 409，不会并发多派一次。未知端点/事件 404，跨租户 404，未认证 401。
2. **一次操作只增加一次立即尝试。** 条件 UPDATE 把该行设为 `pending`、`next_attempt_at=now`、`max_attempts=attempts+1`，累加 `replay_count` 并记 `last_replayed_at`。worker 的现有投递路径按 `attempts+1` 检查预算：2xx 为 `delivered`；再次失败（包括重定向）达到新的上限便回到 `failed`，不会恢复自动重试循环。重投是手动的单次机会，不是「重新给三次」。
3. **保持事件身份与原始请求体，按当前端点重签。** `whe_…` 事件 id、`Webhook-Id`、入队时间与原始事件信封不变，接收方仍按事件 ID 幂等去重。投递使用端点当前 URL 与当前签名密钥、当前时间戳，沿用 SSRF 校验、超时与不跟随重定向；不把旧 URL、旧密钥或历史响应写入事件。
4. **暂停端点先修复并启用，不绕过安全暂停。** 对 disabled 端点直接返回 409 `webhook_disabled`。操作者须先修正地址并在端点重新启用，才能选择旧失败事件；启用本身仍不会自动重放任何行。
5. **公开持久记录和脱敏 outbox 列表，让操作可核对。** `GET /api/console/webhooks/:id/outbox` 支持 `status=failed|pending|delivered|all`（默认 failed）与分页；`webhookOutboxPublic` 只返回事件与尝试/最后状态/重投元数据，不含 receiver URL、签名密钥或 `workspace_id`。Webhooks 页显示最终失败数与「查看失败事件」，打开共享 Modal 以筛选按钮查看 outbox、读取原响应，再经二次确认调用重投；成功后复用现有轮询显示待投递/已送达/再次失败，暂停端点禁用入口并说明原因。

## 被放弃的方案

- **把旧事件复制成新事件或自动重新入队**：会换 ID 或重复派发，破坏接收方按 `Webhook-Id` 去重的基础。
- **每次失败自动无限重试**：会持续撞击已故障或永久 4xx 的接收端，破坏封顶次数、退避和暂停语义。
- **重置 attempts 为 0、上限恢复 3，或允许 pending 重复提交**：一次手工会暗中扩大为多次请求，双击或轮询更会放大；一次一投且不回滚已有尝试计数更可解释。
- **提供批量重放、任意事件重演或自动修复 URL**：跨事件误发风险与权限/审计面扩大，本轮只做用户明确选择的单条。
- **在 outbox DTO 返回密钥或目标 URL 以方便诊断**：列表不等于端点配置，泄露面不值得；仍由端点管理入口持有配置。

## 代价与边界

- 仅 SQLite 自动补两列（`replay_count` 默认 0、`last_replayed_at` 可空），无新表/依赖/环境变量；沿用单进程 worker、至少一次投递与稳定 ID。
- 不是历史重放引擎、死信自动恢复、定时重投、批量重投、事件编辑、精准一次或跨实例租约。重投成功后仍可能因「接收端已处理但回执未写回」而被再次发送，接收方必须按事件 ID 幂等。
- 重投使用当前 URL/密钥，不能用旧密钥重新签名或绕过暂停；不提供长期有效密钥版本。自动重试理论次数仍为原预算；通过多次人工点击可以再次获得单次机会，每次都单独计数并留审计，非一键无限重试。
- 重投为确认式用户操作，不是自动修复保证；不更改模型路由、计费或其它事件类型。

## 验证与证据

- `pnpm verify` exit 0：**191 项通过**（在 187 项基线上新增 4 项 Webhook replay 集成），142 TS 模块 / 0 环 / 0 分层违规，Vite 1921 modules。
- 新 `tests/webhook-replay.test.ts` **4/4**：真实隔离 HTTP 服务/接收端/SQLite；自动三次终态、原始字节与 ID 稳定、DTO 不含密钥/URL/租户键；启用/终态/状态守卫、跨租户 404、修正 URL 后手工单次 202、原重定向事件字节/ID 不变且当前密钥验签通过；再次失败仍终态、不自动续重试；slow 在途 pending 拒绝重复且审计追加 attempt 4。
- 真实隔离 Chrome 1440×900 / 390×844 与真实接收端：[live JSON](../evidence/v4.14.0-webhook-replay-live.json) **45/45 checks**、`completed:true`、错误数组空，无付费模型或生产数据写入。最终 11 PNG，6 个 axe 状态 `violations:[]` 且 color-contrast incomplete 不当通过；详见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
