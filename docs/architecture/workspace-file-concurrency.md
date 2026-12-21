# 工作区文件乐观并发与冲突恢复架构

> v4.26.0 · [文档中心](../README.md) · [控制台 API](../reference/console-api.md#7-会话工作区文件与发布边界) · [ADR-0050](../decisions/0050-workspace-file-concurrency.md) · [验收报告](../verification/acceptance-report.md)

v4.26.0 给 Files 页的新建、保存和删除加上基于完整文件字节的乐观版本检查。文件另有变化时，旧草稿不会悄悄覆盖磁盘；用户看到持久冲突提示后，可显式重读并放弃草稿、确认覆盖，或先取消保留草稿。保护仅用于显式带参数的调用，旧 API 默认行为不变。

## 1. 边界与请求流

```text
已认证同源浏览器 Files 页
  │ 打开文件：GET /api/console/files/read → 文本/大小/是否截断 + 完整原始字节 revision
  │ 保存：POST /files/write {session_id,path,content,expected_revision}
  │ 新建：POST /files/write {session_id,path,content,create_only:true}
  │ 删除：POST /files/delete {session_id,path,expected_revision}
  ▼
Console API：认证/租户/同源 → 形状校验 → 活跃终端守卫 → workspace-file-edit
  │ 摘要校验 → 宿主镜像 data/workspaces/<session>/… 同步读写
  ▼
成功回新 revision；不匹配 409 file_revision_conflict；不写盘，UI 保留草稿
```

Host 镜像仍是权威副本，上传、编辑器与下载共用它。没有数据库表/迁移、后台 worker、新依赖或环境变量。这个版本不设文件锁、不创建自动备份，也不修改回合边界同步协议。

## 2. 版本表示与读取

`server/src/sandbox.ts` 的 `workspaceFileRevision(content: Buffer | Uint8Array | string): string` 对完整原始字节计算 SHA-256，返回小写 `sha256:` 加 64 位十六进制摘要；它不是内容校验和之外的独立记录。`readSandboxFile()` 保留既有响应（`path/content/size/binary/truncated`），新增始终对**全部原始字节**计算的 `revision`。文本预览仍最多 131072 字符；浏览器内存中的 textarea 可能只含预览或被规范化的 LF，但 `revision` 永远描述磁盘完整文件。把它回传时，摘要不等就拒绝，不能让截断预览冒充全文。

多个写入使用同一完整字节定义，新版本的摘要由实际写入的内容计算。没有持久化版本计数器或历史记录。“版本相同”只表示此刻读到的原始字节摘要相同，不代表作者、所有权或可合并性。

## 3. API 契约

`server/src/workspace-file-edit.ts` 提供 `writeWorkspaceFile(sessionId, input, content, opts = {}) → { path, size, revision }` 和 `deleteWorkspaceFile(sessionId, input, expectedRevision?)`。路由把 JSON 字段转成显式选项：`create_only === true` 或 `expected_revision` 原值。版本必须匹配 `^sha256:[0-9a-f]{64}$`，否则 400 `invalid_revision`；`create_only:true` 与版本同用返回 400 `invalid_write_options`。路由还拒绝非字符串 session/path 与显式非布尔 `create_only`（400 `invalid_create_only`）。

| 操作与输入 | 服务端行为 | 成功 |
|---|---|---|
| 无版本保存，无 `create_only` | 沿用原 `writeSandboxFile` 无条件语义 | `{path,size,revision,session_id}` |
| `create_only:true` | 路径规范化；已存在任何同名对象 → 409 `file_exists`；父目录递归创建；`writeFileSync` 使用 `flag:'wx'` 独占创建 | 同上，`revision` 为新字节摘要 |
| 保存带 `expected_revision` | 普通文件必须存在；读完整字节，与摘要严格相等才以 UTF-8 覆盖，保留 mode；回复新摘要 | 同上；随后复用旧摘要 409 |
| 删除带 `expected_revision` | 只删除完整摘要匹配的普通文件；不匹配、移动、删除或替换 → 409，不删 | 200 `{deleted:true,path,session_id}` |
| 删除无版本 | 保留旧递归删除兼容语义，不走新保护 | 原响应不变 |

路径由 `resolveWorkspacePath` 约束在当前会话镜像内：空白、NUL、尾斜线、根作文件、宿主绝对路径、`..` 越界、符号链接和上级 ENOTDIR 不成为写入目标；错误仍是受控 4xx，不泄露宿主栈/路径。新/旧写路由先经过 `findSession`、当前租户归属及 `assertWorkspaceMirrorIdle`；活跃终端时 409 `terminal_active`，匿名 401、跨源写 403，无权限与未知/软删会话不能探测其他租户。

“同名已存在”的错误消息含相对目标（例如 `目标路径已存在，新建不会覆盖它：…。请换一个路径。`）；保存版本不符为 `文件在你打开后已被其他操作修改，本次保存未写入。请重新载入最新内容后再决定。`，删除冲突则明确“本次删除未执行”。已移动/删除/替换为非常规对象也用 409 `conflict_error` / `file_revision_conflict`，客户端不靠正文辨别原因，靠稳定的 `code`。

### 并发语义

- **新建排他**：两个并发 `create_only:true` 对同一新路径，OS 的独占创建令恰一个成功，另一个 409；已存在路径不会被挤掉字节。若目标原本是目录/符号链接，也不被覆盖或跟随。
- **同版本保存恰一胜者**：两个请求都读到旧摘要并同时以它保存时，进程中的同步摘要检查与写盘令一个成功，另一个随后看到新摘要并 409；不会拼出两份内容混合的字节。测试还覆盖创建竞争。
- **不是 OS 级 CAS**：摘要读取/比对与落盘之间，外部进程仍可写同一宿主路径；本实现没有 flock、跨进程事务或对用户终端/任意脚本的强一致保证。它防的是正常应用操作基于过期读取的静默覆盖。显式覆盖在重读最新文件后仍以新摘要提交，确认界面打开期间的变化可能被覆盖；文案明确警告不可恢复。

## 4. Files 页的冲突恢复

`web/src/api.ts` 的 `writeConsoleFile(sessionId,targetPath,content,{expectedRevision?,createOnly?}={})` 和 `deleteConsoleFile(sessionId,targetPath,expectedRevision?)` 保留旧调用兼容；`FileRead` 增加 `revision`，编辑器状态记录和更新它。

1. **新建**：弹窗提交 `createOnly:true`，无论是否已有草稿。同名 409 留在“新建文件”弹窗内，显示 `role=alert` 的 inline 错误，保留路径与初始内容，焦点在“创建文件”按钮；修改路径就清除旧错误，可重试。只有成功才关闭弹窗、选新文件。不存在“确认覆盖”捷径绕过新建保护；想替换已有文件应打开它编辑并经过保存冲突流程。
2. **普通保存**：带已打开文件的 `revision`。成功更新内容/大小/摘要，清冲突与回执；收到 `file_revision_conflict` 时保留 textarea 草稿，显示警告区，录得冲突类型 `save`。其他错误仍走普通错误反馈，不会谎报保存。
3. **保存冲突的界面**：警告区 `role=alert`、`tabIndex=-1`，标题“文件在磁盘上已变化，本次保存未写入”，保留“未保存”印记。警告说明草稿还在，提供“载入最新内容”与“覆盖并保存”。有冲突时禁用保存、移动、删除并阻止上传/刷新恢复编辑；下载仍可用于保留已保存版本。错误区通过 ref 接收焦点，屏幕阅读器可听到警告。
4. **载入最新内容**：没有草稿时直接重读并恢复为已保存的新内容；有草稿时先问“载入最新内容并丢弃本地草稿？”，确认按钮危险，说明会丢失当前修改。取消/Escape 保留草稿、冲突与恢复区；确认才丢弃草稿、显示磁盘最新字节并清除冲突。重读期间用 epoch/所选路径防止旧响应覆盖新选择。
5. **覆盖并保存**：保存冲突的第二个危险操作先重读最新文件，再打开“覆盖磁盘上的最新内容？”确认；文体明确会完整替换最新版本、其他操作期间写入的内容无法恢复。取消不改盘、不丢草稿；确认带刚读到的最新 `revision` 发保存。它不是忽略校验的“强制写”，仍须与最新磁盘摘要匹配。成功后保留这次草稿内容、清除冲突与确认框、更新版本。
6. **删除**：删除确认携带当前 `revision`。冲突时 `kind:'delete'`，磁盘内容保留，选择的文件仍在；警告只提供“载入最新内容”，不能直接从冲突状态反复删除。草稿无冲突时载入可直接更新；有草稿仍要丢弃确认。重读后再正常删除，成功则关闭确认、清除选择和编辑器。
7. **刷新与导航**：页头刷新在无草稿时重载列表与当前文件；有草稿时先确认“放弃修改并刷新工作区？”，取消/Escape 保留草稿并把焦点还给刷新按钮，确认才重读。保存/删除/新建/上传/移动进行中刷新不发请求。页头上传/新建不受当前文件冲突阻挡，但启动其他写/导航仍受原有 dirty 保护。

共享 `Button` 的加载后焦点恢复（v4.25）继续用于新建、删除、覆盖和移动弹窗，不在每个调用点重写。保存冲突的 `role=alert` 在新一轮数据读取或选择变化时按设计清空；仅在保存失败后没有新载入时保持显示。较新版本成功后不能继续使用旧摘要。新文案/错误条使用已有暖白墨绿视觉 token 与警示色；`styles.css` 仅追加 .file-conflict 系列约 14 行和窄屏堆叠/至少 44px 控件，无新前端库。

## 5. 自动测试与验证

`tests/workspace-file-concurrency.test.ts` 是独立隔离 HTTP + SQLite + 临时宿主目录测试（随机端口、无效 provider key、无模型/Docker、不碰真实数据），5 项：

1. 独占新建可创建嵌套路径，已有文件/目录模式与字节不变；非法路径/选项受控，旧无版本调用语义保留。
2. 读取返回完整原始字节（含 CRLF、emoji）的摘要，带版本保存返回新摘要并保留模式；成功后旧摘要仍被拒绝且不改盘；131072 字符截断预览的大文件仍能用完整字节摘要保护保存；坏版本/协议选项 400。
3. 外部修改、移动、替换为目录或删除后，过期保存/带版本删除均 409，不写盘、不重建、不删目录；当前版本删除成功，重复旧版本 409。
4. 两个并发同版本保存恰一个 200、一个 409，文件字节等于胜者；并行 `create_only` 也恰一胜；读新版本后仍可继续保存。
5. 匿名 401、跨租户会话/路径拒绝且不意外写，路径穿越/符号链接/非法选项/缺字段不会改目标；旧递归删除兼容。

最终 `pnpm verify` exit 0：严格 TypeScript；自动门槛 **239 项通过**（v4.25 的 234 + 本功能 5）；架构 **154 TS 模块 / 154 节点 / 0 本地环 / 0 分层违规**；Vite **1926 modules**。最终构建指标：主 CSS `index-DfZFl3KM.css` 262.61 kB（gzip 51.65），主 JS `index-3Xk1PJtM.js` 983.73 kB（gzip 293.72），终端 CSS `TerminalPanel-6GBZ9nXN.css` 5.24 kB（gzip 1.92），终端 JS `TerminalPanel-BuyFJbFB.js` 344.46 kB（gzip 88.82），`index.html` 0.46 kB（gzip 0.30）；仅有 Vite 既有的大 chunk 警告。详见[验收报告](../verification/acceptance-report.md)。

## 6. 真实 Chrome 验收

对已认证本机 v4.26.0、本轮自建的自写 QA 夹具在 Chrome 159.0.8154.110 的 1440×900 与 390×844 验证，**30/30 checks**，8 次写/删响应 `409,200,409,409,200,409,200,409`，5 个预期 409 与 5 条 Chromium 网络错误日志对应，意外浏览器错误 0，清理 200，无 `.yangcloud-upload-` 临时文件。

- 桌面：新建同名先 409 保留弹窗和内容，改路径后创建新文件并选中；外部更新后保存 409 保留草稿/显示恢复区；刷新、重载都需对脏草稿确认；确认覆盖先重读最新版后成功并清除冲突；删除过期先 409 保留磁盘文件，重读后当前版删除成功。最终每个夹具文件大小与 SHA-256 与期望状态一致。
- 手机：同一过期保存冲突在视口内换行；`role=alert` 两操作 281×44 堆叠，无外层溢出；脏草稿重读确认弹窗 x=12–378、366×227，按钮至少 44px；取消保留草稿并回恢复操作，确认后读到最新字节、清除冲突。
- 焦点：保存冲突的警报区接收焦点；重载/覆盖/删除等确认共用 v4.25 的加载按钮恢复；同步验证新建冲突保持按钮焦点，旧上传/移动回归仍通过。**已知残余**：读入最新内容或覆盖成功后，之前持有焦点的提示/确认按钮已移除，Chrome 焦点回到 `body`；本轮未声称所有恢复动作后的焦点去向都理想。
- **可访问性口径**：8 个 axe 状态均 `violations: []`；7 个状态各仍有 1 条 `incomplete`（`color-contrast`），手机保存冲突状态 0 条。未人工清除的 incomplete 不计为通过；零自动违规也不等于完整 WCAG 或读屏认证。

持久种子写入通过 SSE/API 拦截标为 `v426-qa/`；文件名和内容全部是自写夹具，无模型调用。原始响应、真实 session URL/ID/Cookie 留在被忽略的 `.research/`。归档 live JSON 仅含布尔检查、脱敏观察/几何/字节哈希/axe 状态数，已去掉 URL。

## 7. 回归、证据与限制

- 在 v4.26.0 上复跑既有真实浏览器流程：**上传 36/36**、**移动 32/32**，合计 **68 checks**；响应序列/数量、字节与焦点恢复均通过。存档的 v4.24、v4.25 原始截图保持原样，本轮不为回归新增截图。
- [脱敏并发 live JSON](../evidence/v4.26.0-concurrency-live.json)（30 checks、8 响应、字节/哈希、焦点/几何、8 状态 axe） · [脱敏 UI regression JSON](../evidence/v4.26.0-ui-regressions.json)（68 checks，旧流程回归）。
- 9 张 PNG 均只显示自写 `v426-qa/` 夹具与产品界面：[桌面新建冲突](../evidence/v4.26.0-concurrency-desktop-new-conflict.png) · [桌面刷新确认](../evidence/v4.26.0-concurrency-desktop-refresh-confirm.png) · [桌面保存冲突](../evidence/v4.26.0-concurrency-desktop-save-conflict.png) · [桌面重载确认](../evidence/v4.26.0-concurrency-desktop-reload-confirm.png) · [桌面覆盖确认](../evidence/v4.26.0-concurrency-desktop-overwrite-confirm.png) · [桌面删除冲突](../evidence/v4.26.0-concurrency-desktop-delete-conflict.png) · [手机保存冲突](../evidence/v4.26.0-concurrency-mobile-save-conflict.png) · [手机重载确认](../evidence/v4.26.0-concurrency-mobile-reload-confirm.png) · [手机恢复后](../evidence/v4.26.0-concurrency-mobile-resolved.png)。
- 限制：应用级乐观并发不是 OS 锁；旧的无版本写入/删除仍兼容；无自动合并/版本历史/备份/撤销/离线冲突解决；真实浏览器只覆盖本机一个 Chrome、两视口；更高并发/多进程竞争与 axe incomplete 未验证或未清。
- 实现：[workspace-file-edit.ts](../../server/src/workspace-file-edit.ts) · [sandbox 摘要/读取](../../server/src/sandbox.ts) · [routes/console/files.ts](../../server/src/routes/console/files.ts) · [Files.tsx](../../web/src/pages/Files.tsx) · [workspace-file-concurrency.test.ts](../../tests/workspace-file-concurrency.test.ts)。
