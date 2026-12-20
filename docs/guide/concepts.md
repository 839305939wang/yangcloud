# 核心概念：十个词读懂 YangCloud

> 面向第一次接触平台的读者 · 当前 **v2.5.0** · 返回 [文档中心](../README.md) · 术语的 HTTP 形状查 [API 参考](../reference/api.md)。

如果只记住一件事：**Agent 是配置，Session 是一次有状态的工作过程，Turn 是其中一轮从用户消息到最终回复的执行，Event 是过程的可回放账本；沙箱里的文件才是最终可带走的产物。**

## 1. 关系速览

```text
Workspace（工作区/租户）
 ├─ Agent  ──版本快照──▶ Session.agent
 ├─ Environment（容器规格 + cloud 包/脚本配置）  └─ Session ── Turn ── Event 流（SSE） ── usage_ledger
 ├─ Skill / MemoryStore / 模板 / API Key ── 引用/绑定 ──▶ Session / Agent
 ├─ Deployment ──按计划触发──▶ 多个 Session
 └─ Webhook outbox ◀── 事件 ── Session / Agent / Environment / Deployment / MemoryStore
```

更完整的关系见[数据模型 ERD](../diagrams/13-data-model.png)；生命周期图见[会话状态机](../diagrams/08-session-state-machine.png)。

## 2. 平台名词

| 概念 | 一句话 | 关键事实 |
|---|---|---|
| **Workspace 工作区** | 一个隔离边界，所有业务行都带 workspace_id | 当前账号登录后绑定一个工作区；交叉租户读写返回 404。这是平台多租户，不是 Qoder 企业空间 |
| **User 与 membership** | 登录主体与工作区关系 | 密码 scrypt；cookie 会话撤销；角色字段存在但完整 RBAC/邀请 UI 未做 |
| **Agent** | 可复用的“谁、会什么、用哪些工具与模型”的配置 | name、model、system prompt、tools、skills、mcp_servers 等；每次保存增加 version 并留快照 |
| **Agent version** | 保存时冻结的配置 | /agents/:id/versions 可查；Session 绑定当时的 agent_snapshot 与版本，不随后来改 Agent 而悄然变 |
| **Model / provider** | 模型目录条目与上游服务商 | key 形如 provider:model-id；OpenCode Go 与 DeepSeek 官方；availability 决定能否选用。目录 40 条，可选 chat 30 条 |
| **Environment** | 每会话沙箱规格与首次准备 | v2.5.0 增加 `config`：type 仅 cloud，`packages` 含 apt/pip/npm 清单（cargo/gem/go 须空），`setup_script` 与 `startup_script` 各 ≤64 KiB；`self_hosted` 暂 400。另有 image、cpu、memory_mb、network、timeout_s、is_default；种子 env_general/env_fast。runtime root 先装指定包、再以 uid1001 跑 setup 一次/新容器，成功写标记；startup 每次新容器跑一次，成功后的常驻服务保留，失败只写 session.error 和下次提示、本次不重试。工具与 Runtime 都在该容器；`network=disabled` 会断开容器网络，当前也因此不能访问宿主 Model Gateway |
| **Skill** | 版本化技能包，按需安装/激活到会话沙箱 | 壳有展示标题、识别名、启停开关与最新版本指针；不可变 ZIP 可下载/回退；绑定固定或未指定版本。turn 开始宿主把所绑定版本安装到容器 `/opt/yangcloud/skills/`（只读），初始上下文只列名称/描述；模型先调用 `Skill` 才激活正文，并可用 Read/Glob/Grep 读只读配套文件，Bash 可执行只读脚本（不会自动运行技能）。v2.5.0 的 Environment 脚本也不是技能，是控制面配置的容器准备流程 | |
| **MemoryStore** | 可绑定的记忆库与条目 | 新建 Session 时可选 memory_store_id；条目用于提示上下文；被会话绑定时删除会冲突 |
| **Scenario template** | 给人用的原创 Agent 蓝图 | 9 个 / 6 类；含工作流、交付物、边界、首条任务；实例化后就是普通 Agent，不是封闭特例 |
| **Session** | 一个 Agent 在一组环境/资源上的一段持续工作 | 用户看到聊天、工具卡、用量；有状态 idle/running/rescheduling/terminated；详见下节 |
| **Turn** | Session 的一次执行轮 | 由 user.message 触发；queued → running → 终态；单会话同时最多一个活跃 turn（唯一索引） |
| **Event** | 过程中发生的不可变事实 | evt_ 前缀、session 内单调 seq；user/agent/session/span 等公开类型；SSE 推新事件与增量 |
| **Artifact / workspace file** | /data 内的真实产物文件 | v2.5.0 canonical `/data` 是每 Session 独立 named volume，`/workspace` 符号链接到它（旧包仍可用别名），容器内工具直接读写；宿主 `data/workspaces/<sid>/` 是持久投影，Runtime 监督器在 turn 开始/结束同步，控制台文件页经 Files API 读写宿主投影；不是数据库里的假展示 |
| **Credits 与 usage_ledger** | Credits 是计量，ledger 是逐次调用原始账 | 1 credit = USD $0.01 的模型 list cost；有 list_cost 则换算按次向下取整 2 位，否则估算。当前 sandbox_runtime_credits=0、tool_credits={} |
| **Budget** | Session 的软预算 | type limit、max_credit_cost；下一步调用前检查。一次模型调用可超软上限（实测 0.6→0.65），不是财务封顶 |
| **Deployment** | 可定时/手动触发的 Agent 模板任务 | 每次执行产生一个新 Session；interval_minutes 或仅手动；重复触发 409；后台每 20 秒看一次到期项 |
| **API Key** | 给程序用的 Bearer 凭证 | yc_live_ 前缀、只显示一次、库中存 hash、可撤销；其租户就是所属工作区 |
| **Webhook** | 把业务事件推到外部 HTTP 接收端 | 20 种订阅事件、outbox 持久化、重试/暂停/逐次审计。事件名与 SSE 名称不同，见下 |
| **Request log** | 观测用的逐请求元数据 | x-request-id 贯穿响应与错误；JSONL 收紧；不存 body/query/header/cookie/IP |

## 3. Session 与 Turn：最容易混淆的两层

- **Session 状态**是持久字段：`idle`（无活跃轮）、`running`、`rescheduling`、`terminated`（终态视角）。归档是由 archived_at 非空表达，**不是一种 status**。`canceling` 只是 cancel 请求被接受后的响应/瞬时视图，不是持久状态。
- **Turn 状态**属于一次执行：queued → running → 终态（completed/failed/cancelled 等；API 不把它当用户必须理解的标签）。数据库用部分唯一索引约束每个 session 最多一个 queued/running turn。
- 用户消息、模型增量、工具调用与结果、状态变化、用量与 span 都发 Event。**Event 是事实**，Session.status 是从执行过程中投影出来的当前状态；不要用较早的一条 status_running 事件否掉后来已经 idle 的事实。
- 一轮内：宿主启动/复用该 Session 容器并向 Runtime 发私有 init → **Runtime 在容器内解析绑定并调模型**（上游请求经宿主 Model Gateway 持 Key 执行）→ Runtime 执行工具、追加结果再调模型 → 直到最终文本/上限/取消/错误，把协议帧写回宿主落入事件账本。最多 12 步默认，部署用 `YANGCLOUD_MAX_STEPS` 调整；详见[运行时流程](../architecture/runtime-flows.md)与[沙箱运行时架构](../architecture/sandbox-runtime.md)。

## 4. Event、SSE 与两个“事件名”

- 公开事件包括 user.message 等 7 种用户/系统事件，agent.message/agent.thinking/agent.tool_use/agent.tool_result 等，session.status_*/session.error/session.usage/session.updated/session.deleted，以及 span.* 等。完整 schema 参考原 Qoder 契约。
- **SSE** 路径 /sessions/:id/events/stream：每帧带 id、event、data；event_deltas 可请求 agent.message/agent.thinking 的 text 增量帧（event_start/event_delta）。**不带 Last-Event-ID 的新连接从当前末尾开始，不回放历史**；历史走 events 列表，断线重连带已见 id（或重拉后按 id 幂等去重）。详见 [API 参考](../reference/api.md)。
- **Webhook 事件名**是面向集成的另一套名字，如 session.status_run_started、session.status_idled、session.status_rescheduled、session.deleted、agent.updated 等，共 20 种。别把 webhook 的 status_idled 写成 SSE 的 session.status_idle。默认订阅 session.status_idled。

## 5. 模型与计量的几个边界

- 模型 key 的 provider 决定 gateway 端点与凭证：OpenCode Go 统一 OpenAI 兼容流式入口并需 session 头；DeepSeek 官方走官方 /chat/completions；不把上游 key 发到前端。
- 目录条目 availability：`available` 的 chat 才可选；`policy_restricted` 不绕过；decision/embedding 非 chat 不会出现在 Agent 选择器。目录刷新失败回退内置快照。
- 一次模型请求会产生 usage_ledger 一行（tokens、cached、reasoning、credits、cost_usd、latency、request_id、model 等）。Session 上的 total_credits 是权威**快照**；一次 span credits 不一定落到总数，禁止假设总和等于 total。
- **预算检查是调用前**：用完上一个工具结果决定下一步时如果已到额度就停为 budget_reached；额度检查无法阻止进行中的一次模型调用超额。要硬财务封顶须另行预留/拦截，本版未做。

## 6. 三种“执行身份”与信任边界

- 控制台登录用 HttpOnly yc_session cookie；API 用 Bearer/x-api-key；API Key 或成员凭证都只是身份，最终查询必须落在相同 workspace_id。跨租户统一 404，不泄露资源是否存在。
- 宿主控制面是可信边界：持有真实 provider key、发短期 capability、记事件/账本/计费；容器只是受限执行域。容器 root 运行可信 Runtime（只获 CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL），工具 Bash 与文件操作降 uid/gid1000、无 capability；v2.5.0 Environment 包安装由可信控制流程执行，setup/startup 与常驻服务用专用 uid1001，与工具 uid1000 分离。根文件系统可写以装包（revision 5，不再宣称只读根），Runtime 资产和技能目录只读，临时区 tmpfs。模型输出的命令与文件操作不能读取 provider key/Gateway token；这是共享宿主内核的 Docker 单机隔离，不是 VM 级或对恶意容器 root 的强安全边界。
- Skill 与记忆是上下文/文件，不是权限系统：Skill 可提供说明和只读脚本，模型仍可忽略或扩写；记忆条目是注入提示的文本，不等同于第三方沙箱挂载；Environment 的 setup/startup 失败消息也作为 session.error/系统提示上下文，不自动给模型提权。
- Webhook secret 是出站签名密钥；接收端用 Standard Webhooks v1 HMAC-SHA256 校验 id.timestamp.rawBody，超过 5 分钟的 timestamp 应拒绝。与登录 key 不同用途，不混存、不入日志。

## 7. 典型词之间的关系题

- **改 Agent 会影响旧 Session 吗？** 不会重写它已绑定的 agent_snapshot；新开 Session 才用新版（会话列表读的是快照语义）。
- **文件在数据库里吗？** 不在。文件在每 Session 容器的 `/data`（named volume `yc-vol-<sid>`；`/workspace` 指向它）；宿主 `data/workspaces/<sid>/` 是 turn 末同步的持久投影，控制台通过 Files API 访问投影。数据库保存会话、事件、Environment 配置、账本。备份必须整个 data/，卷与宿主投影不是实时共享文件系统；容器可写根里的临时包/文件不保证持久，重建后由 DB 配置重新准备。
- **归档等于删除吗？** 不是。归档标志使默认列表不显示；删除 idle 未归档 Session 是软删，从 API 读不到但事件仍在。活跃时两者按 API 会 409。
- **模板是一种新 Agent 类型吗？** 不是。实例化只创建带 metadata.template_id 的普通 Agent，之后自由编辑。
- **为什么有两个 24 小时数字？** 观测页运行态 usage_24h 固定过去 24h，来自 usage_ledger；顶部请求窗口是请求日志聚合。两者不是同一数据源，读数正常可能不同（30 calls/3.88 vs 窗口小值）。

---

继续：[用户指南](./user-guide.md) · [系统总览](../architecture/system-overview.md) · [运行时流程](../architecture/runtime-flows.md) · [文档中心](../README.md)
