# 收藏回答导出：原文、纯文本和可带走的 Markdown 快照

## 入口与使用范围

独立收藏详情页（`/bookmarks/:bookmarkId`）读取一条可读的已收藏回答。用户可原生地 **复制原文**（规范回答原始 Markdown）、**复制纯文本**（确定性 Markdown→纯文本投影），或 **下载 Markdown**（浏览器生成一个自包含的 `.md` 快照）。三个动作对只读展示无副作用；不需要先回到原会话、不修改原回答或共享备注，不需联网或模型。

## 纯前端数据流

`@text
已加载的收藏详情（当前响应里的 answer_text、元数据、当前 note）
   ├─ 复制原文 ── CopyButton ─────────────── 原样 Markdown → 系统剪贴板
   ├─ 纯文本 ─── answerPlainText(markdown) ─ 确定性文本投影 → 系统剪贴板
   └─ 下载 Markdown
         readSavedAnswerExportInput(data)
             → renderSavedAnswerExport(input, new Date().toISOString())
             → savedAnswerExportFilename(data.id, data.session_title)
             → new Blob([content], {type: 'text/markdown;charset=utf-8'})
             → URL.createObjectURL → temporary <a download> → click → 1s 后 revoke
             → 行内 status（成功交浏览器）或 alert（生成失败）
`@

所有转换在浏览器内存中；不经过服务端 API、不写 localStorage／IndexedDB、不记录下载事件。备注与回答来自页面当前已加载数据，下载 click 时才组装，因此若页面已刷新到新备注会取新快照；不会跨标签页、跨账号或后台同步。导出文件离开页面后与 YangCloud 无连接，不能随后续备注变更。

## 导出文本与文件名

`renderSavedAnswerExport` 是纯函数（`web/src/features/session/savedAnswerExport.ts`），输入包含书签、会话、回答事件、时间、当前备注和回答原文，输出 `yangcloud.saved-answer` v1：格式注释、人读信息、来源标识、时间、`## 收藏备注` 的引用快照、分隔线，以及 `## 回答原文` 后原样嵌入的 canonical 回答 Markdown。**原文是精确子串**，保留 Markdown 语法与原始换行（CRLF 也保留）；仅在文件完全无末尾换行时补一个 LF。备注会规范成 LF、去首尾空白，逐行加 `> `，空行写 `>`，无备注写明说明；备注不会被当成 Markdown 执行的其他类型转换。更多字段与示例见[导出格式 v1](../reference/saved-answer-export-format.md)。

`savedAnswerExportFilename` 是对标题的 Unicode 友好清洗而非路径解析：NFC，保留中文与其他正常文字，替换控制／保留字符为连字符，折叠空白与连字符，去边缘点和连字符，最多 60 个码点，空标题回退 `untitled`。末尾短标记取书签 ID 的最后 8 个字母数字（无则 `answer`），便于区分同名收藏。浏览器决定实际保存位置与是否允许下载；文件名可被浏览器再改。没有临时文件留在服务器。

## 反馈与可访问性

- 下载操作是 `SavedAnswer` 的原生按钮（`.saved-answer-download`），点击时无阻塞地生成 Blob；`try/catch` 抓取文件名或 `URL.createObjectURL` 等生成错误，设为行内 `role="alert"`，不离开页面、不清空或覆盖草稿。
- 成功文案只说明“已生成 Markdown 文件，交给浏览器保存：<文件名>”，不宣称服务端保存、已落盘或加密。页内 `role="status"` 与图标双重表达；约 6 秒清理，重新加载或再次点击清旧计时器。对象 URL 约 1 秒后撤销，避免过早撤销破坏浏览器接手但也不永久占内存。
- 两个复制按钮复用既有复制组件，真实剪贴板成功才有“已复制”，反馈约 1.5 秒重置；错误和成功不只靠颜色。动作区手机保持至少 44px，窄屏可换行，不遮住正文或使用全局 toast。

## 同轮可访问性修复：顶栏改为不透明

真实 Chrome 滚动到收藏详情底部动作区后，axe 报 `topbar-provider` 的 `#6a6a6a` 字在 `#dadad6` 上仅 3.85:1（12px 常规字）。根因是 sticky `.topbar` 使用 `rgba(249,248,244,.86)` 与 backdrop blur，底下深色内容改变合成背景。改为不透明 `#f9f8f4` 后同字对比约 5.09:1，保留高度、边框、sticky 与层级。作用域 CSS 回归断言阻止恢复半透明背景。顶栏仍是全站布局组件，此改动不改变任何信息架构或数据。

## 边界与排错

- 这是**单条收藏的离线快照**，不是加密备份、批量导出、云端同步、审计归档或不可变存储。文件明文可能包含敏感回答；由持有者决定保存／分享。
- 下载实际由浏览器异步完成；页面只收到触发通过或生成错误，不确认最终文件名、落盘与否或文件完整性。用户取消、磁盘满、浏览器策略后，页面无法得知。生成成功时清空提示不撤销已触发的浏览器下载。
- 不新增后端、数据库、表／字段、路由、依赖、环境变量或 Runtime；不调用模型、不写预算、不改回答、规范事件、当前备注、归档。若浏览器不支持 Blob 或对象 URL 会展示错误；不提供 PDF／Word／ZIP、上传目标、密码或批量。
- 回归：`tests/saved-answer-export.test.ts` 6 项、完整 `pnpm verify` 518 项、真实 Chrome159 两视口58/58。真实 Chrome 双视口以及 axe incomplete 的准确数量见 [ADR-0096](../decisions/0096-saved-answer-export.md)和[验收报告](../verification/acceptance-report.md)。
