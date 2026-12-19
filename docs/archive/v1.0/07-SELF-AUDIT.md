# 07 · v1.0 自验、可用性修复与真实回归

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


> 版本 v1.0.0 · 自验窗口：2026-12-19 晚 — 2026-12-20 凌晨（Asia/Shanghai）
> 被测服务：http://127.0.0.1:4310 · 工程：/Users/mac/Desktop/AI/YangCloud/yangcloud
> 前置基线：[05 · 测试与验收记录](05-TEST-ACCEPTANCE.md)（v0.1 首轮，仍是历史记录）

**这一轮的目标不是再加一批页面，而是由开发者自己验证并修掉真实问题。** 我以 Qoder Cloud Agents 控制台截图作参考重新审了信息架构、宽屏对齐、响应式、无障碍和真实数据，再通过浏览器、REST API、真实模型与 Docker 回归。下面的数字与截图都来自实际运行；未完成的内容留在第 9 节，不把自动审计等同于完整产品认证。

## 0. 一眼看结果

| 验收面 | 最终证据与结果 |
|---|---|
| 严格类型检查 | pnpm typecheck exit 0 |
| 自动契约测试 | pnpm test → 18 passed / 0 failed（v0.1 的 17 项 + 本轮新增部署并发守卫 1 项）；浏览器审计与真实运行仍是人工驱动证据，不冒充自动用例 |
| 生产构建 | pnpm build exit 0；Vite 6.4.6，1862 modules；CSS 101.34 kB / JS 645.97 kB（gzip 194.29 kB）；只有 >500kB 的体积提醒 |
| 无障碍自动审计 | axe-core 4.10.2：16 个路由状态、新建会话弹窗默认与开启预算两个状态均 0 violations；结果见 [evidence/axe-final-v1.json](../../evidence/axe-final-v1.json) |
| 响应式 | 390×844、768×1024、1024×768、2048 宽预览；所有审计路由无横向溢出，移动抽屉可开、可关、可导航；见第 5 节 |
| 新真实 E2E | 数据分析师：6 个工具均成功，生成并运行可复现分析，终态 idle / end_turn，0.54 credits / 预算 1；见第 6 节 |
| 取消链路 | 用户点「停止本轮」638ms 后 idle / cancelled，工具进程终止且没有残留 sleep；API 场景 518ms；见第 7 节 |
| 最终本地状态 | 4 Agents、4 会话、0 运行中；20 次模型调用，0.84 credits，44,662 输入 / 4,593 输出 tokens；两个模型 provider ready |

## 1. 自验方法与口径

- **参考基线**：在登录态 Qoder 控制台查看了 11 张参考画面（智能体列表、新建智能体、会话、部署、环境、文件、技能、密钥、记忆、Webhook、扩展）。吸收的是暖白背景、约 236px 窄侧栏、克制的边框与留白、黑色主按钮与绿色辅色、分组导航；保留 YangCloud 标识、自己的中文文案和已实现的页面，不复用 Qoder 的 logo、图片、品牌或源码。参考素材只作本地审计，不提交。
- **不是照抄空态**：Qoder 参考画面多数没有数据；YangCloud 已有真实演示数据，所以列表、用量图和会话页保留信息丰度，参考只约束排版和层级。没有做像素级 diff，审美结论按「是否一致、是否清楚、是否自洽」判断。
- **四层实测**：① Node 脚本通过 CDP 对多个宽度逐路由量 scrollWidth、clientWidth、h1、console error 并存图；② 把 axe-core 4.10.2 临时注入浏览器，对真实 DOM 跑 WCAG 2.0/2.1/2.2 A/AA + best-practice；③ 以 console cookie 或 API Key 调用真实服务，再查 SQLite 派生出的公开 API；④ 在内置浏览器里实际操作创建、编辑、发送、停止、文件读写，并看真正截图。
- **数据不改写**：自验新增的 Agent 与 Session 都保留在 data/ 中作为可查证据；测试不改已结束会话的账本（取消测试使用新增会话、新消息）。下文的 credits 是当时的累计快照，之后若继续聊天会增长。
- **版本口径**：v0.1 是首轮垂直切片；v1.0.0 是第二轮自验加固后的版本。产品范围仍小于原 38 周 v2 全量，不做范围膨胀声明。

## 2. 对照参考后的界面修订

| 参考观察 | 本轮落地 |
|---|---|
| 宽屏主区贴合左侧，不虚居中；标题和控件层级克制 | 原来 .content 有 max-width 与 auto margin，在 2048 宽时留下不必要的左空档；改为全宽可用并统一左右内边距 44，小屏逐级减小；宽屏内容左缘与 topbar 对齐 |
| 信息架构按对象与生命周期分组；面包屑与页面语境一致 | 导航从四组改为五组：开始（概览）、智能体平台（智能体 / 会话 / 部署）、资源（环境 / 文件 / 技能 / API Keys / 记忆）、配置（Webhooks）、可观测性（模型 / 用量与成本 / API 参考）。顶栏的文档入口改为应用内 API 参考；保留生成当前路径的面包屑 |
| 首页首屏应该像「工作台」，不是宣传海报 | hero 原来有固定写死的「正在运行 / 本次任务 4.30 credits / pnpm build passed」装饰；现在取 /api/console/dashboard 的真实 running、最近会话 total_credits 与 provider 连接状态。最终显示「当前空闲 · 可以开始新任务」「最近任务 0.08 credits」「yangcloud status ✓ 2 / 2 已连接」 |
| 参考的空态很安静，但产品已有工作要显示 | 保留已有数据卡片与真实列表，不为了像空参考而删数据；空态组件仍是原生的标题 / 说明 / 主 CTA 层级，并把标题从 h3 修为 h2 修正标题跳级 |
| 常见控件一致、不引入第二个视觉系统 | 没有新增 npm 依赖或重写视觉框架；沿用 React 19 + lucide + 已有 CSS 变量。仅把审计工具 axe-core 通过 CDN 临时注入，不进运行时 |

## 3. 发现并修掉的问题

### 3.1 文件页界面实际依赖了错误的 API 命名空间（功能 bug）

首轮只跑后端契约，没有用真实浏览器检查文件页的网络请求。本轮 390 宽审计时，两个带会话的文件页持续出现 console 404；回源码确认 web/src/pages/Files.tsx 用 cloudApi 调 /files、/files/read、/files/write、/files/delete，但可用的工作区文件路由是 consoleApi 的 /api/console/files*。改为 consoleApi 后页面真的读到 4 个文件；逐项操作回归：按路径筛选（sales → 只有 sales.csv，清空后恢复 4 个）、新建 README.md 并编辑保存（330 → 403 字节，API 读回含新增句）、通过确认弹窗删除临时文件（列表回到 4 个，再读该路径得 404）、打开 analysis_result.json 看到完整 1,494 字符预览。该类错误说明必须做浏览器网络级回归，不能只测 API。修复后的日志零 404。

### 3.2 正在执行的 Bash 不能真正停止（取消链路 bug）

v0.1 的 POST cancel 能中止模型流，但工具调用只在下一次 step 边界看标志，正在 docker exec 的 sleep 仍会等到超时。这跟我写给用户的「停止」不一致，因此本轮把它当作功能缺陷修复。

- server/src/sandbox.ts 的 execInSandbox 接受 AbortSignal。取消时对 docker exec 客户端进程 SIGKILL，并把每次执行随机生成的 YANGCLOUD_EXEC_TOKEN 注入 exec 环境；用第二个受限 docker exec 在容器 /proc/*/environ 中找出带该 token 的进程，先 TERM、等 350ms 再 KILL，只针对本次命令，不做全容器 kill。异步清理完成后仍同步工作区，并清掉 abort/close/error 监听和定时器。
- server/src/runner.ts 将本轮 ac.signal 传入工具；停止时把 tool_result 记为 is_error，文案说明本轮已由用户停止；写回后立刻 break，不再把停止后的结果发给模型继续推理。容器保留，下一轮可以继续用。
- 结果：API 发 cancel 2ms 就回 202，518ms 后 Session idle / stop_reason {type:'cancelled'}。最终 9 条事件里 agent.tool_result is_error=true 且说明已停止；docker top 只剩 docker-init 与 sleep infinity，无 sleep 45 残留。同会话再发一条 echo cancel-recovery-ok 的消息，经历一次自动 retry（出现 session.status_rescheduled）后完成，工具结果为 cancel-recovery-ok / exit=0，中文正常收尾。UI 用真实会话复测：点「停止本轮」到 idle/cancelled 638ms，右侧用量更新到 0.08 credits，停止后的按钮与提示正常；证据见下。仅对本地 Docker 的 sleep 45 场景作此声明，不构成对不可杀内核态挂起的硬实时保证。

### 3.3 无障碍与语义问题

- 第一次 axe（v0.1 初始组件）在 15 个页面报了 701 个问题节点：color-contrast 688、heading-order 7、landmark-unique 4、button-name 2（严重程度含 serious / moderate / critical）。这轮先修色：把浅灰小字、placeholder-like 信息、代码 token、预算选项小字、文件树扩展名的颜色调深，同时保留主色和层级；然后修语义：卡片 / 空态标题层级、五个 aside 的 aria-label、导航 / 区域唯一名称、复制按钮可读名称、代码块按钮名。
- 数据加载后又有新节点：文件树里 9px 的 JSON/PY/MD/CSV 后缀过浅；改成 10px 的 #60685d，目录色同步。新建会话弹窗有 aria-dialog-name、两个 select 的 select-name 与 8 个低对比文本节点；Modal 统一用 useId 产生标题 id 并给 role=dialog 加 aria-labelledby，标题 input 与两个 select 各有中文 aria-label，预算选项文案颜色调深。
- 最终复核：从首页开始，依赖路由的 popstate 遍历 16 个状态（首页、智能体列表 / 新建 / 编辑、会话列表 / 取消回归详情、部署、环境、有 4 个真实文件的文件页、技能、记忆、API Keys、模型、用量、Webhooks、API 参考），全 0 violations；新建会话弹窗预算关、开都 0。axe 每路由仍有 1 个 incomplete（用量页 2 个），属于工具需人工确认的项，不能写成「所有可访问性已认证」。报告：[evidence/axe-final-v1.json](../../evidence/axe-final-v1.json)；它记录 routes 的 h1、passes、incomplete 和 modal 结论，原始报告时间 2026-12-19 23:59:49 +08:00。

### 3.4 响应式与抽屉

全站新增 1200 / 920 / 760 / 600 四个断点。1200 及以下固定侧栏变成带遮罩的抽屉；Esc、点遮罩、点导航链接三种关闭路径都实测；菜单按钮有 aria-controls、aria-expanded；920 及以下 hero 上下堆叠，会话双栏改成聊天主区 + 下方用量侧栏，文件编辑器上下布局，多列统计变两列；760 及以下列表行、页面标题、模型/会话/表格控件折叠或横向滚动，弹窗不超出视口；600 及以下进一步收紧；prefers-reduced-motion 关闭动画。断点主要样式在 web/src/styles.css 尾部，响应式行为不依赖额外 JS 库。

审计矩阵（Node CDP 脚本，驱动本地 Chrome；只抓真实页面）：
- 390×844：17 个路由状态全部 ready，document 的 scrollWidth = innerWidth = 390，无横向溢出，无 page error；两个文件页在修 404 后 errors=0。看板和列表堆叠截图已人工目检。
- 768×1024 与 1024×768：16 个路由状态 over=0、errors=0；hero 在 768 已上下堆叠，1024 仍并排，侧栏均为抽屉。
- 2048 宽内置浏览器 + 最终 1600×850 下采样：主导航五组都可见，首页正文与顶栏对齐，4 / 4 数据真实，底部服务点与版本号可见；无横向溢出。
- 这验证的是 Chromium 近似视口，没有 Safari / Firefox / 真机 / 触屏手势矩阵，也没有宣称 WCAG 人工认证。

### 3.5 部署重复触发可绕开内存并发锁（契约守卫缺陷）

v1.0 对部署并发做自查时发现：runDeploymentNow 原先只有进程内的 runningDeps Set，而在首次调度结束后 finally 就把它删掉；这时部署产生的 Session turn 仍可能是 queued/running，再次 POST /api/console/deployments/:id/run 又会新建一个 Session 与 DeploymentRun，形成重复执行。修复：server/src/api.ts 新增 deploymentHasActiveRun(id)，按 deployment_runs 与 turns 的 session_id 联表查该部署仍有 queued/running 的 turn；runDeploymentNow 命中时返回 null，路由回 409 conflict_error「该部署正在运行，请稍后再试。」。新增契约测试 deployment run rejects an overlapping trigger with 409：第一次 200 并产生会话，第二次 409，该部署 runs 仍只有 1 条，最后取消该会话。自动测试从 17 项变为 18 项、全部通过。测试子进程另改用无效的 OPENCODE_GO_API_KEY / DEEPSEEK_API_KEY 占位值，确保契约测试即使异常也绝不花真实余额。

## 4. 真实销售分析 E2E（通过 UI 走完整链）

1. 在 /agents/new 新建「数据分析师」：研究图标，紫色，模型 opencode-go:deepseek-v4.1-flash，集齐 6 个内置工具；每次保存版本递增。随后在编辑器里保存并绑定「结构化写作（skl_report）」，最终 Agent agent_b9e33a2adc4e3fb23eb799b4 为 v3。其系统提示词要求脚本只用 Python 标准库、实际运行验证、不编造数字。
2. /sessions?new=1 选它，标题「销售数据分析：可复现脚本与结论」，执行环境 env_fast（轻量分析环境 0.5CPU / 768MB / 90 秒超时），记忆库 mem_default，预算开关打开并填 1 credit；创建 sess_8f72a16d98ad78f3aee6c9b3。API 回读证实 environment / memory / budget 都生效（不是仅 UI 状态）。
3. 在 composer 发送完整任务：写 sales.csv（14 行、2026 Q4、3 个地区 × 2–3 个产品，含 units 与 unit_price）；写仅标准库的 analyze.py 并计算总销售额、区域 / 产品占比、最高月份、输出 analysis_result.json；用 Bash 跑起来验证；给三条中文结论，不编造。通过 UI 的真实模型调用：23,541 input / 3,594 output tokens、active_seconds 43、总 credits 0.54 / 预算 1（54%），终态 idle / end_turn、无 session.error。整段 6 次工具调用都成功（Write sales.csv 607B、Write analyze.py 6,324B、Bash 运行、Bash 验 JSON、Bash sed 修正键名、Bash 重跑）。
4. 模型先写出的 JSON 有两个键名不一致，它自己用 sed 改为 top_region_by_amount / top_product_by_amount 后重跑，这是事件流与脚本里看得见的真实自我修正。最终 /workspace/analysis_result.json 与报告一致：14 行，日期 2026-10-03 至 2026-12-18；总销量 204，总销售额 68,349.50；区域 华南 25,652.50（37.53%，60 件）/ 华东 24,641.00（36.05%，75 件）/ 华北 18,056.00（26.42%，69 件）；最高月份 2026-11 27,737.50（40.58%）。三项地区占比合计 100%，合计金额回算一致；脚本用 Decimal，不是模型口算。报告没有把「验证通过」写成没发生的事。
5. 结束后的会话界面：消息、工具卡、思考 / 事件、反复运行后的中文报告与右侧用量都真实出现（[evidence/v1.0-01-sales-analysis-session.png](../../evidence/v1.0-01-sales-analysis-session.png)，1600×850）。点「打开文件工作区」→ /files?session=sess_8f72... 的真实页面有 4 个文件；选中 JSON 后编辑器载入 1,494 字符（1.5 KB「已保存」），内容包含 total_amount: 68349.5 与各区金额（[evidence/v1.0-02-analysis-files.png](../../evidence/v1.0-02-analysis-files.png)）。之后在文件页做了新建 / 编辑 / 保存 / 删除四类操作（见 3.1）。

## 5. 真实模型与取消链路的保留快照

v0.1 的已验证基线不被本轮覆盖：opencode-go:deepseek-v4.1-flash 的 hello.txt 会话（0.21 credits）与 DeepSeek 官方 deepseek:deepseek-flash 的「DeepSeek 官方模型接入成功。」回复（0.01 credits，1020 in / 10 out）仍可查，详见 [05](05-TEST-ACCEPTANCE.md)。本轮不重新夸称所有模型都试过：真实会话只覆盖这两个代表；其余 chat 目录可拿来做 Agent，统一网关供它调用，但未逐模型测。

取消回归使用单独会话 sess_b946840dc1e486fd8e623f88「取消回归：停止长 Bash」，通过 API 建（分析 agent，env_fast），所以它不影响销售分析的预算。首次 API 取消后 0.02 credits；UI 新消息再取消，累计 0.08、34 个历史事件（包括被停止的两轮）。恢复验证曾有一次自动重新调度后成功。最终该会话累计 0.08 credits、stop_reason cancelled、status idle。

截图索引（均在 docs/evidence/，本轮实际生成）：
- [v1.0-01-sales-analysis-session.png](../../evidence/v1.0-01-sales-analysis-session.png)：销售分析最终会话（6 工具、0.54 credits、预算 54%）
- [v1.0-02-analysis-files.png](../../evidence/v1.0-02-analysis-files.png)：/files?session=sess_8f72... 中打开 analysis_result.json
- [v1.0-03-cancel-running.png](../../evidence/v1.0-03-cancel-running.png)、[v1.0-04-cancel-stopped.png](../../evidence/v1.0-04-cancel-stopped.png)：UI 停止前 / 停止后的会话
- [v1.0-05-mobile-home.png](../../evidence/v1.0-05-mobile-home.png)、[v1.0-06-mobile-drawer.png](../../evidence/v1.0-06-mobile-drawer.png)：390×844 首页 / 抽屉导航
- [v1.0-07-tablet-home.png](../../evidence/v1.0-07-tablet-home.png)、[v1.0-08-compact-home.png](../../evidence/v1.0-08-compact-home.png)：768×1024 / 1024×768 首页布局审计
- [v1.0-dashboard-final.png](../../evidence/v1.0-dashboard-final.png)：最终数据状态下内置浏览器 2048 CSS 宽视口的概览截图（降采样 1600×850）
- [axe-final-v1.json](../../evidence/axe-final-v1.json)：最终 axe 审计的可机读摘要

移动 / 平板截图是布局审计时点的画面，可能早于新增销售分析 / 取消会话；用来证明响应式排版，不用来当最终账本数字。v0.1 的 11 张历史截图仍在 docs/evidence 01..11，不删除也不改写成 v1.0。

## 6. 最终本地快照（验收后）

| 对象 | 实际值 |
|---|---|
| Agent | 4：agt_fullstack 全栈工程师、agt_researcher 产品研究员、agent_83ea42f15233e984e527125e DeepSeek 官方接入验收、agent_b9e33a2adc4e3fb23eb799b4 数据分析师（v3，绑定 skl_report） |
| 会话 | 4：sess_209...（.21 / end_turn）、sess_942...（.01 / end_turn）、sess_8f72...（.54 / end_turn）、sess_b946...（.08 / cancelled）；全部 idle、无运行中 |
| 账本 | calls=20，credits=0.84，input=44,662，output=4,593，reasoning=334；19 次 opencode-go:deepseek-v4.1-flash 为 .83 credits，1 次 deepseek:deepseek-flash 为 .01 credits；原始 cost_usd .0092961 + .000159 = .0094551 |
| 模型服务 | bootstrap 40 条模型：OpenCode Go 38（28 可用 chat、2 policy_restricted、5 decision、3 embedding）+ DeepSeek 官方 2；两个 provider configured:true / ready |
| 运行方式 | 服务在 127.0.0.1:4310，/api/health 200 name=yangcloud version=1.0.0；数据在 data/yangcloud.db 与 data/workspaces（提交时忽略）；没有把模型 Key 写进代码或证据 |
| 构建 | 三命令最终复跑再确认；本地已验证 pnpm typecheck exit 0、pnpm test 18 passed / 0 failed、pnpm build exit 0 |

## 7. 复跑、证据与可维护性

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm typecheck
pnpm test
pnpm build
# 服务运行中则刷新即可；cold start 用 pnpm start（默认 127.0.0.1:4310）
```
- 自动契约测试现为 18 项（v0.1 的 17 项 + 本轮新增部署并发守卫 1 项），并只使用隔离临时数据目录 / 随机端口，不调真模型 / Docker / 真实 data；测试服务的 provider Key 已替换为无效占位值，异常时也不会消耗真预算。本轮响应式为脚本化 CDP 审计，axe 为临时注入页面，二者证据在 docs/evidence；没有为了数字好看把它写成 integration 测试。
- 证据文件与脚本源目录：docs/evidence；.research/audit 是本轮原始审计截图与中间报告，已被 .gitignore 忽略，不随仓库交付（里面可能有第三方参考截图）。本次交付的新截图以 v1.0-* 复制入 docs/evidence，旧 01..11 保留作 v0.1 历史。
- 本轮相关关键实现：server/src/sandbox.ts（AbortSignal / exec token）、server/src/runner.ts（传 signal / 停止后的工具结果 / 立 break）；web/src/styles.css（宽屏与四个断点、对比度、响应式 / reduced motion）、web/src/App.tsx（导航分组 / topbar / 移动抽屉 ARIA）、web/src/components.tsx（Modal / CopyButton / EmptyState 语义）、web/src/pages/Overview.tsx（真实 hero）、web/src/pages/Files.tsx（consoleApi）等。具体取舍与代价见 [ADR-0009](../../decisions/0009-self-audit-hardening.md)。
- 本轮将自动契约测试从 17 增至 18，新增的是部署重复触发返回 409 的守卫测试；同时把测试进程的两个 provider Key 设为无效的占位值，防止异常时花掉真实余额。其余浏览器、无障碍与真实运行证据是脚本化 / 人工驱动，不冒充自动回归。若以后继续开发，优先把核心取消场景与文件页的 consoleApi 回归写成自动测试，避免只靠人工复现。

## 8. 不能忽略的边界与下一批

1. **范围没有变成 38 周全量。** 仍然是单机本地版：单 workspace、本地便利 cookie、无登录/RBAC/多租户；Forward API / 企业空间 / 扩展 / QCA Realtime 未做；Webhook 仍只保存不投递；sandbox_runtime_credits 与 tool_credits 仍无秒级计量。这些都是清楚的 backlog，不是「v1.0.0」能掩盖的。
2. **测试不能外推。** 只实测了 2 个真实代表模型，其余 chat 模型有目录和统一网关但不是逐模型验收；沙箱是普通 Docker 不是 gVisor，不能当不可信公网租户的强隔离；取消是本地 sleep 场景实测，不是任意内核 I/O 的硬实时保证。
3. **自动审计不是认证。** axe 0 violations 表示在已审计的 16 个路由 DOM 状态与弹窗上没有该引擎的确定性规则命中，仍未做人工屏幕阅读器 / 真机 / Safari 测试，且每位路由仍有 axe 的 incomplete 待复核（见报告）。只有本机 macOS 的环境证据。
4. **参考对照是产品/视觉层面的。** 没有未登录便声称与 Qoder 的付费生产服务做过逐字段 golden diff；未实际用 Qoder 付费额度采样。对 Qoder 只用其控制台公开登录界面与文档作为参考，不复制品牌素材。
5. **数据在本地账本里。** 当前演示状态在本机 data/，不属 Git 提交。若把这套代码搬到别处，先 pnpm install、pnpm build、配置两个 provider 的 Key、确保 Docker 镜像 yangcloud-sandbox:latest 已构建，然后 pnpm start；种子是 2 Agent / 2 环境 / 2 技能 / 1 记忆库。
