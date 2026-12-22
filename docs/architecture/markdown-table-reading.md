# 回答表格阅读：语义滚动区域与窄屏横向平移

> 当前版本：v4.52.0 · 相关：[ADR-0076](../decisions/0076-markdown-table-reading.md)、[前端架构](./frontend-architecture.md)、[控制台设计](../design/console-design.md)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 问题与范围

助手回答里的 GFM 表格在桌面宽屏通常完整可见，但在手机窄栏中列会被挤窄。v4.52.0 把表格放进具名的原生横向滚动区域并使其可由键盘聚焦，让单元格保持宽度、只在表格内部平移。它是回答渲染层的局部修正，不是数据表格应用或新的接口。

## 渲染与样式流

```mermaid
flowchart LR
  MD["已渲染的可读助手 Markdown"] --> R["MarkdownBody GFM table renderer"]
  R --> W["div.markdown-table-scroll<br/>role=region · aria-label · tabIndex=0"]
  W --> T["原语义 table · thead/tbody/tr/th/td"]
  W --> CSS["CSS: overflow-x auto · max-width 100%<br/>focus-visible 2px 墨绿轮廓"]
  T --> WIDE["width:max-content · min-width:100%"]
  WIDE --> D["宽屏：列保持单行宽度，可完整放下"]
  WIDE --> M["窄屏：表格内部溢出，原生横向平移"]
```

`web/src/features/session/MarkdownBody.tsx` 的自定义 `table` 渲染器只增加外层包装，props 和子节点仍交给真实 `<table>`。包装没有重写表头、表体、单元格文本或 Markdown 解析器；`web/src/styles.css` 的 `.markdown-table-scroll` 是唯一滚动容器，内部表格 `display:table; width:max-content; min-width:100%; border-collapse:collapse; margin:0`。既有单元格边框、浅色表头、内边距和颜色保持不变。

## 键盘、触摸与焦点

| 路径 | 实际行为 | 实测口径 |
|---|---|---|
| 原生 Tab | 浏览器按 DOM 顺序把焦点交给带名称的滚动区域；`:focus-visible` 显示 2px 墨绿轮廓 | 桌面从「复制这条回答」按钮到表格区域；手机从同一按钮到区域 |
| ArrowLeft / ArrowRight | 聚焦时由原生横向滚动平移有界步长，焦点留在区域 | 手机 0→每步约40px，多次到 211px 右缘；一次 ArrowLeft 回到171px |
| 触摸横向滑动 | 手指在表格包装内原生滚动；不清空外层会话或整页位置 | 手机第一次自然滑到189px、第二次到211px 右缘；在清掉键盘焦点后确认无焦点环 |
| 宽屏完整表格 | 包装没有可横向滚动范围，无需平移也能读完七列 | 桌面包装/表格宽710px、最大滚动0；仍在 Tab 顺序中且带名称 |
| Home / End | 浏览器将按键作用于纵向滚动路径；不是本组件的横向快捷键 | 探测确认不会把表格横向带到右缘；未实现自定义拦截，也不作为功能承诺 |

应用没有全局监听方向键，也没有 Pointer Events 拖拽实现、自定义滚动条或状态库。箭头与触摸走浏览器原生行为；桌面缩放较宽无需滚动，本次未另行在桌面溢出布局上验证横向滚轮/触控板。

## 适用范围与边界

- 仅 GFM 表格获得此包装；普通段落、引用、列表、行内代码与 fenced code 块不变成表格区域。每张表格各有一个包装，多个表格互不共享滚动状态。
- 表格值原样呈现；不排序、不列筛选、不固定表头/冻结首列、不转换窄屏卡片、不出 TSV 或导出、不做分页/虚拟化。极宽表格仍需跨较长距离原生平移。
- 包装没有隐藏状态，因此即使宽屏无需滚动也可聚焦；不将行为伪装成按钮，也不在 wrapper 上使用 `aria-modal` 或抢占语义表格角色。表格本身仍是语义 `table`。
- 无后端、数据库、API、依赖、ENV 或 Runtime 改动；不改变 SSE、账本、附件、流式撤回、目录或回到最新。它只作用于已渲染的可读助手回答，不对模型事实做核验。

## 自动验证与代表实测

`tests/markdown-reading.test.ts`（`pnpm test:markdown-reading`，纳入 `pnpm verify`）共 **4 项**：单个及多个 GFM 表格的具名包装与语义保留、正文和代码不被误包、样式职责与内在宽度规则。

真实 Chrome159 通过本地硬化服务对自有隔离 QA 夹具验收：代表 OpenCode Go DeepSeek-V4.1-Flash 的 `direct` 回复包含 7 列×5 数据行的 GFM 表格；桌面 **13/13**、手机 **19/19**，共 **32/32**；控制台/运行时/页面日志/失败响应均为零。axe 每个状态 `violations=[]`，但 `color-contrast` 仍有桌面 11、手机 15 个 incomplete 节点，**不当通过或 WCAG 保证**。数字、几何、脱敏 JSON 与六张原件链接见 [ADR-0076](../decisions/0076-markdown-table-reading.md)、[验收报告](../verification/acceptance-report.md)与[图库](../verification/evidence-gallery.md)。
