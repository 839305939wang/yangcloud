# 会话级原生联网工具：只追加给未来回合的显式选择

> 2026-12-23 · v4.67.0 · 相关：[ADR-0091](../decisions/0091-session-web-tools.md) · [API 参考](../reference/api-session-web-tools.md) · [验收报告](../verification/acceptance-report.md) · [v4.65.0 原生工具](./native-web-tools.md) · [证据图册](../verification/evidence-gallery.md)

## 问题与边界

v4.65.0 把 `WebSearch` 与 `WebFetch` 加进新建 Agent 默认值，同时不自动迁移已有 Agent 的冻结工具快照。旧 Agent 会话因此缺少原生联网能力，但只为了多给当前会话两项工具就发布新 Agent 版本会波及其他会话。本轮添加一个默认关闭的会话级设置，把缺少的两项工具在宿主下发定义时追加，不写回 Agent，也不改变任何已经发生的事件。

```mermaid
flowchart LR
  A[Agent 冻结工具快照] --> R[enabledToolNames + 会话标志]
  S[(sessions.web_tools_enabled 默认0)] --> R
  R --> M{direct / recap / 无工具收尾?}
  M -- 是 --> N[不下发任何定义]
  M -- 否 --> D[TOOL_DEFINITIONS 过滤；缺失的 WebSearch/WebFetch 被追加]
  D --> E[Environment 允许网络时 Runtime 可调用原生工具]
  E --> V[规范 tool_use / tool_result / agent.message]
```

## 数据与有效工具集

- `server/src/db.ts`：`sessions` 新列 `web_tools_enabled INTEGER NOT NULL DEFAULT 0`，由 `ensureColumn('sessions', 'web_tools_enabled', 'INTEGER NOT NULL DEFAULT 0')` 兼容旧库。既有记录取默认关闭，无回填开启；`server/src/serialize.ts` 在公共会话输出布尔 `web_tools_enabled`。
- `server/src/session-web-tools.ts`：`normalizeSessionWebTools(value)` 只接受原生布尔值 `true`／`false`，数字、字符串、`null`、对象或数组均为 `invalid_web_tools_enabled`。`addSessionWebTools(agentTools, sessionEnabled)` 仅在 `1`／`true` 时按 `SESSION_WEB_TOOL_NAMES = ['WebSearch', 'WebFetch']` 次序补缺失项，返回新数组，不删除、替换或重排原 Agent 工具。
- `server/src/runner.ts`：无工具姿势仍先关闭所有定义；其余回合先对 Agent 冻结快照生效的 `enabledToolNames(agent)` 追加，再过滤宿主定义。已经包含两项的 Agent 不重复添加；只有一项的旧 Agent 只补齐另一项。会话标志是资格而非激活保证：答复方式为 `direct`／`recap` 或进入无工具自动收尾时一律不下发；Environment 网络禁用时 Runtime 请求不能成功。
- 每轮从持久快照与当前会话设置推导，标志在下一个可联网且有工具资格的回合生效。已生成的系统提示、模型消息、工具定义与回包均不重写；没有给会话发送任意工具列表的新输入字段。

## 更新契约与呈现

仅使用既有 `POST /api/v1/cloud/sessions/:id`。会话写入口先保证归属与未归档／未删除，再严格校验布尔值，随后要求会话空闲且不存在活动回合；失败无部分更新。轮中 `409 conflict_error / session_busy`，原文「本轮尚未结束，暂时不能调整本会话联网工具。请等待智能体完成后再试。」。相同值不触碰 `updated_at`、不发事件；真实切换才写库、追加一条带生效 `web_tools_enabled` 的 `session.updated` 并走既有 Webhook。混合补丁沿用其他字段的守卫与一次更新规则。

浏览器端 `web/src/features/session/sessionWebTools.ts` 的 `agentWebToolsAvailability(agent)` 识别旧快照的工具定义形状，`sessionWebToolsCopy(agent, enabled, saving)` 产生继承／追加／开启／保存中文案。`SessionResponseMode.tsx` 在答复方式 `Select` 旁渲染原生 `.session-web-toggle`：`aria-pressed` 反映本会话追加状态，`aria-busy` 与 `disabled` 覆盖保存中，`aria-describedby` 指向单独的范围与限制说明，错误用 `role=alert`。Agent 已同时提供两项时只显示非交互的「Agent 已含联网」，不提供假开关。`useSessionController.ts` 在空闲且未发送时 POST 切换、合并返回会话并给出真实成功或失败消息，保存后按需恢复键盘焦点；事件流中的 `session.updated` 也同步标志。

## 验证、边界与证据

`tests/session-web-tools.test.ts` 的 **10 项**检查组验证严格校验、追加与部分继承、SSR 控件、真实隔离 HTTP/SQLite 默认值、更新事件与时间、幂等、轮中／终止／归档／跨工作区守卫，不发起任何外部模型调用。全量 `pnpm verify`：**488 项自动检查／219 TS/TSX 模块／219 节点／0 环／0 层违规／Session 组合 59 模块／Vite1976**。

真实 Chrome159 对加固生产自有隔离 QA Agent（冻结六项工具、OpenCode Go Flash、Environment 允许网络）实测两视口，各 **38/38**、合计 **76/76**。桌面开启后真实首回合 3 次模型调用记录 0.31 credits，成功调用恰为 1 次 `WebSearch` 与 2 次 `WebFetch`，回答下方显示 6 个规范记录来源；手机首回合 2 次调用记录 0.16 credits，成功调用同为 1 次搜索与 2 次读取原文。随后两视口关闭、硬刷新仍为关闭，真实后续答复零工具调用、各记录 0.09 credits，Agent 仍为原版本六工具，会话事件没有额外工具调用，切回开关前也没有触碰原草稿。归档 13 PNG＋2 脱敏 JSON；所有已扫 axe 状态 `violations=[]`，但保留的 `color-contrast` incomplete 节点绝不算通过或 WCAG。

限制：仅单机持久布尔选择；不是多租户角色级联网政策、管理员强制开关、预算封顶或沙箱网络隔离增强。没有批量迁移、按模型区分、会话复制继承或轮中切换；Bash 在 Environment 允许网络时原本就可以访问网络。检索和正文仍为第三方与公开网页的尽力读取，来源事实和回答语义未经认证。见[脱敏桌面证据](../evidence/v4.67.0-session-web-tools-desktop-live.json)与[脱敏手机证据](../evidence/v4.67.0-session-web-tools-mobile-live.json)。