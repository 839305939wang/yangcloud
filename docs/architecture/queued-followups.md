# 回合进行中排队一条纯文字后续消息

> v4.69.0 · 2026-12-23 · 相关：[ADR-0093](../decisions/0093-queued-followups.md) · [API 与会话行为](../reference/api-queued-followups.md) · [验收报告](../verification/acceptance-report.md) · [证据目录](../evidence/README.md)

## 定位

队列补充的是忙碌会话的一个实际操作：**显式把一条文字留到当前回合之后发送**。它既不是并行 turn、即时 steer，也不是持久化草稿的云端同步。待发项可在真正提交前撤回，现有草稿和待发文字分开，规范历史只在自动提升时增加一条普通的用户消息和后续 turn。

## 持久化与并发边界

- `server/src/session-followups.ts` 提供纯校验与投影：`normalizeFollowupText` 只接受字符串，CRLF／CR 归并为 LF、移除 NUL、去首尾空白，以 Unicode 码点限制 200000，拒绝空白或超长并给出中文消息。`queuedFollowupFor` 等只读取已有数据库，不在验证时触发模型或新建历史。
- `server/src/db.ts` 创建 `session_followups(id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, created_at TEXT NOT NULL)`。一条待发项只是原文、归属会话、服务器时间；没有 turn、事件、账本或模型状态。创建会话、列表与详情的公共投影新增 `queued_followup`（`id/text/characters/created_at` 或 `null`）。
- POST／DELETE 在 `server/src/routes/cloud/sessions.ts` 复用已有会话归属、忙碌和终端守卫。POST 先校验文本，然后判断是否确有活跃 turn：忙碌才写入唯一待发行；已有待发行 409；恰逢回合结束则沿用普通发送路径立即提交，返回 `queued: false`。DELETE 条件删除并返回是否确有一条被撤回。入队／撤回不改规范消息或规范事件，也不触发模型。

```mermaid
sequenceDiagram
  participant U as 浏览器
  participant H as Cloud API
  participant D as SQLite
  participant R as Runner
  participant M as 模型
  U->>H: POST /sessions/:id/followups {text}
  H->>D: 会话忙碌且无待发项，保存纯文字元数据
  H-->>U: queued: true + 完整 queued_followup
  Note over U,D: 入队不写 user.message、不建 turn、不调用模型
  H-->>U: DELETE，仅撤回尚未提升的待发项
  R->>M: 当前回合照常执行至收尾
  R->>D: 先持久化 idle 状态
  R->>D: 事务：领取删除待发项 + 规范 user.message + 普通 turn + 聊天行
  R->>R: 既有 drain 自动取下一个普通 turn
  R->>M: 用同一会话设置执行第二轮并计费
```

## 提升与恢复

Runner 在 `runTurn` 持久化当前回合最终状态、写入 `session.status_idle` 与既有 Webhook 后调用 `dispatchQueuedFollowup(sessionId)`（导出于 `server/src/runner.ts`）。它重新确认会话存在、未删除／未归档、确实空闲、没有活跃 turn、没有控制台终端占用。满足条件才用真实事务一次性条件删除该待发行、追加规范 `user.message`、插入 `answer_only = 0` 的普通 queued turn，并通过 `recordUserMessage` 关联普通聊天行，再调用既有调度入口。

这个顺序防止新文字插进当前回合尚未结束的步骤或聊天行；如果事务前进程中断，下次启动的恢复入口也会查看持久待发项，在稳定的空闲边界提升并重新排队。若当前回合还在执行或终端占用，提升不会强行发生。事务领取避免同一进程的两条路径重复追加；整体仍是单机 SQLite 与进程内 Runner 的恢复语义，**不是多节点分布式队列、独立 worker 服务或强恰好一次投递保证**。会话软删除会移除自身待发项。

提升之后就是普通新回合：沿用同一冻结 Agent 模型快照、会话的答复方式、联网工具标志与 Environment，不受“answer_only”整理模式影响，照常经过预算检查和用量账本。预算不足时仍可能只得到既有诚实阻断，用户消息已经入史；入队／撤回本身不收费。

## 浏览器交互

- `web/src/features/session/QueuedFollowupBar.tsx` 在忙碌 Composer 中显示浅绿区域 `role="region"` 与可读标题。标题（`role="status"`、`aria-live="polite"`）写明「下一轮已排队」及 Unicode 字符数；全文段可聚焦并有完整文本的读屏名称；说明写明当前回合结束后自动发送、只排文字、停止本轮不会撤回、发送前可撤回。撤回是原生按钮，含特定于该消息的可访问名称、忙碌加载保护；失败用既有 Composer 内联 `role="alert"`。
- `web/src/features/session/ChatComposer.tsx` 只在忙碌时出现原生「排队下一轮」动作，并用禁用原因区分没有可排文字、还有图片、已经在保存、已有待发项、正在发送或不可发送等情况。普通空闲发送按钮与 Enter 行为不变；忙碌时 Enter 不意外发送。只有文字能排队，图片留在本地草稿，不被上传或写入队列。
- `web/src/features/session/useSessionController.ts` 先更新服务器返回的 Session，再清空刚提交的输入；本地后续草稿单独保留。若撤回成功，`restoreCanceledFollowup` 把待发原文放到现草稿前面（非空时用空行分隔），不丢任一段，显示内联状态并把焦点交回输入框。撤回后再次点击排队会提交整段输入，所以用户仍须自行选择是否把保留的草稿一起排入。竞态已提升时如实告知无法撤回。
- 偏好与草稿仍按浏览器本地处理：其他打开的标签页或设备不会实时获知未提交草稿；待发元数据会随下一次 Session 读取返回，入队／撤回本身没有新规范事件或 Webhook。

## 验证与限制

自动 `tests/session-followup.test.ts` 9 项与最终 **502 项自动检查／224 TypeScript 模块／224 节点／0 本地环／0 层违规／Session 63 模块／Vite1980** 一致。真实 Chrome159、加固生产、自有隔离 QA 与代表 OpenCode Go Flash／Docker 的 `direct` 回合在两视口各执行 **29/29**，共 **58/58**：真实输入并发送第一轮→忙碌键入→排队→本地另写草稿→撤回保留两段→重新排队→自动第二轮真实答复→硬刷新保留历史、使用量与草稿。桌面累计 `.26 credits`，手机 `.24 credits`，无工具调用；归档 **20 PNG＋2 JSON**（[桌面脱敏](../evidence/v4.69.0-queued-followup-desktop-live.json)、[手机脱敏](../evidence/v4.69.0-queued-followup-mobile-live.json)）。Axe 所有扫描 `violations=[]`，但仍有 `color-contrast` incomplete，**从未当作通过或 WCAG**。

限制：单机单进程恢复，不是 HA；每会话一条纯文字，无编辑／版本合并／多队列；草稿只在本浏览器；停止本轮不会自动撤回队列；提升后的新回合照常调用模型并可能受预算、网络、运行失败等影响。答案与模型自述未被语义核验，本队列不承诺回复正确或费用为某个固定数值。