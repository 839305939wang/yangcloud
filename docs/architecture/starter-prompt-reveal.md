# 首项任务展示：一次性聚焦、滚入视口与可见草稿确认

> v4.92.0 · 2026-12-27 · [ADR-0116](../decisions/0116-starter-prompt-reveal.md) · [文档中心](../README.md) · [验收报告](../verification/acceptance-report.md)

## 1. 问题与目标

从场景模板创建会话时，模板的完整首项任务已填入输入框，但任务是否可操作取决于视口高度和用户是否知道向下滚。v4.91 的真实普通用户操作在 1400×804 视口看到输入框和发送按钮被底边截断，焦点不在输入框；随后即便滚下去，右下两份成功 toast 也会遮盖输入区。本版在不自动发送的前提下，把已经准备好的任务放进可立即阅读、编辑与发送的位置。

## 2. 交接与一次性判断

1. 模板目录点击「使用模板」并通过名称／模型确认创建 Agent，页面进入 `/sessions?new=1&agent=…` 的一次性新建会话向导；向导展示首项任务与「仅预填，尚未发送」。
2. 用户点「创建并开始」后，`NewSessionModal` 调既有 `POST /api/v1/cloud/sessions` 创建空会话，通过内存路由 state 带入 `starterPrompt` 导航到详情；`SessionDetail` 把它传给 `useSessionController`，并在首次挂载后 replace 清空 history state。控制器用 `starterPromptRef` 记住非空文本，刷新或离开后不能从 URL/history 重放。
3. 既有 `useSessionDraft` 决定初稿：本地恢复草稿优先，否则采用首项任务。纯函数 `shouldRevealStarterPrompt` 必须同时满足：任务去空白后非空、`restoredDraft` 为假、会话已加载（无 loading／loadError 且 status 非 null）、未归档、未 terminated。任何重载、非全新会话、错误态或恢复草稿都不触发。
4. `useSessionController` 的 effect 只在以上条件成立且 `starterRevealConsumedRef` 尚未消费时触发一次。先置 consumed，再调用既有 `focusComposerSoon(false, true)`；不插任何 `submit` 或发送 API 调用。

## 3. 焦点、光标与滚动

- `focusComposerSoon` 用两层 `requestAnimationFrame` 等组合器完成渲染／分支切换；对 `.composer-input` 调用 `focus({ preventScroll: true })`，把 selection 置为 `(0, 0)` 并把 textarea 的 `scrollTop` 归零，让 272 字符任务从第一句开始显示。用户可用方向键、移动光标或输入修改；不改写模板文本。
- 将 `.composer-area` 以 `scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })` 滚入视口，保留标题和必要上下文，不强行居中到陌生的位置。真实测量：1440×900 免费首屏滚动 3px，1400×804 滚动 38px，390×844 滚动 212px 后组合器／文字区／发送按钮完全处于视口，点击区域中心由 `elementFromPoint` 命中自身。滚动会改变可见区域，手机顶部会话头像区域可能滚出视野；可用原生滚动回去，不是丢失信息。
- 真实硬刷新验证：首项任务以用户本地草稿恢复，焦点在 body、`scrollY=0`，不重播动画或重新聚焦；本地草稿可用已有「清除本地草稿」恢复。此为一次交接表现，不是持续自动滚动或跟随。

## 4. 成功反馈不遮挡主要操作

真实截图巡看发现，原模板创建和会话创建各发一条 success toast，固定在右下角的三秒多提示会盖住刚露出的文字和「发送」／「添加图片」，移动端更会遮挡输入框。v4.92 的规则：`shouldToastAfterStarterCreation(starterPrompt)` 只在去空白后为空时返回 true；`Templates.tsx` 与 `NewSessionModal.tsx` 对非空首项任务不再发这两条重复成功 toast。已聚焦且完整可见的首项任务本身是结果确认；空任务／普通新建会话的既有提示保留。这里只收掉这一流程的重复浮层，没有全局重设 toast、减少错误反馈或声称所有页面都不存在浮层；其它页面 toast 的覆盖问题如被发现应分别验证。

## 5. 模块与职责

- `web/src/features/session/starterReveal.ts`：纯判断 `shouldRevealStarterPrompt` 与 `shouldToastAfterStarterCreation`，无 React／网络副作用，便于证明边界。
- `web/src/features/session/useSessionController.ts`：ref 保存首次交接、effect 按已加载会话判断一次并调用 `focusComposerSoon`；`useSessionDraft` 与 `SessionDetail` 继续负责草稿和一次性的 route state。
- `web/src/pages/Templates.tsx` 与 `NewSessionModal.tsx`：在带预填任务时把确认交给草稿而不是浮动成功层；不改变后端创建、导航参数或空会话语义。
- 无服务端改动：没有新增 API、字段、表、ENV、Runtime、模型调用或依赖。

## 6. 边界与未承诺

只对由模板／首项任务向导带来的全新有效会话生效；从会话列表普通新建、恢复的本地草稿、已归档、已终止或加载失败都不自动滚动。不会自动发送、创建 turn、写规范事件或计费。不保证任意超大字号、浏览器缩放或极小／横屏视口无需滚动，不负责跨设备保存。任务仍由用户确认；模型是否理解任务与回答语义正确性不在本决定的范围。

## 7. 验证

真实 Chrome159（加固生产构建）三视口各 27/27：桌面 1440×900、短桌面 1400×804、手机 390×844。判据包括完整原文与字符数、焦点、选择区／textarea scrollTop、几何可见性、点击中心命中、`toastVisible=0`、真实插入后备两段内容正确、API 回读空闲零事件／credits／账本、刷新后本地草稿与无焦点跳转，以及自建会话和 Agent 清理。每视口六态 axe `violations=[]`、`violationNodes=0`，但 color-contrast `incomplete` 节点仍有（桌面 18／2／0／3／3／3，短桌面 20／1／0／5／5／5，手机 17／1／1／2／2／2），不当作通过或 WCAG。三个脱敏 JSON 报告与 18 张终态截图归档于[验收报告](../verification/acceptance-report.md)下方当前 v4.92 段及[证据图库](../verification/evidence-gallery.md)。