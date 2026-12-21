# ADR-0054：工作区完整 ZIP 归档下载

- 状态：Accepted
- 日期：2026-12-22
- 版本：v4.30.0
- 相关：[归档架构](../architecture/workspace-archive.md)、[验收报告](../verification/acceptance-report.md)、[证据摘要](../evidence/v4.30.0-archive-live.json)

## 背景

Files 已支持下载单个文件（v4.23，≤32 MiB）、上传、移动、乐观并发和有限恢复点，但交付整个工作区时仍要逐文件点击。用户需要一个不丢目录结构、不要求沙箱/模型运行、能在浏览器一次取得的可携归档。工作区可能很大、文件名含 Unicode、含二进制或运行时变化；打包必须有硬上界、不可把未完成或被改写的半成品冒充成功。

## 决定

1. 新增只读同会话端点 `GET /api/console/files/archive?session_id=…`。沿用现有登录/同权 API Key、租户归属与活跃终端互斥（终端占用返回 409 `terminal_active`）；不要求空闲回合，不调模型，不创建事件、计量或文件，不改宿主镜像。归档源是已保存的宿主投影，不是实时沙箱卷或未保存草稿。
2. 响应前由 `scanWorkspaceArchive` 对全部可见工作区做一次有界扫描，**2000 个条目（文件与显式目录合计）**与 **64 MiB 普通文件原始数据**为含边界上限。为空（包括只剩被忽略条目/符号链接）返回 409 `workspace_archive_empty`；超限返回 413 `workspace_archive_too_large`，绝不截断或返回部分 ZIP。只有目录的工作区仍可得到零字节文件的合法 ZIP。
3. 归档沿用 `isWorkspaceMirrorEntryIgnored` 的可见性，忽略 `.git`、`node_modules`、缓存等内部/依赖目录及上传临时文件；普通隐藏文件仍可见，`.yangcloud/` 附件属于工作区内容。跳过符号链接和特殊文件，不跟随到工作区外，目录按 dev/ino 去重防环。含反斜杠或 UTF-8 名称超过 ZIP 限制的路径不静默重命名，返回 400 `workspace_archive_invalid_name`；不可读返回 500 `workspace_archive_unreadable`。
4. 用既有 `yazl` 流式打包，保留相对路径、目录、Unix mode 与 mtime，文本/二进制/零字节均按原字节压缩。每个文件在真正打开读取前复核路径与前次扫描的 dev/ino、大小、isFile、mtime/ctime；不一致用 `O_NOFOLLOW` 拒绝并销毁流，不返回重新扫描的混合结果。错误发生在响应头之后时直接断开连接，浏览器不得把失败当完整下载；用户重新点击会重新扫描。
5. 成功响应声明 `application/zip`、attachment Content-Disposition（清理后的会话标题截断最多 60 码点 + `--` + 会话 id 后六位 `.zip`，含 Unicode 编码）、`Cache-Control: private, no-store`、`X-Content-Type-Options: nosniff`，以及 `X-YangCloud-Archive-Files/Directories/Bytes/Max-Entries/Max-Bytes` 供 UI 展示；不提供 Range、断点续传、保存到云端、密码加密或后台异步任务。
6. Files 页增加『打包下载』动作，经现有带 Cookie 的下载函数取回单个 Blob。进行中显示旋转、`aria-busy`，禁用会改变工作区/会话的其它控件并锁住编辑器与文件树，但保留可见未保存草稿；成功回执以 `role=status` 给出文件名、大小、文件/目录数；API 错误用完整可聚焦 `role=alert` 反馈并保留草稿和原视图。归档期间禁用的可滚动文件树获得可聚焦 `role=group` 与 `aria-busy`，保证键盘能滚动且不触发 `scrollable-region-focusable`。
7. 自动化合同覆盖与真实浏览器走查分开记录：新增隔离 HTTP 测试验证往返、可见性/模式/二进制、边界、拒绝与中途变更；真实 Chrome 走查两视口、下载字节对比、受控错误渲染、重复下载与可达性。axe 的 incomplete 保留为未清事项，不作 WCAG 认证；超限错误 UI 由网络层注入受控 413 验证，不是实际生成 64 MiB+ 文件。

## 放弃的方案

- **无上限实时 `/data` 直读或递归 tar**：可能无限耗时/占内存、跟随链接或把写入中的混合内容装进归档；也难在响应前给出可靠数量与错误。
- **先写临时 ZIP 到磁盘再下载**：双倍占用、持久半成品与清理问题；流式有界计划加逐文件复核更简单，失败断开即可。
- **重命名坏路径、自动跳过超限项目**：会悄悄改变或丢失内容。宁可整次明确拒绝，让用户清理/逐个下载。
- **新增压缩任务、后台队列、续传或加密**：超出当前本地使用场景，会引入生命周期、通知与密钥管理；本轮保持同步只读下载。

## 代价与限制

归档是扫描时点的尽力一致快照：只在每个文件打开读取前复核，不冻结整个工作区，不保证跨文件原子性；外部修改、追加或删除仍可能使下载失败。扫描本身逐目录读取元数据，不读取文件内容，超大但全零的低配稀疏文件仍按逻辑大小计入 64 MiB。忽略规则意味着某些已存在文件不在 ZIP。没有归档历史、服务端保存、断点续传、密码保护、恶意软件扫描或额外配额治理；用户仍能逐文件下载超过整包限制的内容。

## 验证

`tests/workspace-archive.test.ts` 5 项隔离 HTTP 测试通过：Unicode/CRLF/全 256 字节二进制/零字节/可执行 mode/空目录与忽略语义；空目录与全被忽略；2000 接收与 2001 拒绝、64 MiB+1 字节拒绝且无 ZIP；反斜杠路径/匿名/外租户/缺参数；扫描后源文件变化时流失败并重新扫描可成功。最终 `pnpm verify` exit 0：**263 项通过**、**158 TS 模块 / 158 节点 / 0 环 / 0 违规**、Vite **1926 modules**；构建资产 CSS `index-DQn2dOzo.css` 267.44 kB / gzip 52.40、JS `index-C-Ngxcph.js` 995.02 kB / gzip 296.77、懒加载终端 JS `TerminalPanel-D7GD38N4.js` 344.46/88.82、CSS `TerminalPanel-6GBZ9nXN.css` 5.24/1.92；只余既有大 chunk 警告。真实 Chrome 159.0.8154.110 于 1440×900 和 390×844 对既有自建 QA 会话与真实宿主文件完成 **21/21 checks**：5 次 GET（2 次网络层注入 413、3 次真实下载）、3 个 15641 B 且 SHA-256 全同的 ZIP、28 条目（17 文件+11 目录）逐项名称/mode/字节等于宿主、保存的脏稿不进入 ZIP。最终 axe 9 个状态自动违规均空；5 个桌面状态各有 1 条未清的 color-contrast incomplete，手机 4 个状态无 incomplete，不当通过。归档 **7 PNG + 1 脱敏 JSON**；真实 QA 发现并修复归档加载时禁用可滚动文件树导致 `scrollable-region-focusable` 的回归。详见[验收报告](../verification/acceptance-report.md)、[证据图册](../verification/evidence-gallery.md)与[自动测试策略](../verification/test-strategy.md)。