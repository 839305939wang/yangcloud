# 工作区恢复点清理（v4.28.0）

> 适用版本：v4.28.0。前置是 [恢复点与有限历史](./workspace-file-history.md)；本文只描述手动清理的新增契约、失败边界和真实验收。

## 目标与范围

用户需要能主动、最小化地丢掉不想继续保留的旧文件副本。v4.28.0 在既有的“恢复点”弹窗内加入“删除”（单条）和“清除全部”（整个会话）。**清理的只有 `data/file-history` 下的私有版本副本和其 SQLite 元数据**；当前实时文件、未保存的编辑器草稿、已经恢复出来的普通文件、其它会话、捕获策略都不受改变。删除是永久的，没有恢复已删恢复点的 API。

## 后端契约

源实现：[workspace-file-history.ts](../../server/src/workspace-file-history.ts) 的 `deleteWorkspaceFileHistory(sessionId,id)` / `clearWorkspaceFileHistory(sessionId)`；路由在 [routes/console/files.ts](../../server/src/routes/console/files.ts)。鉴权、工作区租户解析和同源写校验沿用全局中间件及 `findSession(sessionId)`。

| 方法及路径 | 输入 | 成功 | 关键失败 |
|---|---|---|---|
| `DELETE /api/console/files/history/:history_id?session_id=…` | 必填 query；恢复点 ID | 200 `{deleted:true, history_id, removed_bytes, session_id}` | 缺 session 400；跨租户/未知会话 404；非法/不存在/非本会话 ID 404 `not_found_error` + `file_history_not_found`；存储故障 500 + `file_history_cleanup_failed` |
| `DELETE /api/console/files/history?session_id=…` | 必填 query | 200 `{deleted_count, removed_bytes, session_id}`；已空为 200 零计数 | 缺 session 400；跨租户/未知会话 404；存储故障 500；较旧项的成功删除保留，不整体回滚 |

`removed_bytes` 是元数据中的快照逻辑大小之和，不代表安全擦除或磁盘实际释放。单条删除按 ID 找行后直接清理，重复删除返回 404；全清先按 `created_at ASC, rowid ASC` 取得调用时该会话的全部行，然后**旧→新**逐条执行，某条失败就停止并抛出相同错误，新条目在重新列取后仍可见。两者都是同步宿主操作，不与其它已处理请求交错；没有跨数据库和文件系统的事务。

### 单条物理删除顺序

1. `unlinkSync(blob)`；`ENOENT` 或 `ENOTDIR` 可视作 blob 已不存在（修复孤立元数据），其它错误如 blob 路径是目录，保留该行并返回 500。
2. `DELETE FROM workspace_file_history WHERE id=? AND session_id=?` 必须恰好影响一行，否则返回稳定错误码；若数据库删除失败，不声称已清理。
3. 仅尝试 `rmdirSync` 该会话历史目录；目录仍非空或已不存在就忽略，不影响已完成的删除结果。

清理不会修改已有快照内容、校验摘要或创建新的恢复点；没有 `assertWorkspaceMirrorIdle`，因为不读写宿主工作区镜像。它与正在运行/终端的会话可以同时存在，但清理只删除已捕获的历史副本，不打断或回滚任何运行时写入。

## Files 弹窗交互

源实现：[Files.tsx](../../web/src/pages/Files.tsx) 的 `requestDeleteHistory`、`requestClearHistory`、`confirmHistoryCleanup`；客户端在 [api.ts](../../web/src/api.ts) 增加 `deleteConsoleFileHistory` / `clearConsoleFileHistory`。

- 列表每行在“恢复副本”旁有带可辨名称的“删除”；摘要旁仅在 `total > 0` 时有“清除全部”。两种点击只打开共享危险确认（`ConfirmModal`），不会直接发 DELETE：单条明确文件名、大小/时间及永久失去此旧版本；全清显示当前条数并承诺当前文件、草稿及已恢复副本不受影响。取消/Escape 在未开始时不发请求，焦点返回触发按钮。
- 确认后请求进行中，确认按钮和恢复/删除/清空等冲突操作禁用，页面显示加载；尝试 Escape/关闭打开嵌套“正在清理恢复点”守卫，可由取消返回仍禁用的确认层，只有等待才可结束；不能通过 UI 并发重复清理或恢复。
- 成功先关闭确认层并保留恢复点弹窗，更新成功回执（`role=status`，可聚焦、移动端换行），然后重新读取分页。单删显示文件名与移除字节；全清显示实际删除条数与合计字节。最后一条清掉后显示既有空态且移除“清除全部”。
- 失败同样关闭确认层但保留恢复点弹窗，重新列取服务器真实剩余项，并把可见错误写为 `role=alert`（例如“未能删除恢复点的存储内容，清理没有全部完成。请检查服务器存储后重新打开恢复点列表。”）。若旧的“清除全部”触发按钮仍存在，模态焦点栈归还焦点到该重试入口，alert 位于可见正文并以 live region 宣告；若触发按钮随成功结果消失，焦点落在成功回执。
- 恢复点清理与恢复共用互斥的忙碌状态；打开/浏览历史不丢编辑器脏稿，清理也不会修改编辑器草稿或当前选择。没有新增路由、浏览器存储、依赖或模型调用。

本次仅追加局部 CSS（[styles.css](../../web/src/styles.css) 的 v4.28.0 段）：清除按钮低饱和暖红、提示与回执间距；`max-width:600px` 时清除按钮和两行内按钮至少 44px 并铺满可用宽度。未改动公共 Select、分页或 Modal 实现。

## 隔离测试

[workspace-file-history.test.ts](../../tests/workspace-file-history.test.ts) 从 v4.27 的 8 项扩展到 12 项。新增 4 项均跑真实临时数据目录、真实 HTTP、随机端口与无效模型 Key，不调用模型或生产库：

1. 单条清理只删目标的 blob/元数据，其它条目、另一会话、实时文件与仍可恢复的剩余项完好；重复删/删后恢复为 404。
2. 全清删掉该会话所有元数据和 blob、保留实时文件与已恢复普通副本、另一会话不动；再次清空为 200/0，恢复已删 ID 为 404。
3. 匿名 401、外租户隐藏 404、跨源 403，非法/不存在 ID 或缺少 session 拒绝且原数据、实时文件不动。
4. 缺失 blob 可用单条清理修复元数据；目录占用 blob 路径时拒绝并返回稳定错误码，全清注入第三个故障验证较旧项已经物理消失、失败项保留可重试，修复后成功删剩余项。

## 验收证据

真实 Chrome 159.0.8154.110 对已认证本机服务与自建的 v4.28 QA 会话，在 1440×900 和 390×844 两视口走查；不调用模型。归档摘要：[v4.28.0-cleanup-live.json](../evidence/v4.28.0-cleanup-live.json) **42/42 checks**。

- 桌面：6 条列表显示两条分页与单条/全清操作；Escape 取消、真实网络挂起时检查锁定与嵌套守卫、释放后删一条显示回执并由 API 确认无法恢复该 ID。随后对最新 blob 用目录制造存储故障，全清请求 500，旧四条物理删除、最新一条保留，弹窗重新列取 1 条并显示 alert；修复后重试 200、显示已清除 1 条和空态。实时文件、已恢复普通副本与初始/最终哈希一致。
- 手机：真实上传同一路径的 3 个修订得到旧版本 M0/M1，列表两行按钮 147×44、清除 328×44，视口/正文宽 390 无外层溢出；删除最新 M1 后回执（`移除 64 B`）在 328px 内换行，剩 M0 一条；清空回执（`移除 57 B`）聚焦并可见，空态出现，实时 M2 字节不变。
- 共 12 次历史 API 响应：7 次列表 200、2 次单条删除 200、3 次全清 `500,200,200`；恰好 1 条预期 500 浏览器网络日志，无意外运行时错误。10 个状态 axe `violations: []`；其中7个各余1条未人工排除的 `color-contrast` incomplete（3 个干净），**不当通过，也不是 WCAG 认证**。

逐图（均已目检，自写 `v428-qa/` 文本/二进制夹具）：[桌面列表](../evidence/v4.28.0-cleanup-desktop-list.png) · [单删确认](../evidence/v4.28.0-cleanup-desktop-delete-confirm.png) · [单删成功](../evidence/v4.28.0-cleanup-desktop-deleted.png) · [全清确认](../evidence/v4.28.0-cleanup-desktop-clear-confirm.png) · [部分故障](../evidence/v4.28.0-cleanup-desktop-partial-error.png) · [清空态](../evidence/v4.28.0-cleanup-desktop-cleared.png) · [手机列表](../evidence/v4.28.0-cleanup-mobile-list.png) · [手机确认](../evidence/v4.28.0-cleanup-mobile-delete-confirm.png) · [手机删除成功](../evidence/v4.28.0-cleanup-mobile-deleted.png) · [手机清空](../evidence/v4.28.0-cleanup-mobile-cleared.png)。

验证边界：单机单进程并发、可用磁盘；没有真实坏盘/权限矩阵、对象存储的多副本一致性压测、撤销或安全擦除证明。超时/故障使用测试自有 blob 路径注入并恢复，未改生产文件。最终自动门槛以 [验收报告](../verification/acceptance-report.md) 与 [验证报告](../history/validation-report.md) 为准。
