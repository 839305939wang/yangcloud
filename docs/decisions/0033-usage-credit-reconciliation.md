# ADR-0033：统一 Credits 口径并解释用量用途

> Accepted · 2026-12-21 · v4.9.0 · 返回 [ADR 索引](./README.md) · [验收报告](../verification/acceptance-report.md)

## 背景

v4.8.0 的真实控制台同时给出两个都叫「Credits 已用」的数字：概览页显示 15.21 Credits，那是未删除会话的 `sessions.total_credits` 快照之和；用量与成本页显示 17.28 Credits，那是 `usage_ledger` 的计算账本合计。差额恰好来自 18 次 `category=prompt_assist` 提示词辅助调用（2.07 Credits）——它们没有会话归属，因此不可能进入任何会话快照。两个数各有用途，但页面没有说明范围，还在概览页用同一片区域混用了全时段调用数和仅 7 天的图柱，浏览器本地日期也与服务端 UTC 日分组不一致。这是产品可信度问题；只改文案而保留含糊结构不够。

## 决定

1. **「整个工作区用了多少模型费用」以 `usage_ledger` 为唯一依据。** 保持现有记账写入和 1 credit = USD $0.01 列表成本估算口径不变。概览与用量页的最高层 Credits 数字都来自同一 `usage.credits`，不再将可相加的会话快照当作总用量。账本是估算，不是服务商实际账单；提示词辅助计入账本，但不扣任何会话预算。
2. **显式拆开账本合计与会话快照。** `sessions.total_credits` 继续是每个会话自己的权威快照；提示词辅助不属于会话。为兼容旧 API 消费者，现有 `totals.credits`（未删除会话快照之和）字段与值不改，但标记为兼容字段，控制台不再用它作为当前用量标题。需要总账口径的调用方读 `usage.credits`；需要单会话口径的读该会话的 `total_credits`。
3. **用量聚合增加 `by_category`。** `usageSummary()` 从同一租户的 `usage_ledger` 按 `category` 分组，返回 `category/calls/credits/cost_usd/input_tokens/output_tokens`，数值为数字，固定按 `agent`、`prompt_assist`、其余用途的稳定顺序排列。`GET /api/console/usage` 与 `GET /api/console/dashboard` 的 `usage` 都经此函数携带同一数组；既有 `calls/credits/cost_usd/input_tokens/output_tokens/by_day/by_model` 字段不改。这里是现有账本的聚合，没有新表、迁移、任务或新写入。
4. **用量页把总额变成可解释的用途核对。** 移除只重复总额的装饰性圆环和简单四行键值。新「按用途核对 Credits」卡显示账本合计与用途行（Agent 会话、提示词辅助、未知类别回落「其他用途」），每行给出来源说明、调用数、Credits、占账本的比例条；另明确写出会话快照与账本的关系，以及为什么提示词辅助不会出现在任何会话里。比例条是装饰性 `aria-hidden`，文字本身表达金额与说明。
5. **概览页把标题、提示和图脚对齐。** 主标题读账本累计并提示其中包含提示词辅助；副标题说明 UTC 按日汇总全部调用；日期键用 `Date.UTC` 生成，与服务端的 UTC 日字段一致；图脚改用同一组 7 天的调用数、输入/输出 tokens 与 Credits，并明确标「7 天」。不再用全时段计数描述只显示 7 天的柱状图，也不再使用「按模型计费快照统计」这一不准确说明。
6. **保留无操作改变的边界。** 不改计费公式、金额记录、预算软上限、模型供应商、提示词辅助或会话语义；不增加路由、依赖或环境变量。显示保留现有的两位小数；对账判断看账本原始 `cost_usd` 与分组字段，不把舍入后的 display 值用于结算。

## 取舍与被放弃方案

- **不把 `totals.credits` 直接改成账本合计。** 那会悄悄改变现有 API 快照字段的契约，也可能让旧客户端把重复/错位的数嵌入新界面。保留字段并明确标为兼容，同时新增结构化的用途拆分，让调用方为自己的问题选口径。代价是兼容字段仍在：只读 API 而不读说明的人仍可能误用，因此控制台字段指南与 API 参考必须明确两者。
- **不把所有会话快照相加来近似总账。** 提示词辅助永远没有会话归属，已软删会话的记录可能还留在账本，某些中断窗口也不是快照加总能覆盖的。因此两套数字是不同问题，不做强行相等、不做反写。
- **不引入币种换算、团队分摊、税、账单同步或成本预算告警。** 本版只解决已存在账本的可解释展示与聚合；DeepSeek 官方仍是目录估算价，按用户/团队/预算桶归因也没有可用数据源。
- **不把 `by_category` 做成持久报表或必须更新的数据库字段。** 当前是单个 SQLite 聚合查询，足够当前规模；规模更大时再考虑物化或汇总表，不宣称高并发分析性能。

## 成本与限制

- 每个概览/用量请求多一次按工作区与 category 分组的有界聚合；未新增索引或后台写。两接口复用同一计算，不改变数据库 schema。
- 用途类别来自账本 `category`；目前为 `agent` 与 `prompt_assist`，UI 为未知类别保留「其他用途」而非静默丢弃。UTC 日分组不转换为访问者本地时区；按日、按模型与按用途是不同切面，不表示每笔原始调用的实时对账单。
- 控制台 headline 已不再声称会话快照总和等于账本；`totals.credits` 仍可能因提示词辅助或已删除会话不等于 `usage.credits`。这是对兼容字段的有意保留，不是对账漏洞。
- 隔离验收使用写入临时 SQLite 的合成账本行，不调用真实模型，不花额度，不写生产数据；它证明展示/接口口径，不评估真实模型写作质量或供应商账单。

## 验证与证据

- 契约测试新增「dashboard uses the complete ledger credit total and reconciles it by purpose」：往隔离数据库插入两类账本行，断言 dashboard 与 usage 的 `credits`、`calls`、`by_category`、`by_day` 完全一致，各用途切面分组不重不漏，成本/tokens 增量相符，旧 `totals.credits` 不被改写，且另一工作区看不到这些聚合。
- 真实 Chrome 隔离验收 35/35 检查通过（临时数据目录、独立端口、真实 server/Chrome，无付费调用）；原桌面真实问题被复现为同一条件下两处口径不一致，再验证修复。合成账本 7 行共 7.40 Credits：Agent 4 次 6.50、提示词辅助 3 次 0.90，会话快照保持 6.50，UTC 近 7 天合计 6.40 / 6 次；绑定了本地时区的读者不能误改这两个日期。
- 桌面 1440×900 与手机 390×844 无外层横向溢出，新卡在手机上完整换行可读；axe 对概览与用量页 violations 为空。incomplete 的对比度观察未人工判定，不能当作通过。逐项 checks、原始读数与截图见[live JSON](../evidence/v4.9.0-usage-live.json)、[概览桌面](../evidence/v4.9.0-usage-overview-desktop.png)、[用量桌面](../evidence/v4.9.0-usage-breakdown-desktop.png)、[用手机](../evidence/v4.9.0-usage-breakdown-mobile.png)与[概览手机](../evidence/v4.9.0-usage-overview-mobile.png)。
- 上线前只读生产快照：v4.8.0 的 146 个账本行总 17.28 Credits（Agent 128 次 15.21；提示词辅助 18 次 2.07），14 个未归档快照合计 14.56，加1 个已归档快照 0.65 正好 15.21，同属 agent 类；提示词辅助为 0 会话归属。该快照说明真实差额，不修改生产账本；最新完整交付验证见[验收报告](../verification/acceptance-report.md)。
