# 收藏回答字面搜索：有界派生视图，不改写规范历史

> v4.70.0 · 2026-12-23 · 相关：[ADR-0094](../decisions/0094-saved-answer-search.md) · [API](../reference/api-bookmark-search.md) · [验收报告](../verification/acceptance-report.md) · [证据目录](../evidence/README.md)

## 目标与非目标

收藏回答库可跨会话集中回看，工作区成员也可以共同写备注。搜索解决的是“记得收藏里有一句什么，却忘了在哪个会话”。它首先是一次**只读产品视图**：不新建表、不保存派生文本、不写规范事件、不生成向量或调用任何模型。目标范围明确限定为当前工作区最新的至多 5000 条有效收藏，而非整个数据库的搜索服务。

## 数据路径

```text
GET /api/console/answer-bookmarks?q=…&page=…&page_size=…
  → 控制台认证与当前工作区
  → 规范化查询（空查询走无过滤分页）
  → JOIN sessions + events，按 workspaces/未删除/可读条件取最新 5001 行
  → 前 5000 行为有界扫描集；多取一行只判断 truncated
  → readableAnswerFromEvent 过滤异常、空或不可读的回答
  → bookmarkSearchMatch(title, note, complete answer)
  → 命中结果在扫描集内按最新优先排序、分页
  → 卡片摘要 + matched_in + search 披露
```

核心模块是 `server/src/bookmark-search.ts`，职责纯函数化，路由在 `server/src/routes/console/answer-bookmarks.ts`。复用 `session-search-text.ts` 的 `normalizeSearchText` 做 NFKC、大小写和连续空白折叠，以及 `answer-bookmarks.ts` 的可读规范和纯文本转换。检索词长度仍由既有查询参数解析限制；空或纯空白 `q` 不返回搜索元数据。

### 有界扫描

`boundedBookmarkScan(rows, limit=5000)` 返回前 `limit` 行和一个独立的 `truncated` 布尔值。多取的哨兵行不参与匹配；`search.scanned` 包含被取的收藏行数，即使其中有些行因回答不可读被过滤。匹配计数 `pagination.total` 也只是在该扫描范围内的命中数，不能解读为全量收藏总数。没有搜索时仍使用原有 SQL 计数与分页。

### 三处匹配字段

`bookmarkSearchMatch(query, {session_title, note, answer_text})` 的顺序固定为 `title`、`note`、`answer`。每个字段独立归一后作字面子串比较；通配符、语义近似、模糊拼写、跨字段拼接、图片 OCR、工具与思考文本均不匹配。备注命中时预览仍是普通回答摘要，避免把共享备注重复当作回答显示；回答命中时使用回答上下文窗口。

### 居中且保留尾随上下文

`bookmarkSearchExcerpt` 只输出短纯文本窗口，默认 160 字符并对较长查询留足至少 `queryChars + 2`。它先找命中，在全文长度内尽量围绕命中点居中；如果窗口起点会让完整查询越过右边界，就把窗口向右校正。窗口两端只有确实裁掉全文时才添加省略号。

这一处经过真实数据回归：初版把命中的右端直接夹到最早可行位置，导致回答尾段附近的命中被钉在窗口最右，后面的文字明明存在却被裁掉。修正后同时由纯函数单测和实时 Chrome 的 OMEGA 尾段命中核对“完整命中 + 可见后文”。摘要是归一后的检索显示文本，不是原文存储；查看回答仍打开既有只读详情接口。

## 前端视图

`web/src/pages/AnswerBookmarks.tsx` 复用 `usePagedQuery` 和防抖值。输入框是原生 `type=search`，有标签、120 字符上限、本地检索与只读提示；输入变化后回第一页并带 `q` 重新请求。清空按钮只在已有输入时出现，清空后回到全部收藏。加载更新保留已显示列表并披露刷新状态；没有命中时展示可清除的独立空状态。

结果卡片增加 `matched_in` 徽标到匹配的字段，不显示伪造高亮或整篇命中回答。`usePagedQuery` 维持既有的原生分页、每页大小自绘 Select 与焦点处理。各卡片备注通过 `BookmarkNote` 渲染，传入会话标题、收藏时间，组件再用条目 id 组装唯一可访问名称；这修正了多张卡重复同名地标的问题。搜索期间没有新写接口，所有备注读写仍走原有 PATCH。

## 测试、边界与运维

- 自动覆盖：`tests/bookmark-search.test.ts` 的归一、深命中窗口、有界截断标记、SSR 简单表单与样式 5 项；`tests/contract.test.ts` 扩展同一查询过滤、分页、各字段徽标、空白、超长、成员隔离、归档和三处删除清理后的到期行为；`tests/bookmark-notes.test.ts` 校对唯一地标。
- 真实 Chrome159 在加固生产上用三条自建隔离的真实 Flash 回答与备注：桌面和手机各 49/49，含逐字输入、防抖、指针/触摸清空、Tab/Enter、无结果、刷新、规范事件字节哈希不变、所有请求为 GET 且无控制台/运行时/日志/HTTP 错误。桌面自动化仍披露 `aria` 对比度 incomplete，不视为通过 WCAG。
- 运行成本：每次带 `q` 的请求最多取 5000 条回答并逐条归一化，不驻留缓存、不建二级索引；大收藏会线性增加延迟和内存，超过上限的旧收藏不参与匹配且响应和界面必须如实披露。
- 没有新增环境变量、数据库迁移、后台任务、权限角色、跨工作区搜索、导出、模型调用或依赖。收纳为普通前端/BFF 功能，可随旧版本迁移直接运行。
