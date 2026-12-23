# 本轮联网资料来源清单：让真实工具回包可读，不改答复

> 2026-12-23 · v4.66.0 · 相关：[ADR-0090](../decisions/0090-web-source-ledger.md) · [展示参考](../reference/api-web-source-ledger.md) · [验收报告](../verification/acceptance-report.md) · [v4.65.0 原生联网工具](./native-web-tools.md) · [证据图册](../verification/evidence-gallery.md)

## 问题与边界

v4.65.0 的 Runtime 可以把公开搜索结果和原文读取写回普通工具结果，但答复是模型写的，工具次数、是否读过原文和来源 URL 都可能被误述。本轮在每条规范可读助手答复旁投影一个**当前已加载用户回合的联网来源账本**。它只读浏览器拿到的规范事件，不调用模型、不请求联网后端、不改回复或源数据。

```mermaid
flowchart LR
  E[已加载规范事件] --> T[WebSearch / WebFetch tool_use]
  E --> R[对应 tool_result]
  T --> P{成功且可解析?}
  R --> P
  P -- 否 --> X[不计入]
  P -- 是 --> L[本轮累计账本]
  B[user / idle / terminated / error] --> Z[清空账本]
  L --> M[可读进度或最终 agent.message 快照]
  M --> U[最多4卡，最多记录12；余量披露]
```

## 事件投影与模块

`web/src/features/session/webSources.ts` 导出纯函数：`normalizeWebSourceUrl(raw)` 校验不含用户名/密码的 HTTP(S) 公开主机，去 hash、去 `www.`；`webSourceSummary(data)` 组合非零的搜索、原文读取和唯一来源计数；`webSourcesByAnswer(events, toolResults)` 输出每个规范回答事件 ID 对应的 `TurnWebSources`。UI 组件 `AnswerWebSources.tsx` 仅负责展开状态、可访问标记、标签、链接和可读说明。

- **工具配对**：`agent.tool_use` 名称必须为 `WebSearch` 或 `WebFetch`，且按 id 找到已加载、非错误的 `agent.tool_result`。首部必须是工具实际生成的固定中文前缀，来源/标题均解析成功；失败和畸形结果不计数。
- **轮次边界**：`user.message`、`session.status_idle`、`session.status_terminated`、`session.error` 清空累计。`session.status_rescheduled` 不清；隐藏协议泄漏、空文本或格式不符的助手消息不挂来源，也不消费累计。只有总边界重置，普通工具执行和进度叙述间保留。
- **快照**：同一用户回合内每条可读 `agent.message`（进度与最终答复）都拿当前累计快照；后续进度不使早先消息消失。最终答复显示全轮累计。
- **规范化与边界**：URL 以 `new URL()` 移除 hash，同一 URL 合并；搜索摘要是 `search`，实际读取是 `original`。同 URL 由读取消息升级为 `original`，保留可用标题并优先显示；原文在前，其余按首次出现顺序。仅展示至多4卡，最多记录12个唯一来源，`total` 保留实际唯一数，`omitted=total-记录数`。调用计数统计成功逻辑调用，不是唯一 URL 数。
- **安全与可访问**：URL 需公开 HTTP(S) 主机、无凭据；卡片是新标签链接并带 `noopener noreferrer nofollow`，对标题转义。具名 `role=group` 和标签可读名称，展开原生按钮带 `aria-expanded`／`aria-controls`，桌面最小32px、手机44px目标，来源区自适应无外层横向溢出。

## 真实缺陷与修复

首轮真实两视口浏览器 QA 的桌面4项断言失败：模型在多步工具循环中会在调用间输出可读进度 `agent.message`。原实现把每个 `agent.message` 当边界，在本次工具累计后立刻清空；于是中间答复只含之前的部分记录，最终答复只剩下最后一次清空后的片段，丢掉较早 WebSearch/WebFetch。规范事件有五条成功记录而首个界面只显示少部分。修复是**只有四个回合边界清空**，每个可读回答都拿快照；测试新增进度消息必须共享整轮、泄漏/空消息不清空、新用户、终止、错误边界后才清空、无回包不计入。修复后两视口各自单次真实模型回合显示完整的 1 次搜索、2 次读取原文、6 个来源，8 张图与两个脱敏报告归档。

## 验证与限制

`tests/web-sources.test.ts` 33 项（纯函数、归属与边界、重复与有界、SSR/ARIA/外部链接），无真实网络。最终 `pnpm verify` 退出0：**478 项自动检查／217 TS/TSX 模块／217 节点／0 环／0 层违规／Vite1975**。真实 Chrome159 两视口使用加固生产自有隔离 Flash Agent：桌面1440×900 **21/21**，手机390×844 **22/22**，合计 **43/43**；桌面真实一轮约37.4秒、4次模型调用记录 .17 credits，手机约19.0秒、2次调用记录 .18 credits（包括失败/校验重试的独立调用记录；来源仅按成功工具3次，搜索1/读取原文2）。所有已跑 axe 状态 `violations=[]`，但每态仍有 `color-contrast` incomplete，**不当通过或 WCAG**。

仅前端、当前加载窗口和安全的原生记录；不改变会话历史、答案内容、模型行为或账本。不检查回答是否逐字引用某来源，不验证页面内容真实性、时效或未来可访问性，也不支持自建搜索抓取来源、历史全量或摘要缓存。搜索摘要可能重复、不完整或过时；外部内容仍按不可信资料处理。见[脱敏桌面证据](../evidence/v4.66.0-web-source-ledger-desktop-live.json)与[脱敏手机证据](../evidence/v4.66.0-web-source-ledger-mobile-live.json)。