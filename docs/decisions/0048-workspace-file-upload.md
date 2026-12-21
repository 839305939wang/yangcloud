# ADR-0048：工作区文件上传、显式覆盖与未保存编辑守卫

- **状态**：Accepted
- **日期**：2026-12-22（Asia/Shanghai；live 证据 capturedAt 为 UTC 2026-12-21）
- **版本**：v4.24.0
- **相关**：[工作区文件上传架构](../architecture/workspace-file-upload.md)、[控制台 API · 会话工作区文件](../reference/console-api.md#7-会话工作区文件与发布边界)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 背景

v4.23.0 让控制台能下载已保存完整文件，但把本地文本、数据或二进制放进会话工作区仍依赖 Agent 工具或终端。命令行对普通用户不是上传入口，直接粘贴到文本编辑器也不适合二进制或大文件。本轮为现有 Files 页补一个同源上传入口：字节进入当前会话的宿主镜像，随后仍由 Agent 的 Read/工具或终端读取，而不是自动加入对话图片附件，也不会自动发送消息或运行命令。

## 决定

1. 新增认证同源 `PUT /api/console/files/upload?session_id=…&path=…[&overwrite=true|false]`，正文是原始 `application/octet-stream` 字节。单文件上限与下载共用 **32 MiB**，允许 0 字节；成功后返回 `{path,size,overwritten,session_id}`（HTTP 200）。它是宿主镜像中的普通文件写入，不新增表、事件类型、依赖、环境变量或后台 worker。
2. 路径只指向当前会话工作区的一个普通文件。空路径、根目录、尾斜线、NUL、绝对/`..` 越界和符号链接均拒绝；缺目录会递归建立。目标已有普通文件时必须显式 `overwrite=true`，否则 409 `conflict_error` / `file_exists`，原字节、权限与时间戳保持不变。覆盖保留既有可执行权限位；0 字节是合法的新内容。活跃终端返回 409 `terminal_active`，与文件保存、删除共用镜像写入守卫。
3. 服务端在写入任何文件前完成会话、参数、终端、媒体类型与正文校验，再把完整内容写入同目录的隐藏临时文件，以原子发布取代半写文件。缓冲原始正文同样受 32 MiB 上限约束且发生在工作区写入之前。覆盖用 `rename` 替换；新建用硬链接原子发布，避免覆盖并发创建者。临时文件名不会出现在文件列表。失败清理临时文件，超限、错误媒体类型或无效路径不产生工作区写入。
4. 控制台 Files 页提供暖白/墨绿文件选择区（内部是真实可聚焦的原生 file input，系统文件选择由浏览器打开）、可编辑目标目录、解析后的 `/data` 目标预览、上传/覆盖状态反馈与内联错误。>32 MiB 在浏览器先拒绝且不发请求；409 保留表单、不写盘，用户确认后才重新请求覆盖。编辑器有未保存修改时先确认还原这些编辑，内容不上传也不混入本地文件；上传期间有关闭守卫。成功后显示 `role=status` 回执并选中新文件。

## 放弃的方案

- **直接写沙箱实时卷或绕过终端守卫**：会与终端或运行中的同步竞争，绕过宿主镜像权威；上传只写已发布的宿主镜像。
- **静默覆盖同名文件或无确认地自动改名**：前者丢原数据，后者产生用户难预测的第二份文件；409 加明确覆盖确认更清楚。
- **让上传自动成为会话图片附件或自动发给 Agent**：消息附件有独立的图片类型/预算/引用生命周期，普通工作区文件是不同资源；自动发送还产生费用并无法撤销。继续用显式消息附件入口处理图片。
- **multipart 表单、Base64 JSON 或整目录归档**：前者增加协议/依赖与解析分支，Base64 放大内存；本轮单个文件的原始字节、一个大小上限和无新依赖已足够。
- **覆盖前读入内存后 `writeFile` 直接截断重写**：失败或并发读取可观察半文件；隐藏临时文件加原子发布明确完成点。

## 后果与限制

- **宿主镜像写入，不是实时沙箱同步**：下一次正常 ensure/同步沿用既有工作区权威协议。活跃终端可能改文件，故拒绝上传；没有跨进程全文件锁、冲突合并、版本历史或撤销。并发覆盖最后一个成功写入者生效；并发新建保证一个成功。
- **单文件，不含文件夹/多选/ZIP/断点续传**：无配额/总计用量、格式白名单、文本解码、病毒扫描、版本或上传历史。二进制只按原字节保存，不会被执行或自动解析；32 MiB 是单请求正文限制，不是全局并发内存或带宽保证（该路由会缓冲一个受上限约束的请求正文）。
- **权限沿用控制台会话**：认证、当前工作区、会话归属与同源写门不变；不是新增文件级 ACL 或公开 Cloud 写接口。服务端临时名隐藏不代替路径校验。错误对象可含工作区相对路径提示，但不泄露宿主绝对路径或栈。
- **验收边界**：隔离 HTTP/SQLite 测试覆盖上限、字节往返、权限、并发、冲突、路径/鉴权；真实 Chrome 两视口覆盖桌面/手机选择、覆盖、0 字节、Unicode、二进制、超限、未保存确认与失败反馈。7 个状态没有 axe 自动违规，但 6 个仍有 incomplete，未人工判定、**不当通过，也不是完整 WCAG/读屏认证**。不代表所有浏览器、32 MiB 真实浏览上传吞吐或恶意文件安全认证。

## 验证摘要

- `pnpm verify` exit 0：严格 TypeScript、**230 项通过**（v4.23 的 225 + `tests/workspace-upload.test.ts` 5 项）、**152 TS/TSX 模块 / 152 节点 / 0 本地环 / 0 分层违规**，Vite **1926 modules**。
- 真实 Chrome 159.0.8154.110：1440×900 / 390×844，**36/36 checks**、8 次上传响应状态为 200→409→200→200→200→200→409→200，浏览器错误 0（两条预期 409 网络日志已单独计数），清理 200。真实文件字节、SHA-256、Unicode 名称、0 字节与覆盖结果与宿主一致；超限请求未发送。
- 归档 **7 PNG + 1 份脱敏 JSON**。原始请求体、会话 ID 与未入选截图仅本地保留；归档只含本轮自写验收夹具及计数，不含生产对话、Cookie 或密钥。

## 证据

- [服务端实现](../../server/src/workspace-upload.ts)、[路由](../../server/src/routes/console/files.ts)、[自动测试](../../tests/workspace-upload.test.ts)
- [验收报告](../verification/acceptance-report.md)、[测试策略](../verification/test-strategy.md)、[证据图库](../verification/evidence-gallery.md)、[脱敏 live JSON](../evidence/v4.24.0-files-upload-live.json)
- 截图：[桌面选择文件](../evidence/v4.24.0-files-desktop-upload-ready.png)、[未保存确认](../evidence/v4.24.0-files-desktop-dirty-confirm.png)、[冲突](../evidence/v4.24.0-files-desktop-upload-conflict.png)、[成功覆盖](../evidence/v4.24.0-files-desktop-uploaded.png)、[二进制](../evidence/v4.24.0-files-desktop-uploaded-binary.png)、[手机冲突](../evidence/v4.24.0-files-mobile-upload-conflict.png)、[手机成功](../evidence/v4.24.0-files-mobile-uploaded.png)
