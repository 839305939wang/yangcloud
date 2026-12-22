# 运行中的本轮实时进度：只报告已经发生的时间与动作

> 当前：v4.44.0（2026-12-22）· 相关：[ADR-0068](../decisions/0068-live-turn-progress.md)、[每轮结束指标](./turn-metrics.md)、[前端架构](./frontend-architecture.md)、[验收报告](../verification/acceptance-report.md)

## 1. 问题与边界

v4.43.0 的结束页脚回答「这轮一共花了多少」。从首次模型调用到最终答复之间，用户仍需等几十秒，旧工具栏只有静态忙碌或重试文案。此功能在忙碌时增加秒表和已记录的进展，让等待可解释；**它不是进度百分比、完成 ETA、费用估算或任务成功判断**。v4.44.0 不新增 API、事件、表、Runtime、模型、预算或计费变化。

```text
canonical events（已加载）
  session.status_running（本轮首次，记录时间为起点）
  → span.model_request_end（收到并持久化后才算已记录调用）
  → agent.tool_use（调用已开始）
  → session.status_rescheduling（不重置）
  → session.status_running（同轮重试，不重置）
  → session.status_idle（隐藏实时条，交给结束投影）

工具栏 busy=true 且投影非空 → RunningTurnClock（每秒读墙钟）→ LiveTurnClock
工具栏 busy=false → 原来的空闲提示；不保留计时器；已有页脚照旧
```

## 2. 两个独立投影

`web/src/features/session/turnMetrics.ts` 保留 v4.43 的 `turnMetricsByEvent` 与格式器，同时导出：

```ts
export type LiveTurnProgress = { startedAt: number; modelCalls: number; toolCalls: number }
export function activeTurnProgress(events: ApiEvent[]): LiveTurnProgress | null
export function liveTurnSummary(progress: LiveTurnProgress, nowMs: number): string
```

投影按 canonical 事件顺序扫描：尚未看到 running 时忽略其它事件；首次 `session.status_running` 取 `processed_at`，缺失时回退 `created_at`。若该值无效，不建立伪起点；若之后再有带有效时间的 running，才以它为起点。每遇到活动轮次内的 `span.model_request_end` 加 `modelCalls`（没有成功/费用门槛，因为它是已记录的一次模型调用结束）；`agent.tool_use` 加 `toolCalls`。再次 running 不覆盖起点。idle 无论是否带有效时间都将活动状态清空，返回 null。完成页脚仍由另一个函数在 idle 的确认下产生，两者不互相写状态。

`liveTurnSummary` 调用 v4.43 的 `formatTurnDuration`：`max(0, nowMs - startedAt)` 不足一分钟按 0.1 秒四舍五入，并显示为「本轮已进行 12.3 秒」。只有计数大于零才追加「 · N 次模型调用」「 · M 项工具操作」。非有限时钟值按 0 处理，不输出 NaN 或负等待。不显示 credits。

## 3. 运行时刷新与 React 接线

`SessionChatToolbar.tsx` 现由 `SessionDetail` 传入 `events={c.events}`。`RunningTurnClock` 以 `progress.startedAt` 为启用依赖：立即执行一次 tick，并 `window.setInterval(tick, 1000)`，卸载或起点变化清理 interval。回调内重新读取 `Date.now()`，所以浏览器后台限频后回到前景只显示实际经过，而不是累计漏掉 tick 的错误时间。父层仅在 `busy` 时计算投影：

- `busy=true` 且投影存在：保留既有转圈图标与工作/重试文案，旁边渲染 `LiveTurnClock`。工具运行、模型调用中和 rescheduling 都可见；出现重试时计时不清零，已有工具数保留。
- `busy=true` 但已加载历史缺少有效起点：仍显示既有忙碌文案，不渲染 LiveTurnClock，不猜测起点。
- `busy=false`：卸载计时组件，只显示既有空闲文案；已结束的 v4.43 `role=note` 页脚继续显示在各自 idle 分隔条下。

`LiveTurnClock` 位于 `SessionChatToolbar.tsx`，props `{progress,now}` 的纯渲染返回 `<span className="stream-live" role="timer" aria-live="off">…</span>`。整个根是 `.stream-live-running` 横排容器（允许换行）并保留 `.stream-busy`。每秒更新不主动向读屏器播报，用户需要时可读当前文字。

## 4. 视觉与响应式

复用暖白墨绿控制台。`.stream-live` 是带小绿点的次要文字（11px、行高1.55、等宽数字），与原有琥珀色等待/重试图标和文字分开；不占据新的浮层，不遮住输入区。桌面同一行空间不足可整段换行；手机媒体查询收紧为10.5px和间距，工具计数以词为单元换行，实测外页横向溢出为0。不是独立抽屉或通知，也没有在运行中增加费用或其他控件。

## 5. 与现有机制的关系

| 机制 | 关系 |
|---|---|
| v4.43 结束指标 | 时长口径沿用，实时条在 idle 消失，之后仍用原 `role=note` 页脚；实时条不计算费用。 |
| session.status_rescheduling | busy 仍真，显示重试文案+持续计时；同轮不重置起点或累计已发生动作。 |
| 真实 `span.model_request_end` | 服务器收到模型结果而记下的结束尝试；成功标的失败尝试也可计入调用次数，费用仍以服务器记录为准。 |
| `agent.tool_use` | 已开始的工具调用数，不是成功数、结果数或外部网络请求数；at-least-once 重放可能反映在 canonical 历史。 |
| 刷新/重连 | 页面重新加载后从已读取的 canonical events 再投影；没有本地开始时间所有权，不依赖 SessionStorage。 |
| 实时 SSE 增量 | 不直接改计时或计数，只触发 canonical events 更新；未保存的流片段不进入统计。 |

## 6. 限制

- 墙上时钟显示假设浏览器端与服务端时间基本同步；存在时钟偏差就会偏大或偏小，不是服务端推送的倒数。
- 没有真实运行边界时保守不显示秒表；历史没有处理时间并非伪造 0 秒。首次加载之前已开始的时间和未取到的最后一个调用无法凭空补全。
- 结束时以实际回落的实时状态为准；轮询/SSE 之间的最后一个短暂状态不制造历史。调用次数是模型结束记录，不能推出剩余步骤数；工具数不是任务进度百分比。
- 不做运行中 token 估算、预计费用、预计完成时间、模型间延迟比较、跨会话排行或后台通知；保持单机浏览器展示。
- 自动测试是纯投影与SSR，不是每个浏览器的实时行为或读屏器实测。

## 7. 验证与证据

- `tests/turn-metrics.test.ts` 9 项：原6项完成页脚/时间/舍入；新增3项投影计数与 idle 清零、零值省略和分钟边界、SSR LiveTurnClock 与工具栏忙碌/重试/无边界/idle。`pnpm verify` exit0：328项、179模块/179节点/0环/0层违规、Vite 1943 modules。
- 真实 Chrome159.0.8154.110 对自有 QA 会话、代表 OpenCode Go DeepSeek-V4.1-Flash 和真实 Docker Bash。桌面17/17，手机17/17，共34/34。首轮三个5秒 Bash 严格串行，结束为4个已记录调用、3项工具、25.6秒、`.06 credits`；手机开始另一轮1工具/2调用/8.3秒/`.04`，总累计`.10`，前页脚`.06`保持。运行中几何与溢出、至少两次计时变化、计数单调且不超最终记录均已验证。
- 四个 axe 状态 `violations=[]`，但仍各有 serious `color-contrast` incomplete：桌面运行中7/结束16，手机运行中14/结束15节点；不把 incomplete 算通过或 WCAG。测试时 axe 前后确认仍忙碌，不能拿结束截图当运行中审计。
- [脱敏完整实测](../evidence/v4.44.0-live-progress-live.json)：`v4.44.0-live-progress-desktop-running.png`、`desktop-final.png`、`mobile-running.png`、`mobile-final.png`；[证据图库](../verification/evidence-gallery.md)可浏览。
