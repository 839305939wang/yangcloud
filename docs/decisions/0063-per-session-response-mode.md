# ADR-0063：每会话答复方式——继承 Agent 默认，在空闲时显式覆盖

- 状态：Accepted（v4.39.0，2026-12-22）
- 相关：[每会话答复方式架构](../architecture/per-session-response-mode.md) · [Sessions API](../reference/api-sessions.md) · [验收报告](../verification/acceptance-report.md) · [ADR-0062](./0062-response-modes.md) · [ADR-0061](./0061-answer-integrity.md)

## 背景

v4.38.0 让每个 Agent 保存默认的「执行任务／咨询答复」，避免足球知识咨询被当作多步工程。但 Agent 级默认只影响之后新建的会话：一段持续工作的对话经常先问一个快速判断，随后要修改文件，再回来问一个解释。为了切换而新建 Agent 或会话会丢掉上下文，也会让旧工具结果被重复执行。用户真正需要的是在同一会话里、在合适的时刻，明确选择接下来怎么答复。

## 决定

1. **一个有继承的每会话覆盖，不改 Agent。** 既有 sessions 表增加可空 response_mode 列；NULL 表示继承该会话冻结 Agent 快照的 metadata.response_mode（只有精确 consult 进入咨询，其余为 execute）。有效值是两个输入合成后的结果：会话显式 execute/consult 优先，否则用快照默认。不改写 Agent metadata、不生成 Agent 版本、不改变已保存快照；已有与会话新建默认都是 NULL。
2. **服务端返回有效值，只持久化显式覆盖。** 会话 DTO 的 response_mode 始终返回实际生效的 execute 或 consult。创建会话可选传 response_mode；空值/省略即继承。既有 POST /api/v1/cloud/sessions/:id 增量接受 response_mode 来覆盖；合法值只有 execute 或 consult，传 null 清除覆盖恢复继承，其他值 400 invalid_request_error / invalid_response_mode，不静默回退成一次成功写入。模式更新在同一既有 session.updated 持久事件内携带有效 response_mode，不新增路由或事件类型。
3. **只在回合边界显式切换。** 只有会话 idle 且没有活跃 turn 才接受模式更新；运行或正在重新调度时返回 409 conflict_error / session_busy，不排队切换、不影响正在运行的回合。下一回合（包括同一会话后续回合）的 Runner 每回合重新解析快照默认与本会话覆盖并把有效模式传给 Runtime；已经完成的回合不改写。v4.38 的咨询限制、工具/预算/计费/完整性校验保持不变。
4. **设置紧挨输入，解释后果。** 会话页在输入框上方用既有共享自绘 Select 显示「本会话答复方式」，提供执行任务/咨询答复及说明，写明只影响本会话接下来的回合、不修改 Agent；保存中/运行中/发送中禁用并说明原因，失败内联显示。成功用已有 Toast 回执；SSE 的 session.updated 与保存响应同步更新页面和模式控件。键盘/鼠标选中后若触发按钮因保存中 disabled 而失焦到 body，则在保存结束且没有用户另选焦点时恢复到同一触发按钮。

## 放弃的方案

- **复制 Agent、删除重建会话或恢复旧版来切换。** 会失去当前上下文或生成多余配置版本；同一配置的自然延续不应要求分叉。
- **在用户消息旁每轮带一个模式参数。** 会让模式不再是可检查的会话状态，无法解释「接下来的回合」是否已切换；也容易给每条消息增加隐蔽行为。
- **按每条问题识别意图自动切换。** 可能误判；用户无法预览代价与行为。本轮明确手动选择，不引入分类器、自动路由或另一个模型判断。
- **运行中立即热切换、排队到下一轮或回写历史。** 运行中的 turn 已按启动时的模式定义和提示运行，中途变化会令工具边界与计费含义不清；排队又让用户不知道何时生效。只在 idle 切换，历史不重写。

## 后果与验证

用户可以在同一会话先咨询、后执行、再咨询，保留历史与上下文，无需编辑 Agent。继承使旧 API 客户端和旧会话保持原行为；显式覆盖可清空撤销。该功能不是自动路由、跨会话偏好、全局默认或检查点热迁移：暂存的消息仍按发送时当前设置运行；在回合进行中用户要等待或停止后再切换。新列由启动 ensureColumn 加入，不需要手动迁移；没有新表、HTTP 路由、事件类型、模型/供应商、依赖或 ENV。

最终 pnpm verify exit 0；按项目口径自动 304 项等最终数字与文档校验见验收报告。真实 OpenCode Go DeepSeek-V4.1-Flash 在同一自有 QA 会话用浏览器切换：执行回合两次模型请求（.05+.05=.10 credits）执行一次 Bash，随后切回咨询一次模型请求（.05）零工具，结束 end_turn，累计 .15 credits；默认继承为咨询，Agent 始终 v1 未改。Chrome159.0.8154.110 两视口 48/48 检查；六态 axe violations 空但仍各有 color-contrast incomplete，未清且不当通过。真实走查发现异步保存禁用 Select 会丢焦点，已修复并重测按键提交后焦点仍在触发按钮；手机 44px 触控与菜单换行。保存证据见 docs/evidence/v4.39.0-session-response-mode-live.json 与八张 PNG；详见验收报告、证据图库与架构页。