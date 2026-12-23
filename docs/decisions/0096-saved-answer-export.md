# ADR-0096：收藏回答的原文／纯文本复制与 Markdown 快照下载

- **状态**：Accepted（2026-12-23，v4.72.0）
- **范围**：独立收藏详情读取页；纯前端，无新路由、表、字段、依赖、环境变量、后端或 Runtime 变更
- **相关**：[ADR-0084 回答收藏](./0084-answer-bookmarks.md)、[ADR-0094 收藏搜索](./0094-saved-answer-search.md)、[ADR-0095 回到原回答](./0095-saved-answer-return.md)、[导出架构](../architecture/saved-answer-export.md)、[Markdown 格式](../reference/saved-answer-export-format.md)、[验收报告](../verification/acceptance-report.md)

## 背景

收藏详情能搜、能写共享备注、能回到原会话的原回答，但保存下来的回答只能阅读，不能像会话里的可读回答那样复制或带走。收藏本来就是为之后再用而保存的：用户可能要把原文贴到文档或工单、要用不含 Markdown 的纯文本，或想把一条收藏连同来源与备注存成文件。此前会话回答已有的“复制回答”“纯文本”和确定性投影能力没有出现在收藏详情，且没有任何离线导出。

## 决定

1. 在独立收藏详情页的回答操作区增加三个原生操作：**复制原文**、**纯文本**、**下载 Markdown**。原文复制走既有 `CopyButton`，继续复制规范 `answer_text` 的原始 Markdown，逐字不改；纯文本走既有 `AnswerPlainCopyButton` 和 `answerPlainText` 的确定性投影，不重新调用模型或从渲染 DOM 反推。两者各有 `aria-label`、真实按下反馈与礼貌播报，反馈重置约 1.5 秒。
2. 新增纯模块 `web/src/features/session/savedAnswerExport.ts`，只负责文件名与导出文本：
   - `savedAnswerExportFilename(bookmarkId, sessionTitle)`：NFC、替换路径分隔符与控制/保留字符、折叠空白与连字符、清边缘点或连字符、Unicode 码点最多 60，空标题用 `untitled`；追加收藏 ID 末 8 位字母数字作为短标记，返回 `yangcloud-saved-answer-<标题>-<标记>.md`。这只是可读文件名，不是安全或唯一性保证；不泄露时间等信息。
   - `renderSavedAnswerExport(input, exportedAt)`：生成 `yangcloud.saved-answer` v1 Markdown 快照；含格式版本注释、标题、简短的来源及快照说明、原会话标题、收藏 ID、会话 ID、原回答事件 ID、收藏时间、回答时间、导出时间、`## 收藏备注` 与 `## 回答原文`。当前共享备注按 CRLF/CR→LF、去首尾后以 Markdown 引用逐行嵌入；无备注写明 `（这条收藏没有备注）`。原文原样作为导出字符串的子串，保留换行，只有完全缺少结尾 LF 时补一个。
3. `SavedAnswer.tsx` 在点击下载时才读取当前响应中的最新备注与原文，生成 `Blob([content], {type: 'text/markdown;charset=utf-8'})`，创建临时对象 URL、下载链接并点击，约 1 秒后撤销 URL。成功时用页内 `role="status"` 显示“已生成 Markdown 文件，交给浏览器保存：<文件名>”，错误时用 `role="alert"` 明示“下载未完成：未能生成 Markdown 文件，请重试。”；提示约 6 秒后清除，新下载或重新加载先清旧计时器，卸载撤销 URL。下载是浏览器生成文件并交由浏览器保存，不确认磁盘落盘位置或最终文件；浏览器扩展、策略与用户可改文件名或取消。没有服务端导出、下载历史、后台任务或自动上传。
4. 同类操作沿用收藏卡片的原生按钮和暖白／墨绿视觉。桌面按钮约 31–32px，手机作用域内全部至少 44px；提示放在操作下方行内，不叠加全局 toast。CSS 只作用域化收藏详情动作与状态。
5. 真实 Chrome 下载成功状态滚动后 axe 发现 sticky 顶栏 `.topbar` 原半透明 `rgba(249,248,244,.86)`＋backdrop blur 使下面模型提供者小字实际背景变成偏灰 `#dadad6`，`#6a6a6a` 对比只有 3.85:1。于是把 `.topbar` 改为不透明 `#f9f8f4`（该字对比 5.09:1），保留原有 sticky、边框与层级；增加 CSS 回归断言。此为浏览器呈现修复，不改布局层级或结构。

## 放弃的方案

- **服务端生成导出或新增下载 API**：无必要扩大信任面与维护面；现有收藏详情已经读取同一规范回答与备注，浏览器本地即可生成，且不需要持久副本。
- **PDF、ZIP、批量导出或导出历史**：超出本轮单条收藏可带走的最小范围；不引入打印排版、原生对话框或队列语义。Markdown 文件本身是快照，不会随后续备注同步。
- **把下载内容当成归档证明、加密或隐私保护**：不是。文件是明文，可能含完整敏感回答，由用户自己选择保存位置和后续处理。页面不会自动下载，不会调用模型，也不会修改原回答、事件、书签、备注、预算或账本。

## 验证与边界

- 新增 `tests/saved-answer-export.test.ts`（`pnpm test:saved-answer-export`）**6 项通过**：文件名清理／保留 Unicode／60 码点／空标题与 ID 短标记；快照的来源元数据、当前备注引用、空备注、中文引号及原文精确子串（含 CRLF）；纯文本投影与原文独立；下载前无写入或模型网络且 Blob 字节正确；页面动作、状态／告警与计时器接入；CSS 对比回归（不透明顶栏、提供者颜色、操作触焦与手机触控）。
- 全量 `pnpm verify` 退出0（`.research/qa/v472-final-verify.log`）：**518 项自动检查／229 TS/TSX 模块／229 节点／0 本地环／0 层违规／Vite1984**。最终资源：`index-Bc37FNIZ.js` 1,155.34kB（gzip 344.39）、`index-7-2D1CXh.css` 348.78kB（gzip 66.38），懒加载终端 JS 344.46kB 与 CSS 5.24kB，仅有既有大 chunk 警告。
- 加固生产与 Google Chrome 159.0.8154.110：桌面 1440×900 真实鼠标、手机 390×844 真实触控，自有隔离的历史 QA 收藏两条（此前真实 OpenCode Go Flash 回答；本轮无新模型调用或费用），自建收藏和备注在验收后删除。两视口各 **29/29**，共 **58/58**：真实复制原文与纯文本逐字节相等（原文 1843 字符，纯文本投影 1749 字符），注入 `URL.createObjectURL` 抛错得到行内错误且不改稿，再真实下载一个 UTF-8 Markdown 文件（5710 字节、75 行），内容含动态导出时间、当前多行备注引用和原样回答；提示约 6 秒消失；零业务写请求，规范存储哈希不变，浏览器控制台／运行时／日志／HTTP 错误为空。真实截图14张、脱敏 JSON2份，目录见[证据说明](../evidence/README.md)与[图库](../verification/evidence-gallery.md)。
- **axe 边界**：桌面收藏目录／详情／复制原文／纯文本／导出错误／下载成功六态均 `violations=[]`，但每态仍有 1 个 `color-contrast` incomplete；手机六态无 incomplete。incomplete 是自动审计未判定，**不当作通过或 WCAG 合规**。人工目检两端截图不等于屏幕阅读器或所有浏览器验证。此功能只验证自有代表回答和导出格式，不验证回答事实正确，也不保证下载最终位置。仍是单机自托管、每会话 Docker 共享内核（非强 VM／HA／恰好一次）、软预算可在调用前检查外超一格；本次无新模型调用。
