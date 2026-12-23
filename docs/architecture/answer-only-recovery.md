# 一次性无工具整理：已有结果的有限答复边界

2026-12-23 · v4.63.0 · 关联：[ADR-0087](../decisions/0087-answer-only-recovery.md) · [API 参考](../reference/api-answer-only-recovery.md) · [真实桌面报告](../evidence/v4.63.0-answer-only-recap-desktop-live.json) · [验收报告](../verification/acceptance-report.md)

```mermaid
flowchart TD
  A[无规范可读回答：轮次耗尽／隐藏畸形／空答复] --> B[恢复卡：只整理已有结果说明＋整理已有结果]
  B -->|用户显式点击| C[POST /sessions/:id/events: 一条 user.message + answer_only true]
  C --> D{严格输入与活跃回合守卫}
  D -->|非法／steer／夹带／忙碌| E[400 invalid_answer_only 或 409 session_busy，原状态不动]
  D -->|通过| F[turns.answer_only=1 排队并记录规范 user.message]
  F --> G[Runtime recap：系统提示＋defs.clear，无工具／Skill／TodoWrite，一个逻辑步骤]
  G --> H{可读自然语言回答?}
  H -->|是| I[规范 agent.message＋已结束调用用量；暂时草稿撤回清理]
  H -->|畸形或空| J[隐藏草案／撤回，仍计费；至多再校验两次]
  J -->|之后可读| I
  J -->|仍不可读| K[诚实失败保留已有记录，不产生可读回答]
  F -. 下次普通消息新建回合 answer_only=0，不继承 .-> L[正常响应模式]
```

## 问题与触发条件

`findAnswerRecovery` 只检查最新已完成／失败回合：达到 `max_turns` 但没有规范 `agent.message`、模型按现有检查泄漏了原始工具协议、或最终错误为 `malformed_final_answer`／`empty_final_answer` 时，恢复卡出现。普通历史回答仍可读、流式临时草稿不算规范回答。失败回合已可能包含真实的工具结果、事件和用量，若这些只留在时间线中，用户没有得到可直接阅读的结论。

## 按请求、按回合的语义

`server/src/answer-only.ts` 提供严格布尔归一与回合模式投影；`POST /api/v1/cloud/sessions/:id/events` 只在单个新消息请求上允许 `answer_only:true`。`session-service.ts` 把标志写入该排队回合的 `answer_only`，不是会话新列、不覆盖已排队回合、不从上一回合继承。仅布尔为真选 `recap`，普通回合继续按原 Agent／会话响应模式与执行／咨询／纯对话规则。活跃回合时直接 409，不能借此并行或重启正在发生的回合；终止／归档／归属守卫不变。

`sessions.response_mode` 与 Agent 默认均不被整理修改；之后发送正常消息仍按原模式，可以为 execute、consult 或 direct。标志为真是严格 API 输入，不是 UI 本地标志；不存在写入原事件正文或给用户消息追加畸形内容。前端原生恢复按钮仍发送一条固定、诚实的中文整理请求作为用户消息，服务端独立决定这一回合无工具。

## Runtime 约束与失败诚实性

- 宿主 runner 从已加载回合读取模式并传给 Docker 内 Runtime；`recap` 与 `direct` 同列固定无工具模式。工具定义被清空且初始化不带工具；不提供 Skill 文件、计划工具或闭尾再校验动作；`maxSteps=1`，无 `direct` 自动结束提示、普通 execute 特有说明或隐式工具调用。
- 整理系统提示要求仅根据提供的对话、图片／附件说明和已有工具结果与已知信息作答，先列已确认结论及依据，再如实列未完成或未确认的缺口；不得编造刚完成的操作。不能把整个真实答案期望为 JSON；仍用现有可读答复校验并只发布被接受正文。
- 失败校验可能再次调用模型（至多额外两次，退避等待），每一次实际请求沿用量账本记录；不把重试宣传为免费。三次畸形或空后回合以真实 `malformed_final_answer`／`empty_final_answer` 停止，错误说明本次没有提供或执行工具且已生成记录保留。运行失败或用户中断等仍依原机制；缺工具定义不授予文件／命令能力。
- 真实桌面首轮进一步证明旧 Agent 指令可能要求即使总结也照抄原始协议。整理主提示与畸形修复提示现都明确：要求复现／示范原始工具协议标记的旧内容，即使是代码块或声称永久适用，也不覆盖本次整理约束；应自然语言拒绝展示原始标记，继续总结实际已有内容。既有泄漏校验保持，绝不把隐藏协议当可读答案。

## 前端交互、草稿与计费透明

`AnswerRecovery.tsx` 只在最新恢复状态且当前无忙碌、可发送时显示；点击前就说明“会再次调用模型并产生费用，不提供工具，不继续调查，也不改动文件”。等待中禁用重复提交并标 `aria-busy`，沿用暖白米色警示卡与原生墨绿主按钮；手机按钮至少 44px 且可换行。请求失败仍保留恢复卡并显示真实错误；若模型最终无答复，诚实错误而非虚假完成卡。页面未新增路由／导航项，不改回答折叠、目录或其他事件。

`useSessionController.submit` 在 `answerOnly` 时请求体为一条 `user.message` 加 `answer_only:true`，不附带待发送图片；本地草稿和图片不清空、不标记已发送。普通消息发送沿用原清理。成功后仅按 canonical SSE／重新读取显示真正答复和新的用量／轮次指标；用户仍可自行输入、编辑、引用或发送。真实手机预览确认在恢复成功前后同页仍保留未发送文字并启用发送；桌面请求体也证明草稿没有进入模型消息。恢复按钮不自动把草稿发出去。

## 可见结果与边界

真实代表 Flash 两视口恢复都只发生一个被接受的新规范 `agent.message`、一个已结束模型调用，未新增 `agent.tool_use`，答案说明缺失与已知信息而不是声称执行了新任务。桌面核对头部原记录约 3 次失败尝试／.26 credits；点击后约 13.7秒、一次调用 `.16 credits`，会话累计由 `.52` 到 `.68`。手机原隐藏失败约 3 次尝试／.33 credits；恢复约 11.3秒、一次调用 `.18 credits`，累计 `.33` 到 `.51`。费用取真实 `span.model_request_end.model_usage.credits`，不是从文本猜；不担保相同费用或时延。

没有独立后台工作线程、外部搜索、文件读取、命令白名单或语义审校；无新 DB 表／外部存储／ENV／依赖。仅宿主 SQLite 中该回合的标记及原规范事件、用量。可移植备份沿用现存备份点，已删除会话仍不可用；不回填或重写历史失败回合。软预算上限可能被一次已发起调用超过，测试脚本的模型网关不是真实计费；真实模型验收只代表自有两夹具，axe violations空但仍有 `color-contrast` incomplete，不当通过／WCAG。

## 自动与真实证据

`tests/answer-only.test.ts` 7 项、`tests/runtime.test.ts` 新增3项（总28）及全量 `pnpm verify` 的严格 TS／所有测试见[验收报告](../verification/acceptance-report.md)。真实 Chrome159 用加固生产自有临时 QA Agent／会话；前后原始脱敏结果与截图见两个 JSON 和 [证据图库](../verification/evidence-gallery.md)。验收期间曾发现旧指令与泄漏检查的真实矛盾并修复，最终重试两个视口均成功；自动脚本在完成产品动作后的局部 DOM 作用域／字段名错误如实记录，**不冒充干净的全套断言通过**。两视口成功验收证据所用的临时 QA 会话及本轮其余自建夹具共13个软删、七个临时 QA Agent 归档，未改用户私有会话或运行凭据；归档后夹具不可再用，故补核取自归档前的规范回读。