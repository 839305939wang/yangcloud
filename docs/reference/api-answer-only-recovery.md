# 一次性无工具整理 API（v4.63.0）

> **v4.95.0 增量（当前；无新路由或请求字段）**：沿用既有 `answer_only:true` 请求与校验不变。整理／普通／纯对话／执行收尾校验重试耗尽时，`session.error.error` 可带可选 `stage`（`recap`／`ordinary`／`direct`／`closing`）、`attempts` 与仅执行收尾使用的 `max_steps`；这些只用于诊断与分场景恢复卡，不持久化被拒收正文。执行收尾失败文案明确本轮模型步骤用尽且自动收尾不可读；整理失败仍属 `recap`，重试次数与计费不变。恢复卡仅把建议步骤上限预填进既有会话更新对话框，仍需用户保存才写库；「整理已有结果」仍只在用户点击后发起一次新的 `answer_only:true` 回合并可能计费，不自动调用或改预算。见[事件与流式](./api-events-and-streaming.md)与 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)。

在既有 `POST /api/v1/cloud/sessions/:id/events` 请求体加严格布尔 `answer_only`，让这一条新用户消息对应的排队回合仅用模型归纳已有结果；没有新的独立 URL。仍走当前登录身份、工作区隔离、同源写保护、事件有序日志与统一错误信封 `{type:"error",request_id,error:{type,message,code?}}`。前端恢复按钮通过同一 API 发送普通规范 `user.message`，另附 `answer_only:true`，不直接调用模型或写回答事件。

## 请求与严格输入

普通请求保持原样；显式整理：

```json
{
  "events": [
    {
      "type": "user.message",
      "content": [{ "type": "text", "text": "请只根据上面这一轮已有的工具结果，用一次答复整理结论与缺口。" }]
    }
  ],
  "answer_only": true
}
```

- `answer_only` 可省略（普通回合），布尔 `true` 请求一次性无工具整理，布尔 `false` 为普通回合。`1`、`0`、字符串、`null`、数组、对象等不是严格布尔，返回 `400 invalid_request_error` 且 `error.code="invalid_answer_only"`：`answer_only 必须是布尔值 true 或 false。` 整个请求不写消息或回合。
- `answer_only:true` 只允许该批 `events` 恰为一条 `user.message`；空批次、混合其他事件类型、夹带多个用户消息都沿用输入错误或返回 `400 invalid_request_error`／`invalid_answer_only`。与 `busy_mode:"steer"` 同时使用被拒：`answer_only 只用于普通的新消息，不能与 busy_mode:"steer" 同时使用。` 普通 busy 模式校验不因此放宽。
- 该会话已有活动或待恢复回合时返回 `409 conflict_error`，`error.code="session_busy"`，信息为 `本轮尚未结束，不能整理已有结果。请等待智能体完成后再试。`；不取消／并入／并行原回合。终止、软删、未知或别租户的会话按既有守卫拒绝，不泄露归属。
- API 输入只设本次回合意图，不改 Session／Agent 的 `response_mode`，不会把后续回合变无工具。内部持久字段是回合 `answer_only`，不是可用来跳过校验的响应模式覆盖。

## 成功行为与停止语义

成功受理沿用事件提交的 `200` 和既有返回形状，随后经原有 SSE 获取规范事件；调用方不要假设 HTTP 响应本身已经是最终答复。新队列回合保存 `answer_only=1` 并由 Runtime 以一次性 `recap` 策略执行：不给工具定义、Skill／计划工具，仅一个逻辑生成步骤；旧指令冲突不得要求复现或照抄原始协议标记。

- 可读自然语言结果才成为规范 `agent.message` 并更新会话用量。正常完成结束原因 `end_turn`；若被截断则为 `max_tokens`，不把未读到的内容补写成成功。
- 畸形／空结果隐藏或撤回未接受临时内容，沿现有校验至多再重试两次；这些调用真实发生并记录 credits。仍不可读时留下真实 `malformed_final_answer` 或 `empty_final_answer` 失败，说明本次没有工具且已有记录保留，不产生可读助手回答；恢复入口可再次由用户显式触发，但不会自动发或自动扣费。
- 没有工具事件与新增文件操作由本轮不给工具保证，不是根据答案语义猜测；真实模型仍可能表述不完整或错误，需核对工具证据。预算检查在每次模型调用前软执行，可能超出一个已发起调用的额度；一次逻辑生成步骤不代表展示给用户的费用恒定。

## 恢复界面与不继承

恢复卡只在当前最新终态适用时出现，说明重新调用会收费且不调查／不改文件；发送前无自动请求。请求进行中禁用再次触发；错误真实显示，不乐观清掉草稿。`answer_only:true` 成功后不清理未发送本地文字或图片，也不把图片带进该次整理。下一条普通 `user.message` 的请求不传此标志即正常执行原模式；即使复用同一 Session、重载或跨设备也不会继承上一回合标志。

没有批量整理、历史回填、定时摘要、逐用户审批、跨工作区搜索、新 webhook 类型或额外模型提供方。实现、失败优先级和限制见[一次性无工具整理架构](../architecture/answer-only-recovery.md)与 [ADR-0087](../decisions/0087-answer-only-recovery.md)；所有已加载列表仍使用现有[会话 API](./api-sessions.md)与规范[事件流](./api-events-and-streaming.md)。
