# YangCloud 文档中心

> **v4.13.0 · 文档基线 2026-12-21**
> 所有项目文档从这里进入。本机地址：http://127.0.0.1:4310（默认只绑定回环）；经 tailnet 授权的 HTTPS 入口：https://macmac-mini.tail3ee325.ts.net/ （仅 tailnet，无公网 Funnel，设备需登录 Tailscale，见 [ADR-0026](./decisions/0026-remote-access-tailnet.md)）。另有独立可按需启用的公网 FRP HTTPS 入口：https://47-93-83-205.sslip.io/ （关闭公开注册、Secure Cookie/HSTS；浏览器无需装 frpc/Tailscale；依赖自有云服务器、sslip.io DNS 与 Caddy，见 [公网访问指南](./guide/public-access.md) 和 [ADR-0030](./decisions/0030-frp-public-access.md)）。

**YangCloud 是一个可本地运行、单节点自托管的云 Agent 平台：每会话独立 Docker 沙箱内运行 Agent Runtime、模型循环、全部工具（Bash/Read/Write/Edit/Glob/Grep）与按需激活的 Skill 文件包；宿主控制面拥有身份、租户、事件、计费与真实 provider key，容器只凭每 turn 短期 capability 访问宿主 Model Gateway，由外部 OpenCode Go/DeepSeek 模型服务完成推理。** v2.5.0 起 Environment 可声明 apt/pip/npm 包、`setup_script` 与 `startup_script`，工作目录对齐 `/data`，宿主仍是轮末投影。v2.6.0 加入完整工具轮检查点、卷抢救、内容指纹资产复用与有界关闭；v2.7.0 用 SQLite `workspace_authoritative_at` 持久化工作区权威状态并加入进程级 FIFO 有界并发闸门；v2.8.0 加入端到端图片输入。**v2.9.0 加入控制台沙箱终端：同一工作区会话的空闲容器可由已认证用户经 WebSocket/PTY 进入，使用 uid1000、会话互斥、资源限额、审计元数据与显式断开回执；终端与 Agent 共享 `/data`，通过原有工作区权威协议交接**。**v3.0.0 加固控制台交互与视觉可访问性**：Modal 焦点栈与归还、受控键盘菜单、页内确认、触控目标、关键对比度、滚动区域语义与窄屏最近会话布局；不改变后端 API、数据模型或沙箱边界。**v4.0.0 是独立品牌版本**：控制台、对外文档、API 边界与示例统一使用 YangCloud 自有名称、路径与中文说明，不引用其他平台品牌、Logo 或外链；升级时 Skill 来源枚举与上游错误状态字段有受控变更，见[独立品牌发布 ADR](./decisions/0024-independent-yangcloud-release.md)。**v4.1.0 统一控制台服务端分页**：所有集合列表使用 1 起页码与每页条数、明确的页数/总数和上一页/下一页，共享分页器适配桌面与手机，完整规则、限制及验收见[统一分页 ADR](./decisions/0025-console-list-pagination.md)。**v4.2.0 加固远程访问**：`pnpm start:remote` 默认关闭公开注册、Secure Cookie 与 HSTS，Tailscale Serve 仅在 tailnet 内终止 HTTPS 并代理回环入口，不启用公网 Funnel；可逆 CLI 负责状态/健康/启停自有代理，选择、风险与验收见 [ADR-0026](./decisions/0026-remote-access-tailnet.md)。**v4.3.0 加入 Agent 编辑器 AI 辅助写提示词**：从零起草或基于现有草稿优化，宿主临时 SSE 经 Model Gateway 调用可用模型；预览可编辑、显式应用/替换确认、仍需保存，成功调用独立记账且草稿不落库，详见 [ADR-0027](./decisions/0027-ai-prompt-writing.md) 与[提示词辅助 API](./reference/api-prompt-assist.md)。**v4.4.0 加固未保存工作与浏览器本地草稿**：共享离开守卫、Modal 关闭确认与注销保护拦截会丢失内存编辑的操作，不自动保存；会话 Composer 的纯文字以工作区/查看者/会话作用域保存在 `localStorage`，250 ms 防抖、SPA 卸载冲刷、重载恢复、失败警告，附件不在草稿中；详见 [ADR-0028](./decisions/0028-unsaved-work-local-drafts.md)与[用户指南的会话与本地草稿说明](./guide/user-guide.md#会话与本地草稿)。**v4.5.0 加入架构透视**：从真实运行的请求、编排、Runtime、模型网关、工具、工作区同步、部署与 Webhook 边界投影出五层实时拓扑；同页提供节点透视、节律、排行、会话轨迹与可分页调用流水。观测是单进程有界内存元数据，重启或淘汰即失，不是账单权威、持久追踪后端或跨租户全机地图；详见[架构透视说明](./architecture/architecture-perspective.md)与 [ADR-0029](./decisions/0029-architecture-perspective.md)。**v4.6.0 增加可选 FRP 公网 HTTPS 入口**：本机仍... (line truncated to 2000 chars)

**v4.7.0 完善 macOS 登录后的自启动与分层自检**：`scripts/local-boot.mjs` 提供 doctor/install/enable/boot/uninstall，让用户登录期的 LaunchAgent 按 Docker → YangCloud 本地健康与加固 → 自有 frpc → 公网版本一致恢复；状态写最近一次结果，失败有阶段可查，不重启 Docker、不删除卷。受保护目录（本轮为 `~/Desktop`）会被 TCC 拦住，所以代码与数据实际位于 `~/YangCloud/yangcloud`，桌面旧路径仅符号链接；助手用跨用户迁移拒绝而不是关闭隐私保护。只保证登录会话，不等同未登录 root LaunchDaemon、物理重启或 Docker 退出恢复验收。见[本地自启动运维](./operations/local-autostart.md)与 [ADR-0031](./decisions/0031-local-login-bootstrap.md)。

**v4.13.0 手动立即回收空闲沙箱**：会话侧栏在空闲且沙箱运行时提供按需回收按钮，先确认临时进程/未保存内存状态丢失，而历史、宿主工作区与命名卷保留；`POST /api/v1/cloud/sessions/:id/sandbox/reclaim` 不依赖 TTL，`TTL=0` 仍可用。复用生命周期锁与条件写回，回合忙/活跃终端/同步中返回 409，已回收重复调用为幂等 200；事件以 `trigger=manual|idle_timeout` 区分，下一次消息/终端透明复活。不是配额、批量清空、卷删除或 HA。见[手动回收架构](./architecture/manual-sandbox-reclaim.md)与 [ADR-0037](./decisions/0037-manual-idle-sandbox-reclaim.md)。

**v4.12.0 API Key 有效期与轮换**：新建可选 30/90/365 天**v4.12.0 API Key 有效期与轮换**：新建可选 30/90/365 天（界面默认 90 天）或永不过期，API 也接受可选 `expires_in_days` 1–365 天/null；省略与 null 均永不过期，旧库迁移保持既有 Key 为 NULL。到期检查在服务端认证路径执行，过期返回 401 且不推进最近使用时间。轮换删除旧行并生成同名新 id/token，旧 Key 立即失效；省略天数保留原绝对期限、null 清除、显式天数从本次重算。共享自绘 Select 选择期限，明文只在创建/轮换的一次性 Modal 显示，过期行保留可轮换/撤销。无宽限双 Key、自动续期、通知或 scope 变动；见[API Key 生命周期架构](./architecture/api-key-lifecycle.md)与 [ADR-0036](./decisions/0036-api-key-lifecycle.md)。

**v4.11.0 账号与安全：登录设备管理、选择性撤销与密码更新**：左下角账号卡进入 `/account`（配置组也可达），只列出当前用户自己的有效登录会话，当前设备优先，每页可选 5/10/20；显示设备、最近活动、工作区角色与到期时间，不展示令牌或哈希。可撤销单个会话或其余所有会话，当前 Cookie 不轮换。服务端撤销立即拒绝旧令牌，并按认证会话 id 关闭已有沙箱终端（`auth_session_revoked`）。改密需当前密码，新密码 8–200 且不得与当前相同，与登录共享用户名限速；成功后撤销全部旧会话并轮换当前 Cookie，旧密码与旧会话失效，当前浏览器保持登录。无忘记密码/邮件恢复、管理员代改、2FA、SSO 或设备认证；UA/IP 仅作线索。见[账号安全架构](./architecture/account-security.md)、[ADR-0035](./decisions/0035-account-sessions-password.md)与[真实隔离验收](./evidence/v4.11.0-account-security-live.json)。

**v4.10.0 工作区协作：邀请链接、实时角色与工作区切换**：owner 可在「工作区与成员」新建 7 天、一次性、可撤销的邀请（成员或所有者角色、可选备注），链接用 URL 片段携带原文且只显示一次，不发邮件；闭站注册仍关闭时，有效邀请允许创建账号或已有账号登录后确认加入。成员只见只读名册；owner 可调整角色、移除或撤销，不能移除自己或因最后 owner 受阻而离开。被移出/离开即撤销该工作区登录会话与终端；无其他 membership 时自动得到独立个人工作区。登录后可切到任一自己在册工作区，每次切换轮换 Cookie。成员共享同一工作区的所有资源与用量，角色只分 owner/member；不等同资源级 ACL、SSO 或按用户成本。见 [ADR-0034](./decisions/0034-workspace-collaboration.md)、[协作架构](./architecture/workspace-collaboration.md)与[验收报告](./verification/acceptance-report.md)。

**v4.9.0 Credits 口径统一与按用途核对**：概览与用量页的最高层 Credits 数字都取模型调用账本 `usage.credits`；用量页用「按用途核对 Credits」把总额拆为 Agent 会话、提示词辅助及有来源说明的占比，解释为什么会话快照之和可能更低。`by_category` 由当前工作区账本聚合，`/usage` 与 `/dashboard` 同源；会话 `usage.total_credits` 快照、预算与旧 `totals.credits` 兼容字段不改。概览按 UTC 日期绘制并让 7 天图脚使用同一组 7 天读数。不改数据库 schema、价格、供应商或模型；详见 [ADR-0033](./decisions/0033-usage-credit-reconciliation.md)与[验收报告](./verification/acceptance-report.md)。

**v4.8.0 沙箱空闲自动回收与按需复活**：正常空闲会话的内置容器达到可配置阈值（默认 30 分钟，`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 停用）后清扫回收，只删 `yc-sbx-<sid>` 容器，保留宿主权威工作区和 named `/data` 卷。下一消息或打开终端时透明复活新容器继续原工作区，写持久回收/复活事件并在侧栏显示沙箱生命周期状态。只在无活跃 turn、终端租约和同步权威标记时、经单会话短锁与 SQL 条件重查回收；不是按内存压力淘汰、卷清理、跨节点协调或 HA。见[沙箱生命周期](./architecture/sandbox-lifecycle.md)、[配置参考](./reference/configuration.md)与 [ADR-0032](./decisions/0032-sandbox-recycle-revive.md)。

**按任务查阅的文档分层（本轮深化）**：想设计一个可靠的 Agent，从[Agent 编写指南](./guide/agent-authoring.md)的系统提示、工具白名单、技能固定与版本回滚读起；需要装系统包、写 setup/startup 或定位启动错误，读[环境配置手册](./guide/environment-cookbook.md)；会话卡住、请求取消或需要故障恢复，读[会话可靠性与恢复](./guide/session-reliability.md)；想把定时运行、事件通知与密钥接入接成稳定流程，读[自动化与集成实践](./guide/automation-recipes.md)。控制台各页的数字、按钮、失败提示按[控制台字段与操作指南](./guide/console-field-guide.md)解释，经 Tailscale 访问按[远程访问指南](./guide/remote-access.md)；直接经公网访问，见[公网访问指南](./guide/public-access.md)，具体云主机部署/轮换/撤销看[FRP 公网入口运维](./operations/frp-public-access.md)。调用接口时从[API 入口](./reference/api.md)进入：[通用约定](./reference/api-conventions.md)先解释认证、错误、分页与幂等边界，随后按 [Agents](./reference/api-agents.md)、[Sessions](./reference/api-sessions.md)、[事件与流式](./reference/api-events-and-streaming.md)、[Environments](./reference/api-environments.md)、[Skills](./reference/api-skills.md)、[记忆与文件](./reference/api-memory-and-files.md)、[部署、API Key 与 Webhook](./reference/api-automation.md) 与 [控制台 API](./reference/console-api.md) 查字段、示例与失败分支。这些页面按 v4.3.0–v4.5.0 实现核对，不把预留字段或外部产品能力写成已支持；架构透视的只读快照与控制台其他 API 见[控制台 API](./reference/console-api.md)，真实调用边界与内存限制见[架构透视说明](./architecture/architecture-perspective.md)；v4.4 的离开确认与本地文字草稿边界见 [ADR-0028](./decisions/0028-unsaved-work-local-drafts.md)；AI 起草/改写按[提示词辅助 API](./reference/api-prompt-assist.md)与[Agent 编写指南](./guide/agent-authoring.md)操作。

![YangCloud 文档地图：从入口、指南到设计、架构、验证和决策](./diagrams/01-document-map.png)

*图 1 · v2.2 文档地图（[可缩放 SVG](./diagrams/01-document-map.svg)）；阅读路线仍适用，架构细节以当前正文为准。*

## 我想……

| 你的目标 | 从这里开始 | 预计 |
|---|---|---:|
| 把本机实例跑起来、创建第一个 Agent，走通首个环境/会话/产物 | [快速开始](./guide/quickstart.md) | 10–20 分钟 |
| 按任务从 API 做完环境准备 → Agent → 会话 → 验收，并处理重试/恢复 | [任务型教程：从 API 到可验收产物](./guide/task-walkthrough.md) | 20 分钟 |
| 作为使用者操作控制台、理解每个页面 | [用户指南](./guide/user-guide.md) | 15 分钟 |
| 搞清 Agent、Session、Turn、Event、credits 等名词 | [核心概念](./guide/concepts.md) | 8 分钟 |
| 写好一个系统提示、选模型、限制工具、绑定技能并安全迭代 | [Agent 编写指南](./guide/agent-authoring.md) | 20 分钟 |
| 配置镜像、apt/pip/npm 包与 setup/startup，定位环境初始化失败 | [环境配置手册](./guide/environment-cookbook.md) | 15 分钟 |
| 会话运行中取消、断线后重连、处理重试/预算/重启恢复与排障 | [会话可靠性与恢复](./guide/session-reliability.md) | 15 分钟 |
| 把定时部署、Webhook 通知、密钥轮换与脚本接入做成可核对流程 | [自动化与集成实践](./guide/automation-recipes.md) | 15 分钟 |
| 看懂控制台的按钮、状态、数值和错误提示分别意味着什么 | [控制台字段与操作指南](./guide/console-field-guide.md) | 12 分钟 |
| 用 AI 起草或优化系统提示词，明确应用、保存与计费边界 | [Agent 编写指南：提示词写作辅助](./guide/agent-authoring.md) · [提示词辅助 API](./reference/api-prompt-assist.md) | 10 分钟 |
| 在手机/其他 tailnet 设备打开加固 HTTPS 入口，安全启停与验收 | [远程访问指南](./guide/remote-access.md) | 10 分钟 |
| 邀请协作者、管理成员角色、切到自己加入的工作区 | [工作区协作：邀请、角色与切换](./architecture/workspace-collaboration.md) · [ADR-0034](./decisions/0034-workspace-collaboration.md) | 8 分钟 |
| 立即释放一个空闲会话沙箱而保留工作区文件，理解确认、守卫与重复调用 | [手动立即回收空闲沙箱](./architecture/manual-sandbox-reclaim.md) · [ADR-0037](./decisions/0037-manual-idle-sandbox-reclaim.md) | 6 分钟 |
| 给脚本或 CI 创建会到期的 Key| 给脚本或 CI 创建会到期的 Key、立即轮换旧凭据并理解 401 与不可回滚 | [API Key 生命周期](./architecture/api-key-lifecycle.md) · [ADR-0036](./decisions/0036-api-key-lifecycle.md) | 8 分钟 |
| 管理自己登录的浏览器、撤销旧设备、更新密码并了解失败锁定与旧会话失效 | [账号与安全：登录设备与密码](./architecture/account-security.md) · [ADR-0035](./decisions/0035-account-sessions-password.md) | 8 分钟 |
| 从手机/外网经自有云主机的 FRP 公网 HTTPS 打开，安全查看、启停与理解风险 | [公网访问指南](./guide/public-access.md) | 10 分钟 |
| 看空闲容器何时自动回收、怎样透明复活，查状态、阈值和同步/忙碌竞态 | [沙箱生命周期](./architecture/sandbox-lifecycle.md) · [ADR-0032](./decisions/0032-sandbox-recycle-revive.md) | 8 分钟 |
| 配置登录期 Docker→YangCloud→frpc 自启动，查健康摘要或失败阶段，理解隐私保护与迁移边界 | [本地登录自启动与自检](./operations/local-autostart.md) · [ADR-0031](./decisions/0031-local-login-bootstrap.md) | 10 分钟 |
| 理解为什么这样设计、界面怎么来的 | [产品设计](./design/product-design.md) · [控制台设计](./design/console-design.md) | 20 分钟 |
| 看系统结构、沙箱边界、终端入口、数据模型与一次运行的全过程 | [系统总览](./architecture/system-overview.md) · [沙箱运行时架构](./architecture/sandbox-runtime.md) · [控制台终端架构](./architecture/console-terminal.md) · [运行时流程](./architecture/runtime-flows.md) · [数据模型](./architecture/data-model.md) | 35 分钟 |
| 看懂实时调用路径、错误边、节律、会话轨迹与调用流水，理解内存留驻边界 | [架构透视：从真实调用到实时拓扑](./architecture/architecture-perspective.md) · [ADR-0029](./decisions/0029-architecture-perspective.md) | 12 分钟 |
| 调用 API、看认证/分页/SSE 规则 | [API 参考](./reference/api.md) · [API 通用约定](./reference/api-conventions.md) · [安全模型](./reference/security-model.md) | 20 分钟 |
| 按资源查请求体、响应字段、状态机、错误码与完整示例 | [Agents](./reference/api-agents.md) · [Sessions](./reference/api-sessions.md) · [事件与流式](./reference/api-events-and-streaming.md) · [Environments](./reference/api-environments.md) · [Skills](./reference/api-skills.md) · [记忆与文件](./reference/api-memory-and-files.md) · [部署/Key/Webhook](./reference/api-automation.md) · [控制台 API](./reference/console-api.md) | 按需 |
| 接口报错了，想知道「为什么失败、能不能重试、怎么排查」 | [API 错误与排查](./reference/api-errors.md) | 10 分钟 |
| 修改代码、了解模块边界与前端组件化 | [模块边界](./architecture/module-boundaries.md) · [前端架构](./architecture/frontend-architecture.md) | 20 分钟 |
| 部署、升级、备份或排障，处理故障与恢复 | [部署与升级](./operations/deployment-and-upgrade.md) · [运行手册](./operations/runbook.md) · [FRP 公网入口运维](./operations/frp-public-access.md) · [本地登录自启动与自检](./operations/local-autostart.md) | 按需 |
| 验证交付、追溯一条证据来自哪次真实验收 | [测试策略](./verification/test-strategy.md) · [验收报告](./verification/acceptance-report.md) · [证据图库](./verification/evidence-gallery.md) | 15 分钟 |
| 了解版本演进、当前边界与下一步 | [版本历程](./history/timeline.md) · [边界与路线](./history/roadmap-and-limits.md) · [ADR 索引](./decisions/README.md) | 15 分钟 |

## 当前版本一目了然

| 维度 | v4.13.0 当前事实基线（执行能力承接 v2.9.0） |
|---|---|
| 产品面 | 自托管账号/工作区隔离；9 个场景模板／6 类；21 个控制台页面路由；版本化技能包按需激活并安装到沙箱；Environment 新建/编辑/归档与 packages/setup/startup；API Key；部署定时；文件轮末投影；Webhook；系统可观测；崩溃恢复与有限并发准入；v2.8 图片上传与 Composer 缩略预览、持久用户图片消息、按需读取沙箱附件；**v2.9 懒加载 xterm 沙箱终端面板、同源 Cookie WebSocket、手动断开同步回执与 Agent 回读**；**v4.10.0 加入真实共用的工作区：owner 以一次性邀请链接带入成员、管理 owner/member 角色和移除；成员可退出、切换多工作区，被撤销时会话与终端失效。****v4.11.0 增加 `/account` 账号与安全：本人登录会话管理、单行/其余会话撤销与改密，旧会话与终端随之失效。****v4.12.0 为 API Key 增加可选 30/90/365 天到期或永不过期、认证时强制检查与一次性轮换。****v4.13.0 增加手动立即回收空闲沙箱：确认后只移除容器，保留历史、宿主工作区与命名卷，下条消息或终端透明复活；不依赖 TTL，忙/终端/同步中拒绝。**资源按工作区共享，无资源级 ACL/SSO/邮件投递；不含音视频/文档输入、附件 GC 或终端录制回放；v3.0 在既有 18 路由内加固焦点管理、菜单、确认流程、触控与可读性，不新增业务路由；**v4.5.0 新增只读架构透视 `/architecture`：从真实运行元数据投影控制台→API→编排→沙箱 Runtime→网关→服务商→工具/工作区/调度/Webhook 的已观测五层拓扑，配实时流线、节点透视、节律柱图、模型/工具/服务商排行、会话轨迹与可分页调用流水**；**v4.1.0 为集合列表增加统一服务端分页、共享分页器、页大小选择与总览的有界预览入口**；v4.2.0 增加仅 tailnet 的 Tailscale Serve HTTPS 远程入口、可关闭注册与 Secure Cookie/HSTS 加固启动、姿态摘要和可逆 CLI，不启用公网 Funnel、不改变本机默认入口；**v4.3.0 在智能体新建/编辑页增加 AI 辅助写提示词**：宿主临时 SSE、写入草稿仅预览不落库、显式应用与替换确认、成功调用 `category=prompt_assist` 独立计入总用量且不计入会话预算，不改变执行沙箱；**v4.4.0 增加共享未保存修改离开守卫与嵌套关闭确认、按工作区/查看者/会话作用域隔离的 Composer 纯文字本地草稿（250 ms 防抖、SPA 卸载冲刷、恢复/失败状态、每作用域 20 段×200,000 字符），显式确认不自动保存，草稿不变成服务端消息/事件/用量**；**v4.6.0 增加可选公网 FRP HTTPS 入口**：`https://47-93-83-205.sslip.io/` 经云主机 Caddy 终止浏览器 TLS、frps/frpc 隧道回本机回环 `4310`；frpc 控制走 WSS 443 且需私有 CA 签发的客户端证书。应用仍 `pnpm start:remote` 关闭注册、Secure Cookie、HSTS，`frp-access.mjs status/doctor/enable/disable` 只加载/卸载自有 LaunchAgent，`disable` 不删数据、不自动改远端。**v4.7.0 增加 macOS 登录期自启动与分层自检**：Docker Desktop→`com.yangcloud.server`→本地健康与加固→`com.yangcloud.frpc`→公网版本一致，`com.yangcloud.boot` 每 60 秒执行最近状态写盘与失败阶段记录，`doctor --json` 12 项检查。用户登录会话级，不保证未登录 LaunchDaemon、不重启 Docker；受保护运行目录安装前拒绝，本机真实代码与数据已迁到 `~/YangCloud/yangcloud`。不是自动云部署、HA、MFA/WAF 或匿名注册门户 |
| 沙箱生命周期（v4.8.0） | 只在无活跃 turn、终端租约和 `workspace_authoritative_at` 权威标记时空闲计时；默认 TTL 30 分钟，`0` 关闭，清扫默认 60 秒，单会话短锁 + CAS 再查。到期只 `docker rm -f` 容器，保留宿主投影与 named volume；下一消息/终端透明建新容器续用原工作区，`session.sandbox` DTO 与回收/复活事件供控制台显示；不按内存压力淘汰、不删卷；归属限当前实例标签或严格同库会话 id + 容器名的搬迁前 legacy 标签，绝不全局清扫任意实例 | [沙箱生命周期](./architecture/sandbox-lifecycle.md) · [ADR-0032](./decisions/0032-sandbox-recycle-revive.md) · [真实回收证据](./evidence/v4.8.0-lifecycle-live.json) · [只读生产接管证据](./evidence/v4.8.0-lifecycle-relocation.json) |
| 模型 | 目录 **40 条**：OpenCode Go 38（28 个可用 chat + 2 个 policy_restricted + 5 decision + 3 embedding）＋ DeepSeek 官方 2 个 chat。共 30 条可选对话模型；v2.4.0–v2.8.0 真实验收使用 OpenCode Go 的 `deepseek-v4.1-flash`，仅代表该模型，不是 40 条逐一实测；v2.8 通过真实控制台完成两轮带图对话；v4.3.0 提示词辅助真实验收同样只代表 OpenCode Go `deepseek-v4.1-flash`（桌面/手机各 26 项检查、成功调用 0.13/0.19 credits），不代表全部模型写作质量；v4.5.0 实时拓扑现场用 OpenCode Go `deepseek-v4.1-flash` 完成一次 `Bash printf` 回合（服务商调用排行显示 2 次、0.05 credits；只代表该路径），不以架构图推断模型质量；v4.4.0 真实 Chrome 只验证离开守卫与本地文字草稿，不调用模型，草稿为 QA 合成输入 |
| 运行 | 每 Session 独立 Docker 沙箱（revision 5；可写容器 rootfs 供受信装包，`/opt/yangcloud` 与 `/tmp` tmpfs，named volume `/data`、`/workspace` 兼容链接）；Agent Runtime 在容器内跑模型循环、六类工具、Skill 文件与 Environment 准备；root 跑可信 Runtime/装包，环境脚本与成功 startup 服务 uid1001，工具 uid1000；模型经宿主内部 Model Gateway，容器只持短期 capability。v2.6 完整工具轮检查点、卷抢救、资产复用与关闭宽限；v2.7 持久 marker 判定卷/宿主权威，默认最多 4 个活跃 turn，FIFO 排队且关闭唤醒取消；**v2.9 控制台终端在同容器以 uid1000 运行独立 PTY，复用权威 marker，活动时与 Agent/归档/预算改/Files 写互斥；默认最多 4 个活跃终端，审计不含 IO**。v4.3 提示词辅助是宿主侧有界文本生成：两消息无工具、不读技能正文/会话/文件、不创建沙箱或会话，内容不持久化。工具至少一次而非 exactly-once；宿主仍然是轮末发布、非实时 Files API |
| 计量 | 每次模型调用写入 `usage_ledger`；1 credit = USD $0.01 模型 list cost；Session 的 `total_credits` 是权威快照；预算为**软上限**（可在下次调用前超一格）；runtime/tool credits 仍为 0。v4.3 成功提示词辅助写 `category=prompt_assist`、会话/智能体/turn 为空、独立累计总用量不扣会话预算；失败与正常中止不写账本，上游完成后才到的停止竞态不能撤回已记行；v4.5.0 架构透视是只读旁路观测，不是账单权威，不写账本/事件，也不改变软预算；拓扑中 credits 排行来自实际模型调用元数据，权威仍以账本和 Session 用量快照为准 |
| 架构 | 单节点 Express 5 + Node 原生 SQLite + React 19 + Docker + `ws`/`node-pty`/xterm；**142 个模块、0 本地环、0 分层违规**；30 项契约（含账本用途对账、架构透视认证/窗口/租户隔离）+ 7 项架构聚集、有界留驻与取消清理 + 9 项 Skill + 15 项 Runtime（10 真实 Docker + 5 纯逻辑/SQLite）+ 5 项媒体（含 1 真实 Docker Runtime）+ **2 项终端（1 纯逻辑 + 1 真实 Docker/服务进程 PTY 生命周期）** + **1 项远程加固** + **9 项提示词辅助** + **10 项本地草稿 codec** + **32 项 FRP CLI/失败关闭/脱敏/远端姿态自动检查** + **40 项本地启动/隐私目录/状态摘要帮助函数检查** = 159 项为 v4.7.0 快照；**v4.8.0 新增 5 项真实 Docker lifecycle 测试（`pnpm test:lifecycle`，含 DTO/守卫竞态/回收复活数据保留）后为 164 项通过**；**v4.9.0 新增账本用途对账契约测试后共 165 项通过（Contract 30）**；**v4.10.0 新增 9 项工作区协作集成测试（`pnpm test:collaboration`），共 174 项通过，Vite 1920 modules；**v4.11.0 新增 7 项账号安全集成（`pnpm test:account-security`，含真实 Docker PTY 终端撤销），共 181 项通过，Vite 1921 modules**；**v4.12.0 新增 3 项 API Key 生命周期隔离测试（`pnpm test:api-key-lifecycle`），共 184 项通过，仍为 142 模块、Vite 1921 modules**；**v4.13.0 新增 3 项手动空闲回收 HTTP + 真实 Docker 集成（`pnpm test:sandbox-reclaim`），共 187 项通过，仍为 142 模块、Vite 1921 modules**。v4.7.0 的本地登录重放是受控 LaunchAgent 下线/恢复与纯逻辑测试，不是物理重启或 Docker 退出验收，也没有新增真实模型/Chrome 流程；v4.5.0 新增架构透视的真实 Chrome 验收：桌面 23/23、手机 24/24 项通过，真实拓扑、指针与键盘选点、窗口切换、节律、轨迹、分页筛选和 axe（发现并修复两条图例的 ARIA 角色）均已走查；axe incomplete 观察项不计通过。自动 Runtime/媒体/终端/写作套件用脚本化 Gateway 或无效 Key，不宣称真实模型自动评测；真实控制台终端→Agent 回读、提示词生成与早前故障演练另验。v3.0.0 另以真实 Chrome 在桌面/手机量测 19 路由并跑 18 路由 axe 与 49 项指针/键盘交互（不等同全量读屏认证）；v4.3.0 真实桌面/手机写作流程各 26 项检查与 axe 见验收报告；v4.4.0 真实 Chrome 桌面/手机草稿各 21 项、守卫各 55 项，含原生 beforeunload 与四态 axe（violations 0 但 incomplete 不当通过）见[验收报告](./verification/acceptance-report.md) |
| 可观测 | 每请求 x-request-id；脱敏 JSONL 访问日志默认 14 天；/api/health/live 与 /ready；15 分钟、1/6/24 小时窗口；延迟分位、错误、运行态、日志筛选。新调度/恢复过程先以有界控制台日志与 SQLite/JSON 证据呈现，未新增 Prometheus 指标或调度 UI；v4.2 远程健康/登录状态公开不含秘密的加固姿态摘要，经 Tailscale 代理的入口由 CLI 实测；v4.3 提示词辅助请求仍入脱敏请求日志/关联 ID，但草稿、提示词与生成正文不入请求日志、事件或审计持久化；v4.4 本地会话草稿仅浏览器存储，不入脱敏请求日志、事件或审计，离开守卫为前端行为不改后端；v4.5.0 架构透视是进程内有界元数据投影（每工作区完成环 600、活跃 96、最多 64 个工作区桶、活跃 TTL 30 分钟），重启/淘汰即失，不持久化为追踪历史；提示词、工具参数/结果、URL、密钥与错误正文不入观测元数据；自身轮询路由、健康检查、事件流与匿名请求不计入 HTTP 观测，其余控制台/API 请求会形成真实 `控制台→API` 调用与耗时 |
| 证据 | docs/evidence/ 下 **191 个原始文件：82 张 PNG + 52 张 JPEG + 57 份 JSON**（另有 README，共 192 个文件）；**v4.13.0 新增 7 份原始证据 = 6 张真实 Chrome 桌面/手机空闲、确认、已回收及复活截图 + 1 份隔离 live JSON（55/55 项、4 个 axe 状态 violations 为空；incomplete 不当通过）**；**v4.12.0 新增 9 份原始证据 = 8 张真实 Chrome 的桌面/手机 API Key 有效期与轮换截屏、1 份隔离 live JSON（45/45 checks、5 个 axe 状态 violations 为空；incomplete 不当通过）**；**v4.11.0 新增 10 份原始证据 = 9 张真实 Chrome 的桌面/手机账号安全截屏与 1 份隔离 live JSON（61/61 项检查，3 个 axe 状态 violations 为空，incomplete 不当通过）**；**v4.10.0 新增 9 份原始证据 = 6 张真实 Chrome 的桌面/手机协作截屏、1 份隔离验收 live JSON（66/66 项检查、8 个 axe 状态的 violations 为空，incomplete 不计通过）与 2 份自有 launchd 重启前后只读生产迁移/健康快照**；v4.9.0 新增 4 张真实 Chrome 的概览/用量桌面与手机截图、1 份隔离 live JSON（35/35 项，合成账本、无付费调用）与上线前后 2 份只读生产对账 JSON；v4.8.0 新增 1 份隔离真实 Docker lifecycle live JSON、1 份上线补丁只读生产升级证据 JSON 与 3 张桌面/手机代表 PNG（6 个搬迁前旧标签空闲容器经窄归属修复被接管计时、6 卷仍在）；v4.7.0 新增三份脱敏 LaunchAgent 验收 JSON：最终 doctor 健康、只启 boot 的冷恢复、只下线 server 的周期自愈；v4.6.0 新增五份脱敏实测 JSON：最终 doctor 健康、实际 disable 后公网 502、错误本地参数 enable 拒绝、正确 enable 恢复与真实公网 12 项 HTTPS 验收（不含密码/Cookie/令牌/私钥）。v4.5.0 新增真实 Chrome 桌面/手机架构透视报告 2 份 JSON、同轮真实生产内存拓扑快照 1 份 JSON 与 11 张代表 JPEG（桌面全 6 区、手机 5 区；截图是真实页面原图，axe incomplete 原样保留）；v4.4.0 新增草稿/守卫真实 Chrome 报告 4 份 JSON、桌面/手机 axe 2 份 JSON 与 12 张代表 JPEG（桌面 6、手机 6；草稿保存/恢复、环境/提示词/注销/路由确认与手机新建会话），归档保留失败发现与 incomplete，不把截图拼成合成图；v4.3.0 新增桌面/手机真实 Chrome 写作/应用/停止/记账报告 2 份 JSON 与 10 张代表 JPEG（每视口从完整 13 张中精选 5 张，未归档的 16 张留在忽略的验收工作目录）；真实调用单独记账、不触碰生产会话预算；v4.2.0 新增可逆 CLI 启用/doctor/停用 JSON、默认系统代理下真实 Chrome HTTPS 检查 JSON 与桌面登录/概览、手机可观测/概览 4 张原始 PNG；v4.1.0 新增桌面/手机真实 Chrome 分页交互报告、页大小实测、两份 axe 与用量页真实 JPEG；v4.0.0 的 3 张 API 参考 JPEG 与 1 份独立品牌审计 JSON、v3.0.0 的 5 张真实 Chrome 截图与 1 份聚合 UI 审计/交互/axe JSON 保留为历史；按版本归档，逐张见[证据图库](./verification/evidence-gallery.md)。v2.9.0 新增 1 份终端真实会话 JSON 与 3 张截图（真实 PTY、手动断开同步回执、真实 Agent 回读）；v2.8.0 图片两轮、v2.7.0 恢复/并发、v2.6.0 SIGKILL、v2.5.0 Environment 保留为历史证据 |

> 上表是撰写时冻结的发布快照。本机 data/ 会继续累积验收会话；查看实时数字请打开控制台或读 /api/console/dashboard。不要把算例数字当成永恒常量。v2.9 自动门槛与真实验收的实际数字另见[验收报告](./verification/acceptance-report.md)，测试运行日志不入库。

## 四个阅读层次

1. **理解为什么** → [产品设计](./design/product-design.md) 与 [ADR 索引](./decisions/README.md)。先读 ADR-0001、0003、0004、0010–0036；v4.9.0 的 Credits 口径统一与用途拆分见 [0033](./decisions/0033-usage-credit-reconciliation.md)；v4.8.0 的空闲回收、透明复活与数据保留取舍见 [0032](./decisions/0032-sandbox-recycle-revive.md)；v4.7.0 的登录期自启动、有序等待、受保护目录与迁移取舍见 [0031](./decisions/0031-local-login-bootstrap.md)；v4.6.0 可选 FRP 公网 HTTPS、WSS+mTLS 控制与本机可逆 CLI 的选择/攻击面见 [0030](./decisions/0030-frp-public-access.md)；v4.5.0 架构透视选择进程内有界旁路观测、读取时聚合、只显示已观测路径且不复制业务正文，限制与取舍见 [0029](./decisions/0029-architecture-perspective.md)；v4.4.0 未保存工作保护和浏览器本地草稿选择共享 blocker/Modal closeGuard、防抖与失败清理见 [0028](./decisions/0028-unsaved-work-local-drafts.md)；v4.3.0 AI 写作辅助选择宿主临时 SSE/独立账本/显式应用及停止竞态代价见 [0027](./decisions/0027-ai-prompt-writing.md)；v4.2.0 远程入口选择 tailnet-only Tailscale Serve、加固姿态与不回退的代价见 [0026](./decisions/0026-remote-access-tailnet.md)；v4.1.0 的统一服务端分页与展示边界见 [0025](./decisions/0025-console-list-pagination.md)；v4.0.0 的独立品牌、字段升级与运行边界先看 [0024](./decisions/0024-independent-yangcloud-release.md) 与 [API 与运行边界](./reference/api-boundaries.md)；v2.9 看 [0022 控制台终端](./decisions/0022-console-sandbox-terminal.md) 与[控制台终端架构](./architecture/console-terminal.md)；v2.8 的 [0021](./decisions/0021-multimodal-image-input.md)、v2.7 的 [0020](./decisions/0020-authoritative-workspace-bounded-scheduling.md)、[0019](./decisions/0019-performance-stability-recovery.md)、[0018](./decisions/0018-environment-lifecycle.md) 与[沙箱运行时架构](./architecture/sandbox-runtime.md)仍为当前边界，执行位置由 [0017](./decisions/0017-sandbox-centered-runtime.md) 扩展。
2. **理解是什么** → [核心概念](./guide/concepts.md)、[系统总览](./architecture/system-overview.md)、[数据模型](./architecture/data-model.md)。图 6 的系统架构与图 13 的 ERD 是最短路线，但它们是早期快照，当前边界读架构正文。
3. **使用与集成** → 从 [快速开始](./guide/quickstart.md) 安装，再按 [任务型教程](./guide/task-walkthrough.md) 逐步执行；查页面用 [用户指南](./guide/user-guide.md)，查字段与响应看 [API 参考](./reference/api.md)，失败时查 [API 错误与排查](./reference/api-errors.md)、[安全模型](./reference/security-model.md)、[配置参考](./reference/configuration.md)。
4. **证明与运行** → [测试策略](./verification/test-strategy.md)、[验收报告](./verification/acceptance-report.md)、[运行手册](./operations/runbook.md)。结论有事实或证据支撑；未验证的边界单独列出。

## 目录结构（都在 docs/ 下）

```text
docs/
├── README.md                    ← 你在这里：总入口与阅读路线
├── AUTHORING.md                 文档分层、写作约定、检查与维护
├── guide/                       上手与任务：quickstart · task-walkthrough · user-guide · concepts · agent-authoring · environment-cookbook · session-reliability · automation-recipes · console-field-guide · remote-access · public-access
├── design/                      设计：product-design · console-design
├── architecture/                结构：system-overview · sandbox-runtime · sandbox-lifecycle · console-terminal · data-model · runtime-flows
│                                frontend-architecture · module-boundaries · webhooks · observability · architecture-perspective
├── reference/                   查阅：api（入口）· api-conventions/agents/sessions/events-and-streaming/environments/skills/memory-and-files/automation · api-prompt-assist · console-api · api-errors · configuration · security-model · api-boundaries
├── verification/                验证：test-strategy · acceptance-report · evidence-gallery
├── operations/                  运行：deployment-and-upgrade · runbook · frp-public-access · local-autostart
├── history/                     历程：timeline · roadmap-and-limits · validation-report
├── diagrams/                    图源（SVG + PNG 预览 + manifest）
├── decisions/                   ADR-0001 至 0036，决策事实不随重构回写
├── archive/                     v1.0 历史快照与 v2.1 迭代原文（不再代表当前）
└── evidence/                    截图、axe、真实回归 JSON 的原始证据库
```

## 全部阅读材料

- **指南**：[快速开始](./guide/quickstart.md)、[任务型教程](./guide/task-walkthrough.md)、[用户指南](./guide/user-guide.md)、[核心概念](./guide/concepts.md)、[Agent 编写指南](./guide/agent-authoring.md)、[环境配置手册](./guide/environment-cookbook.md)、[会话可靠性与恢复](./guide/session-reliability.md)、[自动化与集成实践](./guide/automation-recipes.md)、[控制台字段与操作指南](./guide/console-field-guide.md)、[远程访问指南](./guide/remote-access.md)、[公网访问指南](./guide/public-access.md)
- **设计**：[产品设计](./design/product-design.md)、[控制台设计系统](./design/console-design.md)
- **架构**：[系统总览](./architecture/system-overview.md)、[沙箱运行时架构](./architecture/sandbox-runtime.md)、[控制台终端架构](./architecture/console-terminal.md)、[数据模型](./architecture/data-model.md)、[运行时流程](./architecture/runtime-flows.md)、[前端架构](./architecture/frontend-architecture.md)、[模块边界](./architecture/module-boundaries.md)、[Webhook 投递](./architecture/webhooks.md)、[系统可观测](./architecture/observability.md)、[架构透视：从真实调用到实时拓扑](./architecture/architecture-perspective.md)
- **参考**：[API 入口](./reference/api.md)、[API 通用约定](./reference/api-conventions.md)、[Agents](./reference/api-agents.md)、[Sessions](./reference/api-sessions.md)、[事件与流式](./reference/api-events-and-streaming.md)、[Environments](./reference/api-environments.md)、[Skills](./reference/api-skills.md)、[记忆与文件](./reference/api-memory-and-files.md)、[部署、API Key 与 Webhook](./reference/api-automation.md)、[控制台 API](./reference/console-api.md)、[提示词辅助 API](./reference/api-prompt-assist.md)、[API 错误与排查](./reference/api-errors.md)、[配置参考](./reference/configuration.md)、[安全模型](./reference/security-model.md)、[API 与运行边界](./reference/api-boundaries.md)
- **验证**：[测试策略](./verification/test-strategy.md)、[验收报告](./verification/acceptance-report.md)、[证据图库](./verification/evidence-gallery.md)
- **运维**：[部署与升级](./operations/deployment-and-upgrade.md)、[运行手册](./operations/runbook.md)、[FRP 公网入口运维](./operations/frp-public-access.md)、[本地登录自启动与自检](./operations/local-autostart.md)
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

> **v2.5.0–v2.7.0 图示说明**：现有 13 张自绘 SVG/PNG 是 v2.2–v2.3 的冻结基线；图 6/7 的“宿主编排/宿主文件工具/Skill 仅正文”已被 [ADR-0017](./decisions/0017-sandbox-centered-runtime.md) 取代。Environment 的包安装、受信 setup/startup、专用 uid、可写容器层与 `/data` 卷由 [ADR-0018](./decisions/0018-environment-lifecycle.md) 补充；v2.6 的检查点、卷抢救、事务边界、缓存与关闭宽限由 [ADR-0019](./decisions/0019-performance-stability-recovery.md) 补充；v2.7 的工作区权威 marker、FIFO 闸门与中断同步恢复由 [ADR-0020](./decisions/0020-authoritative-workspace-bounded-scheduling.md) 补充；v2.8 的图片附件存储、Gateway 预算与 UI 由 [ADR-0021](./decisions/0021-multimodal-image-input.md) 说明；v2.9 的控制台 PTY 入口、互斥与同步回执见 [ADR-0022](./decisions/0022-console-sandbox-terminal.md)；v4.3 写作辅助的宿主位置、临时流、独立账本与不落库边界见 [ADR-0027](./decisions/0027-ai-prompt-writing.md)（不改执行结构、沙箱或运行时流程）。v4.0 的独立品牌不改执行结构，v4.1 的分页为控制台展示/查询能力，见 [ADR-0025](./decisions/0025-console-list-pagination.md)；v4.2 的远程访问仅增加 Tailscale tailnet 入口与启动/健康加固，执行位置与隔离边界不变，见 [ADR-0026](./decisions/0026-remote-access-tailnet.md)。当前执行结构见[沙箱运行时架构](./architecture/sandbox-runtime.md)（含 ASCII 图、组件表、协议与威胁边界），不要从旧图推断当前工具位置、数据模型新增字段、输入模态或恢复机制。

所有图同时提供 SVG 源与 PNG 预览；详细说明、如何重新渲染见 [diagrams/README.md](./diagrams/README.md)。

## 版本与证据约定

- **当前说明**：本页、[快速开始](./guide/quickstart.md)、[任务型教程](./guide/task-walkthrough.md)、[用户指南](./guide/user-guide.md)、[核心概念](./guide/concepts.md)、[系统总览](./architecture/system-overview.md)、[沙箱运行时架构](./architecture/sandbox-runtime.md)、[控制台终端架构](./architecture/console-terminal.md)、[运行时流程](./architecture/runtime-flows.md)、[验收报告](./verification/acceptance-report.md)、[测试策略](./verification/test-strategy.md) 描述当前 **v4.7.0** 及此前能力。v4.7.0 的 macOS 登录期自启动、Docker/YangCloud/frpc 顺序等待、最近状态与受保护目录拒绝以 [ADR-0031](./decisions/0031-local-login-bootstrap.md) 和[本地自启动运维](./operations/local-autostart.md)为准；v4.6.0 的可选 FRP 公网 HTTPS、Caddy+mTLS 控制、本机 LaunchAgent CLI 与 `disable` 范围以 [ADR-0030](./decisions/0030-frp-public-access.md) 和[公网访问指南](./guide/public-access.md)为准（按范围取代 ADR-0026 的仅 tailnet 远程方式限制；默认本机入口与 tailnet Serve 路径仍独立可选）。未保存修改的离开守卫、共享确认层与本地文字草稿边界以 [ADR-0028](./decisions/0028-unsaved-work-local-drafts.md) 和[用户指南](./guide/user-guide.md)为准；写作辅助与独立记账边界以 [ADR-0027](./decisions/0027-ai-prompt-writing.md) 和[提示词辅助 API](./reference/api-prompt-assist.md)为准；独立品牌、自有接口边界与升级注意以 [ADR-0024](./decisions/0024-independent-yangcloud-release.md) 为准；统一服务端分页与手机分页器以 [ADR-0025](./decisions/0025-console-list-pagination.md) 为准，不改变 v2.4–v2.9 的运行时边界；加固远程入口与 Tailscale Serve 边界以 [ADR-0026](./decisions/0026-remote-access-tailnet.md) 为准，不是公网 Funnel、HA 或应用级 SSO/MFA。frontend-architecture/webhooks/observability、design/console-design 与旧 ADR/图示保留 v2.2–v2.3 的原创设计事实；v2.4–v2.9 未改主导航信息架构；图片输入扩展会话 Composer/消息渲染与数据模型，终端在会话详情内增加懒加载面板与审计表。执行层、环境生命周期、崩溃恢复、权威/并发、多模态、终端、交互质量、分页、远程入口、写作辅助与未保存工作分别以 ADR-0017/0018/0019/0020/0021/0022/0023/0024/0025/0026/0027/0028 为准。图示与旧 ADR 的历史数字不冒充 v4.4 的草稿/守卫能力。archive/ 与 history/validation-report.md 为历史记录，不冒充当前操作手册。
- **历史**：archive/v1.0/01…07 与 archive/v2.1-production.md 保留当轮原文和数字，顶部有历史提示。保留它们是为了追溯过程，不是当前操作手册。
- **ADR** 是决策记录：Accepted 只说明当时决定并接受；后续被替代或范围变化时，新 ADR/当前说明会写明。数值型历史指标不热更新。
- **证据**只证明当时发生什么，不夸大覆盖范围。合成夹具、历史失败和未验收边界都有标记。验收口径见 [AUTHORING](./AUTHORING.md) 与 [验收报告](./verification/acceptance-report.md)。

## 复核这本手册

在仓库根目录执行：

```bash
pnpm verify       # typecheck → 30 契约（含用途对账/架构透视）+ 7 架构单元 + 9 Skill + 15 Runtime + 5 Lifecycle + 9 协作集成 + 5 媒体 + 2 终端 + 1 远程加固 + 9 提示词辅助 + 10 本地草稿 codec + 32 FRP + 40 本地启动边界 = 174 → 架构守卫（140 模块）→ 生产构建
pnpm docs:check   # 文档内链/交叉校验：相对链接、图示清单、必需章节、代码围栏、疑似密钥
```

要更新文档或添一张图，先读 [AUTHORING.md](./AUTHORING.md)。最后更新的架构与验收事实见 [验收报告](./verification/acceptance-report.md)；当前不能做的、为什么与下一步见 [边界与路线](./history/roadmap-and-limits.md)。
