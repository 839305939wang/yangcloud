# 会话文字搜索：工作区内派生索引、受控查询与安全摘录

> 适用范围：v4.22.0。会话列表可以按用户与智能体已保存的文字消息搜索，并给当前页有正文命中的会话附上命中有界摘录。取舍见 [ADR-0046](../decisions/0046-session-text-search.md)，接口见[控制台 API](../reference/console-api.md)，真实验收见[验收报告](../verification/acceptance-report.md)。
>
> **v4.98.0 当前增量：搜索命中摘录直达原消息并可返回筛选结果（只改前端只读导航与布局）**：后端索引、查询、摘录契约、Unicode 清洗、两条上限、分页、权限与 `session_search_messages` 表均不变。控制台把每条摘录改成独立原生定位链接，点击打开既有 `/sessions/:id?event=…`：定位器从仅助手回答扩至可读规范用户提问与普通助手回答，按角色显示「已定位到这条提问。」／「已定位到这条回答。」并高亮对应根消息，沿用最多 8 页静默补载、原生聚焦与约 3.2 秒后仅淡出高亮。站内进入时经路由内存 state 带 `fromSessions`，返回链接变成「返回筛选结果」并保留查询与结果；卡片其他区域仍用铺底链接默认打开会话底部，不嵌套锚点。真实 390×844 验收发现并修复定位态时间线被输入区压到约 74px 的问题。无新 API、表、事件、ENV、依赖或模型调用；见 [ADR-0122](../decisions/0122-search-hit-jump.md)。

## 位置与边界

实现分为三块：`server/src/session-search-text.ts` 是纯清洗/有效事件规则；`server/src/db.ts` 的表、启动补建及 `server/src/events.ts` 的即时写投影维护派生索引；`server/src/session-search.ts` 只读生成每会话命中摘要。HTTP 查询与当前页装配在 `server/src/routes/console/sessions.ts`。前端 `web/src/features/session/SessionSearchMatches.tsx` 只显示传入安全字段，集成在 `web/src/pages/Sessions.tsx`，样式随 `web/src/styles.css` 的 v4.22 段维护。没有新服务、依赖、环境变量、路由或后台任务。

| 数据 | 是否进入可搜索正文 | 摘录/高亮来源 |
| --- | --- | --- |
| `user.message` 的文本 | 是，角色 `user` | 仅保存的文本，前端显示“你” |
| `agent.message` 的文本块 | 是，只合并 `type === "text"` 的字符串块，角色 `assistant` | 仅保存的文本，前端显示“智能体” |
| `agent.thinking`、`agent.tool_use`、`agent.tool_result` | 否 | 不生成摘录，不提供给搜索查询 |
| `session.error`、`session.status_idle`、内部 span、未知事件 | 否 | 不属于对话正文，枚举之外的型号不外泄 |
| 图片引用、附件、私有元数据、系统或环境资料 | 否 | 不读取原图、base64、文件内容或未列出的 JSON 属性 |
| 元数据：会话标题、ID、嵌套 Agent 文本、环境、模型 | 保持既有列筛选，不写入正文索引 | 仅元数据命中时**不生成**摘录或 `matches` |

`searchableMessageText` 接受事件类型和待解析的 payload。用户/助手消息的 `fields.content` 可为字符串或文本块数组；坏 JSON 或空字符串返回空，不抛到事件循环。文本先统一换行、做 NFKC 与 `\s+` 到单空格的折叠、去首尾并转小写。询问时做同一规范化，所以全角与兼容字符能按折叠形式命中。该函数只产出 `{role, body}`，不把 payload 中其他字段拷贝进索引。

## 派生存储与启动补建

现有 `events` 仍是追加式事实源；`session_search_messages` 是可在新库、旧库或代码变更后重建的投影，主键为原始事件的 `event_seq`，并带会话/序号索引。`initDb` 创建派生表，不对原事件表加列或改写既有 payload。正常消息事件先提交到 `events`，获得 `seq` 后尝试写对应投影。索引写入失败仅记录不含消息正文的警告，不取消已追加的事件；原详情、回合与费用都不受这次派生写失败影响。

每次初始化后，`backfillSessionSearchIndex` 查 `events` 中属于两类消息但缺索引行的事件，在 SQLite 事务中只插入通过清洗的有效文本。它覆盖本轮升级前的历史、旧库和上轮写失败；已有索引行不重复插入，重复启动幂等，空/坏消息不留下空摘录。补建同步发生在服务可用前，历史越大耗时越长，不承诺零停机迁移。它不是持续对账器：若运行中写失败，下次重启前该消息可能搜不到。

## 查询、计数与摘录

`GET /api/console/sessions` 保留 `status`、`q`、`page`、`page_size`。`q` 先裁定原始长度不超过 120 字符（未认证或跨租户不能借此读数据），再分别生成元数据 LIKE 模式和规范化正文词。正文条件是相关子查询中 `instr(m.search_text, ?) > 0` 的存在性；它不会把 `%`、`_` 当通配符。元数据模式仍用于已有的标题/ID/实体列匹配，两部分是 OR，不能绕过工作区的 `workspace_id`、未软删、归档/状态过滤和既有排序。

查询先统计当前筛选下的会话总数并读取一页，最多 100 个候选；随后只对该页候选中正文有匹配的会话做聚合，得到命中消息总数与按事件序号倒序的最新两条。每会话把只读摘要挂到公开 DTO 的 `matches`；元数据命中或无匹配不附该键。`counts` 仍按当前工作区的全部、活动、空闲、归档计数，不随词缩窄，本页 `pagination.total` 才是当前筛选总数。

摘录由 SQL 对 `instr` 的首个命中位置取有限原始窗口，再从检索词长度计算高亮边界；返回前把码点偏移换成 JavaScript UTF-16 下标，并对截断加单个省略号。窗口、首尾边界与非 BMP/emoji 用独立用例约束，避免把代理对截半或把偏移直接当 UTF-16 单位。接口只给 `event_id/role/created_at/excerpt/highlight_start/highlight_end`，不给原事件 payload、整个会话正文或内部 `seq`。每会话最多两条但 `total` 可为更多；接口没有全命中翻页、搜索排名或上下文扩展参数。

| 场景 | 列表行为 |
| --- | --- |
| 标题/ID/模型等元数据包含词，正文不含 | 可被返回到符合条件的一页，但不产生 `matches` |
| 当前会话正文命中 | 返回正常会话 DTO 和 `matches.total`、至多最新两项 |
| 旧库只有原事件、尚无派生行 | 启动补建后按旧文字可搜，原始事件不变 |
| 既有事件为工具/思考/错误、图片或未知字段 | 不进入匹配，不能用关键词探测这些内容 |
| 跨租户、软删除、归档与标签不匹配 | 继续由原查询范围排除；正文索引不是旁路访问控制 |
| `q` 纯空白、控制字符或仅非法长度 | 纯空白等退到元数据筛选；超过上限按既有参数错误，不执行正文摘录 |

## 前端呈现与真实浏览器验收（v4.22.0 基线；v4.98.0 当前）

`SessionSearchMatches` 先检查 `matches`、条数及偏移为合法整数且位于摘录范围内；若 DTO 不完整只显示安全文本，不执行片段 HTML。它把摘要放在现行卡片标题/模型下方，显示总命中数和“显示最新 n 条 · 点击摘录定位”提示，角色标签与同行摘录以普通文本和 `mark` 高亮呈现。**v4.98.0 起**每条命中摘录是独立原生 `Link`（`.session-match-link`），带 `answerJumpHref(sessionId, item.event_id)` 与站内 `fromSessions` 返回 state；点击在只读会话时间线定位对应提问或回答，保留查询与结果上下文。卡片其余区域由铺底 `.session-row-cover` 原生链接默认打开会话底部（不带 `event`），两个入口不嵌套；已有分页 hooks、筛选与详情路由不变。原有 v4.22.0 基线桌面/手机摘要排版（桌面两段摘录，手机换行、最多两行截断并保留计数）继续保留，手机摘录定位触达高度 ≥44px。空查询恢复原列表，查询无结果时说明搜索范围并保留清除操作。

v4.22.0 历史抽查使用独立真实 Chrome 147 自动化读取已认证的本机控制台（只做浏览、搜索与检查，不创建会话、不调用模型、不改生产数据），桌面 1440×1024 与手机 390×844 共 **14/14 checks**、浏览器运行时错误为空、8 次会话列表 API 均为 200。观察到元数据命中、用户词与智能体词摘录、两条上限与总数、高亮、查询变化与清空恢复，详见[脱敏 live JSON](../evidence/v4.22.0-session-search-live.json)。含生产对话的原始截图仅留在本地研究目录，没有作为公开证据提交。axe 结果只覆盖代表状态：桌面 violations 空但一个 color-contrast incomplete，手机 violations 空、无 incomplete；不把 incomplete 算通过，也不声称完整读屏器、所有浏览器或高并发性能保证。

**v4.98.0 真实浏览器验收**：加固生产 Chrome159，在自建隔离 QA Agent 与两个 disposable 会话中事务直写合成规范 history／chat／turn 及派生搜索索引（无真实模型调用），桌面 1440×900 与手机 390×844 各 **26/26**（共 **52/52**），console／runtime／log／http 错误为空、浏览器零写请求、结束后删除两会话 GET 404 并归档 Agent。断言包括：每卡两条摘录链接指向各自 `?event=`、`role=group`、安全 `<mark>`、非嵌套锚点与 hit-testing；点击较早用户提问在初始 100 条外仅补载 1 页，`.chat-question-located` 仅落在用户消息根、焦点在根、定位横幅与返回筛选上下文；助手回答摘录与硬刷新深链；卡片铺底默认打开末尾且无定位；手机修复后 `.chat-scroll` 与目标提问完整可见且无横向溢出；约 3.2 秒只淡出高亮。Axe 四态 desktop／mobile 均 `violations=[]`、`violationNodes=0`，`color-contrast` incomplete 桌面 [23,598,14,19]、手机 [22,597,13,18] 不计通过；证据见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

## 验证与限制

- `pnpm test:session-search` 5 项隔离真实 HTTP/SQLite 测试，覆盖规则边界、实时写入与排除、长非 BMP 摘录、租户/生命周期/分页/安全文本和启动补建幂等；完整 `pnpm verify` 总门槛 220 项。测试使用随机端口、临时数据目录、无效 provider key，不调用付费模型、不读生产数据。
- 前端类型检查、架构守卫与 Vite 生产构建通过；实际页面验收仅代表上述一个浏览器与两个视口。搜索为有界字面匹配而非全文引擎/语义检索，索引为明文派生副本，需要随原库保护；未实现删除单条消息、搜索审计、索引重建命令、配额或独立保留期。
