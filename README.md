# YangCloud · Cloud Agents

> 可本地运行、单节点生产化的云端智能体平台：给 Agent 模型、工具和隔离沙箱，它会真实读写文件、执行命令并交付结果。
> 当前版本 **v2.2.0（含系统可观测）** · 文档快照 **2026-12-20** · 默认入口 **http://127.0.0.1:4310**

YangCloud 用 [Qoder Cloud Agents 的 Managed API 契约](docs/04-API-AND-COMPATIBILITY.md) 做独立参考实现，控制台与 v2.1 的身份、场景模板和 Webhook 是自有产品代码。它不复制 Qoder 源码、品牌或视觉资源，也不是 Qoder 官方产品。v1.0 打通真实模型→隔离沙箱→文件与账本闭环；**v2.1 补上了自托管上线前的身份/工作区边界、从场景到可运行 Agent 的路径和真实 Webhook 投递**，并把全流程重新验了一遍。随后做了不改行为的模块化重构：服务端拆成路由域与跨路由服务，前端按共享 UI、壳、路由表和会话特性分层，并由 `pnpm arch` 守护边界（见 [09](docs/09-MODULAR-ARCHITECTURE.md)）。**v2.2 让系统具备可观测**：逐请求关联 ID、脱敏 JSONL 访问日志、/live 与 /ready 探针、租户内的流量/延迟/错误/运行时汇总与可筛选控制台（见 [10](docs/10-OBSERVABILITY.md)）。

## v2.2 关键能力

| 能力 | 实际交付 |
|---|---|
| 系统可观测 | /observability：/api/health/live + /ready 探针；每请求 x-request-id、错误信封同 ID；15 分钟/1/6/24 小时窗口的请求数、5xx 率、P95、桶趋势、Top 10 路由、最近 5xx、运行时与 24h 用量、进程快照、按 q/method/status 过滤的租户日志。默认 14 天 JSONL，有界扫描且显式截断 |
| 自托管账号与隔离 | 空库首启设置 owner；之后可注册独立工作区；密码用 scrypt + 独立盐保存，服务端会话存 token 的 SHA-256，Cookie 为 HttpOnly/SameSite=Lax（30 天），可退出撤销；连续错误登录有限流锁定；所有数据按 workspace 隔离，跨租户读取/修改/文件访问 404 |
| [场景模板](docs/08-PRODUCTION-V2.md) | 9 个原创中文模板、6 个分类、版本化工作流/交付物/边界/首任务/系统提示词；从 /templates 查看详情→使用此模板→命名并选可用模型→创建普通可编辑 Agent→会话向导预填首任务（**不会自动发送**） |
| 真实 Webhook | 持久化 outbox；20 个业务事件订阅；Standard Webhooks v1 HMAC-SHA256；稳定 Webhook-Id、每次尝试新时间戳；最多 3 次尝试；3xx 不跟随并自动暂停；DNS 解析校验和地址 pin 防 SSRF；逐次 attempts 审计与 UI 投递历史 |
| 模型与工具 | 统一目录 **40 条**：OpenCode Go 38 条（28 个可用 chat、2 个 policy_restricted、5 个 decision、3 个 embedding）与 DeepSeek 官方 2 个 chat；成功并可用的 chat 共 30 个可从 Agent 选择。每个 Session 的 Docker 沙箱有 Bash、Read、Write、Edit、Glob、Grep 六个工具 |
| 事件与账本 | SSE 真实流式输出 session/agent/span 事件及 delta；Last-Event-ID 回放；刷新后从事件历史恢复；每次模型调用写 usage_ledger（tokens、credits、USD、延迟、request id），Session 页与用量页按模型/日期查 |
| 控制台与 API | 18 个页面路由的中文 React 19 控制台；Qoder 风格 Managed API（agents/sessions/events/SSE/environments/skills/memory_stores/models 等）；API Key、部署定时/手动运行、文件编辑、模型目录刷新、应用内 API 参考、系统可观测 |

完整范围、实测证据与边界见 [docs/08-PRODUCTION-V2.md](docs/08-PRODUCTION-V2.md)；代码结构与重构后的回归见 [09 · 模块边界与可维护性](docs/09-MODULAR-ARCHITECTURE.md)；v2.2 的观测口径与自验见 [10 · 系统可观测](docs/10-OBSERVABILITY.md)。

## 快速开始

### 当前本机实例

开发目录 /Users/mac/Desktop/AI/YangCloud/yangcloud 的 data/ 中保留了验收数据：**5 Agents、6 Sessions、0 running、30 次模型调用 / 3.88 credits**，两个模型服务商均就绪。服务当前用安全默认配置监听 **http://127.0.0.1:4310**，所有者用户名是 **admin**；验收密码通过本次交付消息单独告知，不在仓库、前端 bundle 或日志中。若换用空 data 目录，会先看到所有者首次设置页。测试用的 Webhook 端点和本地接收器都已清理。

### 前置条件

- macOS 或 Linux，当前在 macOS 26.7 arm64 / Node 22 上验证；Node.js 22+、pnpm 10+
- Docker Desktop / Docker Engine 正在运行（用于沙箱；不运行真实工具任务时可只浏览 UI）
- 可选：OpenCode Go、DeepSeek 官方 API Key（未配置时目录仍可见，但调用会明确报 provider_not_configured）

### 安装、构建与启动

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install

# 镜像缺失时重建沙箱镜像 yangcloud-sandbox:latest（约 680 MB）
pnpm run sandbox

# 构建控制台静态资源（web/dist）
pnpm build

# 启动，默认 http://127.0.0.1:4310
pnpm start
```

开发时可以用 `pnpm dev`（同一个 Express + tsx 服务，不额外起 Vite）。服务端代码修改后需手动重启；前端改动后执行 `pnpm build` 再刷新页面。仓库不自带自动加载 .env；生产环境从 shell、systemd 或 Secret 管理器注入 Key。

### 配置模型 Key

```bash
export OPENCODE_GO_API_KEY="你的 OpenCode Go Key"
export DEEPSEEK_API_KEY="你的 DeepSeek 官方 Key"
pnpm start
```

为了这台开发机开箱即用，环境变量缺失时 `providerCredential()` 也会只读查找 `~/.dsh/.credentials.yaml` 中对应名称的条目；该文件不随仓库交付，密钥不出现在前端、日志或 API 响应。更换 Key 后重启生效。

### 第一次使用

1. 打开 http://127.0.0.1:4310。空库需要先设置 owner 用户名/显示名/密码（至少 8 位）/工作区名；已有数据直接登录。
2. 从“智能体”创建 Agent（选可用对话模型、工具、提示词）或从“场景模板”一键实例化。可到“模型”页查看 40 条目录与可用状态并刷新。
3. 到“会话”→新建会话，选 Agent、环境、可选记忆库与 credits 预算。发送例如：“请写一个脚本统计 /workspace 中的数据并运行，给出可复现的结果。”
4. 页面会流式显示状态、Agent 消息与工具调用卡。空闲后到右侧看 credits/预算，到“打开文件工作区”浏览和编辑 /workspace 产物；“用量与成本”查看逐次 ledger。
5. 到“API Keys”创建只显示一次的 `yc_live_...` Bearer Key，按应用内“API 参考”用 curl 或 SDK 调用同一套 API。

## 控制台页面

| 页面 | 路径 | 用途 |
|---|---|---|
| 概览 | `/` | 总览最近会话、用量与服务商状态 |
| 场景模板 | `/templates` | 分类浏览 9 个模板、查看工作流/交付物/边界、实例化并带入首任务 |
| 智能体 | `/agents`、`/agents/new`、`/agents/:id` | 创建/编辑 Agent：模型、effort、系统提示词、工具、技能、版本历史 |
| 会话 | `/sessions`、`/sessions/:id` | 新建/聊天、工具卡、SSE 实时输出、停止、归档、credits 与文件入口 |
| 部署 | `/deployments` | 可复用定时/手动 Agent 任务；重复触发有并发守卫 |
| 环境 | `/environments` | 沙箱镜像、CPU、内存、网络开关、超时 |
| 文件 | `/files?session=...` | 按会话浏览/阅读/编辑/新建/删除 /workspace 文本文件 |
| 技能 | `/skills` | 可复用提示词技能库 |
| API Keys | `/api-keys` | 创建一次性显示的 Bearer Key，记录前缀/last4，可撤销 |
| 记忆 | `/memory` | 记忆库与条目；会话绑定的记忆会注入系统提示词 |
| Webhooks | `/webhooks` | 订阅事件、查看签名说明/暂停原因/逐次投递审计、创建编辑开关删除 |
| 模型 | `/models` | 模型目录、上下文/价格/可用性、实时刷新 |
| 用量与成本 | `/usage` | 按天/模型/调用明细看 credits 与 USD |
| 系统可观测 | `/observability` | 健康探针、请求/延迟/5xx 趋势、运行时会话与 24h 用量、Top 路由、最近错误、可筛选逐请求日志 |
| API 参考 | `/api-reference` | 应用内 API、curl 示例与认证/Console 扩展示例 |

## 模型目录与计量

- **OpenCode Go**：目录保留 38 条，其中 28 个 chat 可以直接使用；2 个策略受限条目（显示 policy_restricted 原因，不在应用内绕过）；5 个 decision 与 3 个 embedding 不是对话模型，Agent 选择器不可选。可用 chat 走同一个 OpenAI 兼容 `/chat/completions` 流式入口，需要每次请求带 `x-opencode-session` 头。
- **DeepSeek 官方**：`deepseek:deepseek-flash`（显示 DeepSeek-V4.1-Flash）与 `deepseek:deepseek-v4-pro`（DeepSeek-V4-Pro），均从 `https://api.deepseek.com/chat/completions` 流式调用。
- **刷新与回退**：模型页刷新会读 OpenCode 在线目录并合并官方模型，保存于本地 settings；失败时回退内置快照。目录收录不等于全部业务评测：已真实跑过的代表包括 `opencode-go:deepseek-v4.1-flash`、`opencode-go:qwen3.8-max` 与 DeepSeek 官方 `deepseek:deepseek-flash`。
- **credits 口径**：1 YangCloud credit = USD $0.01 的模型 list cost；有 OpenCode `usage.opencode.list_cost` 时换算后按次向下取整到 2 位，缺失时按目录估算。DeepSeek 官方目录价在界面标 `pricing_estimated`。Session 的 `usage.total_credits` 是快照，不是 span 的简单求和；逐次原始成本保留在 ledger。`sandbox_runtime_credits` 目前为 0，未按运行秒计费，不是对外可结算账单。
- **预算为软上限**：Runner 在下一步模型调用前检查 credits；一次调用可能把总额推到上限之上，实测设 0.6 后停在 0.65。生产财务封顶需另行做预留/硬拦截，不能把 `budget` 当硬额度。

## 脚本

| 命令 | 作用 |
|---|---|
| `pnpm dev` | tsx 启动服务，适合开发（不热重载） |
| `pnpm start` | 与 dev 同一入口，适合已构建后的启动 |
| `pnpm build` | Vite 构建控制台到 web/dist |
| `pnpm typecheck` | `tsc --noEmit` 全项目严格类型检查 |
| `pnpm test` | 隔离临时 data 与随机端口跑 tests/contract.test.ts：**25 项**契约/集成测试；含观测日志 correlation/租户隔离/24h 口径，不调用真实模型，不依赖 Docker 或 live 数据 |
| `pnpm arch` | 原生 Node 结构守护：本地 import 环、UI 反向依赖、壳/路由边界、SessionDetail 组合层限制与退役大文件复查 |
| `pnpm verify` | 一次跑全部门槛：typecheck → test → arch → build |
| `pnpm run sandbox` | 构建 `yangcloud-sandbox:latest` 并检查镜像中的 node |

## 代码结构与结构门槛

- `server/src`：`index.ts` 只做进程入口 → `app.ts` 管中间件/health/静态托管/统一错误 → `routes/cloud` 与 `routes/console` 各域独立注册 → `services/` 收口 Session、部署触发与 Agent 模型快照等跨路由流程；`runner.ts`、`sandbox.ts`、`gateway.ts`、`events.ts`、`webhooks.ts` 等保留独立基础设施职责。
- `web/src`：`ui/` 共享控件（旧 `components.tsx` 仅一行兼容转发）、`layout/` 壳、`routes.tsx` 唯一页面路由表、`pages/`、`features/session/` 控制器与视图；`store`、`api`、`types`、`util` 是全局边界，`styles.css` 为共享样式。
- 自动守护：`pnpm arch` 检查 96 个 TS/TSX 模块的本地 import 环与分层；`pnpm verify` 连跑 typecheck → test → arch → build。重构边界、决定与完整验收见 [09 · 模块边界与可维护性](docs/09-MODULAR-ARCHITECTURE.md) 与 [ADR-0013](docs/adr/0013-modular-boundaries.md)；v2.2 新增 observability 特性的模型/数据 hook/面板、独立组件与 console 只读路由同样沿用该分层。

## 配置、数据与升级

主要环境变量：`PORT`（4310）、`HOST`（127.0.0.1）、`YANGCLOUD_DATA_DIR`（默认 ./data）、`YANGCLOUD_MAX_STEPS`、`OPENCODE_GO_API_KEY`、`DEEPSEEK_API_KEY`、`YANGCLOUD_COOKIE_SECURE=1`（HTTPS 下给会话 Cookie 加 Secure）。Webhook 还支持 `YANGCLOUD_WEBHOOK_POLL_MS`（默认 1000，最小 20）、`YANGCLOUD_WEBHOOK_TIMEOUT_MS`（默认 30000，100–30000）、`YANGCLOUD_WEBHOOK_RETRY_SCALE`（测试加速，默认 1）。`YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` **只用于本地验收**，允许私网目标；生产默认不设置。 可观测日志：`YANGCLOUD_LOG_DIR`（默认 data/logs）、`YANGCLOUD_LOG_RETENTION_DAYS`（1–90，默认 14）、`YANGCLOUD_LOG_SCAN_LINES`（100–200000，默认 20000）、`YANGCLOUD_LOG_SCAN_BYTES`（64KiB–64MiB，默认 16MiB）。

- 运行数据都在 data/：`yangcloud.db`（Node 原生 SQLite，WAL）、`workspaces/<session_id>/` 会话文件、`logs/requests-YYYY-MM-DD.log` 逐请求脱敏日志；沙箱容器 `yc-sbx-*` 与 named volume `yc-vol-*`。删除/移动 data/（先停服务）可重新开始；备份要停写窗口复制整个 data/，不要只拷数据库。
- v1.0 → v2.1：先停服务并备份整个 data/，再更新代码、`pnpm install`、`pnpm build`、启动。schema 增量迁移保留旧 ws_local 的 Agent/Session/事件/账本文件；因旧库没有账号，首次访问会显示 owner 设置页，完成后旧数据可访问。不要删除数据库 users 行绕迁移。
- v2.1 → v2.2：**无数据库 schema migration**；新增 data/logs 请求日志目录与 /observability 页面/API。停写备份整个 data/（含 logs）、更新代码并 `pnpm build` 后重启；日志默认保留 14 天。
- 公开部署：默认只绑定 127.0.0.1，不应直接暴露 4310。若在 HTTPS 反向代理后，设置 `YANGCLOUD_COOKIE_SECURE=1`，由网关加 TLS、速率限制与注册入口限制（v2.1 没有内置关闭注册的开关），并做进程守护与定期备份。详见 [08 第 6 节](docs/08-PRODUCTION-V2.md)。
- Git 仓库忽略 `data/`、`node_modules/`、`web/dist/`、`.research/`；只提交源码、测试和已脱敏的证据，无模型 Key 或密码。当前 data 不随 Git 提交。

## 验证状态（v2.2.0）

| 验证 | 结果 |
|---|---|
| `pnpm typecheck` / `pnpm build` | 通过；Vite 6.4.6，v2.2 共 1896 modules（CSS 146.49 kB / JS 710.75 kB，gzip 30.14 / 211.78 kB），仅有大 chunk 提示 |
| `pnpm test` | **25 passed / 0 failed**：首启/登录会话/Origin/跨租户隔离、模板校验、Webhook outbox/签名/重试/重定向/SSRF 相关、原有控制面契约，以及 v2.2 观测日志 correlation/租户隔离/口径/24h 防回归 |
| `pnpm arch` | **96 个 TS/TSX 模块、0 本地循环、0 分层违规**；会话页仍由 9 篇 features/session 模块组合，v2.2 新 features/observability 沿用同一分层，api.ts 大文件已退役 |
| v2.2 系统可观测自验 | 真 admin 浏览器切 24h、按 POST+/login 搜索并清空；真 404 凭 x-request-id 被日志查到；合成 5xx JSONL 夹具验证红面板后清理回 0；usage_24h 原误用小窗口由 DB 30 次/3.88 对 API 1 次/.01 发现并修为独立 24h（3h vs 25h 夹具断言）；/observability axe violations=[]（48 passes、2 类 incomplete 不冒充通过）；390/768/1024/1440/2048 视口无溢出，1440 侧栏遮挡缺陷修复并经探针复验 |
| 真实认证与升级 | 旧库启动 first-run setupRequired:true；浏览器设置 owner 后旧 4 Agents / 4 Sessions / 0.84 credits 保留，切换为 v2.1 live 数据后共有 5 Agents / 6 Sessions |
| 真实场景模板 E2E | Project Pilot 预填未自动发送→发送后真实模型/沙箱产出 `project/plan.md` 25349 B 与 `project/status-update.md` 2904 B；最终 idle/end_turn、2.76 credits、51 事件、7 次成功工具调用。预算从 0.6 提到 4 后累计，超软上限已如实记录 |
| 真实 Webhook | 8 次签名 POST 独立 Node crypto 验签全部 valid；同一 event 三次尝试 500→500→202（约 8s/15s），302 自动暂停；真实模型 idle 后 `session.status_idled` 经 outbox 送达 HTTP 200（4ms）；验收端点已清理，服务已回默认安全 env 重启 |
| 浏览器 / 可访问性 | 真实 admin 登录态走完首启、模板、Webhook、API 参考验收；Webhooks 页与投递历史 Modal 的 axe-core 4.10.2 扫描 violations=[]（incomplete 的 color-contrast 未冒充人工认证）。v1.0 的 16 路由 axe 0 与 390–2048 响应式证据保留在 docs/07 与历史证据 |
| 真实模型接入 | OpenCode Go 的 DeepSeek V4.1 Flash、Qwen3.8 Max 与 DeepSeek 官方 DeepSeek Flash 均已实际运行；目录共 40 条见上。未声称每个可用 chat 都完成同业务 E2E |
| 重构后真实回归 | 已登录 admin 经 UI 向 sess_942 发送“只回复：组件化回归发送正常。”→ 真实回复“组件化回归发送正常。”、idle/end_turn、14 事件、0.02 credits；17 正常路由 + 通配均加载 app-shell、2048 视口无溢出。实时累计 30 calls / 3.88 credits，截图见 09 |

## 文档与证据

- **当前**：[10 · 系统可观测](docs/10-OBSERVABILITY.md)（请求日志、健康探针、指标口径、API、自验与边界） · [09 · 模块边界与可维护性](docs/09-MODULAR-ARCHITECTURE.md)（结构重构与边界守卫） · [08 · v2.1 生产化迭代](docs/08-PRODUCTION-V2.md)（身份/模板/Webhook） · [ADR 索引](docs/adr/README.md)（0014 可观测、0010 身份与隔离、0011 模板、0012 Webhook、0013 模块边界，另有 v1 决策 0001–0009）
- **v1.0 历史快照**（顶部都有 banner）：[01 产品设计](docs/01-PRODUCT.md) · [02 技术架构](docs/02-ARCHITECTURE.md) · [03 交互与视觉设计](docs/03-INTERACTION-DESIGN.md) · [04 API 契约与兼容性](docs/04-API-AND-COMPATIBILITY.md) · [05 测试与验收](docs/05-TEST-ACCEPTANCE.md) · [06 开发日志](docs/06-DEVELOPMENT-LOG.md) · [07 v1.0 自验与回归](docs/07-SELF-AUDIT.md)。它们的旧认证/只存 Webhook/单工作区文字只代表当时，不是当前说明。
- **证据**：docs/evidence/ 包含原始终端验收截图与 axe JSON（v2.0 auth setup/login、v2.1 templates、webhook retries/history、API reference、v2.1-axe-webhooks.json）；**v2.2 证据**为 docs/evidence/v2.2-01 总览、v2.2-02 1440、v2.2-03 合成 5xx 夹具（人为注入非真实故障）、v2.2-04 手机视图与 v2.2-axe-observability.json；关键截图也已嵌入 08/10。文档链接与代码库内所有文件同名可追溯。
- **平台源码入口**：server/src/（index.ts → app.ts → routes/cloud 与 routes/console 各域 → services/ 共享流程；runner.ts、sandbox.ts、gateway.ts、events.ts、webhooks.ts、auth.ts、tenant.ts、db.ts 等分离的设施；v2.2 的 telemetry/ 与 services/observability-service.ts、routes/console/observability.ts）；web/src/（ui/ 共享控件、layout/ 壳、routes.tsx 唯一页面表、pages/、features/session/ 控制器与视图、features/observability/ 数据层与面板、styles.css）；sandbox/（Dockerfile + build.sh）；tests/contract.test.ts；scripts/check-architecture.mjs。

## 本版本的边界

这是 **v2.2 单节点生产化版本**，不是“无限扩容、所有企业功能已就绪”的商业 SaaS，也不等于 38 周全景契约已全部完成：

1. **单节点而非高可用**：SQLite 单写者，Runner 与 outbox worker 都在进程内；没有外部分布队列、租约、多副本故障切换或跨区备份。重启恢复 queued turn/due webhook 只在单节点语义内验证，不声称 exactly-once。
2. **账号还缺团队运营面**：无邀请/成员管理 UI、多 membership 切换（登录取最早 membership）、密码找回、邮箱验证、2FA、SSO/SCIM、设备会话管理、集中审计或全站限流；role 字段存在但尚未实施完整 RBAC 矩阵。注册入口没有内置关闭开关。面向公网仍需网关与运维配置。
3. **计费的边界**：credits 当前为模型 list cost 台账，`sandbox_runtime_credits=0`、`tool_credits={}`；没有充值/发票/税务/退款。预算是调用前检查的软上限，不是财务封顶。
4. **沙箱安全边界**：Docker 容器，非 gVisor/microVM；使用 `--cap-drop ALL`、`--no-new-privileges`、非 root 用户、CPU/内存/PID 限制与可选断网。宿主↔沙箱通过 named volume/docker cp 同步，为了让容器用户可写，宿主 workspace 放宽到 0777/0666；只适合可信单机，不能当运行不可信公网租户代码的强隔离边界。
5. **Qoder 范围仍未全覆盖**：Forward API（Templates/Identities/Schedules/Channels 等）、企业空间/SAT、扩展市场/QCA Realtime 等仍不做；Cloud Home 的 Craft Studio、Label Lab、Agentic Teams 专用工作台尚未实现（模板库是原创且可运行的替代落点）。未对 Qoder 付费用量做双跑逐分对账。
6. **Webhook 与自动化测试的边界**：投递是 at-least-once，接收端按 Webhook-Id 幂等；不支持手工重放、跨端点有序、投递限速、多 worker 租约。25 项测试覆盖后端契约，真实模型/浏览器验收由本轮手工驱动并留有证据；没有完整 CI 截图 diff、跨浏览器矩阵、读屏人工认证或长期负载/公网 TLS 压测。policy_restricted 不绕过。
7. **模型目录不是业务评测**：40 条中真正可用于 Agent 的是 30 个 chat 目录条目；本轮验证代表模型，其他可用模型只确认了目录、统一适配与可选择性，未逐模型跑同业务 E2E，也不保证上游未来始终可用。
8. **可观测边界**：v2.2 是单节点内置 JSONL 请求元数据与有界扫描，不是 OTel/Prometheus 平台：无告警通知、分布式 trace、跨节点聚合、长期 TSDB；不写 query/header/cookie/body/IP；默认最多 20000 行/16MiB、14 天，scan_truncated 时数值会低估；匿名失败日志不入租户视图。详见 [10 第 8 节](docs/10-OBSERVABILITY.md)。

如需把这些边界转成企业上线要求，后续优先级是：外置数据库/队列与高可用、团队与 RBAC/成员管理、严格预算与运行时计量、可自动重复的浏览器回归和真实计费对账。
