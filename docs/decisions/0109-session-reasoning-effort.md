# ADR-0109：每个会话都有自己的推理强度

> 状态：Accepted · 日期：2026-12-26 · 版本：v4.85.0 · 相关：[架构](../architecture/reasoning-effort.md)、[API](../reference/api-reasoning-effort.md)、[验收报告](../verification/acceptance-report.md)

## 背景

Agent 的冻结快照已经保存了一个可选的 effort，模型目录也为部分模型列出了可用档位；但在 v4.85.0 之前，runner 与 provider 请求都没有使用这个值，界面里只能看到存下来的配置。不同任务需要不同的思考深度，临时调 Agent 会影响新建会话，也不能只改变一个会话。独立再选一个模型也会改变上下文归属，用其它开关代替推理强度则语义不符。

## 决定

在既有 `sessions` 表用 `ensureColumn` 增加可空 `effort_override TEXT`。公开 Session 增加三项只读派生值：`reasoning_effort`（最终生效的字符串或 `null`）、`reasoning_effort_source`（`session`／`agent`／`default`）与 `reasoning_efforts`（当前有效模型在目录中声明的有序档位）。没有新的路由、表、事件类型、环境变量或依赖。

生效顺序是纯函数 `sessionReasoningEffort(session, info, snapshot)`：先取仅当当前模型支持的会话覆盖；否则取仅当当前模型支持的冻结 Agent 快照 `effort`；否则使用模型默认（不下发字段）。旧的、未知的或不兼容的值只是失效，不会被发送。保留的会话覆盖在切换模型后若不再受支持会自动清除；仍受支持则保留；切换回原模型不恢复已清除的覆盖。清空覆盖后回落到仍兼容的 Agent 快照值或模型默认。

现有 `POST /api/v1/cloud/sessions/:id` 接受可选 `reasoning_effort`：字符串或 `null`。字符串 trim 后必须属于当前有效模型支持的档位；`null` 清除本会话覆盖、恢复沿用。无效输入 400 `invalid_reasoning_effort`；非空闲、带活跃 turn 或已终止 409 `session_busy`。同值幂等；只有真实变化才更新 `updated_at`、追加既有 `session.updated` 并包含三个派生字段。创建会话时忽略该字段。保存不调用模型或计费。

Runner 按上述规则解析后，将值交给 `issueModelCapability`，短时能力只保留目录支持的值；Model Gateway 再交给 `streamChat`。后者仅在值非空且受当前模型支持时，向 OpenAI 兼容 Chat Completions 请求体添加 `reasoning_effort`，否则省略。普通回合的每一步与同一 turn 的重试共用这个设置；手动上下文检查点的辅助模型调用也使用该会话的有效档位，其费用仍按原规则计入 `context_checkpoint` 类别。该字段是给模型的建议参数，不改工具、权限、预算、步骤上限、模型或历史。

控制台空闲会话右栏「用量」卡新增推理强度行，显示生效档位、档位含义与来源及「调整」按钮。对话框用原生 radio：沿用 Agent 设置，或当前模型支持的档位，标出 Agent 当前档位和本会话当前档位；未保存改动有离开确认，保存中禁用并可重试，错误就地显示，成功回执并把焦点还给仍存在的入口。忙碌、发送中、归档、终止给出真实禁用原因。复用共享 Modal／Button，手机触控至少 44px。

## 未采用的方案

- **只修改 Agent.effort**：会影响共享该快照的新会话，不能只调当前会话；改 Agent 版本也不是会话级行为。
- **按问题难度自动挑选或反复试探档位**：没有可靠分类器，可能增加不可预期费用，且让用户失去控制。本决定只提供显式、可回退的覆盖。
- **把任意 provider 专属参数或字符串透传给模型**：不同厂商档位和语义不同，目录之外的值可能被拒绝或误用；因此只发送当前目录声明支持的档位。
- **用更大的输出 token、更多步骤或另一个模型冒充推理强度**：这些设置影响别的资源与能力，不能替代模型自身的推理参数。

## 后果与边界

- 有效性来自本地模型目录；服务商可能忽略、部分支持或改变该参数的行为，不能保证更高档位更准确、更慢或花费更多。它不能突破平台规则或模型上限，也不改变任何权限。
- 不新增「推理中」内容展示、自动总结、思考过程存档或逐回合临时档位；已有会话可在空闲时设置，只影响之后发起的模型请求，正在运行的 turn 不切换。
- 设置是工作区共享、明文持久化的会话元数据，无版本历史或每用户私有层；保存不花费 credits，但之后实际模型调用（含上下文检查点）仍按既有用量规则计费，软预算仍可能超出一格。
- 单机自托管、每会话 Docker 共享内核并非强 VM／高可用／恰好一次，不因本字段改变。

## 验证

`tests/reasoning-effort.test.ts` 12 项覆盖纯规范与优先级、两服务商请求体、真实 Model Gateway capability 转发、HTTP 持久化／事件／幂等、忙碌／终止／归档、模型切换兼容性、非法遗留值与租户边界。真实加固生产 Chrome159 自有隔离 Flash Agent 两视口各 27/27；High 到清除后 Low 都完成真实回答，刷新持久，存档见[验收报告](../verification/acceptance-report.md)。axe `violations=[]`，但 color-contrast incomplete 未判定，绝不当通过或 WCAG。实际验证只代表所选 Flash 模型，未声称所有目录档位都可调或会带来质量提升。