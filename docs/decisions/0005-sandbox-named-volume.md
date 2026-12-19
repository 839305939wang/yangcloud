# ADR-0005 · Docker 沙箱采用 named volume + docker cp 同步

- 状态：Accepted · 2026-12-19 · 关联：[02 §7](../archive/v1.0/02-ARCHITECTURE.md)、[06 F4/F5](../archive/v1.0/06-DEVELOPMENT-LOG.md)

## 背景

目标让模型在真实隔离容器内 Bash 与文件工具工作，并保留宿主可读的会话工作区。最初用 `docker run -d --volume <宿主目录>:/workspace ...`，本机第一次真实 E2E 的 Bash 就卡住：容器状态 Created/Pid0，Docker CLI 也无返回，后续调用同样失败；重启 Docker CLI 后 echo 临时成功但复发。隔离实验指向该 macOS Docker Desktop 的 host bind mount 启动路径，未进一步定位到 Docker 内部根因。

## 决策

容器改用 Docker named volume `yc-vol-<session_id>` 挂 /workspace；数据权威仍是宿主 `data/workspaces/<session_id>/`。每次工具执行前将宿主文件用 `docker cp` 同步到容器 volume，执行后把 volume 拷到宿主 staging，替换宿主目录；宿主机可直接读写与文件 API 持久化。容器以 node 用户 1000:1000 运行；导入前对宿主副本临时放宽目录 0777、文件 0666（跳过符号链接）以保证容器可写。Docker 子进程超时用 SIGKILL，start 后 inspect State.Running 必须为 true，否则报 sandbox_unavailable。执行参数含 --init、--cap-drop ALL、--no-new-privileges、pids/cpus/memory 限制，env.network=disabled 时 --network none；exec 用 timeout 的安全回退 + Node 侧额外 12 秒超时。

## 备选与为什么没选

- **继续 host bind mount：** 在目标机器实际不稳定，用户无法等待下一轮环境修复。
- **不要容器、直接宿主跑 Bash：** 破坏工具与沙箱边界、隔离不可信命令无法成立。
- **只挂 tmpfs/FS 不持久化：** 会话结束后宿主看不到文件，无法验收“文件持久化 + 可下载/编辑”。

## 后果

真实 E2E 修复后 Bash 成功：输出 sandbox-ok、/workspace、hello.txt 22 字节与内容，宿主文件 sha256 6b477226...；UI 仍保留修复前失败工具卡的 is_error:true。代价：每次工具 exec 有 docker cp 全目录同步开销，大工作区会变慢；权限放宽仅适合可信本机工作区；named volume 在容器移除后未必自动删除，需要额外清理；没有资源配额磁盘大小、镜像签名或 gVisor/microVM 级隔离；不比容器强安全鸿沟。

## 证据

`server/src/sandbox.ts`（syncHostToSandbox/syncSandboxToHost/execInSandbox/cleanupOrphanSandboxes）；`sandbox/Dockerfile`、build.sh；docs/05 §3.1 与 §6；docs/06 F4/F5。
