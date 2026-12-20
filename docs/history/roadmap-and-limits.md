# 路线与边界：已做到什么、还不是什么

> 2026-12-20 · v3.0.0 · 相关：[文档中心](../README.md) · [与 Qoder 的兼容性与差异](../reference/qoder-compatibility.md) · [验收报告](../verification/acceptance-report.md) · [安全模型](../reference/security-model.md) · [时间线](./timeline.md)

**当前定位：v3.0.0 不扩展云能力范围，而是加固既有控制台的交互与视觉质量：Modal 栈/焦点归还、页内确认、受控菜单、触控/对比度/语义与窄屏可读性；真实浏览器 49 项交互通过、axe violations 0，但未拦截侧栏 SPA 路由丢未保存编辑，也非全量读屏认证。可自托管的 YangCloud v2.9.0 增加控制台空闲会话的受鉴权沙箱终端（真实容器内 uid1000 `/data` PTY、单租约/有界资源、显式断开同步回执、只元数据审计，不是 Runtime/模型工具也不是 VM 级隔离）；并沿袭 v2.8.0 把 Runtime、模型循环、六类工具与 Skill 只读安装放在每会话 Docker，并具备 Environment 准备脚本、完成步骤检查点、事务化落库、有持久权威标记的宿主/卷恢复、资产复用、有界关闭与进程内 FIFO 并发准入；v2.8 增加端到端静态图片输入：宿主隔离存储原图与不可变引用、按请求预算展开历史视觉输入、模型能力校验和沙箱物化只读副本。模型仍经宿主 Model Gateway 调用外部供应商；它是单机自托管功能实现，不是 MVP 演示，也不是 Qoder 官方产品、VM 级强隔离或全部模型的验收认证。** 本文把已交付与缺口分开，避免把“生产化”“1:1 复刻”当无限保证；v2.5 的历史 Environment 记录保留在验收与时间线。

## 1. 现在能交付什么

| 域 | 可用能力 | 验证代表 |
|---|---|---|
| 身份/租户 | 空库首次 Setup 建 owner；注册新 owner 新 workspace；口令 scrypt、可撤销 session cookie、logout、失败锁；每个订单查询/文件/usage/观测按当前 workspace 隔离；可创建/撤销 API Key | 隔离/登出负向测试；真实设置和登录页 |
| 模型 | 统一 OpenAI 兼容网关，OpenCode Go 目录（38 条：28 chat 可用+2 受 provider 数据政策限制+5 decision+3 embedding，后者非 chat 不能选 Agent）与 DeepSeek 官方 2 chat；模型列表、可用性说明、代价估算、刷新/cache fallback、按请求记录 usage 与真金额 | 真 OpenCode Go V4.1 Flash，与官方 DeepSeek Flash smoke；其他 28 可用模型未逐一调用 |
| Agent 与会话 | 名称/系统提示词/模型/effort/context_window、工具启用、版本化技能（固定版本或逐轮 latest）与记忆绑定、版本历史；Session 消息 turn、文本与静态图片输入（base64/file 归一化，拒绝音频/视频/文档/URL 图）、流式内容/思考/工具卡、取消、归档/软删除、软预算、事件 list+SSE 光标续传；管理 Console | 57 项自动测试（26 契约+9 Skill+15 Runtime+5 Media+2 Terminal；其中真实 Docker 共 12 项、其余纯逻辑/脚本网关/参数检查）+历史销售/模板/技能任务；v2.6/v2.7 真实 SIGKILL 恢复、v2.8 真实浏览器两轮视觉与历史图追问（仅代表模型）、v2.9 真实 PTY 写入同步与 Agent 回读（仅代表模型）。**静态图输入和控制台受控终端已做；音频/视频/文档/远程 URL、生成图、终端录制回放/多人共享未做** |
| 执行 | **v2.6.0**：每会话 Docker 内纯 Node Runtime、宿主 Model Gateway（真 key 仅宿主）、短期 per-turn capability；六工具与按需 Skill 只读目录/脚本都在容器。v2.5 的 cloud Environment：apt/pip/npm、setup_script/startup_script≤64KiB、uid1001 脚本/成功后台服务、uid1000 工具、可信 Runtime root；setup 失败阻断，startup 失败只告警且本次不重试；可写根用于装包，canonical `/data` named volume（`/workspace` 别名），每次新容器重准备。v2.6 新增：仅完整连续助手工具调用+匹配工具结果为检查点；模型结果/用量与工具事件事务化；被中断 Turn 的命名卷先抢救到宿主再启动；Runtime/技能指纹资产缓存，同一容器固定指纹复用；SQLite prepared statement FIFO 256 缓存；SIGTERM 先停调度/取消/有界宽限默认 15s；取消与 Turn 尾进程清理 | v2.5 真实三轮 0.80 credits/14 调用/12 工具/0 错误；v2.6 live SIGKILL 同容器续跑 0.19 credits/6 调用，已完成步骤不重跑、被中断步骤重做，最终标记各一次；自动 Recovery/Skill/cache 用脚本化 Gateway；范围与限制见 ADR-0018/0019 |
| 复用/自动化 | 9 个原创场景模板（6 类、详情/流程/交付物/starter/skill）实例化成可编辑 Agent，会话预填 starter 不自动发；Deployments 的定时/手动/记录（无需 cron 外挂）；Webhook outbox 真投递、签名、重试、3xx 暂停、历史 | Project Pilot 真实产物 25KB+2.9KB 文件；Webhook 9 条签名 POST、500/500/202、302 暂停 |
| 可运营 | 请求级 JSONL、request_id 透传、运行/用量/队列/SQLite/日志探针、15m/1h/6h/24h 聚合；/observability 控制台、过滤检索、/live、/ready；观测/用量文档；响应 accessibility/contrast、移动抽屉 | 25 契约测试第25；真实 404 可按 request_id 查到；真 UI 观测、axe JSON、响应式截图 |
| 工程与文档 | `pnpm verify`：tsc strict→26 合同+9 Skill+15 Runtime（10 真实 Docker+5 纯）+5 Media（4 纯/脚本网关+1 真实 Docker）+2 Terminal（1 参数+1 真实 Docker/PTY）→arch→build；113 TS/TSX 模块、0 环、0 层违规；ADR-0017/0018/0019/0020/0021/0022、证据 JSON、13 张基础图保留 v2.2 冻结快照并有当前结构化架构/运维/验收文档；`pnpm docs:check`/`docs:diagrams` | 验收报告；三篇使用指南已整体重写为 YangCloud 自包含流程，不要求读者打开 Qoder 文档；未实现能力单列。旧归档保留 |

说明：OpenCode Go 目录有 40 总条目（38+2 官方），**28 个可直接用的 chat 加 2 个 policy_restricted**；2 个受限不是 bug 或忽略，界面保留原因“训练数据政策”，不绕过。具体可用状态以 `/models` 当前目录为准；模型是目录数据，不是对所有模型能力背书。

### 1.0 v2.9.0 增量（2026-12-20）

- **受控访问自己的运行沙箱**：控制台会话头部“沙箱终端”，只在空闲、未归档、无运行/排队 turn 或租约时可用；同源 Cookie + Origin 升级 WebSocket；服务端按租户归属/状态/全局名额（默认 4、1–16）租约。`node-pty` 直接执行 `docker exec -it --user 1000:1000 -w /data` 的 `/bin/bash -l`；不是把宿主 shell 暴露给前端，也不能进入可信 Runtime root 或读取真实 provider key。
- **协议与资源边界**：JSON 文本帧 `ready/input/resize/ping/disconnect` → `output/exit/error/closed` 等，输入限 256KiB/s、空闲默认 30 分钟、最长默认 4 小时、20s 心跳；输出背压暂停 PTY。单会话单租约、全局进程级名额，不是多实例配额或抗资源耗尽保证。IO 仅在内存 PTY/WS 中，不写事件/聊天/请求日志/DB 正文；`terminal_sessions` 只记元数据/字节计数/关闭原因。
- **同步回执与真实修复**：显式断开先停 PTY/uid1000 进程，按 v2.7 authority marker 同步宿主投影成功再回 `user_disconnected + workspace_synced=true`；时间/限额/传输关闭有不同原因，同步失败保留标记。自动发现并修复原生 helper 执行位、断开发帧 receipt 与架构 Hook 守卫；真实浏览器生产验收连接、写入、同步、Agent 回读和断开成功。自动终端 2 项（1 纯+1 真实 Docker），总 57、113 模块。仅代表 OpenCode Go `deepseek-v4.1-flash` 一轮 2 请求/0.05 credits/17 事件。
- **未做/限制**：无命令白名单、审批/审计录制回放/多人共享/PTY 热恢复/跨节点终端路由；终端 uid1000 可运行任意命令并继承容器网络，与工具同权限；不能由“能进终端”推导出 Linux 隔离、HA 或合规堡垒机。详见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md) 与[验收报告](../verification/acceptance-report.md)。

### 1.1 v2.8.0 增量（2026-12-20）

- **图片入站闭环**：POST /api/v1/cloud/files multipart 单文件（字段 file），校验支持 MIME、头部/尺寸与规范 Base64 后写宿主 `data/attachments/<workspace_id>/<file_id>.bin`（0600）并在 SQLite 记元数据；GET 元数据/content 按当前工作区隔离，跨租户 404。事件与 `chat_messages.content_parts` 只落 `file_id` 引用与尺寸，不落内联图。
- **每次请求预算与可追溯性**：单图 ≤7,864,320 B、宽高 ≤8000、单条消息最多 60 图、图片总量 ≤32 MiB；宿主 Runner `loadChat` 为每次模型请求从最新历史向前分配图片预算，超预算旧图改文字占位但数据库、UI 与原件保留。宿主 Model Gateway 校验每个 `image_url` 的 data URI/魔数/MIME/能力/共享预算再调用真实供应商，真实 key 仅宿主；短期 capability 仍限当轮模型/token/次数。沙箱当轮物化副本位于 `/data/.yangcloud/attachments/<file_id>/<filename>`，系统提示列出路径，不自动 OCR、不修改附件原件。
- **界面与真实缺陷**：Composer 支持添加图片、待发送缩略图/状态、移除重试、可纯图无文字发送；刷新已持久用户图时发现 `loading=lazy` + 无固有尺寸导致 0/2 px 的塌缩，已按已知宽高立即加载并复验 `naturalWidth=1100`。表单元数据/缩略图/气泡显示持久图，无删除/列表/GC 页面。
- **验证与边界**：最终 `pnpm verify` 55 项（26 契约+9 Skill+15 Runtime+5 Media）、108 模块/0 环/0 违规；真实两轮 OpenCode Go `deepseek-v4.1-flash` 共 10 请求/0.60 credits/56 事件，第一轮用了工具像素辅助且 3 个工具错误回喂，第二轮无工具正确追问历史图；只代表该模型。详见 [ADR-0021](../decisions/0021-multimodal-image-input.md)、[验收报告](../verification/acceptance-report.md) 与 [live JSON](../evidence/v2.8.0-live-multimodal-input.json)。

### 1.2 v2.7.0 增量（历史）

- **权威工作区协议**：`sessions.workspace_authoritative_at` 持久标记区分卷/宿主权威；清卷前清标记、完整复制或选为抢救源后标、轮末发布成功才清、失败保留。无标记时从宿主完整投影恢复，不再仅靠进程内 recovered 集合“先抢救卷”。真实 Docker 无标记同步中断 + OpenCode Go `deepseek-v4.1-flash` SIGKILL 后恢复留证。
- **有界并发与关闭**：Runner 进程内 `ConcurrencyGate` 默认 4、可调 1–64；上限满时 FIFO 等待不插队，关闭唤醒等待并优先处理排队取消。隔离真实三会话 limit=2 采样最大 running=2/queued=1，0.13 credits。该闸门不跨节点、不承诺保守的吞吐/SLA，排队任务重启由 SQLite queued 状态重新竞争。
- **历史边界**：未做分布式租约/调度、持久优先级/权重、每沙箱 I/O 或内存隔离配额、增量/原子目录同步、不受信多租户强隔离。自动 15 项 Runtime = 10 真实 Docker + 5 纯逻辑/配置；最终共 49 项、106 模块。两 live 证据与验收见 [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[同步中断](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[有界并发](../evidence/v2.7.0-live-bounded-concurrency.json)。

## 2. 有意没做或未达到的路段（不要当已交付）

### 2.1 Qoder 首页展示的三个场景

| Qoder Cloud Home 所见（参考） | YangCloud 现状 | 为什么/怎样做才算 |
|---|---|---|
| **Craft Studio** 创作工作台：创意策划 Agent、素材/镜头/15 秒短片/720→1080P 放大、流水线/项目空间，导航多了创作专属模块 | 未实现；只有通用场景模板“创意brief”等非视频流水线。没有生成视频/分镜/多版本工程 UI | 是专门的多模态管线（素材+长时间运行+重任务+审片），不是给通用会话换皮。需要模型/存储/媒体处理/渲染 worker、异步资产库、成片追踪，独立阶段 |
| **Label Lab**：4 数据集各 100 张图、按数据集建项目/任务/标注/质检、并发 2×60 张/会话、批量发起/导出/分析 | 未实现。通用 Session 有文件、附件/多文件处理与批处理基础，但不具备数据集规格、标注 schema/人工质检/按张进度/批量 fan-out | 要数据集/任务/标注状态机、worker 池与每会话并发、可续跑、成本配额/抽样质检、JSON 导出；这是数据标注产品，非演示按钮 |
| **Agentic Teams**：工作/知识库/团队/聊天/自动化，收件箱、项目看板列（待规划/待办/进行中/审核中/已阻塞/已完成）、任务卡、指派/认领、负责人（预览） | 未实现。有 Deployments（按计划重复跑 Agent）、Session 与模板，但没有人的成员团队/任务看板/依赖/审核流程/共享知识库 | 要做工作项与状态机、project/cycle、assignee、权限与 audit、与 Session/turn 的引用关系、通知与人工 review；本版无成员邀请/角色管理/任务数据模型，不能叫已支持 |

Qoder 页面的展示型 iframe 是它的 QCA 预览演示，并非我们实跑结果；我们只把观察当产品启发，不复制 Qoder 品牌、logo 和文案视觉。首页“你想搭建什么”的对话建 Agent 体验，我们用**模板库+直接新建 Agent/会话**承接，未复刻 QCA 对话引导的专用助手。

### 2.2 平台/协议缺口

- **Forward API、企业空间、Channels、Extensions、QCA Realtime** 均在计划 non-goal；只实现 Managed 的一个子集并加自己的控制台扩展。Vault、Outcome 定义与独立评估线程、多 Agent threads、自定义工具/MCP、tool_confirmation/approval 门、Dreams、Work API、Batch 原子等未做。不是“Qoder API 全兼容”。Environment 只实现 `type:cloud` 的 `packages`(apt/pip/npm)、`setup_script`/`startup_script` 与 `/data` 工作目录：`self_hosted` runner、cargo/gem/go 非空包和更多语言、自定义镜像仓库、OSS buckets、官方固定镜像内部布局/UID、真实 pause/resume/DeliverArtifacts 产品链路均未做；Qoder 官方 Runtime 是否固定 UID/是否也采用这些内部机制属于从公开文档推测，不是其内部源码证明。
- API shape 按已读文档实现代表性接口（路径、错误信封、分页、SSE 等），没有对 Qoder 付费实跑 golden diff；模型目录数、credits、Webhook 是本实现自定，可能不等同 Qoder 规则。精确见[兼容性](../reference/qoder-compatibility.md)。
- Skills v2.4 做到单技能 ZIP/SKILL.md 不可变版本、绑定/启停；每轮把绑定版本实际安装到容器只读目录，模型调用 `Skill` 才读正文，配套文件/脚本可由模型显式使用，平台不自动执行。仍没有技能市场、依赖解析、独立沙箱脚本执行器/权限、图形编辑器、固定版本绑定 UI/回滚一键、跨技能检索排序或自动调用保证。正文/描述是上下文和提示，不是强制执行策略；multipart 仍在内存缓冲，50 MiB/1000 文件不等于抗 DoS。`latest` 缺失版本在每轮开始解析，不是官方会话冻结或全套更新语义。首次 v2.3 真跑曾因快照双重编码未暴露技能（已修留回归），不要把这个历史 bug 说成全产品从未失败。
- Deployments 用本机 timer 调（有 last/next 显示、手动 409 并发守卫）；没有 cron 表达、日历时区高级策略、分布式独占调度。多进程并发不在支持内。
- 没有完整**工作区切换器/邀请/成员管理**、多 membership 选择、RBAC 矩阵、改密/忘记密码/邮件验证、2FA/SSO、企业审计导出。现有 owner/member 权限与跨 workspace 隔离仅骨架；注册默认开放，反向代理方需自限流。
- Webhooks 是本项目自建（Standard Webhooks 风格 HMAC、最多 3 次、逐次审计、3xx 暂停、DNS pin/防 SSRF）；不支持人工从 Outbox 重放旧事件、批量重放、死信管理 UI、多并发扇出保障；side-effect 失败靠记录。没有 Forward 的官方 Channel 投递。
- 可观测没有 OpenTelemetry/OTLP exporter、Prometheus scrape、长期指标库、跨主机聚合、阈值告警/通知、按模型成本归因到团队；只有当前 workspace 本节点有界日志和即时聚合。**没有自动 SLO/SLA 或 24×7 值班承诺**。

### 2.3 安全、规模、质量

- 沙箱是 Docker 容器+普通共享内核隔离，非 gVisor/Firecracker 微虚机强隔离。v2.5 可写根与可信 root 的包安装扩大了权限面；环境脚本/后台服务 uid1001，工具 uid1000，Runtime root 仅保留有限能力。模型外部供应商 key 不进入容器，但容器自身默认 bridge 可出站，`/opt/yangcloud` 的 tmpfs marker 不是安全认证。Runtime/tool credits 仍不计（0），预算仍是软上限，多步并发可超一格。请把管理员提交的 Environment 脚本当可执行受信配置，不是无审批访客代码。
- 容器默认 bridge 网络，允许出站（包括模型源访问与用户脚本联网）；当前没有只放行 Gateway 其他全拒绝的专用网络策略。`network=disabled` 不仅工具无外网，同时断掉到宿主 Gateway 的通路，所以单机版禁用网络的环境不能调用模型（真实模型验收用 enabled；disabled 只走代码失败合同，未实机模型跑）。工具由 Runtime 降权但仍与可信 root Runtime/Environment 进程同容器共享内核、卷与临时区，不是每工具独立 VM；`/opt/yangcloud` 下 Runtime/技能/标记为 tmpfs，容器根可写层与进程不保留为持久数据，named volume `/data` 才跨重建持久，宿主 `data/workspaces` 与 Files API 是 turn 边界投影，非实时文件服务；崩溃/取消时最近写入可能未同步，恢复 at-least-once。加固/威胁边界与未做渗透测试范围见[安全模型](../reference/security-model.md)、[沙箱运行时](../architecture/sandbox-runtime.md)。
- **单实例单进程 SQLite/WAL**，不能多副本共享数据目录，无 HA/自动故障切换/内置备份加密/KMS。v2.6 的事务保证单个 SQLite 提交一致，恢复从完整连续工具步骤续跑；跨命名卷/宿主同步不是分布式事务，中断点工具副作用可能重复，at-least-once 不等同 exactly-once。v2.7 的持久 marker 与 FIFO 闸门只是单宿主协议/进程内准入，不是跨机共识、SLA 或抗 DDoS 配额；没有长时间压测/独立性能基准、恶意容器 root 红队或全模型验证。资产复用时延是本地小样本，不是 SLA。
- 全部 30 chat 模型逐个 smoke/工具调用未做，只有代表模型（2 家 provider，若干任务）真实证据。OpenCode 上游目录/模型价格/命名会变；`pricing_estimated` 和缓存目录允许过时。一处目录价格 estimate 为替换后人工估值，不能作账单依据。
- 仅验证 macOS arm64 + Chrome 无头模式；Linux 兼容性、系统服务安装包、备份一键化、跨平台 Docker 行为未逐一验收。测试是自有 Node 断言脚本，不是多环境矩阵或形式化证明；需要按你的部署再验。

## 3. 建议的下一批优先级（如果继续）

| 优先级 | 主题 | 完成定义（可验收） |
|---|---|---|
| P0 生产运营 | 工作区邀请/切换/RBAC 最小完备、可关闭注册、登录限流、改密/恢复、密钥轮换；配额与预算硬上限（并发限流/配额分层） | 负向越权测试、锁定与足迹、Admin UI、计费边界实测 |
| P0 隔离与生命周期 | 在现有容器 Runtime、受限 caps、临时 capability 与 v2.5 Environment 基础上，评估 gVisor/微虚机、可写根快照/回滚与环境脚本隔离、出口默认 deny 与可控模型专用通路、卷回收与投影崩溃一致性、真正多租户威胁模型；补真实 pause/resume、self_hosted（若产品需要） | 不可信代码/恶意 Runtime 边界回归、资源耗尽与离线出口测试、宿主隔离测量 |
| P1 自动化 | Webhook 死信与白名单重放、定时和通知；外部指标/tracing、错误预算告警；部署下发多实例执行器 | 幂等重放、规模化 worker、真实故障演练 |
| P1 任务产品 | 把会话产物变成可管理任务/项目：至少用 Teams 的收件箱/看板/审核/负责人路径验证；共享知识库引用 | 用户故事+可用页面+权限/审核证据 |
| P2 垂直场景 | Label Lab/批量数据集先做 in-repo 小批试点（schema、progress、concurrency、export），绝不是“预览即完工”；Craft Studio 等媒体链单独规划 | 端到端真实一批样本/短片和成本控制 |


v2.9 已补齐**控制台受控沙箱终端**的一条真实闭环（租约/协议/审计/同步/回执/Agent 回读），v2.8 补齐静态图片输入；仍未支持音频、视频、PDF/文档、远程图片 URL、图片生成/OCR 服务、附件删除/GC/管理列表。终端不是命令白名单/审批/录制回放/多人协同/PTY 热恢复/多节点；模型不能远程控制终端，人工输入不自动入对话。多图拖拽排序、跨节点对象存储同样未做。

v3.0.0 尚未实现自动保存、通用草稿恢复、浏览器历史/侧栏 SPA 路由未保存拦截、完整 ARIA 读屏流程认证、跨浏览器矩阵或 axe color-contrast incomplete 的逐项人工裁定。

**停止线**：不为冒充 1:1 抢做空壳按钮；不编造支付/企业/视频功能；每个新功能必须有一条可重复真实证据、明确负向边界和文档更新。每次推进以用户和可验证价值为先，更值得先补安全和可靠性，而不是复制展示性的概念。
