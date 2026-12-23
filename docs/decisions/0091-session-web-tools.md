# ADR-0091：按会话追加原生联网工具，不改写冻结的 Agent

- 状态：Accepted（v4.67.0，2026-12-23）
- 相关：[架构](../architecture/session-web-tools.md) · [API 与会话行为参考](../reference/api-session-web-tools.md) · [验收报告](../verification/acceptance-report.md) · [v4.65.0 原生联网工具](0089-native-web-tools.md)

## 背景

v4.65.0 给新建 Agent 的默认工具集加入 `WebSearch` 与 `WebFetch`，但也明确保留已冻结的旧 Agent 工具快照。结果是一份既有六工具 Agent 启动的会话即使 Environment 允许联网，也没有原生检索与读取正文工具；为单次会话升级联网能力，只能整份修改并发布新 Agent 版本，改变之后所有使用该 Agent 的会话。会话级答复方式已能按需选择，却无法只给当前对话补齐这两项工具。

目标是在**不改写 Agent、不动已发生回合**的前提下，让用户明确为本会话选择是否给未来回合追加缺少的原生联网工具；默认关闭，不自动迁移旧会话。

## 决定

1. **独立、持久的会话级布尔选择**：`sessions.web_tools_enabled INTEGER NOT NULL DEFAULT 0`，通过既有 `POST /api/v1/cloud/sessions/:id` 的严格布尔字段 `web_tools_enabled: true | false` 修改。公共会话返回 `web_tools_enabled`，新会话及迁移后既有会话默认 `false`；创建请求不因此暗中开启，Agent API 与冻结快照不变。
2. **只追加缺失能力，不替换或重排**：`server/src/session-web-tools.ts` 的 `addSessionWebTools(agentTools, sessionEnabled)` 在会话标志为真时按 `WebSearch`、`WebFetch` 次序补入不存在的名称；Agent 原有工具、自定义顺序及已有同名工具保留。关闭只移除本会话追加的资格，不改写 Agent；若 Agent 自己已经提供两项工具，界面显示继承状态，没有可以重复追加的开关。
3. **有效集合在每回合重新推导**：`runner.ts` 在执行／咨询等非无工具回合以 `addSessionWebTools(enabledToolNames(agent), session.web_tools_enabled)` 过滤宿主 `TOOL_DEFINITIONS`。立即生效于后续回合，不回溯现有事件；`direct`、`recap` 和无工具自动收尾仍不向模型提供任何工具。联网定义存在也不保证请求成功：Environment 网络关闭、Docker Runtime 或第三方站点失败都按现有无工具权限与错误规则如实处理。
4. **修改是空闲会话的设置操作**：严格校验先于状态判断，非布尔值返回 `400 invalid_request_error / invalid_web_tools_enabled`，消息「web_tools_enabled 必须是布尔值 true 或 false。」；一轮进行中返回 `409 conflict_error / session_busy`，消息「本轮尚未结束，暂时不能调整本会话联网工具。请等待智能体完成后再试。」。不会排队到轮后，也不会取消、重调度或中断当前轮。归档会话不可写、已删除或跨工作区会话维持既有 404，混合补丁不能借其他字段绕过守卫。
5. **幂等且可审计**：真正切换才更新 `updated_at`、追加一条 `session.updated` 并进入现有 Webhook 路径；写入相同布尔值是纯无操作，不触碰时间、不产生事件。混合请求沿用已有字段规则并在一个事件中携带生效值。不新增事件类型、表、路由、依赖或环境变量。
6. **控制放在会话答复方式旁并披露范围**：`SessionResponseMode.tsx` 使用原生 `aria-pressed` 按钮，`sessionWebTools.ts` 生成继承、可追加、部分补齐和开启状态的诚实文案。开启后明确显示「已为本会话追加联网工具；仅影响接下来的回合，仍受答复方式与 Environment 网络限制。」并说明不修改 Agent、模型或已有工具；保存中禁用并显示进度，轮询更新、切换会话与失败回读不留下成功假象。仅作用域样式，桌面与手机均保留可读帮助与足够点击区域。

## 放弃的方案

- **自动把所有旧 Agent／旧会话升级为八工具**：不可逆地扩大权限与工具面，违背 v4.65.0 对冻结快照的承诺，也剥夺会话主人按需选择的权利。
- **复制出一个新 Agent 再开会话**：操作系统提示更重，拆分历史，且为本会话仅加两个原生工具改变了 Agent 版本、名称与其他会话。
- **让浏览器在发送消息时随意附带工具名单**：客户端可扩权，Runtime 每次都要猜测并校验任意工具集合；持久布尔选择更容易审计与重复测试。
- **允许轮中切换期待立即生效**：同轮模型定义、历史工具回包、预算与停止原因会处于不一致状态；先要求空闲更诚实。

## 后果与边界

- 不改变任何 Agent、版本号、冻结快照、已有消息、工具回包或计费；只影响本会话**接下来**的回合。网络工具仍是 v4.65.0 的尽力公开检索与有界原文读取，不保证信息完整、站点可达或回答正确；答案语义依然未核验。
- 单机自托管、共享内核 Docker，不是权限隔离或高可用保证。能执行 Bash 的旧 Agent 原本就可在 Environment 允许联网时访问网络；本功能解决原生工具可发现性、明确选择与正常回包，不宣称比 Bash 拥有更强网络隔离。
- `tests/session-web-tools.test.ts` **10 项**覆盖严格规范化、追加规则、部分继承文案、SSR 控件状态、默认关闭、真实 HTTP/SQLite 持久化、事件、幂等、轮中与归档守卫及隔离。全量 `pnpm verify` 退出 0：**488 项自动检查／219 TS/TSX 模块／219 节点／0 环／0 层违规／Session 组合 59 模块／Vite1976**。
- 真实 Chrome159 加固生产、自有隔离 Agent 与 OpenCode Go Flash（非 DeepSeek 官方代表调用）：桌面 **38/38**、手机 **38/38**，合计 **76/76**。两视口都先观察到旧 Agent 仍只有六工具，再经真实点击／触摸追加，运行真实 `WebSearch` 与 `WebFetch`，随后关闭并经硬刷新确认；桌面首回合 3 次模型调用记录 0.31 credits，手机首回合 2 次调用记录 0.16 credits，关闭后的真实后续答复均 0 次工具调用、1 次调用记录 0.09 credits。归档 **13 PNG＋2 脱敏 JSON**。axe 各已扫描状态 `violations=[]`，但仍有 `color-contrast` incomplete 节点，**从未当作通过或 WCAG 合规**。