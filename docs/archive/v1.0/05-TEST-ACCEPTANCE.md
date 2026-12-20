# 05 · 测试与验收记录

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


> 版本 0.1.0（历史基线） · 验收快照：2026-12-19 22:50–22:54（Asia/Shanghai）
> 被测服务：http://127.0.0.1:4310 · 工程：/Users/mac/Desktop/AI/YangCloud/yangcloud
>
> **历史说明**：以下保留 v0.1 首轮的数值、旧截图与当时差距；它不是 v1.0 的当前状态。本轮自动契约测试从 17 增至 18（新增部署并发守卫），最新结果见 07。v1.0.0 第二轮自验、取消/响应式/无障碍修复与最终账本（4 Agents / 4 会话 / 20 次调用 / 0.84 credits）见 [07-SELF-AUDIT.md](07-SELF-AUDIT.md)。

**结论：这是经过真实联网、真实工具循环、真实浏览器页面验收的可用 MVP，不是原 v2 计划 38 周全部 P0/P1 范围的 1:1 完工证明。** 本文件只写实际运行过的证据；未做项集中在 `6。所有时间、ID、数值都能从工程 data/yangcloud.db、源码、tests/ 或 docs/evidence/ 复核。

## 1. 验收摘要

| 检查 | 命令/动作 | 实际结果 |
|---|---|---|
| TypeScript 严格检查 | pnpm typecheck | exit 0，无错误 |
| 自动化契约测试 | pnpm test | **17 passed, 0 failed**，exit 0 |
| 生产前端构建 | pnpm build | exit 0；Vite 6.4.6，1862 modules，993ms；CSS 95.17 kB，JS 644.89 kB（gzip 193.97 kB） |
| 真实 OpenCode Go 模型 + Docker 工具 | 会话 sess_209b1ed353e31a083b008a53 | 9 次模型调用，Write/Read/Glob 成功，修复后 Bash 成功；idle / end_turn，total_credits 0.21 |
| 真实 DeepSeek 官方模型 | 会话 sess_942ba2c58b758cc03ce4882f | 1 次调用，回复「DeepSeek 官方模型接入成功。」；idle / end_turn，total_credits 0.01 |
| 模型目录 | GET /api/console/bootstrap | 40 条：OpenCode Go 38（28 可用 chat、2 policy_restricted、5 decision、3 embedding）+ DeepSeek 官方 2 个可用 chat；两个 provider 均 configured:true / ready |
| 浏览器 UI | 内置浏览器，最终版本刷新后逐页取标题/DOM 正文并保存 PNG | 概览、智能体、会话、会话详情、文件、模型、用量、API 参考、部署、新建会话弹窗均可读可用；11 张最终截图见 docs/evidence/ |
| 最终服务状态 | curl /api/health | 200，name yangcloud，version 1.0.0；后台监听 127.0.0.1:4310 |

构建警告只有一项：js chunk 644.89 kB 超过 Vite 默认 500 kB 提示线（可做路由级 code-split，不影响本次功能与验收）。Node 启动时出现 node:sqlite ExperimentalWarning，这是 Node 22 对内置 SQLite 的提示，不影响功能。

## 2. 自动化契约测试

执行目录：/Users/mac/Desktop/AI/YangCloud/yangcloud。测试文件 tests/contract.test.ts（463 行）。它启动独立服务进程：随机回环端口、独立临时 YANGCLOUD_DATA_DIR，不读写工作区演示数据，不调用任何大模型或 Docker（主要发 system.message 与会话管理请求）；因此它验证的是控制面契约，不是模型质量，也不替代 `3 的真实 E2E。

最终一次 pnpm test 原样摘要：

```text
YangCloud contract tests — isolated data dir, mock-free control plane
  ✓ health endpoint sets HttpOnly console cookie
  ✓ unauthenticated cloud request returns typed 401 envelope
  ✓ bootstrap returns seeded workspace, 2 providers, 40-model catalog
  ✓ public model catalog mirrors internal catalog and exposes enabled flags
  ✓ malformed JSON returns the 外部参考平台-style error envelope
  ✓ request body over 4MB is rejected with 413
  ✓ agent create, optimistic version conflict, update, and version history
  ✓ environment create, partial update, list
  ✓ skill CRUD and version increment
  ✓ memory store entries create/update/list and bound-store delete conflicts
  ✓ session create, update, idle cancel is a 200 no-op, archive semantics
  ✓ event send/list validation and filters
  ✓ SSE: no-history default, Last-Event-ID backfill, live push
  ✓ console file API writes, lists, reads, blocks traversal and deletes
  ✓ delete idle session is soft delete and disappears from list
  ✓ API key issuance works as Bearer and can be revoked
  ✓ console dashboard, usage and deployment list respond with usable shapes

Contract tests: 17 passed, 0 failed
```

覆盖的契约要点包括：错误信封 type/request_id/error.type/message；>4MB 返回 413；Agent version 乐观锁冲突 409 与版本历史；环境/技能/记忆 CRUD；Session idle cancel 200 no-op、archive 后 404/409；事件白名单/过滤/非法批不落库；SSE 无 Last-Event-ID 只收新事件、有 Last-Event-ID 回填、实时推送带 named event；Console 文件 API 拒绝对外路径并验证删除；API Key 只发一次、Bearer 可撤销；dashboard/usage/deployments 的形状。

文档复查时又补了一条回归断言：POST /sessions/:id 更新 budget 若 max_credit_cost<=0 必须 400，且旧预算不被覆盖；同时修复 server/src/api.ts 原先只校验 type=limit 的漏洞。补断言后 pnpm test 仍为 17 passed（同一测试内的新断言，不是新增 test 条目）。

## 3. 真实端到端验收

### 3.1 OpenCode Go：DeepSeek V4.1 Flash + 真实工具循环

| 项 | 实际值 |
|---|---|
| Session / Agent | sess_209b1ed353e31a083b008a53 · agt_fullstack 全栈工程师 |
| 模型 | opencode-go:deepseek-v4.1-flash（界面名 DeepSeek V4.1 Flash 1214） |
| 入口 | 内置浏览器 UI 创建会话并发送第一条消息（/sessions?new=1 → 全栈工程师 → UI 冒烟测试：写一个问候文件） |
| 第一条用户消息 | 请在 /workspace 中创建 hello.txt，内容为「你好，YangCloud！」。然后读取该文件确认，并用一句中文说明结果。 |
| 最终状态 | idle · stop_reason {type:'end_turn'} · archived_at null |
| 计量 | model_credits 0.21，sandbox_runtime_credits 0，total_credits 0.21；input_tokens 14912，output_tokens 635；9 次 usage_ledger 调用 |
| 会话事件 | 51 条；含 agent.tool_use 7 / agent.tool_result 7 / agent.message 2 / status_idle 3 / status_running 3 / usage 3 / user.message 3（完整列举见数据库 events 表） |
| 最终工具输出 | sandbox-ok；/workspace；hello.txt 22 bytes；内容「你好，YangCloud！」 |
| 最终回答 | 沙箱已可用：命令输出 sandbox-ok，当前路径为 /workspace，hello.txt 存在（22 字节），内容确认为「你好，YangCloud！」。 |
| 文件落盘 | data/workspaces/sess_209b1ed353e31a083b008a53/hello.txt，22 字节，SHA-256 6b477226d20d9d06224b2fdd21a13f096220e4cf9120881a8be535c902845dd0 |

运行轨迹（诚实保留排障历史）：第一轮 Write → Read → Glob → Bash；前三者成功，Bash 因为本机 Docker Desktop 的 bind mount 启动挂起而工具结果 is_error:true（原始命令是 docker run -d --volume /宿主路径:/workspace），模型仍如实说明 Write/Read 已确认内容。第二轮 Bash 依旧启动失败。最终改为 Docker named volume + docker cp 同步宿主目录；再用 Cloud API 给同一 Session 发消息，要求只用 Bash 验证。此时 echo sandbox-ok && pwd && ls -l hello.txt && cat hello.txt 成功，输出 is_error:false，模型最终用中文总结（见上表）。因此截图与事件里仍能看到前面失败的卡片，这不是隐藏：最终成功证据位于最近几条事件。

耗时说明：active_seconds 472（7 分 52 秒）含前期等待 Docker 修复，不是正常任务速度基线。模型与工具账本包含了排障过程中真实发生的 9 次调用，所以 0.21 credits 是全会话累计。

该运行同时证明：OpenCode Go 的 OpenAI compatible chat/completions 流式请求实际可用；x-opencode-session 头由网关生成；工具定义被模型正确调用；Docker 沙箱内 Bash 实际执行并读写 /workspace；运行中事件 SSE/轮询被 UI 显示；最终会话由 running 回到 idle。

### 3.2 DeepSeek 官方：最小对话

| 项 | 实际值 |
|---|---|
| Agent | agent_83ea42f15233e984e527125e（DeepSeek 官方接入验收；保留供复测，model deepseek:deepseek-flash） |
| Session | sess_942ba2c58b758cc03ce4882f（DeepSeek 官方接入验收：最小回复） |
| 模型 | deepseek:deepseek-flash（界面显示 DeepSeek-V4.1-Flash） |
| 用户消息 | 不要调用任何工具。只用一句中文回复：DeepSeek 官方模型接入成功。 |
| 实际回答 | DeepSeek 官方模型接入成功。 |
| 最终状态 | idle · stop_reason {type:'end_turn'} · 无 session.error |
| 计量 | input_tokens 1020，output_tokens 10，total_credits 0.01；1 条 usage_ledger；界面显示累计 Credits 0.01 |
| 耗时 | 轮询 1.5 秒内达到 idle / end_turn；总事件 7 条（含 thinking、span、status、usage 等） |
| 证据 | docs/evidence/11-deepseek-official-session.png；Model 目录页 DeepSeek 官方区 |

这是通过实际 REST 调用创建 Agent 与 Session，再发 user.message、轮询状态完成的真实官方 API 调用，不是目录里只列名字。模型回答没有调用工具（按要求）。

### 3.3 模型目录与用量合计

2026-12-19 22:52 的 /api/console/bootstrap 实测分组：opencode-go / chat / available **28**；opencode-go / chat / policy_restricted **2**（iceman-contributor-free、beam-contributor，目录明确说明上游用请求数据训练，需在 OpenCode 设置中允许训练型端点）；opencode-go / decision / unknown 5；opencode-go / embedding / unknown 3；deepseek / chat / available **2**（deepseek-flash、deepseek-v4-pro）。总计 40。因此当前能选用于 Agent 的 chat 模型为 28 + 2 = 30。两个提供商在 bootstrap 都 configured:true / ready。

/usage 实测：10 次调用，total credits 0.22，input 15932，output 645。按模型：opencode-go:deepseek-v4.1-flash 9 次 / 0.21 / 14912 in / 635 out；deepseek:deepseek-flash 1 次 / 0.01 / 1020 in / 10 out。原始 cost_usd 合计 0.0027868 美元（9 次 OpenCode list cost 合计 0.0026278 + DeepSeek 0.000159）。

计量规则：每次调用 credits = floor2(USD list cost × 100)，1 credit 标称 $0.01；所以逐次向下截断到两位小数后，0.21 credits 不等于把原始美元合计精确换算（对应的原始美元 × 100 约 0.2628）。这是口径与舍入差异，不是丢失调用：ledger 有 9 条调用记录且 cost_usd 保留原值。Session.usage.total_credits 是累计快照的对外权威；不能把 span.model_request_end 的 credits 简单相加替代。DeepSeek 官方价格是带 pricing_estimated:true 的目录估算，不是官方账单。

## 4. UI 走查与截图证据

所有 PNG 由内置浏览器在最终服务重启、最终数据状态下截图，存放于 docs/evidence/。对这些页面的验证同时使用可访问性快照/页面 DOM 正文检查，不只是“截图非空”；新建会话弹窗、OpenCode 成功会话与 DeepSeek 官方会话三张等已人工查看图面。最终浏览器 CSS 视口宽约 2048 css px（高约 1088）；早期 1440×765 的探索截图不放入本清单。移动端在 v1.0 补做 390/768/1024 宽度检查，见 07；本表仍只列 v0.1 首轮证据。

| 文件 | 页面 | 实测到的内容 |
|---|---|---|
| [01-dashboard.png](../../evidence/01-dashboard.png) | / | 标题 YangCloud · Cloud Agents；侧栏 15 个入口；概览、2 个服务商已连接、新建会话按钮；最终 2 个会话/3 个智能体 |
| [02-agents.png](../../evidence/02-agents.png) | /agents | 3 个智能体（含验收新增的 DeepSeek 官方接入验收），2 个默认种子 + 1 个验收 Agent |
| [03-sessions.png](../../evidence/03-sessions.png) | /sessions | 全部 2、运行中 0、空闲 2；两个验收会话可见 |
| [04-session-complete.png](../../evidence/04-session-complete.png) | /sessions/sess_209... | 全栈工程师会话：聊天、工具卡、执行结果、侧栏 Credits 0.21、状态 空闲、任务完成、51 条事件（最近历史）。图片保留前期失败并可见底部成功后的最终中文答复/用量 |
| [05-files.png](../../evidence/05-files.png) | /files?session=sess_209... | 工作区文件浏览器选中会话；会话列表与文件区，hello.txt 出现 |
| [06-models.png](../../evidence/06-models.png) | /models | 模型页首屏：服务商卡片、可用性筛选计数、模型列表、状态提示 |
| [07-usage.png](../../evidence/07-usage.png) | /usage | 用量汇总：Credits/成本/tokens、日柱状图区、模型明细、调用账本；最终共 10 次调用/0.22 credits |
| [08-api-reference.png](../../evidence/08-api-reference.png) | /api-reference | 面向开发者的 Cloud Agents API 参考与示例区 |
| [09-deployments.png](../../evidence/09-deployments.png) | /deployments | 部署页：空态、新建部署、调度说明 |
| [10-new-session-modal.png](../../evidence/10-new-session-modal.png) | /sessions?new=1 | 新建会话弹窗：智能体选择、标题、环境、记忆库、Credits 预算、创建按钮；CSS 布局/层级清晰 |
| [11-deepseek-official-session.png](../../evidence/11-deepseek-official-session.png) | /sessions/sess_942... | DeepSeek 官方模型 Session：空闲/任务完成、用户消息、中文回复、累计 Credits 0.01、1.0K 输入、10 输出 |

其中 04 是历史修复过的会话，工具卡中会出现旧版失败命令；最终成功 Bash 在下方，侧栏用量仍为累计。10/11 是最终版本新拍。

## 5. 复跑方法

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install
pnpm typecheck
pnpm test                 # 隔离临时数据目录+随机端口，约数秒
pnpm build
pnpm start                # http://127.0.0.1:4310（默认监听 127.0.0.1；PORT 可改）
```

- 已有服务占 4310 时先停掉；开发热迭代用 pnpm run dev（tsx，不自动热重载，改后端后要重启）。
- 想保留演示数据不要清空 data/；想全新种子可用新的数据目录，例如 YANGCLOUD_DATA_DIR=/tmp/yangcloud-fresh PORT=4311 pnpm start。测试自己用临时目录，不会碰 data/。
- 模型 Key 于服务端读取环境变量 OPENCODE_GO_API_KEY / DEEPSEEK_API_KEY，缺省回退 ~/.dsh/.credentials.yaml 的 refs；本仓库、前端与文档均没有写入 key 明文。无 key 时对应 provider 显示 needs_key，目录仍可浏览。
- Docker 必须运行；首次构建镜像 pnpm run sandbox。当前镜像 yangcloud-sandbox:latest 已构建。
- SSE 手工验证、curl 与端点参数见 [04-API-AND-COMPATIBILITY.md](04-API-AND-COMPATIBILITY.md) `6；直接请求 Cloud API 需带浏览器 console cookie 或 Bearer API key（在 /api-keys 创建一次可见的 yc_live_ key）。

## 6. 未验收、边界与差距台账

| 项 | 状态 / 说明 |
|---|---|
| 外部参考平台 云端 golden 对照 | **未做**。没有拿本实现去请求真实 外部参考平台 付费账号逐字段 diff；兼容结论来自其公开文档快照（320 篇）与本机契约测试。 |
| v2 计划全 P0/P1 | **未完成**。本夜做了核心垂直切片（Agent/Session/events/SSE/folders 等常用面 + 控制台）；原计划 38 周范围含的更全资源、企业扩展、回放/Outcome/MCP/多 Agent、队列化部署/Webhook 执行器等没有全部实现。详见 01-PRODUCT `6 与 04 差距台账。 |
| 多租户 / 真实登录 | 未交付：单 workspace ws_local；/api/health 设本地 HttpOnly yc_console=1 cookie，所有 console 同源可用。不能直接公开到互联网；本机 loopback 演示定位。 |
| Forward API / 企业空间 / 扩展 / QCA Realtime | 明确 non_goal，本版不提供。 |
| OpenCode Go 每个可用模型的全量 E2E | 目录 28 个可用 chat + 2 官方均呈现可选，网关是统一代码路径；完整会话实测只跑了 opencode-go:deepseek-v4.1-flash 与 deepseek:deepseek-flash 两个，其余未逐条验收。2 个 policy_restricted 被明确阻止并显示原因，未绕过上游策略。 |
| 沙箱隔离等级 | 普通 Docker（cap-drop ALL、no-new-privileges、非 root、cpu/内存/pids 限制、可选断网、超时），**不是 gVisor / microVM**；无租户级网络隔离、无镜像签名证明。 |
| 取消的即时性 | **v0.1 基线未做；v1.0 已修复并实测**：cancel 设 cancel_requested 并 abort 模型流；AbortSignal 会中断正在等待的 Docker exec，用 token 在 /proc 中定位命令进程并 TERM→350ms→KILL，runner 写 is_error 的 tool_result 后停止下一模型步。API 实测 518ms、UI 638ms 从取消到 idle/cancelled；恢复成功。详见 07-SELF-AUDIT.md。 |
| 计费完整性 | model_credits 已真实记账；sandbox_runtime_credits 目前恒 0，tool_credits 空 {}，没有充值/发票/负余额/并发锁账。1 credit=$0.01 是显示口径，实际逐次 floor2 与价格估算见 `3.3。 |
| Webhooks | 只配置/保存，不实际 HTTP 投递；Deployment 的 20s ticker 在服务最外层，只做本地调度，未做分布式锁/多实例。 |
| 文件 / 大对象 | 工作区文件无版本、无对象存储上传、读取预览 131072 字符限制；不支持超过 600 条列表全量展示。 |
| 并发 / 压力 / 多实例 | 未做负载测试；单 Node 单进程、SQLite WAL、in-process EventEmitter/SSE 不能水平扩展；没有 queue 持久抢占或多 worker 分布式锁。 |
| Browser / 移动端 / 无障碍 | v0.1 基线仅桌面人工走查。**v1.0 已补**：axe-core 4.10.2 对 16 个路由状态与新建会话弹窗（预算关/开）0 violations；390×844、768×1024、1024×768、2048 宽自动布局检查无横向溢出，移动抽屉 Escape/遮罩/点链接关闭；仅 macOS 上模拟宽度，未做真机或屏幕阅读器人工认证；新审计未纳入 pnpm test 自动套件。证据见 07 与 docs/evidence/axe-final-v1.json。 |
| 数据安全 | console cookie 无登录、无 CSRF token；API key hash（sha256）落库；默认只 bind 127.0.0.1。无审计/备份/加密备份机制。生产化前需替换认证、秘钥托管、TLS 与存储。 |

## 7. 关联文件

- 产品与范围：[01-PRODUCT.md](01-PRODUCT.md)
- 架构与数据：[02-ARCHITECTURE.md](02-ARCHITECTURE.md)
- 交互视觉：[03-INTERACTION-DESIGN.md](03-INTERACTION-DESIGN.md)
- API 契约：[04-API-AND-COMPATIBILITY.md](04-API-AND-COMPATIBILITY.md)
- 开发日志与失败复盘：[06-DEVELOPMENT-LOG.md](06-DEVELOPMENT-LOG.md)
- ADR：[adr/README.md](../../decisions/README.md)
- 截图：[docs/evidence/](../../evidence/)
- 自动测试：[tests/contract.test.ts](../../../tests/contract.test.ts)

本文件最后更新时间：2026-12-19 22:54 +08:00（v0.1 基线）。v1.0 自验更新：2026-12-19 晚至 12-20 凌晨，见 07-SELF-AUDIT.md。
