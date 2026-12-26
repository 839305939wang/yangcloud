# 结构化澄清：公开契约与内部工具

> v4.90.0 · 2026-12-26 · [ADR-0114](../decisions/0114-structured-clarification.md) · [架构](../architecture/structured-clarification.md) · [Session API](./api-sessions.md)

## 1. 对公开 REST API 的影响

v4.90 **不新增或修改公开路由、请求／响应字段、数据库列或事件类型**。已有的 `GET /api/v1/cloud/sessions/:id`、`GET .../events`、SSE `/events/stream` 中的 Session 现在可能出现 `stop_reason.type = "requires_action"`：这一轮已进入 idle，但并非任务完成，正等待用户回答问题。此前使用 stop reason 的调用方应把未知枚举按不完整状态处理，不能把所有 idle 当作已完成；`stop_reason` 的 `{type: ...}` 结构保持不变。

前端使用的规范事件序列如下（示例，`input` 是模型生成内容）：

```json
{
  "type": "agent.tool_use",
  "name": "AskUserQuestion",
  "input": {"questions":[{"question":"先做哪一项？","header":"优先级","multiSelect":false,"options":[{"label":"接口"},{"label":"界面"}]}]}
}
{
  "type": "agent.tool_result",
  "tool_use_id": "<上一条工具事件的 id>",
  "is_error": false,
  "content": [{"type":"text","text":"已向用户显示结构化问题卡片，本轮结束并等待回答。用户尚未回答；不要假设任何选项已被选择。"}]
}
```

随后是正常的 `session.status_idle`，其 stop_reason 类型为 `requires_action`。提问事件与结果保留在规范历史、分页事件和导出中；不是单独的表单记录。用户点发送后，出现一条普通 `user.message`（其文本是用户编辑后的草稿），再开始新的普通回合；待答卡片随即不再投影。SSE 不新增 `clarification.*` 事件，API 响应也不带“已选答案”或“跳过问题”等新字段。

## 2. 内部工具 `AskUserQuestion`

模型可见 schema 来自 `server/src/agent-question.ts` 的 `ASK_USER_QUESTION_TOOL_DEFINITION`：

| 参数 | 约束 |
| --- | --- |
| `questions` | 1–4 项 |
| `questions[].question` | 必填，规范化后 1–500 个 Unicode 码点 |
| `questions[].header` | 可选，最多 40 个码点 |
| `questions[].multiSelect` | 可选布尔，缺省 false |
| `questions[].options` | 2–6 个 `{label, description?}`；label 必填 ≤120，description ≤500 个码点；同题 label 经 NFKC＋casefold 后须唯一 |

所有文字去 NUL、CRLF／CR 统一 LF、trim。这个工具只在 execute／consult 的普通步骤可见；direct／recap 无工具，也不存在无工具收尾步的调用。成功提示必须是这一批唯一的工具调用，混合批次会得到 `is_error:true` 的纠正提示，不进入 requires_action；参数无效亦为非成功，不会渲染卡片。它不经过公开 REST；只作为本轮工具调用写入既有规范事件，既不增加权限、也不替代任何确认。

## 3. 前端投影与用户操作

只在 idle 且 stop reason 为 requires_action、且最近的 Ask 工具调用有匹配的非错误结果与有效输入时显示 `PendingClarificationCard`。用户点「把回答填入输入框」仅把普通文本追加到本地输入框的现有草稿末尾（保留图片），不自动提交；实际上送仍由用户点发送，走现有 Session 消息提交 API。未发送时刷新页面可重新显示同一张待答卡片（来自规范事件），但表单选择与补充文字只存在本地组件内，不跨刷新保存。没有单独的回答／跳过 API。

## 4. 边界

结构化问题是模型提示与用户可控草稿辅助，不是调查、事实核验、访问申请或自动任务完成。它不会自动选答案是、同意、覆盖预算或授予权限；服务端也不验证用户是否完整回答了每一题（至少一题有选择或文字即可填入）。没有超时、待办收件箱、提醒、跨设备表单草稿或回答统计。模型可能误用、误述或给出不充分的选项。详见[ADR-0114](../decisions/0114-structured-clarification.md)与[验收报告](../verification/acceptance-report.md)。