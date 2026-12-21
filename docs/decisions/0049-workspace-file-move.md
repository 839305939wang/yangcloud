# ADR-0049：工作区文件重命名/移动、显式覆盖与加载后的焦点恢复

- **状态**：Accepted
- **日期**：2026-12-22（Asia/Shanghai；live 证据 capturedAt 为 UTC 2026-12-21）
- **版本**：v4.25.0
- **相关**：[工作区文件移动架构](../architecture/workspace-file-move.md)、[控制台 API · 会话工作区文件](../reference/console-api.md#7-会话工作区文件与发布边界)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 背景

v4.24.0 已让用户在 Files 页上传、覆盖、编辑和删除工作区普通文件，但要在保存后整理路径，只能先下载、删除再上传，或到终端运行命令。普通用户需要一个原地重命名/移动到已有或尚不存在的子目录的入口；移动不是复制编辑，原字节、权限和旧路径消失都应与文件管理直觉一致。与此同时，v4.25 的真实键盘/焦点验收发现一个既存共享缺陷：弹窗里的主按钮在异步请求中变成 `disabled`，Vite 的 Chrome 在保持弹窗打开时把键盘焦点丢到 `document.body`；冲突返回后焦点没有回到确认按钮，上传与移动两条路径都受影响。

## 决定

1. **同一宿主镜像内移动普通文件。** 新增同源写路由 `POST /api/console/files/move`，JSON `{session_id, from, to, overwrite?}`；成功 200 返回 `{from, to, size, overwritten, session_id}`，路径为归一后的相对路径。只移动普通文件，不移动目录，不支持批量、跨会话复制、归档快照或沙箱命名卷实时改写。沿用控制台认证、当前工作区归属、路径/符号链接校验和活跃终端 409 `terminal_active`。
2. **冲突必须显式覆盖。** `overwrite` 省略或 `false` 时，已有同名普通文件返回 409 `conflict_error` / `file_exists`，源和目标字节、inode 与时间戳都不动；非布尔值 400 `invalid_overwrite`。确认后 `overwrite=true` 用一个原子 `rename` 整体替换目标，保留源的 inode 与可执行位。目录或其他特殊文件即便带覆盖也返回 409 `destination_not_file`，不递归删除。
3. **无覆盖的新位置用不覆盖的原子发布。** 缺少的父目录递归创建；先把源硬链接到无冲突的目标（`link` 遇 `EEXIST` 转 409，两个并发无覆盖移动恰一个成功），再移除旧名。移除旧名失败时尝试清理新名，不静默留下两个路径。新位置返回 `overwritten:false`。源/目标相同别名 400 `same_path`；越界、绝对宿主机路径、NUL、尾斜线等 400；源目录/根目录 400 `not_a_file`；缺失源 404 `file_not_found`。
4. **移动只是路径操作。** 不写事件、用量、消息，不改变 `sessions.updated_at`，不复制内容、不修改文本编码或权限；但它是宿主镜像写操作，与上传/保存/删除共用活跃终端守卫。终端结束后既有同步/恢复协议仍是权威边界的协调者；没有跨整个回合的全局锁、版本历史、撤销、内容合并或跨卷事务。
5. **Files 页的移动流程。** 选中文件后页头出现“移动”，弹窗预填当前路径并要求完整新路径（可只改文件名，提示相对于 `/data`、缺目录自动创建）。当前路径以 `/data/...` 显示、输入不含该前缀。若新路径已有同名文件，第一次提交保留弹窗并显示警示和危险按钮“确认替换并移动”；只有显式确认才发 `overwrite=true`。成功后清除旧选择/旧回执，重新分页加载并选中新路径，显示“已移动/已替换并移动 旧 → 新（大小）”。编辑器有未保存修改时先确认还原并打开移动框，明确不携带草稿；移动中有关闭守卫，空路径或未改路径不发请求。二进制仍只显示不可在线预览，但可移动且保留全部原始字节。
6. **在共享 Button 修复加载后焦点。** Button 仍用原生 `disabled={disabled || loading}`，不改变提交/语义；它记录加载前是否拥有焦点。loading 结束后，仅当自身曾有焦点、仍已挂载且当前没有其他元素接管（`activeElement` 为 `body` 或空）时，才把焦点还给同一个按钮。若用户已把焦点移走或有其他 autofocus 接管，不抢回；Escape/关闭弹窗的焦点归还仍由 Modal 管理。修复同时覆盖上传冲突的既有问题，不新增依赖或只给一个弹窗打补丁。

## 放弃的方案

- **用读取全文→删旧→写新复制实现**：会改变 inode/可执行位，不是原子移动，中途失败可能丢失唯一副本。宿主文件系统已有原子的 `rename`/`link` 语义。
- **默认覆盖或失败后自动加 `(1)`/超时替用户改名**：前者毁原有目标，后者产生难预测的第二份文件；409 加一次明确的危险确认更可审查。
- **移动目录/批量整个文件夹或改走终端 mv**：递归覆盖、符号链接后代和多路径事务的语义更广，超出单文件修复；终端命令仍可用于用户自己的复杂操作。
- **只在移动弹窗保持加载按钮可聚焦来规避**：上传冲突也有同一共享按钮行为，组件级修复才覆盖可复用的危险确认；改用 `aria-disabled` 会放宽原生 disabled 的防重复提交语义。

## 后果与限制

- **不是文件同步器或版本库。** 没有跨会话移动、批量、撤销/历史、配额/扫描、保留目录、覆盖前备份或并发回合协调。并发无覆盖保证一个创建者；明确覆盖的最后一个成功操作生效。路径错误可含相对路径提示，但不泄露宿主绝对路径或栈。
- **浏览器焦点修复是加载结束时的尽力恢复。** 只在原本拥有焦点且当前焦点落回 body 时恢复；不替代真实读屏、键盘完整认证或所有浏览器验证。原生 disabled 在加载期间仍使按钮暂时不可聚焦，这是有意保留的防重复提交语义。
- **自动化与实测边界。** 隔离 HTTP/SQLite 测试验证字节/权限、冲突不写盘、原子覆盖、路径/权限、符号链接和并发；真实 Chrome 的两视口与键盘 Enter 验证交互，axe `violations: []` 不等于 WCAG 认证，两个状态仍各有 1 条未人工清除的 incomplete。没有做断电、网络文件系统、跨平台或高并发压力保证。

## 验证摘要

- 最终 `pnpm verify` exit 0：严格 TypeScript 通过，自动门槛 **234 项**（v4.24 的 230 + 本功能 4 项）；终端守卫测试追加拒绝移动的断言，共享 Button 修复后的真实上传回归 36/36 通过。架构检查 **153 TS 模块 / 153 节点 / 0 本地环 / 0 分层违规**，Vite **1926 modules**，见[验收报告](../verification/acceptance-report.md)与[移动架构](../architecture/workspace-file-move.md)。
- 真实 Chrome 159.0.8154.110、1440×900 / 390×844：**32/32 checks**、7 次移动响应 `409,409,200,200,200,409,200`（3 个预期冲突）、浏览器意外错误 0。真实桌面文本、Unicode 路径、二进制、0 字节/CRLF 字节与权限由隔离测试覆盖；浏览器覆盖已有同名冲突不写盘、Unicode 重命名到新目录、二进制移动和手机成功。用真实 Enter 完成第二次冲突后的覆盖确认。
- 原有上传真实回归 **36/36** 仍通过，上传及手机冲突后的焦点从原 `BODY` 外移变为按钮内；新增/扩展的焦点断言在移动桌面两次冲突和手机冲突均通过。
- 归档本轮 **9 PNG + 2 脱敏 JSON**；原始请求体/响应头、会话 ID 与自建 QA 夹具仅按前述边界保留，正式归档不含 Cookie、密钥或生产对话。

## 证据

- [移动服务](../../server/src/workspace-move.ts) · [控制台路由](../../server/src/routes/console/files.ts) · [移动测试](../../tests/workspace-move.test.ts) · [焦点修复](../../web/src/ui/Button.tsx)
- [架构](../architecture/workspace-file-move.md) · [验收报告](../verification/acceptance-report.md) · [移动 live JSON](../evidence/v4.25.0-move-live.json) · [上传焦点回归 JSON](../evidence/v4.25.0-focus-regression.json)
- 截图：[桌面准备](../evidence/v4.25.0-move-desktop-ready.png) · [桌面冲突](../evidence/v4.25.0-move-desktop-conflict.png) · [桌面覆盖成功](../evidence/v4.25.0-move-desktop-overwritten.png) · [未保存确认](../evidence/v4.25.0-move-desktop-dirty-confirm.png) · [新目录重命名](../evidence/v4.25.0-move-desktop-renamed.png) · [桌面二进制](../evidence/v4.25.0-move-desktop-binary.png) · [手机准备](../evidence/v4.25.0-move-mobile-ready.png) · [手机冲突](../evidence/v4.25.0-move-mobile-conflict.png) · [手机成功](../evidence/v4.25.0-move-mobile-success.png)
