# 会话预算的创建后调整：软上限、可解释进度与安全编辑

> 当前增量 v4.42.0 · 2026-12-22 · 相关：[ADR-0066](../decisions/0066-editable-session-budget.md)、[验收报告](../verification/acceptance-report.md)、[Sessions 参考](../reference/api-sessions.md)、[配置](../reference/configuration.md)、[控制台设计](../design/console-design.md)

## 1. 问题与不变量

预算是**每次模型调用前检查的软上限**，不是美元托管或逐 token 断路器。一次调用的费用只有成功后（或在带 usage 的校验失败后）才结算；已经开始的调用仍可让累计费用略超上限。本轮允许在该会话内设置、调整或移除上限，而不改 Agent、上下文、模型或任务。已经花费的 credits、回复、工具记录、文件和历史都不会因调整而撤销。

## 2. 数据与 API 路径

没有新表、列、路由或事件；复用 `POST /api/v1/cloud/sessions/:id` 的 `budget` 字段和返回的完整 Session。请求形式为 `{ "budget": { "type": "limit", "max_credit_cost": 5 } }` 或 `{ "budget": null }`。没有提供 `budget` 的其他更新保持既有行为。预算是目前每会话的软 credit 限制，1 credit = $0.01 USD；真实模型成本仍由既有 Model Gateway/账本规则结算。

`server/src/services/session-service.ts` 导出 `validBudgetLimit(value): boolean`：有限正数通过；非空且转成有限正数的字符串通过；空白、`NaN`、`Infinity`、布尔、对象、数组等拒绝。创建与 `server/src/routes/cloud/sessions.ts` 的更新共用它。非法更新返回 `400 invalid_request_error`，不部分写入。既有的控制台终端占用沙箱时更新预算返回 `409 conflict_error / terminal_active`，必须先关闭终端。没有新增“在运行中改当下预算”的实时控制协议。

`web/src/features/session/useSessionController.ts` 提供 `openBudget`、`clearBudgetError`、`budgetOpen`、`budgetSaving`、`budgetError`、`saveBudget(max|null): Promise<boolean>`。保存先防重复进入，再检查当前控制器忙碌/归档/发送状态并给出内联理由，调用既有 API 的 `budget` 字段；成功则 `setSession(updated)`、给出成功 toast，失败则 `role=alert` 保存错误并保留表单。它不调用模型、不修改 Agent metadata 或历史事件。

## 3. 纯函数与显示语义

`web/src/features/session/budgetModel.ts` 是侧栏、弹窗与测试共享的纯逻辑（无 DOM/网络）：

| 导出 | 行为 |
| --- | --- |
| `BudgetStatus = none \| within \| reached \| exceeded` | 无上限；已花严格小于上限；已花恰好达到上限；已花大于上限。 |
| `BudgetSummary {used,limit,percent,clampedPercent,status}` | `used = max(0, Number(usedRaw) || 0)`；上限缺失或非有限非正时为 `null`；`percent = used/limit*100` 可为 300 或 114.3；`clampedPercent` 只用于进度条宽度 0–100。 |
| `parseBudgetInput(raw): {ok:true,value}|{ok:false,error}` | trim；空为「请输入预算上限。」；非有限或 ≤0 为「请输入大于 0 的有效数字。」；接受指数形式。 |
| `formatBudgetInput(value)` | 有效正有限数字/数字串转成规范输入字符串，其他为空串；无限或负的旧值不会被回填成可行预算。 |
| `summarizeBudget(usedRaw,limitRaw)` | 生成上表的状态与数值，无副作用。 |
| `budgetUsageText(summary)` | 无上限「未设置预算上限」；否则「已使用 X.X%」；达到追加「 · 已达上限」，超出追加「 · 超出上限」。 |

`SessionAside.tsx` 在原有「用量」卡绘制实际比例：`role="progressbar"`、`aria-label="会话预算使用进度"`、`aria-valuemin=0`、`aria-valuemax=100`、`aria-valuenow=round(clampedPercent)`、`aria-valuetext=budgetUsageText(summary)`；可见条的宽度只做视觉钳制。达到用暖金，超出用暖陶色，文本本身明示超出，不只靠颜色。没有上限时显示「未设置预算上限」。按钮标「设置预算」或「调整预算」，`disabled` 时用可见的关联理由说明运行中、发送中、终端占用、归档或终止等原因。

## 4. 编辑弹窗与未保存保护

`SessionBudgetDialog.tsx` 复用共享 `Modal`、`Button`、`Field` 风格与 `useUnsavedChanges`：

1. 标题按当前有无上限为「设置会话预算」或「调整会话预算」；副标题说明只约束之后的模型调用、不改 Agent、不退回已发生费用。顶部小卡展示本会话已产生费用与当前上限/使用比例。
2. 数字输入受 `parseBudgetInput` 校验，显示 `aria-invalid`、关联说明与 `role=alert` 错误。只有输入有效、确有改动且不忙才能「保存上限」。首次打开无改动时 `保存上限` 为空闲禁用；非法改动可提交尝试，错误留在字段旁而不会请求。
3. 提议上限 ≤ 已花费用时，`role=status` 明确警告「这个上限不高于本会话已产生的费用（… credits）。保存后，下一次模型调用前就会停止；已经产生的费用不会退回。」这是提醒，不自动修改或保存。
4. 说明区解释软上限、可能略超、已有回复/工具/文件保留；移除仅取消预算检查。表单底部「移除上限」只在当前存在上限时出现；「取消」不保存；保存/移除期间按钮加载、字段与操作禁用，`aria-busy` 标出进行中。保存成功由父控制器关闭；API 错误 `role=alert` 保留输入。
5. 修改未保存时关闭弹窗走共享 closeGuard 确认，取消关闭回到编辑；确认放弃后关闭。`useUnsavedChanges` 同时保护 SPA 导航和页面离开。启动中的保存不让关闭绕过请求。重新打开按服务端当前上限重置草稿。

布局规则只在 `web/src/styles.css` 尾部追加 `.session-budget-*` 等 scoped 样式：弹窗小屏自适应、统计双列、换行、暖色注意事项；≤600px 时预算编辑按钮与弹窗主要按钮至少44px。现有 `Select` 控件不是本轮目标，无原生蓝色下拉新增。

## 5. 费用边界与真实交互

验收从独立的 v4.42.0 QA Agent/会话开始（代表模型 `opencode-go:deepseek-v4.1-flash`，咨询模式，不触达用户原有会话）：

- 已花 0 时设为 `.01` credits：调用前检查通过，成功模型回复实际结算 `.03`，侧栏显示约 300% 与「超出上限」。这是已说明的软上限，不是绕过。
- 下一轮在创建调用前看到 `.03 ≥ .01` 而停止并出现「达到预算上限」分隔；不新增模型调用、不增费用。
- 调到 `.50` 后累计 `.03` 时显示 6.0% 内；下一真实咨询回复结算 `.05`，累计 `.08`。
- 收紧为 `.07` 时提前警告；此时累计已 `.08`，显示约 114.3% 超出上限，下一轮再次在调用前阻断。
- 在未保存改动时按 Escape，出现共享嵌套确认；放弃后草稿丢弃，保留 `.07`。随后「移除上限」成功，`budget=null`；再发一条真实咨询成功结算 `.04`，累计 `.12`，回复、预算阻断分隔及历史仍在。

桌面1440×900为 **37/37** 项、手机390×844为 **15/15** 项，共 **52/52**；均为自有临时 QA 数据。18 个 axe 状态 `violations` 均为空；17 个状态仍有 `color-contrast` incomplete（`desktop-confirm` 为空），不当作通过或 WCAG 合规。三张真实回复、两次阻断、移除与移动端警告/调整均有证据截图。移动端模拟而非实体手机、Chrome159 为实测浏览器，未宣称其他浏览器与读屏器全通过。

## 6. 兼容性、限制与验证

旧会话预算字段继续由既有 SQLite 数据与 Session 序列化读取，无需迁移；升级只需重建前端并重启自有应用以使用新宿主校验。没有新后台任务或持久设置。不能自动续跑、退款、覆盖同会话并发编辑（更新是最后写入者生效）、以百分比自动停止已经开始的调用、或保证精确不超出上限。控制台在前端忙碌状态禁用编辑，API 仍受原有终端互斥及参数验证约束，不会新增一个调度层。

`tests/session-budget.test.ts` 5 项纯逻辑检查；`tests/contract.test.ts` 增补非法/非法清除/有效创建与更新校验；完整 `verify`、模块数、Vite 版本与最终 docs 计数由 [验收报告](../verification/acceptance-report.md) 记录。真实测量源：[v4.42.0-budget-edit-live.json](../evidence/v4.42.0-budget-edit-live.json)；截图：

- [新会话预算弹窗](../evidence/v4.42.0-budget-edit-desktop-new-dialog.png)
- [调用中禁用理由](../evidence/v4.42.0-budget-edit-desktop-busy.png)
- [单次调用超出小上限](../evidence/v4.42.0-budget-edit-desktop-overshot.png)
- [达到上限后阻断下一轮](../evidence/v4.42.0-budget-edit-desktop-blocked.png)
- [收紧时提前警告](../evidence/v4.42.0-budget-edit-desktop-warning.png)
- [放弃未保存修改确认](../evidence/v4.42.0-budget-edit-desktop-discard-confirm.png)
- [移除后继续真实回答](../evidence/v4.42.0-budget-edit-desktop-final.png)
- [手机设置预算](../evidence/v4.42.0-budget-edit-mobile-new-dialog.png)、[提前警告](../evidence/v4.42.0-budget-edit-mobile-warning.png)、[调整上限](../evidence/v4.42.0-budget-edit-mobile-adjust-dialog.png)、[移除后侧栏](../evidence/v4.42.0-budget-edit-mobile-removed.png)
