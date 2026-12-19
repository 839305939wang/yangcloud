# 文档图集 · 13 张原创图

这组图是 YangCloud v2.2.0 的技术沟通材料，不是界面截图。截图与审计 JSON 见 [证据目录](../evidence/README.md) 与 [证据图册](../verification/evidence-gallery.md)。

## 图索引

| 编号 | 图（PNG / SVG） | 内容 |
|---|---|---|
| 1 | [从任务出发的文档地图](./01-document-map.png) · [SVG 源](./01-document-map.svg) | 三类读者、四层文档与入口导航：先按任务选路，不必从第一页读到尾。 |
| 2 | [能力地图：从一次任务到可运营平台](./02-capability-map.png) · [SVG 源](./02-capability-map.svg) | 从描述任务到证据的能力链，当前 v2.2 的范围与三条未做的产品场景边界。 |
| 3 | [信息架构：五组导航，15 个入口，18 个路由](./03-information-architecture.png) · [SVG 源](./03-information-architecture.svg) | 侧栏五组、15 个条目与 18 个页面路由（另有 404）；进入页面后的事实优先顺序。 |
| 4 | [控制台线框：克制留白，但要先把事实放对](./04-console-wireframe.png) · [SVG 源](./04-console-wireframe.svg) | 控制台壳、侧栏、顶栏、内容区、线框与响应式规则；数据都来自真实接口。 |
| 5 | [用户旅程：从第一句话，到可回放的证据](./05-user-journeys.png) · [SVG 源](./05-user-journeys.svg) | 四条主旅程：新用户、模板规划、故障/取消、运营观测；每步用户看到什么与哪个系统保证。 |
| 6 | [系统架构：一只进程内的控制台，外部真实世界的工位](./06-system-architecture.png) · [SVG 源](./06-system-architecture.svg) | 浏览器、Express/React、Node 进程服务与运行时、SQLite/文件/日志、外部模型与沙箱的边界。 |
| 7 | [一次 Turn 的时序：模型可以重试，事件不能重放](./07-session-turn-sequence.png) · [SVG 源](./07-session-turn-sequence.svg) | 从 POST 用户消息到 SSE 帧、工具执行、用量快照、idle 的 12 步；重试/重连边界。 |
| 8 | [Session 状态机：四个持久状态，一个容易误会的“canceling”](./08-session-state-machine.png) · [SVG 源](./08-session-state-machine.svg) | idle/running/rescheduling/terminated 的合法迁移；canceling 只是 cancel 接受响应，不是持久状态。 |
| 9 | [认证与租户边界：谁的 Token，决定谁能看到哪一行](./09-auth-tenant-boundary.png) · [SVG 源](./09-auth-tenant-boundary.svg) | /api/auth 公开入口、Cookie 与 API key 两条主路径、工作区过滤和跨租户 404/401。 |
| 10 | [Webhook 出站：发件箱先落库，重试三次，接收端必须幂等](./10-webhook-outbox.png) · [SVG 源](./10-webhook-outbox.svg) | 事件→outbox→HMAC 签名 POST→成功/重试/3xx 暂停；SSRF 公网 pin 与逐次尝试审计。 |
| 11 | [可观测性管线：每个请求有 ID，每个数字能解释，每个探针说真话](./11-observability-pipeline.png) · [SVG 源](./11-observability-pipeline.svg) | 请求日志 JSONL、SQLite、探测与聚合 → overview/logs → 系统可观测页面；窗口与隐私口径。 |
| 12 | [发布与质量循环：不是“已验证”，而是可复核的每一步](./12-release-quality-loop.png) · [SVG 源](./12-release-quality-loop.svg) | 六阶段质量环、v0.1→v2.2 版本弦、自动门槛/真实 E2E/证据边界三本账。 |
| 13 | [数据模型：一条 Session 的工作，最后都落到可追溯的行](./13-data-model.png) · [SVG 源](./13-data-model.svg) | 四域逻辑 ERD：身份、配置、运行核心、自动化与出站；约束、快照与 Session/账本不变量。 |

- 唯一清单：[manifest.json](./manifest.json)，记录每张图的 id、标题、说明、源文件、PNG、宽高。PNG 宽统一 1600，高度因排版不同。
- SVG 是可编辑源文件：有中文 title/desc 与 viewBox；PNG 由同一 SVG 经无头 Chrome 输出。配色沿用控制台暖白 #f7f6f2、墨绿 #173f30、苔绿强调与少量红/金风险色。
- 所有途径文档统一采用拱形底、小号 kicker、编号与页脚。图内容是架构/流程示意，不代替验收证据。图 12 中“软预算”示例、图 11 合成 5xx 夹具都按实说明。

## 重新生成与校验

在仓库根执行：

```bash
pnpm docs:diagrams              # 按 manifest 重渲染全部 PNG（需本机 Google Chrome；可用 YANGCLOUD_CHROME 指定）
pnpm docs:diagrams --only=13,01 # 只重渲染部分
pnpm docs:check                 # 文档链接、可达性、图源、PNG 尺寸、围栏、疑似密钥
```

渲染脚本：scripts/render-docs-diagrams.mjs。校验脚本：scripts/check-docs.mjs。如果只改文字，先改 SVG（或按架构文档重生成 SVG），再渲染；不要只改 PNG。

## 维护约定

1. 新图登记到 manifest，保持 order 连续；png 宽高与渲染结果一致。
2. 每张图要回答一个读者问题，正文用一段话说明“怎么看这张图”。
3. 不复制第三方品牌截图或图标；不把合成夹具伪装成事故。
4. 改数据事实（版本、测试数）后同步 [验收报告](../verification/acceptance-report.md) 与 [README](../README.md)。详情见 [文档编写约定](../AUTHORING.md)。
