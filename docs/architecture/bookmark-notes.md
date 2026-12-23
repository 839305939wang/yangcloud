# 工作区共享的收藏备注

2026-12-23 · v4.61.0 · 关联：[ADR-0085](../decisions/0085-bookmark-notes.md) · [书签基线架构](./answer-bookmarks.md) · [控制台 API 参考](../reference/api-bookmark-notes.md) · [验收报告](../verification/acceptance-report.md) · [桌面实测](../evidence/v4.61.0-bookmark-notes-desktop-live.json) · [手机实测](../evidence/v4.61.0-bookmark-notes-mobile-live.json)

```mermaid
flowchart LR
  A[原生「写备注／编辑备注」] -->|本地草稿与 Unicode 计数| B[BookmarkNote 内联编辑器]
  B -->|PATCH 单个备注字符串| C[当前工作区可读书签]
  C -->|CRLF 归一、去 NUL、trim、≤500 码点| D[(answer_bookmarks.note / note_updated_at)]
  D -->|空备注清空时间戳；相同值幂等| E[收藏目录卡片 + 独立原文页]
  D -. 仅元数据，不读改写规范回答 .-> F[原始 agent.message]
  C -. 来源删除或取消收藏后隐藏 .-> G[404 bookmark_not_found]
```

## 数据与不变量

在 v4.60.0 `answer_bookmarks` 主键、工作区／会话／事件引用、唯一键与收藏时间之上，只增加 `note TEXT NOT NULL DEFAULT ''` 与 `note_updated_at TEXT`。迁移使用加列，已有行留空备注；无需回填，不修改旧收藏的引用、收藏时间或来源事件。备注没有独立 ID、历史表或每用户副本，工作区成员可见同一文本。

`normalizeBookmarkNote(value)` 在 `server/src/answer-bookmarks.ts` 是唯一文字规范化口径：只接收字符串；CRLF 与 CR 统一为 LF；移除 NUL；去首尾空白；保留内部空白与换行；结果按 `Array.from(note).length` 计 Unicode 码点（代理对算一个字符）。最多 500，超过返回 `bookmark_note_too_long`，非字符串返回 `invalid_bookmark_note`。前端 `bookmarkNoteRules.ts` 与同一上限和计数口径一致。

可改写性同时要求当前工作区有该 `id` 的书签、来源会话未软删、事件满足既有 `readableAnswerFromEvent`（非空未泄漏规范 `agent.message`）。与读取一致，归档会话仍可补记；其他工作区／已取消／来源删除／不可读统一 404，不泄露跨租户存在性。备注仅是书签的附属元数据：取消书签随行移除，删除书签不删除回答，清空备注也不是删除书签。

## 写入语义与 API

`PATCH /api/console/answer-bookmarks/:id` 接收 JSON 对象中的 `note` 字符串；标量、null、数组、对象等非字符串拒绝且不写入。通过可见性后先规范化、校验，再比较已有值：不同且非空则更新文字并记录服务器时间；不同且空白则写空串并把 `note_updated_at` 置空；相同则 `updated:false` 且保留旧时间。响应回传规范化后的 `note`、`note_updated_at`、`updated`。全部在一个工作区 Web 进程内执行，没有 ETag、版本号、条件写或跨写合并；不同成员并发后写覆盖先写。

目录列表、详情与原会话书签元数据新增 `note` 与 `note_updated_at`。详情仍原样返回规范回答文字；列表的摘录与字符数仍来自原回答，不受备注影响。备注不触发事件追加、会话状态变化、回合、用量账本、模型网关或沙箱；无回复通知或自动跟进。完整请求／错误表见 [笔记 API 参考](../reference/api-bookmark-notes.md)。

## 界面、焦点与校验反馈

- **入口**：`AnswerBookmarks.tsx` 的每个目录卡与 `SavedAnswer.tsx` 的独立阅读页在空闲态挂载 `BookmarkNote`。它是具名 `section[aria-label="收藏备注"]`，没有备注时给出为何值得回看／下次线索的引导，不把空串当已有内容。目录成功保存后本地覆盖该行并保留最新值；返回目录会重新取服务端列表，详情与目录同源。
- **展示**：暖白纸卡内的暖金备注块以 `white-space: pre-wrap; overflow-wrap: anywhere` 展示多行纯文本，React 转义 HTML，不把它当 Markdown、指令或工具输出执行。已有内容时注明工作区共享且原文不变；空备注有明确空态。
- **编辑**：原生按钮打开内联编辑器，焦点先到 textarea 末尾；有标签、提示和实时 `N / 500 字符`。客户端超长（501 为超限）当场标红、显示说明并拒绝发送 PATCH，保留输入；保存中禁重复提交并禁用取消与输入，按钮保留 loading 状态。成功退出编辑器并把焦点还到编辑按钮，独立 `role="status" aria-live="polite"` 报「备注已保存，工作区里的成员都会看到。」或「备注已清空。」；空白保存只清空，不伪报保存非空文本。
- **失败与丢弃**：服务端校验或网络错误在编辑器内以 `role="alert"` 显示，保留当前草稿与服务器旧备注；取消恢复为已保存值，不写请求。输入变更清除旧错误。成功之前不乐观更新为已保存。未提交文本不持久化，取消／离开／刷新可丢弃，没有多标签草稿合并。
- **视觉与触控**：沿用暖白、墨绿焦点环与语义红错误；桌面按钮紧凑，手机 390px 下编辑按钮和取消／保存命中域 44px 高，输入框字号 16px、最小高度 96px；长内容换行不截断，不遮模态或 pager。无新增顶层路由、图标库、依赖或样式框架。

## 后果与边界

备注解决「保留的原文为什么重要、下次从哪继续」的线索，不改变回答、不证明正确、不产生新答案。它是工作区共享的明文元数据，不是每用户私密笔记、评论线程、标签、搜索索引、通知、任务系统、版本历史或备份；没有作者显示、编辑审计、软删除备注、冲突解决或自动保存。取消收藏或来源消失使备注不再可达；这是隐藏而非加密兑现。单机共享内核、软预算可超一次调用、没有 exactly-once 等整体边界不变。

## 验证与证据

- `pnpm verify` 退出 0，日志 `.research/qa/v461-final-verify.log`：严格 TS、**407 项自动检查**、**210 TS/TSX 模块／210 节点／0 环／0 层违规／Vite1971**。最终产物 `index-cli7raZI.js` 1,118.04kB（gzip332.26）、`index-BYgEvqrj.css` 332.41kB（gzip63.69）、惰性终端 JS 344.46kB（gzip88.82）／CSS 5.24kB（gzip1.92）；仅既有大 chunk 提醒。
- `tests/bookmark-notes.test.ts` **4 项**覆盖规范化和 Unicode 上限、数据库边界合同、SSR 编辑器无障碍／空与有备注／转义／polite 反馈、桌面与手机 44px CSS；`tests/contract.test.ts` **33 项**与 `tests/answer-bookmarks.test.ts` **6 项**保留并通过。
- 真实验收：加固 v4.61.0 生产（Chrome159）、自有隔离 QA 收藏及代表 Flash 富文本回答、不调用新模型。桌面 1440×900 **31/31**、手机 390×844 **31/31**＝**62/62**；真实鼠标／触控／键盘，多行 Unicode 备注、500／501 边界、取消／清空／重存、刷新与详情同步、原始事件归一化后不变。归档 **14 PNG＋2 份脱敏 JSON**；两视口各七张，axe 所有已跑状态 `violations=[]`，但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。
