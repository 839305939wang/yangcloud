# ADR-0004 · Credits 按 list cost 记账，total_credits 是快照

- 状态：Accepted · 2026-12-19 · 关联：[04 API](../archive/v1.0/04-API-AND-COMPATIBILITY.md)、[05 §3.3](../archive/v1.0/05-TEST-ACCEPTANCE.md)

## 背景

Qoder 的用量是 Credits，不是裸 token；文档说明 span `model_request_end.model_usage.credits` 是本次消耗、可能不覆盖全部计费调用，实测样例 span 4.05 而累计 `usage.total_credits` 是 4.63；所以不能把 span 值相加冒充账单。我们接的是 OpenCode Go 与 DeepSeek 官方两个真实服务，没拿到 Qoder 的账务结算 API。

## 决策

1. 公开显示口径定为 **1 YangCloud credit = USD 0.01 的模型 list cost**。
2. 每次模型请求成功返回 usage 后，优先用上游 `usage.opencode.list_cost`（美元）换算，`credits = floor(USD × 100 × 100) / 100`（每请求向下保留两位）；无 list_cost 时用目录估计价；无可靠 usage 则标记不足。
3. `usage_ledger` 每次调用一条不可变记录：model_key/provider/model/request_id、input/cached/output/reasoning tokens、credits、原始 cost_usd、latency、session/agent/turn。UI 的用量与模型拆分来自 ledger 聚合。
4. Session 的 `model_credits` 是累计结算字段，`total_credits = ROUND(model_credits + sandbox_runtime_credits, 2)`。`session.usage` 在 turn 结束前发的是快照，**`total_credits` 为对外权威，不由 span credits 求和重建**。`sandbox_runtime_credits`、`tool_credits` 目前保留字段与 0/空值，不假装计费。

## 备选与为什么没选

- **按 token 单价自己算后乘以汇率：** 无法覆盖 OpenCode 提供的真实 list_cost/优惠与缓存；没有官方发票时更不能声称是账单。
- **从 span.model_request_end 累加总额：** 文档实测反例说明 span 不一定覆盖每次计费；我们在实际 session 的 usage 事件也以总量快照为准。
- **只统计 token 不记录美元：** 无法对账，所以 ledger 同时保留 cost_usd 原值。

## 后果与真实数字

最终 10 次调用：OpenCode Go `deepseek-v4.1-flash` 9 次，credits 0.21（in 14912 / out 635），原始 list cost USD 0.0026178；DeepSeek 官方 `deepseek-flash` 1 次 credits 0.01（in 1020 / out 10），估算 cost USD 0.000159；会话总量分别是 0.21 与 0.01，用量页总计 0.22。逐次截断导致「credits × $0.01」与原 USD 小数的精确关系有差异（OpenCode 原 USD ×100 约 0.2628 而按次取整后为 0.21）；ledger 的 cost_usd 保留原值，所以可审计。DeepSeek 官方目录价标 `pricing_estimated:true`，不能当官方账单。

代价/未做：没有 sandbox 秒级 runtime 计费、tool 成本、充值、余额冻结、并发锁账或发票；1 credit 只是平台显示口径而非 Qoder 商业汇率的声明。本轮未用 Qoder 体验额度做真实对账采样。

## 证据

`server/src/runner.ts` 约 94–108 行 recordModelUsage/emitUsage（注释指向本 ADR 的编号）；`server/src/model-catalog.ts` estimateCredits；`server/src/db.ts` usage_ledger；docs/05 §3.3 与 §6。
