# 会话级每轮步骤上限（v4.82.0）

> v4.82.0 · 2026-12-26 · [ADR-0106](../decisions/0106-session-step-limit.md) · [API 参考](../reference/api-session-step-limit.md) · [验收报告](../verification/acceptance-report.md) · [数据模型](./data-model.md)

每个会话可在空闲时显式选择自己未来普通回合的**逻辑步骤上限**。它只影响下一轮及之后的运行，不修改冻结 Agent、历史、预算或服务器默认。超过 64 步的设置不被接受；不填回恢复服务器默认。默认额度仍来自 `YANGCLOUD_MAX_STEPS`（初始默认 12）。

## 存储与公开投影

`sessions.max_steps` 是可空 INTEGER：`NULL` 表示跟随服务器默认；`1..64` 是会话覆盖。启动时通过 `ensureColumn` 添加，旧会话自动为 `NULL`，行为不变。只有这一列；无新表、路由或后台任务。

公开 Session 读取 `server/src/session-step-limit.ts` 与序列化器得到：

| 字段 | 含义 |
|---|---|
| `max_steps` | 有效上限：合法覆盖，否则当前服务器默认；总是至少为 1 的整数。 |
| `max_steps_source` | `session`（本会话设置）或 `server`（跟随默认）。 |
| `default_max_steps` | 当前进程服务器默认；不会随单会话修改。 |

服务端严格只接受 JavaScript number、1–64 的整数；`null` 恢复继承。字符串 `"3"`、布尔、空串、小数、0、65、NaN 都 400 `invalid_max_steps`（先于忙碌检查返回）。这比旧 `YANGCLOUD_MAX_STEPS` 环境解析更严格：环境默认缺失或无效回退 12，仍有原宽松 floor 行为；但无法通过 API 制造越界覆盖。遗留的无效存储值读取时按服务器默认解释，不当作有效覆盖。

## 更新、幂等与事件

`POST /api/v1/cloud/sessions/:id`（也承载既有标题、模型、答复方式等更新）可同时带 `max_steps`。要改变时必须会话空闲且无活动 turn，否则 409 `session_busy`（已归档／软删／跨工作区沿用既有写入口 404/409）。通过后更新发生在普通会话 PATCH 内：

- 只有实际改变覆盖值才写列并推进 `updated_at`，追加既有 `session.updated`，同时广播现有 Webhook。事件载荷带 `max_steps`、`max_steps_source`、`default_max_steps`。
- 提交同值：`max_steps` 部分不改列不触发事件不推进 `updated_at`；仅设置这一个字段的同值请求是幂等无副作用。若同批还改标题等，则按其它字段正常处理。`null` 显式把会话恢复继承；在有合法默认时有效值与来源仍可读。
- 修改不改 Agent 版本、模型、答复方式、联网、预算、过期检查点、历史消息、usage 或费用。没有专门的 Webhook 新事件类型。

## 回合生效点

`runner.ts` 在普通回合开始、发放宿主 Gateway capability 前读一次 `sessionMaxSteps(session)`。随后：

1. 同一值作为 `maxSteps` 传给 Runtime 的普通循环；
2. 同一值参与 `issueModelCapability({... maxSteps})` 的调用次数上限：`Math.max(3, maxSteps * 3 + 2)`。宿主配额含失败重试；它防止 Runtime 超过它被赋予的额度，不是额外步骤。

因此在一轮运行中修改（API 会拒绝）无从生效；修改应用于以后创建的普通回合。活动 turn 的取消和恢复仍由既有 Runner 负责。用户下次普通发消息使用新值；排队 follow-up 被提升出的普通回合也使用新值。上下文检查点的手动摘要调用不是普通回合，不使用此上限。手动检查点的 token／字符与费用规则不变。

### 各种答复方式

- **execute**：按照此上限运行工具步骤，最多 `maxSteps - 1` 次可工具交互步骤，最后一个逻辑步骤自动要求无工具收尾（自动收尾步骤也计入）；因此上限很小或任务未完成时可在收尾后以 `max_turns` 诚实停止。重试增加真实模型调用与费用，但逻辑步骤数不增加。把上限调大只提供空间，**不保证任务成功**。
- **consult**：业务规则仍为最多 5 个逻辑步骤；会话设更高只仍受 5 步限制。见 [答复方式说明](./per-session-response-mode.md)。
- **direct** 与 **recap/answer_only**：固定 1 个无工具步骤；会话保存的步骤设置不会被抹除，切回普通执行时继续生效。
- 既有**软预算**：每次模型调用前检查；正在进行的调用仍可能让累计花费超出预算，最多一格调用。步骤上限不是金额上限，调高它可能增加实际费用。

## 控制台

「用量」卡在预算下显示有效上限、来源（本会话设置／服务器默认）与「调整」。共享 `Modal` 表单 `SessionStepLimitDialog`：当前上限／服务器默认两张只读卡、数字输入 1–64（原生 min/max/step、aria-invalid 与就地错误）、保存上限与「恢复默认」。未保存草稿离开需要确认；提交同值或非法输入时保存不可用；保存／恢复期间禁用并 loading。成功后关闭并显示行内 status「每轮步骤上限已设为 N 步，将从下一轮开始生效。」或已恢复服务器默认文案；失败保留输入并 role=alert。刷新后 GET 的字段仍在。原触发按钮还在时焦点回到它。

忙碌、发送中、归档、终止或保存中按钮确实禁用，并说明原因。模态文案说明最后自动收尾步、重试另计调用、只影响未来普通回合与不保证成功，列出 execute／consult／direct 的差异和软预算可能超一格；没有「顺便保存到 Agent」等误导。无新页面／路由／第三方组件。移动端键盘都能用，手机按钮至少 44px。

## 验证与边界

见 [验收报告](../verification/acceptance-report.md)：自动静态/HTTP/迁移／capability 检查，加上桌面和手机真实浏览器对长期真实 Flash 会话的 3→6→默认实测；第一个回合确实在写入 A1、A2 后被 `max_turns` 截住，提升后同一会话完成剩余步骤并 `end_turn`。这只展示机制，不是语义正确或所有模型的保证。测试环境默认设 9、生产设默认 12，它们属于各自部署。

不支持：每回合临时上限；回合中调整；自动动态升级；跨设备偏好；服务器默认的实时热更；任务成功或金额预测；新的编排器。仍是单机进程，本地 Runner 读会话值生效；多节点的同值一致性不是此功能目标。无 API 权限新角色：仍沿用现有会话读写授权。证据说明在 [验收报告](../verification/acceptance-report.md) 与 [证据图库](../verification/evidence-gallery.md)。
