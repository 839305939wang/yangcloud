# 问答目录：已加载规范消息的本地导航投影

> 当前版本：v4.51.0 · 相关：[ADR-0075](../decisions/0075-conversation-outline.md)、[前端架构](./frontend-architecture.md)、[控制台设计](../design/console-design.md)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 解决的问题与边界

长会话中读者可能记得自己问过某个问题，却要在多轮回答和工具轨迹间逐屏寻找。v4.51.0 在会话工具栏提供「问答目录」：把当前浏览器已经加载的规范提问与可读助手回答投影为按时间排列的列表，点选后回到对应回答；只有提问尚无文字回答时回到提问。它是一条轻量的本地阅读路径，不是模型生成摘要、全历史索引或永久消息链接。

## 系统位置与数据流

```mermaid
flowchart LR
  API["既有 canonical events<br/>GET events 或 SSE 合并"] --> E["useSessionController · events"]
  E --> P["conversationOutline(events) 纯投影"]
  P --> H["useSessionOutline · entries / open / target"]
  H --> T["工具栏「问答目录」+ 条数"]
  H --> D["共享 Modal · 问答列表"]
  D -->|"点选或 Enter"| J["jumpToEvent · 关闭并记下目标"]
  J --> R["两帧等待共享 Modal 还焦<br/>find data-event-id"]
  R --> S["会话滚动区 · 自动滚动与焦点交还"]
```

没有新增服务端组件。宿主继续负责认证、租户、事件持久化与分页；Runtime 和模型保持原样。目录只是对已取回事件的视图，不请求新内容，也不改变 SSE、账本或工作区文件。

## 投影规则

| 规范事件/情形 | 目录表现 |
|---|---|
| 新的 `user.message` | 生成一条待回答项；预览取用户文本，若另有图片则标出图片数量，不假装 OCR。 |
| 下一用户提问前首个可读 `agent.message` | 作为当前待回答项的答案预览；不会把工具步骤、思考、用量或错误当成回答。 |
| 可读助手回答之前没有已加载提问 | 保留独立条目，显示「更早的提问未加载」，仍可定位对应回答。 |
| 尚未有可读助手回答的提问 | 保留待回答项，标「暂无文字回答」；可定位提问。 |
| 泄漏工具协议或空回答 | 不进入摘要也不作为可读回答；隐藏异常消息不挂定位标记。 |
| 用户消息只有图片或文字含 Markdown | 只给有界文本和图片计数提示，不改写真实消息或替模型解释图片。 |
| 重复事件 id 或更早分页历史 | 投影按 id 去重；加载更多只是扩大已加载窗口，下一次计算补全条目。 |
| 工具、思考、用量、状态、错误、流式草稿 | 不增加目录行，也不更新它的文字回答；草稿不作为稳定答案。 |

每条 `OutlineEntry` 有稳定 `key`、从 1 起的 `position`、可空 `questionId`、问题预览、可空 `answerId` 与回答预览。`outlineTargetId` 优先回答，`outlineEntryLabel` 生成可读定位名称。当前问答提取是有界线性投影，不是长期持久化目录；该投影只为当前会话已加载数组工作。

`outlineSnippet(value, max=168)` 把 Markdown 源压成单段纯文本预览：移除围栏控制行、标题/引用/列表符号、强调、链接目标与 Markdown 结构，只留有限原始文本片段；图片光靠去标记不等于可读描述。先清理再以 Unicode 码点计数，过长才加省略号。`visibleTextPreview` 用于非 Markdown 的用户输入作为兜底。这里没有摘要模型、转录、实体提取、跨会话召回或正确性保证。

## 交互、焦点与滚动

- 工具栏既有 `hasMore` 外侧新增原生按钮「问答目录」与加载条目数。零条目时禁用并解释暂无可列出的问答；手机单按钮高度 44px，桌面紧凑 32px。
- 打开复用共享 `Modal`，有标题、说明、已加载范围提示、列表、脚注和关闭按钮。每行是原生按钮，包含编号、提问或独立回答预览以及目标动作；手机宽屏公平换行，列表自身滚动，不撑破视口。
- 点选行或键盘激活后先关闭，`useSessionOutline` 在两个嵌套动画帧后查找滚动区中的规范消息，避开共享 Modal 在关闭后归还焦点；待处理目标只用 ref，不把事件载荷复制到服务端或 localStorage。
- 自动定位临时设置 `scrollBehavior=auto`，按容器与目标矩形计算顶部留白并 clamp，随后恢复内联值；不使用依赖平滑结束的定时器。仅当目标不位于 `inert` 子树时调用 `focus({preventScroll:true})`，由既有全局样式显示绿色焦点环。目录标题与脚注说明这是已加载范围内片段，不冒称完整导出。

## 状态与消息标记

目录 hook 只持有条目 memo、`open` 状态与 pending target ref，不新建 context 或 store，不持久化阅读位置。共享 `ChatEventItem` 为规范 `user.message` 和可读 `agent.message` 根节点增加 `data-event-id` 与 `tabIndex=-1`，不改气泡语义或 ARIA 角色。`SessionChatToolbar` 只接收条目数和打开回调；`SessionOutlineDialog` 为展示组件；薄页面 `SessionDetail` 组合控制器与弹窗，继续不超过架构层行数门槛。

## 自动门槛与真实边界

`tests/conversation-outline.test.ts` 以 6 项纯函数和 SSR 断言保护：事实验证配对只取规范可读回答、未回答/独立回答规则、Markdown 与 Unicode 摘要边界、启禁用工具栏名称、异常消息不获得目录目标。完整 `pnpm verify` 统一跑类型、合同、运行时和构建；不花模型预算。

真实 Chrome159 对自有隔离会话与代表 OpenCode Go DeepSeek-V4.1-Flash、真实 Docker 验收两视口共 **62/62**：指针/键盘/触控打开，Escape 还焦触发按钮，定位较早已加载回答，真实新回合从待回答变为文字回答，重载后从当前加载窗口重建。具体耗时、费用、截图和 axe 计数见 [ADR-0075](../decisions/0075-conversation-outline.md) 与[验收报告](../verification/acceptance-report.md)。axe 有 `violations=[]` 但仍可能含 `color-contrast` incomplete，不当通过。

边界：只描述已加载规范消息，加载更早历史前无完整覆盖；不提供检索框、跨会话聚合、向量搜索、自动滚动到尚未渲染的历史、导出、共享链接、回答折叠、批注或阅读进度保存。实时流草稿尚未提交不显示为回答；目录与真实 SSE/分页同页更新滞后不影响规范消息本身。无浏览器标签推送、跨设备同步或对全部读屏器的手工验证。