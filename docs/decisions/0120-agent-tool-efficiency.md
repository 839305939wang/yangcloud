# ADR-0120：减少智能体不必要的工具调用——专用工具优先、无联网不抓取、同回合只读复用

> 状态：Accepted · 日期：2026-12-27 · 版本：v4.96.0 · 相关：[运行时流程](../architecture/runtime-flows.md)、[事件与流](../reference/api-events-and-streaming.md)、[前端架构](../architecture/frontend-architecture.md)、[产品设计](../design/product-design.md)、[验收报告](../verification/acceptance-report.md)、[ADR-0119](./0119-agent-step-budget-recovery.md)

## 背景

真实失败会话 `sess_961a8c3631c2ae49cb84a16f`（阿森纳每日报道）的会话联网开关关闭，只提供 Bash、Read、Write、Edit、Glob、Grep 六个基础工具。模型先用 `ls` 与网络连通测试确认环境，再用 `curl` 抓取 Google News RSS 保存成 `gnews.xml`，接着写三份不同的 Python 脚本解析同一文件、解析跳转链接、猜测两个未确认的 arsenal.com 地址得到双 404、抓取列表页并逐层搜索页面 API、`NEXT_DATA` 与 `pageProps`。这些调用大多成功，却把 12 个模型步骤耗尽，最后三次收尾均失败，没有面向用户的答复。审查生产库中 205 个含工具回合发现 Bash 共 449 次且居首：精确重复调用不多，主要是同类目的的不同脚本反复探测；六条同主题会话在无联网工具时仍使用 11–16 次工具调用。旧系统提示没有说明“没有联网工具时不要用 Bash 替代”，也没有约束猜 URL、深挖页面内部数据、重复解析或失败后的重试上限；运行时不阻止同一回合内参数完全相同的成功只读调用再次执行；WebFetch 把 RSS/Atom 当纯 XML 原文返回，模型只能自己反复写脚本解析。

## 决定

1. **在运行时系统提示中按模式注入工具调用效率指引。** `sandbox/runtime/agent-runtime.mjs` 新增 `toolEfficiencyGuidance(budget)`：仅 `mode` 为 `execute` 或 `consult`、非收尾且 `toolCount > 0` 时输出 `## 工具调用效率` 六条——先检查已有上下文是否足够、足够就答复；读文件用 Read、找路径用 Glob、搜内容用 Grep、精确改动用 Edit、联网用 WebSearch/WebFetch，互不依赖的只读调用可在同一答复并列；一次调用完成完整目标，不为确认环境执行不相干的探测，不用多个脚本处理同一份数据；不猜 URL，不深挖页面脚本、前端 bundle、内部接口、`NEXT_DATA` 或 `pageProps`；失败先判断原因，最多换一个来源或方法，仍失败就如实说明并停止；同一回合再次需要参数完全相同的只读查询时复用已有结果。direct、recap、固定收尾与零工具回合不注入。
2. **联网资料指引按实际可用工具分支，不谎称已有联网。** `webResearchGuidance(budget)` 同样只在 execute/consult 的非收尾回合输出 `## 联网资料与原文核对`。无 WebSearch 且无 WebFetch 时明确告知本次没有联网工具，需要公开网页实时信息时不要用 Bash 的 curl/wget/requests、搜索页或 RSS 反复解析，也不要猜 URL 或深挖脚本内部接口，应直接说明当前会话未启用联网工具并提示用户可在输入区上方点击「启用本会话联网」；只有用户明确要求某个具体地址的下载、连通性测试或代码验证时才执行联网命令，本地文件与代码工作仍可继续。仅有 WebSearch 时说明只能看标题/链接/摘要、未读原文，不得用 Bash 抓取同一地址；仅有 WebFetch 时只访问用户提供或已有资料中的已知地址、不得用 Bash 抓搜索页或猜 URL，并说明可直接读取 RSS/Atom；两者都有时同时说明用途与外部不可信资料边界、结果足够就停止、摘要不等于全文。`buildSystemPrompt` 在预算提醒 `finalToolStep` 之后、closing 之前插入两段，`runTurn` 传入实际工具数和联网工具名单。
3. **同一回合成功只读调用按稳定参数复用，写入或命令使缓存失效。** 新增 `READ_ONLY_REUSE_TOOLS = {Read, Glob, Grep, WebSearch, WebFetch}` 与 `reusableToolCallKey(name, input)`：仅上述五工具，输入 JSON 做对象键排序的稳定序列化；其他工具、参数解析失败、审批未通过、运行时禁用的工具返回空键。`runTurn` 每回合新建内存 `Map`（不跨回合、不持久化）。命中时不再执行工具，但本次调用仍各写一条 `tool_use` 与 `tool_result` 规范事件，结果前缀为 `REUSED_READONLY_PREFIX`（`已复用本轮此前的相同只读调用结果，未重复执行。`）加原始成功结果，并反馈给模型；错误结果从不写入缓存。任何其他会被派发的工具调用（包括 Bash、Write、Edit 等，以及后续失败的命令或写入）在派发前清空整张缓存，因为命令或写入即使失败也可能已改动文件；正确性或审批失败不派发工具，不清空成功只读缓存。工具调用仍按原顺序逐个执行，不改变并行策略、权限、沙箱或事件结构。
4. **WebFetch 在既有 XML 支持内增加确定性的 RSS/Atom 投影。** `sandbox/runtime/web-tools.mjs` 新增 `extractReadableFeed(xml, baseUrl, limit)`，只在内容类型属于订阅源或 `text/xml`/`application/xml` 且根节点确认为 RSS/RDF/Atom 时提取，不是订阅源则保留原有纯文本回退。结果返回 `{title, text, entries, totalEntries, truncated}`：最多 20 条有序条目，每条只保留纯文本标题（截断 300 字符）、安全 `http/https` 链接（按 base URL 解析相对地址并去掉 fragment，拒绝 `javascript:` 等非安全协议；Atom 优先 `link rel=alternate`）、日期（120 字符）与摘要（去标签与 script 内容并截断），另生成带条目总数与截断说明的可读文本。原有来源、抓取时间、字符偏移与 `max_chars` 限制继续生效。
5. **工具描述与前端如实呈现复用和联网建议。** `server/src/runner.ts` 更新 Bash/Read/Edit/Glob/Grep/WebSearch/WebFetch 描述，写明专用工具优先、一次读取足够范围、同回合相同只读内容不重复读取、结果足够就停止、没有联网工具不用 Bash 补齐，以及 WebFetch 支持 RSS/Atom。前端 `activityModel.ts` 定义同一复用前缀常量；仅有结果且不是错误的普通工具卡显示 `已复用` 与 `.tool-state.reused` 绿色状态，并透明保留带前缀的原始结果；活动组完成摘要追加 ` · 复用 N 项`，但不减少已记录调用数、不把复用计入失败或运行中。`sessionWebTools.ts` 在关闭/补齐联网的标题与说明中提示“查实时资料或网页时建议开启／补齐，避免用命令反复抓取”，保留“不修改 Agent、模型或已有工具”“只影响本会话接下来的回合”“受答复方式与 Environment 网络限制”的真实边界。
6. **不改无关契约。** 无新路由、数据库表、列或迁移、ENV、依赖、事件类型或运行时镜像资产；沙箱内仍只安装既有的 `agent-runtime.mjs` 与 `web-tools.mjs`，新增导出为同文件内 helper（并加 `agent-runtime.d.mts` 类型声明）。为让测试可直接导入 helper，`agent-runtime.mjs` 仅在 `process.argv[1]` 解析后等于自身文件 URL 时才绑定 stdin 监听。`/api/health` 与构建版本同步到 4.96.0。

## 放弃的方案

- **只在工具描述里补一句“不要滥用工具”**：工具描述容易被长系统提示稀释，也无法区分有/无 WebSearch 与 WebFetch 的四种组合；本轮同时改运行时系统提示、工具描述和输入区联网项说明。
- **没有联网工具时由运行时拦截 Bash 联网命令**：无法可靠区分合法的下载、连通性测试、代码验证与临时抓网页，硬拦会破坏真实工作；本轮以明确指引、不猜 URL 与提示开启会话联网为主，并在真实模型回合验证其不调用工具而直接说明限制。
- **对所有工具或跨回合缓存结果**：Bash、Write、Edit 等可能改动文件；跨回合文件与外部网页都可能变化，持久化缓存也会带来陈旧数据、隐私与失效管理问题。本轮只复用同一回合内五类只读工具的成功结果，遇到任何派发的写入/命令即清空。
- **复用时不记录事件或不反馈给模型**：隐藏复用会让审计与界面数量对不上，也不让模型知道结果来自本轮先前调用。本轮保留一一对应的 `tool_use`/`tool_result`，用明确前缀区分复用并展示在卡片与活动摘要。
- **拦截 RSS/Atom 或强制改用 Bash 自行解析**：WebFetch 原本就支持 XML；在内容类型与根节点都确认时投影成有界条目，可直接阅读、减少重复脚本，同时保留非订阅源 XML 的原文回退。
- **离线测试只用纯函数**：纯函数无法证明系统提示进入真实模型请求、缓存会随 Bash/Edit 失效、每次调用都有事件。本轮新增真实 Docker scripted FakeGateway 集成场景并加真实双视口 QA。

## 后果与限制

引导是提示词约束而非硬性阻止，模型仍可能在个别回合选择不最优的调用顺序，本轮不以单次问答证明任意模型都不再发起多余工具调用。同回合复用以“参数完全相同 + 期间没有派发其他工具”为条件：参数即使语义等价但书写不同（例如不同脚本或不同 Read 范围）不会命中；只读工具在外部世界发生变化时仍会返回本回合首次成功结果，需新信息可在下一回合或先执行新调用/改写触发清空；Bash 内修改或外部并发改动不会单独让缓存自动失效，清空依赖后续有工具被派发。RSS/Atom 解析为确定性正则实现，最多 20 条，只支持安全链接、纯文本摘要与有限截断，不保证完整复现所有命名空间、认证订阅源、日期格式或全文内容；不是通用 XML/XPath 解析器，也不抓取订阅源内链接。前台仅新增复用状态与文案，不改变事件结构、模型计费或沙箱预算。真实双视口 QA 中历史回合（28 个事件、4 次工具调用含 1 次复用、1 条验收标记答复与合成 credits 0.05）为事务直写合成夹具；第二个现场模型回合真实执行，桌面与手机均无工具调用、恰好 1 个模型请求跨度、无错误并直接说明未启用联网及开启入口。

## 验证

`tests/runtime.test.ts` 真实 Docker 集成测试 **37 项通过**（新增两项：`v4.96 tool efficiency and web guidance adapt to response mode and available tools` 与 `v4.96 identical successful read-only calls reuse within a turn and invalidate after writes or Bash`），覆盖四种联网工具组合、direct/recap/收尾/零工具不注入、稳定参数键、失败不缓存、Bash 与 Edit 后缓存失效、复用仍写齐 12 组事件；`tests/web-tools.test.ts` 新增 RSS/Atom 有界纯文本条目、安全链接、相对地址、CDATA、script 清理、截断和非订阅源回退；`tests/activity-model.test.ts` 覆盖复用摘要与卡片 `已复用` 状态；`tests/session-web-tools.test.ts` 覆盖联网说明文案。真实 Chrome159 桌面 1440×900 与手机 390×844 各 **31/31**（共 **62/62**）：五态 axe 均 `violations=[]`，color-contrast incomplete 不作通过。每视口 3 次写请求（开联网、关联网、发送 live prompt），两视口最终各 2 个 completed 回合、零 live 工具调用；桌面 live 答复 475 字符、手机 229 字符，最终 credits 0.05→0.12／0.11。完整套件计数、截图与脱敏 live JSON 见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。验收不构成任意模型行为、检索事实准确性或无障碍认证的保证。
