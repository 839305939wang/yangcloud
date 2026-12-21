# YangCloud 仓库维护约定

本文件适用于 YangCloud 之后所有人类与自动化迭代。仓库：[839305939wang/yangcloud](https://github.com/839305939wang/yangcloud)。

## 每一轮开始之前

- 开始新的功能或修复前，先检查 `git status --short --branch`。上一轮已交付的代码、版本号和发布说明必须先提交并打标签；不要在上一个迭代的未提交改动上继续叠加下一轮。
- 尚未收尾的工作先走完下面的发布流程。跨多轮的大型改动可以保留功能分支，但合并到 `main` 的每个完整版本必须可验证、可回退。
- 运行环境：Node.js ≥ 22、pnpm 10、Docker；本机若 Git 报缺少命令行工具，先 `export DEVELOPER_DIR=/Library/Developer/CommandLineTools`。

## 每轮收尾与发布

1. **同步版本号**：在 `package.json` 与 `server/src/version.ts` 把 `X.Y.Z` 升到同一个新版本（兼容修复用 patch，新能力用 minor，破坏性变更用 major）。只发布纯数字 `X.Y.Z`。
2. **验证**：功能迭代运行 `pnpm verify`；涉及文档再运行 `pnpm docs:check`。保留真实验收证据与边界说明，不把未运行或不完整的检查写成通过。
3. **检查提交内容**：`git diff --check`、`git status --short`。绝不提交 `.env`、密钥/令牌、`data/` 数据库/用户文件、`.research/`、`node_modules/`、`web/dist/` 或本机浏览器登录态。不把 GitHub 凭据写进 remote、脚本或仓库文件。
4. **提交代码**：把已验收的这一轮写入 `main`，提交说明清楚标出 `(vX.Y.Z)`。不要用强制推送或改写已发布历史。
5. **打版本标签并推送**：在干净且与 `package.json` 同步的 `main` 提交上运行 `pnpm release:tag`。脚本要求版本同步、工作树干净且位于 `main`，创建轻量标签 `vX.Y.Z`，然后原子推送 `main` 与标签到 `origin`。`pnpm release:tag -- --dry-run` 可先检查；失败时不要绕过去手工移动旧标签。
6. **GitHub Release**：每个对外迭代在 GitHub 为已推送的 `vX.Y.Z` 发布同版说明，标题用 `YangCloud X.Y.Z`，中文正文至少写清主要变更、验证结果（数量与范围）、限制/升级注意与文档入口。发布说明属于该不可变版本；更正用下一 patch。令牌只从系统凭据或当前进程环境读取，不落盘到仓库。

脚本不代替真实验收，也不擅自提交或推测版本。已经推送的标签不可移动或删除；漏改或需要修正时提升 patch 版本并发布新标签。历史 `v0.1.0` 到 `v4.19.0` 已按实际版本首次提交回填，中间没有单独升版的重构/文档提交留在相邻版本标签之间。
