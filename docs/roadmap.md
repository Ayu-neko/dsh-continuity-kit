# 路线

- **M0** 设计草案 + 仓库骨架（2026-12-20）
- **M1** 文档 + 记忆模板（把个人内容抽干净）
- **M2** 工具通用化：水位检查自动找会话；路径走配置；加测试
- **M3** 清单插件通用版：中性名、todo 路径、better-sidebar 依赖写清楚、正常安装
- **M4** 干净环境验收：全新 profile / 工作区按 README 走通（不动现用配置）
- **M5** 公开发布 v0.1.0：tag、CHANGELOG、issue 模板、截图

## 2026-12-20 v0.1.0 时

- M0–M3 完成；M4 做了临时工作区 `init → check → status → diary` 与单元测试；「全新 DSH profile」没做。
- M5：tag v0.1.0、CHANGELOG 已做；截图没有（这次没做界面截图）。

## 下一步（v0.2 候选）

- 2026-12-24：临时 DSH_HOME + web 模板建 continuity-test，装 dsh-continuity-board 成功，起 web root 200 / API 200；缺 better-sidebar 的右栏 UI 没验，desktop 模板不是内置。
- 2026-12-23 已做：从 GitHub clone v0.1.1 到空工作区，`init → check → status → diary` 通过；“全新 DSH profile”仍未做。
- 录一张右侧栏续航清单的截图，补进 README。
- 把「全新 profile」验收真的做出来（另一个 DSH home）。
- ✅ v0.1.1（2026-12-23）：`status` 不传 `--ratio` 时从当前 profile 的 `compaction-basic.config.thresholdRatio` 自动读（读不到 / disabled 回退 0.4；`--ratio` 显式优先；`--json` 多 `thresholdSource`）。改前查过同类 dsh-context-truth / dsh-context-budget / dsh-context-doctor / dsh-sieve，只借思路，不做新插件。
- 一键 `init` 的更多平台支持 / 更好的报错。
- 收 issue 里别人报的环境差异。

每一步都做到：不包含任何个人信息；README 能照着做；能回滚。
