# 浏览器本地的大字阅读

> v4.68.0 · 2026-12-23 · 相关：[ADR-0092](../decisions/0092-browser-local-large-reading.md) · [界面参考](../reference/ui-large-reading.md) · [验收报告](../verification/acceptance-report.md) · [证据图库](../verification/evidence-gallery.md)

## 定位

「大字阅读」只放大当前浏览器内已渲染的助手回答，帮助用户舒适地阅读长文、表格和代码。它不改变会话数据、模型输出或复制结果，也不是整页缩放、语义摘要或无障碍合规声明。

## 数据与作用域

- 纯函数 `web/src/features/session/readingSize.ts` 定义 `standard | large`、`parseReadingSize`、`readReadingSize`、`writeReadingSize` 与键 `yangcloud.reading-size.v1`。缺值、畸形值、不可用存储和 SSR 都回退标准，写入失败静默。
- Hook `useReadingSize.ts` 在浏览器初始化本地偏好，切换时更新同一状态；`useSessionController` 暴露 `largeReading` 与 `toggleLargeReading`。
- `SessionChatToolbar` 用原生 `button.outline-open.large-reading-toggle` 渲染带 `aria-pressed` 的「大字阅读」；未启用与已启用各有可区分名称和说明。按钮在未提供切换回调时禁用。
- `ChatTimeline` 只在 `.chat-scroll` 容器设置 `data-reading-size="large"|"standard"`。没有改动事件模型、账本、运行器或持久化表。

```mermaid
flowchart LR
  L["本机 localStorage<br/>yangcloud.reading-size.v1"] --> H["useReadingSize<br/>状态与切换"]
  H --> T["原生按钮<br/>aria-pressed / 标签"]
  H --> S[".chat-scroll<br/>data-reading-size"]
  S --> C["作用域 CSS<br/>只放大助手回答"]
  T -->|点击| H
  C --> R["正文／标题／表格／代码<br/>视觉字号与行高"]
  R -.不改写.-> E["规范事件、复制、导出与用户气泡"]
```

## 排版与交互

| 目标 | 标准 | 大字阅读 |
| --- | --- | --- |
| 助手正文／段落 | 13.1px，行高 1.77 | 15.5px，行高 1.86 |
| h1／h2／h3／h4 | 既有 18／16／14.5px 等层级 | 24／20.5／17.5／15.5px |
| fenced pre | 11.4px | 13px，行高 1.75，独立内边距 |
| GFM table | 11.5px | 13px，单元格更宽松 |
| 折叠回答预览 | 既有预览 | 14px，行高 1.84 |
| 用户气泡 | 13.2px | 保持 13.2px |

大字号只作用于助手 `.markdown-body` 及其回答预览；不覆盖提问气泡、导航、用量卡、状态或输入框。宽表仍由既有 `.markdown-table-scroll` 承载，不撑出外层页面；代码块同样保留独立滚动容器。切换保留当前滚动内容和回答 DOM，没有重写正文。

原生按钮提供清晰的 pressed 状态与约 32px 桌面高、44px 手机触控高。设置只存在浏览器，不涉及登录同步、跨端同步、服务端统计或每回答独立偏好。

## 验证与限制

新增 `tests/reading-size.test.ts` 5 项与最终全量 **493 项自动检查／221 模块／221 图节点／0 环／0 层违规／Session 61 模块／Vite1978**一致。真实 Chrome159 自有隔离 QA 在两视口分别对富文档流检查切换、真实重载、恢复和再次重载，均 **26/26**；实测字号、行高、按钮高度与无外层溢出，无业务 API 写入。桌面计算值见 [桌面脱敏 JSON](../evidence/v4.68.0-large-reading-desktop-live.json)，手机见 [手机脱敏 JSON](../evidence/v4.68.0-large-reading-mobile-live.json)。Axe 的 incomplete contrast 不当通过。

限制：仅是本地呈现偏好，不保证对比度／认知无障碍认证；不会改变 Markdown 正文、复制/导出或服务端任何字段；不是字体大小按元素任意定制，也不是阅读障碍模式。