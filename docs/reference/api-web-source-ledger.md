# 前端只读参考：本轮联网资料来源清单

> v4.66.0 · 2026-12-23 · 相关：[ADR-0090](../decisions/0090-web-source-ledger.md) · [架构](../architecture/web-source-ledger.md) · [验收报告](../verification/acceptance-report.md) · [v4.65.0 原生工具参考](./api-native-web-tools.md)

## 无新 HTTP 接口

本轮只读既有 `GET /api/v1/cloud/sessions/:id/events` 事件投影，并渲染在当前已加载的规范回答旁。没有新增 HTTP 路由、请求字段、响应资源、数据库表、模型调用、环境变量或第三方依赖；`WebSearch` 和 `WebFetch` 的 `agent.tool_use` / `agent.tool_result` 格式沿用 [原生工具参考](./api-native-web-tools.md)。

## 纯函数模块

`web/src/features/session/webSources.ts`：

```ts
type WebSourceKind = 'original' | 'search';
type WebSource = { url: string; title: string; domain: string; kind: WebSourceKind };
type TurnWebSources = { searchCalls: number; fetchCalls: number; sources: WebSource[]; total: number; omitted: number };
const MAX_VISIBLE_WEB_SOURCES = 4;
const MAX_RECORDED_WEB_SOURCES = 12;
normalizeWebSourceUrl(raw: unknown): { url: string; domain: string } | null;
webSourceSummary(data: TurnWebSources): string;
webSourcesByAnswer(events: ApiEvent[], toolResults: Record<string, ApiEvent>): Map<string, TurnWebSources>;
```

`normalizeWebSourceUrl` 仅接受无用户名/密码的公开 HTTP(S)，去除 hash 与展示域名 `www.` 前缀；它不是额外授权或内容可信判断。只有匹配的 `agent.tool_use` 与已加载且非错误的 `agent.tool_result`、且能解析出工具固定回包首部和来源，才计成功调用；没有回包、出错或任意自述文字不计。

## 归属与显示规则

| 事件 | 对当前累计的作用 | 是否产生展示 |
|---|---|---|
| `user.message`、`session.status_idle`、`session.status_terminated`、`session.error` | 清空 | 否 |
| `agent.tool_use` + 对应成功 `agent.tool_result` 的 WebSearch/WebFetch | 成功解析才累计并计数 | 否，等可读回答快照 |
| 可读规范 `agent.message`（进度或最终） | 保留整轮累计并保存快照 | 若累计非空则挂在**该条回答** |
| 协议泄漏、空文本或其他畸形助手消息 | 不清空、不挂来源 | 否 |
| `session.status_rescheduled` 或普通工具活动 | 保留 | 否 |

同一 URL 去重，原文读取优先并保留可读标题；首次4条可直接看见，其余需用户点「展开其余 N 条来源」。超过12个唯一来源仅记录12个，`omitted` 为剩余数；`searchCalls` 与 `fetchCalls` 仍按成功调用发生次数计。`webSourceSummary` 对零值项不显示伪计数，例如 `1 次搜索 · 2 次读取原文 · 6 个来源`。

## 界面契约

`AnswerWebSources.tsx` 是具名 `role=group` 的只读资料区；每张卡是带 `_blank`、`noopener noreferrer nofollow` 的普通链接，显示「已读原文」或「仅搜索摘要」、域名与经转义且有界的标题。固定说明「按工具成功记录整理，不代表回答已逐条引用。点击在新标签页打开；搜索摘要不等于已读原文。」原生展开控件有 `aria-expanded` 和 `aria-controls`，仅有超过4个来源时出现。**边界**：不是引用验证、搜索结果缓存、事实核验或持久化接口，也不改变模型答复、原文、计量或历史。