# 01 · 产品设计

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


- 版本：v1.0.0（产品范围仍为 v0.1；2026-12-19 自验后修订）
- 日期：2026-12-19
- 状态：已实现；完成 v0.1 首轮验收与 v1.0 自验加固（见 [07-SELF-AUDIT.md](07-SELF-AUDIT.md)）
- 对应交付：YangCloud Cloud Agents（仓库 /Users/mac/Desktop/AI/YangCloud/yangcloud）

## 1. 为什么做这个产品

Qoder Cloud Agents 的核心不是「一个聊天框」，而是把四件通常分散的事放进同一条可追踪流水线：**定义 Agent → 把一次任务交给云端会话 → 在隔离环境里真正执行 → 用事件和账本复盘**。YangCloud 的目标是在一个本机可运行的系统里，把这四个环节完整跑通，并保留可被外部程序调用、可复制的 API 契约。

2026-12-19 的用户决策把它收敛为一个可执行的范围：

- 对外 API 路径和主要数据结构尽量与 Qoder Managed Cloud API 保持兼容（按「对外契约等价、内部独立实现」理解 1:1）；
- v1 不包含 Forward API（Templates / Identities / Identities configs / Schedules / Channels 等）、企业空间和扩展市场 / QCA Realtime；
- 平台以多租户为长期目标，但今晚的交付以可运行单一工作区为起点；
- 使用 Docker 沙箱，并允许用体验额度做真实采样。今晚实际做的是在真实模型 + 真实本机 Docker 沙箱上的闭环，没有消耗外部 Qoder 账号额度；
- 完整过程要留下设计、交互视觉、实现、功能测试、回归验证的文档，早上能直接打开使用。

## 2. 用户与任务

| 用户 | 希望完成的事 | 当前产品如何支持 |
|---|---|---|
| 独立开发者 / 小团队工程师 | 用自然语言让 Agent 建项目、改脚本、跑测试，产出留在工作区 | 全栈工程师 Agent + 真实 Docker 沙箱 + 文件页 |
| 需要稳定复用任务的人 | 把常用 Agent + 提示词固定成模板式部署，每天/每小时自动跑 | 部署页：手动立即运行，enabled 时按 interval_minutes 定时触发，记录 deployment_runs |
| 想把 AI 接入已有系统的人 | 用 HTTP 调同一套平台而不是复制 UI 操作 | Bearer API Key + /api/v1/cloud 的 Agent / Session / Event 接口 + 应用内 API 参考 |
| 关心成本与质量的人 | 看清哪次调用花了多少、模型是否可用、哪些工具做了什么 | 用量与成本页、会话右栏 credits、事件时间线、模型状态提示 |

## 3. 范围与优先级

以原调研计划的 P0 / P1 为骨架，结合只有一晚的开发窗口，实际交付优先级如下。

### 3.1 已交付并跑通（P0）

1. **工作台总览**：真实数量统计、最近会话、消耗趋势、模型服务商连接状态。
2. **智能体**：2 个种子 Agent；新建、编辑（版本号乐观锁）、系统提示词 / 模型 / effort / color / icon；启用内置工具；绑定技能；版本历史（快照）；归档。
3. **模型目录**：40 个模型，2 个服务商（OpenCode Go / DeepSeek 官方）；可用性、上下文、价格、输出大小；在线刷新。OpenCode Go 有 30 个 chat 类型条目，其中 28 个当前可用、2 个 policy_restricted；DeepSeek 官方 2 个模型当前可用。
4. **会话**：创建、选择 Agent + 环境 + 记忆库 + 预算；列表、详情、修改标题与预算、请求取消、归档、软删除；状态机和 stop_reason。
5. **真实 Turn Runner**：模型调用 → 流式消息 → 工具调用 → 工具结果 → 下一轮；最大 12 步；重试 2 次进入 rescheduling；预算在步骤边界停止并置 budget_reached。
6. **沙箱**：按会话隔离 Docker 容器；镜像 yangcloud-sandbox:latest；CPU / 内存 / 网络 / Timeout；Docker named volume + docker cp 同步；容器与孤儿清理；文件内容安全边界检查。
7. **六种内置工具**：Bash、Read、Write、Edit、Glob、Grep；参数合法 JSON 校验、错误作为 tool_result.is_error 回给模型。
8. **事件流**：持久化 event、事件过滤/游标分页、SSE 实时推送、event_start / event_delta、Last-Event-ID 回放、新连接不回放历史。会话页断线后通过轮询 + 事件列表补齐。
9. **资源面**：环境；技能（可启用/停用、版本增长）；记忆库与条目；文件树与读写删（文本，二进制识别、大文件保护）；API Key。
10. **可观测性与成本**：usage_ledger 每次调用入账、按天/模型汇总、会话 usage.total_credits、credits 快照事件。
11. **自动化**：Deployments 手动运行 + 定时 tick（20 秒检查）；Webhooks 注册与配置（执行器未启用）。
12. **开发者体验**：/api-reference 页 + 应用内 curl 示例；Qoder 风格的错误信封 {type:'error',request_id,error:{type,message,code?}}、请求 id 回传头。

### 3.2 有实现但只到当前程度（P1/可继续完善）

- Agents：skills 固定传 id 数组；mcp_servers / multiagent / metadata 字段可存，但运行时不执行 MCP 工具、不派生多 Agent、不做 Outcome 评估。
- Environments：记录镜像与资源配置，但自定义任意镜像不会被自动构建；默认使用 yangcloud-sandbox:latest。timeout_s 作用于单次 Bash 调用（clamp 20–300s），不是整轮 wall clock 限制。
- Files：仅文本编辑；二进制返回只读提示；太大/截断文件只读；没有上传下载 API。
- Webhooks：只保存 name/url/events/enabled 和 secret，列表显示状态；没有投递 worker（schema 里预留 webhook_deliveries）。
- 计量：模型 credits 已按真实 list cost 计量；sandbox_runtime_credits 仍为 0；tool_credits 空对象；没有账期、退款、发票。
- 多租户：表结构包含 workspace_id 作基础，但运行时固定单一 ws_local；没有 login/SSO/member/role，tenant API 未提供。

### 3.3 明确不做（non-goal）

- Qoder Forward API 全组、Qoder 企业空间 / Service Accounts / SAT；
- 真实 Qoder 数据导入导出、Qoder 控制台品牌复刻、视觉 1:1 像素；
- 扩展市场、Channels（Slack 等）、QCA Realtime、Outcome evaluator 引擎、多 Agent 编排 UI；
- 公开互联网 SaaS 的防滥用、计费闭环、合规认证（SOC2 等）；
- 把 Docker 作为不可信多租户的强隔离；若要多租户公网生产化，应换 gVisor / microVM 并配 per-tenant 网络与密钥管理。

## 4. 信息架构

```text
开始
  概览 /
  智能体 /agents · /agents/new · /agents/:id
  会话   /sessions · /sessions/:id
资源
  环境 /environments
  文件 /files
  技能 /skills
  记忆 /memory
  API Keys /api-keys
自动化
  部署 /deployments
  Webhooks /webhooks
可观测性
  模型 /models
  用量与成本 /usage
  API 参考 /api-reference
```

侧栏「会话」带当前 running 数量 badge；右上角给「服务商连接数」与「新建会话」主按钮；顶部面包屑表达当前位置；页脚有服务运行指示与版本号。既有 Qoder 调研界面中「浅留白、窄侧栏、黑色主按钮、绿色次强调」的气质，但品牌是 YangCloud，没有复制 logo、插画或照片。

## 5. 核心对象与状态

### 5.1 Session 状态机

```text
             user.message（无活跃 turn）
        idle ──────────────────────────────▶ running
         ▲                                      │
         │ 完成 / 失败 / 取消 / 达到预算         │ 可重试上游错误
         │                                      ▼
         ├──────────────────────────────── rescheduling（自动退避，不重发用户消息）
         │
         │ DELETE（软删）
         └────────────────────────────────▶ terminated（deleted_at 非空，默认不可见）

archived_at 是独立字段而非 status：只在 idle 时允许设置；归档后拒绝 cancel / delete；
include_archived=true 才在列表中返回。
```

- `status` 取值：`idle`、`running`、`rescheduling`、`terminated`。
- 同一 Session 同时最多一个活跃 turn（数据库部分唯一索引兜底）。
- `POST /sessions/:id/cancel` 仅表示接受请求：活跃时 HTTP 202 且响应 status:canceling；idle 时是 HTTP 200 的无害 no-op（真实持久状态仍 idle）。cancel 是临时响应值，不是 Session 状态。
- `stop_reason` 是对象：`{type:'end_turn' | 'max_tokens' | 'max_turns' | 'cancelled' | 'error' | 'retries_exhausted' | 'budget_reached'}`。
- 活跃 turn 时再 POST user.message（busy_mode 默认 reject）返回 409。
- 新连接 SSE 不带 Last-Event-ID 时只推之后的实时事件，不回放历史；需要历史时先 GET events 或带 Last-Event-ID。

### 5.2 其他对象

- **Agent**：name、description、model(string)、system、tools:[{type:'agent_toolset_20260401', enabled_tools:[...]}]、skills、metadata、version、archived_at、effort、context_window、_ui 扩展字段（color、icon、model_name、provider 等）。
- **Environment**：image、cpu、memory_mb、network enabled/disabled、timeout_s、is_default、archived_at、last_used_at。
- **Skill**：name、description、content、enabled。启用且被 Agent 绑定后，runner 把正文拼到系统提示的「已绑定的技能」段落里。
- **Memory Store**：名称、描述、条目；Session 绑定的 store 和 session.resources 里的 memory_store 引用会被注入「长期记忆」段落。
- **Event**：evt_ 前缀的稳定 id、session_id、seq（内部）、type、payload；本版本真实产生状态/消息/思考/tool/span/usage 等事件。36 类 Qoder 文档事件不是全部产生：只产生 Runner 相关的一批。用户可 POST 7 类允许的 user/system 事件。
- **Usage**：会话有 model_credits / sandbox_runtime_credits / tool_credits / total_credits 快照；usage_ledger 是一调用一条。total_credits 是权威快照，不是把 model_request_end span 的消耗简单求和。

## 6. 关键用户旅程

### 6.1 第一次让 Agent 干活

1. 概览看到 2 个可连接服务商、40 个模型、最近会话与用量。
2. 智能体页打开一个种子 Agent：选模型（只对 chat/available 给可选择态；受限或非 chat 给出原因）、写系统提示词、选择工具与技能。
3. 会话页 → 新建会话：选 Agent、环境、记忆库（可选）、预算（可选），创建后直接进入聊天。
4. 发送任务。气泡立即出现，SSE 显示「正在思考」与逐步文本；工具调用卡片显示工具名、参数、结果、成功/失败，不把工具原始输出当用户消息。
5. 完成后出现停止原因；右侧 credits 快照、阶段用量和 token 数更新；文件页可看产物。若报错，聊天区有错误卡和「重试」提示（可再发）。
6. 可输入新消息继续同一会话上下文（chat_messages 持久化）；可请求停止、归档。

### 6.2 管理资源

- 环境页：选择默认环境；写 name/description/image/cpu/memory/network/timeout；显示当前是否默认、是否有会话使用。
- 技能页：新技能默认启用；禁用后 runner 不再注入其内容；版本号随修改增长。
- 记忆库：可添加/修改/删除条目；被 Session 绑定时删除整库返回 409。
- 文件页：通过下拉框选择会话（用 URL 的 ?session= 保持），左侧树 + 搜索 + 上传？本期无上传，有新建文件；右侧文本编辑器有未保存标记、保存、删除。保存直接写 workspace（不需要启动沙箱）。

### 6.3 复用与自动化

- 部署页：创建部署（Agent + 环境 + prompt + interval 分钟或只手动 + enabled）；「立即运行」创建一次新 Session 并发送 prompt，记录 run；同一部署运行期间重复触发会 409候下。
- 定时器每隔 20 秒检查 enabled 且 next_run_at 到期的部署（仅进程存活时）；每次触发更新 last_run_at / next_run_at。
- Webhooks 页：创建/编辑 URL、监听事件、启用状态；这是本版的配置面；真实投递队列未启用。

## 7. 成功标准（本版本的验收口径）

1. 从零启动：安装后 pnpm build + pnpm start 能打开控制台并看到两个种子 Agent。
2. 真实 E2E：至少一条真实模型会话经工具写出了文件，并有 tool_result.is_error=false 与终态 usage 和 stop_reason。
3. 对外契约：`pnpm test` 的 18 项控制面测试全过（健康与 cookie、401、种子 bootstrap、模型表、错误信封、4MB 限制、Agent 版本冲突、环境、技能、记忆、会话生命周期、事件校验、SSE、文件 API、删除、部署并发守卫、API Key）。
4. 浏览器功能：概览、智能体列表/编辑、会话列表/详情、模型、用量、文件等页面可加载无 fatal console 错误；状态胶囊、本地时间显示、可点按钮有反馈。
5. 文档可复查：产品 / 架构 / 交互 / API / 测试 / 开发日志 / ADR 均已落盘，示例和实际路径一致。

未达到这些口径的，按「差距清单」在验收文档中明确写出，不用「全都能」掩盖。

## 8. 后续按键（如果要继续做到长期计划 v2）

1. 多租户：租户 / 成员 / 角色 / SSO、tenant 级 token 与配额；现有 workspace_id 保持兼容。
2. 真正的 Qoder 契约逐项对齐（按计划 parity.yaml 与 golden fixtures）：当前有 P0 常用路径与行为，但未覆盖所有 P1/P2 参数与事件。
3. 安全：gVisor / Firecracker microVM、出网策略、审批 allow/ask/deny、工具沙箱白名单与敏感信息脱敏。
4. 成本：sandbox runtime 秒级计量、套餐、预算预警、退款 / 发票。
5. 可靠性：独立 Turn Worker、Redis Streams、outbox、多副本、压测；现有 Sequelize? 不适用，本项目用 node:sqlite。
6. 自动化：Webhook 投递重试、Channels、Outcome evaluator、thread、multiagent、MCP 执行器。
