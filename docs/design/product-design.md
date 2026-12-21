# 产品设计：让 Agent 真正交付工作

> 产品设计基础 **v2.2.0**，当前产品 **v4.19.0** · 2026-12-21 · 返回 [文档中心](../README.md) · 相关：[控制台设计](./console-design.md)、[验收报告](../verification/acceptance-report.md)、[边界与路线](../history/roadmap-and-limits.md)。
> **v4.19.0 产品增量**：Skill 的不可变版本历史从只读审计变为可恢复资产。非最新行提供「恢复为新版本」，确认将所选旧版的说明、正文、摘要与原始 ZIP 复制成新的最新版本；旧快照、固定版本与旧下载包不改，停用状态、来源和名称保留，未固定绑定按下一轮解析恢复后的内容。陈旧基版本 409 后自动刷新历史，不能恢复不存在/已删版本；不热替换运行中回合，也不回滚聊天/文件现场。修复历史弹窗关闭崩溃与焦点丢失，手机恢复/确认按钮 ≥44px；见 [ADR-0043](../decisions/0043-skill-version-restore.md)、[版本恢复架构](../architecture/skill-version-restore.md)与[验收报告](../verification/acceptance-report.md)。

> **v4.18.0 产品增量（历史）**：Agent 是玩家可反复衍生的角色资产。活动/归档卡更多菜单可「复制智能体」，把当前版本的模型/推理/提示词/温度/工具/固定 Skill 版本/MCP/元数据/多智能体/外观复制成独立活动 v1；建议名「源名 · 副本」并全选，方便替换或不改直接创建。名称修改、错误就地可纠正、放弃有确认、退出归还焦点；副本不改源与旧会话，之后可独立编辑/归档，不携带历史版本、消息、附件或运行现场。无新页面/依赖/表/ENV，范围见 [ADR-0042](../decisions/0042-agent-duplication.md)、[复制架构](../architecture/agent-duplication.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.17.0 产品增量**：归档成为可撤回操作。Agent 历史卡、Environment 卡/只读编辑器与空闲 Session 头部都提供显式恢复使用/恢复会话；恢复 `POST …/:id/unarchive` 保留版本、配置、包声明、聊天历史与宿主工作区，Environment 不自动抢默认。归档不再是坏状态：卡片保持可读对比度，手机恢复目标 44px；Session 归档 Composer 明确只读，恢复后透明续用持久工作区，不承诺保留上轮内存进程或重跑模型。无新页面、依赖、表或环境变量，见 [ADR-0041](../decisions/0041-reversible-archive.md)与[可逆归档架构](../architecture/reversible-archive.md)。
>
> **v4.16.0 产品增量**：Agent 编辑器历史版本可点开只读差异预览，覆盖后端恢复的全部配置字段；确认后只追加新版本及完整快照，不覆盖历史、不改变旧会话固定版本。未保存修改先守卫，相同版本禁用，跨租户/畸形快照/不可用模型/陈旧并发拒绝。它不是聊天/文件/现场回滚，不删除历史版本或保证模型真实可用；见 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md)与[验收报告](../verification/acceptance-report.md)。
>
> **范围注**：第 4 节保留 v2.2.0 参考取舍的历史落点；v2.3.0 增加版本化 Skills，v2.4.0 将 Runtime、模型循环、六类工具与 Skill 文件包全部放入每会话 Docker 沙箱，真实 provider Key 仅在宿主 Model Gateway（[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)）；v2.5.0 再对齐 cloud Environment 的包、setup/startup、受信脚本 uid1001、可写容器层与 `/data` 卷，见 [ADR-0018](../decisions/0018-environment-lifecycle.md) 与[沙箱运行时架构](../architecture/sandbox-runtime.md)；v2.6.0 加入检查点续跑与性能加固，v2.7.0 以持久权威标记修正同步中断恢复并加入进程内 FIFO 有界准入（[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)）；v2.8.0 在既有 Session Composer/消息气泡与 Files 附件模型上新增端到端静态图片输入，上传预览、租户隔离、请求预算和沙箱物化（[ADR-0021](../decisions/0021-multimodal-image-input.md)）。产品页面/路由未变；产品目标、用户旅程与诚实边界仍适用，下文旧版本号不代表当前实现。

> **v4.15.0 产品增量**：Composer 对尚未发送的图片提供真正的移除退路：移除即释放服务端未引用原件，切换/离开会话尽力清理，关闭页签用 `keepalive`；已上传但未完成发送的卡仍显示就绪/失败状态。历史仍需要的附件受保护，归档/软删会话引用不丢；孤儿由宿主启动与周期清扫最终兜底。用户不需要也不能通过本功能删除已发送图片或历史副本，没有附件管理页、配额、批量清空或强制删除；产品文案如实说明仅释放未发送原件及最终兜底。见 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[附件生命周期架构](../architecture/attachment-lifecycle.md)与[验收报告](../verification/acceptance-report.md)。

> **v4.14.0 产品增量**：控制台「Webhooks」在保留自动退避与投递历史之上，显示全工作区和每端点最终失败数；打开端点失败区可筛选/翻页核对失败 outbox、尝试次数、最近错误及人工重投次数。只有已启用的端点可按单条事件显式确认“一次立即尝试”，沿用原事件 ID/请求体并用当前 URL/secret 签名；确认层说明再次失败仍会回到最终失败，停用端点须先修复并启用。没有批量重投、自动死信队列或 exactly-once 承诺；详见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)、[Webhook 重投架构](../architecture/webhook-replay.md) 与[验收报告](../verification/acceptance-report.md)。
>
> **v2.9.0 产品增量**：在有沙箱/文件投影/恢复契约之上，增加控制台“沙箱终端”，让已授权操作者直接进入自己空闲会话的容器内 uid1000 `/data` shell，查目录、跑诊断、补文件，再显式断开带回同步回执并继续让 Agent 读；它是人工运维入口而非自动工具调用，无多人共享/命令白名单/录制，不能用来声称 VM 级强隔离。产品页面仍为既有 18 路由（终端以会话内模态面板提供，非新顶层路由）；见[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md)。

> **v4.13.0 手动空闲沙箱回收**：会话详情右栏的「沙箱生命周期」在空闲运行态提供「立即回收空闲沙箱」，先由确认层说明会停止并移除临时容器、未保存内存状态丢失；宿主工作区/命名卷/历史保留，下一条消息或打开终端自动透明恢复。它独立于自动 TTL，复用单会话锁与所有忙/终端/同步守卫，不引入会话级 TTL、配额、批量回收或卷删除；页面路由仍 21 个。详见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。
>
> **v4.12.0 API Key 生命周期**> **v4.12.0 API Key 生命周期**：API Keys 新建与轮换都允许选择 30/90/365 天或永不过期（界面默认 90 天），列表显示期限；到期后 API 请求 401，成功鉴权才更新最近使用。轮换是显式确认后的一次性代换，服务端同一事务生成同名新 Key 并立即作废旧 Key，新明文只在弹窗显示一次，没有宽限期、提醒或自动续期。页面仍为 21 个路由，新增能力留在既有 `/api-keys` 页面中；完整取舍见 [ADR-0036](../decisions/0036-api-key-lifecycle.md) 与[API Key 生命周期架构](../architecture/api-key-lifecycle.md)。

> **v4.11.0 账号与安全**：在「配置」中新增 `/account`「账号与安全」，把已有但用户无法自助收尾的登录会话变成可辨识、可管理的入口：当前用户可看自己的有效会话（当前优先、设备/浏览器线索、IP、工作区、活动/到期时间）并撤销一条旧会话或退出其他所有设备；当前浏览器保持登录，服务端撤销旧 Cookie 并尝试关闭匹配的沙箱终端。密码更新须验证当前密码，新密码 8–200 且不能相同，与登录共用按用户名 5 次锁 5 分钟的限速；成功后撤销旧会话、轮换当前 Cookie、旧密码与旧令牌失效。它是单用户自助安全页，不提供忘记密码/邮箱恢复、管理员代改、MFA/SSO、设备证明或跨用户审计，IP/UA 可伪造或共享；撤销个人会话不吊销工作区 API Key。见 [ADR-0035](../decisions/0035-account-sessions-password.md)、[账号安全架构](../architecture/account-security.md) 与[验收报告](../verification/acceptance-report.md)。

> **v4.10.0 工作区协作**：`/workspace` 与 `/invite` 让受信的小团队共享一个工作区而不共享密码；owner 的邀请链接手动发送、7 天一次性可撤销，实时 membership 决定 owner/member，成员可只读名册并离开/切换自己所属工作区。移出/离开撤销本工作区会话与终端，无其他成员的受邀账号得到独立个人工作区。边界仍是两级角色、共享业务资源与费用、无资源级 ACL/成员账单/邮件投递；见 [ADR-0034](../decisions/0034-workspace-collaboration.md) 与[架构](../architecture/workspace-collaboration.md)。

> **v4.0.0 独立品牌发布**：界面、API 参考、错误与文档只使用 YangCloud 自有品牌和边界，不引用外部品牌、Logo、文档外链或兼容承诺；Skills `source` 与上游失败状态字段更名，功能/页面/路由与隔离边界不变。决策见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。
>
> **v3.0.0 交互质量增量**：产品范围/API/数据库/云隔离不变，对现有控制台做实际操作驱动的质量加固：共享模态焦点陷阱/归还、页内保存密钥与未保存文件切换确认、Agent 操作菜单键盘可达、手机概览/表格/触控与 AA 色彩语义。真实 Chrome 49 项交互通过，桌面/手机各 19 路由布局/运行时审计问题 0、axe 各 18 路由 violations 0（incomplete 不当通过）。不等于全量读屏/跨浏览器认证，也不自动保存草稿；见 [ADR-0023](../decisions/0023-interaction-visual-hardening.md) 与[验收报告](../verification/acceptance-report.md)。
>
> **v4.4.0 工作保护增量**：不新增产品页/模型功能，把“不会悄悄丢掉正在写的东西”落到实际工作流：有未保存修改的表单、受保护弹窗、Files 编辑与注销先明确确认放弃或保留；会话 Composer 纯文字以浏览器本地草稿保存，250 ms 防抖、SPA 离开冲刷、重开恢复与存储失败可见，按工作区/账户/会话隔离。确认不是自动保存，本地明文不含附件，无云同步/加密保险库/强杀保证，复用现有工作台而不改变隔离边界；见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)、[用户指南](../guide/user-guide.md#会话与本地草稿)。

> **v4.5.0 架构透视增量**：新增控制台 `/architecture` 只读视角，把真实请求在控制台、API、会话编排、沙箱 Runtime、模型网关/服务商、工具、工作区卷、部署调度与 Webhook 之间的活动，投影为可选的五层拓扑、流线、调用节律、三类排行、会话轨迹和可分页调用流水。它帮助使用者回答“这次工作走过哪些层、哪里慢或出错、当前跑的是哪些模型/工具”，而不是增加一个新执行引擎或持久 APM；详见 [ADR-0029](../decisions/0029-architecture-perspective.md)、[系统总览](../architecture/system-overview.md)、[控制台设计](./console-design.md)与[架构透视指南](../architecture/architecture-perspective.md)。

## 1. 产品定位

**YangCloud 是给个人和小团队自托管的云端智能体工作台。** 用户不必自己拼模型 SDK、执行沙箱、流式事件、账本和 Webhook：选一个场景模板或创建 Agent，发任务，Agent 就在每会话隔离的 Linux Docker 沙箱里请求模型、用真实工具读写文件、运行程序，最后把可带走的产物与全过程留在控制台。

YangCloud 是自主设计、独立实现的云 Agent 产品。界面、接口、数据模型与文档使用自有名称和规则；设计目标不是做一个聊天壳，而是让“**有工具、有文件、有证据、有成本**”的任务闭环可用、可查、可重复。v4.0.0 起对外只以 YangCloud 自有契约与实测能力表述。

![产品能力地图：从需求进入到可交付、可审计、可集成的工作闭环](../diagrams/02-capability-map.png)

*图 2 · 从输入到交付的价值链；空心/虚线部分表示当前边界或用户自备。*

## 2. 用户与要完成的工作

| 用户 | 场景 | 成功标准 | 当前对应能力 |
|---|---|---|---|
| 个人开发者 | 让 AI 读取仓库/文件、写脚本、跑命令 | 我能看到工具调用和真实产物，出错能停下 | Agent + Session + 6 工具 + 文件工作区 + 可取消 |
| 小团队负责人 | 反复做同类工作（周报、代码评审、数据分析） | 不用每次重写提示词；有模板/技能/记忆 | 9 个场景模板、技能库、记忆库、版本化 Agent |
| 运营/分析人员 | 从想法快速做出可重复的小工具 | 从模板到可用只需几步，不用搭基础设施 | 模板实例化→会话向导预填首条任务→产物文件 |
| 集成/自动化开发者 | 把任务调度给 Agent、接收完成事件 | API Key、定时/手动重复运行、可信推送 | Cloud API、部署、Webhook outbox + HMAC |
| 平台管理员 | 自托管、看健康与用量、定位故障 | 账号隔离、状态透明、可追溯请求 | 首设 owner/注册隔离、用量账本、系统可观测、健康探针 |

**不服务**的本版对象：需要多区域高可用商业 SaaS、复杂 SSO/SCIM 企业身份、严格财务封顶、需要认证的强多租户沙箱安全、Craft Studio/Label Lab/Agentic Teams 那种专用工作台。列入非目标不代表永远不做，详见[边界与路线](../history/roadmap-and-limits.md)。

## 3. 产品原则

1. **真实优先于演示**：真模型调用、真沙箱、真文件、真账本。未构建镜像、没有 Key、模型政策拒绝时显示可行动的错误，不伪造“完成”。
2. **过程可见，结果可带走**：工具参数/结果（含 is_error）与文件是核心界面，不是隐藏日志；聊天最终摘要不是唯一交付。
3. **从任务开始，不是从配置开始**：首次用户可经场景模板熟悉工作流；高级用户直接编辑 Agent 的模型、工具、提示词。
4. **默认受约束，限制要诚实**：会话活跃时不并发发消息、预算软上限、重试上限、归档/删除状态、沙箱规格都明示；不把软边界说成硬安全。
5. **一个工作区一个边界**：所有经历所有权的行以 workspace_id 过滤；跨租户 404。账号是自托管而非演示登录。
6. **可测量、可复验**：每次调用进 ledger；请求有 x-request-id 与结构化日志；验证有可重跑命令、证据和未验收边界。
7. **克制的视觉与可访问**：暖白底、深绿、紧凑有留白的中文控制台；语义 HTML、可键盘、响应式、对比度达标；不用视觉模仿替代功能。
8. **自托管单机可运维**：SQLite、本地目录、Docker 沙箱在单节点可用；部署/恢复有文档，不假称分布式高可用。

## 4. 从真实参考中取舍

通用云 Agent 之外，外部产品探索过内容生产、数据集标注与团队协作三类专用工作台。这些只作为需求边界启发，不是 YangCloud 已交付能力；对照如下：

| 参考观察 | 我们的判断 | v2.2.0 落点 |
|---|---|---|
| Managed Agents 控制台：侧栏资源/智能体平台，模型、会话、部署并列 | 信息架构清楚，适合照此组织任务对象 | 五组导航、18 路由；自有品牌与文案（见[控制台设计](./console-design.md)） |
| Home 描述 Agent 的输入框、模板与引导 | 新手需“从想做什么”进入 | 原创 9 个中文模板，查看详情→实例化→预填首任务（不自动发送） |
| Craft Studio：创作流水线/素材/项目空间 | 垂直工作流方向有价值，但视频生成依赖额外模型/媒体管线，不属于本版通用 Agent 核心 | **未实现**；用可运行模板/产物替代；不声称支持视频生成 |
| Label Lab：数据集、批次标注、并发阈值 | 把 Agent 打包成标注产品涉及数据上传/批任务/导出专有管线 | **未实现**；数据任务可经会话+Bash+CSV 文件手工实现，但不是专用标注台 |
| Agentic Teams：任务看板、认领、协作团队 | 多 Agent/团队任务是很明显的后续大缺口，需真实多人/多 Agent 语义 | **未实现**；v4.10 已支持多个用户共享工作区，但仍是单 Session/Agent 的交互，无多智能体任务编排 UI |
| 账号、资源、可观测、Webhook 是企业使用基础 | 先补齐身份隔离、可观测，再考虑专用工作台 | v2.1 账号、模板、Webhook；v2.2 指标日志健康 |

产品界面不使用第三方截图或品牌资产。当前已交付范围与未实现边界见 [API 与运行边界](../reference/api-boundaries.md)。

## 5. 核心体验：五步闭环

![用户旅程：登录、创建或模板、会话、文件与验证、用量观测](../diagrams/05-user-journeys.png)

*图 5 · 主旅程与两条分支（自动化/可观测）。*

1. **进入**：访问控制台 → 首启设置 owner 或登录。黑主按钮给出单一主行动，左下显示账号与工作区。
2. **准备**：场景模板→查看步骤与交付→使用→创建 Agent；或智能体页手工配置。模型目录显示可用与受限，避免盲选。
3. **执行**：新建会话时选 Agent、环境、记忆库、软预算；主题输入与发送。流式显示文本、工具卡和状态。
4. **取交付**：结束原因清楚（end_turn/max_tokens/budget_reached 等）；打开文件页查看/编辑 /workspace 产物。有错误可看 tool_result is_error 或 session.error。
5. **复盘/自动化**：用量页查每模型每次成本；可观测页查请求/错误；需复用则部署或 Webhook；需程序访问则 API Key + API 参考。

## 6. 功能范围（已交付）

### 6.1 P0 核心：能跑、能停、能取回

- Agent 模型、system prompt、工具开关、技能、版本与乐观并发。
- Session 创建、对话、SSE 增量、事件历史、取消、软删、归档、预算提示、上下文与记忆绑定。
- 6 个内建工具在真实 Docker 沙箱执行；文件 API 与文件页；多环境规格。
- DeepSeek 官方与 OpenCode Go 统一网关，目录 40 条；错误可分类、可重试。
- 用量页与会话账本；每次 model request span；测试覆盖核心契约。

### 6.2 P1 生产化：身份、模板、集成、可观测

- **v2.1** 自托管 owner 首设、注册独立工作区、登录会话 cookie 与撤销、密码限流、租户过滤；9 个场景模板；Webhook outbox 真实投递；文件与 API 参考补齐认证。
- **重构** 服务端按域拆路由+服务、前端组件化、结构守护；不改变外部行为。
- **v2.2** request-id、JSONL 请求日志、/live /ready、观测总览/日志筛选/指标/窗口/运行态、观测测试与 axe 验收。

### 6.3 明确不在本版（不要承诺）

Forward API、企业空间/SAT、扩展市场/QCA Realtime；企业级资源 RBAC、SSO/2FA/密码找回；多副本 HA/外部队列；gVisor；运行时计费、充值/发票/硬预算；Craft Studio/Label Lab/Agentic Teams 专用台；多智能体协作编排/Thread 完整实现；MCP 完整对外工具配置（字段存在但非完整能力）；严格 OTel 接入/告警。按影响排序见[边界与路线](../history/roadmap-and-limits.md)。

## 7. 验收口径与质量信号

| 问题 | 用什么回答 | 当前事实 |
|---|---|---|
| 功能真能用？ | 25 项契约/集成测试 + 真实模型/沙箱/浏览器验收 | pnpm test 25/0；真实用例与边界见[验收报告](../verification/acceptance-report.md) |
| 结构能维护？ | pnpm arch（97 模块、0 环、0违规）+ typecheck/build | 全过；见[模块边界](../architecture/module-boundaries.md) |
| 用户体验？ | 真实登录态页面走查、axe、响应式、失败场景 | 多视口无溢出、关键页面 violations=[]；不声称全面认证 |
| 运行可查？ | 真实请求 x-request-id 能在观测日志查到；健康/就绪；口径防回归 | v2.2 自验含 404 关联、24h 口径、合成 5xx 夹具仅作 UI 验证 |
| 安全边界？ | 跨租户 404、cookie 撤销/Origin、API key、Webhook 签名/SSRF 测试 | 自动断言+规则说明；强沙箱不在范围 |

## 8. 产品取舍记录

- **模板而非新对象**：模板实例化成普通 Agent，减少两套生命周期；代价是模板升级不会自动传播到已有实例，metadata 可追溯。
- **事件账本而不是只留聊天**：工具、状态、错误、用量可重放；代价是事件多、客户端要按 id 幂等并处理历史+SSE 缝隙。
- **本地单节点优先**：SQLite/文件日志/进程内 worker 让自托管简单；代价是水平扩展与高可用留到下一阶段。见 ADR-0001、0013。
- **服务端只读观测，不引第三方 APM**：统一 JSONL 元数据与内置页面，够单节点定位；代价是无分布式追踪/告警。见 ADR-0014。
- **控制台视觉吸收参考的克制留白，不仿制品牌**：见 ADR-0008、0010 及[控制台设计](./console-design.md)。

---

要动手：[用户指南](../guide/user-guide.md) · [快速开始](../guide/quickstart.md) ｜要深入：[系统总览](../architecture/system-overview.md) · [版本历程](../history/timeline.md)
