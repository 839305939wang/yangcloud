# 每会话基础工具开关（v4.83.0）

> v4.83.0 · 2026-12-26 · [ADR-0107](../decisions/0107-session-tool-controls.md) · [API 参考](../reference/api-session-tool-controls.md) · [验收报告](../verification/acceptance-report.md) · [数据模型](./data-model.md) · [安全模型](../reference/security-model.md)

会话可以在自己未来普通回合中暂停六个基础工具：Bash、Read、Write、Edit、Glob、Grep。它只收窄该会话向模型提供的工具定义，不修改冻结 Agent，不改其它会话，也不取代沙箱权限、网络或工具自身边界。

## 存储与公开投影

`sessions.disabled_tools` 是 TEXT NOT NULL DEFAULT `[]`，由启动时既有 `ensureColumn` 幂等补齐；旧会话和行为不变。值是六种受控工具名的 JSON 数组，按 server/src/session-tool-controls.ts 的固定顺序保存，不重复。无新表、索引或后台服务。

`sessionPublic()` 每次从列防御性解析后返回 `disabled_tools: string[]`，见详情和列表。合法未知名字、非字符串、损坏 JSON 或非数组被读成安全的空集合，不意外禁用工具。这一字段只是会话级选择的投影；它不是 Agent 快照副本或独立授权角色。

六个名字是白名单 `SESSION_CONTROLLABLE_TOOL_NAMES`。WebSearch、WebFetch、TodoWrite、Skill 与 MemoryWrite 不在名单里。冻结 Agent 的工具集合与排序不改。

## 更新与边界

仍使用 `POST /api/v1/cloud/sessions/:id`，没有新增路由或事件类型。请求可带 `disabled_tools`：必须为字符串数组，每项恰好六个名字之一且不能重复；成功按固定顺序归一并序列化存储。`[]` 表示恢复沿用 Agent 快照。非数组、未知名、类型不对或重复以 400 invalid_request_error / invalid_disabled_tools 拒绝，不发部分更新；混合请求中其它字段损坏也会先在验证阶段拒绝。

要改变设置时必须空闲 (`status === idle`) 且无活跃 turn，否则 409 conflict_error / session_busy：「本轮尚未结束，暂时不能调整本会话的工具设置。请等待智能体完成后再试。」。先验证输入，再做忙碌检查。归档、软删、未知、跨租户沿用 sessionForWrite 的 404；认证与同源写保护沿用既有 Session 路由。

只有集合真正变化才更新列、时间并追加 `session.updated`（含 `disabled_tools`）和既有 Webhook。单独提交同一集合（即使重排）为幂等 no-op；不写入不改时间不制造事件。其它合法字段同批时仍按各自规则，无专用新事件。

创建会话的请求不认识该字段，所以新会话从 `[]` 起步，不能创建时注入。旧会话升级也为 `[]`。服务端只验证六个名字，不要求该名字已在 Agent 快照中；控制台只可勾选快照内启用的项，因此快照里没有的工具名字即使手动 API 保存也只是无害的无操作。保存跨刷新和设备持久。

## Runner 如何应用

`server/src/runner.ts` 在构造本轮提供给 Runtime 的 defs 前，依次合并既有来源，再过滤停用名单：

```text
allowed = applySessionDisabledTools(addSessionWebTools(enabledToolNames(agent), session.web_tools_enabled), session)
defs    = TOOL_DEFINITIONS.filter(d => allowed.includes(d.name))
```

过滤发生在 Runtime 进入本轮之前。`disabled_tools` 中的基础工具不再出现在给模型的工具定义里，并非只在 system prompt 中请模型不要调用；Runtime 只收到本轮 defs。已下发的工具调用和结果仍沿用原规范事件与审计，不回写过去日志。设置不改变冻结 Agent，也不改变活跃 turn（服务端忙时拒绝）；以后新建的普通回合与排队的 follow-up 提升成的普通回合都会读到当前值。

其它类型如何叠加：

| 设置／方式 | 结果 |
|---|---|
| Agent 快照缺某个可控工具 | 本来就不会提供；即使 API 的 disabled_tools 含它也无额外效果。控制台显示未启用且不可勾选。 |
| `web_tools_enabled` | 独立处理 WebSearch／WebFetch 补入，不在六工具 disabled_tools 内；既有开关与校验不变。 |
| `execute` | 对可见基础工具应用过滤；仍自动获得 TodoWrite，绑定的 Skill 和 MemoryWrite 也照旧。即使六个基础工具全停用，也不是“零工具”。 |
| `consult` | 用同一 allowed 集合；不提供 TodoWrite，绑定 Skill／MemoryWrite 等既有规则不变。没有可调用工具时任务可能诚实受限／失败。 |
| `direct` 与 `recap` | 本来就完全不给工具、会清空 defs；禁用列表仍持久保存，之后切回 execute／consult 生效，不会丢失。 |

停用只移除这六个基础工具，**不是安全隔离或完整权限系统**：若 Bash 还可用，它可以执行命令并间接读写文件或联网；禁用 Read 不能限制 Bash 的 cat。模型也可能尝试调用没有提供的工具（最终没有执行）、或因为受限而无法完成任务。没有按参数、文件、命令的逐项授权，没有逐调用审批、DLP 或沙箱加固，不新增进程、模型调用或费用。

## 控制台

右栏「本会话工具」卡在用量之后、检查点之前。空列表时说明基础工具沿用 Agent 快照；非空时列出已停用的基础工具标签，并提示只影响本会话未来回合。按钮「调整工具」仅在可写空闲时可用。

`SessionToolsDialog` 复用共享 `Modal`、`Button`：列出六个可控工具，已启用的按快照当前状态显示；不可用的禁用并标注「Agent 未启用」。取消勾选得到停用集合。保存发 POST disabled_tools；「恢复全部可用」发送 [] 并清空会话停用列表，不修改 Agent。空集合该按钮禁用；未改没有价值仍需用户确认？未改动时保存禁用，保存尝试后显示没有需要保存的更改。

对话框逐项披露模式含义（execute 未勾选不下发，consult 同样生效，direct 暂不提供工具但限制保留），并明确行为约束而非安全隔离、Bash 的间接能力、只控制六工具以及联网／TodoWrite／Skill／MemoryWrite 各自规则、预算模型步骤和其它会话不变、已有文件和历史不删除。使用原生复选框、键盘与触摸可见；手机 44px 控件。保存/重置中禁用并 loading，dirty 关闭、取消、Esc、关闭按钮统一走共享 Modal 的 closeGuard，确认「放弃未保存的修改？」后丢弃。成功后关闭回执为行内 `role=status`，失败保留草稿并 `role=alert`；关闭后若原触发按钮仍在，焦点回到它。只追加作用域 CSS。无新页面、顶层路由、依赖或 ENV。

忙碌、发送中、已归档或已终止时入口禁用它并显示真实原因（本轮结束后可调整本会话工具。／正在发送消息，请稍候。／已归档的会话不能调整本会话工具。／已终止的会话不能调整本会话工具。）。没有隐藏请求或自动重试成功假象。

## 验证与限制

自动测试与真实浏览器详情见 [验收报告](../verification/acceptance-report.md)。真实加固生产 Chrome159 以隔离自有 Flash execute Agent（快照 Bash／Read／Write）验证：停用 Bash 后下一回合零工具调用、探测文件 404、剩余 Write 与 Read 仍能工作；恢复后可再禁用全部三个，真实下回合零工具调用、探测文件不存在、刷新保持。两视口各35/35，共70/70，所有 axe 扫描 violations=[] 但 color-contrast incomplete 不是通过或 WCAG。

这是可选会话策略，不是标准权限模型：没有逐工具参数策略、工具审批、基于任务的自动建议、按回合临时覆盖、审计新事件、多作者冲突检测、版本历史或撤销其它客户端的手动选择。只改变未来普通回合的可调用工具集合，不保证模型会完成、更快或更省。仍是单机自托管 Docker 共享内核，不是 VM／HA／恰好一次，软预算仍只在调用前检查可超一格，答复语义未核验。
