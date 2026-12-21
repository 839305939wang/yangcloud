# 工作区文件完整下载架构

> v4.23.0（后续 v4.24.0 在同一页补齐上传，见[工作区文件上传](./workspace-file-upload.md)） · [文档中心](../README.md) · [控制台 API](../reference/console-api.md#7-会话工作区文件与发布边界) · [ADR-0047](../decisions/0047-workspace-file-download.md) · [验收报告](../verification/acceptance-report.md)

控制台文件页现在能读取预览，也能下载**已保存的完整文件**。它是宿主镜像的只读下载，不是沙箱实时共享盘、会话记录导出或工作区备份。

## 1. 边界与数据流

```text
已认证浏览器（同源 Cookie）
  │ GET /api/console/files/download?session_id=…&path=…
  ▼
Console API：认证 → 当前工作区 findSession → 活跃终端守卫
  │  resolveWorkspacePath(仅会话工作区、拒越界/符号链接)
  │  stat.isFile → 大小上限 → 响应头
  ▼
宿主镜像 data/workspaces/<session>/…（已发布）
  │ fs.createReadStream → Node HTTP response pipeline
  ▼
浏览器按附件下载；不落事件/用量/索引，不调用 Docker/模型
```

竞争者只有读取文件字节；没有新表、队列、后台 worker 或持久对象。容器内 `/data` 是运行侧工作区，完整文件以宿主镜像为准。一轮结束的发布把变化投影回宿主；终端关闭同步亦有自己的权威标记。下载不负责把容器改动变成宿主可见，也不修改这些状态。

## 2. 请求与守卫

- **认证与租户**：路由使用控制台认证和请求工作区上下文；未认证 401。会话按当前工作区查询，未知会话、他租户或已软删 404；归档会话可下载。该边界与文件列表/预览相同。
- **输入**：缺失 `session_id` 或 `path` 是 400；NUL 路径 400；空/绝对/含 `..` 等路径经 `resolveWorkspacePath` 拒绝，符号链接与越界也拒绝，不解析到工作区之外。路径是目标会话内的相对路径。
- **终端守卫**：`assertWorkspaceMirrorIdle` 只检查该会话是否有活跃终端租约；有则 409 `conflict_error`（code `terminal_active`），与文件页写入保护一致，避免在终端主动改文件时从不可信镜像取得不确定字节。
- **文件**：`stat.isFile` 才可读；目录、非普通文件/不存在 400 `not_a_file` 或相应不存在错误，不回退到目录列表或符号链接目标。
- **大小**：`WORKSPACE_DOWNLOAD_MAX_BYTES = 32 × 1024 × 1024 = 33,554,432` 字节，以初始 `stat.size` 判断；允许 0 字节，超过则 413 `invalid_request_error` / `file_too_large`（`X-YangCloud-Download-Max-Bytes: 33554432`）。
- **错误信封**：延续全站 `{type:"error", error:{type,message,code?}}`，不返回绝对宿主路径或内部栈。网络断开由浏览器 fetch 层给出错误提示，能重新点下载。

## 3. 响应与文件名

成功返回 HTTP 200，提前建立响应头后流式发送字节：

| 响应头 | 含义 |
|---|---|
| `Content-Type: application/octet-stream` | 明确为下载字节，浏览器不把文本/HTML 当页面渲染 |
| `Content-Length` | 初始 `stat.size`，普通成功响应为一个文件完整字节数 |
| `Content-Disposition: attachment; filename="…"; filename*=UTF-8''…` | ASCII fallback + UTF-8 文件名编码；同时覆盖中文、空格、括号等原名称 |
| `Cache-Control: private, no-store` | 不将租户私有下载留在共享或浏览器缓存 |
| `X-Content-Type-Options: nosniff` | 配合全站安全头，禁止内容嗅探 |
| `X-YangCloud-Download-Max-Bytes: 33554432` | 声明该路由上限，便于客户端/核对 |

文件名处理在 `server/src/workspace-download.ts` 的 `workspaceDownloadContentDisposition`：使用原路径 basename（仅显示名，不用于打开文件），Unicode NFC、控制字符替换为下划线；ASCII fallback 去除重音、标点替 `_`、折叠空白、词干限 80 字符。`"."`、`".."`、空名等无有效显示名时回退为 `download`，保留可辨认的 ASCII 扩展名（1–12 位字母数字）。编码是响应头注入防线；不会把用户提供的路径拼接成任意磁盘读权限。

发送用 `fs.createReadStream(file.abs)` 与 HTTP `pipeline`；不是把整个文件先读入内存或 JSON Base64。响应开始前失败可返回正常 JSON 错误；响应已开始后流错误只能终止连接，不会伪造成功。没有后台任务、Range/ETag/续传或完成后的状态更新。

## 4. 控制台行为与失败反馈

Files 页面选定会话与文件后提供“下载”按钮。点击先检查当前文件/会话与是否正在保存/下载，以选中的 `path` 构造同源 console 请求；浏览器沿用同源 Cookie 取附件并交给真实下载。它不会把 textarea 中的内存内容或未保存改动写入请求。

- **已保存而非草稿**：未保存时仍可下载最后一次成功保存的宿主版本；提示写明“下载已保存版本，不包含未保存的修改”，下载后标签仍显示未保存、保存按钮仍启用，直到用户保存或还原。初次已保存的单行文件下载仍是完整原字节，而不是预览中的归一化/替换显示。
- **成功回执**：成功收到响应后页内 `role=status` 显示“已下载 <文件名>（<大小>）”；预览保持只读和既有截断信息，不自动清除编辑区。回执 `overflow-wrap:anywhere`，390 px 宽度不撑开外层。
- **失败与重试**：下载失败在文件区错误条说明，按钮恢复可用，不伪报成功；网络恢复后可仅重试下载。保存中/下载中禁用对应按钮防止并发重入，不把保存或下载当同步互相污染。
- **错误提示的准确词**：将 API 客户端旧“导出”/“读取导出文件”文案限定为下载场景，避免与 v4.20.0 的会话记录导出混淆。
- **无障碍**：下载图标 `aria-hidden`，按钮有文字可读名称；成功状态是页内文本而非只变图标；二进制空态从 h3 修正为 h2 避免跳级；只读元数据、警告、二进制提示与页脚改为对比度达标的前景色；≤760 px 按钮/图标按钮高度至少 44 px。

## 5. 版本标识单源

构建时 `vite.config.ts` 读取根 `package.json` 的 `version` 并喂给客户端常量；`web/src/version.ts` 导出带 `v` 的 `CONSOLE_VERSION`，侧栏和登录页统一引用。这样 package、服务端 `server/src/version.ts`、界面徽标在正常发布时同源同步，不再保留手写 v4.22。没有运行时拉取新版本或热更新保证；生产仍需重建 dist 并重启自有服务加载服务端。

## 6. 明确限制

- **宿主镜像时点，不是冻结快照**：轮末投影，归档可读；终端活跃 409，但普通回合的忙碌与并发发布/写入不在该下载接口内锁住。可能出现开始后宿主文件被其他操作修改，Content-Length 来自初查 stat；本功能不提供版本、范围一致性、一致性锁或快照集合保证。需要严格固定字节时先停止修改并另存副本。
- **只下单个普通文件**：不支持文件夹 ZIP、多选、批量、打包、重新命名保存、断传、Range、取消、配额、扫描/杀毒、上传/下载历史或长时间保留下载链接。
- **权限仍为当前会话**：有工作区访问权即可下载该区可读的已发布文件（不是新增文件级 ACL）；不把公开 API 的 bearer 变成可替代控制台 Cookie 的范围。沿用当前单机自托管和同源认证边界。
- **上限与资源**：32 MiB 是文件大小上限，不是内存/带宽/QoS 全局保证；0 字节允许。已截断预览的 128 KiB 限制保持不变，下载不受此显示截断影响。
- **未验证**：不是对真实 32 MiB 边界、全部浏览器/代理、所有磁盘错误、并发内容变化或恶意附件的完整安全认证；给定验收覆盖普通长报告、Unicode/CRLF 文本、单行脏编辑、二进制、注入网络失败、桌面/手机与四个 axe 状态。

## 7. 复现与证据

- `pnpm test:workspace-download`：5 项隔离 HTTP/SQLite 测试，不调用付费模型；覆盖下载路由、文件路径/大小限制、完整字节与附件响应头、鉴权租户与状态只读边界。纳入 `pnpm verify`，最终 5/5 通过。
- 真实 Chrome 159 的最终观测：**22/22 checks**、`browserErrors=[]`、5 次下载 200；366,443 B 长报告、62 B Unicode 文件（保留 CRLF 和 `<证据>` 字面）、38,850 B 二进制各与源 SHA-256 相同；手机 390×844 无外层横向溢出、操作 44 px，4 个 axe 状态没有自动违规但 incomplete 不当通过。
- [脱敏 live JSON](../evidence/v4.23.0-files-download-live.json)、[ADR-0047](../decisions/0047-workspace-file-download.md)与[验收报告](../verification/acceptance-report.md)。其他原始夹具截图含临时文件名/编辑状态，只本地保留，不混入仓库计数。
