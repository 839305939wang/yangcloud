# ADR-0047：工作区文件完整下载与控制台版本标识同步

- **状态**：Accepted
- **日期**：2026-12-22（Asia/Shanghai；live 证据 capturedAt 为 UTC 2026-12-21）
- **版本**：v4.23.0
- **相关**：[工作区文件下载架构](../architecture/workspace-file-download.md)、[控制台 API · 会话工作区文件](../reference/console-api.md#7-会话工作区文件与发布边界)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 背景

控制台文件页的只读预览只读前 128 KiB，长文本明确显示截断提示，二进制文件则不提供在线预览。对于完整日志、导出包或原始二进制，用户只能看到一部分；编辑区的保存与删除不是获取原文件的合适途径。本轮在不改变宿主镜像权威边界、沙箱和模型计费的前提下，给已有文件页补一个直接下载已保存完整文件的入口。真实浏览器走查同时发现两个应一起修的质量问题：文件页若干只读元数据文字、二进制空态标题和手机操作按钮存在 axe 自动违规或触控目标偏小；侧栏/登录页的版本徽标仍是手写的 v4.22，与 package/server 的 4.23.0 不同。

## 决定

1. 新增认证只读 `GET /api/console/files/download?session_id=…&path=…`，沿用当前登录身份与工作区、会话归属和路径约束，从该会话已发布的宿主工作区镜像流式发送一个普通文件。默认限 32 MiB；0 字节可下载，超限 413 `file_too_large`。响应为 `application/octet-stream`、`Content-Disposition: attachment`（ASCII fallback 加 RFC 5987 UTF-8 文件名）、`X-Content-Type-Options: nosniff`、`Cache-Control: private, no-store`，以及单个完整响应的 Content-Length。文件名仅作为附件头转义，不改变实际相对路径。
2. 下载不渲染、不编辑，也不引入 ZIP、批量、断点续传、压缩、恶意软件扫描或长期下载记录。只读预览和保存接口保持既有截断/写入语义。文件名与字节必须在普通文本文件与二进制文件上均可用；错误走统一的 YangCloud 错误信封（`{type:"error", error:{type,message,code?}}`）并保留可重试反馈。
3. 控制台 Files 页用共享自绘图标按钮“下载”（Saving 时禁用），下载成功用页内 `role=status` 回执显示文件名与大小；失败使用已有就地错误区。下载的目标是**已保存**版本：编辑区未保存修改不入请求，按钮说明下载已保存版本不含未保存改动，下载后不清理脏状态。只读提示、二进制说明和下载按钮采用可读对比度与正确标题层级；≤760 px 操作目标至少 44 px。
4. 版本标识改为构建时单源：Vite 从 `package.json` 的 version 注入 `__APP_VERSION__`，`web/src/version.ts` 生成 `CONSOLE_VERSION` 给侧栏与登录页使用，避免再次手写漂移。它不改变 API 或运行行为。

## 放弃的方案

- **继续靠文本预览让用户复制**：预览明确有界，且二进制、长文件、换行/Unicode 原字节无法保证；不是完整文件。
- **复用会话导出接口下载工作区**：导出是事件记录快照，不是文件字节或备份；不能替代文件下载。
- **动态 ZIP 打包或只给编辑区“导出”**：会引入归档范围、内存与大包、并发文件集合语义；本轮单个文件已满足明确缺口。
- **为了让写入立刻可见而直接读沙箱实时卷**：绕过宿主镜像权威与轮末同步协议，终端活跃时尤其危险；本功能只读发布镜像。
- **Base64 塞 JSON 下载**：放大内存与响应大小，丢原字节/文件名；直接流式附件更简单。
- **继续在每个页面手写版本号**：已经从 v4.22 漂移；构建从 package 注入可消除一个错误源。

## 后果与限制

- **单文件、单向、无状态**：不写事件、用量、会话更新时间或工作区；不调用模型，不启动/回收沙箱。没有下载次数配额、下载历史、压缩包、范围续传、取消 UI 或批处理。
- **镜像不是实时沙箱**：轮末才发布回宿主；下载可见的是当前已保存宿主镜像。归档会话仍可读镜像；软删/跨租户/未知按 404。只有活跃终端会以 409 `conflict_error`（code `terminal_active`）拒绝，没有为新下载冻结快照或获取 turn 锁；并发保存/同步可能改变文件，Content-Length 来自开始时的 stat。32 MiB 上限避免大文件占满单进程流资源，但不是全局带宽隔离。
- **安全范围**：沿用 Cookie 鉴权、同源写门/读取边界、租户和只读路径防穿越/符号链接校验；按附件下发避免同源内联执行。Content-Disposition 文件名是编码不是访问控制；不提供病毒扫描，不应把不可信文件当安全已验证。
- **可访问性修复是自动门槛加人工看图**：四个状态 axe `violations: []`（各 38 passes、1 incomplete）；incomplete 未人工判定、**不当通过，也不是完整 WCAG/读屏认证**。
- **验收有限**：一个运行中自托管服务的真实浏览器夹具（普通长报告、Unicode/CRLF 文本、单行脏编辑、二进制、注入网络失败）与隔离自动测试；没有覆盖所有浏览器、真实大型 32 MiB 边界、所有代理或真实恶意附件。样例为临时验收夹具，不表示生产原有文件被修改或清理。

## 验证摘要

- `pnpm verify` exit 0：严格 TypeScript、**225 项通过**（v4.22 的 220 + `tests/workspace-download.test.ts` 5 项），**151 TS/TSX 模块 / 151 节点 / 0 本地环 / 0 分层违规**，Vite **1926 modules**。
- 真实 Chrome 159.0.8154.110：1440×900 / 390×844，**22/22 checks**、浏览器错误 0、5 次真实下载响应全部 200。366,443 B 长报告、62 B Unicode 文件、38,850 B 二进制各自 SHA-256 与源文件一致；Unicode 文件名、CRLF 与 `<证据>` 字面保留。未保存编辑不进入下载，注入网络失败可出现错误并重试。
- 归档 **3 PNG + 1 份脱敏 JSON**：桌面长报告、桌面 Unicode、手机长报告；原始含验收夹具的其余截图/响应仅本地保留。4 个 axe 状态（长报告桌面、网络错误桌面、二进制桌面、手机长报告）violations 为空；incomplete 1 规则/状态不当通过。

## 证据

- [自动测试](../../tests/workspace-download.test.ts) 与 [下载实现](../../server/src/workspace-download.ts)
- [验收报告](../verification/acceptance-report.md)、[测试策略](../verification/test-strategy.md)、[证据图库](../verification/evidence-gallery.md)
- [脱敏 live JSON](../evidence/v4.23.0-files-download-live.json)、[桌面长报告](../evidence/v4.23.0-files-desktop-long-report.png)、[桌面 Unicode 下载](../evidence/v4.23.0-files-desktop-unicode-download.png)、[手机长报告](../evidence/v4.23.0-files-mobile-long-report.png)
