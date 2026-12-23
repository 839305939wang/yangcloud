# 本轮结束提醒：浏览器本地的一次性收尾提示

v4.74.0 在不改变服务端、模型回合或持久历史的前提下，为正在运行的会话增加可选的浏览器本地提醒。相关：[ADR-0098](../decisions/0098-completion-reminder.md) · [验收报告](../verification/acceptance-report.md) · [证据图库](../verification/evidence-gallery.md)。

## 状态模型

`web/src/features/session/completionReminder.ts` 是纯规则：存储键 `yangcloud.completion-reminder.v1`，仅字符串 `on` 视为开启；SSR 或存储失败默认关闭且不抛错。`completionReminderTitle(title, {enabled, busy, finished})` 生成标题：启用且进行中为 `进行中 · … · YangCloud`，启用且刚结束为 `已结束 · … · YangCloud`，其余为普通 `… · YangCloud`。`wasCancelledTurn` 兼容对象式／字符串式 `cancelled`；`completionReminderDetail` 使用现有 `stopLabel` 含义，不把取消、错误或步数上限包装为成功。

`useCompletionReminder.ts` 只持当前组件的本地状态。只有开关开启并确实观察到忙碌（`running`／`rescheduling`）→`idle`，才设置本次 `finished`；初次加载已空闲不补播，改动开关实时更新文档标题并清理定时与状态。取消收尾被抑制，切换会话、停用开关清空完成态。钩子负责设置与清理 `document.title`，不调用会话 API，也不发浏览器通知请求。

## 视图与操作

`SessionChatToolbar.tsx` 增加带 Bell 图标的原生「结束提醒」按钮：`aria-pressed`、保存中无关的即时切换、所述名称与 tooltip 明确仅当前浏览器，无系统通知。`CompletionReminderNotice.tsx` 的不可见 `role=status`／`aria-live=polite` 区域始终挂载，仅在刚收到结束时向读屏宣布；可见的浅绿 card 用 `aria-label=本轮结束提醒`、真实收尾说明与两个原生按钮。

「查看本轮结果」经 controller 的 `returnToLatest()` 滚到会话记录底部并聚焦，随后清理提示但开关保持开启；「关闭提醒」只净化这一次提示。会话详情把提醒放在会话头之后、`.session-layout` 之前：这样它不占 `.chat-scroll` 的高度，不再把手机聊天区压成一条缝。`.completion-reminder` 在顶栏下保持可见，桌面与聊天列同宽，手机换行，关键动作 44px；减少动态偏好不引入新动画。

## Markdown 标题层级

真实模型的直接 Markdown 回答可能以 `###` 开始。页面标题是 `h1`，跳过 `h2` 会被自动可访问性审计报告 `heading-order`。`MarkdownBody.tsx` 在 `remarkGfm` 后增加 `remarkNormalizeHeadingOrder`：遍历 mdast heading 深度，从 `previousLevel = 1` 起，把首级限制到 `h2`，之后每次 `depth = min(desired, previousLevel + 1)`，上限 `h6`。它只重写 AST 的展示深度，不改文本、强调、代码内容、链接或原始回答；每个回答重新起算。所有会话可读回答、折叠预览、流式 Markdown、独立收藏和导出预览走同一渲染器。它不是语义摘要或内容审查。

## 测试与真实边界

`tests/completion-reminder.test.ts` 6 项覆盖存储、标题、收尾文案、SSR、控制器与 notice 接线、位置和 sticky／手机布局约；`tests/markdown-heading-order.test.ts` 3 项覆盖真实标题样本、多级序列与代码保真。最终 `pnpm verify` 退出 0：533 自动检查、235 模块、235 节点、0 环／0 层违规、Vite1990。

自有隔离真实 Flash `direct` 会话两视口各43/43。桌面一回合正常结束 `.05 credits`；手机遇到一次模型调用失败后重调度再成功，记录 `.15 credits`，提醒仍只在最终空闲时触发。隐藏标签页用真实 background target 验证标题完成变化；查看结果、关闭、刷新、再次开启以及用户点停止取消后用键盘关开关均验证。两个视口最终 axe `violations=[]`，但仍有上述正确记录的 `color-contrast` incomplete，**不是通过或 WCAG**。不保证系统通知、后台冻结标签即时刷新、回答正确或全部浏览器；不改任何会话持久状态。
