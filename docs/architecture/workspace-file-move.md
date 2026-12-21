# 工作区文件移动与加载焦点恢复架构

> v4.25.0 · [文档中心](../README.md) · [控制台 API](../reference/console-api.md#7-会话工作区文件与发布边界) · [ADR-0049](../decisions/0049-workspace-file-move.md) · [验收报告](../verification/acceptance-report.md)

v4.25.0 让 Files 页可把一个已保存的普通文件原地**重命名或移动到工作区内另一路径**，同时修复共享 Button 在异步加载结束后把键盘焦点丢到页面主体的缺陷。移动是宿主镜像上的路径操作，不是复制、内容编辑、模型消息或实时容器文件系统操作。

## 1. 边界与数据流

```text
已认证同源浏览器 Files 页
  │ “移动” → 弹窗已保存文件新路径 → 可选显式覆盖确认
  │ POST /api/console/files/move {session_id, from, to, overwrite?}
  ▼
Console API：登录/同源/租户 → 会话 & 活跃终端守卫 → JSON 类型校验
  │ workspace-move：规范化两端路径 → lstat → 原子 link/unlink 或 rename
  ▼
宿主镜像 data/workspaces/<session>/…，旧名消失，新名指向原 inode
  │ 返回相对路径/大小/是否覆盖 → UI 重载并选中目标
  ▼
下一次正常同步/工具或终端使用；不写事件、用量或时间戳
```

没有新表、事件、迁移、依赖、环境变量或后台 worker。只改已发布宿主镜像；下一次既有 ensure/同步/恢复仍决定它何时如何成为沙箱内容。移动不会修改文件内容，也不会把未保存的编辑器文字带入目标。

## 2. 请求与错误契约

路由是 `POST /api/console/files/move`，JSON 正文，不接受 multipart 或原始字节。`session_id`、`from`、`to` 必须是字符串；`overwrite` 可省略，显式为布尔，不接受字符串 `"true"`。会话、工作区当前归属与同源写校验沿用 Console BFF：匿名 401，未知/跨租户/软删会话为同一 404，不返回其他租户存在性。

| 检查 | 行为 |
|---|---|
| 活跃终端 | 既有 `assertWorkspaceMirrorIdle`：409 `conflict_error` / `terminal_active`，不做任何移动；终端关闭后重试 |
| 空/错误类型 | 必填缺项或非字符串 400 `invalid_request_error`；显式 `overwrite` 非布尔 400 / `invalid_overwrite` |
| 路径 | 相对 `/data` 或 `/workspace` 别名归一为相对路径；空、只含空白、NUL、尾斜线、根作为目标、绝对宿主路径、`..` 越界均 400；符号链接源或目标 400 `path_contains_symlink`，外部哨兵不受影响 |
| 源 | 必须为存在普通文件；缺失 404 `file_not_found`，根/目录/特殊文件 400 `not_a_file`，不会移动目录 |
| 同一路径 | 归一后相等（含 `/data` 与 `/workspace` 别名、`.`/`..`）400 `same_path` |
| 占名 | 已存在普通文件且未 `overwrite=true`：409 `file_exists`，两端不动；已有目录/其他非普通文件：409 `destination_not_file`，即使显式覆盖也拒绝 |
| 成功 | 200 `{from, to, size, overwritten, session_id}`；新路径的相对路径、源原字节数、是否替换了既有文件 |

`resolveWorkspacePath` 继续负责把用户路径限制到当前会话的宿主目录并拒绝符号链接；本功能没有新增绝对路径或宿主路径输入面。错误对象可含相对目标路径提示，但不包含宿主绝对路径、栈或文件内容。

## 3. 宿主原子移动与并发

`moveWorkspaceFile()`（`server/src/workspace-move.ts`）只使用 Node 内置 `fs`，无数据库事务或新依赖。它先用同一 `resolveWorkspacePath` 检查两端并用 `lstat` 验证真实类型，然后按是否覆盖走两条路径：

- **显式覆盖（`overwrite=true`）**：目标为既有普通文件时调用一次 `renameSync(source, destination)`，原子地将同一 inode 从旧名换到新名，替换旧目标；所以源字节、可执行位与 inode 保留，不是重写目标内容。若竞争导致目标成为目录或操作数变化，映射到已有 409/400；缺失源映射 404。
- **不覆盖（省略或 false）**：目标不存在时先确保父目录递归存在，再 `linkSync(source, destination)` 原子发布一个新名字；若并发者已发布目标，`EEXIST` 映射 409 `file_exists`，不替换。成功后 `unlinkSync(source)` 移除旧名；若移除失败则尝试 unlink 新名以回滚，并抛出原始错误，避免故意留下双名。目标缺失时显式 `overwrite=true` 也返回 `overwritten:false`。
- **创建与失败边界**：缺失父目录会递归创建（包括嵌套、中文/空格路径）；父级是文件或中途变为非目录是受控 400 `invalid_path`，不写文件。目录或其他特殊文件不能作为源或覆盖目标。源字节（含 NUL、CRLF）、可执行位和 0 字节文件保留；移动不调用 `updated_at`、事件或用量写入。
- **并发范围**：两个并发无覆盖移动到同一个不存在目标时，`link` 的原子排他性使恰一个成功，另一个保留源并得到 409；胜者内容完整。显式覆盖无版本号，最后成功者生效；不是多文件集合事务，也不锁整个回合。`link/unlink` 语义在当前 Linux/macOS 部署目标验证，不承诺 Windows 或网络文件系统特性。

文件操作是宿主本地磁盘语义，不是备份或版本控制：覆盖后原目标不可恢复，旧路径不再存在，没有回收站或撤销。活跃终端写时拒绝入口，但运行中的普通 Agent 回合可能稍后同步自己的镜像；没有跨管线全局互斥。

## 4. Files 页的移动体验

页头在主操作区新增描边“移动”按钮（铅笔图标；选中文件才显示，`aria-label="重命名或移动文件"`）。它打开既有共享 Modal，标题同按钮名，并显示当前会话/相对路径。表单含只读“当前文件 `/data/<from>`”、可编辑必填“新路径”输入与说明；默认值与当前路径相同，因此无改动时主按钮禁用且不发请求。空值或归一后同一路径同样不提交。

1. 输入新路径会清除上一次的冲突/错误。若目标位置已有同名普通文件，第一次提交 409 后弹窗保持打开，警示给出目标路径并说明完整替换不可恢复；主按钮变红为“确认替换并移动”。用户可改路径或取消，只有再次明确确认（鼠标或真实 Enter）才提交 `overwrite=true`。替换目标返回“已替换并移动”；不覆盖新路径返回“已移动”。
2. 成功回执显示旧路径 → 新路径与大小，清除旧下载回执，关闭弹窗；重新载入分页文件列表（空筛选则从第一页找新目标，必要时用已有搜索），并选中新路径。若是目录对象、目标特殊文件、冲突、路径非法或网络失败，不伪报成功：冲突可重试，其他错误留在弹窗 `role=alert`，源文件保留。
3. 未保存编辑时点“移动”，先出现“放弃未保存的修改？”：说明会还原编辑且移动只使用已保存文件，不把草稿内容带到新位置；确认后编辑器恢复已保存值再打开移动框。若取消保留原文件/草稿。移动进行中禁止关闭/再次提交，并有“移动进行中 / 继续等待”；对修改后未保存的新路径关闭时会确认“放弃这个新路径？”。若文件没有未保存修改，原样关闭不需要确认。
4. 二进制原样可移动：预览仍是“二进制文件不支持在线预览”的空态且无 textarea；移动成功只改变路径，不尝试文本解码或写回内容。手机布局在既有 390 px 下页头四操作（下载/保存/移动/删除）仍同屏可点，主要操作高 44 px；弹窗表单/警示/错误/回执均在视口与容器内换行，无外层横向溢出。

## 5. 共享 Button：加载结束后的焦点恢复

真实键盘验收在冲突重试后检查 `document.activeElement` 时发现：确认按钮在 `loading` 时用原生 `disabled`，Chrome 将焦点移到 `BODY`；即使按钮重新可用，它也不会自动回焦，键盘用户必须重新找到操作。该行为不是移动弹窗独有，v4.24 上传冲突也如此。

修复位于共享 `web/src/ui/Button.tsx`，不改变 `disabled={disabled || loading}` 的原生语义与所有调用点：

- 组件用本地 ref 标记加载前是否拥有焦点，并记录 loading 的离开沿；focus/blur 回调继续转给调用者。如果用户按 Tab/Escape 真正把焦点移到别处（`relatedTarget` 非空），清除标记，加载结束时不抢回。
- loading→false 后，只有“曾被聚焦、按钮仍已挂载、当前 activeElement 为空或 `document.body`”才 `focus({preventScroll:true})`。有其他控件接管或页面已卸载就不抢焦点。
- 先清焦点标记再调用 focus，避免同步 focus 事件重新设置标记，使下一次冲突还能恢复。Modal 的初始焦点、Tab 圈定、Escape 和关闭归还逻辑不变；该修复是焦点可用性改进，不代表完整读屏或 WCAG 认证。

## 6. 自动门槛与真实浏览器验收

`pnpm test:workspace-move` 为独立隔离 HTTP/SQLite/真实宿主临时目录的 4 项测试（随机端口、无效 provider key、无模型/Docker、不碰生产数据）：

1. 嵌套 Unicode/空格重命名，CRLF、NUL、高位字节与 0 字节原样，0755 可执行位保留；父目录自动创建；`/workspace`、`/data` 别名归一；列表/下载一致；不写事件或 `updated_at`。
2. 已有普通文件的 409 保原字节/inode/mtime，显式布尔 `overwrite`、非法字符串拒绝，覆盖保留源 inode 与权限；目录不能替换；无效父级/尾斜线/根/缺失源/目录源受控且不改盘。
3. 匿名 401，跨租户/未知会话隐藏为同一 404，跨源写 403；路径逃逸双向 400 且外部哨兵不变；符号链接源/目标（含覆盖）拒绝；同路径别名/ NUL/缺字段错误；无意外写入。
4. 两个并发无覆盖移动到同一不存在目标恰一 200、一 409；胜者目标字节完整、源旧名移除，败者源和字节保留。

此外 `tests/terminal.test.ts` 的活跃终端用例断言上传与移动均得到 409 `terminal_active`；既有 5 项上传测试和真实上传回归用于确认共享 Button 修复没有破坏原流程。最终 `pnpm verify` 结果：**234 项通过**、架构 **153 模块 / 153 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**；详见[验收报告](../verification/acceptance-report.md)。

真实 Chrome 159.0.8154.110 对当前已认证本机服务和本轮正式 API 建立的自写 QA 会话执行 1440×900 与 390×844：

- **32/32 checks、意外浏览器错误 0**；7 次移动响应序列 `409,409,200,200,200,409,200`，其中 3 个是预期同名冲突（网络日志也恰 3 条）。清理 200，无临时文件残留。
- 桌面：真实文本 87 B 移到已有目标先被拒绝且两端字节不变；随后明确确认成功替换，旧名消失、目标字节与源相等、编辑器只显示已保存值；第二次冲突后**真实 Enter**触发覆盖并成功。保存新目录 rename 后目标 47 B 与源 SHA-256 一致、未保存草稿没进入目标；4096 B 二进制（含 NUL）移动后逐字节相等、仍无文本编辑框。未保存确认先还原源草稿再打开移动。
- 手机 390×844：页头下载/保存/移动/删除分别 68/68/68/44 px 宽、44 px 高且不横溢；准备/冲突弹窗 x=12–378，冲突警示 366 px 弹窗内 328 px 内容换行，按钮取消 57×44 与“确认替换并移动”121×44 同屏；成功回执 332×55 在容器内换行，目标字节与源 SHA-256 一致。
- 焦点：桌面初次冲突、改路径后的第二次冲突及手机冲突后，activeElement 均为弹窗内“确认替换并移动”按钮（修复前保存的 v4.24 上传原始观测为 BODY 在弹窗外）。准备弹窗初始焦点在输入框。
- **上传回归 36/36** 仍通过；旧 `uploadConflict/mobileConflict` 的 BODY 外移观察现为按钮内；既有上传的 200/409 序列不变。
- **可访问性口径**：9 个移动 axe 状态 `violations: []`；`incomplete` 数量在桌面 ready/conflict/overwritten/dirty-confirm/renamed/binary 和手机 ready/conflict 为 1（`color-contrast`），手机 success 为 0。未人工清除的 incomplete **不当通过**，也不是完整 WCAG 或读屏认证。

## 7. 证据与限制

- [脱敏移动 live JSON](../evidence/v4.25.0-move-live.json)（32 checks、9 状态 axe、几何/字节/哈希/焦点观察，无会话 ID、Cookie、密钥或原始响应） · [脱敏上传焦点回归 JSON](../evidence/v4.25.0-focus-regression.json)（36 checks、7 状态 axe、焦点变化；不新增截图）
- 9 张 PNG 均仅显示自写 QA 夹具与产品界面：[桌面准备](../evidence/v4.25.0-move-desktop-ready.png) · [桌面冲突](../evidence/v4.25.0-move-desktop-conflict.png) · [桌面覆盖成功](../evidence/v4.25.0-move-desktop-overwritten.png) · [未保存确认](../evidence/v4.25.0-move-desktop-dirty-confirm.png) · [新目录重命名](../evidence/v4.25.0-move-desktop-renamed.png) · [桌面二进制](../evidence/v4.25.0-move-desktop-binary.png) · [手机准备](../evidence/v4.25.0-move-mobile-ready.png) · [手机冲突](../evidence/v4.25.0-move-mobile-conflict.png) · [手机成功](../evidence/v4.25.0-move-mobile-success.png)。
- 实现：[workspace-move.ts](../../server/src/workspace-move.ts) · [路由](../../server/src/routes/console/files.ts) · [Files 页](../../web/src/pages/Files.tsx) · [共享 Button](../../web/src/ui/Button.tsx) · [测试](../../tests/workspace-move.test.ts)。
- 不在范围：目录移动、批量、跨会话复制、覆盖备份/撤销/历史、回收站、配额/扫描、真实文件锁/回合互斥、网络/断电压力、所有浏览器/读屏认证。完整移动响应和未选截图留在本地，不提交公开仓库；归档只含脱敏摘要与自写夹具画面。
