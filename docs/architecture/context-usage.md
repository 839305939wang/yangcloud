# 上下文占用：最近一次请求的账本读数

> v4.86.0 · [ADR-0110](../decisions/0110-context-usage-meter.md) · [API 参考](../reference/api-context-usage.md) · [上下文检查点](./context-checkpoint.md) · [验收报告](../verification/acceptance-report.md)

## 为什么有这个数

手动上下文检查点解决了「较早的消息能否变短」，但只看到聊天条数仍不足以判断何时值得整理。这个读数只回答：**当前会话、当前有效模型最近一条已记录的普通 Agent 请求记了多少输入与输出 token，占目录上下文窗口多少。** 它是已记录用量的回看，不是下一轮请求的预测，也不会自动做决定。

## 读取路径

`server/src/context-usage.ts` 的 `contextUsageForSession(session)` 是唯一读取规则：

1. 用与 Session 公开投影一致的 `sessionModelKey(基础模型, session.model_override)` 取得当前有效模型（会话覆盖优先于冻结 Agent 快照）。模型必须在目录里、是可用 chat 模型且有正数 `context_window`，否则返回 `null`。
2. 只查本会话 `usage_ledger`：`session_id = ? AND category = 'agent' AND model_key = ? AND (input_tokens + output_tokens) > 0`，按 `created_at DESC, rowid DESC` 取一行。所以摘要或提示辅助调用、其它模型、零 token 行和别的工作区不参与；同时间戳取后写入的行。
3. 把输入与输出 token 防御式取非负极小整数值；`used_tokens = input_tokens + output_tokens`，`used_percent = Math.round(used / context_window × 10000) / 100`，返回 `model_key`、`recorded_at`（账本行的 `created_at`）。没有可用行就是 `null`，不是零。

它不调用模型、不写库、不写入缓存，也没有新表、列、路由、ENV、依赖或账本类别。已有上下文检查点生成／更新／清除仍照原规则；`server/src/context-checkpoint.ts` 的视图额外附带这个值。`context_usage` 不是 `Session` 的持久列，不使用 Session 的 `updated_at` 或 `session.updated`。

## 公开投影

`ContextCheckpointView` 为 `{checkpoint, total_messages, messages_since_checkpoint, context_usage}`。`context_usage` 为非空对象时含 `input_tokens`、`output_tokens`、`used_tokens`、`context_window`、`used_percent`、`model_key`、`recorded_at`；无匹配为 `null`。既有 `GET /api/v1/cloud/sessions/:id/context-checkpoint`，成功 `POST` 与幂等 `DELETE` 都用同一视图，所以三个响应形状一致（POST 另外含 `session`）。读取无需模型调用或费用。完整字段及例子见 [上下文占用参考](../reference/api-context-usage.md)。

## 界面与无障碍

`web/src/features/session/ContextUsageMeter.tsx` 挂载于 `SessionAside.tsx` 的「上下文检查点」卡标题之后；`context_usage` 为 null 时整块不渲染，编辑／生成入口与真实空态照旧。`contextUsageModel.ts` 纯投影负责百分比、阈值和读屏文字。

- 标题为「上次请求的上下文占用」，同时显示百分比；正文显示合计／窗口与输入／输出，并固定说明「只统计上一次已记录的模型请求，不是下一轮的精确预测；换模型后会按新模型的记录显示。」
- 原生 `role="progressbar"` 的 `aria-valuemin`／`aria-valuemax` 是 0/100；视觉宽与 `aria-valuenow` 只钳制到合法范围，`aria-valuetext` 使用诚实百分比。`used_percent` 大于 100 时文字与读屏仍报真实超过 100 的值，不虚构「最多 100%」。
- 百分比四舍五入到两位小数并去掉无意义尾零；极小但为正的值显示 `<0.01%`，视觉条至少 2px 提示存在，不把正占用说成 0。
- `CONTEXT_USAGE_ATTENTION_PERCENT = 75` 是前端关注线：达到时多一句可以生成或更新检查点的建议。它不弹窗、不发通知、不自动摘要、不阻止发送；未达线不显示该建议。
- 无新路由或页面；CSS 仅追加 `.context-usage-*` 作用域。读数不写入会话历史、草稿或本地存储。

## 边界与取舍

- **只显示一个现行模型的最后记录**：切换模型时，在新模型有自己的 `agent` 行前返回 null；切回可再看原模型那条，因为旧账本未删除。目录窗口或模型可用性变化也会影响投影；账本值原样保留。
- **不是估算器**：不用字符数、第三方 tokenizer 或模型最大输出猜下一回合；同一模型下一次请求可能因新消息、工具、图片、上下文检查点而不同，不能把它当保证。
- **可能记的是失败尝试**：账本包含有记录的失败／重试模型调用的 token；读数是账本事实，不保证那条请求成功或答复正确。也不能拆出系统提示、工具定义、图片、历史和输出的占比。
- **不改检查点行为**：生成摘要的这次调用写 `context_checkpoint` 行，不计入读数；生成前最后一条 `agent` 行仍显示，下一普通回合成功记录后才更新。清除只去摘要，不删账本。
- **没有自动控制**：没有 75% 自动摘要、后台提醒、每轮曲线、按角色分项、跨模型汇总、费用预测或强制阻断；单机自托管、Docker 共享内核、软预算与语义未核验边界沿用。

## 验证索引

`tests/context-checkpoint.test.ts` 共 11 项通过，其中新增百分比、阈值、可访问文字纯规则及只读投影集成断言；全量数字、真实 Chrome159 两视口 29/29 的流程与 axe incomplete 说明见 [验收报告](../verification/acceptance-report.md) 与 [证据图库](../verification/evidence-gallery.md)。
