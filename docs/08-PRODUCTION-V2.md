# 08 · v2.1 生产化迭代：身份与工作区、场景模板、Webhook 出站

> 版本 **v2.1.0** · 2026-12-20 · 工程 /Users/mac/Desktop/AI/YangCloud/yangcloud/ · 入口 http://127.0.0.1:4310
> 前一轮：[07 · v1.0 自验、可用性修复与真实回归](07-SELF-AUDIT.md) · [README](../README.md) · [ADR 索引](adr/README.md)
> 历史快照说明：本页保留 v2.1.0 生产化验收收口时的数字（29 calls / 3.87 credits、Vite 1864 modules）。随后仅做不改行为的模块化重构并补一次真实 UI 回归，当前为 30 calls / 3.88 credits、Vite 1891 modules、24 tests 全绿；当前结构与回归见 [09 · 模块边界与可维护性](09-MODULAR-ARCHITECTURE.md) 与 [README](../README.md)。

**v1.0 让核心闭环真实可用；v2.1 解决自托管上线前必须面对的三类缺口：谁可以访问哪个工作区、如何把 Qoder Cloud Home 的场景转成可复用 Agent、如何把 Session 事件可靠地交付给外部服务。** 本轮不是新画一个页面，而是改了身份边界、租户上下文、数据迁移、模型入口、模板服务、持久化投递 worker 和浏览器工作流；下面只记录实际验证过的事实。

## 0. 一眼看结果

| 面 | v2.1 的实际结果 |
|---|---|
| 版本 | package.json / /api/health / 控制台 = **2.1.0**；健康检查包含 name、version、time，不再写浏览器 Cookie |
| 身份 | 首次启动由空库进入所有者设置；密码 scrypt；30 天 HttpOnly/SameSite=Lax 服务端会话；可退出、注册新租户、使用 API Key；所有资源按 workspace 隔离 |
| 场景模板 | 9 个版本化模板、6 个分类；“查看详情 / 使用模板” → 创建本租户普通 Agent → 新会话首项任务已预填但未自动发送 |
| Webhook | 持久化 outbox；20 个业务事件；Standard Webhooks v1 HMAC；最多 3 次尝试；重定向自动暂停；SSRF 防护；按次投递审计；真实收到 8 次签名 POST |
| 自动验证 | pnpm typecheck 0 错；pnpm test **24 passed / 0 failed**；pnpm build 成功（Vite 6.4.6，1864 modules） |
| 真实浏览器验收 | owner 首启、登录态；9 个模板及详情/实例化；模板会话真实执行并交付文件；Webhook 创建/编辑/开关/删除与投递历史；全部为 admin 登录态实际操作 |
| 当前演示数据 | 5 agents / 6 sessions / 0 running；model 29 calls 3.87 credits；两个模型服务商均 ready。验收用 Webhook 端点已删除，临时本地接收器已停止 |

**边界声明**：这是一个有真实身份边界、可单节点部署的生产化版本，不是“无限 Scaling、全功能 Qoder 等价物”。它仍是单进程 Node + SQLite WAL + 本机 Docker 的交付形态；没有多副本高可用、队列外置、集中审计平台，也没有声称完成 Qoder 的上游 SaaS 合规认证。具体的未完成项见第 7 节；不用页面数量代替这些事实。

## 1. 从 Qoder Cloud Home 的真实场景重新发现问题

本轮先以普通用户身份看了 https://qoder.cn/cloud/home 的输入与模板，再点开三个场景。观察记录保存在开发期的 .research/prod/qoder-home-observations.md；第三方截图不随仓库交付。

| Qoder 页面可见 | 它试图让用户完成什么 | 对 YangCloud 的启示 |
|---|---|---|
| 中央“你想搭建什么？” + 模板库 + 3 步引导 | 从描述或模板更快得到一个可用的 Agent | Agent 配置不能只是空表单；需要高质量模板、示例首任务、边界说明 |
| Craft Studio | 把通用 Agent 包成创作工作台，展示参考图、尺寸、时长、项目空间等 | 垂直场景有价值，但需要领域产物/评分/素材资产，单靠改名字做不真 |
| Label Lab（预览 iframe） | 给数据集批量派活、调整并发、导出 JSON 或识别结果 | 核心是批量运行、并行阈值和产物导出，不是普通聊天框 |
| Agentic Teams（预览 iframe） | 任务看板、负责人、认领、审核、阻塞、知识库与自动化 | 要从单会话扩到团队任务生命周期是更大的独立产品面 |

**取舍的依据**：我们的 v1.0 已经能跑通会话、工具、沙箱和账本；本轮先关闭三个直接影响自托管运营的横向缺口——没有真正登录/隔离、从灵感创建 Agent 的路径太长、事件只能轮询。垂直创作 UI 与团队任务看板是下一阶段方向，不在本轮假实现成空壳。场景模板是 Qoder Home 模板/创作工作流的最小、诚实的可运行对应：它把模板变成真实、可编辑 Agent，而不是一段只可欣赏的演示文案。

## 2. 账号、登录会话与工作区隔离

### 2.1 用户实际会经历什么

1. 全新数据库打开控制台 → 需要设置所有者：用户名、显示名、密码（至少 8 位）、工作区名称；提交后进入自己的工作区。首次设置接口只能成功一次。
2. 已有用户可退出 / 登录；也可注册一个新账号，注册会开一个独立工作区，不会共享先前工作区里的 Agent、Session、文件或账本。
3. 登录后浏览器只拿到 HttpOnly Cookie，JavaScript 读不到凭证。界面左下角显示当前账号、角色与独立工作区；退出按钮撤销当前服务端会话。
4. 外部程序使用控制台创建的 API Key：Authorization: Bearer … 或 x-api-key；Key 只存 hash，签发时只显示一次。API Key 仍绑定它的工作区。

> **当前实例提示**：当前本地演示实例的所有者是 admin；首次登录密码只通过交付消息告知，不写入仓库、不放在前端 bundle、也不放进任何日志。如果不再需要这批验收数据，可以停止服务后把 data 目录移走，然后启动以进入全新首次设置。请勿只删除数据库中的用户行来绕过迁移。

### 2.2 安全与数据模型

| 设计 | 落地 |
|---|---|
| 密码 | scrypt，独立 16 字节盐，64 字节派生；timingSafeEqual 比较；不存在用户也做 dummy verify 降低枚举差异。参数持久化在记录中，后续可升级 |
| 会话 | 32 字节随机 token；数据库只存 sha256；Cookie 名 yc_session，HttpOnly、SameSite=Lax、Path=/、最长 30 天；HTTPS/TLS 或环境变量 YANGCLOUD_COOKIE_SECURE=1 时 Secure；已撤销/过期 token 不解析 |
| 防滥用 | 同一账号连续登录失败 5 次锁 5 分钟，返回 429 rate_limit_error / code login_locked；成功登录清空失败计数 |
| CSRF | 浏览器带 Origin 的写请求必须与本站同源，跨源 403 permission_error / cross_origin_forbidden；Cookie 本身 SameSite=Lax。外部 Bearer 调用不依赖浏览器 Cookie |
| 租户上下文 | 每次鉴权确定 workspaceId；server/src/tenant.ts 用 AsyncLocalStorage 传 RequestContext；API 与 runner 的读写必须带 workspace；控制台 database 查询按 workspace_id 过滤；跨租户 id 用 404，不列出、不泄漏内容 |
| 角色 | 首个会员 role=owner，注册的新工作区也是 owner；表为后续多成员保留 role。v2.1 尚无邀请/成员管理/角色权限矩阵，不声称 RBAC 已可运营 |

**新增表**：users（含 username 唯一索引）、workspaces、workspace_members（workspace_id,user_id,role）、auth_sessions（token_hash,user_id,workspace_id,expires_at,last_seen_at,revoked_at,user_agent,ip）、login_attempts。v1 数据库在第一次 v2.1 启动时自动迁移：保留原 ws_local 的 4 个 Agent、4 个 Session、事件、账本和文件；新实例必须设置所有者后原数据才可通过鉴权访问。升级前备份见第 6 节。

### 2.3 契约入口

| 方法与路径 | 说明 |
|---|---|
| GET /api/auth/status | 返回 setupRequired、authenticated、user、workspace、workspaces；没有 Cookie 也可读 |
| POST /api/auth/setup | 全库 users 为 0 时可成功；创建 owner 与成员关系，设 HttpOnly 会话 Cookie；否则 409 |
| POST /api/auth/register | 已有用户后允许新用户名注册；开新 workspace 并返回其种子资源，不加入其他租户 |
| POST /api/auth/login | 验证凭据；失败 401；锁定 429；成功输出新会话 Cookie（不被动撤销其他设备已有会话） |
| POST /api/auth/logout | 撤销当前 token 并清 Cookie；幂等安全；其他设备的独立会话不因此自动撤销 |
| API Key | 仍由 /api/console/api-keys 管理；只在签发响应显示一次明文；hash 存库可撤销，请求时最后使用时间更新 |

**未实现安全能力**：邮件验证、密码找回、2FA、设备会话列表/远程踢人、邀请链接、单点登录/企业 SCIM、组织级成员管理、安全审计流、全局 API 限流；不能把这些当成 v2.1 已有。若要公开暴露，应先放在 HTTPS 反向代理和服务网关后，设置 YANGCLOUD_COOKIE_SECURE=1，并根据部署配置额外限流/备份。

### 2.4 本轮认证验收

- 真实旧库升级重启后 /api/auth/status 返回 setupRequired:true。通过浏览器首启表单填 admin、YangCloud 管理员、YangCloud 工作空间 与密码。成功跳转概览，sidebar 显示 “YangCloud 工作空间 / 所有者 · 独立工作区 / @admin · 所有者”，但旧 4 Agents / 4 Sessions / 0.84 credits 全部保留。
- pnpm test 中有独立首启、HttpOnly 属性、401 错误信封、同源写拒绝、错误密码、登出撤销、旧 Cookie 失效、成员 owner 资源互访 404、成员 usage/dashboard/files 为空等断言；令牌和密码都未写入日志。测试临时目录不接触 live data。
- 证据：[首启设置](evidence/v2.0-01-auth-setup.png) · [登录页面](evidence/v2.0-02-auth-login.png) · [设置后概览（旧数据保留）](evidence/v2.0-03-dashboard-after-setup.png)。

## 3. 场景模板库：从 “想做什么” 到可编辑 Agent

- 数据在 server/src/scenario-templates.ts；这是本项目原创中文模板，并非复制 Qoder 的文案。库版本 **2026-12-20.1**，9 模板，每模板 version 1。
- API：GET /api/console/templates 返回 data、categories（含 count）、version、note；所有路径需要本租户鉴权，模板只是目录元数据，不创建跨租户共享文件。POST /api/console/templates/:id/instantiate 可覆盖名称/合法 chat 模型（缺省用模板值），在当前 workspace 新建普通 Agent。未知模板 404；policy_restricted 或非 chat 模型 400；模板元数据写 metadata.template_id / template_version / library_version。
- 复用现有 Agent schema、版本历史、优化编辑、skills 绑定。不存在特权模板运行器：后续调用模型和沙箱走与手工 Agent 完全相同的 Runner。若模型名可用性变化，用户仍可在实例化时选择其他已就绪对话模型。
- 浏览器流程：/templates 可按分类/关键词筛选 → 查看详情（定位、工作流、交付物、边界、首任务、工具、完整 system prompt）→ 使用此模板 → 修改名称/模型 → 创建 Agent 并打开建会话向导 → 首项任务已经填在输入框，标题也带入，但**不会自动发送**。用户仍需选环境/记忆/预算并点创建，之后确认输入并点发送。
- 模板中的时间提示和安全边界是说明，不是系统强制 guarantee；实际能力受所选模型、工具、环境和预算上限约束。

| 模板 id | 名称 | 分类 | 默认模型 | 默认技能 |
|---|---|---|---|---|
| tpl_research_brief | 深度研究专家 | 调研分析 | deepseek:deepseek-flash | skl_report |
| tpl_data_analysis | 数据分析实验室 | 数据与标注 | opencode-go:deepseek-v4.1-flash | skl_report |
| tpl_label_quality | 数据标注质检员 | 数据与标注 | opencode-go:deepseek-v4.1-flash | 无 |
| tpl_code_review | 代码评审专家 | 编程研发 | opencode-go:deepseek-v4.1-flash | skl_review |
| tpl_content_studio | 内容创作工作台 | 办公协作 | opencode-go:qwen3.8-max | skl_report |
| tpl_project_pilot | 项目推进经理 | 办公协作 | opencode-go:deepseek-v4.1-flash | skl_report |
| tpl_support_kb | 客服知识库助手 | 办公协作 | opencode-go:deepseek-v4.1-flash | 无 |
| tpl_contract_review | 合同条款审阅官 | 合规审查 | opencode-go:deepseek-v4.1-flash | skl_report |
| tpl_incident_postmortem | 事故复盘指挥官 | 运维保障 | opencode-go:deepseek-v4.1-flash | 无 |

分类计数：调研分析 1、数据与标注 2、编程研发 1、办公协作 3、合规审查 1、运维保障 1。每模板统一有 4 段 workflow、至少 1 个 deliverables、guardrails、starter 首任务与原创 system prompt。合同模板明确仅辅助整理、不替代律师；研究模板要求在无来源时不虚构引用。

### 3.1 真实 Project Pilot 验收

通过真实 UI 选 tpl_project_pilot，将实例命名为 **“项目推进经理 · 官网发布验收”**（agent_fbf607fb8cee3e67650fc5e6）。向导选 env_fast、mem_default、预算 0.6 → 创建 sess_b107f8f5b6a046bd6a3cb88f 后确认首项任务仍只在 composer 里。发送后：

- 初次 0.6 预算在模型做出两次 Bash 日期/星期查询后以 budget_reached 停在 0.65 credits，没有文件；把预算提高到 4 后继续发送收尾要求，最终 status idle、stop_reason end_turn、总 **2.76 credits（预算 4 的 69%）**。该次演示记录了真实预算不是硬上限（冲过 0.6）；生产使用应留余量，见第 7 节。
- 最终合计 51 个事件，76346 input tokens、27466 output tokens，active_seconds 306（约 5 分 6 秒）；3 次 user.message，8 对 span.model_request_start/end，7 次工具调用与工具结果，均无最终未处理异常。历史里有一次模型生成过长工具参数被截断，Runner 将其作为错误工具结果返回并让模型续作/修正，保留可见记录，不隐藏原始失败。
- Console files 实际产出：project/plan.md **25349 B**，project/status-update.md **2904 B**（另有一个 project/ 目录项）。最终回复摘要说明 5 个里程碑 M1–M5、23 个任务、RACI、12 个风险、10 个待决策、12 个待确认问题；周报模板单列，未知负责人/日期标为待确认。这是真实模型生成的 artifacts，文档不把它声称为人工审核认可的商业结论。
- 本轮 9 个模板全在目录及 UI 中呈现；直接实测的默认模型代表包括 opencode-go:deepseek-v4.1-flash、opencode-go:qwen3.8-max、DeepSeek 官方 deepseek:deepseek-flash。不能把目录收录误读为 40 个模型已逐一完成业务评测。
- 证据：[模板 gallery](evidence/v2.1-01-templates-gallery.png) · [详情弹窗](evidence/v2.1-02-template-detail.png) · [建会话向导的预填](evidence/v2.1-03-template-new-session-prefilled.png) · [已建会话（未发送）](evidence/v2.1-04-template-session-prefilled.png) · [运行中](evidence/v2.1-05-template-session-running.png) · [最终交付](evidence/v2.1-06-template-session-final.png)。

## 4. Webhook 出站投递：outbox、签名、重试与 SSRF 防护

### 4.1 架构与不变量

v1.0 的 Webhook 只存配置。v2.1 把事件放入持久化 outbox，不在 HTTP 请求路径里直接等接收端。生产路径：

1. 创建/更新/归档资源、发送 user.message、runner 状态变化时，调用 emitWebhookEvent(workspaceId, type, resourceId)。它只处理支持的事件并对该工作区 enabled=1 且已订阅的每个端点各插一条 webhook_outbox（id whe_，attempts=0，max_attempts=3，status=pending，next_attempt_at=now）。事件名到 Qoder 风格业务名的映射：SSE session.status_running → session.status_run_started；session.status_idle → session.status_idled；rescheduled 同名。
2. 进程内 worker 按 YANGCLOUD_WEBHOOK_POLL_MS 轮询 due 行，逐条异步投递后写 webhook_deliveries（id whd_，webhook_id,event_id,event_type,attempt,status_code,ok,duration_ms,error,created_at），同时更新 outbox attempts、next_attempt_at、status、last_status、last_error、delivered_at 与端点 last_status、last_delivery_at、last_error。
3. 投递是 at-least-once 语义：成功后设置 delivered；超时/失败可能已到达接收端但本地未见响应，接收端应以信封 id（而不是每次尝试的时间戳）幂等。没有全局跨端点顺序承诺。
4. 删除端点停止后续投递，但不清已有投递审计；关掉 enabled 不留新的 outbox row，已 queued 的发送行为按已入队语义理解。v2.1 没有手工重放已 failed 的界面；修好接收端并重启开关只影响后续新事件。

**20 个可订阅业务事件**（Webhooks.tsx 与 webhooks.ts 的 allowlist 一致；生成其他事件名不会绕入 outbox）：

- Session：session.created、session.updated、session.archived、session.deleted、session.status_run_started、session.status_idled、session.status_rescheduled。
- Agent：agent.created、agent.updated、agent.archived。
- Deployment：deployment.created、deployment.updated、deployment.paused、deployment.unpaused。
- Environment：environment.created、environment.updated、environment.archived、environment.deleted。
- Memory Store：memory_store.created、memory_store.deleted。

默认订阅 session.status_idled。UI 的创建/编辑表单按 Session/Agent/Deployment/Environment/Memory Store 分组，事件描述用中文；未知事件名提交服务端 400。

### 4.2 请求格式与验签

POST 的 JSON 原始 body 示例语义：顶层 id（whe_）、created_at、type=event、data={id:resourceId,type:eventName}。请求头：

- Webhook-Id：与信封 id 一致，重试不变。
- Webhook-Timestamp：每次尝试刷新 Unix 秒级时间戳。
- Webhook-Signature：v1, + Base64(HMAC-SHA256(key, id + '.' + timestamp + '.' + rawBody))。key = 去掉 whsec_ 前缀的 secret 做 Base64 解码（Standard Webhooks v1）。
- Webhook-Event-Type：业务事件名；另有标准 content-type、content-length 与 User-Agent YangCloudAgents-Webhook/2.0。

接收方必须对**原始请求体**验签、检查时间戳在 ±5 分钟内（本实现生成新 timestamp）、校验签名，再按 Webhook-Id 幂等异步处理。UI 的 CodeBlock 提供 Node.js 验签示例（express.raw 场景），不依赖重新 JSON.stringify 的脆弱做法。不要仅凭 event type 执行副作用，要回查资源 ID 核对所属工作区和最新状态。

### 4.3 重试、暂停与 SSRF

- 2xx 即成功。非 2xx、网络错误、超时进入重试：最多 3 次总尝试；首次失败后随机 5–10 秒，再次失败后 10–20 秒。失败满 3 次 outbox 为 failed，端点仍 enabled=1 等后续新事件；不会把旧失败事件无限重试。
- 3xx **绝不自动跟随**：一次尝试后立即把端点 enabled=0 并设置 disabled_reason 为含重定向 HTTP 状态码的原因。编辑端点把开关打开并保存会清掉 disabled_reason，但不会重新投递历史 failed 行。其他非 2xx 或网络失败不会自动禁用。
- 每个端点独立 secret，创建时随机生成（whsec_...）；响应隐藏 secret 的后续展示由 UI 的掩码 + 复制按钮承担；secret 只应保存在接收端环境变量里。
- 目标 URL 只允许 http/https（长度 ≤2000 字符）。worker 做 DNS 解析并验证**所有解析地址**为公网，阻止 loopback、私网、CGNAT、链路本地、组播、IPv4 映射等非公网段；实际建立连接的 http(s).request 使用自定义 lookup 固定到已校验的地址，避免 DNS rebinding 的 TOCTOU。不跟随重定向，限制响应体读取，显式超时（默认 30 秒，可调 100–30000 ms），接收端收到的 body 是原始序列化 JSON。
- 仅本地验收时用环境变量 YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1 显式放开私网目标；**严禁把它带进生产进程**。本轮验收后已切换到不带此变量的安全进程（pid 96915；ps 检查该变量 absent），临时接收器 job 已停止，测试用 3 个 Webhook 端点已通过 UI 逐一删除。
- 数据库表：webhook_outbox 与 webhook_deliveries 随 db.ts create table if not exists 自动迁移；历史 v1 数据无需手工 SQL。worker 在 server/src/index.ts 的 startWebhookWorker 启动，SIGTERM 停止。单进程 SQLite 适合单节点生产化，不是外部分布式队列。

### 4.4 真实出站验收

使用本轮真实运行实例：在 admin 登录态创建 3 个指向本机 4321 的端点——运营通知 · 事件验收 (/ok)、自动化服务 · 重试重放验收 (/retry)、旧回调 · 重定向自动暂停 (/redirect)。首个通过 Webhooks UI 表单创建，另两个通过同源 console API 建作重试/重定向夹具；本地 Node 接收器记录 raw body 与 headers，打开 YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1 后观察 worker 真实 HTTP 投递。

| 验收点 | 真实观察 |
|---|---|
| 立即投递与幂等 id | /ok 共收到 4 次签名 POST（session.created 1 次、session.updated 2 次、session.status_idled 1 次）均返回 200；创建与更新事件被各订阅端点入队。每次信封 id 与 Webhook-Id 一致 |
| 重试成功 | /retry 对 session.updated 的同一 whe_f10c2bb474d613eb6f9ed8b1：第 1 次 500 / 0ms，第 2 次 500 / 3ms（约 8s 后），第 3 次 202 / 5ms（约 15s 后）；三次时间戳不同，Webhook-Id 与信封 id 不变；最后 delivered 且端点 enabled |
| 重定向自动暂停 | /redirect 第一次 HTTP 302 后只 1 次投递，enabled=false，disabled_reason 表明接收端返回重定向（HTTP 302），已自动暂停该 Webhook；不跟随 Location。UI 显示 “已自动暂停” 与原因 |
| 永远 500 的审计 | /alwaysfail 的三次尝试均被逐次记录、outbox failed、每行有 HTTP 500 与耗时；这类失败不自动 disable 端点（契约验收中覆盖） |
| 真实模型完成后 idle 事件 | 让 sess_00840ec2d5920b153d7b9c4a 运行一句最小中文回答后（qwen3.8-max，模型 credits 0.27、输入 1200/输出 55），worker 把 session.status_idled 真实投递到 /ok：delivery whd_2f71f6179a22a67b72bee67e，event whe_a12769eacb96e74c40b1dc47，attempt 1，HTTP 200，4ms，last_delivery_at=2026-12-19T17:40:09.910Z。接收器 17:40:09.909Z 收到 User-Agent YangCloudAgents-Webhook/2.0 的 POST |
| 独立验签 | .research/prod/verify-webhooks.mjs 用 Node crypto 对 .research/prod/webhook-receiver.log 的 8 条签名 POST 重新计算 HMAC：全部 valid，信封 id=Webhook-Id，时间戳当时在 300 秒内，重试的 3 个时间戳各不相同。日志还包括 1 条 GET readiness probe，不算投递 |
| UI 生命周期 | 通过 UI 完成编辑名称、重新开启并保存、关闭/开启 switch、打开“查看全部”投递历史 Modal，以及逐一删除三个端点并确认空列表。最终 /api/console/webhooks 返回 count 0，接收器 job 停止，安全默认进程重启。 |

**重试的显示细节**：投递历史界面把每次 attempt 显示成带时间、状态码、耗时、错误文本的行。审计含义是尝试记录而非一次请求只有一个结果——同一个 event id 出现 3 行并不等于重复创建资源。

**此前发现的真实问题及修复（供参考）**：v1.0 启动时 Webhook 只存储不发；这轮补 outbox。初版使用 fetch，随后在验收前改为 DNS 校验并 pin 地址、不跟随 redirect，以避免 DNS rebinding/SSRF 与重定向绕过私网校验。本机 receiver 的早期日志把重定向请求状态写成 200，那是脚本先记录后设置 302 的测试器具错误；真实投递结果由数据库/UI 的 HTTP 302 与 disabled_reason 确认。不要把测试器具 bug 写成产品通过 200。

**见证截图**：[重试与自动暂停](evidence/v2.1-07-webhooks-retries-and-paused.png) · [逐次投递历史 Modal](evidence/v2.1-08-webhook-delivery-history.png) · [新增 API Reference 分组](evidence/v2.1-09-api-reference-extensions.png)。Webhooks 页和投递历史 Modal 用 axe-core 4.10.2 WCAG2.2AA+best-practice 扫过：violations=[]（passes 37/38，color-contrast incomplete 4 项需人工确认），见 evidence/v2.1-axe-webhooks.json；不把它冒充完整认证。

## 5. v2.1 的自动化与真实回归

| 检查 | 命令 / 范围 | 结果 |
|---|---|---|
| 严格类型 | pnpm typecheck | exit 0 |
| 契约测试 | pnpm test：随机端口，隔离临时 data，无效 provider 占位 Key（防测试花真实预算），本地 HTTP 接收器 | 24 passed / 0 failed |
| 生产构建 | pnpm build（Vite 6.4.6） | exit 0；1864 modules；dist/assets/index-DL8ibZvJ.css 126.40 KB (gzip 26.49)；index-aBVXr4W5.js 683.16 KB (gzip 203.95)。仅 >500 KB 的 chunk 体积提示，无构建错 |
| live 健康 | GET http://127.0.0.1:4310/api/health | {ok:true,name:yangcloud,version:2.1.0,time:...}，无 Set-Cookie；默认安全进程 PID 96915；未设置 allow-private |
| 真实认证 | 浏览器首启 owner；重启升级旧数据保留；测试套件覆盖 HttpOnly/跨租户403/404/logout | 通过；所有环境用 owner cookie 或独立临时租户，无默认万能 cookie |
| 真实模板 | /templates 与 NewSessionModal UI → Project Pilot 完整 run | 9 模板可见；实例化+首任务预填未自动发送；最终 2.76 credits、2 份产物 |
| 真实 Webhook | 本地 HTTP receiver 与真实模型 session idle | 8 次签名 POST valid；3 次重试、1 次重定向自动暂停、status_idled 200；数据库outbox无待投递（验收后） |
| 浏览器 | 2048×1088 视口真实 admin 登录态；深链访问/交互 | 认证首启、模板流程、Webhook 流程全部通过；API Reference 新扩展组展开可读；没有以 UI 截图代替 API 实际请求 |

注：自动契约套件不调用真实模型，也不依赖 Docker 或用户 live 数据库；真实模型与浏览器结果来自本轮手工驱动的证据（原始终端输出、数据库、receiver log 与 PNG 在交付/开发记录，PNG 已复制到 docs/evidence）。v2.1 未引入新的前端测试框架；不要把静态构建成功当成全量浏览器自动化回归。

## 6. 部署、升级与运维清单

**运行要求**：macOS/Linux + Node 22（内置 node:sqlite）+ pnpm；要真实执行 Bash 工具还需要 Docker，并事先用 pnpm run sandbox 建好 yangcloud-sandbox:latest 镜像。不装新数据库或 Redis 服务。

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install            # 已有依赖时跳过
pnpm build              # 前端 dist（控制台页面）
pnpm start              # 默认 http://127.0.0.1:4310，或开发 pnpm run dev (tsx)
```

- 首次访问 /api/auth/status 为 setupRequired:true；打开浏览器完成 owner 设置。登录后到 API Keys 页面给程序发 Key。新用户/新工作区可以通过登录页注册；如果不想暴露注册入口，应把此单节点放本地或网关后，并限制注册入口（v2.1 没内置邀请式关闭开关，这是已知边界）。
- 持久数据默认在 ./data（SQLite + data/workspaces 文件 + data/shared）。用环境变量 YANGCLOUD_DATA_DIR 指向其他路径隔离。备份要在停写窗口复制整个 data；v1→v2.1 升级前本轮已实际备份到 ../yangcloud-v1-backup-20261220（4.4 MB 旧数据）。不要把它作为唯一长期备份。
- 端口/HOST 可配置（server/src/index.ts 支持 PORT / HOST）。默认只绑定 127.0.0.1，默认不要把 4310 暴露到公网。若用 HTTPS 反代，需设置 YANGCLOUD_COOKIE_SECURE=1，反代要正确设 Origin/Forwarded 头，并自行加限流、TLS、日志、备份、进程守护；这些不是内置的。
- 关键 env：OPENCODE_GO_API_KEY、DEEPSEEK_API_KEY（本机未给 env 时可从用户 DSH credentials 读；不得写入前端/日志/仓库）；YANGCLOUD_COOKIE_SECURE=1；webhook 的 YANGCLOUD_WEBHOOK_ALLOW_PRIVATE 仅限本地验收，默认未设置；可选 YANGCLOUD_WEBHOOK_POLL_MS（默认1000，最小20）、YANGCLOUD_WEBHOOK_TIMEOUT_MS（默认30000，夹在100–30000）、YANGCLOUD_WEBHOOK_RETRY_SCALE（默认1，测试加速用）。改服务端 env 后要重启进程（tsx 不热重载）。
- 数据库 24 条契约测试使用随机临时 data dir，不会污染 live 数据。live 验收 Webhook 端点已清理，测试仪 job 已停止；当前演示数据保留 5 agents / 6 sessions / 0 running 供用户查看真实产出。不要公开你的 data/、.credentials、登录密码或 API key 备份。
- 版本布尔与文件：package.json v2.1.0、/api/health version 2.1.0、sidebar v2.1、AuthPage footer v2.1。提交本轮的 git 变更后以 git log 的最新 release 提交为准。README 是当前入口；1–7 文档是 v1.0 历史快照（已加顶部提示），不把旧的无认证/只存 Webhook 描述当当前事实。

## 7. 尚未完成与后续优先级（诚实清单）

1. **不是多副本高可用**：node:sqlite 单写者、进程内 outbox worker 与 runner、没有外部队列/租约/故障切换；重启恢复 queued turn 与 due webhook 是单节点级，不承诺 exactly-once。公开上线前优先外置 Postgres/消息队列/对象存储、备份与故障演练，或明确固定单节点维护窗口。
2. **身份还缺生产操作面**：没有邀请/成员管理 UI、多 membership 切换（当前登录取最早 membership）、找回密码/邮箱验证/2FA/SSO/SCIM、会话/设备管理、安全审计流、全站限流/异常检测。owner/member 字段不等于已实施权限矩阵；未知或跨租户 id 已返回 404。
3. **预算非硬上限**：runner 在下一步模型调用前检查已花 credits 是否达 cap；一次调用的收费可能把总额推到 cap 之上（实测 0.6 到 0.65 后停止）。要严格额度需要调用前预留/预估、模型网关硬拦截与账本原子扣减，不能把当前字段宣传为财务封顶。
4. **runtime credits 仍为 0**：当前 total_credits 只反映 model credits（1 credit=USD 0.01 list cost 的四舍五入/向下口径见 ADR 0004），sandbox_runtime_credits=0、tool_credits={}；没有充值/发票/税务/退款/套餐。可作开发用量台账，不能作对外计费依据。
5. **模型目录全部可发现，但不是全部逐一实跑**：OpenCode Go 38 条目录 = 28 个可用 chat + 2 个 policy_restricted + 5 decision + 3 embedding；DeepSeek 官方 2 chat。v2.1 实际代表性跑过 DeepSeek V4.1 Flash 1214、Qwen3.8 Max、DeepSeek 官方 V4.1 Flash；其他可用 chat 未逐模型完成同一类真实 E2E，也不能保证上游随时可用。policy_restricted 不绕过。
6. **Qoder Home 三个 vertical 场景没有完全复刻**：Craft Studio 创作工作台、Label Lab 数据集批量标注/导出、Agentic Teams 看板/知识库尚未实现成专用产品。场景模板只是一部分精神上的可运行落地；它们是 YangCloud 自己的产品，不是 Forward API 兼容。Qoder Forward、企业空间、Service Accounts、Channels、Craft/Label/Teams 仍 non-goal。
7. **浏览器自动化与前端测试不足**：24 项契约/集成测试主要覆盖 HTTP 后端；真实 UI 靠本轮手工驱动+axe/尺寸检查。没有 CI 截图 diff、跨浏览器矩阵、读屏人工认证或长期性能/并发压测。Webhook 的强一致 e2e 只在受控本地验收跑过；对公网端点、真实 TLS、慢客户端与大规模重试队列未有负载证据。未把 Webhooks 页/历史 Modal 的 axe incomplete 的 4 条都人工判为合规。
8. **UI 仍有可提升处**：模板详情内容是高密度 info card，移动端比 desktop 拥挤；模板引用技能默认依赖种子 skl_report/skl_review，删掉技能后模板可实例化但体验会降级；侧栏 auth 账号区没有切换工作区/改变密码的入口。下阶段优先真正多租户团队管理和可观测/运行队列，再考虑垂直工作台。

## 8. 本轮变更文件与文档索引

- 后端：server/src/auth.ts、tenant.ts、db.ts（identity + webhook outbox 表）、api.ts（/api/auth/*、模板、Webhook CRUD、收窄的鉴权）、webhooks.ts、scenario-templates.ts、index.ts（worker 启停）、runner.ts（状态映射/取消）、gateway.ts、server/src/serialize.ts。
- 前端：web/src/pages/AuthPage.tsx、Templates.tsx、Webhooks.tsx、NewSessionModal.tsx、SessionDetail.tsx、Sessions.tsx、Overview.tsx、ApiReference.tsx；App.tsx、store.tsx、api.ts、types.ts、components.tsx、styles.css。
- 测试：tests/contract.test.ts 24 项（新增身份/首启/隔离/登出/模板/Webhook outbox/重试/redirect/签名验证；以前的 18 项保留语义并适配 Cookie 登录）。
- ADR：[0010 账号、服务端会话与工作区隔离](adr/0010-accounts-workspaces-session-cookie.md) · [0011 场景模板库](adr/0011-scenario-template-library.md) · [0012 Webhook outbox 与安全投递](adr/0012-webhook-outbox-delivery.md) · [ADR 索引](adr/README.md)。
- 当前入口：[README](../README.md)。v1.0 历史：[01](01-PRODUCT.md) · [02](02-ARCHITECTURE.md) · [03](03-INTERACTION-DESIGN.md) · [04](04-API-AND-COMPATIBILITY.md) · [05](05-TEST-ACCEPTANCE.md) · [06](06-DEVELOPMENT-LOG.md) · [07](07-SELF-AUDIT.md)。它们顶部已标为历史；本文件补足 v2.1 的实际范围与证据。
- 本文件所述的 v2.1 验证是在 v1.0 验收之后的独立轮次；v1.0 的 18 项历史记录不改写，其新的当前数字以本文件和 README 为准。
