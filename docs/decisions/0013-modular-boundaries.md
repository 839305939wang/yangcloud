# ADR-0013 · 按业务域拆分服务端路由与服务，按职责拆分前端组件

- 状态：Accepted · 2026-12-20 · 关联：[09 · 模块边界与可维护性](../architecture/module-boundaries.md) · [08 · v2.1 生产化迭代](../archive/v2.1-production.md) · [scripts/check-architecture.mjs](../../scripts/check-architecture.mjs)
- 取代/修订：不撤销 ADR-0001 的单机模块化单体，不改变任何外部 API 或数据模型；细化“模块化”的代码边界并补自动守护。

## 背景

v2.1 的生产化功能（账号与 workspace 隔离、场景模板、Webhook 出站投递）经过多轮实测后，服务端 server/src/api.ts 长到 733 行，web/src/pages/SessionDetail.tsx 长到 539 行，App.tsx 173 行，components.tsx 100 行。功能是对的，但 HTTP 校验、跨路由流程、SSE 副作用、JSX 和导航混在大文件里：改一种行为要读与它无关的代码；新同事不容易知道“创建 Session 的入口是否只有一个”；一次导入改动可能无意形成循环依赖。

## 决定

1. **服务端按“应用组合 → 领域路由 → 被多处使用的服务”拆开。** 删除 server/src/api.ts。server/src/index.ts 只做进程生命周期；server/src/app.ts 管所有中间件、health、authRouter 与两组 API 组合、静态回退和错误信封；server/src/http.ts 放无状态的 HTTP 检验/分页/错误原语。Cloud 与 Console 各由 index.ts 创建 router 并注册 6/7 个领域模块。只有被两个以上入口复用的流转才进入 services：session-service（创建、发消息）、deployment-service（手动与定时共用重复触发守卫）、agent-service（模型选择、快照）。Runner、Gateway、Sandbox、Event、Webhook worker、DB、Auth/Tenant 原职责不动。
2. **前端按共享层、壳层、路由表、页面、会话特性拆开。** web/src/ui/ 11 篇模块不 import 产品层；原 components.tsx 保留一行 barrel 使旧 import 稳定。web/src/layout/ 6 篇只做导航、品牌、侧栏、顶栏、账号卡和 404，不 import 页面。web/src/routes.tsx 是唯一的路由表，App.tsx 缩短到 45 行只做 Provider、认证/引导门和壳组合。SessionDetail.tsx 43 行只组合；useSessionController.ts 拥有状态、SSE、轮询与动作，sessionModel.ts 是无 React、无 API 的纯模型/合并/格式化工具，ChatTimeline、ChatEventItem、ChatComposer、SessionAside、SessionHeader、SessionDialogs、SessionChatToolbar 各自只做一种呈现。页面仍经 web/src/api.ts 通信，store 仍拥有 auth/boot/toast，UI 语义和视觉不变。
3. **结构性约定与行为测试并列，且用无新依赖的脚本执行。** scripts/check-architecture.mjs 解析 86 个 TS/TSX 模块的相对 import 与目录规则：0 本地环、web/src/ui 只能 import UI/util、layout 不 import page、App 除 AuthPage 不得 import page、SessionDetail ≤120 行且无 cloudApi/EventSource/useState/useRef/useMemo 并组合列出的子组件、旧 server/src/api.ts 不得回来、app.ts 与两组路由 index、web/src/routes.tsx 必须存在、UI barrel 保留原控件组。package.json 新增 pnpm arch 与 pnpm verify（typecheck → test → arch → build）。不改契约测试或数据来让门槛通过。

## 考虑过但没选的方案

- **立即引入框架/拆微服务**：会重写已验证的认证、事务与 SSE 语义，新增运行和排障成本，且一个单机 self-host 产品没有必要。保留 ADR-0001 的取舍。
- **只重命名或移动文件、不规定谁可以 import 谁**：看起来整洁，下一次迭代仍会把 SSE、页面和 API 混一起。因此既拆职责，也把边界写进可执行脚本。
- **先装大型 lint/architecture 插件治理**：本轮需离线可跑、不添依赖；约 100 行的原生 Node 检查已足以守住本次边界，后续可换工具但不改变层次。
- **同时做 CSS Modules / 重设计**：样式有跨页面令牌，抽出范围大且必须重跑 axe 与多宽度视觉，会掩盖本轮结构性回归信号。CSS 仍共享一份，列为后续有视觉回归配套时的独立任务。

## 后果

- 正面：新增领域路由无需碰其它领域；创建 Session 的业务体验集中在 session-service，部署与手动 API 不会各自漏守卫；会话 SSE、轮询与合并逻辑只有一个实现入口，JSX 抽屉与菜单的职责清楚；pnpm arch 让“旧大文件又回来”或底层反向依赖在提交前暴露。同一套 24 项契约测试与真实 UI 发送证明组织改变未改外部行为。
- 代价：模块数与初学者要认的路径增加，跨层查找会多跳一次；行数与 import 正则的守护是启发式，不证明运行时正确，也不覆盖动态/跨包加载。每题依赖行为正确仍要靠 typecheck、契约测试、真实模型与浏览器回归。
- 未改变：v2.1.0 的 API/DB/schema/UI 文案、模型目录与安全边界。实时账本因重构后一次真实 UI 回归自然从 29 calls / 3.87 credits 变为 30 / 3.88，不是改种子或重写数据。

## 验证与参考

pnpm typecheck exit0；pnpm test 24 passed / 0 failed；pnpm arch 86 个 TypeScript 模块、0 本地循环、0 分层违规（Session 组合 9 篇）；pnpm build 1891 modules、CSS 约 126.40 kB、JS 约 685.54 kB；真实 admin 浏览器中向 sess_942ba2c58b758cc03ce4882f 发送一句并得到真实回复“组件化回归发送正常。”、idle/end_turn、14 events、0.02 credits；17 条正常路由加通配均加载 app-shell，2048 视口无溢出。完整命令、截图、边界见 [09](../architecture/module-boundaries.md) 第 5 节、docs/evidence/v2.1-refactor-session-regression.png 与 v2.1-refactor-route-smoke.json。此 ADR 只陈述本轮已实跑的结果，不外推到其他模型或未运行的操作。
