# 路线与边界：已做到什么、还不是什么

> 2026-12-20 · v2.3.0 · 相关：[文档中心](../README.md) · [与 Qoder 的兼容性与差异](../reference/qoder-compatibility.md) · [验收报告](../verification/acceptance-report.md) · [安全模型](../reference/security-model.md) · [时间线](./timeline.md)

**当前定位：可自托管的 YangCloud v2.3 已补上版本化 Skills 与模型按需激活，是已跑通真实闭环、可继续运营迭代的完整自托管版本；不是 MVP 演示，也不是 Qoder 全产品线的 1:1 完工认证。** 本文把缺口写清，避免“生产级”“1:1 复刻”被当成无限保证。

## 1. 现在能交付什么

| 域 | 可用能力 | 验证代表 |
|---|---|---|
| 身份/租户 | 空库首次 Setup 建 owner；注册新 owner 新 workspace；口令 scrypt、可撤销 session cookie、logout、失败锁；每个订单查询/文件/usage/观测按当前 workspace 隔离；可创建/撤销 API Key | 隔离/登出负向测试；真实设置和登录页 |
| 模型 | 统一 OpenAI 兼容网关，OpenCode Go 目录（38 条：28 chat 可用+2 受 provider 数据政策限制+5 decision+3 embedding，后者非 chat 不能选 Agent）与 DeepSeek 官方 2 chat；模型列表、可用性说明、代价估算、刷新/cache fallback、按请求记录 usage 与真金额 | 真 OpenCode Go V4.1 Flash，与官方 DeepSeek Flash smoke；其他 28 可用模型未逐一调用 |
| Agent 与会话 | 名称/系统提示词/模型/effort/context_window、工具启用、版本化技能（固定版本或逐轮 latest）与记忆绑定、版本历史；Session 消息 turn、流式内容/思考/工具卡、取消、归档/软删除、软预算、事件 list+SSE 光标续传、SSE 无历史默认从 tail；管理 Console | 34 自动测试+销售/模板/技能真实任务；按需激活真跑；取消与恢复 |
| 执行 | 6 工具 Bash/Read/Write/Edit/Glob/Grep + 绑定可用时条件暴露 `Skill`；每 Session Docker 容器、CPU/内存/timeout、禁/允许网络、named volume 同步；Bash 在容器，其余文件工具直接操作宿主权威目录；Runner 重试/reschedule、崩溃 recover；files console 编辑/删除/新建 | 真实 Python 数据算出总和；版本 Skill 两轮真跑（首轮激活 v2 正文再作答，次轮无工具）；重启与取消/继续；Docker 非 gVisor、宿主工具边界见下 |
| 复用/自动化 | 9 个原创场景模板（6 类、详情/流程/交付物/starter/skill）实例化成可编辑 Agent，会话预填 starter 不自动发；Deployments 的定时/手动/记录（无需 cron 外挂）；Webhook outbox 真投递、签名、重试、3xx 暂停、历史 | Project Pilot 真实产物 25KB+2.9KB 文件；Webhook 9 条签名 POST、500/500/202、302 暂停 |
| 可运营 | 请求级 JSONL、request_id 透传、运行/用量/队列/SQLite/日志探针、15m/1h/6h/24h 聚合；/observability 控制台、过滤检索、/live、/ready；观测/用量文档；响应 accessibility/contrast、移动抽屉 | 25 契约测试第25；真实 404 可按 request_id 查到；真 UI 观测、axe JSON、响应式截图 |
| 工程与文档 | `pnpm verify`（tsc strict→25 合同+9 Skill tests→arch→build）；分层/组件化、99 模块 0 环；文档统一入口和证据库、ADR、13 张设计/架构/流程/ER 图、`pnpm docs:check`/`docs:diagrams` | 验收报告；文档可重复校验；旧归档保留 |

说明：OpenCode Go 目录有 40 总条目（38+2 官方），**28 个可直接用的 chat 加 2 个 policy_restricted**；2 个受限不是 bug 或忽略，界面保留原因“训练数据政策”，不绕过。具体可用状态以 `/models` 当前目录为准；模型是目录数据，不是对所有模型能力背书。

## 2. 有意没做或未达到的路段（不要当已交付）

### 2.1 Qoder 首页展示的三个场景

| Qoder Cloud Home 所见（参考） | YangCloud 现状 | 为什么/怎样做才算 |
|---|---|---|
| **Craft Studio** 创作工作台：创意策划 Agent、素材/镜头/15 秒短片/720→1080P 放大、流水线/项目空间，导航多了创作专属模块 | 未实现；只有通用场景模板“创意brief”等非视频流水线。没有生成视频/分镜/多版本工程 UI | 是专门的多模态管线（素材+长时间运行+重任务+审片），不是给通用会话换皮。需要模型/存储/媒体处理/渲染 worker、异步资产库、成片追踪，独立阶段 |
| **Label Lab**：4 数据集各 100 张图、按数据集建项目/任务/标注/质检、并发 2×60 张/会话、批量发起/导出/分析 | 未实现。通用 Session 有文件、附件/多文件处理与批处理基础，但不具备数据集规格、标注 schema/人工质检/按张进度/批量 fan-out | 要数据集/任务/标注状态机、worker 池与每会话并发、可续跑、成本配额/抽样质检、JSON 导出；这是数据标注产品，非演示按钮 |
| **Agentic Teams**：工作/知识库/团队/聊天/自动化，收件箱、项目看板列（待规划/待办/进行中/审核中/已阻塞/已完成）、任务卡、指派/认领、负责人（预览） | 未实现。有 Deployments（按计划重复跑 Agent）、Session 与模板，但没有人的成员团队/任务看板/依赖/审核流程/共享知识库 | 要做工作项与状态机、project/cycle、assignee、权限与 audit、与 Session/turn 的引用关系、通知与人工 review；本版无成员邀请/角色管理/任务数据模型，不能叫已支持 |

Qoder 页面的展示型 iframe 是它的 QCA 预览演示，并非我们实跑结果；我们只把观察当产品启发，不复制 Qoder 品牌、logo 和文案视觉。首页“你想搭建什么”的对话建 Agent 体验，我们用**模板库+直接新建 Agent/会话**承接，未复刻 QCA 对话引导的专用助手。

### 2.2 平台/协议缺口

- **Forward API、企业空间、Channels、Extensions、QCA Realtime** 均在计划 non-goal；只实现 Managed 的一个子集并加自己的控制台扩展。Vault、Outcome 定义与独立评估线程、多 Agent threads、自定义工具/MCP、tool_confirmation/approval 门、Dreams、Work API、Batch 原子等未做。不是“Qoder API 全兼容”。
- API shape 按已读文档实现代表性接口（路径、错误信封、分页、SSE 等），没有对 Qoder 付费实跑 golden diff；模型目录数、credits、Webhook 是本实现自定，可能不等同 Qoder 规则。精确见[兼容性](../reference/qoder-compatibility.md)。
- Skills 当前做到单技能 ZIP/SKILL.md 不可变版本、绑定/启停/按需激活；没有技能市场、依赖解析/自动安装、脚本执行器、图形编辑器、固定版本绑定 UI/回滚一键操作、跨技能检索排序或自动调用保证。正文是模型上下文和提示，不是强制执行权限；`Skill` 只在本轮有已绑定且可用的技能时暴露，首次真实运行曾因快照双重编码未暴露技能（已修并留回归），不要把这个历史 bug 说成全产品从未失败。multipart 依旧在内存缓冲，50 MiB/1000 文件限制不等于抗 DoS。
- Deployments 用本机 timer 调（有 last/next 显示、手动 409 并发守卫）；没有 cron 表达、日历时区高级策略、分布式独占调度。多进程并发不在支持内。
- 没有完整**工作区切换器/邀请/成员管理**、多 membership 选择、RBAC 矩阵、改密/忘记密码/邮件验证、2FA/SSO、企业审计导出。现有 owner/member 权限与跨 workspace 隔离仅骨架；注册默认开放，反向代理方需自限流。
- Webhooks 是本项目自建（Standard Webhooks 风格 HMAC、最多 3 次、逐次审计、3xx 暂停、DNS pin/防 SSRF）；不支持人工从 Outbox 重放旧事件、批量重放、死信管理 UI、多并发扇出保障；side-effect 失败靠记录。没有 Forward 的官方 Channel 投递。
- 可观测没有 OpenTelemetry/OTLP exporter、Prometheus scrape、长期指标库、跨主机聚合、阈值告警/通知、按模型成本归因到团队；只有当前 workspace 本节点有界日志和即时聚合。**没有自动 SLO/SLA 或 24×7 值班承诺**。

### 2.3 安全、规模、质量

- 沙箱是 Docker 容器+普通隔离，非 gVisor/Firecracker 强隔离；运行进程能控 Docker、公共共享内核。请仅视为自托管/可信团队环境，不向不可信公网客户承诺多租户强隔离。sandbox runtime credits 未计（保持 0），budget 只是软限制（例：预算 0.6 到 0.65 停），没有强制硬额度；账号没有组织配额/计费订阅。
- Bash 才进 Docker；Read/Write/Edit/Glob/Grep 在宿主 Node 直接读写工作区，路径约束是词法校验、无 realpath/openat 防符号链接；恶意技能/提示诱导模型时不应把 Docker 当整个 Agent 的隔离边界。加固方向与未做渗透测试范围见[安全模型](../reference/security-model.md)。
- **单实例单进程 SQLite/WAL**，不能用多副本共享数据目录；无 HA/failover、备份自动化、数据加密/KMS、外部队列、自动密钥轮换。崩溃恢复 at-least-once，正在执行的工具副作用可能重复。负载、长稳、并发压测、故障注入、真实渗透/审计、多浏览器/真实读屏全员认证、所有 UI 状态全覆盖尚未做。
- 全部 30 chat 模型逐个 smoke/工具调用未做，只有代表模型（2 家 provider，若干任务）真实证据。OpenCode 上游目录/模型价格/命名会变；`pricing_estimated` 和缓存目录允许过时。一处目录价格 estimate 为替换后人工估值，不能作账单依据。
- 仅验证 macOS arm64 + Chrome 无头模式；Linux 兼容性、系统服务安装包、备份一键化、跨平台 Docker 行为未逐一验收。测试是自有 Node 断言脚本，不是多环境矩阵或形式化证明；需要按你的部署再验。

## 3. 建议的下一批优先级（如果继续）

| 优先级 | 主题 | 完成定义（可验收） |
|---|---|---|
| P0 生产运营 | 工作区邀请/切换/RBAC 最小完备、可关闭注册、登录限流、改密/恢复、密钥轮换；配额与预算硬上限（并发限流/配额分层） | 负向越权测试、锁定与足迹、Admin UI、计费边界实测 |
| P0 隔离 | 沙箱硬化（gVisor/微虚机、出口默认 deny、只读根/文件白名单）、资源回收；多租户威胁模型 | 在不可信代码下逃逸/资源耗尽回归、宿主隔离测量 |
| P1 自动化 | Webhook 死信与白名单重放、定时和通知；外部指标/tracing、错误预算告警；部署下发多实例执行器 | 幂等重放、规模化 worker、真实故障演练 |
| P1 任务产品 | 把会话产物变成可管理任务/项目：至少用 Teams 的收件箱/看板/审核/负责人路径验证；共享知识库引用 | 用户故事+可用页面+权限/审核证据 |
| P2 垂直场景 | Label Lab/批量数据集先做 in-repo 小批试点（schema、progress、concurrency、export），绝不是“预览即完工”；Craft Studio 等媒体链单独规划 | 端到端真实一批样本/短片和成本控制 |

**停止线**：不为冒充 1:1 抢做空壳按钮；不编造支付/企业/视频功能；每个新功能必须有一条可重复真实证据、明确负向边界和文档更新。每次推进以用户和可验证价值为先，更值得先补安全和可靠性，而不是复制展示性的概念。
