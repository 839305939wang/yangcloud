# ADR-0076：回答中的宽 Markdown 表格可横向阅读与键盘聚焦

> 状态：Accepted · 2026-12-23（Asia/Shanghai）· 版本：v4.52.0 · 相关：[宽表阅读架构](../architecture/markdown-table-reading.md)、[控制台设计](../design/console-design.md)、[前端架构](../architecture/frontend-architecture.md)、[验收报告](../verification/acceptance-report.md)

## 背景

助手回答会包含 GFM 数据表格。旧样式把横向滚动直接加在 `table` 上并试图让其适应气泡宽度：窄屏上列被挤压换行、多列表格难以扫读；同时真正可滚动的表格节点不是键盘焦点停靠点，键盘用户无法把焦点交给它再横向平移。桌面宽屏表格通常放得下，但手机等窄区域是真实阅读路径。

只读汇总本地库中已保存的助手回答可确认表格出现在真实多轮对话中；这是自托管实例的观察，不是全体用户统计，也不引用其他用户的原始内容作为验收证据。目标是优先修正已有回答的呈现与可达性，而不是新增汇总、导出或后端接口。

## 决定

- 在既有 `MarkdownBody` 的 GFM 组件映射中只为 `table` 增加包装：把语义 `<table>` 与全部表头、表体、行和单元格原样放进 `.markdown-table-scroll`。包装是 `role="region"`、`aria-label="回答中的数据表格，可横向滚动"`、`tabIndex={0}` 的原生可聚焦滚动区域。
- CSS 把滚动职责移到包装：`.markdown-table-scroll` `max-width:100%; overflow-x:auto; overscroll-behavior-x:contain; margin:10px 0; border-radius:8px`；`:focus-visible` 使用 2px 墨绿外轮廓与 2px 偏移。内部 `.markdown-body table` 用 `width:max-content; min-width:100%; display:table; border-collapse:collapse; margin:0`，保留既有 `th`/`td` 边框、底色与内边距，让数据单元格保持自身宽度而不被挤碎。
- 键盘焦点由浏览器原生顺序到达此区域，再用原生横向滚动键平移；不拦截按键、不造自定义焦点环或拖拽逻辑。桌面宽屏表格可完整放下而不产生横向滚动；窄屏只有表格内部横向平移，外层会话和整页不横向溢出。触摸使用原生滚动；包装始终带名称与可聚焦语义，即使当前宽度不需要滚动。
- 不改 Markdown 解析结果或表格值，不改复制回答/复制代码、流式草稿、导出、问答目录、回到最新、模型或服务端。没有新路由、API、数据库列、依赖、ENV 或 Runtime 改动；仅版本号推进到 v4.52.0。

## 被放弃的方案

- **继续让 `table` 自己 `display:block; overflow-x:auto`**：语义角色和键盘可达性含混，且同节点既是表格又是焦点滚动区；已有实现无法给滚动区域自然名称，窄列挤压仍存在。
- **隐藏部分列、转成卡片、加冻结首列或自绘横向滚动条**：会改变数据布局或引入新的交互状态、响应式 JS 与可访问性负担；当前优先保持完整 GFM 表格和浏览器原生滚动。
- **让整页或整段回答横向滚动**：会把正文、按钮和页边一起拖走；作用域必须在单个表格内部。
- **在应用里拦截 Home/End 或方向键实现横向翻页**：会与浏览器原生滚动及读屏导航冲突；本次只验证原生 ArrowLeft/ArrowRight 的实际效果，不声称 Home/End 是横向快捷键。

## 后果与边界

这是纯前端呈现和无障碍修正。多列表格在窄屏需横向平移才能看齐所有列；表格越宽平移距离越长，暂不提供列排序、隐藏、冻结、固定表头、跨表复制 TSV、导出或分页。仅助手可读 Markdown 表格获得此包装，不改变工具结果、附件、异常隐藏回答或第三方渲染。可读回答仍需用户判断事实；编译、自动化及代表模型实测不证明所有表格布局或语义正确。浏览器原生的过度滚动行为限定横向链；没有针对所有读屏器的手工测试。

## 验证

- `tests/markdown-reading.test.ts` 新增 **4 项**纯 SSR 与样式断言并接入 `pnpm verify`：单个 GFM 表格只在语义表格外包装一次并保留表头/表体；同段多个表格各自获得命名滚动区域而正文、代码块不被误包；无表格回答不增加滚动区域；样式规则确实把滚动/聚焦放在包装上且表格保持 `display:table`/`width:max-content`。
- 真实 Chrome159、代表 OpenCode Go DeepSeek-V4.1-Flash 在自有隔离 QA Agent／会话以 `direct` 生成一份含 7 列、5 行、共 35 个非空单元格的 GFM 表格回答；验收只读该自有夹具，没有修改其他会话。桌面 1440×900 **13/13**、手机 390×844 **19/19**，合计 **32/32**，两报告失败数组空；控制台、运行时、页面日志及失败响应均为零。
- 桌面表格宽 710px、包装客户端宽 710px、最大横向滚动 0：7 列均在视口内单行可读，不挤压；Tab 从上一操作落到具名区域，`:focus-visible` 显示 2px 墨绿轮廓。手机包装宽 266px、表格 476.5px、滚动宽 477px、最大横向滚动 211px：初始前三列完整、其余需平移；真实 Tab 聚焦后连续 ArrowRight 到 211px，ArrowLeft 回退至 171px，焦点保持区域。清掉键盘焦点后两次触控位移 189→211px，末四列完整可见、后三列数据单元格全部完整，外层会话未横向溢出且平移中纵向位置未再改变。
- axe 记录：桌面初始与键盘聚焦两状态均 `violations=[]`、`passes=44`，仅 `color-contrast` incomplete 11 节点；手机初始、聚焦、键盘到右缘、触摸到右缘四状态均 `violations=[]`、`passes=44`，仅 `color-contrast` incomplete 15 节点。**incomplete 不是通过，更不是 WCAG 认证。**
- 归档 **6 张原始 PNG + 1 份脱敏 JSON** 于 `docs/evidence/`：桌面 `v4.52.0-table-reading-desktop-01-initial.png`、`v4.52.0-table-reading-desktop-02-keyboard-focus.png`；手机 `v4.52.0-table-reading-mobile-01-initial.png`、`v4.52.0-table-reading-mobile-02-keyboard-focus.png`、`v4.52.0-table-reading-mobile-03-keyboard-right-edge.png`、`v4.52.0-table-reading-mobile-03-touch-right-edge.png`；另有[脱敏实测 JSON](../evidence/v4.52.0-table-reading-live.json)、[验收报告](../verification/acceptance-report.md)和[证据图库](../verification/evidence-gallery.md)。完整自动门槛见验收报告；真实 QA 的桌面表格刚好放下，**未在桌面溢出布局上单独验证横向滚轮或触控板**，原生触摸与键盘已经覆盖窄屏溢出。
