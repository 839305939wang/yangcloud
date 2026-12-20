# 用户指南：把工作交给云端 Agent

> 面向控制台使用者 · 当前 **v2.5.0** · 返回 [文档中心](../README.md) · 第一次来请先看 [快速开始](./quickstart.md)。

本指南按真实工作流解释每个页面怎么配合：从登录到创建一个可运行的 Agent，给任务、看执行、取交付物，再到查用量与可观测信息。**v2.5.0 新增**：在“环境”配置 apt/pip/npm 包清单与 `setup_script/startup_script`（每个新容器首轮前准备 `/data`；同容器后续轮不重跑成功 setup/startup，setup 失败阻断，startup 失败只告警）；详见下文“环境页面”与 [ADR-0018](../decisions/0018-environment-lifecycle.md)。更细的字段定义在 [API 参考](../reference/api.md)；“为什么这样设计”在[产品设计](../design/product-design.md)。

## 1. 登录、工作区与角色

- 空数据首次访问是**创建所有者**：用户名、显示名、密码（至少 8 位）、工作区名。创建后设置自动完成并进入控制台。
- 之后访问是登录；可在登录卡切换到“注册”，每个新账号会获得自己的独立工作区。账号之间的 Agent、Session、文件、用量、模板实例、Webhook 与日志不互见；越权读写返回 404。
- 会话凭证是 HttpOnly Cookie（30 天），浏览器脚本拿不到；控制台左下账号卡可退出，退出后服务端撤销该会话。连续登录失败 5 次会暂时锁定 5 分钟（HTTP 429）。
- 当前 role 字段有 owner 等角色值，但**没有成员邀请/管理界面、没有完整 RBAC 矩阵、没有密码找回/2FA**。这些边界不要当作已可用；部署到公网前请读[安全模型](../reference/security-model.md)。

## 2. 十八个页面路由（五个导航组）

| 导航组 | 页面 | 路由 | 怎么用 |
|---|---|---|---|
| 开始 | 概览 | / | 最近会话、用量、模型服务商状态、快捷入口 |
| 开始 | 场景模板 | /templates | 浏览 9 个模板、查看工作流/交付/边界，一键实例化 |
| 智能体平台 | 智能体 | /agents · /agents/new · /agents/:id | 创建、编辑模型/提示词/工具/技能、看版本历史 |
| 智能体平台 | 会话 | /sessions · /sessions/:id | 新建会话、流式聊天、工具卡、停止、归档、文件 |
| 智能体平台 | 部署 | /deployments | 定时/手动重复执行 Agent 任务；有并发守卫 |
| 资源 | 环境 | /environments | 容器规格 + v2.5 `config`：apt/pip/npm 包清单、setup/startup 脚本、`/data` 准备 |
| 资源 | 文件 | /files?session=… | 按会话浏览、阅读、编辑、新建、删除宿主投影中的文件（容器内 `/data`、`/workspace` 别名） |
| 资源 | 技能 | /skills | 版本化 SKILL.md 技能库：新建/上传、发新版本、查看历史与下载、启停、删除；绑定后由模型按需激活 |
| 资源 | API Keys | /api-keys | 创建一次显示的 Bearer Key，记录前缀/last4，可撤销 |
| 资源 | 记忆 | /memory | 记忆库与条目；绑定会话后注入系统提示 |
| 配置 | Webhooks | /webhooks | 订阅事件、HMAC 签名说明、投递重试/暂停/审计历史 |
| 可观测性 | 系统可观测 | /observability | 窗口指标、延迟、错误、运行快照、可筛选日志 |
| 可观测性 | 模型 | /models | 40 条目录、可用性、上下文/价格、刷新目录 |
| 可观测性 | 用量与成本 | /usage | 按天、按模型、逐条调用 ledger |
| 可观测性 | API 参考 | /api-reference | 应用内 curl 示例、认证、扩展路由 |

![系统可观测页面](../evidence/v2.2-01-observability-overview.png)

*实际验收截图：系统可观测（1600×850）。窗口切换、汇总卡、趋势与日志在同一个页面；图例与口径解释见[可观测架构](../architecture/observability.md)。*

## 3. 路径 A：从模板到成品（推荐首次试用）

1. 进入**场景模板**，按分类或搜索找到任务（例如“项目推进经理”“数据分析实验室”“代码评审”）。
2. 点“查看详情”：看说明、模型、工具、工作流步骤、交付物、边界、逐字系统提示词与首条任务。
3. 点“使用模板”：给 Agent 起名字，默认模型只能选可用的 chat 模型；点创建。生成的是**普通可编辑 Agent**（metadata 记录 template_id，版本从 v1 开始），不是锁死的功能。
4. 页面跳到“会话 → 新建向导”并带入首条任务。填写会话标题、选定环境（默认通用开发环境）、可选记忆库与预算；点“创建并开始”。首任务只是**预填**在输入框，页面上会提示“已准备好首项任务，仅预填尚未发送”，请检查再点发送。
5. 等待运行结束；在右侧查看 credits / 预算 / 文件数，点“打开文件工作区”。计划等产物就是容器 `/data` 下的真实文件（`/workspace` 是兼容别名），可继续编辑或用于下一次任务。

模板正文与实例化规则见 [参考：产品模板](../design/product-design.md)；真正跑过 Project Pilot 的数据与异常见[验收报告](../verification/acceptance-report.md)。

## 4. 路径 B：自己创建 Agent

**智能体 → 新建**（或 /agents/new）；也可在模板创建后到 /agents/:id 修改：

- **名称/描述/图标/颜色**：给人看；图标与色用于列表里的快速分辨。
- **模型**：下拉含 30 个可用 chat 条目，按服务商分组显示上下文。policy_restricted（上游训练数据政策限制）显示原因但不可选；decision/embedding 不是对话模型。选错模型类别会被 API 拒绝。可以在编辑页改 effort 与 context_window（模型支持时）。
- **系统提示词**：角色、工作方式、输出格式与安全边界；技能与此处都会进入系统上下文。
- **工具**：可启用 Bash、Read、Write、Edit、Glob、Grep。留空会回退系统默认工具集；建议至少保留能完成任务的工具。v2.4 中这些工具全部在该 Session 的 Docker 沙箱内运行，模型调用循环也由容器内 Runtime 持有；模型绑定可用技能时还会获得 `Skill` 工具，不需要在工作区文件里另放一份技能。
- **技能**：从技能库勾选，建议每个只绑定本职需要的技能。每 turn 开始宿主把绑定版本的技能包安装到容器只读目录 `/opt/yangcloud/skills/`。系统提示先只提供技能名和描述；模型判断当前任务适用后调用 `Skill`，才把对应版本正文加入本轮上下文，并可在激活后用 Read/Glob/Grep 读同技能的说明、模板与示例文件，用 Bash 执行只读配套脚本；不会自动运行技能，下一轮重新判断。正文是模型遵循的内容，不是强制工具拦截规则。**记忆库**则在新建会话时绑定，把该库条目注入系统提示（v2.5 仍是提示文本，不挂载到沙箱文件系统）。
- 保存后版本号增加，版本历史中保留快照；并发更新带 version 预期不一致时返回 409，避免覆盖别人的改法。

> 想要“每次任务都一样好”的团队，先把交付物/步骤/禁止项写进提示词或带固定版本的技能，再用固定模板与模型；提示词不是代码执行沙箱，模型仍可能不采纳或扩写，所以关键产物要读文件或做事后验收。

## 5. 路径 C：新建会话、发任务、看执行

**新建会话**向导（/sessions 顶部“新建会话”或 ?new=1）：

1. 选 Agent。可看每个的模型和简介。
2. 取会话标题（留空用默认）、选环境（通用开发/轻量分析，取决于已建环境）、可选记忆库。
3. 可开“限制本次会话的开销”并填 credits。**预算是软上限**：Runner 在下一步调用前比较 credits，一整次模型调用仍可能把总额推到上限之上；它不能替代财务硬封顶。
4. 点“创建并开始”进入详情页；新会话此时 idle，输入区可发第一条消息。

### 运行中的界面

- **状态**：idle（空闲）、running（执行中）、rescheduling（失败后短暂自动重试）；terminated 为终态视角。归档看 archived_at 字段，不是 status。
- **流式内容**：聊天区先显示思考中的占位与增量文本（仅公开的 agent.message/agent.thinking 事件）；工具调用显示成可展开的卡：工具名、参数、结果或错误。
- **任务切换**：活跃 turn 时再发 user.message 默认被拒（409 conflict_error）。请先等结束或点“停止本轮”；它回 202 cancelling 并在约 1 秒内中止工具、产生 cancelled 停止原因（实测 ≈0.5 秒）。
- **停止后**：已经产生的片段保留，未开始的下一步不再调用模型。上下文仍可用于下一轮；可继续发新消息。
- **自动重试**：模型返回可重试错误时 runner 最多再试 2 次，期间显示 rescheduling；不重发用户消息，不重放已产生片段；重试耗尽后记录 session.error。
- **用量**：右侧显示总计、各类 credits、预算进度与“查看用量明细”。total_credits 是快照权威，不要拿单次 span 的 credits 简单求和当账单。
- **结束原因**：end_turn、max_tokens、max_turns、cancelled、error、retries_exhausted、budget_reached。内建最大步数和预算都是明确边界。

### 历史、归档、删除

- 事件历史来自分页接口，页面刷新后恢复；实时流连接不带 Last-Event-ID 时不回放历史，断线后用已读游标补齐。
- 仅 idle 会话可归档；归档后默认列表不显示，要 include_archived。归档后取消/删除按代码规则处理，不把它当恢复按钮。
- 删除 idle 且未归档的会话是软删：从 API 列表消失，事件账本与证据仍保留供审计；活跃时请先停止。

## 6. 文件工作区

每个 Session 有独立的容器工作区 `/data`（named volume；v2.5.0 起 `/workspace` 是到 `/data` 的符号链接），**Bash 与 Read/Write/Edit/Glob/Grep 六类工具都在容器内读写它**。宿主 `data/workspaces/<session_id>/` 是持久投影：宿主 Runtime 监督器在 turn 开始前把宿主投影同步进容器 `/data`，结束后再从容器卷同步回宿主；中途工具运行中 Files API 看到的仍是宿主投影，并非与容器实时共享。页面入口在会话右侧“打开文件工作区”；这里编辑的是宿主投影，会在下一 turn 开始同步进容器。

- 文件页按会话显示；可以筛选路径、点选文件、在编辑器里修改并保存（“未保存”提示会消失）、新建文本文件、删除文件。
- 宿主 Files API 路径只接受原宿主工作区（`data/workspaces/<sid>`）内相对路径，越界或符号链接被拒；容器工具以逻辑 `/data` 为根（也兼容 `/workspace` 别名及相对路径）。二进制与超大预览只读以免损坏；目录与文本类型有标记。
- 文件由容器工具写入，宿主投影的权限会被同步层放宽（目录 0777、普通文件 0666，保留可执行位），以便容器工具（uid1000）与 next turn 的卷读写；这是可信单机的取舍，**不是运行不可信公网代码的强隔离**。v2.5 的根文件系统可写以装 Environment 包，但临时安装物不保证持久。长命令被取消或服务崩溃时，最近片段可能尚未投影；下一 turn 的恢复从最近同步的宿主投影继续。
- 打开文件页时若 ?session 缺失，会自动选一个可用会话；要切看另外的会话用页内选择器。

## 7. 可观测：出了问题先看这里

打开 **系统可观测**：

1. 选 15 分钟 / 1 小时 / 6 小时 / 24 小时窗口（页面每 10 秒自动刷新，可关/开）。
2. 顶部总览读请求数、5xx 率、P95 延迟、错误数；下方流量趋势按桶显示 ok/warn/error，红色仅代表 5xx。
3. 运行态卡看 Session 状态、排队 turn、24 小时用量与 Webhook 投递；**24h 用量是独立固定窗口**，不随顶部所选窗口变化。
4. “请求日志”支持按 request_id、路由/路径、错误类型/代码、method、状态类筛选；点一条看关联 ID、归属工作区、耗时、字节、是否 aborted 等元数据。日志不存 query、body、cookie、token 或 IP。
5. 遇到错误先复制响应头 x-request-id 或错误信封的 request_id，再到日志里搜；同一 ID 也在错误 JSON 中。无 Last-Event-ID 只推新事件，日志列表也没收录的匿名失败不算租户视图数据（边界见架构页）。

指标的口径、保留和截断限制在 [architecture/observability.md](../architecture/observability.md)；线上探针与告警不在本版内，只提供 /api/health/live 与 /ready 和界面。

## 8. 自动运行、Webhook 与 API

- **部署**：/deployments 用已有 Agent + prompt + 环境建立可重复任务，可启用定时（分钟间隔）并手动“立即运行”。每次运行生成一个新 Session；同一部署正在运行时再次触发会 409。停止/编辑/删除会影响后续，不会撤销已经开始的会话。
- **Webhook**：新建时选名称、URL、事件集合（20 种业务事件，默认 session.status_idled），创建后显示 secret。签名与验签、重试 5–10 秒 →10–20 秒（最多 3 次）、3xx 不跟随且自动暂停、DNS pin 防 SSRF。页面显示最近成功/失败与逐次投递历史。支持编辑 URL/事件/启停/删除；删除后保留审计；没有手工重放或限速。详见[Webhook 投递](../architecture/webhooks.md)。
- **API Key**：/api-keys 新建后 token 只显示一次；数据库只存 SHA-256。可以撤销；用 Authorization: Bearer 或 x-api-key 访问 Cloud Socket 接口。不要把它贴进公开渠道。
- **API 参考**：/api-reference 内置 curl 与路由清单；完整定义见 [reference/api.md](../reference/api.md)。Cookie 会话与 Key 同一租户边界；写请求须同源 Origin。

## 9. 键盘、小屏幕与可访问性

- 所有弹窗支持 Escape 关闭与焦点语义；键盘可到达主要控件。≤1200px 导航变为抽屉，菜单按钮有 aria-expanded、aria-controls，Esc/点击遮罩/点链接都关闭；≤760px 的页面和会话侧栏改上下排列，数据表横滚。
- 390 / 768 / 1024 / 1440 / 2048 做过走查；v1.0 的16 路由 axe 0 与 v2.2 /observability、webhook 页面/历史 Modal 扫描记录在 [evidence](../verification/evidence-gallery.md)。这不等同完整 WCAG 认证：color-contrast 仍有部分“incomplete”项，仍需人工判读。
- prefers-reduced-motion 会把动画降到近 0；图标按钮有 aria-label（比如开关“启用 <名称>”）。如你用读屏发现问题，请保留页面和操作步骤报告。

## 10. 本版本不要误用的四件事

1. 预算不是硬额度（见第 5 节），credits 是模型 list cost 台账，不含 runtime 计费，不是可结算账单。
2. 沙箱是每会话独立 Docker 容器，不是 gVisor/microVM；可信 Runtime 在容器内以受限 root 运行（v2.5 可写根用于装包）、工具降 uid1000、setup/startup 与常驻服务用 uid1001，但共享宿主内核与 Docker daemon。默认 bridge 网络，工具环境清除宿主/provider/Gateway 凭证但工具子进程仍可联网；`network=disabled` 当前无法访问宿主 Model Gateway。只适合可信单机/团队。

### 环境页面（v2.5.0）

1. 到“环境”点新建或编辑：除名称、镜像、CPU、内存、超时、联网外，可填写 APT / Pip / NPM 包（每行或逗号分隔）与 `setup_script`、`startup_script` 两段多行脚本。保存后卡片标出安装包数量、Setup/Startup 是否已配置；配置由控制面保存，不改写已有会话的镜像/资源字段。
2. 每新容器第一次活跃 turn：宿主先同步投影到 `/data`，再由可信控制流程以 root 安装指定包（apt/pip/npm），随后以 uid1001、cwd `/data` 执行 setup。setup 成功写本次容器临时标记并停掉它启动的前台/后台残留；再次同容器发消息不再装包或跑 setup。失败会写 `session.error`（`environment_setup_failed_error`，带退出码或超时及输出尾部），本轮阻断、不调用模型。
3. 每次**新容器启动**都先记 started 再执行 startup（uid1001，cwd `/data`）。成功时其 nohup 后台服务保留，供本轮工具/后续轮使用；失败只记 `environment_startup_failed_error` 并给后续系统提示，不阻断本轮模型（本次启动不重试）。容器被删除/重建后 tmpfs 标记丢失，会重新执行包安装/setup/startup，named volume `/data` 中的持久文件仍在。
4. 当前 `config.type` 只支持 `cloud`；`self_hosted`、非空 cargo/gem/go 或格式错误返回 400 `invalid_environment_config`，不落库。包名有字符白名单与长度/数量限制，脚本文本 ≤64 KiB。真实两轮同容器与删容器重建第三轮验收见[验收报告](../verification/acceptance-report.md)及 [v2.5 原始证据](../evidence/v2.5.0-real-environment-lifecycle.json)。
3. Webhook 是 at-least-once，同一 Webhook-Id 可能重投；接收端必须按 ID 幂等并验签；没有手动重放。
4. 没有团队成员邀请/RBAC/SSO、密码找回/2FA、多节点高可用、OTel/Prometheus 接入。完整清单与排序见[边界与路线](../history/roadmap-and-limits.md)。

---

或许你想读：[核心概念](./concepts.md) · [API 参考](../reference/api.md) · [配置参考](../reference/configuration.md) · [运行手册](../operations/runbook.md) · [文档中心](../README.md)
### 创建、发布与复用一个技能

- 进入 **技能**，点右上「新建技能」。在线编写时填写展示标题（中文即可）、小写 ASCII 识别名（如 `release-notes`，创建后不可改名）、适用描述与正文；也可上传包含顶级技能目录的 ZIP 或裸文件树。顶级目录名须与 `SKILL.md` frontmatter 的 `name` 一致，正文流程、禁止项、输出格式放在正文里。
- 创建后卡片显示最新版本、不可变快照标记与启用状态。点「新版本」修改正文并保存，会追加一个独立版本，旧版本不被覆盖；点「版本」打开历史，可核对每个版本的正文长度、摘要、时间并下载原始 ZIP，或明确删除一个版本。**发布最新版不等于改旧绑定**：每轮开始的“最新”解析与 Agent 固定版本是两种语义。
- 卡片底部开关可停用/重新启用技能，停用后不会进入任何新 turn 的可用列表。删除需明确确认，会永久失去内容；建议先下载。删除最新版时壳保留并退回可用旧版；全部删掉时成为没有正文的空壳，直到重新发版。
- 在 **智能体 → 编辑** 勾选要用的技能后保存，生成新的 Agent 版本。控制台目前按最新可用版本绑定；API 还支持固定某个版本号，避免后续发布影响该 Agent。已运行中的 turn 不热换技能，新版本只影响之后开始的 turn；v2.4 的实际请求、脚本与文件执行见 [ADR-0017](../decisions/0017-sandbox-centered-runtime.md) 与[真实运行证据](../evidence/v2.4.0-real-sandbox-runtime.json)，v2.3 仅正文/按需激活的真实记录保留在 [ADR-0016](../decisions/0016-versioned-skills.md)。
