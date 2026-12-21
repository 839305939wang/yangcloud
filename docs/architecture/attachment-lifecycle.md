# 图片附件生命周期：未发送释放、引用保护与孤儿清扫

> 发布于 **v4.15.0** · 返回 [文档中心](../README.md) · 相关：[文件 API 与图片输入](../reference/api-memory-and-files.md) · [安全模型](../reference/security-model.md) · [配置参考](../reference/configuration.md) · [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) · [验收报告](../verification/acceptance-report.md)

## 1. 范围与保证

上传的原图先落入宿主私有附件库，发送后的消息只带引用。v4.15 在原有「持久保存」之上补齐两条释放路径：**用户显式删除一个未被会话记录引用的上传**，以及**服务端清扫超龄且未被引用的孤儿上传**。清理只针对未发送或未被任何持久消息引用的上传，不是对已发送图片的撤回、归档或配额策略。

| 对象 | 规则 |
|---|---|
| 被 `chat_messages.content_parts` 或 `user.message` 事件引用的原图 | 永远保留；DELETE 409 `attachment_in_use`；清扫逐条跳过；归档、软删除会话的引用也计入 |
| 从未发送、未被引用的上传 | 默认创建 7 天后可由定时清扫移除；用户可以立即 DELETE；清理阈值 0 时仅关闭清扫，不关闭 DELETE |
| 浏览器待发送预览 | 对象 URL 仅在本页有效；显式移除、切换会话或页面离开时尽力释放对应附件和预览；发送期间不抢删 |
| 会话已被消费的图片与工具产物 | 原图与物化到工作区的内容是历史的一部分；本功能不删除历史消息、物化副本、卷或会话 |

这是单进程内的资源生命周期机制。精确引用检查与行删除是同步段；不是跨进程锁、分布式垃圾回收、配额或备份。

## 2. 存储、引用与删除顺序

- 附件元数据行在 `attachments`（`id=file_…`、`workspace_id`、文件名、MIME、字节数、尺寸、`sha256`、`created_at`），原图在宿主 `data/attachments/<workspace_id>/<id>.bin`。API 与聊天使用 `file` 引用；不是把 base64 原图写入每条消息。
- `deleteAttachment(workspaceId,id)` 先在该工作区找到行，再逐条检查该工作区的两类持久引用：聊天记录 `content_parts` 与 `events.type='user.message'` 的 payload。必须解析到合法的 `type=image` 块、`source.type=file` 且 `file_id` 完全相同；文本中出现名字或 id、损坏 JSON、非图片块不算引用。SQL LIKE 只是缩小候选，不能单独作为保护证据。
- 未发现引用则先提交元数据 DELETE，再 unlink 文件。删除后 GET 元数据/内容、再次 DELETE 都 404；另一个工作区同样 404，不会透露该 id 是否存在。unlink 的 ENOENT 可接受；其它文件系统错误只写告警，行不会恢复，可能留下没有索引且不再可被正常 API 读取的字节。规模很小、没有孤儿 blob 扫描或事务回滚。
- 引用始终保留的场景：已发送、已入队处理、归档或软删除的会话记录。它们不是「过期即删」。只删除附件从不修改消息引用，因此不存在本功能造成的悬空引用。

## 3. API 与错误

`DELETE /api/v1/cloud/files/:id`，与既有上传/内容接口同属当前工作区认证范围。API Key/Cookie 的会话认证与工作区权限沿用现状，不新增成员级权限。

| 结果 | HTTP | 响应 |
|---|---:|---|
| 未发送且未被引用的既有附件已移除 | 200 | `{id,deleted:true}`；视频等非图片上传并不存在，受控 MIME 仍为 PNG/JPEG/WebP/GIF |
| 已被持久消息或事件引用的图片 | 409 | 统一错误信封，`type=conflict_error`，`code=attachment_in_use`，不删除元数据或字节 |
| 未知、已删除、跨工作区 | 404 | `type=not_found_error`，`code=attachment_not_found`；不区分原因 |
| 未登录/无效会话 | 401 | 沿用认证错误，不执行删除 |

DELETE 不需要先取消发送，也不允许删除已经发送的图片。上传完成后的原图仍只读；此接口没有列出全部附件、批量删除或恢复端点。

## 4. 控制台行为与竞态

共享会话 Controller 在以下位置调用 `discardUploaded(fileId)`：显式点移除已就绪附件时；切换会话或卸载 Controller 时对仍持有 `fileId` 的待发送项；非 BFCache 的页面 `pagehide`。使用同源 `fetch(..., {method:'DELETE', credentials:'include', keepalive:true})`，并释放浏览器 blob URL。服务端引用检查决定实际是否能删；发送中的请求可能已持引用，或尚在发送，故 `sendingRef.current` 时仅本地丢弃不主动删，由发送结果或后续清扫决定。

- 上传与移除并行：移除先记入 `removedImageIdsRef`，并撤销预览。若 POST 上传随后才完成，uploadImage 观察到该项已移除则立即丢弃新附件并退出，不把它重新放回 Composer。未拿到 `fileId` 就失败/丢失响应的上传只能由 7 天清扫回收。
- BFCache：`pagehide.persisted=true` 时保留状态与对象 URL；恢复后用户仍可移除/发送；如果缓存最终被淘汰且没有恢复事件，未送达释放的服务端上传由 TTL 清扫。跳过 BFCache 生存的页面不是取消上传的同步保证。
- `keepalive` 是尽力释放，不是持久化离线队列或成功确认。服务端 409/404 不重试；仍被引用或已经删除都保持可解释。纯文字本地草稿不包含图片，预览也不被持久化到本地草稿。
- 窄屏下移除按钮 44×44px、添加与发送按钮最小高度 44px；仅视觉与触控调整，不改变附件限制（单张 7.5 MiB 文件、每条消息最多 60 张/32 MiB、静态 PNG/JPEG/WebP/GIF）。

## 5. 孤儿清扫与环境变量

`server/src/index.ts` 在启动初始化后同步执行一次 `sweepOrphanAttachments()`，随后由 `unref` 的定时器按 `attachmentSweepIntervalMs()` 周期执行；关闭服务时清除定时器。`sweepOrphanAttachments(now)` 按 `created_at` 升序选出早于 `now-TTL` 的行，逐行重新检查引用并移除；只有删除成功或引用的行才计数，失败只告警继续其它行。仅当删除或失败大于零时记一条不含文件名/正文的计数日志。

| 环境变量 | 默认 | 有效值/钳制 |
|---|---|---|
| `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS` | 604800000（7 天） | 缺省/空/非数/负数回退默认；显式 `0` 关闭清扫；正数钳制 1000–7776000000 ms（1 秒–90 天） |
| `YANGCLOUD_ATTACHMENT_SWEEP_MS` | 3600000（1 小时） | 缺省/空/非数/≤0 回退默认；正数钳制 250–86400000 ms（250 ms–24 小时） |

阈值与扫描间隔每轮读取，无 schema 迁移。仅扫描已有 `attachments` 行；过期未被引用者一项一项同步删除，不批量 SQL 删全表、无单轮显式上限/分片；大量积压会延长该次事件循环占用。异常按行计入 failed 并记日志，下轮重试仍存在的行。配置 0 时启动清扫和定时器均无删除候选。

## 6. multipart 文件名

上传路由 `decodeMultipartFilename` 处理 Busboy 暴露的 legacy latin1 字节：只有字符串全在 latin1 范围、按 UTF-8 解码不含 U+FFFD 且重新编码完全等字节时替换为解码值；ASCII 或已含非 latin1 Unicode 的名称不变。因此中文文件名在返回元数据、download 头的 `filename*` 和物化路径中保留，未验证的非法字节不强行转换。

## 7. 验证、证据和限制

- 自动：`tests/attachment-lifecycle.test.ts` 4/4，隔离真实 server + HTTP + SQLite + 真实 PNG，临时数据与关闭 TTL 自动扫描；没有付费模型请求。逐项覆盖权限/跨租户、原始字节与删除、四类受保护引用与诱饵文本、阈值边界/0 关闭、清扫/保留/重扫效果。完整 `pnpm verify` 检查 195 项测试、142 模块架构与 Vite 构建。
- 真实 Chrome `1440×900` / `390×844`：临时服务端口/数据与真实文件选择器，**24/24** 检查，归档脱敏 [live JSON](../evidence/v4.15.0-attachment-lifecycle-live.json) 与六张 PNG（见[图库](../verification/evidence-gallery.md)）。上传两张中文名图、验证预览为 blob/自然尺寸与元数据/字节、移除首张时数据库行与文件立即消失且第二张仍可读、切换侧栏释放剩余项、页面硬导航检查 `pagehide.persisted=false` 与 keepalive 释放；移动端不溢出，确认与操作按钮触控修复。
- 3 个 axe 状态 `violations:[]`，color-contrast incomplete 为 3/3/2 个节点，未人工判定、不当通过；axe 不等于全读屏认证。结果仅此 Chrome 两视口与隔离实例。
- 不含：已发送图片撤回/过期、附件版本历史、回收站、磁盘用量配额、后台压缩、审计下载、管理员跨租户清理、对象存储、多节点同步或删除原子性；unlink 失败的遗留文件需人工排查，不在自动清理路径内。
