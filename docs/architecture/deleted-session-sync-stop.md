# 已删除会话的实时同步终止与错误页

> 当前设计 · v4.76.0 · [ADR-0100](../decisions/0100-deleted-session-sync-stop.md) · [验收报告](../verification/acceptance-report.md)

## 问题从哪里来

长时间打开已删除会话的页面时，旧控制器会把规范 `404 not_found_error` 当成可重试故障。SSE 的 `onerror` 关闭后延迟重连，重连前补拉可读历史；另有一个约 6 秒一次的会话／事件轮询。即使服务端明确说会话不存在，两条路径仍继续发请求。生产请求日志的只读聚合显示事件列表与事件流各约十万次 404，说明这不是理论边界，而是真实使用中会累积的无效流量和错误体验。

## 唯一的终止分类

`web/src/features/session/sessionGone.ts` 是控制器与界面共享的小纯模块：

- `SESSION_GONE_MESSAGE`：「这个会话已不存在或已被删除，已停止实时更新。」
- `sessionGoneMessage(error)`：仅当 `error.status === 404` 且 `error.type === 'not_found_error'` 时返回这条文案，否则 `null`。它匹配 `ApiError` 从服务端规范错误信封保留的状态和类型；网络异常、5xx、403、其他 404 不在此列。

所以「不存在」和「临时连不上」走不同路径：前者有终点，后者仍可恢复。

## 控制器里的停止点

`useSessionController` 在四个入口使用分类器：初载失败与静默刷新会设置统一的错误提示；SSE 重连前 `mergeRecent` 的失败会设置 `gone` 并让重试定时器在 `await` 前后都放弃；首次连接前的补拉也在 `finally` 前检查该标志。6 秒定时器在请求失败后若不是规范 404 仍保持原来的刷新路径，是则写入提示并不再继续轮询。React effect 清理及已有的请求取消逻辑照常运行，不新增服务端状态、存储列、依赖或模型调用。

## 错误页与无障碍

`SessionDetail.tsx` 在 `loadError` 存在或会话不存在时以独立错误页替代会话主体：共享 `PageHeader` 提供可见 `h1`「无法打开这个会话」，`role="alert"` 的区域显示上面的固定文案与普通站内链接「返回会话列表」。没有输入框，不展示可编辑的假会话。首轮真实 axe 指出错误态缺少一级标题，因此加入 `PageHeader`；返回链接用 `.session-load-error-link` 作用域样式，桌面至少 30px、手机至少 44px 高，键盘焦点可见。过大的文本正确换行，手机上标题、警告、链接都在 390px 宽内。

## 验证边界

真实 Chrome159 对自建隔离空会话主动删除后，桌面与手机各 **15/15**：alert 约 0.1 秒内出现，8 秒静默窗口无任何该会话请求；硬刷新只出现一次会话 404 与一次历史 404，不建立事件流，随后 7 秒同样没有请求；返回列表正常。自动回归 `tests/session-gone.test.ts` 覆盖终止分类、错误守卫及 h1／alert 接线。两视口四态 axe `violations=[]`，而 `color-contrast` 的 incomplete 节点仍如实保留，**不是通过也不是 WCAG 合规**。全量 `pnpm verify` 539 项、236 个 TS/TSX 模块、236 图节点、0 本地环／层违规；详见 [验收报告](../verification/acceptance-report.md) 和 [证据说明](../evidence/README.md)。

这个修复只结束「已确认不存在」后的无效实时同步。它不是对其它 4xx／网络故障的新重试策略，不改变历史保留、多人同时删除、通知推送或服务端取消正在执行的回合，也不让单机读模型变成跨节点一致视图。
