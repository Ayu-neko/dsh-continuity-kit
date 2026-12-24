# 兼容性

实测环境（2026-12-20，v0.1.0）：

- DSH **0.3.0-rc.4** 桌面版（Windows 10 19045）
- Python 3.12（`continuity.py` 只用标准库）
- Node 24.22.1（清单插件的 Host / 客户端）
- better-sidebar 0.35.1（右侧栏 tab 的 API）

| 组件 | 状态 |
|---|---|
| 文档 | v0.1.0 完成 |
| `tools/continuity.py` | v0.1.1；Python 11 个测试过；本机真数据 status 跑过；thresholdRatio 自动读（profile / cli / default） |
| 记忆模板 | v0.1.0 |
| 链式心跳提示词 | v0.1.0；本机实际链式心跳用同一套规则跑过 |
| 清单插件通用版 | v0.1.0；Node 5 个测试过；在本机测试 profile 用 install_bundle 装过：enabled=true、fiberPhase=active（UI 截图未验） |
| 干净工作区 `init → check → status → diary` | 2026-12-20 临时目录里跑过；2026-12-23 从 GitHub 重新 clone v0.1.1（02ee9fc）到空工作区再走一遍，通过（11 个 Python 测试也过） |
| 全新 DSH profile 从零安装 | **部分做**（2026-12-24）：临时 DSH_HOME + shipped web 模板新建 continuity-test → 装 dsh-continuity-board → 起 web（root 200）→ `/api/continuity-board` 200（读到 todo）。缺 better-sidebar，右栏 UI 未验；不是 desktop 模板 |

注意：

- DSH 0.3.0-rc.4 会按 `engines.dsh` 做版本门禁。
- 未在 macOS / Linux 上测试。
- 更新这张表时，写清日期与版本号。
