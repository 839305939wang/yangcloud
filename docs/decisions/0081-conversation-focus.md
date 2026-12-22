# ADR-0081：只看问答——浏览器本地隐藏常规过程噪声，保留异常并即时还原（v4.57.0）

- 状态：Accepted
- 日期：2026-12-23
- 版本：v4.57.0
- 范围：仅前端展示投影、既有会话控制器/时间线与作用域 CSS；无后端、API、数据库、依赖、ENV 或 Runtime 变更。

## 背景

会话事件同时承载提问、回答与执行过程。一次需要多次工具调用的回答会留下状态运行/结束、调用 span、思考提示、工具卡片、用量与结束分隔；本地只读审计中，过程事件显著多于规范可读问答，读者回头核对「问了什么、答了什么」时会被这些常规行分散注意。对话内容本身是用户的，不应该为了好读而重写、删减、上传总结或生成一个可能错误的 AI 摘要。

已有问答目录、会话内查找、回到最新、回答折叠与引用分别帮助定位和追问；缺少的是一个可逆的阅读模式：隐藏常规执行/生命周期装饰，同时确保失败与中断不被藏起来。

## 决定

1. 在会话工具栏现有查找、问答目录旁新增原生按钮「只看问答」，`aria-pressed` 表达开关状态，并用准确变化的无障碍名称说明隐藏和保留内容。图标与文字同时存在，不以颜色作为唯一状态。
2. 新纯模块 `features/session/transcriptView.ts` 保存两值偏好 `full | focused`。只写浏览器 `localStorage` 的 `yangcloud.transcript-view.v1`；读取失败回退完整视图，未知值归一为 `full`，写入失败不阻止会话工作。它不等于服务端已读、对话导出或 Agent 配置。
3. `filterTranscriptTimeline(entries, view)` 对 `full` 返回原条目不变；对 `focused` 先去掉常规活动分组，再只保留：`user.message`、`agent.message`、`session.error`、`user.interrupt`、`session.status_terminated`、`session.status_rescheduled`，以及非正常原因结束的 `session.status_idle`。正常结束白名单仅为 `end_turn`、`max_turns`、`max_tokens`；`cancelled`、`budget_reached`、`error`、`retries_exhausted`、未知或缺失原因都保留结束行。
4. 隐藏的只是 DOM 中的过程行，输入事件、规范消息、用量账本、运行中的真实状态与产物不变。不删除事件、不改模型工具数/模式、不创建用户或助手消息、不调用模型，也不产生费用。当前挂载的流式草稿/思考条目遵循原有流式呈现，开关不会取消在途回合。
5. 新 `useTranscriptView` 持有偏好并把 `conversationOnly` 与切换回调交给薄 `SessionDetail`；`SessionChatToolbar` 只负责可访问入口，`ChatTimeline` 只过滤已计算的时间线。问答目录、会话内查找、回答文件链接、复制/引用/折叠仍基于规范事件并照常工作。
6. 作用域样式沿用暖白/墨绿：开启时原生按钮深绿底白字，关闭时浅底深字，`:focus-visible` 墨绿轮廓；桌面最小高 32px，手机至少 44px，不新增侧栏或覆盖层。透明空态只在无可见条目、非忙碌且无流式条目时说明如何关闭以查看过程。

## 放弃的方案

- **服务端生成摘要或按问答重写历史**：耗时、可能失真、需要费用与新持久资产；本轮拒绝。只对已加载 canonical 事件做无损可见性过滤。
- **默认只看问答或按长度自动折叠过程**：改变用户预期并可能隐藏执行证据。默认完整视图；选择权属于读者，偏好返回时恢复。
- **只显示 `user.message` / `agent.message`**：会遗漏错误、中断、终止、重调度与取消/预算等异常停止。保留重要信号而非制造一切顺利的假象。
- **仅用 CSS `display:none` 留着全部过程节点**：仍留在 DOM、查找及无障碍树里。过滤实际挂载时间线条目，同时保留 canonical 数据供关闭后恢复。
- **新路由、服务端偏好、跨设备同步或模型摘要**：超出单机自托管与纯展示边界；本轮不做。

## 后果与代价

- 读者可一键得到只含问答的干净阅读流，刷新/返回仍维持偏好；随时关闭完整恢复同页工具摘要、沙箱生命周期、正常结束与指标。
- 这是已加载内容的视觉投影，不保证被隐藏的步骤一定成功，也不代表模型回答事实正确；需要审计工具/沙箱时应关闭只看问答，或使用既有执行明细、用量与可观测页。
- 偏好是浏览器本地状态而非安全控制；清除站点存储会回到完整视图。隐藏与否不改变运行、预算、并发、身份、归属或账本。
- 移动端只有触控切换与重载验证；未做实体读屏器认证。axe 违规在已扫描状态均为空，但仍有 `color-contrast` incomplete 节点，不能当作全部通过或 WCAG 认证。

## 验证

- 自动：新增 `tests/transcript-view.test.ts`（`pnpm test:transcript-view`，接入 `pnpm verify`）5 项，覆盖纯函数白名单/异常停止、未知偏好归一、localStorage 读写与抛错回退、工具栏 SSR `aria-pressed`/名称/禁用及 CSS 对比/焦点/手机44px。全量结果见[验收报告](../verification/acceptance-report.md)。
- 真实浏览器：加固生产实例上的自建隔离 QA Agent/会话，代表 OpenCode Go Flash execute 实际完成 `Write`、`Read`、`Bash` 三步后回答。Chrome159.0.8154.110 桌面1440×900 **19/19**、手机390×844 **13/13**，共 **32/32**；初始完整显示活动分组、结束、指标、分隔各1；切到只看问答全部为0而规范问答各保留1，关闭后回到完整；刷新保持 focused；目录与查找仍可定位回答。浏览器侧无网络修改、无 console/runtime/log/失败响应错误。截图与脱敏 JSON 见 [证据图库](../verification/evidence-gallery.md) 的 v4.57.0 条目。
- 证据：[自有工具回合实测 JSON](../evidence/v4.57.0-conversation-focus-live.json)、[对话视图架构](../architecture/conversation-focus.md)。