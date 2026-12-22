# ADR-0071：每会话模型覆盖与恢复冻结快照

> 状态：Accepted · 2026-12-22 · 版本：v4.47.0 · 相关：[会话模型覆盖架构](../architecture/session-model-overrides.md)、[Sessions API](../reference/api-sessions.md)、[验收报告](../verification/acceptance-report.md)

## 背景

会话创建时冻结 Agent 快照及其默认模型。把长上下文带到另一模型原本要修改 Agent 或新建会话；修改 Agent 会影响后续新会话，新建会话又丢上下文。用户需要临时更换当前会话的模型，又不改变 Agent 配置与已发生的回合。

## 决定

- `sessions.model_override` 是可空、自动补列的事务字段；仅字符串覆盖且去空白非空时生效，否则仍用会话冻结的 `sessions.model`。这是服务端派生，不改 Agent、旧事件、账本或历史快照。
- 复用 `POST /api/v1/cloud/sessions/:id` 的局部更新：`model` 字符串必须是可用 chat 模型并规范化为目录 `model_key`，`null` 清除覆盖且要求冻结基础模型仍可用；未传不修改。非法类型 `400 invalid_model`，未知／不可用／非 chat／基础不可用 `400 model_not_available`；仅 `idle` 且无活跃 turn 可改，否则 `409 conflict_error` / `session_busy`，不排队、不打断、不热迁移。
- Runner 每轮及恢复、入口图片归一化与导出解析有效模型。公开会话继续返回有效 `model`，新增 `model_source=agent|session` 与 `_ui` 模型名称／provider 供现有界面展示；`session.updated` 携带生效值与来源。
- 共享会话头部模型按钮打开 `SessionModelDialog`：只列目录中可用 chat 模型，可按显示名、短 ID 或 provider 搜索并切换来源；标明 Agent 快照或本会话来源，提供恢复默认。保存成功关闭并归还焦点，失败保留弹窗与已选状态；忙碌、发送、保存、归档或终止禁用入口。CSS 同时修复共享模型选择器的移动行碰撞和对比度问题。

## 被放弃的方案

- 把覆盖写回 Agent 或生成新快照：污染后续会话并制造无意义版本。
- 编辑会话 `metadata`：与响应方式等行为配置混淆，缺少专用校验、来源和类型边界。
- 中途切换到新模型续跑同一回合：改变在途工具与账单语义；只在回合边界生效。
- 新建会话继承旧历史：不是同一上下文，也绕过会话归属与导出规则。

## 后果与边界

覆盖是显式保存的持久选择，不是自动路由、按任务推荐或模型质量保证；每轮继续正常使用预算、工具授权与模型账务。清除覆盖在基础模型不可用时明确失败，不偷偷选另一模型。浏览器切换只对下一回合生效，不补跑旧回合；草案保留，不等于取消或发送。共享模型选择器布局修复不是新增前端库或设计令牌。无新路由、表、依赖、ENV 或 Runtime 镜像。

## 验证

`pnpm verify` exit 0：严格 TypeScript、**332 项通过**、**181 个 TS/TSX 模块／181 节点／0 环／0 层违规**、Vite **1944 modules**；`tests/session-model.test.ts` 检查纯解析与可用性，合同覆盖实际切换、恢复、忙碌与非法输入。真实 Chrome159 自有 QA 会话桌面 **42/42**、手机 **27/27** 共 **69/69**：官方 DeepSeek Flash 真实回合 `end_turn`、0 工具，恢复默认后代表 OpenCode Go Flash 正常回答；重载、Agent 不变、原上下文与账本一致。桌面／手机所有已跑状态 axe `violations=[]`，但部分状态仍有 `color-contrast` incomplete，不当通过或 WCAG 认证；未测所有真实模型/浏览器/读屏器，也不保证 provider 不扣取消请求费用。17 PNG＋2 JSON 与限制见[验收报告](../verification/acceptance-report.md)及[证据目录](../evidence/README.md)。