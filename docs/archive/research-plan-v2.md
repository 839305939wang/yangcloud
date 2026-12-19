> **历史归档 · 调研与实施计划 v2（2026-12-19）**
> 这是开发前拟定的计划与范围基线，不是当前功能/验收事实。今天交付了什么、还缺什么，以下方 [当前文档入口](../README.md) 与 [验收报告](../verification/acceptance-report.md) 为准。

# Qoder Cloud Agents 1:1 复刻：调研与实施计划

> 日期：2026-12-19 · 版本：v2（按你的 5 项决定 + 用户手册补查修订）
> 对标：Qoder Cloud Agents CN（https://qoder.cn/cloud/agents）
> 调研依据：登录态控制台实测 + [docs.qoder.cn/cloud-agents](https://docs.qoder.cn/cloud-agents/overview) 全量 320 篇文档（本地快照 `docs-qoder-cloud-agents/`）+ [Cloud Agents Cookbook](https://qoder.cn/cloud/cookbook)（本地 `cookbook-qoder/`，中文 9 篇、英文 9 篇；仓库 github.com/QoderAI/cloud-agents-cookbook）
> 已拍板：完全路径兼容 · v1 不含 Forward / 企业空间 / 扩展 · 2 人 · 多租户 SaaS · 同意 Docker+gVisor 与体验额度采样
> 技术基线：沿用 2026-12-12 已确认决策

> **v2 先读**：这是 2 人、只做 Managed Mode 的重排，不再是 v1 的「5–6 人 24 周」方案。v1 的范围 = **Managed P0 + P1**；目标 **38 周、上限 42 周**，P0 可先交付（W24 Gate）。本次补查最影响契约的三条是：**新 SSE 连接不回放历史**、**`usage.total_credits` 是快照且 span 之和不等于它**、**Cookbook 的域名与官方 CN 网关不同**；已写进验收与风险（§1.10、§2、§7）。

---

## 0. 摘要（先看这一页）

| 项 | 结论 |
|---|---|
| 对标 | Qoder Cloud Agents CN：把 Agent 配置、执行环境、会话、事件流、工具、技能、记忆、密钥、部署、Webhook 做成一套可被 API 与控制台驱动的托管 Agent 服务 |
| 1:1 的定义 | **对外契约等价**：API 路径/字段/错误码、Session 与 Event 状态机、控制台信息架构和主流程、Credits 计量规则。**内部架构独立实现**；不照抄品牌、文案、视觉，不复刻未公开的内部实现 |
| v1 范围（已拍板） | **只做 Managed Mode 的 P0 + P1**。**不做** Forward Mode、企业空间/业务空间/SA/SAT 治理、扩展；QCA Realtime 也不做。多租户 SaaS 是我们的**平台级**租户隔离，不等同于 Qoder 的「企业空间」（§1.7） |
| 工期（2 人） | **目标 38 周，上限 42 周**：M0 4 周 → M1 10 周 → M2 10 周 → **W24 Gate P0 Beta** → M3 9 周 → 加固 5 周；W39–42 为缓冲。前提：2 名全职工程师、无可并行加人；W24 后按实测重估 P1 |
| 技术栈 | Node/TypeScript 控制面；`@earendil-works/pi-agent-core` + `pi-ai`；PostgreSQL + pgvector；S3/MinIO；Redis Streams + SSE；Docker/gVisor；OpenAI 兼容自研模型网关，首发 DeepSeek |
| 立即行动 | 先用 4 周做 M0「契约基线」：OpenAPI + parity 清单 + 黄金场景 + 两条技术 spike + 1–2 条真实 Session 采样，再进入开发 |

**三个关键判断**

1. **难的不是页面，而是契约细节。** Qoder 的差异点在 Session 状态机、事件词汇表、重试语义、Thread / Outcome 编排、Credits 计量。只抄控制台首页不算 1:1；每一层都要有可自动重放的验收用例。
2. **2 人不能沿用 24 周排期。** 旧「全托管 Agent 平台」8–12 周只对应 M0–M2 的「核心可用」，不等于 1:1。按 2 名全职工程师，v1 目标 38 周、上限 42 周：W24 才过 P0 Gate，W38 才做完整 Managed P0+P1。若只剩 24 周，至多承诺 M1 闭环 + 部分 M2，不要承诺完整 P0。
3. **Forward Mode 是另一套产品面**（Templates / Identities / Schedules / Channels，路径 `/api/v1/forward/*`），不是 Managed 的高级鉴权。你已拍板 v1 不做；Cookbook 新增的 QCA Realtime 也不做。全部进 backlog，不占 v1 通过率。

---

## 1. 调研：要复刻的对象是什么

### 1.1 一句话与事实清单

Qoder Cloud Agents 是「在完全托管的云沙箱里运行 AI Agent」的平台：先定义可复用的 Agent 配置模板，再为 Session 选一个 Environment，启动 Session 后发 `user.message`，通过事件流看 Agent 思考、调工具、改文件、交付产物。

| 维度 | 调研所得 |
|---|---|
| 两种 API 模式 | **Managed Mode**（`/api/v1/cloud/*`，原子资源）与 **Forward Mode**（`/api/v1/forward/*`，企业→模板→身份→会话三层配置）。两套资源接口相互独立 |
| 控制台导航 | 顶部：Managed Agents / 体验版 / 空间切换 / 个人访问令牌 / 评测 / 可观测。左栏：智能体、会话、部署；资源：环境、文件、技能、密钥、记忆、配置、Webhook、扩展 |
| 空状态（登录后实测） | 智能体列表为空（「还没有 Agent / 创建智能体 / 查看文档」）；会话空状态「还没有会话…创建会话运行智能体并查看执行过程」；记忆页分「记忆存储 / Dreaming」两个 tab |
| 扩展（/cloud/extensions） | IM 渠道（Alpha）、Agentic Storage（Beta）、AppHub 连接器凭证、OpenTelemetry Trace 导出（Beta，OTLP/HTTP GenAI Trace）、Session 调度（Alpha，主控协同多个子会话）、触发器（Alpha，鉴权 HTTPS 入站）。都是构建在公开 API 之上的扩展 |
| 接入约束 | 请求体 ≤ 4MB；Bearer PAT 或 SAT（Managed 也支持 SA Key）；游标分页 `first_id / last_id / has_more / after_id / before_id`；部分能力需 `x-qoder-beta` 头（如 browser-use、search、oss-bucket） |
| 数据驻留 | 文档写明中国大陆；沙箱临时磁盘销毁清除；Vault 密文只写不回显；按空间隔离资源 |

### 1.2 对象模型

| 对象 | 是什么 / 关键事实 |
|---|---|
| **Agent** | 可复用的配置模板：模型、system prompt、工具集、MCP、技能等。版本化，可查询版本列表、搜索、归档；更新会产生新版本，Session 绑定当时快照 |
| **Environment** | Session 的容器环境模板：`cloud` 或 `self_hosted`，apt/pip/npm 依赖，`setup_script`（≤64KB，一次）与 `startup_script`（每次启动，含恢复），可选挂自有 OSS bucket。每个 Session 基于它建独立实例 |
| **Session** | 一次任务执行实例；把 Agent 快照、Environment、资源与可选 Vault 凭证绑在一起。状态 `idle / running / rescheduling / terminated`，归档用 `archived_at` 表达 |
| **Event** | 输入与输出统一为事件：`user.message`、`agent.message`、`agent.thinking`、`agent.tool_use`、`agent.tool_result`、`session.status_*`… `id` 前缀 `evt_`；支持列表与流式读取 |
| **Thread** | Session 内的执行线程，`id` 前缀 `sthr_`；主线程之外还有子 Agent 的线程，可列出/读取/流式/归档 |
| **Outcome** | 用 `user.define_outcome` 设定 description + rubric（markdown 验收标准），独立评估线程按 rubric 迭代，结果 `satisfied / failed / max_iterations_reached / interrupted` |
| **File / Resource** | 文件上传与关联（`file_` 前缀）；Session resources 含 GitHub 仓库挂载等 |
| **Skill** | 技能及其版本，版本内容可下载、可挂载给 Agent |
| **Vault** | 凭证仓库（vault → credential），如 `static_bearer`、`mcp_oauth`；密文永不回显 |
| **Memory Store** | `memstore_` → 路径 `mem_` → 每次变更产生 `memver_` 版本；支持 redact |
| **Dream** | 把一个输入 Memory Store 克隆成输出并建内部 Dreaming Session 整理；结果返回新 store id |
| **Deployment** | `dep_`，cron 或手动触发，绑定 environment 与初始事件；可 pause/unpause/run/archive，运行记录 `drun_` |
| **Webhook** | HTTPS 443 POST，订阅事件（如 `session.status_idled`），创建时一次性返回 signing_secret，raw body 验签 |
| **Work** | self-hosted Environment 的工作队列：poll / ack / heartbeat / update-metadata / stop / get / list / stats，租约语义 |
| **Batch / Schedule / Template / Identity / Channel** | Batch 属 Managed v1 的 P1；Schedule、Template、Identity、Channel 属 Forward Mode，v1 `non_goal` |
| **Models** | 模型目录接口，供 Agent 选择模型 |

### 1.3 双模式：共享领域服务，两套公开资源模型

| | Managed Mode | Forward Mode |
|---|---|---|
| 路径 | `/api/v1/cloud/*` | `/api/v1/forward/*` |
| 使用者 | 直接建设和调度 Agent 的开发者 | 面向终端用户/客户、按身份复用配置的企业 |
| 主要资源 | Agents、Environments、Sessions、Events、Files、Vaults、Skills、Memory Stores、Deployments、Dreams、Work、Webhooks、Models、Threads 等 | Templates、Identities、Identity Configs、Schedules、Channels、Sessions、Environments、Skills、Vaults、Credentials、Files 等 |
| 特征 | 原子、显式 | 模板—身份—会话三层；内建 IM 渠道、定时、终端用户身份 |

实现时**共享底层领域服务，但保留两套公开 schema 与路由**；不要用一套 schema 糊两层。第一版不承诺 Forward。

### 1.4 必须 1:1 的运行时语义（硬骨头）

#### Session 状态机

| 状态 | 含义 | 允许去向 |
|---|---|---|
| `idle` | 空闲，可发消息 | `running`、`terminated` |
| `running` | 正在处理 turn | `idle`、`rescheduling`、`terminated` |
| `rescheduling` | 模型请求遇到可恢复错误，服务端自动重试，当前 turn 未结束 | `running`、`idle`、`terminated` |
| `terminated` | 已终止（终态） | — |

- **归档不是 status**：用非空 `archived_at` 表示；仍可读，但拒绝新事件。
- **cancel 响应里的 `canceling` 不是持久状态**：对 `running` / `rescheduling` 返回 202，响应体固定 `status: "canceling"`；turn 中止后回 `idle`，Session 可继续用。对 `idle` 是幂等 no-op，200。
- **并发规则**：默认 `reject` 模式下，当前 turn 未结束时再发 `user.message` 返回 **409**（另有 beta 的「运行中插话」）。
- **自动重试**：`rescheduling` 仍属当前 turn；客户端不需要重发 `user.message`。**模型已产生响应片段后发生错误，不会自动重放该请求**，避免重复输出或工具调用。

#### Event 与 Thread

- 公开事件类型（部分）：`user.message`、`user.interrupt`、`user.tool_confirmation`、`user.custom_tool_result`、`user.define_outcome`、`agent.message`、`agent.thinking`、`agent.tool_use`、`agent.tool_result`、`agent.mcp_tool_use`、`agent.mcp_tool_result`、`agent.custom_tool_use`、`agent.artifact_delivered`、`agent.thread_context_compacted`、`agent.thread_message_received/sent`、`session.status_idle/running/rescheduled/terminated`、`session.thread_created`、`session.thread_status_*`、`session.usage`、`session.error`、`session.updated`、`session.deleted`、`span.model_request_start/end`、`span.outcome_evaluation_start/ongoing/end` 等。
- 事件 id 前缀 `evt_`；Thread id 前缀 `sthr_`。存在 Session 级与 Thread 级的事件列表/流式接口。
- **2026-08-24 起 SSE 初始行为**：未带 `Last-Event-ID` 的新建连只在流末尾等待，**不回放历史**；历史必须走 `List Events` 分页。`Last-Event-ID` 断线续传从该事件之后补；客户端按 event id 幂等。要收齐某操作的全部实时事件，必须**先确认 SSE 已连通，再触发操作**。
- 事件优先级：**先持久化，再推送**。游标是服务端 event id（`evt_`），不是自造 seq。

#### Tools / 权限

- 内置 toolset type：`agent_toolset_20260401`，通过 `enabled_tools` 选内置工具：Bash、Read、Write、Edit、Glob、Grep 等（另有浏览器等 beta 工具）。`enabled_tools` 非空 = 白名单；省略或空数组 = 全部暴露；整个 `tools` 省略或 `[]` = 未配置 tools。
- 另有 **MCP server** 连接，以及 **client-side custom tools**（`{type: "custom"}`，客户端执行后回传 `user.custom_tool_result` 恢复 turn）。
- 权限策略：内置/MCP 工具经 policy 得到 `evaluated_permission: allow | ask | deny`；`ask` 会暂停 turn，等待 `user.tool_confirmation`。自定义 tool 不支持 permission_policy。
- `user.interrupt` 中断；artifact 交付事件 `agent.artifact_delivered`；上下文压缩 `agent.thread_context_compacted`。

#### Outcome

发 `user.define_outcome`（description + rubric），系统开独立评估线程评估；需要修改时自动反馈给 Agent 修订；同 Session 同时只能有一个活跃 outcome；最终状态 `satisfied / failed / max_iterations_reached / interrupted`。

#### Multiagent

Creator Session 的 Agent 是 Coordinator；配置的 Child Agent 可被委派，各自在独立 Session Thread 中运行，可独立 model / system prompt / tools / MCP / Skill；Advisor 只给意见、不执行工具，每次独立临时 Thread。

### 1.5 其他资源面的关键点（P0/P1 逐项实现）

- **Files / Resources**：上传文件并挂到 Session；Session resources 支持 GitHub 仓库挂载；新增/列表/获取/更新/删除 resource。
- **Skills**：skill + versions，按版本挂载与下载内容。
- **Vaults**：vault → credential，`auth.type` 为 `static_bearer` 或 `mcp_oauth`；密文永不回显。
- **Memory Stores**：按路径读写；每次变更生成版本；提供 redact 接口。
- **Dreams**：克隆输入 store 为输出，内部 Dreaming Session 整理，返回新 store id。
- **Deployments**：`environment_id` + 初始事件，cron 或手动；pause/unpause/run/archive；run 记录 `drun_`。
- **Webhooks**：创建时返回一次 signing_secret；raw body 验签；订阅若干 Session 事件。
- **Work（self_hosted）**：poll / ack / heartbeat / update-metadata / stop / get / list / stats，租约语义。
- **Environment 存储**：Beta 的 OSS bucket 挂载到 `/mnt/buckets/<name>`。

### 1.6 认证、分页、错误、Beta

- Bearer PAT（个人）/ SA Key / SAT（服务账号令牌）；Managed 也支持 SA Key。
- 游标分页：`first_id`、`last_id`、`has_more`、`after_id`、`before_id`。
- 请求体 4MB 上限；beta 能力要带 `x-qoder-beta` 头。
- 具体错误码、错误 envelope、scope 名称在 M0 从 `api-errors.md`、`api-authentication.md` 等逐条提取为 schema 与契约用例，**不凭记忆实现**。

### 1.7 多租户、数据与安全

- **个人空间**（个人所有，PAT 认证，Credits 预付费）与**企业空间**（每组织唯一，管理员/配置管理员可见，Service Account 认证，后付费）并存，数据隔离，**不自动迁移**。
- 企业空间下可有多个**业务空间（Workspace）**：每个空间绑定一个 SA（一对一），未绑定只读，可归档；按空间隔离 Agent/Environment/Session/Files/Memory/Vaults。
- 数据驻留中国大陆；沙箱临时磁盘销毁后清除；Vault 密文只写不回显；沙箱内代码拥有容器完整权限（安全靠沙箱隔离，不靠容器内权限约束）。
- **本项目 v1 的取舍**：你选了「多租户」——交付**平台级多租户 SaaS**（每租户独立数据命名空间，所有表 `tenant_id`，从迁移 1 起强制；中国区），**不是** Qoder 的「企业空间」功能：不做组织、管理员层级、SA/SAT、企业后付费。v1 只做 PAT + 单 owner 租户合同；单租户私有化后置。不要把「多租户 SaaS」误读成要把 §1.7 前两条的企业空间也照建。

### 1.8 计费（Credits）

- 两类主要消耗：模型调用按 token 折算；**沙箱按 Session 活跃 running 秒数**计（pause / idle / terminated 不计）。
- 按秒计量、按小时结算；模型调用失败不扣该次 credits。
- 典型问答 1–3、文案 10–15、复杂任务 20–50 Credits；存储当前限时免费。
- 个人空间：Credits 预付费；企业空间：Service Account 按量后付费，可设 Credits 上限（v1 不做该企业空间合同）。
- **用户手册实测补充（v2，更正旧验收）**：Cookbook 本轮事件流只有一条 `span.model_request_end`，`model_usage.credits` 为 4.05（向下取整、最多 2 位小数，数据不可用时省略）；随后 `GET session` 的 `usage.total_credits` 为 4.63。Cookbook 明确说 **span 事件不一定覆盖全部计费调用，对账以 `total_credits` 为准**；且 `total_credits` 是**快照不是增量**，重复查询用新值覆盖，不要累加。因此禁止再写「span 之和 == total、误差 0」这一验收。

### 1.9 调研盲区（必须诚实说明）

以上来自文档与控制台空状态，**尚未实际创建/运行过 Qoder Session**。实际限流阈值、沙箱冷启动时延、最大并发、流式事件的真实时序、控制台内部的评测/可观测页面仍未知。你已同意用体验额度采样 1–2 条真实 Session：M0 做一次基线采样（记录逐事件到达时间、`usage.total_credits` 快照、错误响应，不公开凭据）；其余以文档为准，在 parity 标 `doc_verified` / `doc_only`。采样失败不阻塞 M0。

### 1.10 「用户手册」补查结果（v2 新增）

- 官方没有一份标题为《用户手册》的单页（docs 的 `llms.txt` 与 sitemap 均无 manual/handbook 入口）。用户实际照着做的是 **[快速入门](https://docs.qoder.cn/cloud-agents/quickstart) + [API 概览](https://docs.qoder.cn/cloud-agents/api-overview) + [Cloud Agents Cookbook](https://qoder.cn/cloud/cookbook)**。旧阿里云帮助中心 [使用指引](https://help.aliyun.com/zh/lingma/user-guide-1) 仍可访问，但该站自己提示可能不反映最新功能、请访问 docs.qoder.cn，**只作旁证**。
- Cookbook 是官方仓库 [QoderAI/cloud-agents-cookbook](https://github.com/QoderAI/cloud-agents-cookbook) 的 `main` 快照，本地 `cookbook-qoder/content/zh-CN` 与 `en-US` 各 9 篇。内容覆盖：Managed Mode 首次对话、LiteLLM/OpenAI 兼容、DSH 云端插件、QCA Realtime、Browser 只读、自托管 runtime、external harness、Batch SDK 迁移、showcase。**它是用户手册，不是 API 参考；优先级：docs.qoder.cn API 参考 > console 实际行为 > Cookbook 示例。**
- **SSE 初始连接**：docs 公告（2026-08-10 发布，2026-08-24 00:00 UTC+8 生效），无 `Last-Event-ID` 的新连接不回放历史，只推建连后新事件；建连前已有 4 条、建连后 4 条时，只会收到后 4 条。历史走 List Events；断线携带 Last-Event-ID 从该事件之后续。
- **计费**：4.05 的单条 span 对应 `usage.total_credits` 4.63；span 不全，`total_credits` 快照为对账权威（不累加、用新值覆盖）。另：credits 事件字段可省略，所有决策必须允许「暂无数据」。
- **域名**：Cookbook 的 Managed quickstart 写 `https://api.qoder.com/api/v1/cloud`；CN 以 docs 的 `https://api.qoder.com.cn/api/v1/cloud` 为准。SDK / 文档的 base URL 必须可配置，不在代码写死；域名差异进 `doc_conflicts.md`。
- **限流**：docs 写明只有 Metadata Search 有应用层默认 **10 个 CAS 在途请求**；其他 API 当前无应用层限流。gateway 429/503 建议退避 1s→2s→4s、最多 3 次；不能把「目前无限流」当容量承诺。
- **v1 不吸收**：QCA Realtime（WebSocket 音频）、DSH 云端插件、LiteLLM/OpenAI ChatCompletions 兼容入口、external harness 是 Cookbook 新暴露的集成分支，依赖 Forward/兼容网关；全部 `non_goal`。只吸收它们对 Managed 契约有影响的证据（SDK 用法、SSE/usage 口径）。

---

## 2. 1:1 的验收口径

### 2.1 六层等价

| 层 | 等价要求 | 怎么验 |
|---|---|---|
| L1 API 契约 | 路径、方法、请求/响应字段、错误 envelope、状态码、分页、ID 前缀、Beta 头 | OpenAPI 契约测试 + 文档示例回放（文档里有 429 个 curl 示例可灌入 golden fixtures） |
| L2 状态机 | Session 状态迁移、cancel 200/202、409、`rescheduling` 不重放、归档/终止终态、单活跃 outcome | 模型驱动测试（property-based）+ 并发场景脚本 |
| L3 Event / SSE | 事件类型、顺序、去重；**无 Last-Event-ID 的新连接不回放历史**；Last-Event-ID 从其后续传；Thread / Outcome 事件齐全 | 录制事件 golden；随机断连带 Last-Event-ID 重放对比；专项反例：建连前事件不出现在新 SSE、但 List Events 可取 |
| L4 控制台 | 信息架构、主流程可完成（智能体→环境→会话→看流→取消→部署） | Playwright 端到端 + 手工走查清单；**不要求像素级** |
| L5 计量 | token、running 秒、Credits 扣减、失败不扣、pause 不计；`usage.total_credits` 快照为对账权威 | 账本对账：以 Session `usage.total_credits` 新值逐次比对；**不假设 span 之和 == total**；ledger 幂等、可回放；记录实测/文档口径 |
| L6 运行质量 | 幂等、崩溃恢复、注入隔离、队列积压、容量 | 混沌测试、压测、安全测试、7 天 soak |

### 2.2 明确的「不做」

- 不照抄品牌、Logo、文案、视觉和营销页面；不做 qoder.cn 原站伪装。我们用自己的域名与产品名，路径保持兼容即可。
- 不复刻内部架构、数据库、prompt；也不「bug-for-bug」复制文档未写的缺陷。
- 不先做未公开的内部后台能力与合作伙伴运营后台。
- 「功能差不多」不算通过：未实现的端点、字段需在 parity 报告里显式标 `not_implemented` / `unknown`。

### 2.3 建议的通过线（v1 GA）

- **P0：契约测试 100% 通过**，所有 P0 用户流程端到端通过；
- **P1：≥ 95%** 的文档化字段/路径通过，剩余有登记的和预期日期；
- **v1 之外（non_goal）**：Forward / 企业空间 / 扩展 / QCA Realtime 全部不计入通过率；v2 不再设 P2 档。
- 文档快照每次更新 → CI 自动生成 diff 报告（新端点、字段、事件类型）→ 自动建 gap 工单。
- 基准 = 2026-12-19 的 320 篇 docs 快照 + 同日的 Cookbook 中文 9 篇；冲突以 API docs 为准，记录在 `doc_conflicts.md`。

---

## 3. 范围与优先级

### 3.1 P0 — 核心闭环与原子资源（M1–M2，v1 必交）

目标：**一个开发者照 Qoder 快速入门文档，改掉 base URL 和 token 就能完整跑通**。交付后可以演示：建 Agent → 建 Environment → 建 Session → 发消息 → SSE 看思考/工具调用 → 取消/重连 → 查用量。

| 模块 | 必须包含 | 关键验收 |
|---|---|---|
| 接入层 | Bearer PAT、workspace 作用域、Models 列表、错误 envelope、cursor 分页、4MB 限制、请求 ID、OpenAPI | `api-errors` / `api-pagination` / `api-authentication` 示例逐条通过 |
| Agents | create / get / list / update / search / archive / versions / list versions | 改配置产生新版本；旧 Session 仍用旧快照复现 |
| Environments | create / get / list / update / search / archive；packages；`setup_script` / `startup_script`；cloud 实例 | 新建 Environment 能启动 Session；setup 只跑一次，startup 每次启动（含恢复）都跑 |
| Sessions & Events | create / get / list / search / update / delete / archive / cancel；send event、list、SSE stream；状态机；409；`rescheduling`；`user.interrupt` | SSE 断线重连不漏事件；cancel 200/202 与回 idle；同 Session 单活跃 turn |
| 内置工具 | `agent_toolset_20260401` + Bash / Read / Write / Edit / Glob / Grep 等（按文档清单） | 真任务：读仓库 → bash → 编辑 → 返回结果，事件齐全 |
| Files / Resources | 上传、下载、列表、删除；把文件挂到 Session；普通 resource 先做，GitHub 仓库挂载可放 P1 前段 | 上传文件在沙箱可见、能产出 artifact |
| Skills | skill / 版本 / 下载 / 挂载 | 换版本对新 Session 生效 |
| Vaults | vault + credential（`static_bearer` / `mcp_oauth`）、加密存储、永不回显 | API 响应和日志无明文；工具执行时可用 |
| Memory Stores | store / path / entry 读写；版本；redact | 每次变更产生版本；redact 有效 |
| Deployments | cron 或手动、pause/unpause/run/archive、run 记录 | 定时自动开 Session，run 可查 |
| Webhooks | endpoint CRUD / 启停 / 订阅；signing_secret 仅一次；raw body 验签；重试 | 事件触发能投递；伪造签名被拒 |
| Usage / Credits | usage 查询、credits 扣减、sandbox running 秒计量 | 以 `usage.total_credits` 快照对账（新值覆盖、不累加、不假设 span 之和）；idle / pause 不计；模型失败调用不扣 |
| Console（P0 页面） | 智能体、会话（流式聊天）、部署；环境、文件、技能、密钥、记忆、Webhook；个人访问令牌；空间切换 | 主流程完全走公开 API（dogfood），无后门接口 |

### 3.2 P1 — Agent 编排与开发体验（M3，v1 必交）

| 模块 | 必须包含 |
|---|---|
| 工具权限 | permission policy；`evaluated_permission` allow / ask / deny；`user.tool_confirmation` 恢复 |
| 自定义工具 | `{type: "custom"}` + 客户端执行 + `user.custom_tool_result` 往返 |
| MCP | MCP server 配置、凭据、`agent.mcp_tool_use` / `agent.mcp_tool_result` 事件 |
| Threads | Session Thread 列表/获取/归档；Thread 事件列表与流 |
| Multiagent | Coordinator / Child Agent / Advisor；独立 thread 与独立模型配置 |
| Outcome | `user.define_outcome`、评估线程、rubric、迭代修订、四种终态、只有一个活跃 outcome |
| 上下文压缩 | `agent.thread_context_compacted` 等事件；长会话上下文策略 |
| 其他 Managed 资源 | Batch、Dreams、self-hosted Work API（poll/ack/heartbeat/stop）、运行中插话（beta）、GitHub 仓库资源 |
| SDK / CLI | 从 OpenAPI 生成 TypeScript、Python SDK；最简 CLI + 示例 |
| Console（P1 页面） | 评测、可观测（至少事件追踪视图）；权限确认交互 |

### 3.3 明确不在 v1（已拍板；转 v2 backlog）

| 后置项 | 边界 |
|---|---|
| Forward Mode | `/api/v1/forward/*` 全部：Templates、Identities、Identity Configs、Forward Sessions/Environments/Skills/Vaults/Files/Credentials、Schedules、Channels、QR sessions、A2A |
| Qoder「企业空间」 | 企业组织层级、企业管理员、企业后付费、SA Key / SAT 交换与治理、企业级业务空间治理；**不等于**我们的多租户平台（§1.7、§3.5） |
| 扩展 | IM 渠道、Agentic Storage、AppHub 连接器凭证、OTel Trace 导出、Session 调度、触发器 |
| Cookbook 集成面 | QCA Realtime（WebSocket 音频）、DSH 云端模式插件、LiteLLM / OpenAI ChatCompletions 兼容入口、external harness |
| 其他 | 单租户私有化、支付 / 发票渠道、长尾 Beta、已废弃别名、营销页 |

### 3.4 优先级之外（P3 / backlog）

v1 外全部进 `backlog.md`（含上面的 Forward / 企业 / 扩展 / Beta）。不分配 v1 工时，也不影响 P0/P1 通过率。任何加回 v1 的请求都必须等量砍 P1 并重估日期。

### 3.5 依赖与 2 人分工

- **2 名全职工程师**（无专职 PM/QA/设计）：**A / Runtime & Platform** — pi-agent-core turn、Model Gateway、Tool Gateway、Sandbox Orchestrator、计量；**B / Control-plane & Console** — API、OpenAPI / 契约测试、DB、Console、CI、E2E。两人都写测试；每个 PR 交叉 review。
- **不并行写 P1 生产代码**：W24 P0 Gate 通过前，P1 只写 design note。M3 中 A 主攻 Thread / Outcome / Multiagent，B 主攻 permissions / custom tools / MCP / Console；要留下 usable runbook 与轮值，避免 bus factor。
- **平台多租户从第一个迁移就做**：所有表带 `tenant_id`，按 token / session 作用域强制过滤；跨 tenant 隔离是 P0 出口，不是后补。Qoder 的「企业空间」仍是 non_goal，两者不能混为一谈。
---

## 4. 目标架构（独立实现，对外同构）

```
              Console (Next.js) / SDK / CLI / Webhook / IM
                              │ HTTPS REST + SSE
                    ┌─────────▼──────────┐
                    │ API Gateway (TS)   │ PAT · scope · cursor · errors
                    └─────────┬──────────┘
                              │
   ┌──────────────────────────▼──────────────────────────────┐
   │ Control Plane — modular monolith (Node/TS)              │
   │ agents · environments · sessions · files · skills       │
   │ vaults · memory · deployments · webhooks · batches      │
   │ tenants/workspaces · models · credits · usage │
   └───────┬──────────────────────┬──────────────────────────┘
           │ outbox               │ work queue (leases)
           ▼                      ▼
   Event Streams            Session Orchestrator ── Turn Worker (pi-agent-core)
   (Redis Streams)                     │                 │        │
           │                           │                 │        └─ Model Gateway ─ LLM APIs
           ▼                           ▼                 ▼
      SSE Gateway                Tool Gateway ── Permission / Vault / Audit
           │                           │
           │                    Sandbox Orchestrator
           │                 Docker + gVisor · per-session sandbox
           │                 volumes · network policy · snapshots
           ▼
   Webhook delivery · Scheduler · Postgres(+pgvector) · S3/MinIO · Redis · OTel
```

### 4.1 设计原则

1. **契约先行**：以 OpenAPI 为单一事实源；控制器从 schema 校验，CI 跑文档示例的契约回放。
2. **事件日志是 Session 的真相**：状态变更与事件写入**同一事务**，commit 后才向外推送；内部每会话一个单调 `seq` 用于排序，对外游标仍是 `evt_` 事件 id（§1.4）。
3. **至少一次投递 + 幂等副作用**：worker 用带心跳的租约领 turn；崩溃后可重领，但工具/计费/事件都带幂等键，不重复扣费、不重复输出。
4. **沙箱不可信**：Worker 不把长期凭证放进沙箱；Tool Gateway 在调用时按需注入；配额、超时、出网策略、磁盘清理都归 Sandbox Orchestrator。
5. **单活跃 turn / Session**：同一 Session 的 turn 状态机只有一个写者；对竞态用行锁/版本号，冲突返回文档规定的 409。
6. **账本只追加**：用量事件 → append-only ledger → 汇总视图；任何金额都能回放到原始 usage 事件。
7. **模块化单体优先**：2 人只做一个模块化单体 + 独立的 Turn Worker / Scheduler / 沙箱编排进程，不做 20 个微服务；其余按领域拆 schema 与模块。

### 4.2 组成部分

| 组件 | 职责 |
|---|---|
| **API Gateway** | 路由、鉴权、scope、校验、分页、错误 envelope、SSE 连接管理；无业务逻辑 |
| **Control Plane 模块** | agents（含 versions）、environments、sessions、files、skills、vaults、memory、deployments、webhooks、usage、models |
| **Session Orchestrator + Turn Worker** | turn 租约与心跳、状态迁移、重试分类（→ rescheduling）、取消信号、context 组装、调用模型、执行工具循环、追加事件 |
| **Event Log / SSE Gateway** | `session_events(session_id, seq, type, payload)` 追加；提交后 fan-out；SSE 游标/重连补发；事件 schema 校验 |
| **Model Gateway** | 统一 OpenAI 兼容调用；流式；usage 抽取；重试与 fallback；provider key 管理；超时与配额 |
| **Tool Gateway + Sandbox Orchestrator** | 工具 RPC：Bash/Read/Write/Edit/Glob/Grep；沙箱按 Environment 创建；资源限额；网络策略；快照恢复；超时中止；清理 |
| **Scheduler** | Deployments / Batches 的定时与触发；至少一次、可重试 |
| **Webhook Worker** | HMAC 签名 raw body、重试退还、投递记录、启停 |
| **Billing** | usage_ledger（模型 token、running 秒、工具）、credit_accounts、余额、上限、小时结算；按幂等键去重 |
| **存储与可观测** | Postgres(+pgvector)、S3/MinIO、Redis；OTel trace + 指标 + 审计 |

### 4.3 数据模型（核心表）

```
tenancy    tenants, workspaces, users, memberships, api_tokens   # v1 平台多租户
# v1 不建：service_accounts, service_account_tokens, forward, schedules, channels
agents     agents, agent_versions
envs       environments, environment_revisions
runs       sessions, session_threads, session_events, session_resources,
           session_outcomes, session_usage
assets     files, skills, skill_versions, vaults, vault_credentials,
           memory_stores, memory_entries, memory_versions, dreams
automation deployments, deployment_runs, batches, batch_items,
           webhook_endpoints, webhook_deliveries
billing    usage_ledger, credit_accounts, credit_transactions
models     model_catalog
```

- 根资源都带 `tenant_id` + `workspace_id`；服务层按 token scope 强制过滤（不允许客户端传 tenant 越权），PostgreSQL RLS 作为防御纵深（可选）。v1 只做单 owner / PAT；不做 Qoder 企业空间的成员角色与后付费合同。
- `session_events`：`(session_id, seq)` 主键、按月分区、只追加；`id` 用 `evt_` 前缀的全局唯一 ID；Thread 事件带 thread id。
- `sessions`：`status` 有 check 约束；`archived_at`；`active_turn_id`；不存可复算的计数和 credits（读模型可缓存）。
- `usage_ledger`：`(source_type, source_id)` 做幂等唯一键，存 qty、unit、credits、occurred_at；仅追加。
- 配置用 JSONB + 对应 schema 版本；对外未知字段宽容处理，确保文档升级不炸。
- 时间为 UTC timezone-aware；游标分页按 (created_at, id) 稳定排序。

### 4.4 一次 `user.message` 的时序（实现纲领）

1. 客户端发事件；鉴权/校验；写入 `user.message`（`seq`）；`idle → running`；入 turn 队列。
2. Worker 取租约；按 Session 绑定的 Agent 快照组装上下文（system prompt、历史事件、Skills、Memory），经 Model Gateway 调模型。
3. 模型流式输出 → `agent.thinking` / `agent.message`；工具调用 → Tool Gateway → 权限判断（allow/deny/ask）→ 沙箱执行 → 写入 `agent.tool_use` / `agent.tool_result`，回到模型继续循环。
4. 记录 usage；结束时写 `session.status_idle`；订阅方通过 SSE 收到。可恢复的模型错误 → `rescheduling` → 自动重试（已产生片段则不再重放）。
5. `cancel` 置取消标志、中止 turn（必要时终止沙箱内命令），回 `idle`；Session 可复用。

---

## 5. 2 人版路线图与里程碑（38 周目标，42 周上限）

**前提**：2 名全职工程师；无专职 PM / QA / 设计。范围 = Managed Mode P0 + P1；不包含 Forward / 企业空间 / 扩展。这是重排估算，不是承诺：W10、W24 各重估一次，出口标准不能为排期让路。

| 里程碑 | 周 | 主题 | 出口标准（Exit Gate） |
|---|---|---|---|
| M0 契约基线 | W1–W4 | 文档快照、OpenAPI、parity、契约 harness、spike、采样 | 契约真源与 golden 可自动回放；2 条 spike 通过；P0 列表锁定 |
| M1 可运行闭环 | W5–W14 | 一个真任务从建 Session 到结束 | 真模型 + 真沙箱；SSE 重连；cancel / 409 / rescheduling；崩溃恢复 |
| M2 资源与计费 | W15–W24 | 原子面 P0 完整 | P0 契约 100%；账本与 `usage.total_credits` 对账；Webhook / Skills / Vault / Memory / Deployment；**W24 Gate P0 Beta** |
| M3 Agent 编排（P1） | W25–W33 | 权限、custom tools、MCP、Thread、Outcome、Multiagent | P1 端到端演示；P1 契约 ≥95% |
| M4 加固与 GA | W34–W38 | 压测、安全、文档、最终验收 | 2 人可运维；P0 100%、P1≥95%；go/no-go |
| 缓冲 | W39–W42 | 返工、采样复核、管理缓冲 | 未用完不挪用；超过 W42 必须缩范围，不暗削验收 |

### M0 · 契约基线（W1–W4）

交付：

- `parity.yaml`：每个文档化 Managed 端点一行（doc、method+path、tier、owner、状态、契约用例 ID）；非 v1 项标 `non_goal`，不进通过率；
- `openapi/qoder-managed-v0.yaml` + fixtures；`docs-snapshot` 固化 320 篇 docs 的 hash 与 Cookbook 快照；冲突台账 `doc_conflicts.md`；
- Monorepo：`apps/api`、`apps/console`、`apps/worker`、`packages/contract`、`packages/agent`、`packages/events`、`infra/`；CI；
- 本地 compose：Postgres + Redis + MinIO；迁移；`evt_` ID、错误 envelope、cursor 分页；
- ADR：状态机所有权、事件 seq 与 SSE 游标、重试分类、租约、Credits 计量、**多租户边界**；
- 2 条 spike：A) pi-agent-core + 真 DeepSeek 完成带工具调用 turn；B) gVisor 启停、文件、bash、超时、清理；
- 基线采样用体验额度跑 1–2 条真实 Qoder Session（已获同意）：**先建 SSE 再发消息**；记录事件时序、`usage.total_credits` 快照、错误响应，不公开凭据；
- 三条必须写测试的契约：新 SSE 无 Last-Event-ID **不回放历史**；`span.model_request_end` 的 credits 不是总账；Cookbook 用 api.qoder.com、CN 用 api.qoder.com.cn。

出口：

- 从 429 个 curl 示例抽出批量 fixtures；≥20 条 P0 契约测试（含错误 envelope）跑通；
- 每个 P0 端点有 doc / test / owner；parity 通过率可重算；
- 两份 spike ADR 结论：继续 Docker+gVisor 或换方案（换方案须评估工期）；
- W4 Gate：范围 / 人力锁定，没有「顺手加」。若又加范围，先砍等量 P1。

### M1 · 最小可运行闭环（W5–W14）

交付：PAT 鉴权 + tenant/workspace scope；Agent 生命周期；Environment（cloud，不含 OSS bucket）；Session / Events；内置工具六件套；文件上传挂载；Sandbox Orchestrator；Turn Worker；SSE 游标；P0 事件 schema；基本 Console（智能体、环境、会话聊天流）。

出口：

- Qoder 风格 curl 跑通真 coding task（样例仓库修测试），文件变更可验证；
- 杀 Worker 恢复：事件不丢、副作用不重复（幂等键）；
- SSE：先连后发；随机断线带 Last-Event-ID 续传后不重不漏；无 Last-Event-ID 才建连不会再补历史；cancel 后 Session 可接着新 turn；409 符合文档；
- `rescheduling` 不重发 `user.message`，已产生片段不重放；
- 10 并发 Session 不串事件、不跨 tenant；P0 契约覆盖 ≥25%；
- W10 重估：若 M1 出口还没过，停新功能，先砍 P1 里非关键项再谈日期。

### M2 · 资源面与计费闭环（W15–W24）

交付：Skills 与版本、Vault 与凭证注入、Memory Stores（版本、redact）、Deployments 与 run、Webhooks、Models、usage / credits ledger；Console 补齐资源页与个人访问令牌；Search（无 beta 头）。

出口：

- P0 契约测试 100%；Resources 与 Sessions 关键 E2E 通过；多租户隔离测试（跨 tenant / workspace IDOR）全过；
- 对账口径：以 GET Session 的 `usage.total_credits` **快照**为准（新值覆盖旧值，不累加）；逐条 `span.model_request_end` 只作证据，**不假设 span 之和 == total**；ledger 幂等、可回放。idle / pause 不计 running 秒，模型失败调用不扣（按文档）；
- Webhook：验签、重试、启停、投递日志；
- 7 天 soak 无事件丢失、无租约死锁、无内存增长异常；
- **W24 Gate：P0 Beta**。未达标不启动 M3 的 P1 生产代码，先修 P0。

### M3 · Agent 编排（P1）（W25–W33）

交付：permission policy（allow/ask/deny）与 confirmation；custom tools；MCP；Thread API；Multiagent（Coordinator / Child / Advisor）；Outcome 评估线程与迭代；context compaction 事件；Batch；Dreams；self-hosted Work API；运行中插话（beta，可在 P1 尾端按时间裁）；TS/Python SDK 与 CLI；评测 / 可观测页面。

出口：

- Outcome 四种终态可重现（至少 satisfied / failed / max_iterations_reached）；`needs_revision` 反馈迭代生效；
- Child Agent 独立 Thread 可查可流；Advisor 不调工具；
- `ask` 暂停 → `user.tool_confirmation` → 恢复；custom tool 往返一次成功；
- 一个 MCP 示例 server 调通；P1 契约 ≥95%；
- 任何一个 P1 能力未达出口 → 记 parity 的 `beta` 或延后，不拿整体日期当通过。

### M4 · 加固与最终验收（W34–W38）

- 对 2026-12-19 的 320 篇快照 + Cookbook 快照跑 parity，补差；
- 压测 / 混沌：杀 Worker、Redis 重启、沙箱失联、模型慢与 429、网络抖动；SSE 去重与续传；
- 安全：Vault 不回显、跨租户越权、SSRF / 出网、沙箱逃逸清单、Webhook 伪造、4MB 限制；
- 文档与运维：README、迁移指南、runbook、SLO 看板、告警；2 人轮值演练；
- 最终评审：**P0 100%、P1≥95%**（均仅 Managed 范围）；Forward / 企业 / 扩展 / Realtime 明确列 non-goal；上线 go/no-go；
- 缓冲 W39–W42：只用于返工和未预见风险；用尽仍不达 → 停下来缩范围。

### 如果只能给更少的时间

- 只能给 14 周：承诺 **M0 + M1** —— 一条真 coding 任务能从建 Session 跑到结束、可取消、可重连。
- 只能给 24 周：只可承诺 M1 闭环 + 部分 M2，**尚不是完整 P0**；不要承诺 v1。
- 完整 v1（Managed P0+P1）按 **W38 目标、W42 上限**；人手增加或范围变化必须重排，不继承旧日期。

---

## 6. 质量、验收与运维

- **契约测试**：OpenAPI + 文档示例 golden；请求/响应 schema 校验；所有 P0 端点 CI 必跑。
- **状态机测试**：把状态迁移写成表驱动/模型测试；穷举允许与禁止的迁移；并发 cancel、双 user.message、重试。
- **事件 golden**：录制真实事件序列；重放逐字段比对（忽略时间戳/随机 ID）；SSE 断线 N 次后仍一致。
- **账单测试**：以 `GET Session usage.total_credits` 快照为对账权威（覆盖、不累加）；**不断言 span 之和 == total**；ledger 幂等重放不多扣。
- **安全测试**：跨 tenant / workspace IDOR、Vault 不回显（API、日志、事件）、webhook 验签、请求体限制、沙箱逃逸、SSRF、网络出站。
- **压测目标（v1 建议，可调）**：单节点 50 个活跃 Session、500 条 SSE 长连接为 v1 出口；200 / 2k 列扩容目标。创建 Session API p95 < 500ms（不含沙箱冷启动）；事件落库到 SSE 推送 p95 < 1s；7 天 soak。
- **可观测**：每个 Session / turn / event 可回放；OTel trace；告警（租约堆积、SSE 延迟、失败率、扣费异常）。
- **DoD（每个模块的一致定义）**：schema 提交 → 实现 → 契约/E2E 测试 → parity 状态更新 → Console 页面 → 计量（如适用）→ 文档。

---

## 7. 风险与对策（2 人版）

| # | 风险 | 影响 | 对策 |
|---|---|---|---|
| 1 | 1:1 边界无限膨胀（320 篇 docs + Cookbook） | 永远做不完 | v1 只锁 P0/P1；其余 `non_goal` 不计通过率；parity 当账本；每周重算通过率；任何加法先减等量 |
| 2 | 文档不一致或 Beta 变化 | 返工、契约漂移 | 固定 320 docs + Cookbook 快照 hash；`doc_conflicts.md` 逐条列证据，优先级 docs API > console 实测 > Cookbook；SSE 用 8/24 新规则；总账用 `total_credits` 快照；带 `x-qoder-beta` 的按开关做 |
| 3 | 沙箱安全与成本 | 逃逸、被挖矿、账单爆炸 | gVisor 起步、最小镜像、出网策略、CPU/内存/磁盘/时间配额、空闲回收、per-Session 计量、定期泄露测试 |
| 4 | 模型限流 / 超时 / 成本 | 任务失败、亏钱 | Model Gateway 超时重试、fallback、配额、租户上限；`rescheduling` 严格按「有片段不重放」 |
| 5 | 计费错账 | 客诉、信任 | 只追加账本 + 幂等键 + 小时对账；**以 `usage.total_credits` 快照为准，不对 span 求和**；差异告警；实测/文档口径分开记录 |
| 6 | SSE 新连接收不到历史 / 丢事件 / 重复 | 用户看到错乱状态 | 先落库后推送；无 Last-Event-ID 的新连接只收新事件，历史走 List Events；先连通再触发；重连带 Last-Event-ID；按 event id 幂等；专项测试 |
| 7 | 并发状态错乱 | 重叠 turn、重复输出 | 每 Session 单写者、行锁 + 版本号、租约心跳、幂等键、状态机表驱动测试 |
| 8 | **只有 2 人，bus factor 低** | 一人生病/离职就停摆 | 不对外承诺超过 42 周；每个关键链有人 backup；PR 互审；ADR / runbook 当天落盘；W10、W24 重估；加人重排，不硬压 |
| 9 | 已拍板 non-goal 被重新拉入 v1 | 主线延期 | §3.3 与 §8 锁定；parity 的 `non_goal` 无工时；需要变更必须同时更新决定、时间与砍掉的 P1 |
| 10 | 数据合规 | 不能上线 | 中国区数据驻留、加密、删除与留存边界提前确认；Vault KMS；日志脱敏；完成后做一次数据导出 / 删除演练 |
| 11 | 采样失真或失败 | 误把个例当契约 | 1–2 条仅记 `sample_observed`，不提升为文档契约；失败则走 docs-only，不阻塞 M0；不把凭据写进报告 |

---

## 8. 已拍板（2026-12-19）与由此固定的边界

| # | 问题 | 你的决定 | v2 如何落地 |
|---|---|---|---|
| 1 | 「1:1」是否要与 Qoder **API 路径完全兼容**？ | **是** | Managed `/api/v1/cloud/...` 的路径、字段、状态码、错误 envelope、分页都按文档契约；base URL 可配置；不复刻域名、品牌、文案 |
| 2 | v1 是否包含 Forward Mode 与企业空间 / 扩展？ | **不包含** | §3.3 全列 `non_goal`，不占 v1 工时、不计通过率；Forward 模板/身份/渠道、企业治理、扩展、QCA Realtime 全部后置 |
| 3 | 团队 / 截止期？ | **2 人** | 假设 2 名全职工程师，无专职 PM / QA / 设计；**W38 目标、W42 上限**，W24 过 P0 Gate；加人必须重排；只有 24 周就只承诺更小范围 |
| 4 | 部署形态与地域？ | **多租户** | v1 交付平台级多租户 SaaS（所有表 `tenant_id`，token scope 强制隔离，跨租户 IDOR 必测，中国区）。**不**因此补做 Qoder「企业空间」（#2 已排除）；单租户私有化后置 |
| 5 | 同意 Docker + gVisor 做沙箱，并允许用体验额度跑 1–2 条真实 Session 采样？ | **同意，允许** | M0 的 spike 按 gVisor 做；M0 用体验额度跑 1–2 条真实 Qoder Session（先建 SSE 再发消息、读 `usage.total_credits` 快照）；采样记录脱敏，不阻塞 M0 |

仍未定、但不阻塞 M0：我们的产品名 / 域名 / 品牌、对外定价与套餐、是否追加工程师。M0 结束用实测数据再定；如改范围或加人，必须同步改 §0 的工期、§5 的排期与 §8 本表，不能口头顺延。

---

## 9. 接下来 4 周：M0 执行版（20 个工作日，2 人）

**分工**：A = Runtime & Platform（Turn Worker、Model / Tool Gateway、Sandbox）；B = Control-plane & Console（OpenAPI / contract、DB / API、Console、CI、E2E）。每日 15 分钟同步；每个 PR 互审；两人互为备份。20 个工作日不是加班的理由，过不了 Gate 就缩范围。

| 周 | B 的产出（契约 / 控制面） | A 的产出（runtime / 沙箱） | 周末 Gate |
|---|---|---|---|
| W1 | 锁定 v1 P0/P1 与 non-goal；建 monorepo / CI；docs snapshot hash（含 Cookbook）；`parity.yaml` 初稿；`doc_conflicts.md`（SSE 新行为、credits 快照、域名差异） | 本地 compose（Postgres / Redis / MinIO）；读事件 / 工具契约；spike 环境；pi-agent-core 最简 tool loop 的 PoC | **Gate 0**：P0 清单、owner、每条测试 ID 有人；范围锁死 |
| W2 | `openapi/qoder-managed-v0.yaml`（Agent / Environment / Session / Event 起）；fixtures + contract harness + mock server；DB schema v0 迁移（`tenant_id` 起）；ID / 分页 / 错误 envelope | gVisor PoC：启动、读写文件、bash、超时、清理、资源上限；Model Gateway 最小流式调用 | 契约 harness 可跑 ≥20 条 P0 路径；两条 spike 有书面结论 |
| W3 | PAT + tenant / workspace scope + API 骨架（Agent 等）；state-machine 契约（SSE 无历史、Last-Event-ID、cancel、409）；Console 骨架；**体验额度采样（B 主导）** | 串起 Worker：create session → user.message → turn → tool → events → idle；沙箱 Tool Gateway 接入；事件写 DB | **Gate 1**：spike 过或换方案已评估；真实采样报告；M1 剩余风险表 |
| W4 | 契约测试：无 Last-Event-ID 新连接不回放历史、带游标续传、cancel 200/202、409；Console 最小走查；ADR / parity 报告收口 | E2E 真模型 + 真沙箱；杀 Worker 的恢复演练；清理超时 / 遗留容器；交付 demo | **Gate 2**：Demo + 复盘；W5–W14 的逐任务排期与 go/no-go |

**W4 出口检查（M0）**：

- [ ] 按文档风格调 API 能建 Agent / Environment / Session；
- [ ] 发 `user.message` 后 SSE 收到 thinking、tool use、tool result、message、status_idle；
- [ ] **未带 `Last-Event-ID` 的新连接不回放历史**的反例通过；带 Last-Event-ID 断线续传不重不漏；
- [ ] 沙箱里实际读写文件、执行命令；取消后 Session 可以继续；`rescheduling` 不回放已产生片段；
- [ ] 至少能 GET Session 的 usage 快照；知道 `span.model_request_end` 与 `usage.total_credits` 不能相加对账；
- [ ] OpenAPI v0、parity 报告、ADR、风险清单、`doc_conflicts.md` 落盘；
- [ ] 1–2 条真实 Qoder Session 采样报告已归档（或写清失败原因，docs-only 继续）。

**这 4 周不做**：UI 美化、正式账单 / 支付、Forward、企业空间、扩展、SDK 发布、任何 Beta 功能。**但 `tenant_id` 与 scoped 查询从迁移 1 就写**——多租户是 v1 平台形态，不是后补功能。

---

## 附录 A：主要来源

- 调研对象控制台：https://qoder.cn/cloud/agents （登录态实测，2026-12-19）
- [概览](https://docs.qoder.cn/cloud-agents/overview) · [快速入门](https://docs.qoder.cn/cloud-agents/quickstart) · [API 概览](https://docs.qoder.cn/cloud-agents/api-overview)
- [Sessions](https://docs.qoder.cn/cloud-agents/sessions) · [Agent 工具配置](https://docs.qoder.cn/cloud-agents/agent-tools) · [云端环境](https://docs.qoder.cn/cloud-agents/environments)
- [Outcome](https://docs.qoder.cn/cloud-agents/sessions-outcomes) · [Multiagent](https://docs.qoder.cn/cloud-agents/multi-agents)
- [计费](https://docs.qoder.cn/cloud-agents/billing) · [个人空间与企业空间](https://docs.qoder.cn/cloud-agents/personal-and-enterprise-spaces) · [业务空间](https://docs.qoder.cn/cloud-agents/workspaces) · [数据安全与访问边界](https://docs.qoder.cn/cloud-agents/data-and-access)
- [SSE 初始连接行为调整公告](https://docs.qoder.cn/cloud-agents/sse-initial-connection-behavior-change)（2026-08-10 发布，2026-08-24 00:00 UTC+8 生效）
- **用户手册补查**：[Cloud Agents Cookbook](https://qoder.cn/cloud/cookbook)（本地 `cookbook-qoder/`，zh-CN 与 en-US 各 9 篇）；[Managed Mode 快速开始](https://github.com/QoderAI/cloud-agents-cookbook/blob/main/content/zh-CN/recipes/managed-mode-quickstart/index.md) 提供了 4.05 span / 4.63 total 与 SSE 断线续传示例。原仓库 https://github.com/QoderAI/cloud-agents-cookbook ；没有独立《用户手册》单页，详见 §1.10。
- 全量快照：`docs-qoder-cloud-agents/pages/`（320 篇，约 2.0MB；`_index.md` 与 `_urls.txt` 在同级，2026-12-19）
- 旧决策：`全托管Agent运行平台-产品方案.md`、`全托管Agent平台-MVP系统设计.md`、`云Agent平台-多租户-产品方案.md`、`PI-Agent-内核调研笔记.md`、`Qoder-Cloud-Agents-深度调研.md`（2026-12-12）

## 附录 B：与旧方案的差异（更新记录）

- **v2（2026-12-19，对 5 项决定的修订）**：v1 锁定 **Managed Mode P0 + P1**；Forward / 企业空间 / 扩展 / QCA Realtime 为 `non_goal`，不占工时、不计通过率。团队按 **2 人**重排为 **W38 目标 / W42 上限**、**M0 4 周 / M1 10 周 / M2 10 周 / W24 P0 Gate / M3 9 周 / 加固 5 周**；原 v1 的「5–6 人 24 周、M4 做 Forward」已作废。平台采用**多租户 SaaS**（所有表 `tenant_id`，所有查询按 scope 强制过滤）；这是我们的租户隔离，不是 Qoder 企业空间。§9 从 14 天执行版改为 20 个工作日 / 2 人的 M0 执行版。
- **v2 手册更正**：补查 Cookbook 后写入 `doc_conflicts.md` 的三条硬约束 —— 无 `Last-Event-ID` 的新 SSE 连接不回放历史（历史走 List Events，想接住一次操作的实时事件要先确认连上再触发）；`usage.total_credits` 是快照、以它为准，不能把 span credits 相加或要求等于总账（实测 4.05 对 4.63）；Cookbook 的 `api.qoder.com` 与 CN 文档的 `api.qoder.com.cn` 是域名差异，base URL 必须可配置。
- **v1（初稿）**：旧「全托管 Agent 平台」方案是一个面向通用 SaaS 的 MVP 规划；本计划以 **Qoder Cloud Agents 的公开契约为验收标准**，因此新增：状态机 / 事件 / 线程 / Outcome 等契约测试、parity 清单，以及后续已改为 non_goal 的 Forward / 企业空间 / 扩展。旧的 8–12 周 MVP 概念只保留为「M0–M2 的核心可用」的历史说法，不再等同于 1:1 完整复刻。
- **不变**：技术栈与 12-12 决策一致（Node/TS、pi-agent-core、DeepSeek、Postgres、S3、Redis、gVisor）；调研对象与快照不变。

---

*本计划基于文档调研，未使用 Qoder 的源码或内部资料；「1:1」指公开可观察的对外契约等价，不包含品牌、文案、视觉或内部实现。*
