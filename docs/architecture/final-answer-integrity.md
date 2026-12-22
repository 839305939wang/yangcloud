# 答复完整性与恢复：从模型正文到可读答案

版本基线 **v4.37.0（历史）** · 2026-12-22 · 返回[文档中心](../README.md) · [ADR-0061](../decisions/0061-answer-integrity.md) · [验收报告](../verification/acceptance-report.md)

> **后续演进（v4.45.0）：** 本页保留 v4.37.0 的正文完整性、校验重试、失败计费与恢复基础。v4.45.0 新增纯对话 `direct`（不向模型提供任何工具，仍用同一正文校验），并补齐供应商在流中途失败的统一撤回：Runtime 在发 `model_failed` 前发 `model_retract`，宿主在失败、取消和退出边界清掉未提交的消息/思考草稿，浏览器在回合状态边界清掉残留增量。现行机制与实测见[纯对话与流撤回](./direct-mode-and-stream-retraction.md)与 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)。

本页描述 v4.37.0 如何避免把模型私有工具协议当作最终答复，以及如何在不修改历史的前提下向用户呈现需要继续整理的状态。它不是模型质量、事实正确性或安全审核的保证。

## 问题与职责边界

`agent.message` 是面向用户的持久消息。无工具收尾只要求正文非空，不能证明正文格式可读；提供方也可能在不该调用工具的轮次输出协议标记。Runtime 负责识别与拒收；宿主负责费用、事件和流撤回；浏览器只读投影历史并提供显式恢复动作。

| 层 | 文件（起点） | 职责 |
| --- | --- | --- |
| Runtime | `sandbox/runtime/agent-runtime.mjs` | 增量内容门、完整输出校验、同一步有界重试、失败用量字段 |
| 宿主 Runner | `server/src/runner.ts` | 失败跨度用量入账、撤回瞬时帧、仍只持久化有效消息 |
| 事件传输 | `server/src/events.ts` | `content_retract` 瞬时 `event_delta`；无新持久事件 |
| 浏览器投影 | `web/src/features/session/finalAnswer.ts`、`AnswerRecovery.tsx`、`ChatEventItem.tsx` | 兼容宽度识别、恢复状态、用户主动继续、隐藏已知泄漏旧消息 |
| 瞬态重试展示 | `finalAnswer.ts` 的 `findActiveReschedule`、`ChatTimeline.tsx` | 仅当前有待处理重试时显示分隔条 |

## 内容门与一次模型调用

`createContentGate` 只暂存可能的协议起始前缀，而不是缓冲全部正文：普通自然语言仍增量发往浏览器的瞬态流。它以 ASCII `<` 和全角 `＜` 为候选起点，把暂存文本经 NFKC 后做大小写不敏感的前缀匹配，决定继续发送、等待更多字符，或识别为协议候选并停止发送后续内容。

完整结果到达后，Runtime 检查去 BOM 和 NFKC 投影后的正文是否命中已知方案：DSML 工具调用标记，或成对的 XML 风格工具调用标记；可见输出本身不被规范化或执行。若不匹配且收尾正文非空，校验通过，发正常 `model_result`，最终完整正文成为唯一持久 `agent.message`；已发送的瞬态文字与持久正文一致。若匹配，保留的候选尾部丢弃，必要时向客户端发送撤回；无论错误正文前面是否已流出普通前言，都不写为答案。

## 同一步有界重试与费用

```text
model_start -> 增量被门暂存
  accepted -> model_result -> agent.message（最终持久）
  malformed / closing empty -> model_failed +（malformed 时 model_retract）
      -> retry < 2：sleep -> resume -> 同一步重试，附加纠偏说明
      -> 仍失败：model_failed -> turn 以 error 结束，保留先前工具记录
```

每次失败最多合计 3 次尝试（初次加 2 次重试）。重试不推进步骤，不调用新工具；收尾仍丢弃不请自来的 `tool_calls`。最终失败用 `malformed_final_answer` 或 `empty_final_answer`，由 Runner 的既有会话错误路径展示诚实失败。普通工具轮中空正文加合法 `tool_calls` 仍合法；其工具照常执行。

提供方对失败调用报告的费用不豁免：`model_failed` 带 `usage`、`model`、`request_id`；Runner 在已开始的请求上调用既有 `recordModelUsage`，记 `usage_ledger` 与 `span.model_request_end`（`is_error: true`）。成功结果仍记入 `model_result`。预算只在调用前检查，记录失败尝试可能使实际支出超过软上限；没有新增硬限额或免费重试承诺。

## 在线撤回与历史不变

成功流路径与以前相同：`event_start` 后是 `event_delta` 内容增量，持久消息接管渲染。若完整校验失败，`sendContentRetract` 用同一 `event_id` 发送：

```json
{"event_id":"evt_…","event":"event_delta","data":{"type":"content_retract"}}
```

这里写的是 JSON 形状，不是新的持久事件。浏览器收到后只删除本地 `streams[eventId]`；SSE 的瞬态增量从不写入历史。历史中的 `agent.message` 由原校验路径产生且不可变，不能通过改历史“清掉”以前泄漏的文本。没有新表或迁移。

## 浏览器如何呈现

- **普通结束**：最新可读答复可见，没有恢复卡；有效收尾仍按原样显示结束信息。
- **历史已知泄漏消息**：`ChatEventItem` 对可识别的协议样 `agent.message` 返回“这条回复没有形成可读答案”说明卡，避免把原始协议直接显示成答复。已保留的工具调用、结果、文件与后续会话不变。这里只识别已知模式，未知畸形内容仍按消息显示，平台不宣称全部识别。
- **最新一轮需恢复**：仅在 idle、没有更新一轮开始、且该轮停在 `max_turns` 而没有可读最终消息，或以两种答复错误结束时，`AnswerRecovery` 显示原因及本轮生成次数、工具操作数。它不把工具数量当成功数量，也不自动调用模型。若已加载窗口从 turn 中间开始（没有更早的 idle 边界）且仍有旧事件未加载，计数带 `countsPartial`，界面写“这一轮已记录至少”，不冒充整轮精确总数；加载到上一 idle 边界后即可精确。
- **用户主动继续**：“继续整理”调用正常 `submit(ANSWER_RECOVERY_PROMPT)` → 新 `user.message`。请求使用已有工具证据整理结论、依据与未确认事项，避免重复工具；它会开启一个新 turn、正常计费，可能再次失败。
- **瞬态重试提示**：只有服务端状态 `rescheduling` 且当前重试尚未被后续 running/idle/terminated/用户消息覆盖时，`findActiveReschedule` 才返回对应事件 ID；历史重试事件不删除，陈旧“正在重新调度”不再陪在已完成答复旁。

## 验证范围与限制

自动化包含 Runtime 真实 Docker 脚本网关的撤回/修复/预算测试，以及纯函数测试覆盖兼容宽度、历史识别与重试状态；生产真实模型证据区分正常回答、有界复现成功、对抗失败但无泄漏及浏览器恢复按钮。真实 Chrome 两视口共 60 项投影检查通过；axe 每态无 violations，但仍有需要人工判断的 color-contrast incomplete，未声称 WCAG 通过。详细原始记录见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)和 [ADR-0061](../decisions/0061-answer-integrity.md)。