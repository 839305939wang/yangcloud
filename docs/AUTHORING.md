# 文档维护与写作约定

> 读这本手册的人：要新增功能、修 bug、做评审、更新验收证据或补图的贡献者。本文定义 YangCloud 文档**放哪里、写什么、怎么证明、怎么检查**。

## 1. 一条原则：文档是产品的一部分

事实必须能追到当前代码、可复现命令或一份有日期的证据。风格尽量简洁，但不能用“已完成/生产级”替代边界、计数值和复现路径。**当前说明只在一个地方做规范定义，其他页面链接它。**

## 2. 分层：按读者的问题放文档

| 目录 | 回答的问题 | 典型内容 | 默认时效 |
|---|---|---|---|
| guide/ | 我该怎么做？ | 快速开始、使用路径、术语 | 随产品行为更新 |
| design/ | 为什么这样设计？好不好用？ | 产品取舍、设计系统、交互 | 设计决定变化时更新 |
| architecture/ | 系统由什么组成、如何运行？ | 结构、数据、时序、模块边界 | 随实现更新 |
| reference/ | 这个接口/参数到底怎么定义？ | API、配置、安全、兼容性 | 随实现更新 |
| verification/ | 凭什么相信、验过什么？ | 测试、验收报告、证据索引 | 每轮验证追加 |
| operations/ | 如何部署、升级、排障？ | 运行拓扑、备份、runbook | 随运维事实更新 |
| history/ | 怎么走到今天？下一步不做什么？ | 历程、边界路线 | 追加，不改写过去 |
| diagrams/ | 一图胜千言 | SVG 源、PNG 预览、manifest | 随相关页面更新 |
| decisions/ | 当时为何这样决定？ | ADR-0001…0059 | 不重写 |
| archive/ | 当时的交付是什么样？ | v1.0/ v2.1 原文 | 只存档 |
| evidence/ | 原始凭证在哪里？ | 截图、axe、回归 JSON | 只增不改 |

新主题先判断它是否是某页的子集：**能挂到现有页就不新建文件**。不得在同一文件混写“当前行为”和“旧版本快照”；需要保留旧文就移入 archive/ 并在标题下加提示。

## 3. 页首状态与相对路径

- 当前页第一行是 H1，紧接着用 blockquote 写日期/版本/返回入口；例如本文。
- 历史归档页在 H1 下保留醒目的 **历史快照** 提示，说明被什么替代、不要当当前手册。
- 当前说明以 v4.9.0 为准：模型账本累计用于首页 Credits 已用并按用途核对（含独立提示词辅助），会话 usage.total_credits 仍是自己的权威快照；165 项门槛、136 模块与真实 Chrome 证据见 [验收报告](./verification/acceptance-report.md)、[ADR-0033](./decisions/0033-usage-credit-reconciliation.md) 与 [ADR-0032](./decisions/0032-sandbox-recycle-revive.md)。旧的 v4.8.0 空闲 TTL 回收/透明复活、v4.7.0 登录期自启动与 doctor、v4.6.0 可选公网 FRP、v4.5.0 架构透视等仍有效的边界按各链接正文与验收报告历史小节阅读；旧版本门槛数字只是历史，不能当当前事实。
- 正文里凡是提到已有文件，都以 Markdown 链接给出相对路径；图写 alt 文本；代码块标注语言（bash、text、json、ts、sql 等）。
- 不含绝对本机路径作为唯一位置；可以说明“仓库根的 server/src/…”。

## 4. 事实、数字与证据

1. **当前事实**写 v4.9.0 的 Credits 账本口径：首页总量为 `usage_ledger` 累计并明示含独立提示词辅助，用量页按用途核对；会话 `usage.total_credits` 与兼容的 `totals.credits` 仍为快照口径，不能混称账本总额。总 165 项自动测试（30 契约 + 9 Skill + 15 Runtime + 5 Lifecycle + 5 Media + 2 Terminal + 1 Remote + 32 FRP + 40 LocalBoot + 9 Prompt + 10 Draft + 7 Architecture）、136 模块/0 环/0 违规、156 份原始证据（53 PNG + 52 JPEG + 51 JSON，README 另计）。旧 v4.8.0 的空闲沙箱 TTL 回收/透明复活/保留宿主和 named 卷/搬迁 legacy 归属、v4.7.0 的登录期自启/doctor、v4.6.0 公网 FRP、v4.5 架构透视等仍有效的边界见各自版本小节与链接；此处列的是当前总览，不能再把旧版本称作“当前”。可复现路径：命令 → 输出 → 解读。
2. **当次实测**写清日期、输入、真实模型/沙箱、实际结果和异常；数字是快照，不承诺实时。实时值指到控制台或接口。
3. **证据**放 docs/evidence/，名称前缀表示版本/主题。引用时说明它证明什么；**合成夹具**（人为注入）必须标注；历史失败的卡不删除，解释当时的修复。
4. 禁止编造性能、并发、覆盖率、外部评测；没有跑过就写“未验收”，没有做的就写边界。`policy_restricted` 不绕过，不把目录收录写成“全部模型评测通过”。
5. 预算、错误率、credits 等易误解口径必须在定义处解释：预算为软上限；1 credit=$0.01 list cost；total_credits 是快照权威；观测 24h 独立窗口、匿名失败不可见、scan_truncated 可能低估。
6. 数字发生漂移时，先更新 canonical 页，再修引用处（docs/README 的导航不复制长表）。历史归档值不改。验收摘要由 verification/acceptance-report 持有。

## 5. 图：SVG 是源，PNG 是预览

- 全套图在 docs/diagrams/，由 **manifest.json** 登记 id、标题、kind、svg、png、description、used_by。读者从 [diagrams/README.md](./diagrams/README.md) 进入。
- 每张 SVG 有中文 `<title>`、`<desc>` 与 `viewBox`，用 1600px 设计宽度和本项目米白/墨绿/橙/红语义色；不把关键信息只放颜色。
- 所有图必须能在 PNG 预览里读清（正文 ≥ 15–18px，重要标签 ≥ 20px），不依赖外部字体/脚本/远程资源。复杂图在对应正文逐段讲，不把图当唯一说明。
- 改图流程：编辑 SVG → 运行 `pnpm docs:diagrams`（headless Chrome 渲染预览到同目录 PNG）→ 目检 PNG→更新 manifest/正文图号→`pnpm docs:check`。
- 若只想快速验证，可手动打开 SVG。manifest 不登记外部截图；产品截图和 axe 原文在 evidence/，用 [evidence/README.md](./evidence/README.md) 索引。
- 图号 01–13 与 docs/README 的图库清单一致；新图先增 manifest 与图库表，再增阅读页。

## 6. 维护流程与校验

**新增一个行为：** 先看是否有 ADR 或受影响当前页 → 改代码并写测试（tests/contract.test.ts 或相应脚本）→ 运行受影响命令 → 更新 guide/reference/architecture/verification 中的 canonical 段 → 如为重要取舍新增 ADR（下一个编号）→ 更新 timeline 的相关入口 → 跑校验 → 同一提交提交文档、代码与（如有）证据/图。

**校验命令：**

```bash
pnpm docs:check   # 文档：链接/孤儿/必读入口/图源清单/SVG 元数据/围栏/疑似密钥/归档标记
pnpm verify       # 代码与交付：typecheck → test → test:runtime → test:lifecycle → test:media → test:terminal → test:remote → test:frp → test:local-boot → test:prompt → test:draft → test:architecture → arch → build
```

`docs:check` 是机械底线，不是内容正确性的替代。评审还应抽读当前关键数字与证据是否对应；新账号、密钥、Cookie、原始请求体与个人敏感数据绝不能进入文档或 Git。

## 7. 评审清单

- [ ] 当前行为、计划、历史、证据四者是否分清？未验证的边界是否明说？
- [ ] API/命令/路径/字段是否与当前实现一致；能否从这页找到规范定义或复现命令？
- [ ] 有原始证据吗？数字有没有日期/上下文？若是合成夹具是否显眼标注？
- [ ] 链接都在 docs/ 内可跳转吗？文档是否把根 README 也当薄入口维护？
- [ ] 图是否有对应正文、alt、可访问标题/描述和 PNG？改 SVG 后 PNG 同步了吗？
- [ ] 冲突/过期时有没有以新 ADR 或新页替代，而不是默默改历史？
- [ ] `pnpm docs:check` 和影响代码的 `pnpm verify` 是否通过？

## 8. 归档规则（何时移、怎么移）

1. 大版本改变了当前行为或关键数字：把旧“当前说明”移入 `archive/v<版本>/` 或 `archive/v<版本>-主题.md`，H1 下加历史提示，再在 docs/README 的“当前版本一览”更新；不保留两套规范当前说法。
2. ADR 文件不改结论；新决定写新 ADR，并可在旧 ADR 顶部加一条“后来由 ADR-XXXX 扩展/替代”的短链接。
3. 证据永不覆盖。原图新增时可加版本前缀；已存在的文件名是引用目标，应保留。
4. 移动/重命名文档后，更新所有文档的相对链接与 diagrams/manifest.json 的 used_by/evidence/README 的引用；跑 `pnpm docs:check`。

## 9. 当前文档改版记录


2026-12-21 v4.10.0 文档补充：新增 [ADR-0034](./decisions/0034-workspace-collaboration.md) 与[工作区协作架构](./architecture/workspace-collaboration.md)，写清 7 天一次性可撤销邀请链接、原文只在创建时显示且仅存哈希、无邮件投递；实时 owner/member 角色、最后所有者守卫、移除或离开撤销该工作区会话与终端、零 membership 自动获得独立个人工作区、多工作区切换轮换 Cookie，以及资源/用量按工作区共享而无资源级 ACL/SSO/按用户成本。同步控制台 API 第 13 节、安全与 API 边界、用户指南/字段指南/概念/运行手册/部署升级/数据模型与前端架构、文档中心、根 README、验收报告、证据说明与图册、测试策略、时间线、路线及最终校验报告。最终自动门槛 174 项（新增 9 项协作集成，140 模块/0 环/0 违规/Vite 1920），隔离真实 Chrome 两视口 66/66、8 个 axe 状态 violations 为空（incomplete 不当通过）；新增 9 份原始证据 = 6 PNG + 3 JSON（含生产迁移前后只读快照），累计 165 原始 = 59 PNG + 52 JPEG + 54 JSON，加 README 共 166；不回填历史版本数字。
2026-12-21 v4.9.0 文档补充：先把实际线上口径不一致记录进 [ADR-0033](./decisions/0033-usage-credit-reconciliation.md)：概览 15.21 是未删会话快照合计，用量 17.28 是模型账本累计，相差 2.07 为 18 次无会话的提示词辅助。实现只在用量汇总增加按用途分组并在首页/用量页明说账本与快照，旧 totals.credits 保持兼容不删除。新增契约测试 1 项（共 165），真实隔离 Chrome 两视口 35 项检查及 4 个 axe 摘要，生产发布前后只读快照 2 份，4 PNG+3 JSON 共 7 新原始证据；文档中心、根 README、验收、图册、证据说明、测试策略、字段指南、控制台 API、数据模型、提示词辅助参考、时间线与校验报告同步。没有新 schema、预算、价格、模型调用或付费验收；axe incomplete 节点不当通过。
2026-12-21 v4.8.0 文档补充：新增 [ADR-0032](./decisions/0032-sandbox-recycle-revive.md) 与[沙箱生命周期](./architecture/sandbox-lifecycle.md)，解释仅按空闲 TTL 回收自有容器、按需透明复活而不删宿主投影/named volume、忙碌/终端/同步权威标记排除与单会话短锁+CAS/失败重试边界；配置参考加 TTL 默认 30 分钟/0 禁用与清扫默认 60 秒及 clamp，Sessions API/事件目录加 `sandbox` DTO 与回收/复活持久事件（非新 Webhook 类型）、运行手册补排障，测试策略/验收/证据图库/时间线/路线与边界/文档中心及证据索引同步最终 164 项（新增 5 项 lifecycle）、136 模块/0 环/0 违规与 149 原始证据（3 PNG+2 JSON 新增；49 PNG+52 JPEG+48 JSON）。隔离 live 的真实 Docker/终端/Chrome、TTL 20 秒/300 ms、宿主和卷数据保留、透明新容器读回及 axe incomplete 不当通过均已记录；上线补丁经窄 legacy 归属修复与真实 Docker 回归，新增[只读生产升级证据](./evidence/v4.8.0-lifecycle-relocation.json)（重启前后 6 个旧 hash 空闲容器由 NULL 接管为 running、6 个命名卷仍在），仍无新增真实模型或破坏性生产验收。
2026-12-20：按用户“统一归档、分层、图文并茂”的要求，将 task 阶段散落在 docs/01–10 与 adr/ 的 25 个 Markdown 重组为 guide/design/architecture/reference/verification/operations/history/decisions/archive 十类；旧 v1.0 与 v2.1 原文归档原样保留并加提示；新写当前入口、指南、设计、架构、参考、验收、运维与历程页，新增 13 张原创 SVG 图与 PNG 及自动文档校验。v2.2.0 归档完成；随后继续加入 v2.3.0 版本化 Skills、v2.4.0 沙箱中心化 Runtime 与 v2.5.0 Environment 配置/生命周期（ADR-0016/0017/0018/0019），当前范围与验证口径见验收报告。2026-12-20 后续按用户“使用文档全部重写、保持自包含”的要求，整体重写 guide/quickstart、user-guide、concepts 为 YangCloud 自包含流程（不依赖外部文档、明确多模态输入与控制台终端尚未实现）；v2.6 后端加固和证据另记 ADR-0019 与验收报告。2026-12-20 v2.7.0 新增 ADR-0020：显式 `workspace_authoritative_at` 权威状态、同步中断 failpoint 的真实 SIGKILL 恢复、FIFO `ConcurrencyGate`／`YANGCLOUD_MAX_ACTIVE_TURNS` 默认 4、15 项 Runtime 与 49 项自动门槛、两份 live JSON；历史 13 张图仍为冻结快照，当前恢复与调度以架构正文及 ADR-0020 为准。2026-12-20 v2.9.0 新增 ADR-0022：控制台沙箱终端（同源 HttpOnly Cookie WebSocket、uid1000 PTY、租约互斥、限额/审计、权威同步与显式断开回执）、架构页与 4 件 live 证据；自动 57 项（新增终端 2：1 纯逻辑 + 1 真实 Docker/进程），架构 113 模块，原 v2.2 图仍为历史快照。2026-12-20 v2.8.0 新增 ADR-0021：图片附件原图/元数据与 file 引用、Gateway 64 MiB 内部请求边界及跨历史图片预算、真实两轮视觉验收和三张界面截图与 1 份 JSON；自动 55 项（新增 5 媒体）与 108 模块，旧图不重画为 v2.8，正文以 ADR-0021 与验收报告为准。


2026-12-21 v4.7.0 自启动与自检文档补充：新增 [ADR-0031](./decisions/0031-local-login-bootstrap.md) 与[本地登录自启动与自检](./operations/local-autostart.md)，写清 Docker→本地健康与加固→frpc→公网同版本的有序等待、`com.yangcloud.server` 与每 60 秒 `com.yangcloud.boot`、12 项脱敏 doctor、最近一次状态与失败阶段、只操作自有 LaunchAgent 的 install/enable/uninstall、受保护目录安装拒绝及本机运行目录实际迁到 `~/YangCloud/yangcloud`（旧桌面路径只是符号链接，不绕过 TCC/SIP；不是未登录 root LaunchDaemon/物理重启/Docker 退出后的完整恢复）。最终验证 159 项含 40 项本地启动 helper、136 模块/0 环/0 违规；证据新增 3 份脱敏 JSON（144 原始=46 PNG+52 JPEG+46 JSON，加 README 145）；真实下线三个标签后只 bootstrap boot、以及只下线 server 的 60 秒周期恢复由 launchd 完成，最终 doctor 健康；没有新增模型调用、Chrome 或 Docker 重启验收。docs/README、根 README、验收/测试/证据索引、时间线/路线与运行参考同步；历史 119 与旧“不自动安装系统守护”事实留在对应旧版本上下文。
2026-12-21 v4.6.0 文档补充：可选公网 FRP HTTPS 入口（Caddy 公共 ACME TLS→云主机回环 frps→本机 frpc→回环加固应用；frpc 控制 WSS443+私有客户端证书）、`scripts/frp-access.mjs` status/doctor/enable/disable 只操作本机自有 LaunchAgent、disable 不删数据/不改远端与不是全量撤销、无 MFA/WAF/HA/第三方 DNS 边界写入 ADR-0030/公网访问指南/FRP运维/安全与配置参考。32 项自动检查将最终门槛从 87 提升为 119；架构仍 136 模块/0 环/0 违规；新增 5 份脱敏 JSON（141 原始=46 PNG+52 JPEG+43 JSON，加 README 共 142）；真实公网 HTTPS/登录/Secure Cookie/API/SSE/注销后 401 12项全通过，doctor ok/healthy，真实 disable 本地200/公网502、错误本地 enable 被拒、恢复 enable 成功；未新增模型调用或 Chrome 视觉认证。旧 v4.2 Tailscale 路径仍有效，凡“仅 tailnet/不启用公共入口”须限定为该路径并链接 v4.6 公网访问边界。

2026-12-20 文档深化（docs-only，产品保持 v2.9.0）：按任务导向、分步预期结果、可复制请求/响应与排错闭环的标准，重写 `docs/guide/quickstart.md` 为从安装到真实沙箱产物、第二轮追问、停止与清理的详细教程；新增 `docs/guide/task-walkthrough.md` 覆盖环境准备、Agent 不可变快照、事件投影/SSE 游标、图片与预算、外部副作用幂等及机械验收；新增 `docs/reference/api-errors.md` 说明统一错误信封、同步/异步失败、重试/幂等与分域排查。三页均自包含引用 YangCloud 页面，不要求读者跳转外部文档，也不把外部产品推测写成内部实现。未改代码/运行时/数据或新增真模型调用；旧版本验收与冻结图保留历史口径。2026-12-20 v3.0.0 新增 ADR-0023：控制台交互/视觉 QA 与自动修复（Modal 栈/inert/焦点归还、API Keys 嵌套确认、Agents 受控菜单、Files 未保存切换确认、触控/对比度/语义、概览窄屏），自动门槛仍 57 项，另以真实 Chrome 19 路由布局、18 路由 axe、49 项交互与 5 张原始截图 + 1 份聚合 JSON 为证据；无 API/DB/运行时变化。2026-12-20 v4.2.0 新增 ADR-0026：默认本机回环入口不变，`pnpm start:remote` 以关闭公开注册、Secure Cookie、HSTS 加固；仅 tailnet 的 Tailscale Serve 终止 HTTPS 并代理回环，不启用 Funnel；`remote-access.mjs` 可逆启停/健康验收自有映射，姿态摘要不含秘密；真实 Chrome 默认系统代理经精确主机 bypass 完成 24 项 HTTPS 验收与 4 张 PNG，最终 60 项测试、118 模块/0 环/0 违规。2026-12-20 v4.1.0 新增 ADR-0025：控制台所有集合列表服务端分页（1 起 `page/page_size`、`data+pagination`），`ui/Pagination.tsx` 仅保留结构 props，产品类型与 `usePagedQuery/useDebouncedValue/clientPage` 在 `features/pagination.ts`；修复手机翻页箭头独占一行和观测表格竖排，最终 59 项测试（契约 28）、117 模块、0 环/0 违规，证据为真实桌面/手机分页交互/页大小/axe JSON 与 2 张真实用量截图。

2026-12-20 文档深化（docs-only，产品代码与运行时保持 v4.2.0）：按任务操作、真实字段/校验、可复制正反例、失败恢复与边界说明的标准，新增 6 篇实践指南（`guide/agent-authoring.md`、`environment-cookbook.md`、`session-reliability.md`、`automation-recipes.md`、`console-field-guide.md`、`remote-access.md`）与 9 篇接口参考（`reference/api-conventions.md`、`api-agents.md`、`api-sessions.md`、`api-events-and-streaming.md`、`api-environments.md`、`api-skills.md`、`api-memory-and-files.md`、`api-automation.md`、`console-api.md`）；将 `reference/api.md` 重写为双入口 API 门户，并在根 README、文档中心与相关下钻链接中接入。内容逐项对照 v4.2.0 路由、服务、运行时与测试源码，明确区分 Cloud API 与 Console BFF、已实现能力与限制。复核同时记录了现有行为风险（Webhook secret 会出现在 API 响应、部署停用不会取消已启动 Session、`interval_minutes=null` 启用仍写计划时间但不自动运行、记忆库删除守卫仅查 Session 引用等），只如实成文，不在本轮修改产品。未改代码、数据库或调用真实模型；`pnpm docs:check` 最终通过：84 个 Markdown（含根 README）、83 篇 docs 文档全部可达、1797 条相对链接、13 张图的 SVG/PNG、代码围栏与密钥扫描均 0 错误。

2026-12-20 v4.4.0 新增 ADR-0028：未保存修改的共享离开守卫与 Modal 关闭确认、注销保护、Composer 按作用域本地纯文字草稿、防抖与 SPA 卸载冲刷、失败警告与旧记录清理、Field/消息滚动无障碍；最终自动门槛 79 项（含 10 项草稿 codec）、125 模块/0 环/0 违规，真实 Chrome 两视口草稿各 21/21、守卫各 55/55、四态 axe violations 0 且 incomplete 保留，新增 12 JPEG + 6 JSON（原始证据共 122），文档中心/用户指南/控制台设计/前端架构/测试策略/验收报告与 ADR 索引同步。

2026-12-20 v4.3.0 新增 ADR-0027：智能体新建/编辑页 AI 提示词辅助（草案/优化、临时 SSE、预览/替换确认/显式应用、停止保留片段与截断提示、独立 `prompt_assist` 用量账本不计入会话预算）；最终自动门槛 69 项（含 9 项提示词辅助）、122 模块/0 环/0 违规，真实 Chrome 桌面/手机工作流各 26 项检查，证据 2 JSON + 10 JPEG；文档中心、Agent 编写指南、控制台字段指南、API 门户/参考、配置、测试策略与验收报告同步至 v4.3.0。历史版本记录保留原口径。
