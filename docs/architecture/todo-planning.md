# 任务清单与进度：TodoWrite 的模型契约、事件与前端投影（v4.34.0）

> 适用版本：v4.34.0 · 相关：[系统总览](./system-overview.md) · [模块边界](./module-boundaries.md) · [前端架构](./frontend-architecture.md) · [验收报告](../verification/acceptance-report.md) · [ADR-0058](../decisions/0058-todo-planning.md)

## 目标与边界

TodoWrite 是一个**始终可用的规划工具**：模型可把一项多步任务当前完整的待办清单发给运行时，用户随后能在会话里查看最新进度和每次更新。它是模型主动提交的进度说明，不是经宿主核验的业务完成状态；不会创建后台任务、定时器、审批或独立 Agent 调度。计划只活在本会话现有事件里，不会自动延续已结束的轮次，不写入工作区文件，不调用模型，也不产生新计费项。

这里的“工具”容易被误认为权限增加。八个核心执行工具 Bash、Read、Write、Edit、Glob、Grep、WebSearch、WebFetch 仍由 Agent 配置决定（联网两项还受环境网络约束）；有绑定 Skill 时再追加 Skill；TodoWrite 则由宿主固定追加且无法由用户关闭，但 `direct`、一次性 `recap` 与自动收尾都不会向模型提供任何工具。它只做纯输入校验并返回文本，没有文件、网络、进程或宿主状态修改副作用。

## 一次更新的端到端路径

```text
用户消息 / 工具结果进入下一模型步
        │
        ▼
宿主 runner：六个（按配置）执行工具 + 可用 Skill + 固定 TodoWrite 定义
        │  OpenAI 兼容 function 调用，流式参数由 Gateway 聚合
        ▼
会话 Docker 中的 Agent Runtime. executeToolCall
        │  TodoWrite → todoWriteTool(input)：纯校验与格式化
        │  成功或 is_error 文本 → agent.tool_result，原调用为 agent.tool_use
        ▼
持久事件存储（事件是唯一规范来源）
        │  前端读既有会话快照和 SSE 事件，无需新接口
        ▼
todoPlan.ts 找到最近一个通过校验且成功的结果
        ├─ 桌面宽屏：SessionAside > TodoProgress
        └─ ≤920px：时间线上方 TodoCompact（唯一可见进度）
               同时 ChatEventItem 每次 TodoWrite 都可展开查看提交原文
```

## 模型工具契约

定义来源：宿主 [runner.ts](../../server/src/runner.ts) 的 `PLAN_TOOL_DEFINITION`；请求工具表构造与运行时 [agent-runtime.mjs](../../sandbox/runtime/agent-runtime.mjs) 的 `todoWriteTool` 必须共同遵守下列约束。模型每轮在已有上下文历史里看到上一轮的工具调用和结果，不把计划另存成数据库当前状态。

```json
{
  "todos": [
    { "content": "检查现有工作区", "status": "in_progress" },
    { "content": "创建并读回文件", "status": "pending" }
  ]
}
```

| 规则 | 语义及错误时行为 |
|---|---|
| 顶层 `todos` 数组，1–20 项 | 缺失、非数组、空数组、超 20 项：回 `is_error:true`，不替换上一份有效清单 |
| 每项 `{content,status}` | `content` 须字符串，trim 后 1–200 字符；不接受其它状态或非对象项 |
| `status ∈ pending / in_progress / completed` | 界面状态文字分别为待办、进行中、已完成；最多一项进行中 |
| 提交代表**整份清单** | 不是添加/删除单项命令；省略就是移除、修改就是替换。清单只在模型再次提交时改变 |
| 成功结果 | 返回无错误文本，包含 X/Y 已完成、`[ ]` / `[>]` / `[x]` 文本项与中文状态。调用和结果照常进入既有事件/检查点 |
| 非法结果 | 只把具体校验错误回给模型与保留为失败工具卡；前一份成功快照继续显示。宿主不纠正参数、不自动重试、不计为有效更新 |

`buildSystemPrompt` 同时加入「任务清单」软指引：多步作业可维护，使用完整替换、最多一项进行中、如实推进并如实报告。此指引不是强制合约；纯聊天可不调用，模型仍可能漏报或误标完成。因此界面文案明确“由智能体在任务中更新。这是进度清单，不会自动执行或勾选任务”。

## 运行时与宿主各自负责什么

| 位置 | 职责 | 不做什么 |
|---|---|---|
| [runner.ts](../../server/src/runner.ts) / Model Gateway | 固定暴露 TodoWrite schema，像其它工具调用一样校验并持久通用工具事件、保留在完整工具轮检查点中 | 不另建待办表、不解释模型的业务进度、不调度剩余项 |
| [agent-runtime.mjs](../../sandbox/runtime/agent-runtime.mjs) | 为每个模型请求提供工具定义；执行 `TodoWrite` 时只校验/序列化；写工具事件经现有可信控制通道 | 不写宿主文件、不改变 Agent 权限集合、不自行执行任务或宣布完成 |
| [todoPlan.ts](../../web/src/features/session/todoPlan.ts) | 纯解析/配对/统计：`parseTodoList`、`findTodoPlan`、`planStats`；给事件卡与侧栏相同规则 | 不修复坏输入、不把失败调用的意图当状态、不持久化额外前端状态 |
| [useSessionController.ts](../../web/src/features/session/useSessionController.ts) | 从 `events,toolResults` 用 `useMemo` 投影当前计划；SSE 到来即重算 | 不轮询后台、不额外发请求、不抢先改写事件顺序 |
| [TodoProgress.tsx](../../web/src/features/session/TodoProgress.tsx)、[SessionAside.tsx](../../web/src/features/session/SessionAside.tsx)、[SessionDetail.tsx](../../web/src/pages/SessionDetail.tsx) | 桌面进度卡、窄屏单个 `<details>` 摘要、每次工具调用内联列表；有文字状态与计量 | 不显示第二个窄屏进度条、不把一次进展变成通知或完成证明 |

`agent.tool_use` 事件 ID 是 `tool_use_id` 的配对键；不是模型调用 span ID。同一个 TodoWrite 可能先出现调用、后出现结果：如果尚未见到错误结果且参数有效，可立即展示新计划。当后续结果明确 `is_error` 时，前端按当前事件重算会自动回退到先前有效成功项；其它工具结果、思考、模型文本与 SSE 心跳不会改变计划。没有结果时有效调用在刷新后会重新等待既有结果或按上述规则投影，不是服务端额外状态。

## 进度界面与语义

- **桌面（宽于 920px）**：主聊天右侧 `SessionAside` 的「任务清单」卡显示 `已完成 X · 共 Y`、完成比例、线性进度条和逐项清单。进度条是 `role=progressbar`，有 `aria-valuemin=0`、`aria-valuemax=Y`、`aria-valuenow=X`、可读 `aria-valuetext`；每项同时有可见中文状态和图标，文本换行，不单靠颜色表达。清单多时可聚焦滚动；没有有效清单不渲染卡。
- **手机与中等宽度（≤920px）**：侧栏的桌面卡完全隐藏；聊天工具栏下方只显示一个 `TodoCompact`。摘要为「任务清单、X/Y 已完成、查看详情」，真实 `<details>/<summary>` 可点击或键盘展开；展开后展示同一条进度条和全部项，面板内部可滚动。实测 390、768、920 宽度都只有一个可见进度条，避免原实现桌面卡与移动卡同时出现。
- **时间线记录**：每个成功 TodoWrite 是独立折叠的 `TodoWrite` 工具卡，摘要显示该次提交的「X/Y 已完成」及进行中数量，展开显示该次完整提交，不是当前快照的重复标题；保留 0/3→1/3→2/3→3/3 的提交历史。参数非法的调用或失败结果沿用原始工具卡，错误文本可读，不展示为成功更新。
- **可访问性与密度**：状态有文字、有可访问名称；进度条及 checklist 不使用仅颜色差异，小屏正文可换行，避免单个汉字孤行；动效尊重 `prefers-reduced-motion`。样式只追加到共享 [styles.css](../../web/src/styles.css) 的 `todo-*` 范围，未新增依赖或页面。

## 持久、恢复与演进代价

事件追加是规范历史，任何浏览器/设备只要读同一会话现有快照或 SSE 就得到相同「最新有效计划」。turn 取消、重试、重排队、预算停止与重启恢复继续由现有 runner 管理；不对仍进行中的计划执行任何操作。重试若重新生成一次工具调用会按普通事件保留，两个成功记录都可能是事实，投影取最新成功项。

没有新表、列、迁移、ENV 或后台 worker。工具定义与提示会消耗模型上下文；一次计划最多 20×200 字符的提交文本和对应结果在既有 SSE 与历史中增长，由模型步数、上下文窗口、预算与现有压缩边界制约。没有自动合并、角色分派、依赖、时间、提醒、撤销清单、完成审计或独立 API。用户看到的进度是模型协作诚实性的窗口，不是任务可靠完工的保证。
