# 架构决策记录（ADR）

本目录记录 YangCloud 从 v0.1、v1.0 到 v2.1–v4.3 的关键决定、代价与后续方向，均为 Accepted。0001–0009 为 v1.0 阶段；0010–0012 为 v2.1 生产化；0013 为模块边界重构；0014 为 v2.2 内置可观测；0015 为自绘 Select；0016 为 v2.3 版本化 Skills；**0017 为 v2.4 沙箱中心化 Runtime**，**0018 为 v2.5 Environment 配置、包安装、setup/startup 与 `/data` 生命周期**，**0019 为 v2.6 性能、稳定性、崩溃检查点与 named-volume 抢救助推**，**0020 为 v2.7 显式工作区权威状态与 FIFO 有界并发闸门**，**0021 为 v2.8 端到端图片多模态、工作区附件持久化与请求预算**，**0022 为 v2.9 控制台受审计沙箱终端、租约互斥与显式断开同步回执**，**0023 为 v3.0 控制台交互与视觉可访问性加固（Modal 焦点管理、确认流程、受控菜单、触控/对比度/语义与窄屏）**，**0024 为 v4.0 独立品牌、去除外部品牌/外链、自有接口边界与 Skills/错误字段的受控升级**，**0025 为 v4.1 控制台统一服务端分页、共享分页原语与取数 hooks 的依赖边界**，**0026 为 v4.2 tailnet-only Tailscale Serve 远程入口、加固启动姿态与可逆 CLI 边界**，**0027 为 v4.3 提示词写作辅助的宿主临时 SSE、显式应用、草稿不落库与独立用量账本**；补充 0005/0016/0019 的执行位置、信任边界、工作目录、恢复、用户输入与人工接入语义。当前范围与事实以 [README](../README.md)、[验收报告](../verification/acceptance-report.md) 与各架构页为准；建议先读 ADR-0006、ADR-0010–0027、[沙箱运行时架构](../architecture/sandbox-runtime.md) 与 [控制台终端架构](../architecture/console-terminal.md)。

| ADR | 决定 | 主要后果 |
|---|---|---|
| [0001](0001-local-first-monolith.md) | 单机模块化单体：Node/TypeScript + SQLite WAL + React/Vite 控制台，进程内 Runner/SSE | 快速得到真实闭环；不是多副本高可用 |
| [0002](0002-contract-independent-implementation.md) | 对外契约参照公开文档独立实现，采用自有品牌；只声称已验证部分 | 兼容矩阵明确记录缺口，未做付费 golden diff |
| [0003](0003-event-ledger-and-sse.md) | 事件账本为事实；SSE 是投影，2026-08-24 的 Last-Event-ID 语义；临时 delta 不落库 | 无 Last-Event-ID 不回放历史，需要历史 API + 轮询补洞；总线仅单实例 |
| [0004](0004-credits-and-accounting.md) | 1 credit = USD 0.01 list cost；稳态以 total_credits 快照为准；ledger 保留原 USD | 触发截断差异；runtime/tool credits 仍无计费 |
| [0005](0005-sandbox-named-volume.md) | Docker 沙箱用 named volume + docker cp 同步；宿主目录权威 | 规避本机 bind mount 挂起；拷贝开销、权限放宽、volume 不自动清 |
| [0006](0006-v0-1-scope-and-acceptance.md) | 用夜间垂直切片 v0.1 替代 38 周全量承诺；诚实列差距 | 多租户、强隔离、全量契约等仍是 backlog |
| [0007](0007-auth-and-local-console.md) | v1.0 的本地便利 cookie + 一次性 API Key；身份边界已由 0010 部分取代 | v1.0 单 workspace；当前登录/撤销/隔离见 0010；仍无成员 RBAC |
| [0008](0008-console-design-system.md) | React 19 SPA + 原创暖白/黑主按钮视觉体系 + 统一状态组件 | 15 个路由可演示；v1.0 补了 axe 0、响应式与人工浏览器回归，自动 E2E 套件仍缺 |
| [0009](0009-self-audit-hardening.md) | v1.0 用自验证据反哺：真实浏览器、无障碍、响应式、取消穿透与如实留边界 | 修复 Files namespace、不可中断 Bash 与部署重复触发守卫；仍只覆盖普通 Docker/单机范围 |
| [0010](0010-accounts-workspaces-session-cookie.md) | 首启 owner、注册独立 workspace、服务端可撤销 HttpOnly 会话、请求级 workspace 上下文与跨租户 404 | 取代万能 console Cookie；单节点账号系统，缺邀请/RBAC/2FA/找回/全局限流 |
| [0011](0011-scenario-template-library.md) | 内置 9 个版本化原创场景模板，实例化成普通可编辑 Agent，首任务只预填不自动发送 | 不实现 Craft Studio/Label Lab/Agentic Teams 专用产品，也不做模板市场 |
| [0012](0012-webhook-outbox-delivery.md) | 持久化 outbox + 20 个业务事件 + Standard Webhooks HMAC + 最多 3 次尝试 + 重定向暂停 + SSRF DNS pin | 单节点 at-least-once；无跨端点顺序、手工重放或多 worker 租约 |
| [0013](0013-modular-boundaries.md) | 按域拆服务端路由/跨路由服务，按职责拆前端 UI、壳、路由表与会话特性；pnpm arch/verify 守护 | 86 模块 0 循环 0 分层违规、行为不变；CSS 仍单文件、守卫是启发式 |
| [0014](0014-observability-built-in.md) | v2.2 内置请求账本、request ID、/live /ready 探针和租户观测视图；不先引入外部 APM | 请求与日志可关联、窗口口径明确；单节点有界扫描，无告警/OTLP/跨租户审计；日志不存正文与认证头 |
| [0015](0015-select-combobox.md) | 用共享自绘可访问 Select 替代全站原生下拉；portal 定位、组合框/列表框语义、搜索、键盘、手机端换行 | 交互一致且可测；需维护键盘/ARIA 与 z-index；不支持多选和虚拟滚动 |
| [0016](0016-versioned-skills.md) | Skill 拆为可启停的壳与不可变 ZIP 版本快照；turn 开始解析绑定，模型按需调用 `Skill` 才注入全文 | 旧平铺技能幂等物化；模型仍可不遵守/扩写。v2.3 时仅正文，v2.4 由 0017 扩展为容器内文件安装与脚本执行 |
| [0017](0017-sandbox-centered-runtime.md) | 每会话 Docker 沙箱内运行可信 Agent Runtime、模型循环、全部工具与技能文件；宿主只持密钥/状态/计费并经受控 Model Gateway 代理模型请求 | 真 key 不进容器、一次 turn 一能力；软预算仍可超一格、共享内核非 VM 级、网络边界与 Files 投影非实时见限制 |
| [0018](0018-environment-lifecycle.md) | 提供 cloud Environment：apt/pip/npm、setup/startup、/data canonical；可写容器 rootfs、可信 root 装包、环境脚本/服务 uid1001、工具 uid1000、tmpfs 标记按容器生命周期 | 每次容器启动执行，setup 失败阻断、startup 失败只提示不阻断；/data 卷持久但镜像层包非持久，禁用网络不能到 Gateway；共享内核非 VM，不实现 self_hosted 等 |
| [0019](0019-performance-stability-recovery.md) | 完整工具轮持久化检查点；中断 turn 先抢救 named volume 再由 Runtime 从下一 step 续跑；原子事件/chat/usage 事务；Runtime/Skill 内容指纹缓存、SQLite 语句缓存、close 有界宽限 | 工具至少一次而非 exactly-once，流式临时 delta 不重放；Files API 仍是轮末投影；缓存不替代隔离；真实 SIGKILL 已验一模型，非高可用/多副本 |
| [0020](0020-authoritative-workspace-bounded-scheduling.md) | v2.7 用 SQLite `workspace_authoritative_at` 标记显式区分卷/宿主权威；同步前清/成功后标、失败保留；进程级 FIFO `ConcurrencyGate`（默认 4，范围 1–64），关闭唤醒等待并优先取消排队 turn | 中断同步不靠内存集合，跨重启仍可判定；限额非 SLA/持久公平队列，仍无 exactly-once、强 VM 或多节点 |
| [0021](0021-multimodal-image-input.md) | v2.8 图片作为工作区附件持久化，事件仅存 file 引用；宿主 Gateway 校验并按模型模态准入；请求历史从新到旧共享 60 图/32 MiB 预算，超限旧图写明占位而不删原件 | 仅图片输入（无音频/文档/远程 URL/GC）；图片头校验不等于完整解码或病毒扫描；旧图可能不随请求但可在沙箱读取；仅一个代表视觉模型真调验收 |
| [0023](0023-interaction-visual-hardening.md) | v3.0 用真实浏览器逐路由检查并修复交互/视觉 badcase：Modal 栈与焦点 trap/归还、API Keys 页内嵌套确认、Agents 单一受控键盘菜单、Files 未保存切换丢弃确认、扩大触控目标/AA 对比/可聚焦滚动语义、手机概览最近会话布局 | 无新 API/DB/依赖或后端门槛（仍 57 项）；以真实 Chrome 布局/axe/49 项交互证据验收。非全量读屏/跨浏览器认证；不拦截侧栏 SPA 路由丢未保存编辑，axe incomplete 不当通过 |
| [0022](0022-console-sandbox-terminal.md) | v2.9 控制台通过同源 Cookie WebSocket + node-pty 进入当前会话容器，以 uid1000 运行 `/bin/bash -l`；单会话独占并与 Agent turn/归档/预算改/Files 写互斥，默认全局 4 个、空闲 30 分钟/最长 4 小时/输入限流；仅审计元数据；复用工作区权威 marker，手动 disconnect 先清理/同步再回执 | 用户可在容器内执行 uid1000 任意命令与默认网络访问，不是命令白名单堡垒机；与 Agent 互斥而非协同；无录制回放/多终端共享/HA；同步失败保留 marker、回执 false；非 VM/gVisor 强隔离 |

| [0024](0024-independent-yangcloud-release.md) | v4.0 只用 YangCloud 自有品牌与文档；Skills `source` 输入仅 `custom`/`builtin`（旧值 400），上游错误字段改 `upstream_status_code`；中性化历史标签/图源并保留事实；无新依赖、无表迁移 | 消费方需适配两处字段变更；旧归档语气经中性化；独立品牌不等于新增隔离/HA 或外部兼容承诺；验收与真实浏览器品牌审计见证据 |
| [0025](0025-console-list-pagination.md) | v4.1 控制台集合统一服务端 1 起分页 `page/page_size`，响应带 `data+pagination`；共享分页原语只依赖通用 UI，取数 hooks 独立于特性层；旧 Cloud offset 不变 | 无新表/依赖/运行时语义；跨请求总数可变、日志仅统计有界扫描；hooks/分页器不自动覆盖未来新页面；手机分页不换行、axe incomplete 不当通过 |
| [0026](0026-remote-access-tailnet.md) | v4.2 默认本机回环不变；加固启动关闭公开注册、Secure Cookie/HSTS；仅 tailnet 的 Tailscale Serve 终止 HTTPS 后代理回环，不启用 Funnel；可逆 CLI 只管理自有目标并验收；CSP 等既有安全头保留 | 远程设备必须登录 Tailscale 并满足 ACL，不是匿名公网入口；TLS 在 Tailscale 终止，无新增 HA/SSO/MFA/RBAC/找回或自动代理检测；系统代理需精确主机 bypass；非法加固配置失败关闭，本地开放默认保留 |
| [0027](0027-ai-prompt-writing.md) | v4.3 智能体编辑器加宿主侧 AI 提示词起草/优化：临时 SSE、只经 Model Gateway 调可用 chat 模型且 `allowWithoutTools` 无工具，资料/指令分离，输入限长 | 预览可编辑、替换需确认、应用到表单仍需保存；草稿与流片段不持久化，无历史/比较/自动评测；成功调用独立记 `prompt_assist` 用量并占用真实额度，不计入会话预算；正常停止不扣费但晚到完成竞态不可撤回；仅注意生成文本的格式/截断，不保证事实正确 |

## 阅读与维护约定

- ADR 只记录“决定 + 为什么 + 代价”；操作细节在 [README](../README.md)、产品 [01](../archive/v1.0/01-PRODUCT.md)、架构 [02](../archive/v1.0/02-ARCHITECTURE.md)、交互 [03](../archive/v1.0/03-INTERACTION-DESIGN.md)、契约 [04](../archive/v1.0/04-API-AND-COMPATIBILITY.md)、验收 [05](../archive/v1.0/05-TEST-ACCEPTANCE.md)、过程 [06](../archive/v1.0/06-DEVELOPMENT-LOG.md)、自验 [07](../archive/v1.0/07-SELF-AUDIT.md)、v2.1 生产化 [08](../archive/v2.1-production.md)、模块边界与重构验证 [09](../architecture/module-boundaries.md)、系统可观测 [10](../architecture/observability.md)。
- 状态若变更，在对应 ADR 顶部写明 superseded by；ADR-0010 已部分取代 ADR-0007 的本地便利 Cookie 与单工作区边界。先前 v2 调研文档仍是长期路线参考；v0.1 的收缩由 ADR-0006 明晰。
- v1.0 证据日期为 2026-12-19 Asia/Shanghai，v2.1 至 v2.9 为 2026-12-20。数字来自本机最终验收快照；如果后续修改 data/ 或再跑真模型，账本数字会变。v2.9 实测终端回执与 Agent 回读细节见 [ADR-0022](0022-console-sandbox-terminal.md) 与验收报告。v3.0.0 交互/视觉实测见 [ADR-0023](0023-interaction-visual-hardening.md) 与 [UI 聚合证据](../evidence/v3.0.0-ui-audit.json)。v4.0.0 独立品牌边界、受控字段升级与真实验收见 [ADR-0024](0024-independent-yangcloud-release.md) 与[验收报告](../verification/acceptance-report.md)。v4.2.0 的远程加固边界与真实 Tailscale/Chrome 验收见 [ADR-0026](0026-remote-access-tailnet.md) 与 [浏览器报告](../evidence/v4.2.0-remote-browser.json)。v4.3.0 AI 辅助的临时流、确认应用、停止片段与独立用量账本见 [ADR-0027](0027-ai-prompt-writing.md)、[桌面原始报告](../evidence/v4.3.0-desktop-qa.json)与[手机原始报告](../evidence/v4.3.0-mobile-qa.json)。