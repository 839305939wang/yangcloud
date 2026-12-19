# ADR-0001 · 单机模块化单体优先

- 状态：Accepted · 2026-12-19 · 关联：[02 架构](../archive/v1.0/02-ARCHITECTURE.md)、ADR-0006

## 背景

v2 的长线设计把它当作多人团队与多租户 SaaS，暗示独立 API 网关、Postgres+Redis+对象存储等组件。但开工时 `yangcloud/` 没有业务代码，用户要求在第二天早上看到一个真实可用成品。先用大量时间搭分布式底座，会把“真模型 + 真工具 + 可见账本”的验证推迟到最后，风险不可接受。

## 决策

采用单机可部署的模块化单体：Node 22 + TypeScript(ESM) + Express 5 提供 API 与 Console 静态资源；React 19 + React Router 7 + Vite 6 做浏览器 SPA；`node:sqlite` 的 DatabaseSync + WAL 落 `data/yangcloud.db`（外键开启、busy_timeout）。Turn Runner、SSE 广播（进程内 EventEmitter）、20 秒部署 ticker 和 HTTP server 在一个 Node 进程内，但代码按 gateway/runner/events/sandbox 等模块分开。

## 备选与为什么没选

- **Postgres + Redis Streams + 独立 worker + SSE gateway：** 架构上更符合 v2 长线，但意味着额外迁移、连接、部署、重试与一致性问题，当夜无法证明全链可用。数据库里已有的他人 Postgres/Redis 容器不属于本工程，没有借用。
- **Serverless/云托管：** 需要外部账户与部署权限；本机真实 Docker 沙箱才便于从头验证文件闭环。
- **纯前端 mock：** 无法验证模型流、工具、账本；否决。

## 后果

正面的：一个 `pnpm start` 即可看全流程；数据库单文件可查、真实数据持久；类型检查覆盖 server/web/tests；后续按接口边界可将 SQLite 换 Postgres、EventEmitter 换 Redis Streams。

代价：SQLite 写入串行，EventEmitter 只进程内，重启会中断 SSE 连接（客户端轮询兜底），Runner 没有跨实例抢占；不支持水平扩展、高可用或压测结论。`node:sqlite` 在 Node 22 有 ExperimentalWarning，未在更广运行时矩阵验证。

## 证据

`server/src/db.ts`（DatabaseSync、WAL、seed）、`server/src/index.ts`（HTTP、ticker、cleanup）、`server/src/events.ts`（总线）；最终 `/api/health` 在 http://127.0.0.1:4310 回 200；docs/05 §1 与 §6。
