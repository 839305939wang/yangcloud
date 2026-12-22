# 工作区文件的有限恢复点

> 适用版本：v4.27.0。实现入口：[服务端历史与捕获](../../server/src/workspace-file-history.ts)、[恢复](../../server/src/workspace-file-recovery.ts)、[文件路由](../../server/src/routes/console/files.ts)、[控制台 Files](../../web/src/pages/Files.tsx)。决策见 [ADR-0051](../decisions/0051-workspace-file-history.md)。

## 问题与范围

控制台可保存、上传覆盖、移动覆盖、删除工作区文件，智能体写回也会替换宿主镜像。v4.26.0 的修订哈希阻止旧草稿盲目覆盖；本功能在破坏性变更**提交前**保存旧字节，使用户能找回最近被替换/删除的版本。它是有界恢复点，不是回收站、完整备份或向过去回滚工作区。原始字节留在主机，不进入模型上下文，不新增工具，也不改变沙箱本身。

## 存储与写入时机

| 项目 | 行为 |
| --- | --- |
| 元数据 | SQLite `workspace_file_history`：不透明 `wfh_` ID、`workspace_id`、`session_id`、相对路径、字节数、原始字节 SHA-256、原因、UTC 时间、mode 低位。 |
| 内容 | `$YANGCLOUD_DATA_DIR/file-history/<session_id>/<history_id>.bin`；与工作区目录分离，不列在文件树、搜索或下载中。 |
| 捕获 | 同目录同文件系统临时文件独占写、改为历史文件；数据库记录保存成功后，才允许对应破坏性写继续。默认文件 mode `0600`（历史文件的权限不与旧文件的执行位混同）。 |
| 保存 | 旧字节被新文本替换前，原因 `write`；包括受保护的保存与兼容的旧保存调用。新建 `create_only` 独占创建不替换文件，所以不捕获。 |
| 删除 | 普通文件被 unlink 前，原因 `delete`；兼容的递归删除只对仍为普通文件的旧目标捕获，不声称捕获目录子树中每个文件。 |
| 上传覆盖 | 已有目标被上传替换前，原因 `upload`；无覆盖的新上传不捕获。 |
| 移动覆盖 | 目标已有文件且显式覆盖前，原因 `move`；普通重命名/新位置不替换文件，不捕获被移动的源。 |
| 运行时写回 | 宿主镜像由运行时输出替换前，比较宿主旧目录与已复制的候选目录；仅捕获已改变或在新侧消失的旧普通文件，原因 `sync`。没有变化的旧文件、新文件不捕获。 |

**跨存储边界。** 捕获不是事务。快照存储失败时路由返回 500 `file_history_unavailable`，拒绝破坏性写，旧文件保持不动；同步写回失败时不替换宿主权威目录。快照保存成功但后续文件操作失败，可能留下未被引用的恢复点。删除/覆盖成功后按会话清理超额条目；清理错误只记录，不回滚原操作，也不使已保存数据消失。

### 写入路径示意

```text
console write / upload(overwrite) / move(overwrite) / delete
  → 原有会话归属、终端占用、路径与修订/冲突检查
  → 若破坏旧内容：capture(旧字节, 旧 mode, 相对路径, 原因)
      → 写历史 blob → 写元数据 → 成功后才继续原操作
      → 存储失败：500 file_history_unavailable；原文件不动
  → 原子替换/删除原文件
  → 处理成功响应与清理（清理失败不影响成功响应）

syncSandboxToHost
  → 从沙箱复制到 staging → 比较旧宿主与 staging
  → 捕获变更/消失的旧普通文件；失败则删 staging、拒绝替换
  → 发布 staging 为新的宿主权威副本
```

同步比较跳过 `.git`、`node_modules`、`.next`、`__pycache__`、`.venv`、`venv`、`.cache` 目录，以及 `.DS_Store`、`.yangcloud-upload-*.tmp`；逐文件检查普通文件、大小和内容哈希。符号链接不跟随，不存修复权限/xattr、硬链接、空目录删除、所有权或时间戳。同步之外运行时的任意写不会各自形成恢复点；控制台之外的直接宿主修改也不被追溯。

## 保留策略

- 默认每会话 **20 条 / 64 MiB 修改前原始字节**；`YANGCLOUD_FILE_HISTORY_MAX_ENTRIES` 可设 1–100，`YANGCLOUD_FILE_HISTORY_MAX_BYTES` 可设 1024–1 GiB。非法值回退默认；在启动时读取。
- 单个旧文件最多 **32 MiB**；更大的文件直接跳过恢复点，原操作照常执行（遮住其他较小文件的历史时仍需清楚可能无副本）。
- 按 `created_at DESC, rowid DESC` 清理最旧条目及 blob；**至少保留最新一条**，即使单个条目在很小预算下超预算。计数和 blob 是尽力清理，存储错误会记录并可能暂留多余占用。恢复点不跨会话借用配额。
- 没有到期时间、自动清理策略 UI、差异比较、整库备份或容量仪表盘。v4.28.0 已增加当前会话单条删除与全清的管理 API 和控制台交互，见[恢复点清理](./workspace-file-history-cleanup.md)；v4.33.0 已增加只读预览和校验后的完整旧版下载，见[恢复点只读预览](./recovery-preview.md)；手动清理不可撤销，不是安全擦除。部署者拥有数据目录和 SQLite，仍应纳入自己的备份/保留制度；历史不是一个已经验证可灾难恢复的备份系统。

## 控制台 API

认证、控制台同源写检查与当前工作区约束沿用控制台 BFF；不存在/外租户会话返回普通 404，不泄露归属。读取接口按会话及数据库中的工作区过滤，恢复接口重新核对条目所属会话与当前租户。

### 列出恢复点

`GET /api/console/files/history?session_id=<id>&page=1&page_size=20`。默认 20，最大 100；页码/页大小沿用 `consolePaging` 的整数校验。按新到旧返回分页信息与保留策略。此读取不要求工作区空闲；有活跃终端仍可浏览。

```json
{
  "data": [{
    "id": "wfh_0123456789abcdef",
    "session_id": "sess_…",
    "path": "notes/研究 笔记.md",
    "size": 72,
    "sha256": "<原始字节的 64 位十六进制摘要>",
    "reason": "write",
    "created_at": "2026-12-21T19:57:38.107Z",
    "mode": 420
  }],
  "pagination": { "page": 1, "page_size": 20, "total": 8, "total_pages": 1, "has_previous": false, "has_next": false },
  "retention": { "max_entries": 20, "max_bytes": 67108864, "max_file_bytes": 33554432 }
}
```

原因取值：`write` 保存前版本、`delete` 删除前版本、`upload` 上传覆盖前、`move` 移动覆盖前、`sync` 智能体写回前。`mode` 是权限低位；无内容摘要反解/搜索正文接口。

### 创建恢复副本

`POST /api/console/files/history/restore`，同源 JSON `{ "session_id": "sess_…", "history_id": "wfh_…" }`。有效会话且镜像空闲后才执行；有活跃终端返回 409 `terminal_active`。成功 200：

```json
{ "path": "报告 终稿.recovered-52d3eb.txt", "size": 78, "revision": "sha256:…", "history_id": "wfh_…", "session_id": "sess_…" }
```

1. 重新读取条目所属会话及历史存储，验证 ID 格式、长度和全字节 SHA-256。不是“数据库有记录就可信”。
2. 尝试在快照原目录写 `<stem>.recovered-<ID 后六位>.ext`；如已占用，加 `-2`、`-3` 直到 `-50`，即原目录最多尝试 50 个候选；都不行时再尝试工作区 `recovered/` 下同样命名的 50 个候选。每次都是独占创建（`wx`），不覆盖既有文件或符号链接；路径仍走工作区解析。符号链接/目录占位等不安全的候选会失败或被跳过。
3. 创建缺失父目录，按捕获 mode 创建文件内容，必要时 chmod 到该 mode；返回新路径及新字节 revision。已成功副本不会随之后步骤报错被删除。恢复不写新历史。
4. 所有安全位置都不可用：409 `recovery_destination_unavailable`，没有字节回写。

| 情况 | 响应 |
| --- | --- |
| 缺失/格式错误 history id，或不是该会话的条目 | 404 `file_history_not_found`（not_found_error）；条目存在性不跨会话泄露。 |
| 内容 blob 不可读或长度/摘要校验失败 | 500 `file_history_damaged`，分别说明不可读取或校验失败，绝不写出损坏字节。 |
| 快照存储不可写/写元数据失败 | 500 `file_history_unavailable`，原文件未改变（捕获/写入阶段）。 |
| 活跃终端占用、或找不到安全副本位置 | 409，code `terminal_active` / `recovery_destination_unavailable`。 |
| 缺少必填字符串 | 400 `invalid_request_error`。 |
| 未登录、非当前工作区、跨源写 | 现有 401/404/403 边界。 |

**并发与 TOCTOU。** 恢复与保存/删除一样不是对工作区外部进程的全局锁。并发恢复由独占创建分散文件，同一 snapshot 可产生多个不同文件，不能保证只允许一个客户端。路径解析、哈希校验与独占创建是应用层保护，不是跨进程工作区锁；不宣称外部进程任意并发写下具有数学原子性，也不防御拥有宿主文件权限的恶意所有者。

## 控制台交互

Files 页头部新增描边“恢复点”操作（History 图标），活动会话时可用，创建/删除/移动/上传/恢复中禁用。模态标题“文件恢复点”、尺寸 lg；内部复用共享 Modal 的焦点陷阱、inert、Escape 关闭与焦点归还，关闭仍用共享 Pagination（每页 5/10/20）和自绘 Select。

- **浏览：** 顶部介绍捕获范围与限制；按新到旧显示原因徽标、路径、大小、SHA-256 前 12 位（完整摘要 title）、相对时间与实际时间；加载/空/失败有说明，不把读列表当还原。脏草稿允许打开/翻页，打开本身不改稿。
- **创建中：** 一行“创建副本”加载时所有行恢复按钮禁用、关闭按钮禁用；尝试关闭/Esc 弹出共享 ConfirmModal“正在创建恢复副本”，继续等待保持请求，取消保持弹窗。无重复提交。
- **未保存草稿：** 请求恢复前复用待处理动作确认，说明将丢弃当前未保存修改，恢复点是修改前磁盘版本，不包含草稿；确认才释放草稿并调用恢复。取消保留草稿和当前文件，原恢复列表仍在。恢复成功提示并选择新副本。生成新路径永远不与实时文件同名；搜索/过滤清空并回到列表第一页。二进制副本仍转为不可编辑的预览并保留下载。
- **失败：** 历史模态保持打开，可见表单错误使用 `role="alert"` 并聚焦；焦点不能留在视野外（v4.27 QA 发现 `preventScroll` 会使提示被模态滚动裁掉，已改为原生聚焦滚动到提示）。行与关闭解锁，重试仍由用户显式点击，不自动重复 POST。
- **手机：** 模态与行保持视口内，长路径可换行，恢复按钮至少 44 px 高。v4.27 QA 发现新增头部操作使 390 px 视口外层宽 421 px，已在 ≤600 px 让 Files 页头部操作独占一行且可换行。

页面沿用暖白/墨绿视觉系统，不引入新依赖或全局状态。前端 API 在 [web/src/api.ts](../../web/src/api.ts)，类型 `ConsoleFileHistoryEntry` / `ConsoleFileHistoryResponse` 与分页返回值一致。成功恢复后仍使用已有文件读取与二进制预览路径，未进入会话正文。

## 边界与后续

- 不保留最后一次保存的当前版本；只有后续破坏性操作才把“当时的旧版本”入历史。不替换/覆盖任何实时文件，不提供原位回滚。
- 仅磁盘文件捕获范围：不含数据库全文检索、附件、记忆、模型对话、设置、环境、沙箱容器内部未写回宿主的内容；数据目录损坏不会因历史文件存在而自动恢复。
- 仅控制台和运行时写回接入；其他本地进程/API 直接绕过模块的写不具备事务性保障。没有 2FA、加密静态历史、用户级保留覆盖、回收站保留期、自动清理策略 UI、导出全套历史或分布式存储；v4.28.0 的手动清理界面/API 见[清理设计](./workspace-file-history-cleanup.md)。
- 已记录测试和实际 QA 限制：不存在大规模字节预算性能基准/跨进程崩溃恢复实验；浏览器 QA 仅一个 Chrome 版本与两个视口；自动 axe 0 violations 不等于人工颜色对比无遗漏，仍有未清 incomplete。

## 验证与证据

最终 `pnpm verify` exit 0：**247 项通过**、**156 TS 模块**/156 节点/0 环/0 违规、Vite 1926 modules。新增 8 个隔离合同测试见 [工作区文件历史测试](../../tests/workspace-file-history.test.ts)；验收使用真实 Chrome 159.0.8154.110，仅自建 QA 会话，**26/26** 项，16 次历史请求全 200，9 个 axe 状态违规为空（4 个 incomplete 未算通过）。

![桌面恢复点列表，v4.27.0](../evidence/v4.27.0-history-desktop-list.png)

![桌面恢复失败提示聚焦滚动到可见区域](../evidence/v4.27.0-history-desktop-error.png)

更多：桌面恢复/关闭守卫/脏稿确认，手机列表/恢复文本/确认/恢复二进制共 9 张，见 [证据图库](../verification/evidence-gallery.md)；数值与断言以 [脱敏观测](../evidence/v4.27.0-history-live.json) 和 [验收报告](../verification/acceptance-report.md) 为准。
