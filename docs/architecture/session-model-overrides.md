# 会话模型覆盖：冻结快照、单会话有效模型与下一回合边界

> 2026-12-22 · v4.47.0 · 相关：[文档中心](../README.md) · [Sessions API](../reference/api-sessions.md) · [ADR-0071](../decisions/0071-per-session-model-override.md) · [验收报告](../verification/acceptance-report.md)

长会话的上下文属于 Session，默认模型却冻结在创建时快照。覆盖为这一个 Session 保存显式选择，不修改 Agent、旧快照、旧回合或已结算的账本。

## 数据与解析

`sessions.model_override TEXT NULL` 由既有 `ensureColumn` 自动补列；旧行 NULL 行为不变，无需回填。基础值仍是冻结快照写入的 `sessions.model`。纯函数 `sessionModelKey(baseModel, override)` 对非空字符串覆盖 trim 后优先，其余用 trim 后的基础值；`sessionModelSource(override)` 返回 `session` 或 `agent`。`usableChatModel(info)` 同时要求 `type==="chat"` 与 `availability==="available"`，不是按名称猜测，也不绕过提供方限制。

| 层 | 位置与职责 |
|---|---|
| 校验与写入 | `server/src/routes/cloud/sessions.ts` 复用 Session `POST` 更新入口；规范化 `model`，状态与输入先拒绝，成功后写列并发 `session.updated`，恢复 `null` 还要基础模型可用。 |
| 读取与执行 | `server/src/runner.ts` 每回合与恢复按有效模型取 Gateway 路由；`services/session-service.ts` 的入口图片能力与 `session-export.ts` 一致读取有效值。 |
| 公开投影 | `server/src/serialize.ts` 的有效 `model` 仍是原有字段，新增 `model_source` 和 `_ui.model_key/model_name/provider`；不改事件格式或 Runtime capability 流程。 |
| 控制台 | `SessionHeader.tsx` 的模型按钮调用控制器；`SessionModelDialog.tsx` 读取目录可用集合搜索与选择；`useSessionController.ts` 串行保存并合并服务端更新，`SessionDetail.tsx` 仅编排。 |

## 状态与失败

请求 `{"model":"deepseek:deepseek-flash"}` 选择会话覆盖；`{ "model": null }` 清除。仅省略保持原值。未知／非 chat／不可用或基础模型不可用返回 `400`，类型错误是 `invalid_model`，不会部分写。空闲但非终止、且 `activeTurn` 存在也拒绝；只有 `idle` 允许，否则 `409 conflict_error` / `session_busy`。UI 在运行、重调度、发送、保存、归档或终止时收起入口或禁用触发；服务端检查才是边界。拒绝不会改有效模型、取消任务、自动排队或切回基础值。

覆盖持久存在，重载和重启后仍生效。新回合 Runner 与图片输入均读取同一个有效键；同会话旧回合正文、工具、用量和花费不重写。若基础模型以后不可用，覆盖仍可用时能继续，清除失败必须提示。恢复默认只是清除本会话选择，不改 Agent 或旧会话。会话创建仍按 Agent 快照选默认模型，不增加创建时模型字段。

## 界面与可访问性

头部按钮沿用紧凑模型标签，来源为 `session` 时显示本会话标记与更换入口；明确展示有效模型及来源。模态只有可用 chat 选项，复用既有 Modal 与自绘 Select/Picker 语义，支持搜索、Esc 关闭并归还焦点。模型成功保存才关闭；异步失败保留选择供重试。桌面与手机 44px 控件，不新增路由、主题或依赖。共享 `.model-option` 为 `flex-shrink:0`，长名称在窄屏可换行；共享 picker 文案对比度规则修复同时覆盖 Agent 编辑器，不改变其数据行为。

## 验证与未覆盖

`tests/session-model.test.ts` 纯检查覆盖优先、空白／类型回退、来源及可用性条件；合同测试验证切换、持久化、非法与忙碌响应；`pnpm verify` 最终 exit 0，**332 项、181 模块／181 节点／0 环／0 违规、Vite1944**。真实 Chrome159、自有隔离 QA 会话与真实 Docker：桌面 **42/42**、手机 **27/27**，共 **69/69**，两视口官方 DeepSeek Flash 零工具回合、恢复后代表 OpenCode Go Flash 正常回答、刷新持久、Agent 与上下文不变。Agent 共享模型选择器另在两种真机视口尺寸探测，几何干净且 0 violations。axe 在所有报告状态 `violations=[]`，但部分状态仍有 serious `color-contrast` incomplete，不当通过；仅代表两个模型与已测视口，不是全模型价格比较、HA、自动路由或零费用保证。

见 [脱敏真实摘要](../evidence/v4.47.0-session-model-live.json)、[选择器覆盖](../evidence/v4.47.0-picker-coverage.json)、[验收报告](../verification/acceptance-report.md)及[证据图库](../verification/evidence-gallery.md)。