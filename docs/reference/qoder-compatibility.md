# 与 Qoder Cloud Agents 的兼容性与差异

> 2026-12-20 · v3.0.0 · 相关：v3.0 为控制台交互与视觉加固，不扩大 Qoder 兼容面。[文档中心](../README.md) · [API 参考](./api.md) · [API/体验对标调研计划（归档）](../archive/research-plan-v2.md) · [边界与路线](../history/roadmap-and-limits.md)

## 0. 结论先行

YangCloud 是**参考 Qoder Cloud Agents Managed API 公开文档的独立实现**，不是 Qoder 官方产品，也没有复制源码、品牌资源或视觉素材。已经做了一个可运行的 Cloud Agents 子集：模型目录、Agent、Session、事件/SSE、环境、技能、记忆库等，并加上自己的账号工作区、模板、Webhook 和观测。**v2.4.0 把运行形态收敛为每会话 Docker 沙箱中的 Runtime/全部工具/技能安装，v2.5.0 对齐官方公开文档的 Environment cloud 包清单与 setup/startup 脚本生命周期、`/data` 工作目录，v2.6.0 加固完成步骤检查点/卷抢救/资产复用/有界关闭，v2.7.0 再以持久权威标记区分卷/宿主恢复来源并加入进程内 FIFO 并发准入；**v2.8.0 对齐用户图片多模态输入子集**：图片上传/按工作区隔离读取、消息内联 base64 或持久 file 引用、宿主网关多模态 data URL、60 图/32 MiB 预算、沙箱可读物化与持久 UI 显示；仅支持静态 PNG/JPEG/WebP/GIF，**不含音频/视频/文档输入、远程 URL 拉取或生成图片**；**v2.9.0 新增控制台自建受鉴权沙箱终端**（同源 Cookie WebSocket、租户/会话归属/空闲/单租约、`docker exec -u 1000:1000 /data` 真实 PTY、显式断开后同步回执、元数据审计、无 IO 录制/无热恢复），这是 YangCloud 自己的运维入口，不宣称为 Qoder 官方控制台或云 IDE 功能完全对齐。模型只经宿主网关访问外部供应商。这是本自托管实现的执行架构，不表示 Qoder 托管云的全部内部机制、安全等级或 API 已对齐。**它尚未做到 v2 计划设想的 38 周全量 1:1；不是完整 API 兼容替代品。 下文把“实现了我方子集”“形状相似但语义不同”“未实现”分开，避免用功能相似冒充契约等价。

## 1. 我们的依据与验收口径

- 研究依据是 2026-12-19 的 Qoder 控制台登录态观察、`docs.qoder.cn/cloud-agents` 的 320 篇文档快照、Cookbook 与公开 Cloud Home 交互。保留了原始调研计划于 [归档：Qoder 1:1 调研与实施计划](../archive/research-plan-v2.md)。
- 原始目标是“契约等价”：路径、字段、错误码、状态机、SSE 续传、控制台信息结构、Credits 口径分为 L1–L6。v2 计划范围是只做 Managed P0+P1、2 名全职、目标约 38 周；**本项目是自主开发迭代到 v2.8.0**，工期与范围不能假装满足那套计划。
- 我们做了自己的契约测试（**26 项合同 + 9 项 Skill 逻辑测试 + 15 项 Runtime 套件 + 5 项 Media 套件 = 55**，其中 Runtime 为 10 个真实 Docker 场景 + 5 个纯逻辑/配置检查，Media 为 4 项纯逻辑/Gateway 支持和 1 项真实 Docker Runtime 多轮图片场景；涉及真实模型 URL 的自动场景用进程内脚本化 Gateway，不花供应商额度；实际包安装使用真实 Docker）、真实模型 live 验收/浏览器回归和脱敏证据。v2.6 live 演练实际 SIGKILL 生产宿主后从命名卷恢复，6 次模型调用/0.19 credits、完成步骤 1 不重放、被打断步骤重做；v2.7 在隔离临时服务中演练同步中段无标记时 SIGKILL 后从完整宿主投影恢复并复用容器，以及真实三会话上限 2 的有界并发；**v2.8 真实生产 UI 上传 PNG，两轮 10 次模型调用/0.60 credits、56 事件，第二轮追问历史图片无需工具**（仅代表 OpenCode Go `deepseek-v4.1-flash`，不是全部 30 个模型或 DeepSeek 官方本轮逐一实测）；**没有对官方 Qoder 运行动态 API 做 golden diff，没有做多副本/强隔离/SLA 验证。**所以下表是工程自评而非官方认证。

## 2. 实现情况矩阵

| 领域 | YangCloud 现状 | 与 Qoder Managed 的差异/缺项 |
|---|---|---|
| 身份入口 | 自托管 admin 首启、注册独立工作区、HttpOnly 会话 Cookie、退出撤销、可发 `yc_live_` API Key | Qoder 的 hosted 企业/个人账户流、工作区切换治理没有照搬；本产品一个浏览器登录绑定最早 membership，仅 owner 角色，缺邀请/RBAC/找回密码等 |
| Models | `GET /api/v1/cloud/models` 内部目录 40 条，公开字段包括 display_name、context_window、availability、pricing 等 | 不是 Qoder 网关模型清单；实际模型与政策由 OpenCode Go/DeepSeek 官方目录决定。字段并非每条与官方一一对应 |
| Agents | 列表/创建/读/更新（版本乐观锁）/归档/版本历史；系统提示、model、tools、effort、context_window、skills 绑定、metadata 可用；快照显式规范化各 JSON 字段 | 仅官方 Managed 子集；自定义工具执行、Outcome、推荐器、旧版本回滚入口等未覆盖。不可用模型会被 400 拒绝 |
| Sessions | 创建（agent 可带版本快照）、改 title/budget/metadata、idle cancel、archive、软删、列过滤/分页、session.usage | 无完整官方多线程/共享文件句柄实现；归档不可逆；分页实际是 offset 的 page 设计，与官方若不同则属风险 |
| Events / SSE | 7 种用户输入白名单；`appendEvent` 事件表 + SSE；`Last-Event-ID`、event_deltas、temp id；历史列表过滤；断线兜底 | 事件类型采用已观察的公开 36 种常见名字的常用子集（session/agent/span）；不是每一种都对齐／有真实用例。无外部事件总线或多节点广播 |
| 工具与沙箱 | v2.7.0：每个会话的活跃 turn 在独立 Docker 沙箱 `yc-sbx-<sid>` 内运行纯 Node Runtime；模型循环经宿主 Model Gateway（真实供应商 key 仅宿主，容器只带本轮随机 capability）；Bash、Read、Write、Edit、Glob、Grep 与按需 Skill 正文读取/只读配套脚本执行都在容器内。v2.5.0：Runtime/工具布局不变，canonical `/data` named volume（`/workspace` 兼容符号链接）；根文件系统可写供包安装，环境脚本/常驻服务用专用 uid 1001，工具 uid 1000，可信 Runtime root；按新容器执行包安装/setup/startup，临时 `/tmp` 与 `/opt/yangcloud` tmpfs；宿主工作区和 Files API 仍仅是轮次前后同步投影 | 仍是 Docker Desktop 共享内核的**单机自托管**，可信 Runtime 和工具在隔离边界内，不是针对恶意 Runtime 的强多租户边界，不是 gVisor/Firecracker；没有 per-tool 精细权限/审批流/Outcome evaluator。默认 bridge 出站；v2.5.0 环境脚本/包安装运行于 uid 1001，startup 成功后的后台服务保留，setup 成功标记在新容器丢失时重跑；根可写扩大了容器内包的权限面。容器 network disabled 时目前连 Gateway 也不可达。v2.6 起同容器同指纹复用已装资产、已完整工具步骤可续跑；v2.7 按持久权威标记选择恢复来源：有标记的可信卷先抢救，同步中清卷后尚无标记则以完整宿主投影为准，并设默认 4 个的进程内 FIFO 活跃回合上限。中断点工具副作用仍至少一次；宿主投影非实时，持久输出仍需备份/卷。详见[运行时架构与限制](../architecture/sandbox-runtime.md) |
| 控制台沙箱终端（v2.9，自建） | 仅 idle 未归档会话、当前工作区 cookie、同源 Origin；每会话 1 租约、全局默认 4；`node-pty` 驱动 `docker exec -it --user 1000:1000 -w /data /bin/bash -l`；JSON WS `ready/input/resize/ping/disconnect` ↔ `output/exit/error/closed`；断开清理同步并记 `terminal_sessions` 元数据，IO 不入库/事件；与 turn、归档/删除、Files 投影写、预算更新互斥 | 不是 Qoder 的托管终端/IDE 契约，不是 VM 级隔离或堡垒机；uid1000 任意命令、继承容器网络，无命令白名单/审批/录制、无多人共享/PTY 热恢复/多节点；只验证一个代表模型的终端交接闭环，非所有模型/IDE 功能 |
| Environments / Skills / Memory | 环境/记忆 CRUD；v2.5.0 对齐公开 Environment 的 cloud 子集：`config.packages`（apt/pip/npm）、`setup_script`（每新容器一次，成功标记）、`startup_script`（每次新容器，失败写 session.error 和下次提示但不阻断），默认 `/data`、`/workspace` 别名；`self_hosted` 明确返回 400。Skill multipart 创建、不可变版本快照、下载/删除与回退、Agent 固定/最新绑定；v2.4.0 按冻结绑定把安全解压的只读技能目录安装进容器，模型调用 Skill 才读正文；memory 仍只注入系统提示 | 不是官方完整市场、搜索发现或真正的 memory awareness 文件挂载；Skill 正文/描述不是强制执行策略或权限，平台不自动运行技能脚本，模型可不遵守或扩写内容。官方 Environment 尚有 `self_hosted` runner、自定义镜像/仓库、OSS bucket mount、完整 pause/resume 等未实现；`cargo/gem/go` 非空明确 400，只支持 cloud 类型；`latest` 缺失版本是每轮开头解析，不等同官方冻结会话或全套更新语义 |
| Vaults / 文件 | Console 会话文件工作区读/编辑/新建/删；操作的是宿主同步投影，容器工具写 `/data` named volume，轮末/清理再同步回投影 | **不是 Qoder Vault 的通用密钥/文件资源语义**；没有附件上传对象上传、artifact delivery 全流程 |
| Deployments / Schedules | 自建部署：定时/手动运行、并发守卫、run 走 Session | 不是官方 Forward Schedules 契约；没有重试策略、渠道投递、分布式调度 |
| Webhooks | 自建 outbox、20 业务事件、Standard Webhooks v1 HMAC、重试、3xx 自动暂停、SSRF pin | 事件名称与官方事件目录不完全相同（例如 Qoder 下划线加 ed 等）；**不能把现有订阅直接当官方 Webhook**；无手动重放 |
| Channels / Forward / 企业空间 / 扩展 / Realtime | 未实现 | 按 v2 计划排除在 v1 外，在 v2.2 仍未交付；不是已支持假装 feature flag |
| 模板与场景 | 9 个原创中文场景模板、instantiate 普通 Agent，导入预填 starter | 不是 Qoder 模板市场翻版；**未做 Craft Studio、Label Lab、Agentic Teams 三个 Cloud Home 场景的专用产品面** |
| 计量 | v2.7 每次模型 use ledger、token/USD/cost、目录估价、预算软上限、观测面板；Runtime 由宿主 Model Gateway 代理请求并转发 usage/credits | 1 credit = $0.01 list cost 是**我们约定**，不等同 Qoder 的官方 Credits 规则；无真实支付/账单、无可结算发票、`sandbox_runtime_credits` 与 `tool_credits` 未计费；网关按次调用允许上限防止绕过步骤预算，不承诺硬支出上限 |
| 可观测 | 请求 ID、结构化 JSONL、健康探针、窗口指标、路由/延迟/错误、日志筛选 | 自建单节点内部观测，不是 OpenTelemetry/Jaeger/Prom；没有跨节点 trace 或外部 SLO 平台 |

## 3. 兼容性边界与注意事项

1. **路径与字段只是子集对齐。** 看到 `/api/v1/cloud/sessions` 同一路径，不表示所有 query、所有枚举值、所有字段限制和 Qoder 全一样；以[API 参考](./api.md)和源码当前行为为准。标准 Managed 路由用 `/api/v1/cloud`；我们自己的控制台扩展在 `/api/console` 与 `/api/auth`，不会被伪装成官方路由。
2. **两套 SSE 语义已对齐“新连接不回放历史”。** 必须从事件历史补，再以 `Last-Event-ID` 续传。但我们的实时实现是单进程 EventEmitter + SQLite 事件记录，7 种输入类型白名单，不支持 Qoder 的每一个新事件与审批/线程机制。
3. **Credits/预算使用方式不可移植。** `usage.total_credits` 是快照不是 span 和，且我们取整为 100 倍 USD；预算在每一步前检查、可超一小步。接上财务系统时要另做权威价格源、预算预留与校验。
4. **身份与部署是自有产品。** Qoder 的托管 SaaS 身份流、聘请企业安全、隔离边界和 SLA 不能从这里推导；这里默认单机 `127.0.0.1`，用自己的 admin 口令，只有 local filesystem data，不是多节点高可用。
5. **界面只借鉴信息架构与设计语言。** 我们参考其网页的暖白克制、侧栏分组和视觉层级，使用 YangCloud 字样和自有内容，不复制 logo、截图、宣传文案；对照观察不是 1:1 像素要求。
6. **没有做的承诺**：未实测所有可用 chat 模型的业务 E2E；v2.4–v2.7 的真实三轮、崩溃恢复、同步中断恢复与有界并发演练都只验证 OpenCode Go 的 DeepSeek V4.1 Flash 一个代表模型（v2.5.0 为同容器第二轮与删容器重建第三轮），其余历史 smoke 不等同逐一覆盖。自动 10 个真实 Docker Runtime 场景由脚本化模型网关驱动，不检验真实模型遵循 Skill/安全规范；v2.9 终端自动 2 项（1 纯参数 + 1 真实 Docker PTY/协议/审计/重启），真实生产闭环仅代表 OpenCode Go 的 DeepSeek V4.1 Flash 一次 Agent 回读；没有多语言、移动原生应用、计费、SLA、合规认证、跨区域容灾。不要在这些前提下使用“完整生产替代”的措辞。

## 4. 想进一步靠拢时

priority 1 是真正的契约测试夹具（从官方文档生成 OpenAPI/golden fixtures 并对我们输出比较），其次才是补更多事件/线程/审批等 feature。当前迭代守住了“实现可跑、状态一致、边界诚实”。下一阶段路径见[边界与路线](../history/roadmap-and-limits.md)。
