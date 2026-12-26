# 上下文占用参考（context_usage）

> v4.86.0 · 相关：[API 门户](./api.md) · [ADR-0110](../decisions/0110-context-usage-meter.md) · [架构](../architecture/context-usage.md) · [上下文检查点参考](./api-context-checkpoint.md) · [验收报告](../verification/acceptance-report.md)

没有新增 API 路由。既有上下文检查点视图 `GET /api/v1/cloud/sessions/:id/context-checkpoint`，以及成功 `POST`、幂等 `DELETE` 的同址响应，现在多一个只读字段 `context_usage`。它复用 Cookie/API key、工作区归属、同源写保护、404 隐藏跨工作区等既有边界；匿名 401，未知／已删除／跨工作区仍按既有规则隐藏。读取不调用模型、不写库、不收费。

## 响应

```json
{
  "checkpoint": null,
  "total_messages": 4,
  "messages_since_checkpoint": 4,
  "context_usage": {
    "input_tokens": 676,
    "output_tokens": 34,
    "used_tokens": 710,
    "context_window": 1000000,
    "used_percent": 0.07,
    "model_key": "opencode-go:deepseek-v4.1-flash",
    "recorded_at": "2026-12-26T08:00:00.000Z"
  }
}
```

上面是形状示例，实际数字以当前工作区数据库为准。`context_usage` 为 null 表示当前有效模型没有可用的匹配记录（不是 0 占用）。`checkpoint` 仍可能是 null；生成、更新或清除检查点本身不改变这一读数字段，除非同时有新的符合条件账本记录。

| 字段 | 类型 | 含义 |
|---|---|---|
| `input_tokens` | integer ≥ 0 | 最近一条匹配 `usage_ledger` 行的输入 token 记录。 |
| `output_tokens` | integer ≥ 0 | 同一行的输出 token 记录。 |
| `used_tokens` | integer > 0（非 null 时） | 上述两者之和；不是多个回合累计。 |
| `context_window` | integer > 0 | 当前有效模型目录项的窗口显示值，不做估算。 |
| `used_percent` | number | `round(used_tokens / context_window * 10000) / 100`；可大于 100，不截断真值。 |
| `model_key` | string | 产生该记录且仍与当前有效模型相等的模型键。 |
| `recorded_at` | ISO 字符串 | 该账本行的 `created_at`，不是服务器本次读取时间。 |

## 选取规则

有效模型由当前 Session 的 `model_override` 覆盖与冻结快照的基础模型解析；它必须是目录中可用的 chat 模型且 `context_window > 0`。之后只取本会话、`category = 'agent'`、`model_key` 等于有效模型、`input_tokens + output_tokens > 0` 的账本行，按 `created_at DESC, rowid DESC` 取最近一条。`context_checkpoint` 摘要调用、`prompt_assist` 等其它类别、其它模型、其它会话、零 token 行不参与。没有匹配时为 null。

账本可能包含当时发送的工具定义、摘要、历史与模型输出，字段只给这项已记录请求的总量，无法从 `context_usage` 拆出组成部分。它可能记录失败尝试的用量，不保证是成功答复；它不是下一轮请求的预测或 tokenizer 产物。当前模型窗口变化或切换模型后按新模型重新计算／可能隐藏，切回可再次看到该模型之前记录。`DELETE /context-checkpoint` 不会删除账本或 `context_usage`。

## 变更与界面

既有检查点写入、错误码、限额、用量入账规则均未变。新增字段不改变 Session 基础对象刷新语义，也不写 `session.updated`；`reasoning_effort`、模型覆盖和其它设置仍照旧。该响应不要求新权限或新角色。

控制台空闲会话右栏「上下文检查点」卡读取该字段：显示百分比、`role="progressbar"`（真实文字百分比，视觉与 aria-valuenow clamp 到 0–100）、已用／窗口、输入／输出及「不是下一轮精确预测」提示；≥75% 的提示线只提醒可考虑检查点，不自动调用。无匹配记录不显示读数。详见 [架构](../architecture/context-usage.md)。

## 自动验证对应

`tests/context-checkpoint.test.ts`（`pnpm test:context-checkpoint`）现有 11 项，含空态、最近同时间戳 rowid、只取当前模型与 agent 类别、零 token 不替换、切模型隐藏与切回、未知模型、读取无写入／无模型调用与阈值纯规则。真实 Chrome159 两视口各 29/29 的隔离 Flash 验收与 axe 限制见[验收报告](../verification/acceptance-report.md)。