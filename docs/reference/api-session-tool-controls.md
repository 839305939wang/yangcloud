# 每会话基础工具开关 API（v4.83.0）

> 对应 [ADR-0107](../decisions/0107-session-tool-controls.md) 与[实现架构](../architecture/session-tool-controls.md)。只扩展既有 Session 资源和更新入口，不新增专用路径、资源、Webhook 事件类型或权限角色。

复用现有 Cookie / Bearer API Key、工作区归属、同源写保护与错误信封。以下前缀为 `/api/v1/cloud`。

## 1. 读取公开 Session

`GET /api/v1/cloud/sessions/:id`、会话列表及更新响应包含 `disabled_tools: string[]`。它是本会话在 Agent 快照之上暂停的基础工具名集合；默认 `[]` 表示沿用快照。顺序固定为 `Bash`、`Read`、`Write`、`Edit`、`Glob`、`Grep`。存储值损坏或含未知名时读取得到安全空集／合法子集，不会意外禁用。

只读不调模型、不计费。新建会话从 `[]` 开始，创建请求中的 `disabled_tools` 会被忽略。已有会话升级后同样为 `[]`，不改冻结 Agent 或历史。

## 2. 更新：`POST /api/v1/cloud/sessions/:id`

在已有会话更新请求体里可选加入 `disabled_tools`。必须是 JSON 字符串数组；每项为以下六个名字之一且不能重复：`Bash`、`Read`、`Write`、`Edit`、`Glob`、`Grep`。成功会归一为固定顺序并存储。`[]` 恢复沿用 Agent 快照，重排但集合相同的请求是幂等 no-op。

```json
{ "disabled_tools": ["Bash", "Grep"] }
```

成功返回 200 与新的公开 Session（含规范顺序的 `disabled_tools`）。设置本身不调用模型、不产生费用，不修改模型、预算、步骤上限、答复方式、联网开关、上下文检查点、历史聊天／事件、工具结果、工作区文件或其它会话，也不会修改冻结 Agent。

只有 `status === "idle"` 且无活跃 turn 的会话可以修改；其它状态 409 `conflict_error` / `session_busy`，消息「本轮尚未结束，暂时不能调整本会话的工具设置。请等待智能体完成后再试。」。先验证输入再检查忙碌。已归档、已软删、未知或跨工作区沿用既有 Session 写入口的 404。一次请求中任一字段非法时整次拒绝，不部分写入。

### 幂等与事件

- 集合实际改变：写入列、推进 `updated_at`，追加既有 `session.updated` 事件（并走既有 Webhook 订阅）。该事件包含最新 `disabled_tools`。
- 只提交同值的 `disabled_tools`：no-op，不写列、不推进时间、不追加事件。重排但集合相同也视为同值。
- 同批还带其它合法字段时按各自规则；没有新事件类型。
- 该字段仅影响本会话后续普通回合的工具定义；对正在运行的 turn 无效（忙碌时被拒），对旧记录不追溯。

### 错误汇总

| HTTP | 错误 type / code | 说明 |
|---|---|---|
| 400 | `invalid_request_error` / `invalid_disabled_tools` | 不是字符串数组，含未知名字、非字符串或重复项。消息说明可用六个名字及 `[]` 恢复。 |
| 409 | `conflict_error` / `session_busy` | 非 idle 或存在活跃 turn。 |
| 404 | 既有 Session 不存在错误 | 未知、跨工作区、已归档或已软删（沿用写入口）。 |
| 401 / 403 / 400 | 既有认证、跨域写保护或无效请求信封 | 沿用所有云 API 的规则。 |

## 3. 下轮如何生效

Runner 在普通回合开始，把 Agent 快照启用的基础工具与现有 `web_tools_enabled` 追加的 WebSearch／WebFetch 合并，再按 `disabled_tools` 移除名单项。被移除的工具不会出现在该回合提供给 Runtime 的工具定义中，不仅是提示模型不要用；不会改 Agent 冻结快照或其它会话。

- **execute**：过滤后的工具可用；仍自动拥有 TodoWrite，绑定 Skill 和 MemoryWrite 仍按各自条件提供。即使六工具全部停用也不等于“完全无工具”。
- **consult**：应用同一过滤；仍不提供 TodoWrite、最多 5 步；绑定的 Skill／MemoryWrite 仍按原规则。
- **direct** 与 **recap（answer_only）**：本来所有工具均不提供；这里保存的列表不会被抹除，之后切回 execute 或 consult 继续生效。
- **联网**：WebSearch 与 WebFetch 属另一开关 `web_tools_enabled`，不能用 `disabled_tools` 指定，也不受其影响。`disabled_tools` 也不包含 Skill、MemoryWrite 或 TodoWrite。
- 不改变模型、预算、步骤上限、用量账本、错误语义、回放或工具记录。限制设置 free，不发模型调用。权限和租户隔离沿用 Session。

**这不是安全隔离或完整权限系统**：若 Bash 仍可用，它仍可执行命令、间接读写文件或联网；禁用一个工具只移除它的定义，模型仍可能尝试其它可用方式，也可能任务无法完成。服务端接受六个名字；控制台只允许勾选该 Agent 快照实际启用的项，未启用名字即使通过 API 保存也不产生额外效果。没有逐参数／路径／命令策略、审批、DLP 或资源级 ACL，不保证成功或降费。

## 4. 控制台

右栏「本会话工具」卡和 `SessionToolsDialog` 显示快照可用／已停用，保存与恢复走本接口，行内回执，dirty 关闭有确认，忙碌禁用并说明原因，焦点归还。详见[控制台设计](../design/console-design.md)与[验收报告](../verification/acceptance-report.md)。
