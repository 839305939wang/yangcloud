# 提问复用与草稿冲突：把旧提问载入未发送输入框

> 版本：v4.53.0 · 相关：[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[前端架构](./frontend-architecture.md)、[控制台设计](../design/console-design.md)、[验收报告](../verification/acceptance-report.md)、[脱敏实测 JSON](../evidence/v4.53.0-question-reuse-live.json)

## 范围与不变量

用户在长会话里想改一改旧提问再问一次。v4.53.0 让已加载的文字提问拥有「复制」与「重新编辑」；后者只把原文字放进当前 Composer 作为**未发送的本地草稿**，焦点回到可编辑区域，由用户自己决定是否发送。它不重放消息、不创建回合、不计费、不修改问题／回答历史，也没有新服务端接口或存储。

## 浏览器内的流

```mermaid
flowchart TD
  U["已加载规范 user.message"] -->|"文字非空"| C["复制：原文字 → 系统剪贴板"]
  U -->|"文字非空 · 无图片 · 会话未归档或终止"| R["重新编辑原生按钮"]
  R --> Q["questionReuseConflict(当前草稿, 待载入提问)"]
  Q -->|"空白草稿或原文完全一致"| L["setInput(原文字)：本地草稿；不弹窗"]
  Q -->|"文字不同 或 尚有未发送图片"| D["ConfirmModal 替换当前草稿？"]
  D -->|"取消 / Escape"| K["草稿与待发送图片全部保留"]
  D -->|"替换并载入"| A["丢弃待发送图片（既有 abandonPendingImages）"]
  A --> L
  L --> N["Composer 内联 polite 状态：尚未发送、可以编辑"]
  N --> F["等 Modal 清理后聚焦 textarea，并把 Composer 滚入视野"]
  F -->|"用户按发送且会话允许"| S["既有 user.message → 回合流程"]
  F -. "不会自动发生" .-> X["不直接产生网络发送或模型调用"]
```

`confirmed / identical / empty` 都是本地输入状态变化。载入本身不调用 `POST /api/v1/cloud/sessions/:id/events`；只有用户按发送才由既有 Composer 发送路径提交。忙碌、发送中、历史归档／终止与空输入仍受原有 `cannotSend`／发送守卫约束；草稿可以编辑不代表能绕过它。

## 模块职责

| 模块 | 责任 | 明确不做 |
|---|---|---|
| [`questionReuse.ts`](../../web/src/features/session/questionReuse.ts) | 纯判定冲突并复制图片名称等快照；Unicode 字符计数、有界摘要 | 不读 DOM、不发请求、不改草稿 |
| [`QuestionReuseDialog.tsx`](../../web/src/features/session/QuestionReuseDialog.tsx) | 纯内容与共享 `ConfirmModal` 外壳：两张对照卡、通知读者不会发送／计费 | 无独立弹层、焦点陷阱或存储；不携带图片内容 |
| [`useSessionController.ts`](../../web/src/features/session/useSessionController.ts) | 保存本地文字与待发送图片的权威状态，决定直接载入或设置冲突，替换时经既有图片丢弃路径清理；在帧回调还焦 | 不发送、不改历史、不建新草稿系统；仍使用既有 `useSessionDraft` |
| [`ChatEventItem.tsx`](../../web/src/features/session/ChatEventItem.tsx) / [`ChatTimeline.tsx`](../../web/src/features/session/ChatTimeline.tsx) | 用户提问元信息中按可写性渲染复制和复用原生控件并冒泡原文 | 图片仅显示，不将图片或回答转成可编辑文字；不解析回答内容 |
| [`ChatComposer.tsx`](../../web/src/features/session/ChatComposer.tsx) / [`SessionDetail.tsx`](../../web/src/pages/SessionDetail.tsx) | 接收既有 textarea ref、展示 Composer 内联状态；页面保持组合，不另持状态 | 无新发送路径、无门户 Toast、无全局事件 |
| `web/src/styles.css` 作用域规则 | 32px 桌面／44px 触控按钮、焦点可见、换行预览与温和提示配色 | 不替换共享 Modal、CopyButton 或主题 |

## 确认、取消与焦点交接

| 当前状态 | 点击旧提问「重新编辑」 |
|---|---|
| 空或仅空白输入框 | 直接载入原文字；不弹确认 |
| 文字与原提问完全一致 | 不重写草稿、不弹确认，仅显示已在输入框中、尚未发送 |
| 已有不同文字，无待发送图片 | 打开显式确认；取消保留，仅「替换并载入」替换原文字 |
| 已是原文字，但有任意未发送图片（包括上传中／就绪） | 不以相同文字为由静默清图；确认说明将移除图片；取消保留 |
| 有待发送图片，无文字或文字不同 | 同上，确认清理未发送附件再载入文字；不计费不发送 |
| 提问只含图片，或已终止／已归档会话 | 不提供文本复用入口；仍可复制非空文字 |
| 回合忙碌或发送中 | 仍可准备／替换本地草稿；发送继续被原守卫阻止，原回合不中断 |

共享 `Modal` 负责遮罩层、`inert`、焦点陷阱与关闭时还焦到调用按钮，危险确认默认焦点在取消；取消按钮、Tab 顺序和触控高度沿用既有控件。控制器在确认关闭清理后经过两帧再聚焦 textarea，避免被 Modal 的还焦覆盖；先 `focus({preventScroll:true})`，再以 nearest 把包含通知、输入与操作的 `.composer-area` 滚入视野。取消路径不变更焦点归属。

状态提示位于 Composer 自身且在输入框之前（`role="status" aria-live="polite"`），不是会消失的全局浮层；输入清空即清除复用提示。用户键入的本地修改会通过既有 `useSessionDraft` 写回该作用域的文字草稿，仅本地、不是服务端历史。确认替换会丢弃待发送附件，这属于既有的未发送附件放弃语义，不删除已经发送并进入历史的图片。

## 边界与可复现实测

只对当前已加载、可读规范事件中的文字用户消息提供服务；旧历史未加载时没有入口，工具输出／思考／状态不成为提问。复用不携带图片、不保留原时间顺序、不改旧回答，不是会话分支、批量模板、服务端草稿同步或持久撤销栈。复制是文字精确到剪贴板，不承诺系统剪贴板权限始终可用；图片从不当文本复制。没有对模型回答作事实核验，也没有 WCAG 认证。

`tests/question-reuse.test.ts` 的 7 项接入 `pnpm verify`，最终完整自动 362 项／190 TS 模块／0 环／0 层违规／Vite 1953。真实 Chrome159 与代表 OpenCode Go Flash 的隔离 QA 夹具执行回合，在加固本地生产服务上桌面 **40/40**、手机 **22/22** 共 **62/62**；桌面原生点击复制精确 89 字符，冲突对照 100 与 89 字符并明确只改草稿；手机 Composer 内联提示与输入／操作均在视口，触控尺寸 44px。两报告失败数组空，console/runtime/log/responses 错误为空；axes violations 空但部分 contrast incomplete，**不当通过**。真实第二轮忙碌 Bash 工具完成后累计夹具费用 `.10 credits`，只发送了用户主动按 Enter 的那一条事件，载入和本地编辑没有多发。完整截图、JSON 与测试口径见 [ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
