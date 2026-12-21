# 模块边界与可维护性

> 当前参考 · 主体是 v2.1 组件化重构的设计与验收记录，v2.2 沿用同一分层并新增可观测 feature。返回 [文档中心](../README.md) · [系统总览](./system-overview.md) · [前端架构](./frontend-architecture.md) · [可观测](./observability.md) · [ADR-0013](../decisions/0013-modular-boundaries.md)

> **阅读提示**：下面第 0 节两列指标是 2026-12-20 重构当时的快照（86 modules、24 tests、Vite 1891 modules）。v2.2 增加观测域；v2.3.0 增加版本化 Skill 包与绑定服务；v2.4.0 新增容器内 Runtime、宿主 Model Gateway 与 Runtime 编排；v2.5.0 增 Environment 配置/准备；v2.6.0 新增宿主侧 `turn-checkpoint.ts`（完整工具轮恢复规划）与 `shutdown-grace.ts`（有界等待），并在 runner/supervisor/sandbox/db 内加入事务恢复、卷抢救、资产缓存与语句缓存；v2.7.0 新增 `concurrency-gate.ts`（进程内 FIFO 准入）并接入 runner，用会话权威标记修正同步中断恢复；**v2.8.0 新增 `attachments.ts`（图片输入/持久化/校验/物化）与 `routes/cloud/files.ts`（租户隔离的图片上传/读取），并让 `gateway.ts` / `model-gateway.ts` 透传且校验多模态，现为 108 个 TS/TSX 模块、26 契约 + 9 Skill + 15 Runtime（10 项真实 Docker 场景 + 5 项纯逻辑/SQLite/配置检查）+ 5 Media 检查，合计 55 项**。**v2.9.0 新增 `terminal-service.ts`（认证租户/空闲检查、单会话租约、全局限额、WebSocket/PTY IO 状态机、审计与同步回执）、`routes/console/terminal.ts`（审计读取并在 console 注册 upgrade）、`web/src/features/session/TerminalPanel.tsx`（懒加载 xterm）与 `useSessionTerminal.ts`（将终端状态从薄 SessionDetail 抽到 hook）；`auth.ts` 导出控制台登录解析、`runner.ts`/`session-service.ts`/`routes` 接入 terminal 互斥，`scripts/prepare-terminal-native.mjs` 与 postinstall 修复 node-pty spawn-helper。现为 113 个 TS/TSX 模块、0 环/违规，26 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal = 57 项自动门槛**。Runtime 执行位置与信任边界以 [ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、环境生命周期以 [ADR-0018](../decisions/0018-environment-lifecycle.md)、恢复与性能以 [ADR-0019](../decisions/0019-performance-stability-recovery.md) 、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) 、[ADR-0021](../decisions/0021-multimodal-image-input.md)、[ADR-0022](../decisions/0022-console-sandbox-terminal.md) 和[沙箱运行时架构](./sandbox-runtime.md)/[控制台沙箱终端架构](./console-terminal.md) 为准；本文第 0/5 节的历史行数/测试数保留当时的记录，当前计数与验收以 [验收报告](../verification/acceptance-report.md) 为准。**v3.0.0** 不改模块数（仍 113 TS/TSX、自动 57 项），在前端 `ui/Modal.tsx`、`ui/Button.tsx`、`ui/Copy.tsx` 与 `pages/Overview.tsx`、`Agents.tsx`、`ApiKeys.tsx`、`Files.tsx`、`observability/panels.tsx`、`styles.css` 内完成交互/视觉加固；无新 API/状态库/路由，真浏览器验证不纳入架构计数。**v4.1.0** 控制台分页抽取 `ui/Pagination.tsx` 和 `features/pagination.ts`；**v4.2.0** AI 辅助提示词、**v4.3.0** 质量修正、**v4.4.0** 未保存修改守卫与本地文字草稿仍在既有分层内增量演进，无新状态库/服务进程。最新 **136 TS/TSX 模块、0 本地环、0 分层违规、87 项自动检查**（v4.5.0 最终），详见 §5.3 与[验收报告](../verification/acceptance-report.md)；本文 §0/§5 的旧行数与测试数保持对应版本历史。横向分层、目录与架构守卫现在仍然有效。

**生产化功能长齐之后，本轮只做结构性重构：把服务端路由与业务服务分开，把前端共享原语、页面壳、路由表和会话页拆开，并用可重复的静态守护防止大文件重新耦合。** 没有新功能、没有数据库迁移、没有改变 API 字段或视觉语言；v2.1.0 的 24 项契约测试、真实模型发送、浏览器全路由访问均作为改完后的回归门槛。

## 0. 一眼看结果

| 指标 | 重构前 | 重构后 |
|---|---|---|
| 服务端单一路由文件 | server/src/api.ts **733 行**，路由、校验、聚合与跨路由流程混在一起 | api.ts 已删除；app.ts 67 行做应用组合、http.ts 34 行做共享 HTTP 原语；Cloud 7 篇、Console 8 篇 router 文件，services 3 篇 |
| 前端会话页 | web/src/pages/SessionDetail.tsx **539 行** | **43 行**，只组合组件；状态/SSE/轮询/动作进入 useSessionController.ts 与 9 篇内聚的 features/session 模块 |
| 应用壳 | web/src/App.tsx **173 行**，导航、面包屑、Shell 与全部页面路由混在一起 | App.tsx **45 行**；6 篇 layout 模块 + 独立 routes.tsx 注册 18 个匹配（17 个页面 + 通配 404） |
| 共享 UI 控件 | web/src/components.tsx **100 行** 一个汇总文件 | **1 行**兼容 barrel；web/src/ui/ 下 11 篇职责清楚的模块 |
| 静态结构结论 | 没有可执行的结构检查 | **86 个 TS/TSX 模块、0 个本地 import 环、0 个分层违规**，pnpm arch 通过 |
| 行为回归 | v2.1.0 的 24 契约测试、真实浏览器证据 | **24 passed / 0 failed**；typecheck 0 错；Vite 构建 1891 modules 成功；真实模型 UI 发送成功；17 路由 + 404 通配全部可加载 |

**没有改变的边界**：仍是 v2.1.0、仍是单节点 Express + SQLite + React/Vite；API 路径、JSON 形状、错误信封、数据库 schema 与样式令牌不变。旧 v2.1 文档里的账本数字是当时快照；02:11 的重构回归在 sess_942 发了一次真实消息，实时累计从 29 calls / 3.87 credits 变为 **30 calls / 3.88 credits**（见第 5 节）。

## 1. 为什么重构、为什么不大爆炸

v2.1 的三项生产功能验证很扎实，但代码被连续迭代都堆进了几个大文件：服务端 api.ts 733 行里既有全局中间件也有路径参数校验、列表 SQL、模板和 outbox 聚合；会话页 539 行里同时有 API fetch、EventSource、6 秒轮询、delta 合并、自动滚动和整页 JSX。能运行不等于好改——想加一个新的领域路由，需要在大段文件中找位置并承担把别的流程碰坏的认知成本。

本轮遵守四条约束：**只改变组织方式，不改变行为；不引入新依赖；不重写数据库或 UI；每条结构性规则都要能自动复查。** 因此采用按业务边界增量搬迁，不把单机应用拆成微服务，也不引入状态管理框架替换已验证的 store/hook。

## 2. 服务端：应用组合 → 领域路由 → 跨路由服务

### 2.1 入口只做生命周期

`server/src/index.ts` 仍是唯一进程入口：initDb → recoverTurns → createApp → listen；定时调用部署 tick；启停 webhook worker；SIGINT/SIGTERM 时关闭 runner 与 HTTP server。它不是一条路由，也不明白某个 Agent 字段怎么校验。

### 2.2 应用级横切集中到 app.ts 与 http.ts

`server/src/app.ts`（67 行）负责 express 实例、4MB JSON、x-request-id、安全响应头、写请求同源检查、health、/api/auth 与两组路由挂载、静态资源与 SPA fallback、统一 JSON error handler。它**不包含功能领域 SQL**。

`server/src/http.ts`（34 行）只放共享且不持有业务状态的工具：error 构造器、body/query 读取、长度校验、分页参数、404 存在性。以前的 strField / paging / existsOr404 不再散落在不同模块版本里。

### 2.3 两个 API 面各一个组合入口，各域一个注册函数

`server/src/routes/cloud/index.ts` 先挂 authenticate，再由 register*Routes 注册六个域：agents.ts、sessions.ts、environments.ts、skills.ts、memory.ts、models.ts。`server/src/routes/console/index.ts` 同样先鉴权，再组合 api-keys、catalog、deployments、files、overview、templates、webhooks。

| 路由模块 | 聚焦的事 |
|---|---|
| routes/cloud/agents.ts · environments.ts · skills.ts · memory.ts | Agent 版本乐观锁与归档、环境、技能、记忆库及条目的资源契约 |
| routes/cloud/sessions.ts | Session 生命周期、事件发送/列表、SSE 游标与 Last-Event-ID |
| routes/cloud/models.ts | 对外模型目录投影；不复制模型网关逻辑 |
| routes/console/overview.ts · catalog.ts | bootstrap/dashboard/usage 聚合、模型目录及刷新 |
| routes/console/templates.ts · api-keys.ts · files.ts · deployments.ts · webhooks.ts | 场景模板、一次显示 API Key、按会话文件、部署触发、Webhook 注册与投递历史 |

路由仍然负责对外的 HTTP 校验与响应形状；公共且跨领域的状态会离开路由。

### 2.4 跨路由服务用唯一入口收口

三个 services 模块只有被两边以上使用的流程才抽出来，不为“层数好看”造空壳：

- `server/src/services/session-service.ts`（75 行）：newSessionFromBody 统一创建 Session（Agent 快照/版本、默认环境、记忆库、预算）；submitUserEvent 统一首条标题、user.message、活跃 turn 冲突与调度；findSession / sessionForWrite 收口租户查询与写前状态；sendPromptToSession 给部署复用。
- `server/src/services/deployment-service.ts`（29 行）：runDeploymentNow 手动触发与定时 tick 共用一个并发守卫（进程内 Set + deployment_runs JOIN turns 的持久检查）；runDueDeployments 是调度入口。
- `server/src/services/agent-service.ts`（19 行）：modelSpec 统一模型存在性、policy_restricted 拒绝和 effort/context 解释；persistAgentSnapshot 维护版本快照。

事务/事件/runner 等低层设施保持原职责：db.ts 数据访问、events.ts 事件与广播、runner.ts Turn 循环、gateway.ts 模型流式适配、sandbox.ts Docker 工具执行、webhooks.ts outbox 与投递、auth.ts/tenant.ts 身份与 workspace 上下文。重构没有把 Runner 或模型网关塞进路由。对应 ADR-0013 与 0001 的单机模块化边界。

## 3. 前端：共享原语 → 壳 → 路由表 → 页面 → 会话特性

### 3.1 web/src/ui/ —— 不反向依赖产品的共享控件

原来 components.tsx 的 15 个导出拆到 11 个模块：Button.tsx、Card.tsx（含 Pill）、StatusBadge.tsx、AgentGlyph.tsx、Modal.tsx（含 ConfirmModal）、Field.tsx（含 Switch）、Feedback.tsx（含 EmptyState/Spinner/LoadingBlock）、PageHeader.tsx、Copy.tsx（含 CopyButton/CodeBlock/Kbd）、classNames.ts 和 index.ts。web/src/components.tsx 只剩一行重导出，旧页面 import 路径继续有效；新代码可从 ../ui 引入。

这些原语只依赖 React 与 util 的纯格式化，不 import fetch、store、会话特性或特定 page。改按钮焦点环或 Modal 的可访问性时，不需要知道 SSE。

### 3.2 web/src/layout/ 与 routes.tsx —— 页面怎么进入应用只写一处

layout 目录拆成 navigation.tsx（NAV_GROUPS、crumbsFor、导航类型）、BrandMark.tsx、Sidebar.tsx、Topbar.tsx、AccountCard.tsx、NotFound.tsx。layout 不 import 任意 page，避免菜单一变就连锁业务。

web/src/routes.tsx 是唯一的页面路由表；App.tsx 只做 AppProvider/BrowserRouter/Shell 以及 auth/bootstrap 门：未登录显示 AuthPage，加载中显示 loading，已登录渲染 Sidebar + Topbar + AppRoutes。新增页面要在 routes.tsx 注册，而不是继续往 App.tsx 堆条件分支。

### 3.3 web/src/features/session/ —— 会话页拆成一个控制器与一组视图

SessionDetail.tsx 现在 43 行：解析路由参数、调用 useSessionController(id, starterPrompt)，再组合 SessionHeader、SessionChatToolbar、ChatTimeline、ChatComposer、SessionAside、SessionDialogs。它不再出现 cloudApi、EventSource、useState、useRef 或 useMemo。

- useSessionController.ts 只负责会话状态与副作用：首次读取 Session/环境/记忆/文件、SSE 连接与 delta、6 秒轮询、合并去重（mergeEvents）、自动滚动、发送/停止/重试后的刷新、归档/重命名、复制、首任务草稿只预填不自动发送、同 id 时清空草稿。动作失败返回 errorMessage，不自己标记成已成功。
- sessionModel.ts 是纯模型/工具函数：EVENT_TYPES、STOP_LABELS、SUGGESTIONS、StreamEntry、EventsPage，mergeEvents、stopLabel、textOf、toolSummary、eventsToText。它不 import React 或 API，便于单测或复用。
- 视图组件各自只有一种职责：ChatEventItem 按事件类型渲染用户 markdown、Agent 消息、工具卡、错误或分隔；ChatTimeline 管加载更早事件、欢迎建议、流式占位与列表；ChatComposer 负责输入/发送/停止；SessionAside 展示用量、预算、环境、运行与文件入口；SessionHeader、SessionChatToolbar、SessionDialogs 分别管头部、工具栏与模态框。

这样“流式协议怎么合并”（sessionModel）、“副作用何时触发”（useSessionController）和“像素怎么呈现”（视图组件）可以分别阅读、分别修改；SSE 的 Last-Event-ID 无历史回放等语义只在 controller 加 API 文档里，不会复制到三个 view。

## 4. 让结构规则可执行：pnpm arch 与 pnpm verify

新脚本 [scripts/check-architecture.mjs](../../scripts/check-architecture.mjs) 不引入 ESLint/依赖，没有构建步骤，可直接由 node 运行：读 server/src 与 web/src 的 86 个 TS/TSX 模块，解析相对 import 与路径解析结果，输出检查结论或非零退出。

它检查四类规则：

1. **无本地环**：所有源文件的相对 import 图 DFS 检查，禁止 A→B→A 的本地循环。
2. **共享 UI 不反向依赖**：web/src/ui/ 只能 import web/src/ui/ 或 web/src/util.ts；不能碰 store、api、feature 或 page。
3. **壳只组合**：layout 不能 import page；App.tsx 除 AuthPage 的未登录门以外，不能直接 import 任何页面；所有页面进入点只经 routes.tsx。
4. **会话页只能做组合**：SessionDetail 不超过 120 行，不得含 cloudApi/EventSource/useState/useRef/useMemo 这些传输或状态标识，并且必须组合 useSessionController、SessionHeader、ChatTimeline、ChatComposer、SessionAside、SessionDialogs、SessionChatToolbar；旧 server/src/api.ts 不得回来，server/src/app.ts 与两组路由 index、web/src/routes.tsx 必须存在，UI barrel 必须保留各原始控件组。

package.json 两处命令：pnpm arch 只跑结构检查；pnpm verify 依次是 pnpm typecheck && pnpm test && pnpm arch && pnpm build。日常改动可先 typecheck/test 再 arch/build；交付用 pnpm verify 一次过全部门槛。它是有意的防回归护栏，**不是架构正确性的证明，也不代替行为测试**：行数阈值与 import 模式是启发式，真正的行为由 24 个契约用例与真实回归兜底。

## 5. 改完后的验证：不凭“测试仍绿”口头交付

| 验证 | 结果 |
|---|---|
| pnpm typecheck | exit 0；全项目 strict TypeScript 无错误 |
| pnpm test | **24 passed / 0 failed**，与重构前同一套隔离契约/集成测试；不触 live data 或花真预算 |
| pnpm arch | 86 个 TypeScript 模块、0 本地循环、0 分层违规；Session 组合层为 9 篇 features/session 模块 |
| pnpm build | Vite 6.4.6：1891 modules，dist/assets CSS 约 126.40 kB（gzip 26.49），JS 约 685.54 kB（gzip 204.53）；只有既有大 chunk 提示 |
| 实际进程 | 重构后重启 pnpm run dev；/api/health HTTP 200 仍为 2.1.0；登录态 owner 可用，5 Agents / 6 Sessions / 0 running，两服务商 ready |
| 真实模型 UI 回归 | admin 已登录浏览器打开 sess_942ba2c58b758cc03ce4882f，会话主区正常加载两条历史消息，标题与最终回复可见。browser_fill 输入“只回复：组件化回归发送正常。”并点发送；Session 回到 idle/end_turn，14 条事件、最后回复“组件化回归发送正常。”；usage.total_credits 0.02，输入清空。client 中一次 20s 的等待调用超时是轮询脚本的 Runtime.evaluate 超时，不是假设成功；随后用独立 API 与 DOM 读到终态，证据见 [截图](../evidence/v2.1-refactor-session-regression.png)。 |
| 浏览器全路由 | admin 登录态顺序打开 17 条正常路由 + 未知路径通配：均加载 .app-shell，无引导屏/登录页/可见错误提示，页面 scrollWidth 等于 2048 视口；未知路径显示“这页走丢了”，Session 详情有真实消息。check 见 [routes smoke](../evidence/v2.1-refactor-route-smoke.json)。 |

重构后实时用量收据：**30 calls / 3.88 credits**，输入 123251 tokens、输出 32121，原始 list cost USD 0.0402776；按模型 DeepSeek V4.1 Flash 27 次 3.59、Qwen3.8 Max 1 次 0.27、DeepSeek 官方 Flash 2 次 0.02。这比 v2.1 的生产化验收快照（29 / 3.87）多出一条真实 0.01 credits 的 DeepSeek 官方调用，是第 5 节 UI 回归带来的，data 没有被重置。

## 5.1 v2.9.0 终端迭代后的结构守卫补充

- 初次把面板/租约状态直接写进 `web/src/pages/SessionDetail.tsx` 时，`pnpm arch` 的 Rule 3 报 `SessionDetail contains transport or state logic instead of delegating to its controller hook`。提取 `useSessionTerminal.ts` 后，SessionDetail 保持薄编排；`TerminalPanel.tsx` 由 React.lazy 单独加载 xterm 与 fit addon，主 bundle 不静态引入终端库。最终 `pnpm verify` 服务端分层与前端规则均通过；`useSessionTerminal.ts` 只管理界面展开条件/提示，真实准入与互斥始终在服务端。
- v2.9 当时计数是 **113 模块 / 57 自动项**，上面的 86/24/55 等均为对应版本历史记录；PNG/JPEG 等媒体证据不因前端拆分或终端加入而改写。

## 5.2 v4.1.0 分页后的结构守卫补充

- 分页初次实现的 `web/src/ui/Pagination.tsx` 同时放取数 hooks，直接 import 产品层 `api.ts`/`types.ts`，被 `pnpm arch` 以 `Shared UI primitive imports product layer` 拦截，完整 `pnpm verify` 因此失败。修复不是放松规则：将 `usePagedQuery`/`useDebouncedValue`/`clientPage` 与网络/产品类型迁至 `web/src/features/pagination.ts`，共享 UI 仅依赖通用图标、`Select` 和结构 `PaginationInfo`；页面继续经组件 barrel 使用 hooks。
- 最终架构 **117 TS/TSX 模块 / 117 节点 / 0 本地环 / 0 分层违规**；自动 **59 项**（28 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal），Vite **1905 modules**，仅 chunk 体积提示。证据与限制见 [ADR-0025](../decisions/0025-console-list-pagination.md)，本页前面的 86/24/113 数字保持对应版本历史。

## 5.3 v4.2.0–v4.4.0 功能增量后的结构落点

- **v4.2.0 提示词辅助**（[ADR-0027](../decisions/0027-ai-prompt-writing.md)）：宿主服务 `services/prompt-assist-service.ts` 与公有路由 `/api/v1/cloud/prompt-assist` 独立于会话 Runner/SSE；前端 `features/agent-editor/PromptAssistant.tsx` 与 `features/agent-editor/prompt-assist.ts` 封装写作交互/请求，结果只是编辑器草稿，保存 Agent 仍需显式操作。没有把写作调用塞进会话控制器。
- **v4.4.0 未保存修改与本地草稿**（[ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)）：共享 `web/src/unsaved.tsx` 是应用级离开守卫和嵌套动作确认，不另起状态库；`features/session/session-draft.ts` 是无 React/API 依赖的纯本地存储 codec，`useSessionDraft.ts` 管初始化/250 ms 防抖/卸载冲刷/状态，`useSessionController.ts` 保留会话 SSE/动作协调；`ui/Field.tsx` 与 `ui/Modal.tsx` 提升直接表单控件关联及函数式 footer/closeGuard，`features/session/ChatTimeline.tsx` 给可滚动消息区焦点与区域语义。草稿不会自动形成 API 请求。
- **最终守卫事实**：`pnpm arch` 报 **125 个 TypeScript 模块 / 125 节点 / 0 本地循环 / 0 分层违规**，`features/session/` 13 篇内聚模块，`ui/` 13 个文件；`pnpm verify` exit 0，自动门槛 **79 项**（28 契约 + 9 Skill + 15 Runtime + 5 媒体 + 2 终端 + 1 远程加固 + 9 提示词辅助 + 10 本地草稿 codec），Vite 6.4.6 1910 modules。真实 Chrome 草稿桌面/手机各 21/21、守卫各 55/55，四态 axe 的 violations 为空但仍有 incomplete，不将其当通过；边界以 ADR-0028 和验收报告为准。

## 5.4 v4.5.0 架构透视的结构落点

- **服务端旁路，不侵入领域表**（[ADR-0029](../decisions/0029-architecture-perspective.md)）：`server/src/telemetry/architecture.ts` 仅是有界进程内 hub（白名单元数据、自增 id 句柄/观察接口、按工作区 LRU 容量与活跃 TTL）；请求日志、模型网关、runner、Runtime supervisor、会话服务、部署调度和 Webhook 在既有真实边界调用它。`services/architecture-service.ts` 依赖 hub 和 DB 只读聚合，`routes/console/architecture.ts` 只做整数窗口验证/认证/序列化，不改业务表或计费规则。
- **前端独立只读 feature**：`web/src/features/architecture/` 8 个模块（model、useArchitecture、TopologyMap、NodeInspector、SignalBoard、SessionTrajectories、CallExplorer）只取聚合 DTO；页面只选窗口并组装。复用共享 Select/Pagination，没有添加 Redux/dispatcher、图表库或跨域业务状态；`routes.tsx`、`layout/navigation.tsx` 只登记 `/architecture` 和面包屑，全局样式新增 .arch-* 域样式。
- **最终验证事实**：`pnpm arch` 报 **136 TS/TSX 模块 / 136 节点 / 0 本地循环 / 0 分层违规**；`features/architecture` 8 篇、`features/session` 13 篇、`ui` 13 文件，Vite 6.4.6 1918 modules。`pnpm verify` exit 0，自动门槛 **87 项**（契约 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7），仅 chunk 体积提醒。真实 Chrome 桌面 23/23、手机 24/24；初测 axe 发现通用图例两条 aria-prohibited-attr 并已修为 role=group，复测 violations=[]，仍有 contrast incomplete 不当作通过。边界见[验收报告](../verification/acceptance-report.md)。

## 6. 本轮没有做、后续怎么继续

- **CSS 仍是一份共享样式表**（web/src/styles.css，1481 行）。它是全局设计令牌与页面/响应式规则，拆分需配套视觉与 axe 回归，本轮不冒改样式的风险；若以后做，可按 tokens/base、ui、layout、pages 顺序拆成入口 import 链并保留现有令牌名，再复跑 axe 与 390–2048 的截图/溢出检查。这不妨碍本轮 React 组件已按职责拆分。
- **还有 pages 内的大表单页面**（如 AgentEditor、Templates、Usage）保留单页实现；它们已各自使用 ui 原语，若增加更多行为再把状态 hook 与视图拆开。只抽会话页是因为它同时拥有流式/轮询/动作同等复杂副作用，收益最高。
- **结构检查是启发式、不是类型级防火墙**：它只解析相对 import、目录规则与文本样本；跨包/动态 import 不属于本地图。契约测试仍全在 tests/contract.test.ts，没有新增浏览器自动化 runner；上面真实 UI 回归的证据是这次实跑的截图和 JSON。面对下一次重构，应先跑 pnpm verify，再按受影响路径做真实场景与截图验证，不要只看行数变少。
- 该轮重构没有改变当时的边界：单节点、SQLite 单写者、Docker 非 gVisor、无外部队列、当时也尚无 RBAC 管理面；也不承诺严格 financial 封顶或第三方平台的全部企业扩展。后续版本的实际新增以[路线与边界](../history/roadmap-and-limits.md)为准：v4.10 已交付两角色邀请协作，仍没有资源级 ACL 或企业身份治理。

## 7. 参考

- [ADR-0013 · 按业务边界拆分路由/服务与前端组件](../decisions/0013-modular-boundaries.md)
- [08 · v2.1 生产化迭代](../archive/v2.1-production.md) · [04 API 契约与兼容性](../archive/v1.0/04-API-AND-COMPATIBILITY.md) · [README](../README.md)
- 代码路径：server/src/app.ts、server/src/http.ts、server/src/routes/{cloud,console}/*、server/src/services/*、web/src/{ui,layout,features/session}/*、web/src/routes.tsx、scripts/check-architecture.mjs
- 验收：docs/evidence/v2.1-refactor-session-regression.png、docs/evidence/v2.1-refactor-route-smoke.json
