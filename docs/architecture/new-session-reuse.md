# 新会话再问：纯前端的提问复用流程

> v4.73.0 · 相关：[ADR-0097](../decisions/0097-new-session-reuse.md)、[验收报告](../verification/acceptance-report.md)、[前端架构](./frontend-architecture.md)

## 入口与判断

`ChatEventItem.tsx` 对可读的规范用户提问渲染原生 `新会话再问` 动作。仅当动作由会话控制器提供、提问文字非空且没有附加图片时出现（仅文字；纯图片或含图片的混合提问不显示，归档或终止的只读会话仍能复用文字）。既有「重新编辑」只编辑当前会话草稿，二者是不同动作。

## 从确认到新上下文

1. `useSessionController.ts` 中的 `startNewSessionQuestion` 只保存待确认文字，打开 `NewSessionReuseDialog.tsx`，不创建会话。
2. 确认框由共享 ConfirmModal 实现，披露不继承原对话、回答、工具结果或文件，说明只预填且仍需手动发送、不会自动调用模型；`newSessionQuestionPreview` 至多显示 180 个 Unicode 字符并说明完整 233 字符可在新建后检查。仍有运行中回合时提示原回合继续运行，取消不创建任何东西。
3. 确认调用 `newSessionReuseNavigation`：进入既有 `/sessions?new=1&agent=…&environment=…&memory=…`，通过只含完整原文字与来源标题的路由 state 复用既有 NewSessionModal，不新增路由或后端字段。`newSessionInitialSelection` 仅预选仍可用且未归档的 Agent/环境及已有记忆，缺失时安全回退；用户仍能改写智能体、环境、记忆、标题与预算。
4. 点击「创建并开始」只走既有 POST 创建普通空闲会话。`NewSessionModal` 显示有界节选、来源会话标题、完整字符数与手动发送说明；创建后交回现有会话输入框和本地草稿机制。不会触发发送事件、回合、模型调用或费用。

## 状态、草稿与边界

- 输入框由既有会话草稿按会话分开保存；回到原会话单独恢复原草稿，原会话规范事件、回合、模型设置和归档状态不变。
- 新会话的完整提问是普通可编辑草稿：可改写、继续添加或清空；硬刷新后从当前浏览器恢复。
- 纯前端不修改后端 API、表结构或 Runtime；不是会话分叉、上下文复制、批处理、定时重发、自动发送、模板或跨设备同步。
- 「新会话再问」只复用文本；原回答正确与否不作判断。视觉仍沿用暖白/墨绿控制台与共享弹层，手机新动作 ≥44px。

## 自动化与实测

`tests/new-session-reuse.test.ts` 覆盖默认选择安全回退、URL/状态、Unicode 字符数与有界预览、确认内容、文字/含图片分支和静态接线。最终全量验证输出见验收报告。真实 Chrome159 自有隔离 QA 夹具：桌面1440×900、手机390×844各 37/37、五态 axe violations 均为零，但 color-contrast incomplete 节点如实保留（桌面19/1/0/5/18；手机12/5/1/3/12），绝不当通过或 WCAG。原会话规范数据哈希前后相同；新会话事件/回合/用量为零；浏览器只有一次创建会话的 POST。没有新的模型调用。