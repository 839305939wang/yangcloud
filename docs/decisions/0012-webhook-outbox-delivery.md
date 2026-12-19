# ADR-0012 · Webhook outbox、签名与安全的出站投递

- 状态：Accepted · 2026-12-20
- 关联：[08 `4](../archive/v2.1-production.md) · [04 API 契约](../archive/v1.0/04-API-AND-COMPATIBILITY.md) · server/src/webhooks.ts、server/src/db.ts、server/src/index.ts、web/src/pages/Webhooks.tsx

## 背景

v1.0 的 Webhooks 只保存名称、URL 与事件列表，不发真实 HTTP 请求；页面和文档明确说明未启用，这不是可运营的生产形态。v2.1 需要让会话状态等事件真实通知外部服务，同时不把签名、重试、SSRF 防护、审计和凭证泄漏留给接收端或管理员手工兜底。外部端点由租户配置，是最容易形成 SSRF 的入口之一，因此默认只允许公网 http/https 目标。

## 决策

1. **持久化 outbox，不在业务请求里直接发送。** 业务代码调用 emitWebhookEvent(workspaceId, type, resourceId) 时，为工作区内 enabled=1 且订阅该事件的每个端点各插入一条 webhook_outbox（id 前缀 whe_、attempts=0、max_attempts=3、next_attempt_at=now）。worker 由 server/src/index.ts 启停，在进程内按可配置的 poll 间隔扫描到期行。投递结果逐次写 webhook_deliveries（id whd_、event_id、attempt、status_code、ok、duration_ms、error、created_at）并更新 outbox 与端点的最后状态。
2. **20 个可订阅业务事件。** Session 7 个（created、updated、archived、deleted、status_run_started、status_idled、status_rescheduled）；Agent 3 个；Deployment 4 个；Environment 4 个；Memory Store 2 个。默认订阅 session.status_idled。Runner 的内部 SSE running/idle 状态映射成外部事件名，未订阅或未知事件不会进入 outbox；提交未知事件名由 API 返回 400。
3. **稳定事件信封、每次尝试重新签名。** POST 的 JSON 原始 body 是顶层 id（whe_）、created_at、type=event、data:{id:resourceId,type:eventName}。头 Webhook-Id 等于信封 id、重试不变；Webhook-Timestamp 每次尝试刷新 Unix 秒；Webhook-Signature 为 v1, + Base64(HMAC-SHA256(secretKey, id + "." + timestamp + "." + rawBody))，secretKey 是去掉 whsec_ 前缀后 Base64 解码的随机密钥。另有 Webhook-Event-Type 与 User-Agent YangCloudAgents-Webhook/2.0。每端点 secret 独立，仅在创建响应返回并由界面掩码显示/复制。
4. **至多 3 次尝试，按失败类型处置。** 2xx 成功；非 2xx、网络错误或超时进入重试，首次失败随机 5–10 秒，第二次失败后 10–20 秒，最多 3 次总尝试。3xx 绝不跟随重定向，只进行一次尝试就立即将端点 enabled=0 并写 disabled_reason（含 HTTP 302）；管理员重新开启并保存会清掉暂停原因，但不会重放历史 failed 行。其他失败耗尽后 outbox 为 failed，端点仍 enabled 等待未来的新事件。没有手工重放界面；删除端点保留已有审计。
5. **SSRF 默认拒绝内网，并固定已验证地址。** 目标仅 http/https、URL 长度 ≤2000。worker 自己解析 DNS 并验证所有地址均为公网（阻止回环、私网、CGNAT、链路本地、组播、IPv4 映射等）；实际 HTTP(S) 请求的 lookup 固定到已校验地址，避免 DNS rebinding 的 TOCTOU。不跟随重定向，限制响应体读取，默认 30 秒超时（可配置 100–30000 ms）。YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1 只用于本地验收，生产不得设置。
6. **诚实的投递语义。** 这是 at-least-once：网络成功后数据库标记 delivered 之前进程可能崩溃，或接收端已处理但本地超时，都会导致再次尝试；接收方必须以信封 id（跨尝试不变）幂等。没有全局跨端点顺序承诺，不宣称 exactly-once 或分布式事务。

## 备选与为什么没有选

- **请求线程直接 POST、失败到此为止**：实现快，却拖住会话事件写入，且小故障即丢通知；outbox 用持久状态解耦。
- **引入外部队列/消息服务**：需要新基础设施与运维，本轮 Node + SQLite 已有 WAL 可支撑单节点持久队列；代价是不能横向多副本。
- **使用自动跟随重定向的通用 HTTP 客户端**：默认跟随会把已验证的公网 URL 变成访问内网的口子，所以自写不跟随请求与 DNS pin。
- **只校验解析前域名/只查第一个 A 记录**：可被多 A 记录或 TTL 改变绕过；拒绝所有非公网地址并 pin 连接才满足这一威胁模型。

## 后果

正面：真实验收看到 8 次带有效 HMAC 的 POST：/ok 上的 session.created、session.updated、session.status_idled 返回 200；/retry 同 event 的三次尝试 500→500→202，间隔约 8 秒/15 秒，timestamp 不同但 id 不变；/redirect 的 302 只尝试一次便暂停。独立 Node crypto 脚本重新计算全部签名通过。真实模型造成 idle 后，session.status_idled 也经 outbox 成功送达，delivery whd_2f71f6179a22a67b72bee67e、attempt 1、200、4ms。UI 有逐次投递历史、暂停原因、事件选择和创建/编辑/开关/删除。

代价与边界：worker/队列只在单节点单进程语义下验证，多实例未做行锁/租约，不应并行跑多个 worker；没有跨端点有序、手工重放、投递速率上限或长期保留策略。策略限制了默认部署无法向私有内网端点投递，这是有意的安全取舍。验证后的三个测试用端点与本地 receiver 已清理，当前 live 进程未设 ALLOW_PRIVATE 并已重启回默认安全环境。

## 证据

[08 `4 与真实投递记录](../archive/v2.1-production.md)、[重试与暂停](../evidence/v2.1-07-webhooks-retries-and-paused.png)、[投递历史 Modal](../evidence/v2.1-08-webhook-delivery-history.png)、[AXE 记录](../evidence/v2.1-axe-webhooks.json)；tests/contract.test.ts 的 Webhook outbox 签名/重试/重定向禁用/跨租户隔离用例。
