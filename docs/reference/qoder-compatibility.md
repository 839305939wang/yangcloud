# 与 Qoder Cloud Agents 的兼容性与差异

> 2026-12-20 · v2.2.0 · 相关：[文档中心](../README.md) · [API 参考](./api.md) · [API/体验对标调研计划（归档）](../archive/research-plan-v2.md) · [边界与路线](../history/roadmap-and-limits.md)

## 0. 结论先行

YangCloud 是**参考 Qoder Cloud Agents Managed API 公开文档的独立实现**，不是 Qoder 官方产品，也没有复制源码、品牌资源或视觉素材。已经做了一个可运行的 Cloud Agents 子集：模型目录、Agent、Session、事件/SSE、环境、技能、记忆库等，并加上自己的账号工作区、模板、Webhook 和观测。**它尚未做到 v2 计划设想的 38 周全量 1:1；不是完整 API 兼容替代品。** 下文把“实现了我方子集”“形状相似但语义不同”“未实现”分开，避免用功能相似冒充契约等价。

## 1. 我们的依据与验收口径

- 研究依据是 2026-12-19 的 Qoder 控制台登录态观察、`docs.qoder.cn/cloud-agents` 的 320 篇文档快照、Cookbook 与公开 Cloud Home 交互。保留了原始调研计划于 [归档：Qoder 1:1 调研与实施计划](../archive/research-plan-v2.md)。
- 原始目标是“契约等价”：路径、字段、错误码、状态机、SSE 续传、控制台信息结构、Credits 口径分为 L1–L6。v2 计划范围是只做 Managed P0+P1、2 名全职、目标约 38 周；**本项目是夜间自主开发迭代的 v2.3.0**，工期与范围不能假装满足那套计划。
- 我们做了自己的契约测试（25 项合同 +9 项 Skill 隔离测试）、真实模型/沙箱/浏览器回归和绑定数据的截图。**没有对官方 Qoder 运行动态 API 做 golden diff，没有重新发付费 Session 采样，也没有逐字段比较所有错误码。**所以下表是工程自评而非官方认证。

## 2. 实现情况矩阵

| 领域 | YangCloud 现状 | 与 Qoder Managed 的差异/缺项 |
|---|---|---|
| 身份入口 | 自托管 admin 首启、注册独立工作区、HttpOnly 会话 Cookie、退出撤销、可发 `yc_live_` API Key | Qoder 的 hosted 企业/个人账户流、工作区切换治理没有照搬；本产品一个浏览器登录绑定最早 membership，仅 owner 角色，缺邀请/RBAC/找回密码等 |
| Models | `GET /api/v1/cloud/models` 内部目录 40 条，公开字段包括 display_name、context_window、availability、pricing 等 | 不是 Qoder 网关模型清单；实际模型与政策由 OpenCode Go/DeepSeek 官方目录决定。字段并非每条与官方一一对应 |
| Agents | 列表/创建/读/更新（版本乐观锁）/归档/版本历史；系统提示、model、tools、effort、context_window、skills 绑定、metadata 可用；快照显式规范化各 JSON 字段 | 仅官方 Managed 子集；自定义工具执行、Outcome、推荐器、旧版本回滚入口等未覆盖。不可用模型会被 400 拒绝 |
| Sessions | 创建（agent 可带版本快照）、改 title/budget/metadata、idle cancel、archive、软删、列过滤/分页、session.usage | 无完整官方多线程/共享文件句柄实现；归档不可逆；分页实际是 offset 的 page 设计，与官方若不同则属风险 |
| Events / SSE | 7 种用户输入白名单；`appendEvent` 事件表 + SSE；`Last-Event-ID`、event_deltas、temp id；历史列表过滤；断线兜底 | 事件类型采用已观察的公开 36 种常见名字的常用子集（session/agent/span）；不是每一种都对齐／有真实用例。无外部事件总线或多节点广播 |
| 工具与沙箱 | Bash 在每 Session 独立 Docker 容器（named volume + docker cp，非特权用户，可取消）；Read/Write/Edit/Glob/Grep 在宿主投影工作区读写；另加按需激活的 Skill 工具（不执行代码） | Qoder 的托管沙箱安全和规模不是 Docker Desktop；**不是 gVisor/Firecracker，不是多租户 hostile 隔离**，且五个宿主文件工具与容器内脚本不在同一隔离域。没有 per-tool 精细权限/审批流/Outcome evaluator，网络默认不是关闭的 |
| Environments / Skills / Memory | 环境/记忆 CRUD；Skill multipart 创建、不可变版本快照、下载/删除与回退、Agent 固定/最新绑定、运行时按需激活；memory 注入系统提示 | 已补版本化包与按需激活，但不是官方完整市场、搜索发现或附件运行时；Skill 正文不是强制执行策略，模型可不遵守或扩写内容。其他配置字段和限制仍比官方全量小 |
| Vaults / 文件 | Console 会话文件工作区读/编辑/新建/删 + 沙箱文件同步 | **不是 Qoder Vault 的通用密钥/文件资源语义**；没有附件上传对象上传、artifact delivery 全流程 |
| Deployments / Schedules | 自建部署：定时/手动运行、并发守卫、run 走 Session | 不是官方 Forward Schedules 契约；没有重试策略、渠道投递、分布式调度 |
| Webhooks | 自建 outbox、20 业务事件、Standard Webhooks v1 HMAC、重试、3xx 自动暂停、SSRF pin | 事件名称与官方事件目录不完全相同（例如 Qoder 下划线加 ed 等）；**不能把现有订阅直接当官方 Webhook**；无手动重放 |
| Channels / Forward / 企业空间 / 扩展 / Realtime | 未实现 | 按 v2 计划排除在 v1 外，在 v2.2 仍未交付；不是已支持假装 feature flag |
| 模板与场景 | 9 个原创中文场景模板、instantiate 普通 Agent，导入预填 starter | 不是 Qoder 模板市场翻版；**未做 Craft Studio、Label Lab、Agentic Teams 三个 Cloud Home 场景的专用产品面** |
| 计量 | 每次模型 use ledger、token/USD/cost、目录估价、预算软上限、观测面板 | 1 credit = $0.01 list cost 是**我们约定**，不等同 Qoder 的官方 Credits 规则；无真实支付/账单、无可结算发票、`sandbox_runtime_credits` 未计费 |
| 可观测 | 请求 ID、结构化 JSONL、健康探针、窗口指标、路由/延迟/错误、日志筛选 | 自建单节点内部观测，不是 OpenTelemetry/Jaeger/Prom；没有跨节点 trace 或外部 SLO 平台 |

## 3. 兼容性边界与注意事项

1. **路径与字段只是子集对齐。** 看到 `/api/v1/cloud/sessions` 同一路径，不表示所有 query、所有枚举值、所有字段限制和 Qoder 全一样；以[API 参考](./api.md)和源码当前行为为准。标准 Managed 路由用 `/api/v1/cloud`；我们自己的控制台扩展在 `/api/console` 与 `/api/auth`，不会被伪装成官方路由。
2. **两套 SSE 语义已对齐“新连接不回放历史”。** 必须从事件历史补，再以 `Last-Event-ID` 续传。但我们的实时实现是单进程 EventEmitter + SQLite 事件记录，7 种输入类型白名单，不支持 Qoder 的每一个新事件与审批/线程机制。
3. **Credits/预算使用方式不可移植。** `usage.total_credits` 是快照不是 span 和，且我们取整为 100 倍 USD；预算在每一步前检查、可超一小步。接上财务系统时要另做权威价格源、预算预留与校验。
4. **身份与部署是自有产品。** Qoder 的托管 SaaS 身份流、聘请企业安全、隔离边界和 SLA 不能从这里推导；这里默认单机 `127.0.0.1`，用自己的 admin 口令，只有 local filesystem data，不是多节点高可用。
5. **界面只借鉴信息架构与设计语言。** 我们参考其网页的暖白克制、侧栏分组和视觉层级，使用 YangCloud 字样和自有内容，不复制 logo、截图、宣传文案；对照观察不是 1:1 像素要求。
6. **没有做的承诺**：未实测所有 30 个可用 chat 的业务 E2E（只跑过代表性 DeepSeek V4.1 Flash、Qwen3.8 Max 与 DeepSeek 官方 Flash）；没有多语言、移动原生应用、计费、SLA、合规认证、跨区域容灾。不要在这些前提下使用“完整生产替代”的措辞。

## 4. 想进一步靠拢时

priority 1 是真正的契约测试夹具（从官方文档生成 OpenAPI/golden fixtures 并对我们输出比较），其次才是补更多事件/线程/审批等 feature。当前迭代守住了“实现可跑、状态一致、边界诚实”。下一阶段路径见[边界与路线](../history/roadmap-and-limits.md)。
