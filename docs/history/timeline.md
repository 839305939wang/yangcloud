# 开发时间线与版本演进

> 2026-12-20 · v2.8.0 · 相关：[文档中心](../README.md) · [路线与边界](./roadmap-and-limits.md) · [验收报告](../verification/acceptance-report.md) · [归档目录](../archive/README.md)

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
| 12-20 03:15 之后 | `f8df102` 及 Select 自查提交 | 文档统一归档与 UI 补录 | 旧文档迁入 archive/，建立 guide/design/architecture/reference/verification/operations/history/decisions/篇目地图、13 张原创 SVG+PNG 图、`pnpm docs:check/diagrams`；随后 8 个原生下拉替换为自绘 Select，修移动端截断/观测表横挤并留 axe/390 证据 |
| 12-20 04:06 之后 | 本轮 v2.3.0 提交（见 `git log -1`） | 版本化 Skills 与按需激活 | SQLite 不可变 ZIP 版本快照、multipart 发布/下载/启停、兼容旧平铺物化、Agent 绑定校验；Runner 首轮列名称/描述、模型调用 `Skill` 才激活正文。真实首次跑失败暴露双重编码快照，修后新会话两轮真跑总 0.10 credits；25+9=34 测试、99 模块、最终技能库截图与 axe；见 [ADR-0016](../decisions/0016-versioned-skills.md) 与[增量验收](../verification/acceptance-report.md) |
| 12-20 14:06 之后 | `371da35` | v2.4.0 沙箱中心化云 Agent Runtime | 纯 Node Runtime、宿主 Model Gateway（真实 provider key 不下发）与每轮短期 capability、supervisor NDJSON 监督、只读根容器 + named volume、六个文件/命令工具与按需 Skill 只读安装均进入每会话 Docker；容器 revision4/实例清理；真实 Docker 4 项与脚本化网关；真实三轮 0.67 credits、升级重启后第三轮恢复并追加 834B proof；101 模块、38 测试、ADR-0017 |
| 12-20 15:10 前后 | v2.5.0 提交（见 `git log -1 --oneline`） | Environment 配置与生命周期对齐 | 对照官方公开 Environment 文档实现 cloud `config.packages`（apt/pip/npm）、`setup_script`≤64KiB 一次初始化、`startup_script`每次沙箱启动执行；`/data` canonical、`/workspace` 别名，revision5 根可写支持装包，Runtime root / 环境脚本与常驻服务 uid1001 / 工具 uid1000；setup 失败阻断无模型、startup 失败仅提示且本次不重试。真实 Docker 自动 4 个新用例（总计 8/42），live `sess_614ca8c38db738dfae97b6e6`/`env_6be5cc7efe0d2261873bf680` pip six：三轮 14 次模型调用、12 次工具、0 错误、0.80 credits；第二轮同容器 setup/startup 跳过，删容器重建第三轮重新 pip/setup/startup，卷保留前三轮 `/data` 文件，103 模块，ADR-0018 与[验收](../verification/acceptance-report.md) || 12-20 15:25–15:45 | `v2.6` 提交（见 `git log -1 --oneline`） | v2.6.0 性能、稳定性与崩溃恢复加固；使用文档整体重写 | 完整助手工具调用+匹配工具响应的连续前缀成为恢复检查点；模型结果/用量、工具调用/结果用 SQLite 事务；被中断 Turn 先抢救仍在的命名卷到宿主再启动，避免旧投影覆盖较新文件；Runtime/绑定技能指纹缓存复用、SQLite 256 条 FIFO 语句缓存、SIGTERM 有界等待。Runtime 自动套件 8→13（9 真实 Docker+4 纯，总 47、105 模块）。真实模型 live SIGKILL 演练：同容器只重做中断步骤，最终 STEP1/STEP3 各一次，6 次调用 0.19 credits；模型文字误称未中断，以机械证据为准。三篇 guide 全重写为自包含操作文档，不把读者外链到 Qoder；多模态输入与控制台终端仍未实现。见 [ADR-0019](../decisions/0019-performance-stability-recovery.md) 与 [验收报告](../verification/acceptance-report.md) |
| 12-20 17:00 前后 | 本轮 v2.8.0 改动（提交见 `git log -1 --oneline`） | Agent 图片多模态输入 | 上传的静态 PNG/JPEG/WebP/GIF 存为按工作区隔离的宿主附件与不可变 `file_id` 引用，事件/聊天不落 base64；宿主 Runner 装载历史时从最新向前分配 60 图/32 MiB 预算，旧图以文字占位但原件保留；宿主 Model Gateway 校验图片块/模型视觉能力并把 `image_url` 转发给上游，真实 key 仍仅宿主；沙箱 Runtime 收到当轮物化图路径，可读取原件但不因此获得 OCR。Composer 支持多选/预览/上传状态/移除重试、可纯图无文字发送；修复生产刷新后持久用户缩略图因 lazy/无尺寸塌缩的真实 UI 缺陷。真实浏览器两轮 OpenCode Go `deepseek-v4.1-flash` 共 0.60 credits/10 次请求/56 事件，第一轮自主工具像素辅助后正确识别，第二轮纯文本正确追问历史图；自动 55 项=26 契约+9 Skill+15 Runtime(10 Docker+5 纯)+5 Media(4 纯/脚本网关+1 Docker)，108 模块。范围仅静态图输入，无音频/视频/文档/远程 URL/生成/删除 GC；ADR-0021 |
| 12-20 16:12 前后（历史） | v2.7.0 改动（提交见 `git log -1 --oneline`） | 权威工作区与有界准入 | 发现 v2.6“仅靠进程内 recovered 集合先抢救卷”无法区分宿主→卷已完整复制与中途清卷；新增 SQLite `sessions.workspace_authoritative_at`，破坏前清、完整写入/选为抢救源标、发布成功才清、失败保留，新增真实 Docker 无标记同步恢复用例。Runner 增 `ConcurrencyGate` 默认 4（1–64 可调）、FIFO、不插队、关闭唤醒；真实 OpenCode Go 模型同步中断 SIGKILL 恢复与 limit=2 三会话并发留证（0.13 credits）。verify 49 项=25+9+15（10 真实 Docker+5 纯）、106 模块、0 环/0 违规；ADR-0020、文档与证据更新 |

**版本事实**：当前 v2.8.0 的 `/api/health`、控制台侧栏与登录页徽标同步 v2.8；自动化入口为 **55 项测试**（26 契约 + 9 Skill 逻辑 + 15 Runtime 套件：10 个真实 Docker 场景 + 5 个纯逻辑/配置检查 + 5 Media：4 个纯逻辑/脚本网关 + 1 个真实 Docker 夹具）、**108 个 TS/TSX 模块**（Runtime 为 `sandbox/runtime/agent-runtime.mjs`，另由 Docker 测试守护），架构守卫 108 节点、0 环、0 层违规；`/api/health/ready` 报告 database/request_log ok。v2.8 真实 live 两轮 10 次模型请求/0.60 credits/56 事件；v2.7 的 49 测试/106 模块与两场 live、v2.6 的 47 测试/105 模块/0.19 credits、v2.5 的 42/103/0.80、v2.4 的 38/101/0.67、v2.3 的 34/99 及更早数字都是当时快照。当前累积用量、预算与会话状态必须读 live `/api/health`、控制台或 DB，不把文档图片/快照当遥测。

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
| Skill 真实验收首跑完全没出现 Skill 工具 | 新建绑定 Agent 的第 1 版做真实任务，模型走 Bash×4/Write 后取消；读事件/提示/工具定义追踪 | Agent 行的 JSON 字段被原样再存进快照，运行时成为双重编码字符串，绑定解析为空。`agentSnapshot` 先解码再序列化，`boundSkillsFromSnapshot` 兼容旧快照；第 9 项回归、升 Agent 版本、新会话真跑总 0.10 credits 且先调用 Skill；首次失败留录不冒充通过 | [ADR-0016](../decisions/0016-versioned-skills.md)、[增量验收](../verification/acceptance-report.md) |
| 启用中的技能开关读屏名称仍说“启用 X”；页面徽标仍展示旧 v2.2 | 最终界面真实 DOM/axe 自查 | 开关名称随状态改为“停用 X”/“启用 X”，徽标同步 v2.3；重建后截图与 axe 重新采集，不沿用 old build 截图 | [最终证据](../evidence/v2.3.0-skills-library.png) |
| Docker 资产安装与 Runtime 启动曾失败 | v2.4 真 Docker 集成运行观察 | SQLite BLOB 以 Uint8Array 读出导致解压复制失败→`Buffer.from`；只读根不能写 tmpfs→tar 经 stdin 解包到 `/opt/yangcloud`；supervisor 漏写 init 帧使 Runtime 等待→spawn 后写 NDJSON init；`timeout` 与不可杀组进程→直接按进程组取消并由宿主清场，保留最小 KILL 能力 | [ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[运行时流程](../architecture/runtime-flows.md) |
| 沙箱清理曾在活跃会话升级重启后误删运行容器 | 真实三轮间重启发现容器消失；仍保留 named volume 与宿主投影 | 容器标签加入宿主实例域，清理只回收本实例的过期/归档/无会话容器；重启后真实第三轮重建容器，读取旧 proof、追加恢复标记并同步宿主 | [真实恢复证据](../evidence/v2.4.0-real-recovery.json)、[验收报告](../verification/acceptance-report.md) |
| Environment 脚本/包“看似成功”但实际没有执行；脚本权限与清理身份冲突 | v2.5 真 Docker 集成调试：输入脚本文本后 DB 行正常却没有产物；root 扫 uid1000 environ 得 Permission denied | `docker exec` stdin 必须加 `-i`；Environment 脚本、setup/startup 进程与成功常驻服务专用 uid1001，工具 uid1000，可信 Runtime root；避免把成功 startup 的 daemon 当工具残留清理，失败/超时只按 uid1001 清进程。真实验收：pip six 1.16.0、两轮计数 `setup,startup`、重建后四行且后台 daemon 新 PID | [ADR-0018](../decisions/0018-environment-lifecycle.md)、[真实证据](../evidence/v2.5.0-real-environment-lifecycle.json) |
| 崩溃恢复曾准备用宿主旧投影覆盖较新卷；不完整步骤可能被错当完成 | v2.6 代码审计与真实 Docker 恢复夹具：宿主目录为空但命名卷已有已完成工具文件；plan/rollback 边界检查 | 仅完整连续 assistant tool_calls + 唯一匹配 tool 响应入检查点；恢复 Turn 保留卷并先 salvage 到宿主；模型结果/用量与工具事件事务化；首轮 planner 夹具 function.name 写错导致未识别为 Skill，已修为真实 function.name 并重测 13/13。真实 SIGKILL 续跑 1 步成功，无重复 STEP1；保留 at-least-once 限制 | [ADR-0019](../decisions/0019-performance-stability-recovery.md)、[恢复 JSON](../evidence/v2.6.0-live-host-crash-recovery.json)、[验收报告](../verification/acceptance-report.md) |
| v2.6 卷优先恢复在无标记同步中断窗口可能误把部分/空卷抢救覆盖宿主；并发 turn 无统一准入上限 | v2.7 代码审计与真实 Docker 夹具：宿主 canonical 完整、卷清空无 marker；SQLite 轮询证并发前没有上限 | 持久 marker 决定权威；真实 SIGKILL 在无标记同步中段恢复出宿主权威结果；FIFO 默认 4，上限 2 三会话采样 max running=2/queued=1、各只完成一次。期间并发 drill 首版等待曾把 session.error 当作终态或读错事件名，改据 SQLite turns/session idle 与事件后留真实报告；不把这些调试假象当成产品通过 | [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[同步恢复](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[并发演练](../evidence/v2.7.0-live-bounded-concurrency.json) |

尚未修复的边界不藏在本历史里：列在[路线与边界](./roadmap-and-limits.md)并保持验收“未验证/未做”的描述。本时间线只记录版本事实和关键纠正；细的逐轮长记录在 [v1.0 开发日志](../archive/v1.0/06-DEVELOPMENT-LOG.md)、[v2.1 生产记录](../archive/v2.1-production.md) 与各 ADR。
