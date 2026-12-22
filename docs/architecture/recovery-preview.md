# 恢复点的只读预览与校验后下载（v4.33.0）

> 适用版本：v4.33.0。前置是 [恢复点与有限历史](./workspace-file-history.md)；本文只描述在既有列表、创建副本与清理之外，新增的只读检查与完整旧版下载。

## 目标与范围

恢复点保存的是修改前的原始文件。以前只能把它恢复为一个新的普通文件，才能知道旧内容是什么。v4.33.0 在 Files「恢复点」弹窗中为每行加入「预览」与「下载」：先看清旧版，再决定是否创建副本或清理。两者只读一份经过校验的历史快照，不写工作区、不改变恢复点、不创建恢复副本，也不改动编辑器中未保存的草稿。它不是版本比较、差异合并或整库备份。

## 后端契约

源实现：[workspace-file-history.ts](../../server/src/workspace-file-history.ts) 的 `readWorkspaceFileHistory` / `readWorkspaceFileHistoryPreview`；路由在 [routes/console/files.ts](../../server/src/routes/console/files.ts)。两个端点都先解析当前工作区的所属会话与恢复点，沿用 Cookie/API Key 认证和租户归属检查。

| 方法及路径 | 输入 | 成功 | 关键失败 |
|---|---|---|---|
| `GET /api/console/files/history/:history_id/preview?session_id=…` | 当前工作区所属的会话 ID、恢复点 ID | 200 JSON：历史条目字段与 `content`、`binary`、`truncated` | 缺 session 400；未知/跨租户会话 404；非法/不存在/非本会话历史 404 `file_history_not_found`；长度或 SHA-256 校验/存储失败 500 `file_history_damaged` |
| `GET /api/console/files/history/:history_id/download?session_id=…` | 同上；必须提供的会话范围不会因知道 ID 而放宽 | 200 `application/octet-stream`，完整历史原始字节及附件头 | 同上的归属与损坏拒绝；完整内容校验成功后才发送响应头与字节 |

两条路径都调用完整的 `readWorkspaceFileHistory(sessionId,id)`：读取原始字节、核对记录中的长度和 SHA-256；损坏、缺失或摘要不符均拒绝。`readWorkspaceFileHistoryPreview` 在完整校验之后截取至多 **131072 字节**给预览，按 UTF-8 解码；`truncated` 只在旧文件原始长度超过该值时标记，恰好 131072 字节不算截断。二进制仅检查前 `min(4096, len)` 字节有无 NUL；有 NUL 时 `binary:true`、`content` 为空，不能用预览解释其内容。无 NUL 但不是有效 UTF-8 的内容不额外判定为二进制。

下载始终返回通过校验的**完整历史快照**，不受预览 128 KiB 上限影响；仍受原捕获规则约束（单文件旧内容最大 32 MiB）。响应带完整的 `Content-Length`、经安全编码的附件文件名、`Cache-Control: private, no-store` 与 `X-Content-Type-Options: nosniff`，并带 `X-YangCloud-History-Id`、`X-YangCloud-History-Sha256` 供接收方确认；没有 Range 或部分下载。

读取快照不调用恢复副本流程，不取工作区写锁，也不要求空闲终端或回合；它只读私有历史存储，与正在写工作区互不改变。不会产生事件、模型调用、usage、审计副本、历史条目或数据库迁移；没有新表、依赖或 ENV。

## Files 弹窗交互

源实现：[Files.tsx](../../web/src/pages/Files.tsx)、[api.ts](../../web/src/api.ts) 的 `ConsoleFileHistoryPreview` / `getConsoleFileHistoryPreview(sessionId,historyId,signal?)` 与既有 `downloadConsoleFile`。恢复点列表每行四个动作：预览、下载、恢复副本、删除，均有包含文件路径的唯一名称；视觉上主次分明，手机上换为两列并保留至少 44px 的触控高度。

- 「预览」在当前恢复点弹窗上叠一个嵌套模态「恢复点预览」，保留列表上下文。先显示加载状态；成功显示路径、原因、绝对时间、大小、完整 SHA-256 和只读内容。文本放在可聚焦、可滚动的只读 `<pre>`（`role=region`、说明性标签），二进制或空文件只显示解释，不输出乱码或空代码框；超过 128 KiB 显示已截断的提示与完整下载入口。
- 预览是独立状态，不改编辑器当前文件、选择或草稿；关闭只丢弃本次预览。预览模态底部有「关闭」与主动作「下载旧版本」。
- 下载一次只允许一个；正在下载时禁用其它恢复、删除、清理与关闭动作。Esc、关闭按钮或遮罩不会静默取消网络请求：嵌套确认「正在下载旧版本」可「取消」回到仍受保护的预览，或「继续等待」。下载完成或失败后恢复控件，成功回执与错误都在触发下载的表面可见，并通过可聚焦的 `role=status` / `role=alert` 表达。
- 获取或解析失败显示可读错误与「重试读取」，保留可恢复布局；下载或预览网络中断采用中文可操作提示，而非原始英文浏览器错误。活动焦点会回到打开预览/下载的按钮。
- 长单行旧文本此前会把 `<pre>` 撑到近百万像素宽；现在用 `pre-wrap`、`anywhere` 换行，桌面与 390px 手机都在容器内滚动而不产生外层横滚。没有新增页面路由、公共组件 API 或依赖。

## 隔离测试与验收

[workspace-file-history.test.ts](../../tests/workspace-file-history.test.ts) 从 12 项增到 **16 项**，新增 4 项用临时数据目录、随机端口与无效 provider Key；不调用模型、不碰生产数据：

1. 预览与下载返回历史原始字节、摘要与元数据（含 Unicode 路径/正文），不改工作区实时文件、历史条目或 blob，也不创建恢复副本。
2. 二进制没有内容倾倒且可直接下载完整原件；超长单行旧文件截断于精确字节边界，下载仍是完整原件；恰好 131072 字节未截断。
3. 匿名、外租户、缺少 session、非法/不存在/跨会话历史 ID 与跨源边界被拒绝，不泄露其它租户存在性或数据。
4. 损坏或缺失 blob 的预览与下载在发送任何成功头/内容前失败，实时状态不变；修复后可再次读取和下载。

真实 Chrome159.0.8154.110 对本机隔离服务走查 1440×900 与 390×844，**53/53 checks**：5 条恢复点的文本、上传覆盖、空文件、二进制/损坏内容与超长旧文本均有真实历史夹具。预览文本/摘要与原件一致，键盘滚动长内容，失败可重试；二进制/空文件不倾倒；桌面和手机都有真实暂停下载时的嵌套守卫、成功后旧字节哈希匹配与恢复操作一个不漏。走查前后宿主快照相同，草稿保留。

自动 `pnpm verify` 全绿：**274 项**、162 TS/TSX 模块 / 162 节点 / 0 环 / 0 层违规、Vite 1927 modules；资产 `index-gLDDcm9s.css` 284.84 kB（gzip 55.43）、`index-Bi9nKug7.js` 1020.22 kB（gzip 303.11）。浏览器 13 个 axe 状态 `violations: []`；其中 6 个状态各余 1 条 `color-contrast` incomplete，**不当通过**，也不是 WCAG 认证。证据为 `docs/evidence/v4.33.0-recovery-preview-*` 的 **15 PNG + 1 份脱敏 JSON**，逐项见[验收报告](../verification/acceptance-report.md)与[证据图册](../verification/evidence-gallery.md)。

**边界。** 快照是当时有限保留的旧字节，不是可直接挂载的版本库、完整备份、差异/三方合并、断点续传或恢复站。下载离开服务后由接收者管理；原历史内容可能敏感，预览不修改或扩大访问范围。无新模型调用、计费或新审计记录。