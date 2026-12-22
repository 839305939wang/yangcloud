# 运行中的已记录模型费用：从结束记录到等待时的进度条

> 产品版本 **v4.46.0** · 2026-12-22 · 返回 [文档中心](../README.md) · 相关：[实时进度](./live-turn-progress.md)、[每轮结束指标](./turn-metrics.md)、[轮次流程](./runtime-flows.md)、[ADR-0070](../decisions/0070-live-recorded-costs.md)、[验收报告](../verification/acceptance-report.md)

## 1. 问题与边界

v4.44.0 的等待条只报告用时、已记录调用结束次数和已开始工具数；v4.43.0 的金额要等 `session.status_idle` 才会出现在回合页脚。两者都刻意避免估算，但长回合运行到一半时，用户只能在侧栏看到包含旧回合的累计数，或等全部结束。

v4.46.0 把“本轮已经记账多少”放到运行中。数据不来自新接口，而是浏览器已经订阅的 canonical 事件：模型请求结束且用量被写入的 `span.model_request_end` 携带 `model_usage.credits`。显示值只汇总截至当前已看到的本轮结束记录；在途调用、尚未写出的调用与未来预计消耗都不在其中。

## 2. 投影与口径

实现：`web/src/features/session/turnMetrics.ts`。本轮没有改服务端事件、账本或 Gateway。

```ts
type LiveTurnProgress = {
  startedAt: number;
  modelCalls: number;
  toolCalls: number;
  credits: number;
};

activeTurnProgress(events: ApiEvent[]): LiveTurnProgress | null;
liveTurnSummary(progress: LiveTurnProgress, nowMs: number): string;
```

`activeTurnProgress(events)` 对已有事件做一次有序投影：

| 事件／条件 | 投影动作 |
|---|---|
| 起点前、或起点后已经 idle | 忽略／清空、不猜本轮开始 |
| 本轮第一次有效 `session.status_running` | 以其 `processed_at ?? created_at` 记录 `startedAt`；后续重调度 running 不重置 |
| 本轮内 `span.model_request_end` | `modelCalls += 1`，并累加符合数值口径的 `model_usage.credits` |
| 本轮内 `agent.tool_use` | `toolCalls += 1`（与旧进度一致，是开始数，不是成功数） |
| `session.status_idle` | 返回 null；所有计数与累计金额先清空，下一轮重新算 |

credits 使用既有的 `numericCredits` 边界：只接受有限的非负数值（含数值字符串）；布尔、数组、null、非数、负数不作为已记录金额并忽略。每次加法后按六位小数归并，避免浮点尾差。若完全没有有效起点，即使有费用或调用记录也返回 null；缺少完整边界的旧历史不能假装实时轮次。

显示时 `liveTurnSummary` 将最终金额格式化为两位小数（分币显示，**不是**新账本精度）。有三条独立显示规则：

- 时间总是存在；0 次调用、0 项工具则省略对应分句。
- `modelCalls > 0` 时一定追加 `已记录模型费用 N.NN credits`，包括累计为 `0.00` 的情况。有工具开始但尚无结束调用时不显示金额分句，余额栏可以用 `credits` 字段保存零值。
- 已结束且记录正费用的失败／重试记录与成功记录同样入累计；一只尚未结束的在途请求既不计入调用数也不计入费用。

示例：`本轮已进行 4.0 秒 · 1 次模型调用 · 1 项工具操作 · 已记录模型费用 0.03 credits`。这是文本，不是新的可视化计价模型；显示用累计不等于会话总账，也不用累计差分或工具／沙箱额度。

## 3. 从 SSE 到等待条

```text
Runtime 写出 span.model_request_end(model_usage.credits)
        ↓ 持久事件 / SSE
useSessionController 更新 events（canonical）
        ↓ useMemo
SessionDetail → SessionChatToolbar(busy, events)
        ↓ activeTurnProgress(events)
RunningTurnClock 每秒更新 nowMs → LiveTurnClock
        ↓ liveTurnSummary(progress, now)
role=timer aria-live=off 含“已记录模型费用”
        ↓ session.status_idle
running 条消失；每轮 role=note 页脚仍按完整结束集合计算
```

`SessionChatToolbar.tsx` 的 `LiveTurnClock` 只渲染给定的 `progress` 与 `now`；`RunningTurnClock` 的每秒计时不重新请求服务端，也不自行累计费用。费用数值只有新 canonical 结束事件进入 `events` 后才改变。工具与模型事件可能在同一个网络批次到达，读屏器不会因 `aria-live=off` 被每秒打断；屏幕可读文本随刷新自然更新。手机由既有工具栏 CSS 在390px内折行，没有为长金额添加新的弹层或堆叠卡片。

## 4. 与已完成页脚和预算的关系

| 场景 | 运行中 `role=timer` | idle 后 `role=note` |
|---|---|---|
| 执行任务，3 个串行工具，4 次成功结束 | 每次结束后调用累计增加，且显示上一段已记录金额 | 显示整轮 elapsed、所有结束次数、总模型 credits |
| 咨询无工具，单次成功结束 | 有调用结束才出费用，不显示在途预估 | 正常轮次页脚按同一账本计算 |
| 失败后重调度，已有带正费用的失败结束记录 | 该记录已入结束计数和金额，重调度不把累计重置 | 结束时页脚使用所有结束记录；失败的零额保留零额 |
| 页面重新加载／后台后回来 | running 时从历史 canonical 重建已记录部分 | 页脚仍从完整 canonical 重建 |
| 取消但未写出结束记录 | 不估算，可只有用时 | 既有口径显示已写出的调用和费用，可能 0；不等于外部绝未收费 |

本次不改 `runner.ts`、`sandbox/runtime/agent-runtime.mjs`、账本 schema、Gateway 或预算判断；没有“在到达预算时中断在途调用”、预扣、退费或额度预留。用户看到已记录金额增长不会改变何时允许发起下一次调用。金额仅为模型记录费用，不含工具／沙箱或额外提示词辅助调用；也不是 provider 最终发票。

## 5. 实现文件

| 文件 | 职责 |
|---|---|
| `web/src/features/session/turnMetrics.ts` | `LiveTurnProgress` 加入 `credits`，运行中事件投影和文案；不新增全局 store |
| `web/src/features/session/SessionChatToolbar.tsx` | 既有 `LiveTurnClock` 直接呈现新文案；保持计时器、可访问性与布局 |
| `tests/turn-metrics.test.ts` | 9 项纯逻辑／SSR 检查中纳入运行中费用累计与格式边界（检查块数量未变） |
| `package.json`、`server/src/version.ts` | 产品版本 4.46.0；不新增配置或第三方依赖 |

无数据库迁移：旧会话的 `span.model_request_end.model_usage.credits` 已经是可读历史证据。无新 HTTP 路由、响应字段、持久事件类型、SSE 帧、权限或租户查询；API 客户端忽略本前端展示即可。滚动升级不需同时更改宿主与 Runtime，旧前端继续没有实时金额，旧宿主已有 full end 的 credits。

## 6. 真实验收

自有 QA Agent `b633d32e4a838ad091fa7626`（版本1，执行任务）、会话 `sess_2783f2db6006bfd164429d98`，代表模型 OpenCode Go DeepSeek-V4.1-Flash、真实 Docker。Chrome159.0.8154.110 两个视口，题目和用量见[脱敏证据](../evidence/v4.46.0-live-costs-live.json)。

- **桌面1440×900。** 第一轮要求三个串行 `sleep 5` 的 Bash。107 个采样中，运行中读取到的金额依次增加 `0.03 → 0.05 → 0.06 → 0.08`，与结束记录的 `.03 + .02 + .01 + .02 = .08 credits` 相符；`.03` 时该轮仍在执行后续步骤。最后 `end_turn`，用时32.9秒，4次结束调用、3次成功工具，真答复确认三个输出。idle 后运行条移除，页脚为“本轮用时 32.9 秒 · 4 次模型调用 · 模型费用 0.08 credits”。
- **手机390×844第二轮。** 同一会话要求一次 Bash `sleep 4`；运行中可读已记录 `.03`，随后 `end_turn`，总 elapsed 8.8秒，2次调用 `.03 + .02 = .05`，`V446_MOBILE_OK` 真工具结果。旧回合 `.08` 页脚保留，新页脚 `.05`，会话快照累计 `.13`。手机只有自然折行，没有横向溢出。
- **检查。** 两个视口各 18 项、共 **36/36**。新增核对将所见运行中金额与“相同已结束调用数量的 canonical credits 前缀”比较（不是只找数值格式）；仍检查单调计时与计数、role/aria、结束移除、最终用量账本与累计关系、旧回合保留、无浏览器错误。
- **可访问性。** 四个 axe 状态 `violations=[]`；但仍有 serious `color-contrast` incomplete（桌面运行7／结束16节点、手机运行14／结束15节点）。这些未通过，不宣称 WCAG 或真实读屏器实测；没有新增交互控件。
- **自动化。** `pnpm verify` exit0：按项目既定口径 **332 项**、**179** 个 TS/TSX 模块／节点、0 环、0 层违规，Vite **1943** 模块。`pnpm test:turn-metrics` 9项；最终产物 `index-4CjWGH6g.js`（1,054.74kB，gzip313.33kB）与 `index-UlGrR2Ym.css`（302.00kB，gzip58.69kB）。`tests/contract.test.ts` 31项、Runtime真实Docker25项等既有渠道继续通过。
- **归档。** `v4.46.0-live-costs-{desktop-running,desktop-final,mobile-running,mobile-final}.png` 与 `v4.46.0-live-costs-live.json`。本页所示阶段来自该次真实运行；全部清单与后续累计见[证据目录](../evidence/README.md)。

## 7. 边界

1. 只报告“已记录”，不保证当前金额是最终金额，也不估计在途或未来；外部计费或结算差异不在本投影能力范围。
2. 只覆盖模型 Credits；工具／沙箱 Credits 或其它用途不混入。账本为零不一定等于 provider 免费，取消失败前未写 end 也按已记录口径。
3. 金额来自浏览器可见事件，不从浏览器时钟猜、不在客户端修改账本；重放/订单幂等仍是既有服务端机制。
4. 计时按客户端实际钟追赶；费用金额只依赖事件内容，不依赖本机钟。无完整历史的旧会话不伪装实时。
5. 不添加费用告警、实时预算拦截、币种兑换、历史价格回溯、通知或图表；预算软上限、模型选择及后续用户体验保持既有边界。
6. 真实验收是一个代表模型、两视口、两轮；自动夹具覆盖多类畸形数据，但不遍历所有 provider 价格或浏览器/读屏器组合。
