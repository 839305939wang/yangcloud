# 开发时间线与版本演进

> 2026-12-20 · v2.2.0 · 相关：[文档中心](../README.md) · [路线与边界](./roadmap-and-limits.md) · [验收报告](../verification/acceptance-report.md) · [归档目录](../archive/README.md)

![质量与版本循环：从计划、实现、自动门槛、真实场景到证据与下一轮](../diagrams/12-release-quality-loop.png)

**一晚从 0 到 v2.2.0 不等于所有都一次写对。** 下表/叙述记录真实提交次序、每版目标、发现的问题与取舍；被修正的旧数字留在对应历史档案，不重写旧截图。下面的提交可由 `git log --oneline --decorate --stat` 核对；工作树提交是权威，文档中快照数值不代替 git。

## 1. 可核对的里程碑

| 时间（2026-12-19/20，+08:00） | 提交 | 节点 | 那版真正新增/证据 |
|---|---|---|---|
| 12-19 之前 | — | 调研与 v2 计划 | 对照 Qoder Cloud Agents 控制台与 320 篇文档/用户手册，定仅 Managed P0/P1、2 人现实路线；计划 v2 约 523 行（[研究报告归档](../archive/research-plan-v2.md)）；未运行付费 Qoder Session，未知阈值有标注 |
| 12-19 23:06 | `45763c0` | v0.1 baseline 夜间首个闭环 | Node/TS monorepo、SQLite、API/SSE/Runner/6 工具、Docker 沙箱、控制台、模型网关（OpenCode Go 目录 38+DeepSeek 官方 2）、账本、首个 Hello 文件真跑与种子。发现并记录 bind mount 挂住，初版不是完成品 |
| 12-20 00:13 | `4490d72` | v1.0.0 自验加固 | 用户定调“自己验证/审美、不让用户测试”后：全站可访问性颜色对比、`Files` 命名空间 404 修复、移动/平板/宽屏、真实销售分析与取消、页/部署并发 409、沙盒取消 signal 与执行 token、测试17→18、证据与自审 07 |
| 12-20 00:44 | `3d562d6` | accounts 阶段 | 空库 Setup→owner、HttpOnly `yc_session` cookie、注销/登录/失败锁/跨站写门、workspace 隔离查询、API key 等；旧数据迁移仍可用；契约测试 18→22 |
| 12-20 02:00 | `9ae0e91` | v2.1.0 生产化 | 9 个原创场景模板（含 Project Pilot 真实产出计划/状态）、Webhook outbox 真实签名投递/重试/3xx 暂停/SSRF 防 DNS rebinding、验收截图/axe/route smoke；测试 22→24；credits/runtime 边界诚实写明 |
| 12-20 02:21 | `410a156` | 模块化重构 | server 733 行 api.ts 分 app/http/routes/services；SessionDetail 539→43 行组合壳，features/session 控制器和 UI 子组件，ui 基础件独立；`pnpm arch` 96 模块/0 环/0 层违规；行为回归与 24 测试、docs 09/ADR13 |
| 12-20 03:08 | `c809d9a` | v2.2.0 系统可观测 | 最前请求日志中间件、关联 x-request-id、JSONL 有界扫描、overview/logs API、/live /ready、运行/队列/用量/Webhook/进程聚合、控制台 `/observability` 与 15m–24h 窗口、移动/1440 布局、25 测试、真 UI 搜索 request_id、24h 口径错误实证修复 |
| 12-20 03:15 之后 | 本轮文档提交（见 `git log -1`） | 文档统一归档 | 旧文档迁入 archive/，建立 guide/design/architecture/reference/verification/operations/history/decisions/篇目地图、13 张原创 SVG+PNG 图、`pnpm docs:check/diagrams`、重写根 README 为薄入口；不改 server/web 行为 |

**版本事实**：当前应用/二进制报告 v2.2.0；Sidebar footer 与 AuthPage footer v2.1 是文本版本徽标轮次，不参与 `/api/health` 的 version；文档中 v1.0 的“17 项测试/4 agents/4 sessions” 是当时快照，当前**25 测试**、**5 agents/6 sessions/30 calls/3.88 credits**（本轮只读 DB）；以后会随使用变化。运行时收到的值优先于静态文档示例。

## 2. 每一轮怎么来的（不是纯技术：产品判断也在里面）

1. **计划与产品化转向**：最初交付 v0.1 后，用户要求不要停在 MVP。反复对照 Qoder Cloud Agents：一般聊天已成立，但值得继续迭代的生产域是身份与租户隔离、模板复用、自动化出口、可靠观测。QCA Cloud Home 的 Craft Studio（视频工作流）、Label Lab（数据集标注）、Agentic Teams（团队看板）被实测记录为产品参照；本轮明确不做这三个，不把演示包装成已实现，先把可运营核心做真（写进[路线与边界](./roadmap-and-limits.md)）。
2. **真实用户视角验收**：不是只点按钮。创建“数据分析师” Agent 后发销售任务，它写 CSV/Python 并跑出总销售额 68,349.50；核对独立合计，见到 Files 编辑/新建/删除/切文件。创建 Project Pilot 模板实例，首任务只预填不自动发；模型花预算在分析/日期工具上，超软预算停，调整继续，最后产出大纲/周报模板。时间长/花费高都照实记录，没有把预算标为硬上限。
3. **生产域追加**：用户分别提出“生产级不是 MVP”“代码高内聚低耦合可维护、前端组件化”“系统具备可观测”“文档结构化图文并茂”。每项新建可验证目标，不把上一版绿色勾当通用完成。
4. **文档本身是交付物**：统一进 `docs` 并按用途分层，根 README 留薄入口；来源/证据/图例/历史快照分开。旧东西保留可追溯，不在原文里静默覆盖成今天数字。

## 3. 真正被发现并修复的缺陷（避免“全程一次成功”的幻觉）

| 问题 | 发现方式 | 修复/验证 | 记录 |
|---|---|---|---|
| Docker Desktop bind mount 让 `docker run`/exec 卡住 | 首次真模型调用工具时看到容器 Created 却不动，重启 Docker 仍复现 | 宿主目录→named volume `docker cp` 同步，容器内执行后回写；真实 Bash/Hello 再测成功；旧的失败卡留图 | [v0.1 验收历史](../archive/v1.0/05-TEST-ACCEPTANCE.md)、[ADR0005](../decisions/0005-sandbox-named-volume.md) |
| Files 页成功加载却所有操作 404 | 移动端 CDP 控制台请求日志发现前端 `cloudApi` 前缀错：文件 console BFF 实际是 `/api/console/files` | Files.tsx 改 `consoleApi`；真页面读/编辑/保存/删除/README 重测 | [v1.0 自审](../archive/v1.0/07-SELF-AUDIT.md) |
| 取消只设标记，真实 `sleep 45` 仍花时间到命令结束 | 真实取消 Session 观察 team | Runner 传 `AbortSignal` 到沙箱，`docker exec` 带一次性 token 只终止对应进程；API 518ms/UI 638ms 取消、下一轮继续成功 | ADR0009、验收报告 |
| 部署在第一次触发入队后可以重复触发 | 加负向契约测试/代码复核 | `deploymentHasActiveRun` 看 queued/running turn 或内存 set，再来 409；18 项测试 | ADR0009 |
| 24h 用量随窗口缩小（0.37→0.01） | 真 UI 改窗口发现不一致；构造历史 ledger 行做对照 | `usage_24h` 固定 `now−24h`，与 window 解耦；临时夹具插入/删除、补断言 | [v2.2 ADR](../decisions/0014-observability-built-in.md)、[可观测文档](../architecture/observability.md) |
| 导航在 1440×900 遮挡、手机首页/flex压缩等 | 真机式多视口测量、截图目检、axe | 窄屏抽屉+Esc+scrim+aria-expanded，≤1200 隐藏固定栏，内容对齐 44px，侧栏 1440 高度紧凑可滚；axe 语义/对比度修 | [控制台设计](../design/console-design.md)、[自验](../archive/v1.0/07-SELF-AUDIT.md) |
| Provider 429/瞬时网络错误导致无谓失败 | E2E 出现 `session.status_rescheduled` | 重试 2 次，事件 attempt/retries，保留失败错误不丢；用户消息不重发；模型目录可用性标限制（policy_restricted 不绕过） | [运行流](../architecture/runtime-flows.md)、源码 |
| 文档链接/术语旧新混用、数字误写 | 本轮迁移全量链接检查、逐文档事实对照 | 统一归档+入口；历史快照标 banner；修正例如 UI 取消事件15→34 等，文档检查在 CI 外可跑 | [文档编写规范](../AUTHORING.md)、[文档校验报告](./validation-report.md) |

尚未修复的边界不藏在本历史里：列在[路线与边界](./roadmap-and-limits.md)并保持验收“未验证/未做”的描述。本时间线只记录版本事实和关键纠正；细的逐轮长记录在 [v1.0 开发日志](../archive/v1.0/06-DEVELOPMENT-LOG.md)、[v2.1 生产记录](../archive/v2.1-production.md) 与各 ADR。
