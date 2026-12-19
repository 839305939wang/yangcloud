# ADR-0008 · 控制台采用原创暖白设计系统与 React SPA

- 状态：Accepted · 2026-12-19 · 关联：[03 交互](../archive/v1.0/03-INTERACTION-DESIGN.md)、[README 数据与边界](../README.md)

## 背景

参考的 Qoder 控制台是浅色高留白、窄侧栏、卡片圆角、黑主按钮和绿色次 CTA；我们要让 Cloud Agent 控制台对中文用户直观，但不应照抄品牌视觉，也不值得为内网单机控制台搭 SSR 团队。

## 决策

采用 React 19 + React Router 7 的 Vite SPA，由 Express 服务构建后的 `web/dist`；`web/src/styles.css` 定义设计令牌（暖白背景 #f7f6f2、白 surface、ink #171918、muted #777974、line #e7e5df、accent #2d6c4e、红/琥珀提示色、16px 圆角、Inter/PingFang 字体、等宽数据字体）。共享组件包含 Button/Modal/Field/PageHeader/StatusBadge/Pill/EmptyState/CodeBlock/Spinner/Switch/Toast；v1.0 起侧栏分「开始 / 智能体平台 / 资源 / 配置 / 可观测性」五组，<=1200px 收为带遮罩和 Esc 关闭的抽屉（见 [0009](0009-self-audit-hardening.md)）。

15 个路由页面：概览、智能体列表/新建/编辑、会话列表/详情、环境、文件、技能、记忆、部署、模型、用量、API Keys、Webhooks、API 参考。会话详情有 Markdown 消息、工具调用折叠卡、状态与结束原因标签、Credits 预算卡、环境卡与工作区文件入口。模型页显示可用性计数/价格/上下文/限制原因且可刷新；文件页按会话浏览/读写/删除，保留未保存状态；错误以中文可读文案和 toast 显示。

## 备选与为什么没选

- **Next.js SSR：** 对该内部 SPA 增加构建/服务器复杂度，对验收没有实质收益。
- **复制参考截图视觉：** 不尊重原创且维护差；只借鉴信息架构与浅色高留白方向。
- **一次写入一个 CSS 模板：** 实际按功能 CSS1–CSS4 分段追加；新 modal 漏样式后来补上，是已知过程教训。

## 后果 / 已知债

正面：统一视觉语言、可点按的语义按钮/表单/状态、15 页实际可走查；中文界面、数据密集页可读。代价：CSS 单文件较大、JS 主包 645.97 kB（Vite 仅 >500 kB 提示，未做路由级 code-split）；v1.0 才补上 390/768/1024/2048 的响应式走查、抽屉可访问性和 axe 0 violations（见 07），仍无跨浏览器矩阵或系统无障碍认证；只有脚本化浏览器审计与人工驱动 E2E，无 Playwright 自动 UI 回归；部分按钮/复杂交互仍偏 MVP。

## 证据

`web/src/App.tsx`、`components.tsx`、`styles.css`、各 page TSX；docs/03 设计令牌与交互清单；docs/05 §4 11 张 `docs/evidence/*.png`。
