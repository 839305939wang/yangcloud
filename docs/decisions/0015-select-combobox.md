# ADR-0015 · 全站下拉使用自绘可访问 Select

- 状态：Accepted
- 日期：2026-12-20
- 范围：控制台共享 UI 与 5 个页面的 8 个选择控件
- 相关：[控制台设计第 4.2 节](../design/console-design.md#42-自绘-select统一选择控件)、[前端架构](../architecture/frontend-architecture.md)、[验收报告](../verification/acceptance-report.md)、[证据图册](../verification/evidence-gallery.md)

## 背景

2026-12-20 的使用者截图显示：新建会话弹窗的“执行环境”打开了 macOS 原生 select 的蓝色系统按钮列表，与本项目的暖白、细边框、墨绿控件完全不一致。复查发现原生 `select` 不只是一处——新建会话的环境/记忆库、部署的智能体/环境、模板的默认模型、文件工作区的会话、观测日志的方法/状态，共 8 个，分散在 5 个页面文件。它们对长模型名、provider、资源摘要、搜索和键盘行为无能为力，不能只靠改 CSS 解决。

项目有“共享 UI 不依赖 API/store、页面只编排”的边界，也有实际的 390 手机视口与 axe 质量门槛，所以不引入一个带私有样式的表单库，也不在页面重复实现下拉。

## 决定

全部 8 个调用点改用 web/src/ui/Select.tsx，页面只提供 options 数据、value 和 onChange；原生 `select` 标签在前端源码中清零。共享组件通过 React portal 把菜单挂到 body，使用 fixed 定位并随窗口 resize 或外层 scroll 重定位；视口边缘自动夹取，下方空间不足时向上展开。

- **公开的组件契约**：`value`、`onChange(value)`、`options`（`value/label/description?/text?/disabled?`）、`label`、`placeholder`、`className`、`disabled`、`searchable?`、`menuMinWidth?`。默认选项数 ≥8 时显示搜索框，调用方可以显式关闭。输入法/读屏读者需要的名称来自 `label`，选项的可读文本来自 label、description 或 role。
- **键盘与语义**：触发器是 `button[role=combobox]` 并维护 `aria-expanded`；只有打开时才输出 `aria-controls` 和 `aria-activedescendant`。菜单根为有名称的 `region`，列表与选项分别为 `listbox`、`option` 并带 `aria-selected`。支持上下/Home/End/Enter/Space/Esc/Tab 与 typeahead；搜索输入有独立可读名称，过滤 label/value/description；选定后关闭并归还焦点；Esc 只关闭菜单而不关闭所属 Modal。
- **呈现与边界**：触发器、菜单、搜索、选项 check 和说明遵循设计 token；可选 `menuMinWidth`（Files 用 480px）。≤600px 时长选项标题与说明换行而非 ellipsis 截断。菜单不跳转、不异步取数；disabled 选项不可选；空搜索有说明。
- **测试用的观察面**：选项保留 `role=option`、truncation 与激活元素的真实 DOM 状态，因此可以用浏览器几何断言检查视口包含、长文本裁切、焦点与键盘闭环；无需依赖实现细节去点坐标。

## 被放弃的方案

1. **只给原生 select 加 CSS**：无法控制 macOS 弹层、长选项与搜索；照旧的系统视觉就是本轮触发问题，故不采用。
2. **引入成熟组件库的表单控件**：会带入新的样式体系、可访问依赖和打包体积，且我们的 8 个下拉需求明确；在本轮自行保持共享 primitives 的边界更小。
3. **每页复制弹层**：短期更快，但会把键盘、外部点击、定位和 ARIA 修复散布到 5 个页面，违背刚刚确立的组件化结构。

## 代价与限制

- 需要自己维护键盘、ARIA、定位和 z-index；没有第三方组件的广泛使用验证。
- 没有多选、无虚拟滚动（当前最大是 30 个模型，一次渲染 30 个 option）；也未做跨操作系统真实读屏员全流程或 Safari/Firefox 全矩阵。
- 自绘控件无法从浏览器原生表单校验受益，调用页仍要自己做字段与业务合法性校验。

## 验证

- 2048×1088 与 390×844 Chrome 实机确认：环境/记忆库/模型/部署/文件/筛选的菜单可见且不裁切，下方菜单自动夹取或上翻，长标签在 390 行换行；真实键盘 Enter 选定后焦点回触发器，Esc 只关菜单；模板 30 个模型输入 `claude` 后仅剩 Claude Haiku 5.5 · OpenCode Go 并可选。
- 真实观测日志筛选：POST 得 5 行、4xx 得 4 行、清除回 100 行；不是静态展示。
- axe-core 4.10.2 等过渡结束后的最终结果：模板使用弹窗 closed `violations: []`（38 passes），30 模型菜单 open `violations: []`（43 passes）；各有 26 个 `color-contrast` incomplete 节点，未把 incomplete 当通过。读取到的报告是 [axe JSON](../evidence/v2.2.0-axe-select-template-model.json)，390 几何摘要见 [mobile-audit JSON](../evidence/v2.2.0-select-mobile-audit.json)。四张截图在下文证据表及 `docs/design/console-design.md` 链接。
- 不宣称全站每个状态都自动读屏验证、所有浏览器通过或已测控件性能；本次限于真实使用的两种视口与模板/新建会话/文件/观测的代表性路径。

## 证据

| 证据 | 所示 |
|---|---|
| [v2.2.0-select-template-model.png](../evidence/v2.2.0-select-template-model.png) | 模板默认模型打开 30 项，说明与 check |
| [v2.2.0-select-new-session-env.png](../evidence/v2.2.0-select-new-session-env.png) | 新建会话：执行环境带资源摘要 |
| [v2.2.0-select-files-mobile.png](../evidence/v2.2.0-select-files-mobile.png) | 390：Files 长会话标题换行无裁切 |
| [v2.2.0-select-template-mobile.png](../evidence/v2.2.0-select-template-mobile.png) | 390：模型菜单完全在视口内 |
| [v2.2.0-axe-select-template-model.json](../evidence/v2.2.0-axe-select-template-model.json) | closed/open 两组 axe 最终结果 |
| [v2.2.0-select-mobile-audit.json](../evidence/v2.2.0-select-mobile-audit.json) | 390 几何/焦点/键盘与错误摘要 |

来源文件：`web/src/ui/Select.tsx`、`web/src/styles.css`、5 个调用页面。本 ADR 不修改数据模型、API、版本号或计费。
