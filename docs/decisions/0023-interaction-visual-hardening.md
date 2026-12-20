# ADR-0023：控制台交互与视觉质量加固（v3.0.0）

> 状态：Accepted · 2026-12-20 · 适用：YangCloud v3.0.0 控制台。前序：[ADR-0015 自绘 Select](0015-select-combobox.md)、[ADR-0022 控制台终端](0022-console-sandbox-terminal.md)。本轮只加固前端交互/样式、版本标识与证据；不改变 API、数据库、沙箱或计费语义。

## 背景：真实操作发现的问题

v2.9.0 的页面结构和视觉体系一致，但仅凭静态截图不足以证明交互合理。v3.0.0 在真实 Chrome 对生产控制台逐路由采样，执行键盘/指针操作、窄屏布局和 axe 扫描，发现以下 badcase：

| 区域 | 观察到的 badcase | 风险 |
|---|---|---|
| 通用 Modal | 仅处理 Escape；没有 focus trap、打开后 root 未 inert；靠近子输入框 autoFocus 后取 activeElement，关闭时焦点落到 body | 键盘用户可 Tab 到背层，关闭后丢失上下文；两层弹窗无法只关顶层 |
| API Keys | 关闭一次性密钥用浏览器原生 window.confirm；窄屏操作列只有 sr-only 表头，绝对定位辅助文本把页面撑宽；表格不可聚焦 | 弹窗风格割裂、无统一焦点恢复；手机横向溢出或读屏无法理解列 |
| Agents 操作菜单 | 原生 details 菜单无 aria-expanded/controls 管理、无方向键/Esc/外点关闭/焦点回退 | 多菜单与键盘、读屏、确认归档交接不可预测 |
| Files | 切换文件/会话直接丢弃未保存编辑或弹原生 confirm；缺少切换后结果解释 | 用户容易误丢编辑，且原生弹窗不符合视觉与焦点管理 |
| 手机概览 | 最近会话的标题被右侧状态/费用/时间挤到约 53px，几乎不可读 | 重要内容在 390px 宽度下退化 |
| 触控与对比度 | 多处文字/图标按钮高 17–23px、开关 20px 高；tab 计数与遮罩密钥对比度低于 4.5:1 | 手机误触、低视力识别困难 |
| 可访问语义 | 可横向滚动表格/代码未标记可聚焦区域，多个同名代码理会造成 landmark 混淆；省略文本无提示 | 键盘无法进入内滚区，读屏结构含混 |

## 决定

1. **Modal 统一管理栈、focus trap 与焦点归还。** 模块级栈保证只有最上层响应 Escape；打开时给 #root 设 inert、给 body 加 modal-open，关闭最后一层恢复。初始焦点若已被弹窗内 autoFocus 控件占用则保留，否则优先 .modal-body 中首个可见可聚焦控件、再 footer 首控件/弹窗本身。打开过渡的 render 阶段记录 opener，避免子控件 autoFocus 已移焦后才捕获；清理时仅在 opener 仍 connected 且不处于 inert 子树才归还，否则调用显式 returnFocus。Tab/Shift+Tab 在顶层内循环，backdrop 指针关闭，关闭按钮有可读名称。
2. **破坏性/一次性流程用页内确认。** API Key 保存令牌的关闭动作进入嵌套 ConfirmModal；只有确认才真正丢弃密钥。取消/Escape 仅关闭顶层确认并保留密钥，最终关闭后焦点经稳定 trigger ref 返回“新建 API Key”。归档确认同样显式回退到归档前 trigger。
3. **操作菜单改为受控的可访问 menu。** 同一时刻只开一个；trigger 报告 aria-expanded/controls，打开聚焦首项，方向键循环，Home/End 移动，Escape 回 trigger，Tab 关闭不困住焦点，指针外点关闭；归档先关菜单再以稳定 trigger 作为确认取消后的焦点。菜单项最小高度 36px。
4. **Files 的未保存保护改为显式状态机与页内确认。** 编辑器只比较内存内容与原文件，区分 file/session 两类 pendingSwitch；确认文案说明具体后果，Esc/取消保留内容与选择，确认只丢弃内存修改不写服务端。beforeunload 继续保护浏览器刷新/关闭。**边界：**未拦截侧栏 SPA 路由跳转或浏览器前进后退中的编辑丢失，也不自动保存；原始文件未被修改。
5. **响应式调整以内容可读为先。** 手机概览 recent-row 改为标题/摘要独占一行、状态/费用/时间在下方换行，标题最多两行；长省略文本保留 title 提示；Select 触发器的 ReactNode 标签也给出可读 title。表格保持横向滚动而非压扁列；操作表头可见。
6. **触控目标、对比度与滚动区域语义统一在 tokens/样式与共享组件。** 文本链接/图标按钮/复制按钮/开关扩大命中区到至少约 32px，不改变主要排版密度；调整 tab 计数与 masked key 色彩达到 AA 对比。滚动容器命名 role=region、tabIndex=0 且标签唯一；代码块用 role=group 避免重复 landmark；统计组有 role=group 与名称；表头带 scope=col。
7. **不新增前端依赖或后端契约。** 样式仍集中在 styles.css，行为在 Modal/Files/Agents/ApiKeys/共享 UI；版本标识升 v3.0.0，自动门槛仍为 57 项后端/运行时测试，新增交互/视觉验证以真实浏览器证据归档，不把 axe 未决项当通过。

## 代价与限制

- 焦点管理增加栈状态和显式回退约定；新弹窗若绕过 Modal 或依赖特殊首焦，需要遵守同一模式。受控菜单需维护单一 menu state。触控扩大可能与紧凑布局冲突，已在桌面/390px 下量测。
- 被省略内容仍依赖 title/原生 tooltip，不等于完整屏幕阅读器朗读优化；未做全量手动读屏（VoiceOver）验收、所有浏览器矩阵或全 WCAG 审计。axe 的 color-contrast incomplete 仍存在，未宣称 0 incomplete 或全面合规。
- 未实现自动保存、跨页未保存路由拦截/草稿恢复、拖拽排序、模态动画偏好之外的整套动效系统；未改变任何后端 API、权限模型、沙箱隔离或数据格式。
- 浏览器自动交互脚本属验收工具，未纳入 pnpm verify CI；今后改 Modal/Files/Agents 需重跑同等真实浏览器探针。

## 验证结果（2026-12-20，生产 v3.0.0 构建）

- **布局与运行时**：真实 Chrome 1440×900 与 390×844 各 19 路由（18 页面+404），console/HTTP/runtime issues 均 0；桌面/手机页面横向溢出 0，触控小目标 0，未命名交互 0。桌面仅 2 处有意省略（Files 长会话标题、观测健康摘要）均有提示；手机仅 5 处带 title 的省略（3 会话标题、2 工具路径）。手机表格/代码内部滚动属预期，外层 docW 保持 390。
- **axe-core**：桌面与手机各 18 路由，violations 全为 0；首轮发现并修复 tab 计数/masked key 对比、可聚焦滚动区、重复 landmark、部分 ARIA 属性。desktop 113 / mobile 586 个 color-contrast incomplete 仍保留报告，不判为通过或违规。
- **真实浏览器交互**：49 项全部通过。覆盖 API Key 弹窗初始焦点、inert、Tab 双向循环、Escape/backdrop 关闭与归还、保存密钥嵌套确认只关顶层、最终归还稳定 trigger、临时 key 创建/撤销与清理；Agents 菜单展开/方向键循环/切换/Escape/外点/Tab/归档交接；Files dirty 标记、保存可用、切文件/工作区确认、取消保持、刷新 beforeunload 保持、确认丢弃内存修改并加载新会话；手机菜单边界及项高 36px、可见操作表头与可聚焦内滚区域。
- **自动门槛**：pnpm verify 保持 57 项通过、113 TS 模块/0 环/0 层违规、Vite 构建成功；最终输出见 [验收报告](../verification/acceptance-report.md) 与 [证据 JSON](../evidence/v3.0.0-ui-audit.json)。截图证据：桌面菜单、Files 丢弃确认、手机菜单、手机 API Keys、手机修复后的概览，均为原始 Chrome JPEG。