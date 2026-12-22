# CHANGELOG

## v0.1.1 — 2026-12-23

### Changed

- `status` 不传 `--ratio` 时，从当前 DSH profile 的 `compaction-basic.config.thresholdRatio` 自动读；读不到或 disabled 回退 0.4；显式 `--ratio` 仍优先。
- 没有 `DSH_PROFILE_DIR` / `DSH_PROFILE` 的普通终端里，若只有一个 profile，也自动找到它的 `cordis.patch.yml`；多个 profile 就不猜。
- `--json` 多一个 `thresholdSource` 字段：`profile` / `cli` / `default`。
- 加了 4 条阈值相关单元测试（Python 7 → 11）。
- 查过同类后只做这一薄层：`dsh-context-truth` / `dsh-context-budget` / `dsh-context-doctor` / `dsh-sieve` 已做过监控、审计、裁剪和 UI，这套件仍保持「不装插件、终端可跑」。

## v0.1.0 — 2026-12-20

第一个能装上用的版本。在 DSH 0.3.0-rc.4 / Windows 10 上测试。

### Added

- `tools/continuity.py` — 纯标准库单文件：
  - `status [--all] [--json]`：显示水位、压缩压力、阈值、离阈值还差多少、健康判定；
  - `diary "..."`、`tail n`：写 / 看 `memory/diary/YYYY-MM.md`；
  - `init --workspace <dir>`：不覆盖地拷模板；
  - `check`：看模板和会话缓存都在不在。
- `template/CONTINUITY.md` — 给工作区里 AI 的接入说明（水位、心跳、换窗、清单）。
- `template/memory/` — handoff / facts / warm / todo 四张卡。
- `template/heartbeat/prompt.zh.md` — 链式心跳提示词；`config.example.json` 是默认值。
- `plugins/dsh-continuity-board/` — 通用化后的续航清单（原名 dsh-xi-board）：
  - 中性名、locale（en/zh）、icon、README；
  - todo 路径不再写死：`config.todoFile` → `DSH_CONTINUITY_WORKSPACE` → `workingDirectory.defaultDirectory` → cwd；
  - `GET /api/continuity-board` 多回 `todoFile`，文件缺失时给明确错误。
- `tests/` — Python 7 个、Node 5 个单元测试。
- `INSTALL.md` — 三分钟接入、排错、卸载。

### 是什么变好了

- 以前 `ctx_check.py` 只看一个数；现在两行都打，并按 thresholdRatio 判「到线了」。
- 以前插件带个人路径和个人名字；现在这些都没有。
- 以前只有文档；现在有：模板、脚本、插件、测试、安装说明。

### 已知限制

- DSH 还是 RC。接口变了得跟着改（见 docs/compatibility.md）。
- 只在 Windows 10 测过；macOS / Linux 没有测。
- 没有做「全新 DSH profile 从零安装」的自动化验收，只在临时工作区与现有测试环境验证过。
- 清单插件需要 better-sidebar；没有它只是看不到右栏页，不影响模板和 `continuity.py`。
