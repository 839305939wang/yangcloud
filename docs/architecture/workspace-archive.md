# 工作区 ZIP 归档架构（v4.30.0）

> 版本：2026-12-22 · YangCloud v4.30.0 · 相关：[ADR-0054](../decisions/0054-workspace-archive.md) · [控制台 API](../reference/console-api.md) · [验收报告](../verification/acceptance-report.md)

## 目的与边界

一次下载已保存工作区的**普通文件、空目录与嵌套路径**，保留文本、二进制、权限位与时间元数据，用有限资源完成并明确失败。不调用模型、不创建沙箱、不写事件/用量/文件；它是只读导出器，不是备份产品、同步协议或远端对象存储。归档源为公告的宿主发布投影，普通回合中可能还没有同步最新卷内修改，未保存的编辑器草稿也从不出现。

## 端点与状态前置

`GET /api/console/files/archive?session_id=<id>` 由 `server/src/routes/console/files.ts` 注册。认证、按当前工作区查 `findSession` 与同源写/读保护沿用现有 Console 路由；匿名 401、外租户/未知会话 404、缺 session_id 400 纯错误信封。`assertWorkspaceMirrorIdle` 仅对活跃终端冲突（409 `terminal_active`），普通生成中的 turn 不阻止归档。路径与计数规划代码在 [workspace-archive.ts](../../server/src/workspace-archive.ts)，下载客户端在 [api.ts](../../web/src/api.ts) 的 `downloadConsoleFile`，UI 在 [Files.tsx](../../web/src/pages/Files.tsx)。

## 一次扫描：有界、只读、不跟随

`scanWorkspaceArchive(sessionId)` 得到完整 `WorkspaceArchivePlan { entries, fileCount, directoryCount, totalBytes }`：

- 从 canonical `workspaceDir(sessionId)` 的目录 `lstat` 开始；根不存在、不是目录或被替换成符号链接均不会跟随。
- `readdirSync(withFileTypes)` 排序目录优先，再按名字 locale 比较后递归。使用 `isWorkspaceMirrorEntryIgnored`：跳过隐藏的内部/缓存/依赖目录、`.DS_Store` 与 `.yangcloud-upload-*.tmp`；普通的 `.yangcloud/` 附件内容仍会打包。符号链接和特殊文件跳过。
- 目录按 `dev:ino` 的 visited 集去重防循环。相对名是 POSIX `/`；反斜杠或目录尾 `/` 后的 UTF-8 长度 >65535 字节返回 400 `workspace_archive_invalid_name`，不重命名/不悄悄遗漏。
- **条目预算含文件和显式目录，总数 ≤2000；文件逻辑字节之和 ≤64 MiB。** 第 2001 个条目或再多 1 字节立即 413 `workspace_archive_too_large`。零字节文件允许；目录-only 有显式条目则成功，零条目（根缺失/只有忽略项）返回 409 `workspace_archive_empty`。
- 元数据错误收敛为 500 `workspace_archive_unreadable`；发生在发送任何成功头/字节之前，所以超限/空错误保持 JSON（带 `type:error`），不是截短的 ZIP。

## 流式构建：不改源，变化即断开

`createWorkspaceArchive(sessionId, plan)` 使用项目已有依赖 **yazl** 的 `ZipFile`，返回 `{stream,start}`。每个目录以 `addEmptyDirectory(rel+'/', {mtime,mode})` 加入；每个文件用 `addReadStreamLazy` 在轮到它时才打开。进入 lazy 回调后：

1. 再调用 `resolveWorkspacePath(sessionId, rel, true)` 确认路径仍等于扫描的 abs/rel（防替换路径/符号链接）。
2. 以 `O_RDONLY | O_NOFOLLOW` 打开并用 `fstat` 核对仍是普通文件，size、dev、ino、mtimeMs、ctimeMs 全与扫描时相同。
3. 用文件描述符建立 ReadStream 交给 yazl，压缩保留原始字节；关闭后清理 active 集合。

任一路径/属性/读错误会销毁所有活动 ReadStream 与 zip 输出流。路由在设置成功头（200/application/zip）之后开始 `pipeline(archive.stream,res)`；扫描错误可以返回 JSON，而中途变化/读错只能终止连接，不伪造完成、不重试重扫、不追加错误 ZIP 成员。客户端应把网络中断视作未完成并重新点击。

## 响应契约

| 项 | 值 |
|---|---|
| 成功状态 | `200` |
| Content-Type | `application/zip` |
| Content-Disposition | `attachment; filename=…; filename*=UTF-8''…`（标题清理/空白折叠/最多 60 字素 + `--` + id 后六位 `.zip`） |
| 缓存/嗅探 | `Cache-Control: private, no-store`、`X-Content-Type-Options: nosniff` |
| 计数头 | `X-YangCloud-Archive-Files`、`...-Directories`、`...-Bytes`、`...-Max-Entries: 2000`、`...-Max-Bytes: 67108864` |
| 空 | `409 conflict_error` / `workspace_archive_empty` |
| 超预算 | `413 invalid_request_error` / `workspace_archive_too_large`；完整中文建议删不需要文件或逐个下载 |
| 路径坏 | `400 invalid_request_error` / `workspace_archive_invalid_name` |
| 读/扫失败 | `500 api_error` / `workspace_archive_unreadable` |

没有 Content-Length（ZIP 压缩大小边生成边决定）、没有 Range/续传、服务端载荷保存或密码。对客户端，`downloadConsoleFile` 先 `fetch` 检查非 2xx 并解析 JSON 错误，再读完整 Blob、从 Content-Disposition 解文件名与归档计数头，用临时 anchor 交浏览器下载；Zip 仅存在客户端 Blob 与下载目录中。

## Files UI 流程与焦点语义

- 页头新 outline『打包下载』按钮（Archive 图标），与刷新/恢复点/上传/新建并列；文件助手拖动有 title 解释。`archiveBlocked = archiving || saving || uploading || moving || creating || deleting || downloading || reloading || historyRestoringId || historyCleaning`。开始调用前清旧通知；请求中 `archiving=true`、`file-layout aria-busy=true`，会话 Select、文件树项目、上传/移动/删除/保存、新建、恢复点及打开归档等互斥动作禁用；textarea `readOnly`。未保存文字仍留在 textarea，不发送也不入包。
- `downloadConsoleFile('/files/archive?session_id=…', safeStem+'.zip')` 成功：绿色 `notice notice-success file-archive-notice` `role=status`、`tabIndex=-1`，文案『已下载 {filename}（{size}，{files} 个文件、{directories} 个目录）』；有 `archiveError` 则 `role=alert` 完整 API 提示。二者聚焦可读，`epoch/selectedPath` 改变时清除。错误/结束恢复按钮与编辑器可写，不丢草稿。
- 归档时文件树所有按钮禁用会使本来可滚动区域没有可聚焦后代；真实 axe 报 `.file-tree` `scrollable-region-focusable`。修复为容器始终 `role=group aria-label=工作区文件列表 aria-busy={loading || archiving}`，且仅 `archiving` 时 `tabIndex=0`，让键盘仍可滚动只读列表而不开放任何互斥修改按钮。`styles.css` 末新 `.file-archive-notice` 两色通知、焦点轮廓及 ≤760/600 移动布局；移动页头 ≥44px 触控。

## 自动测试（5 项隔离 HTTP）

[workspace-archive.test.ts](../../tests/workspace-archive.test.ts) 在临时数据目录/随机端口、无效 provider Key 下运行，不调用模型：

1. 原样往返 Unicode 路径/CRLF/全 256 字节二进制/零字节/Unix 可执行 mode/空嵌套目录；忽略 `.DS_Store`、上传临时文件、node_modules、缓存目录、.git；跳过内外 symlink；.yangcloud 附件仍在；检查附件文件名、响应头、事件不变。
2. 空/仅忽略工作区返回 JSON 409，无 ZIP Content-Disposition；目录-only 可成功为 0 文件、0 原始字节。
3. 恰好 2000 个零字节文件接受；第 2001 个拒绝且响应不含 ZIP 魔数；稀疏 64 MiB 文件接受边界逻辑；64 MiB+1 字节拒绝且源大小不动，不被截断。
4. 反斜杠文件名 400、匿名 401、外租户/未知 404、缺参数 400；删去危险名后安全内容仍可归档。
5. 用扫描 plan 后在读前更改源文件，流以明确的 `WORKSPACE_ARCHIVE_CHANGED_MESSAGE` 失败；重新扫描并再次生成可得到完整 ZIP。

## 发布验证与边界实录

`pnpm verify` 最终 exit 0：自动门槛 **263 项通过**、架构 **158 TS 模块 / 158 节点 / 0 环 / 0 违规**、Vite **1926 modules**（1.50s，只有既有 >500 kB chunk 警告）。主要资产：CSS `index-DQn2dOzo.css` 267.44 kB / gzip 52.40，JS `index-C-Ngxcph.js` 995.02 kB / gzip 296.77，懒加载终端 `TerminalPanel-D7GD38N4.js` 344.46/88.82 与 `TerminalPanel-6GBZ9nXN.css` 5.24/1.92，`index.html` 0.46/0.30。测试外无模型调用。

真实 Chrome 159.0.8154.110 两视口（1440×900 / 390×844）对已认证本机服务、既有自写 QA 会话完成 **21/21 checks**：拼图夹具 17 文件+11 目录、原始 391853 B。桌面从本地未保存草稿状态打包，请求悬挂期控件锁定但草稿仍在；下载 ZIP 15641 B、SHA-256 `cac73908f6527f9fcc52af52f46d3966a73de530ba0babdbf847544caa73b873`，28 个条目名称、每个完整字节、每个 mode 与宿主逐一相等；保存的磁盘原文件不含草稿。受控网络层 413 注入呈现完整 `role=alert`、控件/草稿恢复且没有生成下载；撤去注入后重试成功，重试与手机下载得到同一 SHA-256 字节（共 3 个真实成功下载）。手机 390 宽度无外层横滚、5 个页头按钮高度 44、成功/错误通知可读、焦点正确、错误未清下载。

axe 9 个状态自动 violations 均为空：桌面 ready（通过规则38/incomplete1）、pending/success/error/retry（各39/1）；手机 ready（38/0）、pending/success/error（各39/0）。五条 incomplete 都是 color-contrast，未人工清除、**不算通过**，更非完整 WCAG 认证。证据七张 PNG 与脱敏 [v4.30.0-archive-live.json](../evidence/v4.30.0-archive-live.json)：原始含会话/URL 的 QA 输出只本地保留，脱敏文件只有测试布尔、有界几何、自写夹具、摘要哈希和 axe 计数。未把 HTTP 200 后的连接中断写盘结果、64 MiB+ 浏览器真实错误页面或所有平台浏览器宣传为已测；超限边界由隔离合同测试覆盖，产品持续的已知限制见[路线与边界](../history/roadmap-and-limits.md)。