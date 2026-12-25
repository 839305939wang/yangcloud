# 收藏回答归档：把当前目录结果导成一个 Markdown 文件

> 当前设计 · v4.77.0 · [ADR-0101](../decisions/0101-saved-answers-archive.md) · [归档格式](../reference/saved-answers-archive-format.md) · [验收报告](../verification/acceptance-report.md)

## 从哪里进入

`web/src/pages/AnswerBookmarks.tsx` 的标题区在「刷新」旁提供原生按钮「导出当前结果」。它是目录级只读动作，不是新的顶层页面，也不改变单条收藏详情的「下载 Markdown」或复制原文／纯文本。目录已有 `usePagedQuery` 搜索结果与共享备注编辑；导出读取当前 `query`（等待输入防抖后）与当前服务端匹配集合。

## 有界读取流程

1. 「导出当前结果」在目录尚在加载、搜索尚未稳定、当前页无结果或正在导出时不可用。正常点击先清掉旧导出成功提示，固定本次筛选与导出时间。
2. 页面只读请求既有 `GET /api/console/answer-bookmarks`：`page=1` 起，`page_size=50`，有查询时带既有归一化 `q`，并沿用收藏时间从新到旧的顺序。每次响应提供 `pagination.has_next`、总数和实际 `search` 信息。最多收集前 `SAVED_ANSWERS_ARCHIVE_MAX = 100` 条，不读取当前筛选以外的记录；不会因单条失败而伪造空归档。
3. 对每条将入档记录只读 GET `/api/console/answer-bookmarks/:id` 取完整 `answer_text`、原回答/收藏时间、当前共享 `note`、`session_id` 和 `event_id`。用源页的 `session_title` 等组成 `SavedAnswersArchiveEntry`。一旦达到 100 条就不再取其他详情。
4. 纯模块 `web/src/features/session/savedAnswersArchive.ts` 负责文件名与渲染。`renderSavedAnswersArchive(entries, options)` 接受 `totalMatching`、`truncated`、`query`、`searchScanned`、`searchLimit`、`origin` 与 `exportedAt`。链接由既有 `answerLinkUrl(origin, sessionId, eventId)` 生成；没有有效来源时是站内相对链接。
5. 成功的文本用 `text/markdown;charset=utf-8` Blob 和临时对象 URL 触发浏览器下载。挂载的临时 `<a download>` 被移除后，延迟释放 URL。导出说明展示实际条数与遗漏披露：全目录 105 条时「包含 100 条，符合条件的另外 5 条未导出」；筛选后的 3 条或 1 条则与独立渲染器逐字一致。导出失败显示 `role=alert`，保留原收藏与当前结果，允许重试。

## 导出文本的保真边界

文件名取 UTC `exportedAt`，格式 `yangcloud-saved-answers-YYYYMMDD-HHMMSSZ.md`，不包含会话标题或本地路径。文件首行是 `<!-- yangcloud.saved-answers v1 -->`，随后有导出时间、条数／总数、排序、筛选、截断、搜索扫描及上限说明。每条有 Markdown 二级标题、定位链接、收藏记录、原会话 ID、回答事件、收藏时间、回答时间和备注；备注按行加引用前缀（空行也写入引用），空备注明确说明没有备注。回答原文直接作为第三级「回答原文」下的正文插入，保持原始 Markdown、换行和 Unicode；除未带结尾换行时补一个换行之外不改写。会话标题在标题行压成单行防破坏结构，原文本身不受影响。详细格式见[归档格式说明](../reference/saved-answers-archive-format.md)。

## 状态、无障碍与防陈旧提示

按钮沿用既有 `Button` 的 loading／disabled 语义和 `Download` 图标，桌面约 37px、手机最低 44px。导出中显示收起后的可读标签与加载态，不重复触发；同页面仍有共享备注和目录搜索，只读导出不改它们。成功提示是行内 `role=status` 并聚焦一行，失败是 `role=alert`；不新增全局 toast。成功提示记录它属于哪次结果集，并在 `query`、`paged.page` 或 `paged.pageSize` 改动、刷新、删除以及开始下一次导出时清除；这样在筛选得到零条后，不会继续显示上一轮全量导出的成功句子。

`answerLinkUrl` 与现有收藏深链接一致，链接打开的是登录同工作区中的只读定位，不新增公开分享或写接口。页面导出最多读取 100 次详情，因此是一次前景批量读取；关闭/刷新页面可中断浏览器流程，但没有后台队列或服务端导出作业。

## 自动门槛与实测

- `tests/saved-answers-archive.test.ts`（`pnpm test:saved-answers-archive`）7 项通过，覆盖纯格式器、文件名、有界读取与 UI 状态／样式接线。
- 真实加固生产 Chrome159 桌面1440×900鼠标、手机390×844真实触控各 **31/31**（共62）：105 条目录全量导出 100 条，5 条 truthful omitted；100 个标题、80,340 字节、49,314 UTF-8 字符、2,358 行，下载与渲染逐字节一致；3 条筛选归档、1 条恢复归档、真实本地失败提示与恢复、空结果禁用按钮；118 个请求全部 GET，规范 DB 哈希前后相同，无模型费用。
- 七态 axe 两视口 `violations=[]`；桌面每态 `color-contrast` incomplete 1 节点，手机 0，**绝不当通过或 WCAG**。归档 14 PNG＋2 脱敏 JSON。全量验证 546 项自动检查／237 TS/TSX模块／0环／0层违规／Vite1992。

## 不做的事

不提供后端归档任务、后台下载、ZIP、任意日期／标签／自定义字段、归档搜索、版本历史、同步分享或数据恢复。只读当前工作区最新符合条件的至多100条收藏；被截断的条目不悄悄加入更长文件。备注是导出时的共享文本快照，之后会被修改；文件是明文，可能含敏感信息。浏览器只生成并交给它保存，不保证最终落盘、加密或长期保存；原回复的语义正确性未核验。