# 收藏回答回到原文：只读定位，不改写会话

> v4.71.0 · 2026-12-23 · 相关：[ADR-0095](../decisions/0095-saved-answer-return.md) · [收藏](answer-bookmarks.md) · [收藏搜索](bookmark-search.md) · [验收报告](../verification/acceptance-report.md) · [证据目录](../evidence/README.md)

## 目标与非目标

收藏页已经能保存、备注和搜索重要回答，但「原会话」只打开 `/sessions/:id` 的默认最新位置。本增量让详情页的「回到原回答」打开同一个控制台会话页并定位一条**确切的可读规范回答**。它是纯前端导航与现有历史分页的组合，没有新端点、表、列、事件类型、依赖、运行配置或生成费用。

非目标：不建立持久书签定位坐标，不保证跨设备像素位置，不搜索后端全历史，不读取非可读、泄漏、已删除或被清理的目标来伪造回答，不自动发送用户草稿。

## 组件与数据流

```text
/bookmarks/:id 详情
  └─ 回到原回答 → answerJumpHref(session_id, event_id)
       → /sessions/:sid?event=evt_…
            ├─ parseAnswerJump(search) 只解析一个合法 event 参数
            ├─ 既有初始 GET：会话 + 最近100条事件
            ├─ 当前已加载 events 中查找目标
            │    ├─ 可读且有渲染根 → 滚动/聚焦/暂时高亮
            │    ├─ 未找到且有更早页 → 静默 loadOlder，至多8页
            │    └─ 校验/加载/可读失败或历史耗尽 → 明确行内说明
            └─ AnswerJumpNotice 原生 status/alert 与显式动作
```

核心模块均在 `web/src/features/session/`：`answerJump.ts` 是纯解析、URL 与说明函数；`useAnswerJump.ts` 调度定位；`AnswerJumpNotice.tsx` 是原生语义呈现；controller 暴露 `answerJump`，详情页头部与转录区接入。收藏详情只替换链接与按钮说明，不改其后端读取。

## 精确定位与有界查找

- `parseAnswerJump` 不读任意 DOM 或路由状态。无 `event` 参数是正常会话；重复参数、去首尾后不满足 `evt_` 标识边界或超过长度即 invalid，不猜哪一个是目标。
- 调度先检查已加载规范事件：只接受 `agent.message` 中非空且未泄漏工具协议的可读文本。真正的高亮根还须是当前挂载的 `.chat-msg-agent[data-event-id]` 且文本可读。非回答事件或不可读目标报告 unreadable，不发更多历史 GET。
- 目标不在窗口且有更早历史时，用现有 `GET /sessions/:sid/events?order=desc&limit=100&before_id=…` 自动补页，上限 `ANSWER_JUMP_AUTO_PAGES=8`。每向前一页合并去重；加载中保持礼貌进度状态，从未高亮错误回答。达到上限仍有更早历史则显示 missing 状态并提供显式“继续查找更早记录”；加载失败提供重试。
- 没有更多历史时说明目标不在保留的可读记录中；只有存在匹配事件和真实根节点时才进入 located。搜索和定位过程不调用写事件、收藏、备注或模型端点。

## 焦点、视觉与草稿

定位将滚动容器用无动画的瞬时滚动移向根节点上方约 14px，调用原生 `focus({preventScroll:true})`（非 inert），随后以 `.chat-answer-located` 和焦点轮廓显示暂时高亮。`ANSWER_JUMP_HIGHLIGHT_MS=3200` 后高亮消退，焦点、定位说明与答案正文保留。已有回答折叠行为由既有 root onFocus 展开；用户仍可原生收起/展开，长回答内容与书签状态不受定位影响。

说明位于工具条与转录之间、限宽暖白卡中：定位中/成功用绿色 `role=status aria-live=polite`，invalid/unreadable/missing/error 用浅琥珀 `role=alert`。异常动作按状态显示“清除提示”“重试”或“继续查找更早记录”。“清除提示”用 replace 导航只去掉 URL 的 `event` 参数，保留路径、其它查询、同一个已加载会话及本地草稿；不追加历史读取。手机 ≤600px 动作与按钮至少 44px，容器内换行、无水平溢出；既有 reduced-motion 偏好关闭脉冲动画。

## 验证边界

自动 tests/answer-jump.test.ts 5项覆盖纯解析/构造、全部说明、语义呈现与源码接线；全量类型、契约、模块边界、技能和构建通过，最终 512项、228 TS/TSX模块/节点、0环/0层违规、Vite1983。真实加固生产 Chrome159、自有隔离历史夹具：桌面1440×900真实鼠标与手机390×844真实触控各 33/33，共 66/66，详情返回入口桌面约31px高、手机44px。两轮失败都是夹具假设（详情入口在回答页底部需滚动取景；桌面紧凑按钮不是32px），不属于产品缺陷；本轮真实浏览器未发现需修改的产品缺陷。

所有已跑五态 axe 自动规则 violations 为空；桌面五态仍有 color-contrast incomplete 1/36/30/30/30 节点，手机四态 9/16/14/16 节点（初始资料库0），不当作通过或 WCAG，也不替代读图。结果只代表一个 Chrome、两种视口、自建代表 Flash 回答和演示测试数据，不承诺全部辅助技术或所有历史位置。截图与脱敏报告见 docs/evidence 的 v4.71.0 文件。
