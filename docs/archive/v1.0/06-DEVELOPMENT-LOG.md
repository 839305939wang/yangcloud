# 06 · 开发日志与复盘

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


> 开发窗口：2026-12-19 傍晚至深夜（Asia/Shanghai）
> 工程：/Users/mac/Desktop/AI/YangCloud/yangcloud
> 最终验证快照：2026-12-19 22:54 左右；本文件在验证完成后落盘。

## 0. 一句话结论

今晚把 v2 调研计划收敛成一个能真实使用的 v0.1：React 19 控制台 + Node/TypeScript API + SQLite 账本 + Docker 沙箱 + OpenCode Go 与 DeepSeek 官方真实模型调用。最深的一条流程——创建智能体、开会话、流式聊天、模型调用工具、在隔离容器里读写文件、回到中文答案、看用量和文件——已经实际走通。

**这不是把 38 周 v2 全范围说成做完。** 初始计划是 2 名全职工程师约 38 周；用户在当晚给出全权开发授权后，单次夜间交付选择了“优先打通并验证核心垂直切片”，未交付的范围在 README、docs/05 和本文件 `7 都明确列出。外部契约“1:1”只按已读 Qoder 文档实现到 documented surface，未做付费 Qoder golden diff。

## 1. 起点与关键取舍

开工前目录里只有 v1/v2 调研计划、320 篇 Qoder 文档快照、Cookbook 与参考截图；`yangcloud/` 是从零建的工程，没有可继承的业务代码。用户消息 m00448 全权授权：产品、技术、视觉、开发、测试和回归都要做；遇到需要决策的地方按自己的理解决定；中间要有清晰的设计和文档记录；第二天早上要看到可用的成品；并且要支持 OpenCode Go 的全部模型和 DeepSeek 官方模型。

决策顺序：

1. **先保证真实闭环，再扩面。** 先做真实模型流 + 工具执行 + 文件落盘 + 成本账本，而不是先铺几十个空页面。理由：只有真实闭环能证明核心架构可用；一个好看的壳不能算产品。
2. **本机单工作区 MVP 优先，而不是为了多租户的纸面完整拖垮可运行性。** 这对早先 v2 的“2 人、多租户、W1–38”是一次明确的范围收缩；不把 ws_local 包装成完整租户体系，不宣称已经满足多租户验收。数据表保留 workspace_id，控制台只使用一个本机工作区。
3. **照文档实现对外形状，不照搬品牌和实现。** 使用独立的原创界面、中文名为 YangCloud、独立源码；保留 Qoder 风格路径、错误信封、状态语义等兼容点以承接 v2 调研。
4. **真实成本与失败都显示。** 用户能在用量页看到实际请求与 list_cost；修沙箱前失败的旧工具卡保留在已完成会话里，不擦掉证据来制造漂亮截图。
5. **模型接入做全目录、诚实标可用性。** OpenCode Go 取到 38 个条目（30 个 chat、2 个被上游策略限制、5 decision、3 embedding）；DeepSeek 官方 2 个 chat；共 40。只有真正可做对话的聊天模型才可选择用于 Agent；政策限制项明示原因，不绕过。

## 2. 实际时间线（按任务顺序）

| 阶段 | 做了什么 | 主要产出 / 证据 |
|---|---|---|
| A. 方案继承 | 读原 v2 计划、用户手册 Cookbook 证据、已抓 320 篇公开文档；确认 Managed 优先、Forward 不做、SSE 新连接不复播历史、usage.total_credits 为权威快照 | 调研计划 v2；`docs/01-PRODUCT.md`；`docs/04-API-AND-COMPATIBILITY.md` |
| B. 技术选型与脚手架 | 选择 Node 22 + TypeScript + Express 5 + React 19 + Vite 6 + React Router 7；`node:sqlite` WAL；pnpm；设立 server/web/tests/sandbox | `package.json`、`tsconfig.json`、`vite.config.ts`、`server/src/db.ts` |
| C. 模型通路实证 | 真实探测 OpenCode Go 模型目录；确认 OpenAI 兼容 chat/completions 流式入口与必需的 `x-opencode-session`；解析 final usage、list_cost、reasoning 与工具调用增量；验证 DeepSeek 官方流式 chat endpoint | `server/src/model-catalog.ts`、`server/src/gateway.ts`、`opencode-catalog.snapshot.json`；见 `4.1 |
| D. 数据与契约 | 建 workspace/agents/environments/sessions/events/usage_ledger/skills/memory/secrets/deployments/webhooks/api_keys 等表和种子；实现 Cloud API 与 Console API；错误信封、分页、认证、预算、版本、归档 | `server/src/db.ts`、`api.ts`、`serialize.ts`、`events.ts`、`util.ts` |
| E. Runner 与沙箱 | 写模型—工具循环、流式事件、取消、重试、预算、用量；Docker 镜像与执行器；修 bind mount 导致 Docker 启动挂起后，改 named volume + docker cp | `server/src/runner.ts`、`server/src/sandbox.ts`、`sandbox/Dockerfile`、`sandbox/build.sh` |
| F. 控制台 | 15 个路由页面、统一 AppShell 侧栏/顶栏、可访问性语义、表单验证、toast/modal、Markdown；浅暖白、黑主按钮、绿色强调的高留白原创视觉 | `web/src/App.tsx`、`components.tsx`、`store.tsx`、`pages/*.tsx`、`styles.css` |
| G. 真实 E2E | 浏览器 UI 创建会话；OpenCode Go 调 9 次模型、跑 Write/Read/Glob/Bash；修沙箱后 Bash 输出 sandbox-ok 与 hello.txt；补 DeepSeek 官方最小对话验收 | 两会话与用量账本；`docs/evidence/04-...png`、`11-...png`；`docs/05` |
| H. 自动化与文档收尾 | 17 项隔离契约测试；typecheck/build；补 budget 校验缺陷并回归；产品/架构/交互/API/验收/ADR/README 与失败复盘 | `tests/contract.test.ts`；`docs/01..06`、`docs/adr/*`、`docs/evidence/*` |

## 3. 实现中的关键设计落点

### 3.1 模型网关与目录

- OpenCode Go 与 DeepSeek 官方都走服务端发起的 OpenAI-compatible `/chat/completions` 流式请求；密钥只在服务端从环境变量或 `~/.dsh/.credentials.yaml` refs 读取，从不回传浏览器或写进文档。
- OpenCode Go 对每个请求随机生成并带 `x-opencode-session`；流式响应累积 content/reasoning/tool_calls，以最终 usage chunk 的 prompt/completion/cached/reasoning 和 `usage.opencode.list_cost` 记账。缺 list_cost 时按目录价估算，并明确标 DeepSeek 的目录价是估算值。
- 目录刷新用 15 秒超时、3 次重试，成功缓存到 settings，失败退回内置快照；DeepSeek 官方两条手动加入并保留。
- 不是所有目录条目都能被 Agent 使用：type !== chat 的 decision/embedding 被标 unknown 并不能选；2 条上游训练数据政策阻断项返回 policy_restricted。没有绕过策略。实际全流程只跑了 opencode-go:deepseek-v4.1-flash 和 deepseek:deepseek-flash；其他代表模型做了流式连通探测，不等于每个模型都做完任务验收。

### 3.2 事件与 SSE（ADR-0003）

- `events` 表是事实记录：SQLite 自增 seq 提供单会话内顺序，公开 id 为 evt_ + 随机 hex。`appendEvent` 先落库，再通过本地 EventEmitter 广播，SSE 帧带 id/event/data。
- 遵循文档的现代语义：无 Last-Event-ID 的新 SSE 连接从当前尾部开始只推后到的新事件，不回放历史；客户端先从 List Events 拉历史（order=desc 取最新再反转），再接实时流。有效 Last-Event-ID 才从该事件之后回放，未知或错属返回 400/404。
- `event_start`/`event_delta` 是临时流式帧（只对允许的 agent.message、agent.thinking 发）；最终完整 agent.message 事件落库并以同 id 出现，前端用完整内容覆盖流式文本。只请求不带 delta 的普通事件仍可正常工作。
- 轮询 6 秒兜底 + SSE 合并按 id 去重；断线重连或意外失败会重新拉近期历史。SSE 是 in-process、每实例独立，不支持水平扩展的多副本实时总线。

### 3.3 Runner 生命周期与取消

- Session.status 只在 idle / running / rescheduling / terminated 间持久；canceling 只是 cancel 请求的响应态，不是数据库持久枚举。POST cancel 活跃 turn 回 202，空闲是 200 no-op；active 再发 user.message 默认 409（没有在 UI 暴露不可靠的 steer）。
- 一次 turn：写 user.message → status_running → 循环模型流（span start/end、流式传消息、usage_ledger）→ 模型要工具就执行并记录 agent.tool_use / agent.tool_result → 下一轮；最终发 session.usage 快照、status_idle 与 stop_reason。
- 重试：可重试网关错误最多两次，状态 rescheduling，不重发用户消息也不重放已产生片段；失败有 session.error；预算到达会 budget_reached；最多工具回合受 YANGCLOUD_MAX_STEPS（默认 12）限制。
- 取消：设 cancel_requested 并 abort 模型流；**进入 Docker exec 的工具不能即时中断**，在工具返回后才在循环边界停止。因此取消不是毫秒级强杀承诺。服务重启时 recoverTurns 把中断的 running turn 改 queued 重排，这是 MVP 取舍；对正在执行的不确定外部副作用的幂等未做证明。

### 3.4 沙箱与文件（ADR-0005）

- 容器由 yangcloud-sandbox:latest 提供 node/bash/python/git 等；Docker 参数：--init、--cap-drop ALL、--no-new-privileges、--pids-limit 256、--cpus/--memory/--memory-swap、--user 1000:1000、可选 --network none。不是 gVisor。
- 宿主目录 data/workspaces/<session_id> 是持久权威副本。容器挂 Docker named volume；每次 exec 前 host→volume 用 docker cp 同步，结束后 volume→host 到 staging 再替换。为了让容器用户可写，宿主导入副本临时放宽到目录 0777 / 文件 0666（仅本机受信工作区用）。
- 文件浏览/读取/写入/删除通过 Console 文件 API 操作宿主目录；workspace 路径限制拒绝绝对外部路径和 `..`，列表最多 600 文件并跳过依赖缓存目录，读预览上限 131072 字符、前 4KB 含 NUL 判二进制。

### 3.5 接口与安全边界（ADR-0007）

- Cloud API 前缀 /api/v1/cloud 与 Console API /api/console；统一错误信封 {type:"error",request_id,error:{type,message,code?}}；JSON 损坏 400、请求体 >4MB 413、验证错误带明确 message。
- 认证接受 `yc_console=1` 的本地 HttpOnly cookie、Bearer token 或 x-api-key。API Key 的 SHA256 入库，创建响应只显示一次 yc_live_ 明文，之后列表只能看 prefix/last4；撤销后立即 401。
- 仅监听 127.0.0.1。`/api/health` 设置本地便利 cookie 是演示机制，不是登录：没有注册、成员、RBAC、租户切换，不能直接当公网 SaaS 暴露。
- 原始密钥与数据不写进仓库文档；data/、node_modules/、web/dist/ 在 .gitignore。交付目录未初始化 git 仓库（见 README）。

## 4. 故障与修复复盘

| 编号 | 现象 | 定位 | 处理与教训 |
|---|---|---|---|
| F1 | 首次 run_code 把 package.json 等和安装塞在一个程序里报语法异常，未产生文件 | JS 模板字符串里的字面量被工具解析器当程序语法 | 改为 JSON.stringify 对象写 package/tsconfig、分开写配置文件后成功。大段内容优先用数组行拼接。 |
| F2 | `providerCredential` 初次用 ESM 没有的 require | Node ESM 作用域 | 改为顶部 import fs/os；密钥值不打印。 |
| F3 | dashboard 500（Cannot read properties of undefined, reading map）；bootstrap counts 查询参数错 | topModels 取了 get 返回单行；多传或少传 SQL 参数 | 用 all 返回列表并修 count 查询参数。复查时又修了预算 max_credit_cost<=0 未校验。 |
| F4 | 首个真实会话的 Docker Bash 一直卡住，容器停在 Created / Pid0；重启 Docker CLI 后 echo 临时可用但仍会复发，两轮失败保留在会话事件中 | 隔离到该 macOS Docker Desktop 上 host bind mount (`--volume hostdir:/workspace`) 的 `docker run -d` 挂起；未定位 Docker 内部根因 | 改 Docker named volume + docker cp 双向同步；同一历史会话重发 Bash 验证成功 sandbox-ok/hello.txt 22B。把失败卡保留，不美化历史。 |
| F5 | 工具调用超时后永不 settle，服务或沙箱状态恢复不稳 | docker CLI 子进程 SIGTERM 也没退；容器缺失或 State.Running=false 未及时判失败 | execFile 加 killSignal SIGKILL、Node 侧安全 kill 定时器（timeout+12s）、start 后 inspect Running；容器启动超时杀 CLI 后会话能回 idle，错误可见。 |
| F6 | 新建会话弹窗初版无样式，按钮挤成原生样式 | CSS3 覆盖了页面但漏了 modal 的 agent-option 等 class | 追加 CSS4 2902 字符（agent-option-grid/.selected、budget-box、pick-summary 等）；重拍 `10-new-session-modal.png`。 |
| F7 | docs/README/05 数据与口径一度不一致 | 文档更新顺序；可用 chat 数与目录条目数混淆；05 截图标题写 10 而实有 11 | 已把 28 可用 chat + 2 policy_restricted 写清（38 条 OpenCode 条目），README 更新为 2 sessions/3 agents，05 改 11 张并做链接和结构检查。 |
| F8 | 文档中 JS 模板字面量用 Markdown 反引号导致写入失败；PTC 正则循环重写 regex 对象 120 秒超时丢变量 | 工具调用语法限制；循环内新建 regex 使 lastIndex 复位 | 写文本用 ` 占位后统一 replace 成 backtick，或直接数组行；循环 regex 移到外面。属于过程教训。 |
| F9 | Node 检查 DB 时 node -e JSON.stringify 换行字面转义报 SyntaxError，双引号 SQL 字符串被当 identifier | shell 字符串转义与 SQLite identifier 规则 | 用单引号字符串参数和 base64 管道脚本检查；只影响排障，不改业务数据。 |

## 5. 证据索引（可复核）

| 内容 | 位置 |
|---|---|
| 17 项自动契约测试的名称与输出摘要 | docs/05 `2；tests/contract.test.ts |
| OpenCode Go 完整 E2E 状态、事件、9 次调用、文件 sha256 | docs/05 `3.1；data/yangcloud.db；data/workspaces/sess_209b1ed.../hello.txt |
| DeepSeek 官方真实答复、1020/10 tokens、0.01 credits | docs/05 `3.2；docs/evidence/11-deepseek-official-session.png |
| 最终用量 10 calls / 0.22 credits 的模型拆分与原始 USD | docs/05 `3.3；/api/console/usage；docs/evidence/07-usage.png |
| 11 张最终 UI PNG（概览到官方会话） | docs/evidence/；docs/05 `4 |
| 产品范围、设计令牌、架构、API 与兼容差距 | docs/01..04；docs/adr/README.md |
| 验证命令与验收边界 | README.md · docs/05 `5–6 |

最终快照数字：server/src + web/src + tests 的 TypeScript/TSX/CSS 源共 6030 行（含 CSS，不是 LOC 质量评分）。docs/evidence 11 张 PNG 约 11 MB。服务运行于 http://127.0.0.1:4310，/api/health 200。真实账本：2 个会话、3 个 Agent（2 seed + 1 验收）、10 次模型调用、0.22 credits，其中 0.21 来自 OpenCode 9 次、0.01 来自 DeepSeek 官方 1 次。

## 6. 复现与回滚

- 复跑：`pnpm typecheck && pnpm test && pnpm build`；运行 `pnpm start`。测试用独立临时数据目录与随机端口，不改这份 data。
- 重看真实数据：打开 http://127.0.0.1:4310 → 会话 → 「UI 冒烟测试：写一个问候文件」；看文件页的 hello.txt、用量页的 ledger。DeepSeek 官方最小回复是同列表第二条。
- 重置演示：停服务后移走 data/（仍要先备份真实账本）；重启会回到 2 seed agents、2 environments、2 skills、1 memory store、0 sessions 的初始状态。
- 若要把项目交给别人：不要在 git 提交 data/ 与任何凭据。密钥当前来自服务端环境或本机 ~/.dsh；换机器要自己提供 OPENCODE_GO_API_KEY / DEEPSEEK_API_KEY。Docker 镜像需要重建或导出。

## 7. 未完成与下一批（不粉饰）

1. **真正的租户、登录、RBAC**：tenant_id 实际隔离测试、成员与项目、API key scope、审计；再谈公开 SaaS。
2. **执行安全**：gVisor/microVM、网络/镜像供应链、workspace 强隔离、命令审批 evaluated_permission ask/deny 与人工确认事件流、可中断 exec。
3. **全量成本**：sandbox_runtime_credits 秒级计量、tool credits、充值/余额/并发锁账、对账；消除 floor2 对账差异的说明与策略。
4. **Qoder 全契约**：按 v2 的 P0/P1 清单补齐尚未完成端点与字段，建立自动 golden diff 或人工契约矩阵；只有达到才升级 1:1 声明。
5. **高可用运行**：Postgres 或 durable queue、分布式事件总线、多 worker 与 SSE gateway；有 200 sessions × 2k SSE 实际压测数据后再声称。
6. **体验补完**：响应式、更多无障碍、自动浏览器 E2E、流式错误重连细节、API Reference 可执行示例完善、多模型全量 E2E 矩阵。

未完成范围以 docs/05 `6 的边界台账为准。今晚的交付是一个真实可信的 available v0.1，不是长期团队 38 周验收的替代品。

## 8. 关联文档

- [README](../../README.md)
- [01 产品](01-PRODUCT.md) · [02 架构](02-ARCHITECTURE.md) · [03 交互](03-INTERACTION-DESIGN.md) · [04 API](04-API-AND-COMPATIBILITY.md) · [05 验收](05-TEST-ACCEPTANCE.md)
- [ADR 索引](../../decisions/README.md)

## 9. v1.0 第二轮自验补记（2026-12-19 晚 — 12-20 凌晨）

用户要求不要停在“能跑”，而由我自行验证、修复界面还原与审美问题，交付完整可用结果且不再让用户测试。第二轮不扩 38 周业务范围，只用真实浏览器、真实 API、真实模型和 Docker 重新验收，并把发现的问题修完。版本 v1.0.0 表示这一轮自验加固完成，不表示产品范围扩大到 v2 全量。前 7 节是 v0.1 时点；其中响应式、无障碍、可中断 exec 等旧缺口已在第二轮补做，当前状态以 07 为准。

- 参考基线：对照 Qoder Cloud Agents 11 张控制台参考截图，吸收暖白、窄侧栏、克制留白、黑色主按钮与绿色点缀；保留 YangCloud 品牌与自有中文信息架构，不复制 logo、图片、文案。宽屏主内容改为与 topbar 左缘对齐，侧栏收敛为五组。
- 真实数据：概览 hero 去掉虚拟状态与金额，改为 dashboard 返回的真实 Agent / 会话 / credits / provider 状态。
- 无障碍：axe-core 4.10.2 初始审计 701 个问题节点，修对比色、标题层级、landmark 与 CopyButton 名称；后来在有文件的工作区与打开的新建会话弹窗中继续修文件树小字、Modal aria-labelledby、select aria-label 与预算选项文字对比。最终 16 个路由状态和弹窗预算关/开均 0 violations。审计报告见 docs/evidence/axe-final-v1.json。
- 响应式：新增四个宽度断点；1200 以下侧栏改带遮罩抽屉，Escape / 点链接 / 点遮罩可关闭，菜单有 aria-controls/aria-expanded；390×844 全 17 路由无横向溢出，768×1024、1024×768 全 16 路由无溢出与 console error，2048 宽检查通过。
- 功能缺陷：无头浏览器审计抓到文件页读文件报 404。Files.tsx 误用 cloudApi 调 /files*，实际路由在 consoleApi；已改调用并回归浏览、编辑保存、新建、删除及 404。此缺陷首轮契约测试虽覆盖后端也没抓住 UI namespace，说明必须有真实浏览器网络检查。
- 取消缺陷：旧版不能中断正在执行的 Docker Bash。新增 AbortSignal 到 execInSandbox，以 YANGCLOUD_EXEC_TOKEN 定位本次进程并 TERM→350ms→KILL；runner 写 is_error 的 tool_result 后立刻 break。真实 sleep 45 测试：API 202 → idle/cancelled 518ms，UI 点停止 638ms，无残留 sleep 进程，后续消息恢复成功。
- 真实新 E2E：通过 UI 创建「数据分析师」并升到 v3（绑定技能）、用 light 环境 / 默认可选记忆 / 1 credit budget 开会话；模型写 14 行 sales.csv、只用标准库的 analyze.py 和 analysis_result.json，用 Bash 实际运行并修正键名，报告中的销售总额 68,349.50、区域与产品占比核对一致。6 工具全成功，idle/end_turn，0.54 credits，预算 54%，active_seconds 43；文件页读取 JSON 成功。
- 最终数字（2026-12-19 晚至 12-20 凌晨）：4 Agents、4 会话、0 运行；20 次模型调用，0.84 credits，44,662 输入 / 4,593 输出 tokens；两个 provider ready。最终 typecheck / test / build 见 07 记录。

- 部署并发守卫：v1.0 核查发现进程内 Set 只挡同一瞬间的回调，首个 run 已入队后再次手动 POST 可绕开。server/src/api.ts 增加 deploymentHasActiveRun，按 deployment_runs JOIN turns 查同部署仍 queued/running 的 turn；命中返回 409。本轮新增契约测试一项（17→18），并让测试进程使用无效的模型 Key 占位，避免异常时消耗真实余额。

详见 [07-SELF-AUDIT.md](07-SELF-AUDIT.md) 与 [ADR-0009](../../decisions/0009-self-audit-hardening.md)。
