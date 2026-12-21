# 工作区文件上传架构

> v4.24.0 · [文档中心](../README.md) · [控制台 API](../reference/console-api.md#7-会话工作区文件与发布边界) · [ADR-0048](../decisions/0048-workspace-file-upload.md) · [验收报告](../verification/acceptance-report.md)

v4.24.0 在控制台 Files 页补齐**把本地文件保存到当前会话工作区**的入口。它处理普通工作区文件的原始字节，不是聊天图片附件，不自动发消息或运行上传内容。写入目标是宿主镜像；要成为实时沙箱内容仍走既有的 ensure/工作区同步协议。

## 1. 边界与数据流

```text
已认证浏览器 Files 页（同源 Cookie）
  │ 选择本地文件 + 目录 + 目标文件名 → 可选的覆盖确认
  │ PUT /api/console/files/upload?session_id=…&path=…[&overwrite=true]
  ▼
Console API：认证/同源 → 会话、参数、终端守卫 → content-type/上限 → 原始字节
  │ workspace-upload：路径与 lstat → 同目录隐藏临时文件 → 原子发布
  ▼
宿主镜像 data/workspaces/<session>/…（普通文件）
  │ UI 回执并选中文件；列表/预览来自已发布镜像
  ▼
之后的显式 Agent 工具或终端使用；不写事件/用量，不调用 Docker/模型
```

没有新表、消息、队列、锁服务或后台 worker。原文件编辑保存、下载、删除、新建与附件管线不改语义；上传完成后由控制台重新读取分页文件列表，使新文件出现在当前镜像。

## 2. 请求、限制与错误

`PUT /api/console/files/upload` 的查询参数 `session_id`、`path` 必填，`overwrite` 可为省略、`true` 或 `false`。路径是目标会话内的相对文件名，可带子目录。鉴权/工作区/归属沿用同源控制台中间件；无 Cookie 为 401，跨租户、未知或软删会话为 404。其他租户的会话不以不同错误泄露存在性。

| 检查 | 行为 |
|---|---|
| 活跃终端 | `assertWorkspaceMirrorIdle`：409 `conflict_error` / `terminal_active`，不开始上传；防止与终端直接写盘竞争 |
| 路径 | 归一反斜线、空路径/根目录/尾斜线/父级越界/绝对路径/符号链接拒绝，400 `invalid_path` 或 `path_contains_symlink`；目标目录/特殊文件 400 `not_a_file`；父级路径是文件时同样是受控 400 |
| 媒体类型 | 仅 `application/octet-stream`（可带参数）；缺失或不匹配为 415 `unsupported_media_type` |
| 正文上限 | `WORKSPACE_UPLOAD_MAX_BYTES = WORKSPACE_DOWNLOAD_MAX_BYTES = 33,554,432`；请求声明超限或实际超限均 413 `invalid_request_error` / `file_too_large`，不写盘；0 字节正文合法 |
| `overwrite` | 非 `true`/`false` 的显式值 400 `invalid_overwrite`；已解析正文不是 Buffer 时 400 `invalid_upload_body`；无正文按 0 字节 |
| 已有目标 | 普通文件且没有 `overwrite=true`：409 `conflict_error` / `file_exists`，原文件不动；目录或符号链接不会作为可覆盖文件 |
| 成功 | 200 JSON `{path,size,overwritten,session_id}`，`path` 为归一后相对路径 |

路由先校验会话、参数、终端和声明的 `Content-Length` 上限，再由 `express.raw` 仅对 `application/octet-stream` 以 32 MiB 上限缓冲原始正文；随后处理程序检查媒体类型与 `overwrite`，超限映射为统一错误信封。无正文且媒体类型正确时按 0 字节处理；只有已解析但非 Buffer 的正文才是 400 `invalid_upload_body`。它不沿用手写 Base64、multipart 或多文件解析，因此没有新增依赖或额外字段语义。解析与工作区写入都不是跨整个进程的全局内存配额，32 MiB 是单请求正文边界。

## 3. 原子写入与并发结果

`uploadWorkspaceFile()` 先用共享 `resolveWorkspacePath` 与 `lstat` 判断目标。新目录通过 `mkdir(..., {recursive:true})` 创建，再用同目录 `.yangcloud-upload-<uuid>.tmp` 与 `wx` 独占创建临时文件；文件列表过滤这个前缀，写入中不会把半成品当文件展示。

- **覆盖已有文件**：先写临时普通文件，保留已有 `mode & 0777`（可执行脚本不因覆盖丢位），用 `rename` 原子替换目标。确认只针对请求开始时看到的同名普通文件；没有版本号或内容锁，并发覆盖以最后一次成功替换为准。
- **新建**：写完后用 `linkSync(temp, abs)` 原子发布完整 inode；若并发创建者已先出现，`EEXIST` 转为 409 `file_exists`，不静默替换。发布成功后清理临时名。
- **失败**：写入/发布前失败不产生目标文件；`finally` 清理未发布临时文件。Windows 的链接/替换差异不是本自托管验收目标；实测平台为当前 macOS + Linux Docker 部署的控制面文件系统。
- **权限**：覆盖保留者可执行位，但写入者仍是服务进程，不尝试改变既有文件属主；不写沙箱命名卷，不改 `sessions.updated_at`、事件、用量或预算。上传后的下一已有同步/ensure 路径负责将宿主权威镜像带入沙箱。

这不是事务数据库或目录快照：一个目标文件可见完整旧版或完整新版，但不承诺多个同时上传的集合原子性。软链接（含父路径）继续拒绝，不通过符号链接写到工作区外。

## 4. 控制台入口与交互

Files 页头部有“上传文件”。共享自绘弹窗显示当前会话、本地文件选择器、目标目录输入、目标 `/data/...` 路径预览与简短范围说明；原生 file input 隐藏但可键盘聚焦，标签显示名称/大小与“更换文件”，没有额外的原生下拉菜单。

1. 目录默认是当前打开文件的父目录（未选文件则根）。输入会规范反斜线、空白和重复斜线；空目录表示根，`.`/`..` 的路径段、NUL、尾斜线、无效文件名等在前端收敛为就地提示，后端仍独立校验。目录和文件变化会清掉先前过期的客户端错误。
2. 浏览器选择后用 `File` 作为同源 PUT 的原始正文，并带 `Content-Type: application/octet-stream`。大于 32 MiB 在发送前被拒，文件选择器仍留在页内；0 字节可上传。服务端成功前不声称已保存。
3. 现有编辑区有未保存文本时点上传，先出现共享“放弃未保存的修改？”确认，明确说明将还原编辑，且上传只使用随后选择的本地文件，不含编辑区文字；取消或 Escape 保留编辑。上传中阻止关闭/重复提交。
4. 首次同名返回 409 时，已经选中的文件/目录保留，内联警示显示目标路径并说明覆盖不可撤销；只有点“确认覆盖并上传”（危险按钮）才重新发送 `overwrite=true`。取消或换文件/目录不会写盘。其他错误（超限、无权、网络等）同页 `role=alert` 说明，不伪报成功。
5. 成功用 `role=status` 显示“已上传/已覆盖 <相对路径>（<大小>）”，清除旧筛选、回到第一页并重新载入文件，选中 `path` 的新内容。回执在 390 px 宽度换行且不撑开文档；手机模态按钮 44 px，相关表单输入/错误均无页面级横向溢出。

共享弹窗的焦点限制/归还、关闭确认与背景 `inert` 沿用既有 Modal。未保存文本守卫在打开上传框前执行，不能把编辑器脏文本误当上传来源。

## 5. 明确限制与可访问性口径

- 只支持单个普通文件，不支持目录递归、多选 ZIP、重命名已存在文件、断点/分段、取消已发送上传、配额、扫描、版本或历史；没有批量作业或服务端配额队列。
- 不向模型发送消息，不创建 `user.message`、附件引用或 token 用量；要交给模型的可读文本仍由之后的 Read 等工具或消息输入流程处理。它们与上传的生命周期、权限和预算互不等同。
- 只有活跃终端时 409；没有覆盖普通 Agent 回合所有并发路径的全局锁、冻结快照、内容拆并或另一个实时同步实现。文件读/下载仍遵循已发布镜像时点。
- 7 个真实 axe 状态均 `violations: []`，但 incomplete 数量是桌面 ready/success/dirty-confirm/conflict/binary 各 1、手机 conflict 1、手机 success 0；**incomplete 不当通过，也不是完整 WCAG 或读屏认证**。

## 6. 自动门槛、实测与复现

`pnpm test:workspace-upload` 的 5 项隔离 HTTP/SQLite 测试使用临时数据、随机端口与无效 provider key，不花模型预算、不写生产数据：

1. 共用上下限函数接受 0、1、上限与安全整数，拒绝负数、小数、越界与非有限数；共享常量与下载相等。
2. 文件系统路径对包含所有 256 种字节（含 NUL/CRLF）的文件、0 字节、恰好 32 MiB 文件完成上传后下载逐字节往返；支持嵌套中文目录；列表不含临时文件；不写事件/更新时间。
3. 已存在文件无显式 overwrite 时不改原字节、mode、mtime；覆盖保留 `0755` 可执行位并清理临时文件；并发新建恰一条 200、一条 409，胜者字节完整。
4. 提前声明超限及分块超限均 413 且不建目标；缺/错媒体类型 415、非法 overwrite 400、NUL 路径 400；带参数的 octet-stream 可用；失败无残留。
5. 匿名 401、跨租户/未知/软删 404；恶意 Origin 403；绝对/父级越界不写外部；文件/目录符号链接拒绝；目录目标 `not_a_file`；父级为文件为受控 400 并保留原状。

最终 `pnpm verify` 通过 **230 项**（其中本功能 5 项）、架构检查 **152 模块 / 152 节点 / 0 环 / 0 分层违规**、Vite **1926 modules**。真实 Chrome 159.0.8154.110 对已认证本机服务与本轮自建 QA 会话：**36/36 checks**，1440×900/390×844，8 次上传响应为 200→409→200→200→200→200→409→200，其中两次 409 是显式冲突测试；无意外浏览器错误。94 B、75 B、20,480 B、0 B 与 Unicode/CRLF 112 B 文件与宿主 SHA-256 一致；33,554,433 B 客户端拒绝且请求计数不变。截图仅自写夹具，不含生产对话、Cookie 或密钥。

## 7. 证据入口

- [脱敏 live JSON](../evidence/v4.24.0-files-upload-live.json) · [ADR-0048](../decisions/0048-workspace-file-upload.md) · [验收报告](../verification/acceptance-report.md) · [证据图库](../verification/evidence-gallery.md)
- [测试源码](../../tests/workspace-upload.test.ts) · [上传实现](../../server/src/workspace-upload.ts) · [Files 路由](../../server/src/routes/console/files.ts) · [控制台页面](../../web/src/pages/Files.tsx)
- 本轮归档 7 张 PNG + 1 JSON：桌面选择文件/未保存确认/冲突/成功覆盖/二进制，以及手机冲突/成功。其他原始截图与请求/响应留在本地不归档。
