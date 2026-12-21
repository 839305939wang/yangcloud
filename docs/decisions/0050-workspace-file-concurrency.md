# ADR-0050：工作区文件编辑的乐观并发保护与显式恢复

- **状态**：Accepted
- **日期**：2026-12-22（Asia/Shanghai；live 证据 capturedAt 为 UTC 2026-12-21）
- **版本**：v4.26.0
- **相关**：[工作区文件并发架构](../architecture/workspace-file-concurrency.md)、[文件移动 ADR](0049-workspace-file-move.md)、[控制台 API · 会话工作区文件](../reference/console-api.md#7-会话工作区文件与发布边界)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 背景

v4.24.0 的上传和 v4.25.0 的移动已有冲突处理，但 Files 页的“新建文件”、编辑器保存和删除仍是无条件写：浏览器从打开起持有旧文本，另一个终端、智能体回合或其他页面可以在其间修改磁盘文件。用户点击保存时，旧草稿会静默覆盖更新的内容；新建同名文件也会直接替换已有文件而不经确认。只在浏览器内比较草稿不能发现外部变化，必须把服务端实际看到的文件版本和意图一起传给写操作。

## 决定

1. **以完整原始字节的摘要作为文件版本。** `workspaceFileRevision(content)` 返回 `sha256:` 加完整 64 位小写十六进制摘要。读取接口始终对完整字节计算 `revision`，即使文本预览仍只返回前 131072 字符并标记 `truncated`；截断预览不能代表完整版本，写入后的新版本也由实际保存内容计算。
2. **写操作显式携带意图，旧调用仍兼容。** `POST /api/console/files/write` 接受 `{session_id, path, content, expected_revision?, create_only?}`。带 `expected_revision` 时先验证格式，再读取磁盘完整字节并核对摘要，只有相等才覆盖文本并保留文件模式；不带版本时保留无条件的兼容语义。`create_only:true` 只创建不存在的新路径，不覆盖同名对象；它与 `expected_revision` 同时出现返回 400 `invalid_write_options`。`create_only` 不是布尔值返回 400 `invalid_create_only`；格式错误返回 400 `invalid_revision`。
3. **新建使用排他发布，绝不静默替换。** 新建默认递归创建缺失父目录，然后以 `wx` 独占写入。目标已经存在（普通文件、目录或其他对象）返回 409 `conflict_error` / `file_exists`，不覆盖、不删除原对象；非法路径或父级不是目录返回 400 `invalid_path`。成功返回 `{path, size, revision, session_id}`。
4. **版本不符不写入。** 带版本的保存若文件已被修改、移动、删除或替换为非常规文件，返回 409 `conflict_error` / `file_revision_conflict`，磁盘字节保持不变。保存成功后旧版本也不能再次使用：再次携带同一旧摘要会在任何写入前被拒绝。带 `expected_revision` 的删除仅在当前完整字节仍匹配时移除该普通文件；不匹配或已不存在同样返回 409，不删除其他对象。无版本的删除保留原有兼容行为。
5. **不改变权限边界与只读默认。** 新路由沿用登录、同源写校验、当前工作区归属、隐藏其他租户/未知会话、路径约束、符号链接拒绝及活跃终端 409 `terminal_active`。只读预览仍不可编辑，二进制文件仍无文本编辑器；下载/上传/移动等未参与此次版本确认的操作语义不变，也不自动广播更新。
6. **编辑器把冲突变成可恢复的显式选择。** 打开文件时记住 `revision`。普通保存带当前版本；若要覆盖已变化的内容，先重新读取最新版本、提示危险确认，再以刚读到的最新版本提交草稿。保存或删除冲突后显示 `role=alert` 的持久恢复区，保留未保存草稿，禁用不安全的保存/删除/移动等操作，提供“载入最新内容”，保存冲突另有“覆盖并保存”。若编辑器有草稿，重新载入必须先确认丢弃；取消不丢文字、不卸下冲突。删除冲突只能先重读再决定；当前版本删除成功后清掉编辑器和选择。
7. **新建与刷新也各有明确意图。** “新建文件”总是提交 `create_only:true` 并保留弹窗内的已填内容；同名 409 在弹窗内说明原因，用户可改路径重试，不经覆盖确认绕过。页头“刷新”有未保存草稿时先确认；确认后重新取列表与当前文件。没有草稿时可直接刷新；刷新不是后台同步，也不会在用户编辑时自动替换草稿。

## 放弃的方案

- **只靠前端 dirty 或草稿比对判断冲突**：发现不了其他客户端、智能体或终端的写入，也不能保护无界面调用者。
- **自动最后写入者获胜、静默重读或自动合并**：前者正是本 ADR 修复的丢数据问题；文本自动合并无共同祖先/三方记录，对二进制/任意内容不安全；自动重读会丢失草稿。
- **给每个文件建数据库版本号或引入 OS 文件锁**：需要持久目录扫描、迁移和失效处理；文件可被用户终端或智能体直接改动，单纯数据库版本也可能落后于实际字节。原始字节摘要是读取时即可获得的真实证据，不需要 schema 变更。
- **改变旧接口默认拒绝无版本写入**：会破坏现有自动化和兼容客户端；因此保留旧调用的无条件语义，由控制台 UI 与新调用方显式使用保护参数。代价是新调用方若忘带版本仍可覆盖；服务端不会猜其意图。

## 后果与限制

- **乐观并发，不是操作系统锁或原子 CAS。** 摘要验证和写入在同一个同步宿主调用里完成，降低了该进程中的交错；外部进程仍可能在读取校验和落盘之间写同一路径。显式覆盖也会在确认时重读最新版再写，确认框打开期间的新变化可能被覆盖，但界面已明确告知“其他操作在这段时间写入的内容将被覆盖，且无法恢复”。没有跨进程锁、内容合并、版本历史、回收站或自动备份。
- **只保护带参数的调用。** 旧的无版本写入/删除仍兼容；它们不是强一致编辑协议。上传/移动的覆盖规则不变；正在运行的智能体回合仍会在其边界同步自己的镜像。版本保护不替代已有活跃终端守卫。
- **恢复成功不保证焦点去处。** 冲突提示、操作按钮和确认框有明确焦点；读入最新内容或确认覆盖后，之前承载焦点的提示/确认按钮已被移除，Chrome 焦点回到 `document.body`。本轮保留这一限制，未宣称完整的键盘焦点恢复或 WCAG 认证；axe 零自动违规仍不等于无人工可用性缺陷。
- **范围与验证。** 真实浏览器只验证一种 Chrome 的 1440×900 / 390×844、本轮隔离夹具；没有多用户协作、离线合并、网络文件系统或高并发持久化基准。axe 的 `incomplete`（7/8 状态各 1 条 `color-contrast`，手机冲突状态 0 条）未人工清除，不计为通过。

## 验证摘要

- 隔离自动测试新增 5 项，覆盖独占新建、完整原始字节摘要与截断预览、保存后旧版本复用、外部修改/移动/替换/删除不丢、并发恰一胜者、权限/路径/同源边界；最终 `pnpm verify` exit 0：自动门槛 **239 项**（v4.25 的 234 + 本功能 5 项），架构 **154 TS 模块 / 154 节点 / 0 本地环 / 0 分层违规**，Vite **1926 modules**。
- 真实 Chrome 159.0.8154.110、1440×900 / 390×844：**30/30 checks**，8 次写/删响应 `409,200,409,409,200,409,200,409`（5 个预期冲突），浏览器意外错误 0；字节哈希核对全部最终夹具，清理 200。
- 既有上传、移动流程在同一 v4.26.0 服务回归：**上传 36/36、移动 32/32**（合计 68 checks）；没有新增截图，旧的已归档截图未改写。
- 归档本轮 **9 PNG + 2 脱敏 JSON**（live、UI regression）；原始请求/响应、session ID/Cookie 仅留本地，不入公开仓库。

## 证据

- 实现：[版本/新建/保存/删除](../../server/src/workspace-file-edit.ts) · [摘要与读取](../../server/src/sandbox.ts) · [路由](../../server/src/routes/console/files.ts) · [Files 页](../../web/src/pages/Files.tsx) · [测试](../../tests/workspace-file-concurrency.test.ts)
- [架构](../architecture/workspace-file-concurrency.md) · [验收报告](../verification/acceptance-report.md) · [live JSON](../evidence/v4.26.0-concurrency-live.json) · [回归 JSON](../evidence/v4.26.0-ui-regressions.json)
- 截图：[桌面新建冲突](../evidence/v4.26.0-concurrency-desktop-new-conflict.png) · [桌面刷新确认](../evidence/v4.26.0-concurrency-desktop-refresh-confirm.png) · [桌面保存冲突](../evidence/v4.26.0-concurrency-desktop-save-conflict.png) · [桌面重载确认](../evidence/v4.26.0-concurrency-desktop-reload-confirm.png) · [桌面覆盖确认](../evidence/v4.26.0-concurrency-desktop-overwrite-confirm.png) · [桌面删除冲突](../evidence/v4.26.0-concurrency-desktop-delete-conflict.png) · [手机保存冲突](../evidence/v4.26.0-concurrency-mobile-save-conflict.png) · [手机重载确认](../evidence/v4.26.0-concurrency-mobile-reload-confirm.png) · [手机恢复后](../evidence/v4.26.0-concurrency-mobile-resolved.png)
