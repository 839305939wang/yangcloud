# ADR-0018：按 Qoder Environment 公开契约执行包安装、Setup 与 Startup

- 状态：Accepted（2026-12-20，Asia/Shanghai）
- 版本：v2.5.0
- 相关：[沙箱运行时架构](../architecture/sandbox-runtime.md)、[配置参考](../reference/configuration.md)、[ADR-0017](./0017-sandbox-centered-runtime.md)、[Qoder 兼容性](../reference/qoder-compatibility.md)

## 背景

ADR-0017 已把 Runtime、模型循环、六类工具和按需 Skill 文件放进每个会话的 Docker 沙箱。但是 Environment 仍只是容器资源规格：不能声明系统包，没有每次启动前后要运行的准备脚本，也没有 Qoder 官方文档所述的 `/data` 工作目录。用户要求从不完全确定的公开文档推测实现，而不是把猜测写成事实。

公开依据（Research 快照，不冒充官方源码）：`docs.qoder.cn/cloud-agents/environments` 及其容器/数据访问页面描述 cloud Environment 的 `config.packages`、`setup_script`、`startup_script`，以及每个沙箱启动先装包，setup 只成功一次，startup 每次执行；默认工作目录 `/data`，容器磁盘为临时层，持久产物应显式保存。

## 决定

1. **只承诺并实现 cloud Environment 的公开配置子集。** `config.type="cloud"`，`packages` 支持 `apt`、`pip`、`npm` 字符串列表；保留响应字段 `cargo/gem/go: []`，不接受非空值；`self_hosted` 或未知执行器明确 400 `invalid_environment_config`。每包管理器最多 128 项、单项 1–256 字符，取首字符与可用字符白名单，所有安装都直接 `argv` 给包管理器而非 shell 拼接。不安装任意 URL/本地路径包。
2. **脚本和包受有界输入。** `setup_script` 与 `startup_script` 必须是字符串，UTF-8 字节不超过 64 KiB。开启包的安装时使用 root 代为执行安装命令，因为普通 uid 无法修改镜像 rootfs；因此容器根fs 不再 `--read-only`。这是可用性换来的明确安全代价，见威胁表。
3. **每次沙箱启动 = 同一容器实例内首次 Runtime 启动/重建。** 在 `/opt/yangcloud/.environment` tmpfs 写内容摘要 marker，新容器自然为空。先执行包安装，成功后运行 setup；setup 成功才运行 startup；成功且可重入的 setup 不重复。startup 每次容器启动执行，成功保留其后台进程；失败留下“本次已尝试”标记而不再重试；setup 失败不写 done，修复后同实例可重试。服务重启但容器仍可复用不重复启动；只有 runtime revision/配置不匹配或容器消失才重建。
4. **失败语义分清。** setup 超时/非零阻断本 turn，Runtime 不启动、无模型调用、不做文件投影写入证明；返回结构化 `environment_setup_failed_error`，保留 stage、退出码/超时、stderr 摘要。startup 超时/非零不阻断，用 `session.error {type:"environment_startup_failed_error"}` 和下一次系统提示的 `environmentNotices` 告诉模型本次失败且不重试；仅提示不是安全判决。默认超时：包/setup 10 分钟、startup 5 分钟；可由运维 env 覆盖，但只允许正整数并按上限钳制。超时或失败会按进程归属清理脚本后代。
5. **专用 uid 1001 隔离环境脚本与守护进程。** 工具仍以 uid1000 运行；成功 startup 的后台服务属于环境，不能在被 turn 尾回收工具时误杀，也不能逃避失败/超时清理。Runtime 以可信 root 启动，两套子进程环境都使用白名单而非继承宿主/Gateway 能力；脚本由 `/bin/bash -lc` 语境的 stdin 传入，cwd `/data`。不依赖 root 读取其他 uid 的 `/proc/*/environ`（会因无 `CAP_SYS_PTRACE` 被拒绝）。
6. **`/data` 成为当前 canonical 工作目录，`/workspace` 保留兼容别名。** 容器 named volume 挂载 `/data`，启动入口删除旧 `/workspace` 并指向 `/data`；Tools cwd 与系统提示使用 `/data`，Files API 和宿主投影仍映射到既有 `data/workspaces/<sid>/`。Projection 是 turn 边界同步，不是共享实时文件系统；Environment 安装到容器 rootfs 的包不会随工作卷持久化。
7. **禁用网络仍意味着不能调用外部模型。** 单机版模型请求从容器经 Docker bridge 到宿主 Model Gateway；`network=disabled` 的 `--network none` 会断开这一路径。在独立代理/受限网络方案实现前，Runner 明确以 `environment_network_disabled_error` 拒绝该环境的模型步骤，而不是让其莫名超时。UI 与 API 文档说明该限制。
8. **后向兼容。** 旧环境无配置列时默认空包与空脚本；DB 迁移仅增加列/默认值；原 API 创建/部分更新仍可用，环境列表返回 `config`，全局共享修改对后续 turn/启动生效，不声称是单 turn snapshot。当前测试只验证一个代表模型及脚本化 Gateway，不声称全部 Qoder Environment 功能。

## 被放弃的选项

- **永远只读根、只靠 tmpfs volume 安装**：普通工具无法系统级安装 apt/pip/npm 包装到系统路径，保留 `--read-only` 又会与真实 Environment 契约冲突；因此接受 rootfs 可写和更高隔离要求。
- **把 setup/startup 用工具 uid1000 跑并轮末扫 UID**：无法区分成功 startup daemon 与本轮工具胎，要么误杀服务，要么遗留超时进程；选专用 uid1001 + 显式归属清理，但多一个身份/权限协调复杂度。
- **setup/startup 内容直接作为 shell 命令参数**：会暴露于命令行/环境，且转义与长度难保证；通过 stdin 传给受限 bash，输出有界摘要。
- **假装完整支持 self_hosted/images 内核**：当前无外部 runner 调度与 attestation；返回错误比静默忽略更诚实。

## 后果与验证

- 自动：`pnpm verify` 含纯配置校验用例与真实 Docker pip 安装、setup/startup 执行计数、同容器不重跑、重建重跑、startup uid1001 daemon 存活、setup 阻断、startup 不阻断提示等；另有合同测试覆盖部分更新、非法配置不落库与租户校验。它们是功能/隔离边界测试，不是性能或抗恶意代码证明。
- Live 三轮：同一真实 Environment 配置 `pip install six==1.16.0` + setup/startup 追加日志并起服务；前两轮确认同容器不重跑、startup 后台继续、`/workspace` 实为 `/data`、`six` 可用；验收者删 idle 容器后重建，第三轮确认 setup/startup 重跑、新容器内进程新 uid/PID、同时既有 named volume 产物仍可读并编辑。见 [真实生命周期证据](../evidence/v2.5.0-real-environment-lifecycle.json)。
- 未完成：`self_hosted` runner、镜像自定义、仓库克隆/快照、storage buckets、完整容器生命周期暂停/恢复、rootfs 级包快照回滚、无外网但可访问 Gateway 的隔离网络。可写 rootfs 让已运行脚本影响后续包与系统文件；仍为共享内核 Docker，不是 VM 级隔离。