# 活动披露：会话时间线里的执行摘要与按需明细（v4.36.0）

> 适用版本：v4.36.0 · 更新：2026-12-22 · 相关：[会话与前端架构](./frontend-architecture.md) · [控制台设计](../design/console-design.md) · [ADR-0060](../decisions/0060-activity-disclosure.md) · [验收报告](../verification/acceptance-report.md) · [真实界面证据](../evidence/v4.36.0-activity-disclosure-live.json)

## 目标与边界

会话页首先服务于读进度和答案的人，执行参数、命令输出和错误详情是核对时才需要的证据。v4.36.0 把二者放在同一个原生 disclosure 中：默认先看到一行执行摘要，需要时再展开原始工具卡。这个改动只在 `web/src/features/session/` 内读取既有 API 数据、投影界面，不改事件、工具结果、Runner、Runtime、数据库、模型调用、预算或权限。

```text
已加载 events + 原始 toolResults（按 tool_use id 关联）
                  │
                  ▼
     groupSessionActivity(events, toolResults)      ← 纯函数，不改输入
                  │
         ┌────────┴─────────┐
         ▼                  ▼
  普通事件/正文        连续 agent.tool_use 组
  ChatEventItem           summarizeActivity(calls)
                               │
                         ExecutionActivity
                     summary: 状态 + 数量/类别
                     <details> → ToolCallCard × N
                  参数 / 原始结果 / 错误详情原样保留
```

## 分组规则

实现：[activityModel.ts](../../web/src/features/session/activityModel.ts) 的 `groupSessionActivity(events, toolResults)`。它顺序遍历已加载事件，把连续的 `agent.tool_use` 收集到同一个 `ActivityGroup`；组内每项是 `{ event, result? }`。工具结果、思考内容及内部 `span.*`、`status_running` 等不在可见边界内，因此不会把一段工作拆开。

遇到任一可见边界，当前组关闭，后续工具调用重新开一组：`user.message`、`agent.message`、`session.error`、`session.status_idle`、`session.status_rescheduled`、`session.status_terminated`、`session.sandbox_recycled`、`session.sandbox_revived`、`user.interrupt`。尤其是工具的中间文字进度也是 `agent.message`，所以“先说进展、继续调用工具、再给结论”的真实会话会呈现多个短摘要，正文仍是句子而不是被包进工具明细。

`result` 从现有 `toolResults[event.id]` 取，即 `agent.tool_result.tool_use_id` 等于调用事件 ID，而不是调用所用模型请求的 ID。尚未收到结果的调用在组里保留为 pending。分组 ID 由组内第一张调用事件的 `activity-<event.id>` 派生，用于 React key/识别，不写回后端。它是当前加载窗口的纯重算，不是持久聚合：读取更早事件后可重新分组，但没有跨页或全库总数保证。

## 一行摘要的含义

`summarizeActivity(calls)` 只基于工具名和结果状态，不推断文件内容或任务是否真完成。

| 工具名 | 类别与文案 |
|---|---|
| `Read` | 查看文件 |
| `Write`、`Edit` | 修改文件 |
| `Bash` | 运行命令 |
| `Glob`、`Grep` | 查找内容 |
| `TodoWrite` | 更新任务清单 |
| 其他未知工具 | 使用工具（仍可见、不丢弃） |

- 没有结果：pending。组内最近一张 pending 调用的类别用于标题，如“正在更新任务清单…”。即使前面已有失败，正在运行的分支仍写“已有 n 项出错 · 仍在继续”，不把它误称为本轮终止。
- 每张调用都有结果且 `result.is_error` 为 falsy：completed。标题“已完成 N 项处理”；只表示收到 N 张工具结果，不代表 N 个任务目标达成。
- 至少一张结果 `is_error` 为 truthy：attention。仍有 pending 时标题强调“已有 n 项出错 · 仍在继续”，全部有结果时“共 N 项处理，其中 n 项出错”。结果错误可被模型看到并继续尝试，不能仅凭计数断言会话失败。
- 第二行按固定顺序显示非零类别计数：查看文件 · 修改文件 · 运行命令 · 查找内容 · 更新任务清单 · 使用工具。原始结果状态没有被改写，计数不写账本，也不参与计费。

## 视图与交互

[ExecutionActivity.tsx](../../web/src/features/session/ExecutionActivity.tsx) 每组渲染一个 `<details class="activity-group is-…">`。`<summary>` 含带 `aria-hidden` 的状态图标、标题、分类计数和右侧“执行明细”+箭头；文本本身已说明状态。正常组默认关闭，鼠标点击或用 `Enter`/`Space` 展开；展开区先提示“需要核对时再展开。调用参数、原始结果与错误详情仍完整保留。”，再渲染组内原 `ToolCallCard`。

注意态用 `open` 默认展开并由 `<details open>` 保持原生可关闭；其中已失败的工具卡也会自动展开，其余卡仍保持各自摘要。用户仍可关掉组，不需要先修复错误。全成功或运行中的组视觉较安静，状态不能只靠颜色识别。

[ToolCallCard.tsx](../../web/src/features/session/ToolCallCard.tsx) 是从旧 `ChatEventItem` 提取的原始调用视图，保留参数预格式、结果、错误、截断与 PDF/二进制提示等已有细节；成功 TodoWrite 仍可在原始卡中展开本次清单。所有可能滚动的 `<pre>`（包括空白参数占位、各参数和结果）均可 `tabIndex=0` 聚焦；`.tool-pre:focus-visible` 提供墨绿内轮廓，防止嵌套键盘可滚动区域从焦点路径消失。

[ChatTimeline.tsx](../../web/src/features/session/ChatTimeline.tsx) 用 `useMemo` 从事件和结果计算一次投影，对活动组渲染 `ExecutionActivity`，对其他事件仍渲染 `ChatEventItem`。任务清单侧栏、停止提示、错误消息、知识型正文、图片和原事件顺序不受影响。`SessionChatToolbar` 不再输出事件总数，仅在尚有更早历史时显示提示。<=600px 摘要与卡片按窄屏换行、减少横距，无第二套数据来源；完整布局令牌见[控制台设计](../design/console-design.md)。

## 失败路径与可访问性验证

真实 Chrome 对复用的 v2.8 多模态失败会话观察到一组 9 次调用、3 次 `is_error`，组自动展开全部调用，其中 3 张失败工具卡默认展开；折叠逻辑没有隐藏错误。这次实测还发现失败卡原 `<pre>` 可滚动却不能键盘到达，真实 axe 报 `scrollable-region-focusable`。补可聚焦性和可见焦点后，该状态及桌面展开态的自动 violations 归零。

最终 5 个 axe 状态（桌面折叠/展开、手机折叠/展开、桌面失败态）的 `violations` 均为空，通过数依次 44 / 44 / 42 / 42 / 46；但每态仍有 `color-contrast` incomplete，节点数 32 / 25 / 13 / 10 / 7。**incomplete 未人工清除，不当成通过、WCAG 认证或完整人工无障碍评估。** 详表见[验收报告](../verification/acceptance-report.md)。

## 取舍与未做

- 优点：用户默认看到更少、更连贯的进展与答案；操作者仍有一键可达的原始证据；无需新 API 或存储，纯函数可断言边界与计数。
- 扩展性：摘要对调用数不是硬上限，超长组展开后仍可能很多；当前无虚拟化、按类别筛选、全文搜索、复制摘要、持久折叠偏好或跨设备同步。组内错误会展示整组，并非只挑失败行。
- 可访问性：语义为原生 disclosure + 可聚焦摘要/预块，支持键盘。本次未做读屏器实测、缩放/高对比度/多浏览器矩阵或所有状态截图；自动零违规不等于完整无障碍。
- 可观测性：原始 tool_use/result 事件保持权威，UI 摘要不是日志、计费或任务成功证据；不改变执行可靠性、沙箱权限或数据保留，没有后台聚合或新模型调用。