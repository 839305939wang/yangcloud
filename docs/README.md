# YangCloud 文档中心

> **v2.6.0 · 文档基线 2026-12-20**
> 所有项目文档从这里进入。应用地址：http://127.0.0.1:4310（本机验收实例；默认绑定 127.0.0.1）。

**YangCloud 是一个可本地运行、单节点自托管的云 Agent 平台：每会话独立 Docker 沙箱内运行 Agent Runtime、模型循环、全部工具（Bash/Read/Write/Edit/Glob/Grep）与按需激活的 Skill 文件包；宿主控制面拥有身份、租户、事件、计费与真实 provider key，容器只凭每 turn 短期 capability 访问宿主 Model Gateway，由外部 OpenCode Go/DeepSeek 模型服务完成推理。** v2.5.0 起 Environment 可声明 apt/pip/npm 包、`setup_script` 与 `startup_script`：容器启动时准备，工作目录对齐 `/data`，宿主仍是轮末投影。**v2.6.0 加固性能与恢复**：持久化检查点只保留完整工具轮；宿主中途崩溃后先抢救 named volume，再让容器内 Runtime 从下一步续跑；资产按内容指纹复用；在途 turn 在关闭时有界等待收尾；SQLite 预编译语句有界缓存。 它参考 Qoder Cloud Agents 的 Managed API 契约独立实现，控制台、账号、场景模板和 Webhook 为 YangCloud 自有产品代码；不是 Qoder 官方产品，也未复制其品牌资源。

![YangCloud 文档地图：从入口、指南到设计、架构、验证和决策](./diagrams/01-document-map.png)

*图 1 · 文档地图（[可缩放 SVG](./diagrams/01-document-map.svg)）。先按任务选路径，不必从第一页读到最后。*

## 我想……

| 你的目标 | 从这里开始 | 预计 |
|---|---|---:|
| 把本机实例跑起来、创建第一个 Agent | [快速开始](./guide/quickstart.md) | 5 分钟 |
| 作为使用者操作控制台、理解每个页面 | [用户指南](./guide/user-guide.md) | 15 分钟 |
| 搞清 Agent、Session、Turn、Event、credits 等名词 | [核心概念](./guide/concepts.md) | 8 分钟 |
| 理解为什么这样设计、界面怎么来的 | [产品设计](./design/product-design.md) · [控制台设计](./design/console-design.md) | 20 分钟 |
| 看系统结构、沙箱边界、数据模型与一次运行的全过程 | [系统总览](./architecture/system-overview.md) · [沙箱运行时架构](./architecture/sandbox-runtime.md) · [运行时流程](./architecture/runtime-flows.md) · [数据模型](./architecture/data-model.md) | 30 分钟 |
| 调用 API、看认证/错误/分页/SSE 规则 | [API 参考](./reference/api.md) · [安全模型](./reference/security-model.md) | 20 分钟 |
| 修改代码、了解模块边界与前端组件化 | [模块边界](./architecture/module-boundaries.md) · [前端架构](./architecture/frontend-architecture.md) | 20 分钟 |
| 部署、升级、备份或排障 | [部署与升级](./operations/deployment-and-upgrade.md) · [运行手册](./operations/runbook.md) | 按需 |
| 验证交付、追溯一条证据来自哪次真实验收 | [测试策略](./verification/test-strategy.md) · [验收报告](./verification/acceptance-report.md) · [证据图库](./verification/evidence-gallery.md) | 15 分钟 |
| 了解版本演进、当前边界与下一步 | [版本历程](./history/timeline.md) · [边界与路线](./history/roadmap-and-limits.md) · [ADR 索引](./decisions/README.md) | 15 分钟 |

## 当前版本一目了然

| 维度 | v2.6.0 的事实基线 |
|---|---|
| 产品面 | 自托管账号/工作区隔离；9 个场景模板／6 类；18 个控制台页面路由；版本化技能包按需激活并安装到沙箱；Environment 新建/编辑/归档与 packages/setup/startup 配置；API Key；部署定时；文件工作区轮末投影；环境包/setup/startup；Webhook；系统可观测；崩溃恢复诊断日志 |
| 模型 | 目录 **40 条**：OpenCode Go 38（28 个可用 chat + 2 个 policy_restricted + 5 decision + 3 embedding）＋ DeepSeek 官方 2 个 chat。共 30 条可选对话模型；v2.4.0–v2.6.0 真实验收使用 OpenCode Go 的 `deepseek-v4.1-flash`，仅代表该模型，不是 40 条逐一实测 |
| 运行 | 每 Session 独立 Docker 沙箱（revision 5；可写容器 rootfs 供受信装包，`/opt/yangcloud` 与 `/tmp` tmpfs，named volume `/data`、`/workspace` 兼容链接）；Agent Runtime 在容器内跑模型循环、六类工具、Skill 文件与 Environment 准备；root 跑可信 Runtime/装包，环境脚本与成功 startup 服务 uid1001，工具 uid1000；模型经宿主内部 Model Gateway 持真 key，容器只持短期 capability；流式 SSE、tool 卡、取消/进程清扫、跨重建 `/data` 保留；v2.6 结合持久化检查点、named-volume 抢救与 Runtime 续跑，工具至少一次而非 exactly-once；Files API 仍是宿主投影，非实时卷 |
| 计量 | 每次模型调用写入 usage_ledger；1 credit = USD $0.01 模型 list cost；Session 的 total_credits 是权威快照；预算为**软上限** |
| 架构 | 单节点 Express 5 + Node 原生 SQLite + React 19 + Docker；**105 个 TS/TSX 模块、0 本地环、0 分层违规**；25 项契约 + 9 项 Skill + **13 项 Runtime 检查**通过（9 项真实 Docker 场景 + 4 项纯逻辑/SQLite 配置检查；共 47 项）。涉及模型的自动用例用脚本化 Gateway；真实 SIGKILL 中断恢复演练另验 |
| 可观测 | 每请求 x-request-id；脱敏 JSONL 访问日志默认 14 天；/api/health/live 与 /ready；15 分钟、1/6/24 小时窗口；延迟分位、错误、运行态、日志筛选 |
| 证据 | docs/evidence/ 下 **57 个原始文件：42 张 PNG + 3 张 JPEG + 12 份 JSON**（另有 README）；按版本归档，逐张见[证据图库](./verification/evidence-gallery.md)。v2.6.0 真实宿主 SIGKILL 恢复证据：`v2.6.0-live-host-crash-recovery.json`；v2.5.0 的真实 Environment 生命周期保留为历史 |

> 上表是撰写时冻结的发布快照。本机 data/ 会继续累积验收会话；查看实时数字请打开控制台或读 /api/console/dashboard。不要把算例数字当成永恒常量。

## 四个阅读层次

1. **理解为什么** → [产品设计](./design/product-design.md) 与 [ADR 索引](./decisions/README.md)。先读 ADR-0001、0003、0004、0010–0019；v2.6 先看 [0019](./decisions/0019-performance-stability-recovery.md)、[0018](./decisions/0018-environment-lifecycle.md) 与[沙箱运行时架构](./architecture/sandbox-runtime.md)，执行位置由 [0017](./decisions/0017-sandbox-centered-runtime.md) 扩展。
2. **理解是什么** → [核心概念](./guide/concepts.md)、[系统总览](./architecture/system-overview.md)、[数据模型](./architecture/data-model.md)。图 6 的系统架构与图 13 的 ERD 是最短路线。
3. **使用与集成** → [用户指南](./guide/user-guide.md)、[API 参考](./reference/api.md)、[安全模型](./reference/security-model.md)、[配置参考](./reference/configuration.md)。
4. **证明与运行** → [测试策略](./verification/test-strategy.md)、[验收报告](./verification/acceptance-report.md)、[运行手册](./operations/runbook.md)。结论有事实或证据支撑；未验证的边界单独列出。

## 目录结构（都在 docs/ 下）

```text
docs/
├── README.md                    ← 你在这里：总入口与阅读路线
├── AUTHORING.md                 文档分层、写作约定、检查与维护
├── guide/                       上手：quickstart · user-guide · concepts
├── design/                      设计：product-design · console-design
├── architecture/                结构：system-overview · sandbox-runtime · data-model · runtime-flows
│                                frontend-architecture · module-boundaries · webhooks · observability
├── reference/                   查阅：api · configuration · security-model · qoder-compatibility
├── verification/                验证：test-strategy · acceptance-report · evidence-gallery
├── operations/                  运行：deployment-and-upgrade · runbook
├── history/                     历程：timeline · roadmap-and-limits · validation-report
├── diagrams/                    图源（SVG + PNG 预览 + manifest）
├── decisions/                   ADR-0001 至 0019，决策事实不随重构回写
├── archive/                     v1.0 历史快照与 v2.1 迭代原文（不再代表当前）
└── evidence/                    截图、axe、真实回归 JSON 的原始证据库
```

## 全部阅读材料

- **指南**：[快速开始](./guide/quickstart.md)、[用户指南](./guide/user-guide.md)、[核心概念](./guide/concepts.md)
- **设计**：[产品设计](./design/product-design.md)、[控制台设计系统](./design/console-design.md)
- **架构**：[系统总览](./architecture/system-overview.md)、[沙箱运行时架构](./architecture/sandbox-runtime.md)、[数据模型](./architecture/data-model.md)、[运行时流程](./architecture/runtime-flows.md)、[前端架构](./architecture/frontend-architecture.md)、[模块边界](./architecture/module-boundaries.md)、[Webhook 投递](./architecture/webhooks.md)、[系统可观测](./architecture/observability.md)
- **参考**：[API 参考](./reference/api.md)、[配置参考](./reference/configuration.md)、[安全模型](./reference/security-model.md)、[Qoder 兼容性](./reference/qoder-compatibility.md)
- **验证**：[测试策略](./verification/test-strategy.md)、[验收报告](./verification/acceptance-report.md)、[证据图库](./verification/evidence-gallery.md)
- **运维**：[部署与升级](./operations/deployment-and-upgrade.md)、[运行手册](./operations/runbook.md)
- **历史**：[版本历程](./history/timeline.md)、[文档校验报告](./history/validation-report.md)、[边界与路线](./history/roadmap-and-limits.md)、[归档说明](./archive/README.md)、[ADR 索引](./decisions/README.md)
- **文档维护**：[AUTHORING](./AUTHORING.md)、[图示索引](./diagrams/README.md)、[evidence 说明](./evidence/README.md)

## 图库一览（13 张原创图）

| 图 | 说明 | 所属页面 |
|---|---|---|
| [01 文档地图](./diagrams/01-document-map.png) | 任务→文档的四个层次 | 本页 |
| [02 产品能力地图](./diagrams/02-capability-map.png) | 从输入到交付的价值链与能力范围 | [产品设计](./design/product-design.md) |
| [03 信息架构](./diagrams/03-information-architecture.png) | 18 个页面路由的五大导航组 | [控制台设计](./design/console-design.md) |
| [04 控制台线框](./diagrams/04-console-wireframe.png) | 侧栏、顶栏、内容区与模板页 | [控制台设计](./design/console-design.md) |
| [05 用户旅程](./diagrams/05-user-journeys.png) | 模板→Agent→会话→交付→观测 | [产品设计](./design/product-design.md) |
| [06 系统架构](./diagrams/06-system-architecture.png) | 进程、服务、存储、沙箱、外部模型 | [系统总览](./architecture/system-overview.md) |
| [07 会话时序](./diagrams/07-session-turn-sequence.png) | 一条用户消息如何变成交付 | [运行时流程](./architecture/runtime-flows.md) |
| [08 状态机](./diagrams/08-session-state-machine.png) | idle / running / rescheduling / terminated 与 turn | [运行时流程](./architecture/runtime-flows.md) |
| [09 身份与租户边界](./diagrams/09-auth-tenant-boundary.png) | cookie、Bearer、工作区过滤、跨租户 404 | [安全模型](./reference/security-model.md) |
| [10 Webhook outbox](./diagrams/10-webhook-outbox.png) | 事件→outbox→签名→重试/暂停 | [Webhook 投递](./architecture/webhooks.md) |
| [11 可观测链路](./diagrams/11-observability-pipeline.png) | 请求→日志/关联 ID→指标→控制台 | [系统可观测](./architecture/observability.md) |
| [12 发布与质量循环](./diagrams/12-release-quality-loop.png) | 版本演进、证据和门槛 | [测试策略](./verification/test-strategy.md) |
| [13 数据模型 ERD](./diagrams/13-data-model.png) | 工作区内的核心实体与关系 | [数据模型](./architecture/data-model.md) |

> **v2.5.0–v2.6.0 图示说明**：现有 13 张自绘 SVG/PNG 是 v2.2–v2.3 的冻结基线；图 6/7 的“宿主编排/宿主文件工具/Skill 仅正文”已被 [ADR-0017](./decisions/0017-sandbox-centered-runtime.md) 取代。Environment 的包安装、受信 setup/startup、专用 uid、可写容器层与 `/data` 卷由 [ADR-0018](./decisions/0018-environment-lifecycle.md) 补充；v2.6 的检查点、卷抢救、事务边界、缓存与关闭宽限由 [ADR-0019](./decisions/0019-performance-stability-recovery.md) 补充。当前执行结构见[沙箱运行时架构](./architecture/sandbox-runtime.md)（含 ASCII 图、组件表、协议与威胁边界），不要从旧图推断当前工具位置或恢复机制。

所有图同时提供 SVG 源与 PNG 预览；详细说明、如何重新渲染见 [diagrams/README.md](./diagrams/README.md)。

## 版本与证据约定

- **当前说明**：本页、[快速开始](./guide/quickstart.md)、[用户指南](./guide/user-guide.md)、[核心概念](./guide/concepts.md)、[系统总览](./architecture/system-overview.md)、[沙箱运行时架构](./architecture/sandbox-runtime.md)、[运行时流程](./architecture/runtime-flows.md)、[验收报告](./verification/acceptance-report.md) 描述当前 **v2.6.0** 及此前能力。frontend-architecture/webhooks/observability、design/console-design 与旧 ADR/图示保留 v2.2–v2.3 的原创设计事实；v2.4–v2.6 未改控制台信息架构与观测管线，执行层、环境生命周期与恢复分别以 ADR-0017/0018/0019 为准。archive/ 与 history/validation-report.md 为历史记录，不冒充当前操作手册。
- **历史**：archive/v1.0/01…07 与 archive/v2.1-production.md 保留当轮原文和数字，顶部有历史提示。保留它们是为了追溯过程，不是当前操作手册。
- **ADR** 是决策记录：Accepted 只说明当时决定并接受；后续被替代或范围变化时，新 ADR/当前说明会写明。数值型历史指标不热更新。
- **证据**只证明当时发生什么，不夸大覆盖范围。合成夹具、历史失败和未验收边界都有标记。验收口径见 [AUTHORING](./AUTHORING.md) 与 [验收报告](./verification/acceptance-report.md)。

## 复核这本手册

在仓库根目录执行：

```bash
pnpm verify       # typecheck → 25 契约 + 9 Skill + 13 Runtime（9 真实 Docker 场景 + 4 纯逻辑/SQLite）→ 架构守卫 → 生产构建
pnpm docs:check   # 文档内链/交叉校验：相对链接、图示清单、必需章节、代码围栏、疑似密钥
```

要更新文档或添一张图，先读 [AUTHORING.md](./AUTHORING.md)。最后更新的架构与验收事实见 [验收报告](./verification/acceptance-report.md)；当前不能做的、为什么与下一步见 [边界与路线](./history/roadmap-and-limits.md)。
