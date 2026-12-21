# 手动立即回收空闲沙箱

> v4.13.0 · 2026-12-21 · 相关：[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) · [沙箱生命周期](./sandbox-lifecycle.md) · [安全模型](../reference/security-model.md) · [控制台 API](../reference/console-api.md) · [验收报告](../verification/acceptance-report.md)

## 目的与边界

本能力回答“一个已经空闲的会话沙箱，能否现在释放而不必等自动 TTL，也无需关闭自动回收？”答案是：有权限操作该工作区的调用者可以请求立即回收，结果复用现有生命周期状态 `recycled`。它不是配额系统、不是删除接口，也不是强行中断：运行中的回合和活跃终端受保护。所有状态仍只在单机 SQLite 与本地 Docker 上有效。

## 一个请求如何落地

```text
POST /api/v1/cloud/sessions/:id/sandbox/reclaim   (Cloud API 工作区鉴权)
  → 按当前租户 findSession：不存在/已软删/跨租户 → 404 session_not_found
  → reclaimIdleSandboxNow(id)：获取该会话的生命周期互斥锁
      重新读取 sessions 与活跃句柄：
        非 idle / 存在 queued|running 回合       → 409 sandbox_busy
        terminal_sessions 为 starting|active      → 409 terminal_active
        workspace_authoritative_at 非空          → 409 workspace_unsyncing
        sandbox_state 为 recycled                → 200（已是目标状态，无写入）
        sandbox_state 非 running 或空闲起点为空 → 409 sandbox_not_idle
      docker rm -f yc-sbx-<session>（不加 -v）
        确认移除或 No such container/object → 条件 UPDATE + appendEvent
        其他 Docker 错误 → 503 sandbox_reclaim_failed，保持候选可重试
  → 200 sessionPublic(findSession(id))，含当前生命周期字段
```

HTTP 路由位于 `server/src/routes/cloud/sessions.ts`，错误映射保留统一错误信封；方法与后台自动清扫独立，`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 不关闭这个显式操作。具体字段、状态码与错误码见[控制台 API 的会话生命周期补充](../reference/console-api.md)。

## 共享的移除步骤与可审计条件写回

实现入口在 `server/src/sandbox.ts`。`reclaimVerifiedIdleSandbox(sessionId, idleSince, previousCount, trigger)` 只在调用者持有生命周期锁并已验证候选时使用。它负责移除容器、处理缺失容器、以旧状态和空闲起点做条件更新、递增累计回收次数并追加一条带 `trigger` 的事件。后台 TTL 清扫与手动请求调用同一个步骤；旧的 `reclaimIdleSandboxes` 继续只负责 TTL 过滤、锁与汇总。

| 项目 | 成功后的含义 |
|---|---|
| `sandbox_state` | `recycled`，容器被移除后不再有可执行沙箱；宿主和命名卷保留 |
| `sandbox_idle_since` | 清空；不再累计空闲时间或触发自动回收 |
| `sandbox_recycled_at` | 本次完成回收的时间 |
| `sandbox_recycle_count` | 在读取的旧值上 +1；仅实际回收成功才写 |
| `session.sandbox_recycled` | `{recycled_at, recycle_count, idle_since, trigger}`；本轮自动路径写 `idle_timeout`，手动写 `manual` |

若移除后状态条件未命中，重新读取并报告真实状态（已回收为幂等 200，否则 `session_changed`）；不增加计数、不追加事件。若 Docker 报告其他错误，状态不变、返回可重试的 503。`No such container/object` 是已经完成的证据，仍按本次成功步骤写回。这两个分支保证不会在容器还在时宣称已回收，也不会把旧事件复制为第二次回收。

## 何时可以回收

空闲自动回收和手动回收的第一步都需要会话没有执行责任。手动请求接受与 TTL 到达无关，因此一只刚进入 idle 计时的沙箱也可释放；但它不能带走正在使用它的终端的同步责任。若最近有终端关闭且工作区仍待同步，会暂时得到 `workspace_unsyncing`，等同步结束再试。以下守卫返回 409，且真实集成测试已验证它们保持 running 容器、状态与计数不变。

1. `terminal_active`：`terminal_sessions` 仍有 `starting` 或 `active`；先结束终端并等同步。
2. `workspace_unsyncing`：权威工作区切换标记仍存在。
3. `sandbox_busy`：会话非 idle，包括恢复中的回合计为运行状态，或仍存在 queued/running 回合行。
4. `already_recycled` 是请求的目标状态，映射为幂等成功而不是错误；`session_archived` 与 `session_not_found` 分别对应归档与不可见。

## 持久性、复活与 UI

`docker rm -f` 不删除命名卷。宿主 `data/workspaces/<sid>` 与 `yc-vol-<sid>` 保留原样；会话历史、消息、回合、事件也都不删。下一条消息再次启动沙箱时沿用原有 `ensureSandbox`：采用权威宿主工作区，在需要时重新创建容器/卷，再恢复 `running` 与新的空闲计时；累计回收次数保留，历史中的手动回收分隔不会被改写。真实终端打开也是按需复活的入口。内存中未保存的进程与终端缓冲不作为工作区持久化承诺。

前端只读会话投影与现有服务动作：`SessionAside` 在未归档、idle、`sandbox_state=running` 且有 `sandbox_idle_since` 时显示可操作按钮；有打开的终端、正在同步或状态忙时，要么禁用并解释，要么不显示操作。`SessionDialogs` 的确认框明确“内存中未保存的进程状态会丢失、工作区与命名卷保留”，`useSessionController.reclaimSandbox` 发同源 POST、以服务端返回的会话和 boot 刷新，并用成功 toast；失败关闭确认并报告 API 文案。`ChatEventItem` 根据事件顶层 `trigger` 区分“已手动回收空闲沙箱”和“沙箱空闲已回收”。

## 验证、限制与相关决策

- 自动清扫原有测试与本轮 `pnpm verify` **187 项通过**；新增 `tests/sandbox-reclaim-api.test.ts` 3/3，真实隔离服务与 Docker；`TTL=0` 证明手动不靠自动计时，而且既有自动回收没有被替换。
- [live JSON](../evidence/v4.13.0-sandbox-reclaim-live.json) 与[证据图库](../verification/evidence-gallery.md)记录真实 Chrome 两视口、55/55 检查、6 张截图、4 个 axe 状态。自动测试为程序化 provider 与真实 Docker，不代表所有模型或生产 SLA。
- 限制：只有单会话手动动作，没有批量清理、配额保证、跨节点协调、自动删除卷/工作区或保证外部文件持久化的全场景恢复。UI 的并发保护沿用服务端 409，不假装乐观成功。旧事件可能没有 `trigger` 字段，界面按自动文案处理。无新增表、迁移、依赖、模型或计费口径。