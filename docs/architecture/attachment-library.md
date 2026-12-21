# 图片附件库与受保护清理架构（v4.32.0）

本页描述 v4.32.0 工作区原始图片库的用户可见行为、只读引用投影、受保护删除和验证范围。基础上传/保留、原件格式与多模态提交历史仍见 [附件生命周期](attachment-lifecycle.md)；本页的‘原件’指上传后 `data/attachments/<workspace_id>/<id>.bin`，不是会话 Composer 里的未发送草稿，也不是工作区中已抽取的 `.yangcloud/attachments` 副本。

## 入口与数据所有权

控制台 `/attachments` 位于资源分组，排在文件之后；前端 `web/src/pages/Attachments.tsx` 经同一认证 Console BFF 读取。表仍是既有 `attachments`，由 `workspace_id` 范围隔离；它有文件名、MIME、大小、宽高、SHA-256、创建时间与存储键，不保存新的引用关联表。

- `server/src/attachment-library.ts`：`listWorkspaceAttachments(workspaceId,{page,pageSize,state,q})` 纯读投影。`ATTACHMENT_LIBRARY_DEFAULT_PAGE_SIZE=12`、`ATTACHMENT_LIBRARY_MAX_PAGE_SIZE=48`、`ATTACHMENT_LIBRARY_MAX_QUERY_CHARS=120`、`ATTACHMENT_LIBRARY_REFERENCE_PREVIEW=3`。
- `server/src/routes/console/attachments.ts`：在控制台认证之后注册 `GET /api/console/attachments` 与 `DELETE /api/console/attachments/:id`。
- `server/src/attachments.ts`：新增导出的 `attachmentReferenceIndex(workspaceId)` 及引用会话类型；已引用检查和后台 TTL 清扫规则继续复用持久引用语义。
- `web/src/api.ts` 的现有 `consoleApi` 直接调用；新路由 `web/src/routes.tsx`、面包屑与资源导航 `web/src/layout/navigation.tsx`、样式在 `web/src/styles.css` 的 `attachments-*` 区块。

## 引用投影规则

`attachmentReferenceIndex` 只读取当前 `workspace_id` 的会话。它先以 `LIKE '%file_id%'` 对持久 `chat_messages.content_parts` 与 `events.type='user.message'` 的 payload 做窄化，再完整 JSON 解析；仅识别 `type:'image'`、`source.type:'file'` 的字符串 `source.file_id`。按会话合并，同一会话多次出现只算一个引用。会话标题与状态从 SQLite 当前记录投影：`deleted_at` 存在为 `deleted`，否则 `archived_at` 为 `archived`，否则 `active`；排序活动→归档→删除，界面最多展示前三个，`references_truncated` 说明是否还有更多。

持久引用按生产者保存的不变 ID 计数；已归档/软删除仍保留引用，不会因其不可见就当作可清理。仅在正文原始文本、文件名或畸形 JSON 里出现文件 ID 不构成引用；畸形历史不参与显示，由删除保护重新校验。`attachmentIsReferenced` 继续用于写保护；页面用它同样的块规则解释 protected 状态。

`summary` 是整个当前工作区（不是搜索或筛选结果）的 `{total,referenced,unreferenced,total_bytes}`；`state` 与 `q` 仅限制返回的 `data`，`pagination.total` 是筛选后条数。默认中文环境文件名 `toLocaleLowerCase` 后做子串匹配，不改写、不解释通配符和正则元字符；`searchTerm` 最多120字符并 trim，不分词。排序 `created_at DESC,rowid DESC` 使并发同时间也稳定。没有跨租户查询的后门，也不返回 `storage_key` 或其它工作区信息。

## 列表 API

`GET /api/console/attachments?state=all&q=PNG&page=1&page_size=12`

- 需要控制台登录（HttpOnly Cookie）或正常 API Key；不改变公开 Cloud API。响应 `200 application/json`，No-store 沿用全局 API 头。
- `state` 缺省 `all`，仅允许 `all|referenced|unreferenced`，否则 400 `invalid_attachment_state`；`q` 是可选字面搜索，超过上限 400；共享 `consolePaging` 校验页码正整数与页大小≤48。
- 每项包含 `id,filename,mime_type,size_bytes,width,height,sha256,created_at,content_url,state,reference_count,references[{session_id,title,state}],references_truncated`。`content_url` 是既有 `/api/v1/cloud/files/<id>/content`；前端不为列表另建图片缓存或代理副本。
- 列表不依赖沙箱/终端/模型服务，不修改文件、附件表、会话、事件、usage。它不是搜索整个上传内容/OCR/标签/会话文字；不列别的 workspace；不提供写入原件或修改会话的入口。

## 删除边界与失败路径

控制台单删沿用 `deleteAttachment(workspaceId,id)` 并保持原公开 API 的语义：

|情况|响应|cells/存储|
|---|---|---|
|当前工作区中未引用、存在|200 `{id,deleted:true}`|先删除符合 workspace 的 attachments 行，再 best-effort unlink 原文件；成功后列表和汇总重读。|
|当前工作区中仍被至少一个持久引用块使用|409 `conflict_error` / `attachment_in_use`，中文说明已被会话记录引用，不能删除|原文件和记录不动；前端刷新后标记使用中。|
|不存在、已删除、其它工作区 ID|404 `not_found_error` / `attachment_not_found`|不泄漏其它租户是否存在。|
|匿名/跨源写|沿用认证401/同源403 `permission_error cross_origin_forbidden`|不能调用删除。|

同一 Node 进程的检查与记录删除是同步步骤，正常上传引用竞态在前一个请求完成前不会插入。删除后 blob 清理失败仅留下无索引孤儿（有日志、可用有界孤儿清扫），而不会产生有行无内容的已引用图片。本功能无新的后台任务、ENV、表迁移、跨进程锁、软删除/撤销、批删/清空或彻底擦除保证；旧历史工作区中已经抽取的原图副本不会被级联清除。对未发送的本地上传预览，删除原图后 Composer 的旧预览可能失效，刷新/重发需重新选择；成功删除不修改保存的消息文本。

## 界面与无障碍

标题「图片附件 / WORKSPACE IMAGES」与三张汇总卡（全部原始图片、使用中、可清理），说明只读缩略图不会自动改会话内容。搜索框提示可按文件名如封面/.png 搜索，状态自绘 Select 过滤三种状态；无结果可清除过滤，初始无任何图则引导 New Session。

卡片固定比例缩略图 `<img loading=lazy>` 显示原始图片（onError 有降级，不列出坏图也不假造缩略图）；以目标 `_blank` + `rel=noreferrer` 打开原图。正文显示文件名、使用中绿 Pill 或可清理琥珀 Pill、格式/宽高/大小、相对时间（`time` 有绝对时间 title）和 SHA 前缀（完整 SHA title）；引用文本最多三条，活动/归档引用是到会话的 Link，删除会话引用是普通 span 并标明已删除但计数。使用中卡片显示 LockKeyhole 受保护而不提供删除；可清理卡片才显示删除按钮。

点击删除打开共享 ConfirmModal（危险按钮，说明原图永久移除且无法恢复、已抽取副本不随删、草稿可能失去预览）；Escape/取消保留原图并把焦点还给删除按钮。删除加载期间禁用该动作；成功后用可聚焦的持久行内 `role=status` 回执，不弹出重复 toast；失败用 `role=alert`「删除未完成」并重读真实状态，避免页面与服务器脱节。真实故障用持有确认弹窗时插入持久引用触发 409 验证，不是只靠 mock。手机≤700px 单列卡片、搜索/选择触控高44px、清除按钮44×44、行动按钮44px；长文件名自然换行且不遮状态 Pill。

前端验证发现真实缺陷：删除成功同时显示持久回执和全局成功 toast，下一次 409 时旧绿 toast 仍与红色错误并存；删除 `useApp().toast('原始图片已删除')` 调用后重测成功/冲突态都无重复 toast，持久回执仍是可聚焦的 status。

## 验证与边界

`tests/attachment-library.test.ts` 3 项通过：工作区范围元数据/引用数与归档、删除状态；分页/状态/字面文件名搜索/边界；只允许删未引用原件并拒绝引用、跨租户、匿名、跨源删除（含已归档/软删除引用保护）。`pnpm test:attachment-library` 纳入 `pnpm verify`。最终 verify **270 项**、**162 模块/162 节点/0 环/0违规**、Vite **1927 modules**；资产与日志数值见 [验收报告](../verification/acceptance-report.md) 和 [证据图册](../verification/evidence-gallery.md)。

真实 Chrome159.0.8154.110 对已有认证本机服务及 QA 自有测试图三个会话走查：**41/41 checks**、14 张截图、**20 次附件响应**（17 GET + DELETE[200,409,200]）、2 条预期浏览器网络错误、0 额外错误。初始16件/5引用/11未引用/477591B，桌面删一张变15/5/10/465779B并原图404；随后可靠插入引用导致真实409，刷新呈15/6/9及受保护；手机删可清理图后14/6/8/446177B。字节、图片宽高与原图完整、汇总/筛选/搜索/分页、清空、错误重试及触控断点均被检查。所有真实删除仅发生在独立 QA 自建附件上，不删除其它生产附件。证据摘要 [v4.32.0 脱敏 JSON](../evidence/v4.32.0-attachment-library-live.json)，14 张归档截图名见 [证据目录](../evidence/README.md)。原始包含 session ID 的响应不提交。

**axe 口径。** 桌面9态、手机5态共14态自动扫描 violations 全部为空，但每态仍有 serious color-contrast incomplete 节点（桌面25/9/11/5/1/25/1/25/25，手机24/24/4/1/2，合计182节点），未人工清除、不计数为通过、不是 WCAG 认证。手机/桌面各态通过规则分别见证据 JSON，总计562。外部限制：单浏览器两视口；刷新失败由受控 Fetch 断网模拟而非真实服务器500，引用冲突最终是由真实持久化引用触发的 409；没有覆盖所有历史附件/损坏图片/多进程删除竞态。无新增依赖或模型调用。
