# API 与运行边界

> v4.10.0 · 2026-12-21 · 相关：[文档中心](../README.md) · [API 参考](./api.md) · [API 错误与排查](./api-errors.md) · [安全模型](./security-model.md) · [边界与路线](../history/roadmap-and-limits.md) · [统一分页 ADR](../decisions/0025-console-list-pagination.md)

## 1. 产品边界

YangCloud 是独立开发的单机自托管云 Agent 平台。控制台、场景模板、账号工作区、Webhook、运维终端与文档均使用自有品牌、自有路径和自包含中文内容。对外契约以当前仓库的 API、契约测试和[验收报告](../verification/acceptance-report.md)为准；不宣称与其他云平台兼容、等价或可无修改迁移。

本文列出当前对外能力、未实现范围和升级注意事项。接口字段与示例见 [API 参考](./api.md)，失败类型与排查见 [API 错误与排查](./api-errors.md)。

## 2. 已交付的接口域

| 领域 | 当前实现 | 边界 |
|---|---|---|
| 身份与协作 | 首次启动创建所有者；公开注册创建独立工作区；登录/退出；HttpOnly 同源 Cookie；可撤销 `yc_live_` API Key；owner 创建 7 天一次性可撤销邀请，实时 owner/member 角色，工作区切换，成员离开与移出（撤销会话/终端） | 一个浏览器登录绑定一个工作区；`/api/auth/switch-workspace` 只能切到自己有 membership 的工作区，并轮换 Cookie；只有工作区级 owner/member 两级角色，无资源 ACL、成员级 API Key 归属、邀请自动清理、邮件发送、找回密码、SSO 或 2FA。协作管理见[控制台 API](console-api.md#13-工作区协作v4100) |
| 模型目录 | `GET /api/v1/cloud/models`，供应商可用性与模态由目录声明 | 可用性来自配置/目录快照，不是实时探活；音频输入尚未实现 |
| Agents | 创建、读取、部分更新（`version` 乐观锁）、归档、版本历史与快照 | 旧版本回滚入口、自定义工具审批、Outcome 评测未实现 |
| Sessions | 创建、状态/用量读取、标题/预算/元数据更新、取消、归档、软删除、游标分页与过滤 | 归档不可逆；软删除后 GET 404；执行期间发送默认拒绝而非完整 steer |
| Events / SSE | 持久事件历史、类型/游标过滤、`Last-Event-ID` 续传、临时流式增量帧 | 单进程 EventEmitter；仅允许的 7 种用户输入类型；无外部消息总线 |
| 沙箱与工具 | 每会话独立 Docker 容器内运行 Runtime、八类核心工具（含 v4.65 原生 WebSearch／WebFetch）与 Skill 只读安装；模型经宿主 Model Gateway；`/data` 命名卷与 `/workspace` 别名 | 共享宿主内核，不是 VM/gVisor 级强多租户；Runtime 为可信容器 root，工具为 uid1000；无逐工具确认门；工作区宿主镜像在轮边界同步 |
| Environment | 声明 apt/pip/npm 包、≤64 KiB `setup_script`/`startup_script`；每新容器准备生命周期与 `/data` 工作目录 | 仅 cloud 类型；self_hosted、非空 cargo/gem/go、存储桶挂载、完整暂停/恢复均未实现；禁网容器无法访问宿主 Gateway |
| Skills | multipart/ZIP 版本化技能包；不可变版本；固定或最新绑定；容器只读按需激活 | 无公共市场、全文发现或自动脚本执行；正文不是强制执行策略 |
| Memory | 记忆库与条目 CRUD；启用后只把文字注入系统提示 | 不是通用文件挂载或向量数据库 |
| 图片输入 | PNG/JPEG/WebP/GIF；工作区隔离的原图存储；消息只保存文件引用；单图 ≤7,864,320 字节，单请求 ≤60 图/32 MiB；宿主网关校验并转发；Runtime 可读沙箱附件副本 | 无音频、视频、文档、远程 URL 抓取、生成图片、OCR 服务、附件删除/GC；仅校验图像头和尺寸，不替代完整解码 |
| Files | 每个会话的工作区投影浏览、读、写、删；终端活动时禁止写操作 | 非实时容器视图；迟到宿主写可能与下一轮同步竞争 |
| 控制台终端 | 同源 Cookie WebSocket、会话归属校验、独立 PTY（容器 uid1000）、每会话单租约、资源限额、元数据审计、手动断开同步回执 | 仅 idle 未归档会话可用；与 Agent 轮互斥；无录制回放、多人共享、热恢复、命令白名单或宿主 shell |
| 部署 | 配置 Agent/Environment/提示词与间隔，按部署 tick 到点执行或立即运行；防同一部署重叠；运行归入 Session | 单节点调度，无分布式锁、重试策略或外部队列 |
| Webhooks | 20 种业务订阅、SQLite outbox、签名、最多三次退避重试、3xx 暂停、SSRF 校验 | 不保证 exactly-once，不跟随重定向，无人工重放；接收方必须按事件 ID 幂等 |
| 用量与预算 | 逐模型调用写 `usage_ledger`；Session 的 `usage.total_credits` 是累计快照；每次调用费用按清单价计算并取整为 credits | 预算是软上限，可在调用前多一步；runtime/tool credits 仍为 0；无充值、发票或支付 |
| 可观测 | 请求 ID、脱敏 JSONL 访问日志、健康探针、窗口流量/延迟/错误、运行时状态与最新日志筛选 | 非 Prometheus/OpenTelemetry 平台，无跨节点追踪或外部 SLO；调度与恢复以结构化运行日志、SQLite 状态及验收证据说明 |

## 3. 自动化与实测边界

- `pnpm verify` 包含严格 TypeScript、**28 项契约**、9 项 Skill、15 项 Runtime（10 个真实 Docker 场景 + 5 个纯逻辑/配置检查）、5 项 Media（含 1 个真实 Docker Runtime 场景）与 2 项 Terminal（1 个纯参数 + 1 个真实 Docker PTY/服务进程场景），即 **59 项**；架构守卫覆盖 **117 个 TS/TSX 模块**并检查零环/分层；随后构建前端（Vite 1905 modules）。
- 自动 Runtime/Media/Terminal 模型调用使用脚本化网关或无效凭据，不产生供应商标账费用。真实模型验收只代表实际调用的 OpenCode Go `deepseek-v4.1-flash` 样本，不代表目录全部模型或 DeepSeek 官方模型。
- 真实环境演练覆盖宿主 SIGKILL、同步中断恢复、三会话并发上限 2、真实图片输入与真实控制台终端回读；不是全故障矩阵、长时间压测、吞吐 SLA 或跨节点验证。
- 控制台视觉/交互 QA 使用真实 Chrome 在 1440×900 与 390×844 检查 19 个路由、18 路由 axe 与 49 项真实指针/键盘交互；v4.1.0 另在两视口各 14 个含集合路由真实点击上一页/下一页/返回与页大小选择，axe 各 18 路由 violations 0，color-contrast incomplete 不当通过；不代表跨浏览器、全读屏员认证，也未拦截浏览器历史/SPA 导航丢失未保存的 Files 编辑。分页仅保证有界查询/当前结果，不是跨请求数据库快照。

## 4. v4.0.0 独立品牌边界

- 界面不再链接外部平台文档，也不再宣称沿用外部 API 契约。API 路径 `/api/v1/cloud`、统一错误信封、游标分页和 SSE 规则由本产品的 [API 参考](./api.md) 定义。
- 升级到 v4 时，Skill 列表过滤参数 `source` 接收 `custom` 或 `builtin`；未使用的历史来源值不再作为输入枚举。控制台显示自定义或内置标签。
- 失败事件中的上游 HTTP 状态字段使用 `upstream_status_code`。旧字段名已移除；如果已有客户端解析旧字段，请在上游升级窗口内迁移。历史运行证据中的旧日志标记已作中性化处理并注明，测量值不变。
- 品牌清理未改变数据库表、会话事件主体形状、认证模型或容器安全边界。升级前备份 `data/`；详细步骤见[部署与升级](../operations/deployment-and-upgrade.md)。

## 5. 下一步方向

后续优先级是补齐存储与文件生命周期、端到端多模态的治理能力、访问控制与更细的隔离/可观测性，而非扩展对外兼容宣称。当前未实现清单见[边界与路线](../history/roadmap-and-limits.md) · [统一分页 ADR](../decisions/0025-console-list-pagination.md)。
