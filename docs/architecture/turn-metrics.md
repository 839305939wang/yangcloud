# 每轮结束后的三项事实：从事件账本到会话页脚

> 适用 **v4.43.0** 的结束指标基线与历史时间补全；v4.44.0 已在此之上加入忙碌时的实时投影，当前行为以[实时进度架构](./live-turn-progress.md)为准，本页保留结束口径与证据。
> 适用 **v4.43.0**。实现：`web/src/features/session/turnMetrics.ts`、`ChatTimeline.tsx`、`ChatEventItem.tsx` 与 `server/src/events.ts`。决策背景见 [ADR-0067](../decisions/0067-turn-metrics.md)，最终实测见[验收报告](../verification/acceptance-report.md)及[脱敏证据](../evidence/v4.43.0-turn-metrics-live.json)。

## 1. 问题与边界

侧栏的 Credits 是会话累计值，用来回答「这段会话总共花了多少」。它不回答「刚才那一轮为什么等了这么久」「一句简单咨询为何费用不低」。如果用户刷新，内存中的计时也会遗失。本功能把已经存在的 canonical 事件投影成每轮页脚：**整轮实际经过时间、已记录的模型调用次数、已记录的模型费用**。

它不更改 Runner、模型调用、账本、预算或消息正文，不增加会话表列/统计表/后台聚合、HTTP 路由、环境变量或依赖。页面拿到本轮 idle 及之前的完整事件窗口，就能重建历史页脚；它是展示层投影，不是新的权威账单或性能数据库。

## 2. 输入：两个边界与中间的已结算调用

`turnMetricsByEvent(events: ApiEvent[]): Map<string, TurnMetrics>` 按数组顺序扫描。`TurnMetrics = { durationMs: number; credits: number; modelCalls: number }`。每个回合的状态机如下：

| 遇到的事件 | 活跃回合中的处理 | 非活跃状态下的处理 |
| --- | --- | --- |
| `session.status_running` | 保留本轮最早的开始时间，不因重调度后的再次 running 而从零计时 | 用 `processed_at ?? created_at` 建立起点，清零本轮计数器 |
| `span.model_request_end` | `modelCalls += 1`；若 `model_usage.credits` 是有限正数或非空数字字符串则累加 | 孤立记录不进入任何页脚 |
| `session.status_idle` | 用结束时间减起点，非负后连同调用次数/费用绑定到 **该 idle 的 event.id**；随后总是清零 | 没有已加载起点时不生成 0 毫秒假页脚 |
| 其他事件 | 不改变计时，不重置计数 | 忽略 |

因此单位是一整个用户轮次，不是一次模型请求，也不是一个工具调用。重试会有多条 `span.model_request_end`；每一条在活跃区间内的结束记录计一次调用，其已记录模型费用正常相加。失败结束记录若带 credits 被记录，就按实计入；记录为 0 不会伪造花费。费用保留到微额精度（乘 1e6 后四舍五入），显示才取两位小数。计数来源是「已写出 end span 的尝试」，不能用来证明 provider 总共收到了多少网络尝试；没写出结束记录的中断不会凭空计数。

`numericCredits` 只接受有限正数（number 或非空数字 string），其他一律贡献 0；`timestamp` 只接受可被 `Date.parse` 解析的非空字符串，否则 `null`。畸形计时不产出页脚。`credits` 只来自模型结束事件的 `model_usage.credits`，**不是** 把 `session.usage.total_credits` 差分后塞给每轮，也不推算未结算金额、不重要求所有终态都为成功，不混合 sandbox_runtime/tool credits。最终累计仍看服务端会话快照与使用账本。

## 3. 历史与实时为何都能得到时间

只靠 SSE 实时的 `processed_at` 无法恢复历史页脚。v4.43 前，`events` 表的正常行已有 `created_at`，但读取接口并不总把它作为公共事件的顶层时间返回。本次在 `server/src/events.ts` 的 `publicEventFromRow(row)` 统一：若 payload 已自带 `processed_at` 就保留，否则在行有 `created_at` 时补为 `processed_at`。新建事件和 `appendEvent(..., {processed:false})` 的语义不被重写。

普通事件分页列表、按 Last-Event-ID 游标补发/继续、以及使用相同行映射的历史视图由此得到一致字段。`GET /api/v1/cloud/sessions/:id/events/stream` 的实时帧仍按原样送达；这只是公共事件载荷新增可选时间字段，持久类型/seq/正文/顺序不变，也没有数据库迁移。若旧记录既没有 payload 时间又没有 `created_at`，就保持缺席，不拿浏览器当前时间补齐。`processed_at ?? created_at` 的回退也适应 API 客户端拿到较早收到的公共事件对象。

这修正了此前「历史通常只有 id/type，没有处理时间」的文档/契约缺口；契约测试现在实际读取第一页、零基分页偏移后的页与 Last-Event-ID 回退，确认同一正常事件的时间存在且相同。

## 4. 从事件到页面

1. `useSessionController` 持有会话、canonical 事件和瞬时流。历史刷新/加载更早会替换或扩展事件窗口；`ChatTimeline` 通过 `useMemo(() => turnMetricsByEvent(events), [events])` 重新投影，因此刷新同样有页脚，如果加载更早把 running 带回来也能补全先前缺起点的页脚。
2. 时间线由 `groupSessionActivity` 把工具对折叠成执行摘要，再把每个 idle 的指标仅传给该 idle 对应的 `ChatEventItem`：`metrics={turnMetrics.get(entry.event.id)}`。页脚不依附于消息气泡，不因 Markdown 或活动分组而重复。
3. idle 分支仍保留原分隔条（包括停止原因、取消、预算提示）。在其下加 `p.role=note` 与可读 `aria-label`：`本轮用时 X · N 次模型调用 · 模型费用 Y.zz credits`。时钟图标 `aria-hidden`；视觉为绿色系小字、数字加粗、居中三项。分隔点只作视觉分隔，屏幕阅读器读取整句。
4. 非 idle 事件没有该页脚；进行中不会显示尚未结算的部分指标。若后续新事件 scroll/resize 引起布局，页脚跟随正常时间线流；不需单独请求，不在 localStorage 保存第二份数字。

### 格式与可访问性

`formatTurnDuration(ms)` 对负数/非有限值回退 0。小于十分钟的区间以 0.1 秒精度显示（例如 `4.0 秒`，内部按 `Math.round(ms/100)/10`）；更长以整秒显示为分钟/秒（`1 分 5 秒`），超过一小时为小时/分钟（`1 小时 2 分`）。计时起点/终点均为事件记录时间，不是浏览器本地消息草稿时间。`turnMetricsSummary(metrics)` 组装与可见文本相同的整句，供 aria-label。费用固定两位小数是便于阅读，不应当从中反推出精确账本。桌面与手机采用 flex-wrap，手机允许三项换行而不产生横向页面溢出。

CSS 位于 `web/src/styles.css` 末尾的 v4.43 范围，主要选择器 `.chat-turn-end`、`.chat-turn-metrics`、`.chat-turn-metrics b`、`.chat-turn-metrics-dot`；不改变旧分隔条、按钮、复制、预算、答复方式或终端样式。

## 5. 与相邻机制的关系

- **停止原因与页脚独立。** 原 `stopLabel` 仍说明是否 `end_turn`、预算、步数、取消、故障等；页脚只报告观测值。它不把失败轮说成成功，也不因为 `stop_reason` 为 `error`、`budget_reached` 或 `cancelled` 就隐藏实际消耗。
- **有界收尾与重试。** 收尾校验产生的失败结束记录计入尝试与已经确认的模型费用；重试不会重置本轮起点。询问是否继续的回答入口和答复方式控件仍只影响下一轮行为，不读取此投影作调度。
- **预算。** 软上限与调用前检查规则保持原样；页脚显示的是已记录结果，不会阻止调用、预测费用或修正一次调用可能略超上限的事实。会话累计仍用侧栏信用数。
- **复制与隐藏历史异常。** 页脚不是消息正文，不参与复制回答/代码块；隐藏的协议泄漏答复依然是不可复制的旧记录。没有新 SSE 更新事件。

## 6. 兼容性与限制

新增可选 `processed_at` 是向后兼容的附加字段；旧客户端可忽略。事件源权威、append-only、租户过滤未改变；只在既有 session 路由的读取映射补时间，不暴露跨租户信息。

若事件窗口截断、历史缺 running/idle 或时间损坏，投影宁可不显示，不展示「0 秒、0 次、0 费用」误导；加载更早历史后可能自然出现页脚。孤儿 span 被忽略。时钟为显示自然经过时间，非排他 CPU 计时、非 provider 延迟分位、非 SLA；调用不含未写出结束记录的中断，费用只限模型且依赖服务端已经记账。工具/沙箱费用、跨轮分页统计、CSV 导出、指标预测未做。

## 7. 验证与实测

- `tests/turn-metrics.test.ts` 六项纯逻辑/SSR 检查：多回合与孤立 span 分离、重调度同轮及失败/成功用量、缺失时间/畸形值的保守处理、时长与摘要格式、完整 idle 页脚与无 metrics 时不加页脚。
- `tests/contract.test.ts` 共 31 项，覆盖历史列表/分页与游标的事件时间。一次仅有测试期望错误的失败定位到分页参数是零基偏移，修正为断言第二行后全绿；没有为了迁就错误测试改产品行为。
- 全量 `pnpm verify`：**325 项、179 个 TS/TSX 模块/179 节点/0 环/0 层违规、Vite 1943**。最终构建 assets 为 `index-BFSWlBBx.js`（1,052.05 kB，gzip 312.55 kB）与 `index-yLn5zLJT.css`（301.47 kB，gzip 58.58 kB）；只有既有 >500 kB chunk 提示。
- 真实 Chrome159、1440×900 与 390×844，对自有 QA 会话/Agent 使用代表模型 DeepSeek-V4.1-Flash，不修改真实用户会话。实际流程是首轮按请求调用 Bash 输出 `V443_COST_OK 42`，下一轮简短无工具咨询。
- 最终 **27/27** 项浏览器断言通过（桌面 19、手机 8），包括首轮 `本轮用时 11.1 秒 · 2 次模型调用 · 模型费用 0.04 credits`、次轮 `本轮用时 4.4 秒 · 1 次模型调用 · 模型费用 0.03 credits` 的独立页脚、刷新后历史仍显示、无横向溢出，以及手机页脚可读。五次 axe 扫描都 `violations=[]`，但桌面首轮/次轮与手机最终三组仍有 serious `color-contrast` incomplete（分别 16、21、10 节点）；incomplete 保留原值，绝不记作通过或 WCAG 合规。
- 用真实模型/真实浏览器发现的缺陷是初版只依赖实时事件时间，刷新后页脚消失；后由公共事件时间契约修复，最终截图/JSON 是修复后的持久回归。初跑失败仅用于定位，不进入通过率。
- 原始证据：`docs/evidence/v4.43.0-turn-metrics-desktop-turn1.png`、`…-desktop-turn2.png`、`…-mobile-persisted.png` 与 `v4.43.0-turn-metrics-live.json`（脱敏包含原始答复、结束时间、credits、检查列表、axe incomplete 与边界）。
