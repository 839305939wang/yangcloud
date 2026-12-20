# 系统总览：单节点生产化的结构

> 当前实现 **v2.3.0** · 2026-12-20 · 返回 [文档中心](../README.md) · 相关：[运行时流程](./runtime-flows.md)、[数据模型](./data-model.md)、[前端架构](./frontend-architecture.md)、[模块边界](./module-boundaries.md)。

YangCloud 是一个**单进程、单节点、本地优先**的全栈 TypeScript 应用。浏览器（React 19 SPA）通过 HTTP API 与 SSE 和 Express 5 服务通信；服务内组合领域路由与服务，使用 Node 原生 SQLite 持久化，派生 Docker 沙箱执行 Bash，其余文件工具直接在宿主投影工作区读写，并调用 OpenCode Go 与 DeepSeek 官方模型；v2.3.0 增加不可变 Skill 版本包与按需激活。可观测性同样内置：每个 API 请求有 request ID 与脱敏 JSONL 日志，/observability 从日志与数据库派生视图。

![系统架构：浏览器、API 进程、SQLite/文件、Docker 沙箱、模型服务商与 Webhook 接收端](../diagrams/06-system-architecture.png)

*图 6 · 系统上下文与信任边界。实线是当前实现的数据/控制流；外部服务是网络依赖。*

## 1. 设计原则

1. **单写者与本地状态**：SQLite（WAL、外键）保存控制面；文件放 data/workspaces/；图文证据在仓库 docs/evidence 不进运行时。无需 PostgreSQL/Redis/MinIO 才能跑起来。
2. **先正确再分布式**：不假装高可用；不做微服务/多副本租约。可恢复的 queued turn 与 due webhook 在单进程重启语义内处理。
3. **边界清楚**：入口只做生命周期；app.ts 管横切；routes/* 是 HTTP 形状；services/* 跨路由流程；runner/sandbox/gateway/events/webhooks 等设施单独模块；前端通过 ui/layout/features 分层。
4. **身份贯穿**：认证建立工作区上下文，租户过滤不是 UI 隐藏；输出错误用统一信封并带 request id。
5. **可观测不是外挂**：请求日志是运行时主线，指标与日志 API 既服务控制台也服务排障。

## 2. 进程与端口

| 组件 | 位置/入口 | 职责 |
|---|---|---|
| 进程入口 | server/src/index.ts | 初始化数据库、恢复中断 turn、启动 Webhook worker 与部署时钟、监听、优雅关闭 |
| 应用组合 | server/src/app.ts | 请求日志→JSON→安全头/同源写校验→健康探针→API 挂载→404→统一错误信封→静态资源 |
| Cloud API | server/src/routes/cloud/* | /api/v1/cloud：agents、sessions、events/SSE、environments、版本化 skills、memory_stores、models |
| Console API | server/src/routes/console/* | /api/console：bootstrap、dashboard、usage、files、api-keys、deployments、templates、webhooks、observability |
| 认证路由 | server/src/auth.ts | /api/auth：status/setup/register/login/logout，Cookie 会话与失败限流 |
| 模型网关 | server/src/gateway.ts + model-catalog.ts | 目录、可用性、流式 chat completions、usage 解析、错误分类重试语义 |
| 执行器 | server/src/runner.ts + sandbox.ts + events.ts + services/skill-service.ts | 取 turn、解析并冻结本轮技能、流式调用模型、Bash/宿主文件/Skill 分派、取消/恢复、事件与 ledger |
| 集成 | server/src/webhooks.ts + deployment 服务 | outbox、签名、SSRF 校验、重试/暂停 worker；部署到期与并发守卫 |
| 可观测 | telemetry/request-log.ts、runtime.ts、services/observability-service.ts、routes/console/observability.ts | 请求 ID、JSONL、健康探针、聚合与日志过滤、运行态与进程快照 |
| 数据访问 | server/src/db.ts、tenant.ts、serialize.ts | 原生 DatabaseSync；工作区上下文；对外形状与内部行分离 |
| 前端 | web/src（React 19 SPA）+ Vite | 18 页面路由，store/api/types，ui/、layout/、features/session、features/observability、pages/ |
| 沙箱镜像 | sandbox/Dockerfile + build.sh | yangcloud-sandbox:latest：Node、Python3、bash、git、ripgrep、jq 等 |
| 契约测试与守护 | tests/contract.test.ts、tests/skills.test.ts、scripts/check-architecture.mjs、scripts/check-docs.mjs | 25 项隔离端到端合同测试 + 9 项版本化技能/快照/运行时隔离测试、模块依赖守卫、文档检查 |

默认绑定 **127.0.0.1:4310**（PORT/HOST 可覆盖）。前端构建产物 web/dist 由同一进程静态托管，/api 与页面同源，避免两套部署源；开发时仍用同一 tsx 入口不热重载（修改前端后 pnpm build 刷新；修改服务端需重启）。

## 3. 一条请求如何穿过系统

1. **入口**：requestLoggingMiddleware 控制最外层，先接受/生成 x-request-id（合法入站保留），捕获 response 结束时间、状态、字节；即使后续 JSON 解析失败也能记录同一 ID。
2. **横切**：express.json 4MB 上限→安全头（CSP、X-Frame-Options DENY、nosniff、no-referrer、permissions-policy 等）→写请求同源 Origin 校验→health 与 API 路由。
3. **认证**：/api/health 与 /api/health/live、/ready 公开；/api/auth 自处理 Cookie；其余 console/cloud 经 authenticate 接受 yc_session Cookie 或 Bearer/x-api-key。认证设置 workspace 上下文，后续查询按 workspace_id 限定。
4. **路由**：域 router 校验请求形状并调 services / SQL；输出序列化 JSON（可能为分页信封）；错误抛 AppError 到统一错误处理生成 {type:'error',request_id,error:{...}}。
5. **记录**：请求结束写 JSONL（ts、method、path、归一 route、status、duration_ms、bytes、actor、workspace_id、error_code/type、aborted 等，不含敏感/原始负载）。观测 API 从日志与 DB 实时聚合。
6. **UI**：SPA store 先取 /api/auth/status 再在已登录时 /api/console/bootstrap；页面经 consoleApi/cloudApi 调接口；会话详情另接 SSE 与轮询兜底，并在收到新事件时合并去重。

测试与代码入口：server/src/app.ts 负责横切与挂载；路由注册见 server/src/routes/{cloud,console}/index.ts；认证见 auth.ts；可观测 API 见 routes/console/observability.ts。更细的写法见 [模块边界](./module-boundaries.md) 与 [可观测](./observability.md)。

## 4. 运行态与后台工作

- **Runner**：每个 Session 最多一个活跃 turn（turns 部分唯一索引）。提交 user.message 后创建 queued turn、调度 runTurn；在进程内写事件、ledger、更新状态。监听体在模型/工具之间让出事件循环，所以单进程可并发服务多会话，但重任务工具体现在 Docker exec 子进程而不阻塞事件循环。
- **启动恢复**：recoverTurns 把此前中断的 running turn 重置为 queued 并重新调度（不重发用户消息）；届时会按当前逻辑继续。不是分布式 exactly-once 保证。
- **部署时钟**：启动时注册每 20s unref 定时器，扫描到期 enabled deployment 创建新 Session；与手动触发共享 runningDeps Set + 数据库活跃 turn 守卫，重复请求 409。
- **Webhook worker**：独立异步 worker 查 pending/due outbox，用 node:http(s) 自定义 lookup pin 到已验证公网地址，签名 POST；失败按 5–10s、10–20s 重试，≤3 次；3xx 立即停用端点并记录原因。HTTP 与 worker 在同一个 Node 进程，但投递不阻塞页面请求。
- **请求日志 flush**：日志缓冲在进程内，退出信号后 server.close 再 flushRequestLogs 并清理定时器。意外 kill -9 只可能丢最后未刷缓冲；按交易观测不承担审计定案用途。
- **沙箱生命周期**：首次实际调用工具时 ensureSandbox 启动容器（Docker run 传 --init、内存/CPU/pids/非 root/cap-drop 等）；结束后保留 Up 供下轮复用；归档/清理孤儿等清理策略在 sandbox.ts。宿主与容器通过 named volume 和 docker cp 同步，理由见 ADR-0005。
- **关闭**：SIGTERM/SIGINT 停部署 timer、webhook worker、runners、HTTP server，并刷日志。tsx 进程不会自动热重载；部署更新后显式重启。

## 5. 数据与持久化介质

| 介质 | 内容 | 生命周期 |
|---|---|---|
| data/yangcloud.db（SQLite WAL） | 用户/工作区/agent 版本/sessions/turns/events/chat_messages/usage_ledger/api_keys/webhooks/outbox/deliveries/deployments 等 | 运行核心；迁移由 db.ts 在启动时增量执行 |
| data/workspaces/<session_id>/ | 会话产物，控制台文件 API 的宿主投影 | 与 Session 同生命周期，受文件操作与工具同步影响 |
| Docker named volume yc-vol-<session_id> | 容器视角 /workspace 的读写卷 | 与容器绑定；宿主目录仍为控制台权威副本 |
| Docker 容器 yc-sbx-<session_id> | 工具执行运行时 | ensure 时启动，容器保留复用，清理逻辑处理孤儿 |
| data/logs/requests-YYYY-MM-DD.log | JSONL 脱敏请求元数据 | 默认 14 天，可配；有界扫描/统计 |
| web/dist、docs/evidence、.research | 构建产物、提交的证据、未提交调研 | 不属于运行状态；.gitignore 忽略 data/dist/.research |

表关系与关键约束在[数据模型](./data-model.md)。备份/恢复看[部署指南](../operations/deployment-and-upgrade.md)。

## 6. 依赖与选择代价

- **Node.js 22 的 node:sqlite**：零原生编译运维负担，同步 API 适合单节点；代价是单写者、没有连接池与水平扩展能力。若要多副本需要外部数据库与任务租约（尚未做）。
- **Express 5 + 原生 fetch/child_process**：路由与中间件生态简单、依赖少；模型流解析与 Docker 控制自行实现并有契约/真实测试覆盖。PDF/ffmpeg 等需要镜像加包，不在默认用途。
- **React 19 + React Router 7 + Vite 6 + lucide-react + react-markdown/remark-gfm**：客户端 SPA 与 Markdown 输出；不引入重型 UI 库/状态库，设计系统自有 CSS。代价是 bundle 较大（约 711kB JS，gzip 212kB），单机自托管可接受；大 chunk 警告存在并在验收报告保留。
- **Docker Engine**：拥有成熟隔离机制，但本版不是 gVisor；需要 Docker 守护与镜像可用。容器逃逸威胁模型不适用于不可信公网用户。
- **本地 JSONL 观测**：零外部依赖可自托管演示；不做 OTel 采集器、Prometheus 抓取、跨节点 trace。规模化前要外置。

## 7. 结构事实与验证

| 指标 | 当前 |
|---|---|
| TS/TSX 模块 | 99 个；本地 import 图 99 节点、0 环、0 分层违规 |
| 契约/集成测试 | 25 项合同 + 9 项 Skill，共 34 passed / 0 failed；隔离临时库+随机端口+测试假 Key，不调用真模型/Docker |
| 构建 | Vite 6.4.6，1897 modules，dist JS 716.50kB gzip 213.78kB、CSS 150.61kB gzip 31.01kB |
| 真实 E2E | 真 OpenCode/DeepSeek 模型、真实 Docker 沙箱、浏览器登录态、Webhook 独立验签；数字与日期见[验收报告](../verification/acceptance-report.md) |

命令：`pnpm verify` = typecheck → test → arch → build。架构绘制依据见[模块边界](./module-boundaries.md)；不宣称整个 Qoder 平台 1:1 复刻，详见[兼容性](../reference/qoder-compatibility.md)。

---

继续读：[运行时流程](./runtime-flows.md) → [数据模型](./data-model.md) → [安全模型](../reference/security-model.md)。返回[文档中心](../README.md)。
