# 验收报告（v2.2.0 当前快照）

> 时间：2026-12-20（Asia/Shanghai）· 对象：YangCloud v2.2.0 源码提交 `c809d9a` + 本轮文档归档（文档提交见 git log）· 相关：[文档中心](../README.md) · [测试策略](./test-strategy.md) · [证据图库](./evidence-gallery.md) · [边界与路线](../history/roadmap-and-limits.md)

![销售分析真实会话：模型使用沙箱工具生成脚本与结果，右侧是用量和文件入口](../evidence/v1.0-01-sales-analysis-session.png)

*真实场景截图 · 销售数据分析 Session 的最终回复；同一会话可在控制台回看工具调用/结果和持久文件。*

## 0. 结论先说清

**这是一个可本地运行的完整可用版本：真实模型、真实容器、流式会话、可认证的多工作区平台，以及模板、Webhook、可观测、文档和质量门。** 自动门槛全部通过（25 个契约测试、严格 TypeScript、结构守卫、构建、文档链接/图示校验），并有代表性真实链路证据。不是 38 周 Qoder 全量 1:1 复刻完工证明，也不是面向不可信公网客户的红队认证；两项区分在[边界](../history/roadmap-and-limits.md)。

本轮（文档归档）只改变 Markdown、图源 SVG/PNG、文档脚本与入口；不改 server/web 业务源码，不重置 `data`。可运行实例仍提供 v2.2.0：`http://127.0.0.1:4310`（loopback，管理员口令由交付消息告知，不能写进仓库或文档）。

## 1. 最后一道自动门槛

| 门槛 | 命令/声明的版本 | 结果 |
|---|---|---|
| 严格类型 | `pnpm typecheck` · TypeScript 5.9 strict，noEmit | 退出 0，无类型错 |
| 契约/集成 | `pnpm test` · `tests/contract.test.ts` | **25 passed / 0 failed**，无真实模型调用；临时数据目录、随机端口、无效测试 Key；第 25 项覆盖观测，第 24 项覆盖 Webhook 本地 receiver，第 23 项模板 |
| 架构守卫 | `pnpm arch` · `scripts/check-architecture.mjs` | 97 个 TS/TSX 模块（server 39 + web 58）、97 图节点、0 本地 import 环、0 层违规；SessionDetail 已薄成 43 行壳，App 壳薄，UI 不反向引用 store/api |
| 构建 | `pnpm build` · Vite 6.4.6 | 1897 modules 转译成功 → `dist/assets/index-DQqEdvsv.css` 150.61 kB（gzip 31.01）；`index-19UnOmiK.js` 716.50 kB（gzip 213.78）；index.html 0.46 kB；仅单 JS >500kB 提示，不影响构建通过 |
| 文档审核 | `pnpm docs:check` + `pnpm docs:diagrams` | **通过**：55 个 Markdown、743 条相对链接全部存在，54 篇 docs 文档均从根 README 可达；13 个图源 manifest、PNG 尺寸、SVG 元数据、围栏、疑似密钥与归档 banner 检查全过，errors=0。完整输出见[文档校验报告](../history/validation-report.md)。 |

`pnpm verify` = typecheck → test → arch → build，四项一条命令。自动证据的边界：契约测试有界、用自定义 Node 断言脚本而非全景集成平台；它不替代真实模型、Docker、浏览器、SSE 实测，后者见下。

## 2. 真实模型 / 沙箱 / 回归证据

| 场景 | 观察到的可核对结果 | 证据 |
|---|---|---|
| OpenCode Go + DeepSeek V4.1 Flash：问候文件 | 真模型经工具 Write → Read → Bash；`hello.txt` 22 B 内容“你好，YangCloud！”；最终中文确认。首两轮曾被 Docker bind mount 挂住，后改为 named volume+docker cp 才成功；保留旧的失败工具卡不修图，最终 idle/end_turn、0.21 credits、9 calls | [会话完整截图](../evidence/04-session-complete.png) · [文件](../evidence/05-files.png) · `sess_209b1ed353e31a083b008a53` |
| 数据分析：6 次工具调用、脚本可复验 | 模型写 `sales.csv` 与 `analyze.py` 并跑 Python 标准库；独立核账合计 68,349.50、14 行、三区域占比 37.53/36.05/26.42%、最高月 2026-11 27,737.50；0.54 credits、43 秒、4 文件；`analysis_result.json` 可在 Files 打开/编辑 | [会话截图](../evidence/v1.0-01-sales-analysis-session.png) · [工作区文件](../evidence/v1.0-02-analysis-files.png) · `sess_8f72a16d98ad78f3aee6c9b3` |
| DeepSeek 官方独立接入 | Agent `deepseek:deepseek-flash` 无工具场景准确回复“DeepSeek 官方模型接入成功。”，0 工具、1.020k input/10 output、0.01 credits；另一条使用该会话做 UI 回复回归，成功 | [官方会话截图](../evidence/11-deepseek-official-session.png) · `sess_942ba2c58b758cc03ce4882f` |
| 取消长 Bash → 同会话继续 | 运行中取消 API 202`canceling`、约 518 ms 后 idle/cancelled；真实浏览器按钮约 638 ms 后页面停止；`sleep 45` 不再残留，tool_result 标记已取消；下一轮同容器继续成功，期间还能看到瞬时重试/恢复事件 | [运行中](../evidence/v1.0-03-cancel-running.png) · [已停止](../evidence/v1.0-04-cancel-stopped.png) · `sess_b946840dc1e486fd8e623f88` |
| 场景模板 Project Pilot：真实产出 | 首页模板→详情→使用→命名/模型→会话向导仅**预填** starter；发送后 7 次工具成功、51 事件，写出 `project/plan.md` 25,349 B 和 `project/status-update.md` 2,904 B（目标/里程碑/任务/风险/待决策）。首轮 0.6 credits 预算在 0.65 时停止，属软上限；加到 4 后最终 2.76 credits。历史保留一次工具参数 JSON 过长的错误卡 | [模板图库](../evidence/v2.1-01-templates-gallery.png) · [会话最终](../evidence/v2.1-06-template-session-final.png) · `sess_b107f8f5b6a046bd6a3cb88f` |
| Webhook 出站与安全 | 真实出站 9 条带签名 POST（含1次探测 GET 不在签名验收）：验签全 valid；`/retry` 500→500→202 重试同一 event id、每次新 timestamp，8s/15s 间隔；`/redirect` 302 后只试一次即暂停并写原因；成功出站带 `session.status_idled`。随后验收端点已通过 UI 清理 | [重试与暂停](../evidence/v2.1-07-webhooks-retries-and-paused.png) · [投递历史](../evidence/v2.1-08-webhook-delivery-history.png) |
| v2.2 可观测真实 UI | 24 小时窗口，真实请求日志能搜到一次 404 的 `request_id`；合成 5xx 夹具（非真实事故）显示错误计数、P95、相关日志，然后移除回 0。发现/修掉 24h usage 被选中窗口缩小的口径 bug：SQL/窗口固定 `now−24h`，并在真实数据库临时插粒验证后移除 | [观测总览](../evidence/v2.2-01-observability-overview.png) · [1440×900 笔电截图](../evidence/v2.2-02-observability-laptop-1440.png) · [合成错误夹具](../evidence/v2.2-03-observability-injected-5xx-fixture.png) · [手机 390](../evidence/v2.2-04-observability-mobile-390.png) |
| 模块重构回归 | 重构后真实通过 UI 向原 DeepSeek 官方会话发“只回复：组件化回归发送正常。”→模型回复同文，用量 .02（两次 official call 累计）；18 页面路由 smoke 全 ready、0（正常路由）错、无横向溢出；route smoke JSON 证据保留 | [重构回归截图](../evidence/v2.1-refactor-session-regression.png) · [route smoke](../evidence/v2.1-refactor-route-smoke.json) |

**说明**：截图为当时历史画面（每轮数据量不同），不是把旧数字硬改写成今天的口径；最新合计在 `0`/`3`。截图里仍出现旧失败卡或“失败换一种再成功”，这恰好是证据链的一部分。验收过程中使用的示例 admin 口令只用于交付通知与登录，不应出现在图、文档或 git。

## 3. 运行实例与真实业务数据快照

- `GET /api/health` → 200，`ok:true`、`name:"yangcloud"`、`version:"2.2.0"`，并带 uptime/time；`GET /api/health/ready` → 200，`checks.database.status:"ok"`、`checks.request_log.status:"ok"`。健康探针无需登录，不泄业务数据。
- 登录后的 `/api/console/observability/overview?window=60`：`traffic.requests` 曾为验收集中的几百（本机探针也会计数），`server_errors:0`；`runtime.sessions = {total:6,idle:6,running:0,rescheduling:0,terminated:0}`，`usage_24h={calls:30,credits:3.88}`（这里 24h 固定口径，不随 window 变化），providers `opencode-go` 与 `deepseek` ready。`/observability/logs` 可过滤 `status_class=4xx`/`q`。
- `usage_ledger` 快照：**30 calls · 3.88 credits · input 123,251 · output 32,121 · cost_usd 0.0402776**（以最后一次读取为准；数据随新会话会增长）。按模型：OpenCode `deepseek-v4.1-flash` 27 calls/3.59 credits；OpenCode Go `qwen3.8-max` 1 call/0.27；DeepSeek 官方 `deepseek-flash` 2 calls/0.02。credits 是展示的单位（约 `list_cost_usd × 100` 逐次向下取整），不保证等于当前供应商官方账单；真实金额读 `cost_usd` 原值。
- `bootstrap.counts` 与数据库：**5 agents、6 sessions、0 running、2 providers、40 models**。Session 全部 idle：`sess_209b1ed…`（0.21）、`sess_942ba2…`（0.02）、`sess_8f72…`（0.54）、`sess_b946…`（0.08）、`sess_b107…`（2.76）、`sess_00840…`（0.27）。这些是验收业务数据；测试每次使用自己的临时目录，不读写这份 `data`。

## 4. 可访问性、响应式与文案

- axe-core 4.10.2 在 `/observability` 上检查 WCAG 2.0/2.1/2.2 A/AA 与 best-practice 组合：结果 `violations: []`，48 passes、2 类 incomplete（`aria-prohibited-attr` 1、`color-contrast` 13）。**incomplete 不等于通过**，只是 axe 不能自动判定；其余页面也有检查 JSON 而非声称逐条人工评审。历史其他页零违规的证据见 `docs/evidence/v1……axe` JSON。
- 响应式经 CDP 设置视口测量，390×844 全 18 条菜单路由无横向溢出/未处理 console error（旧 17 条见 [v1.0 自验](../archive/v1.0/07-SELF-AUDIT.md)），新版观测页 390 手机截图在证据库；侧栏 ≤1200 变抽屉并可 Esc/遮罩/链接关闭；1440 笔电高度下导航区可滚动，2048 内容左缘与顶栏对齐。操作细节见[控制台设计](../design/console-design.md)。
- 所有功能页中文标签；空态、错误提示、表单 aria/focus/对比度修过。未做线上真实读屏员全流程认证、Safari/Firefox 全矩阵，也没有 100% 全站全状态 axe 自动回归，别把单页 zero violation 说成全站合规。

### 4.1 下拉选择自查（2026-12-20 补录）

- 在 5 个页面文件中把 8 个原生下拉替换成共享自绘 Select（新建会话 2、部署 2、模板模型 1、文件会话 1、观测筛选 2），源码中原生 `select` 标签清零。组合框/列表框 ARIA、键盘搜索/方向键/Esc 与焦点归还、portal 的视口定位在 2048×1088 与 390×844 真浏览器中逐项检查。
- 真实筛选：模板的 30 个模型输入 `claude` 后只剩 1 项并可 Enter 选择；观测方法 POST 后表为 5 条、状态 4xx 为 4 条、清除后 100 条。查出自查真问题两处：原生 dropdown 残留视觉不一致、手机端长选项仍被省略号截断及观测路由表被挤（前者由替换解决，后者通过 600px 换行与 920px 表格最小宽 700px 横滚解决）。390 重测 errors=[]，labelClipped/descClipped 均为 0。
- axe-core 4.10.2 等待 Modal 动画结束后：模板使用弹窗 closed 的 `violations: []`（38 passes），30 模型菜单 open 的 `violations: []`（43 passes）；两者各有 26 个 `color-contrast` incomplete 节点，未宣称通过。证据：[模板菜单截图](../evidence/v2.2.0-select-template-model.png)、[新建会话环境截图](../evidence/v2.2.0-select-new-session-env.png)、[手机文件菜单](../evidence/v2.2.0-select-files-mobile.png)、[手机模板菜单](../evidence/v2.2.0-select-template-mobile.png)、[axe JSON](../evidence/v2.2.0-axe-select-template-model.json)、[390 几何审计 JSON](../evidence/v2.2.0-select-mobile-audit.json)。设计约束见[控制台设计 `4.2](../design/console-design.md#42-自绘-select统一选择控件)与 [ADR-0015](../decisions/0015-select-combobox.md)。未验证多选、虚拟滚动、真读屏员全流程或跨浏览器矩阵。

## 5. 尚未验证／未交付的边界

未实现：Qoder QCA 首页的 Craft Studio 视频工作台、Label Lab 标注、Agentic Teams 任务看板；Forward/企业空间/渠道/扩展，Vault、MCP/自定义工具/多 Agent 线程、Outcome 评测、Schedules；gVisor 真隔离、硬预算上限、sandbox runtime 计费、正式通知/邮局找回/SSO/完整 RBAC、OTLP 外部 trace/SLO。未做 30 个 chat 模型逐个真实推理、Qoder 付费 Session 逐字段 golden diff、公网压力/长稳/渗透、多副本高可用。自动测试覆盖固定样本，不能证明全部输入/并发无 bug；Webhooks 无人工重放队列、交付最多重试 3 次后 failed 只保审计，需对方按幂等键重放。完整清单与依据见[路线与边界](../history/roadmap-and-limits.md)。

## 6. 复现方法

```bash
# 1) 在仓库根 安装依赖（Node 22+ pnpm + Docker，一次性）
pnpm install
pnpm run sandbox              # 首次需要 Docker 镜像
pnpm verify                   # typecheck + 25 tests + arch + build
pnpm docs:check               # 文档链接/图示/围栏检查（本轮新增）

# 2) 启动（先配置真实 provider key，见配置参考）
pnpm start                    # http://127.0.0.1:4310

# 3) 首次打开是设置页：用户名、口令、显示名、工作区名
#    随后用真实账户登录；请勿复用示例 admin 口令为公网凭据。

# 4) 真实验证：创建一个“数据分析”类 Agent / 使用模板 → 新建 Session
#    发送一个能验证文件或计算结果的小任务 → 观察 tool 卡、文件工作区与用量。
```

回归判定不是只截一张好看图：要核对 DB/API 状态（idle`stop_reason`/usage/账本）、tool result 的 `is_error`、产物内容与独立计算，再归档证据。归档仅追加、不修旧截图；测试若失败要修根因并重跑 `pnpm verify` 后记录。

> 最新数据以这次验收快照为准；历史档案（v1.0 文档、v2.1 production 记录）自身的数字是当时快照，不覆盖本报告。当前入口、架构、使用、测试与边界分别见对应章节索引[文档中心](../README.md)。
