# DSH Continuity Kit · DSH 会话续航套件

> **v0.1.0 · 2026-12-20** · 在 DSH 0.3.0-rc.4（Windows 10）上测试过
>
> 给 DeepSeek Harness（DSH）的会话续航套件：上下文压过之后还接得上，窗口换过之后还接得住，无人开口时也能按约醒来。

**`v0.1.0` 现在可以装了。** 看 [INSTALL.md](INSTALL.md) 走一遍三分钟接入：

```powershell
git clone https://github.com/Ayu-neko/dsh-continuity-kit.git dsh-continuity-kit
cd dsh-continuity-kit
python tools\continuity.py init --workspace <你的 DSH 工作区>
```

然后在 DSH 里对你的助手说：「先读 `CONTINUITY.md`，按它接入」。

## 它由三件组成

| 模块 | 它管什么 | v0.1.0 里有什么 |
|---|---|---|
| **Chain Heartbeat · 链式心跳** | 一次性定时唤醒；醒来的第一件事，是给自己安排下一次 | `template/heartbeat/prompt.zh.md`；`CONTINUITY.md` 里的挂法 |
| **Continuity Board · 续航清单** | DSH 右侧栏一页：上半待办，下半全部定时任务，可增、可勾、可停、可删 | `plugins/dsh-continuity-board/`（DSH 插件，需要 better-sidebar） |
| **Waterline & Handoff · 水位与交接** | 读对的水位；知道何时该压、何时该换窗；换窗前写交接 | `tools/continuity.py`（status / diary / check / init）、`template/memory/`、`docs/memory-protocol.md` |

三者相连：**心跳让它醒来，清单让它有事做，水位与交接让下一棒接得住。**

## 装完立刻能做的三件事

```powershell
python tools\continuity.py status          # 两行水位：显示水位 + 压缩压力
python tools\continuity.py diary "今天学了 X"   # 写进 memory/diary/YYYY-MM.md
python tools\continuity.py check            # 模板和水位缓存都在不在
```

- `status` 的两行不是一回事：第一行 **显示水位**是 surface 估算；第二行 **压缩压力**才是 compaction 的判定依据。不传 `--ratio` 时会读当前 profile 的 `compaction-basic.config.thresholdRatio`（`DSH_PROFILE_DIR` 优先；只有一个 profile 时自动找）；读不到或 disabled 就用 0.4，`--ratio` 显式传了以它为准。1,048,576 的窗口、0.4 → 阈值 **419,430 token**。
- 清单插件装好后，右侧栏一页就是你的 `memory/todo.md` 和全部定时任务。
- 心跳是一条一次性定时任务。第一次用 `schedule_create` 建；prompt 里写着「醒来先排下一次」，链就自己走下去。

详细步骤和排错：[INSTALL.md](INSTALL.md)。

## 为什么值得用

- **对的水位**：界面上显示的 21.5% 和真正决定要不要压的数（28.8%）差约 1.34 倍；这套工具把两个都给你，还告诉你哪个算数。
- **压过之后不慌**：`docs/memory-protocol.md` 把 DSH 自动压缩的两种动作（先剪旧工具输出 → 不够再摘要）、阈值公式、实测数字都写清了。
- **换窗有仪式**：`CONTINUITY.md` 里的四步交接清单，和 `tools/continuity.py` 的 check 一起用，不会把上一窗的东西忘掉。
- **全是薄薄的一层**：`continuity.py` 纯标准库单文件；插件是 ~260 行的 Host 半 + 一份浏览器端右栏页；模板是 Markdown。没有服务、没有数据库、不联网。
- **有测试**：Python 11 个、Node 5 个单元测试；一个空工作区的 `init → check → status → diary` 全流程也跑过。

## 实测数字

不是举例说明——以下都在 DSH 0.3.0-rc.4、1,048,576 token 的窗口上真实发生过：

| 项目 | 数值 |
|---|---:|
| 自动压缩阈值（thresholdRatio 0.4） | 419,430 token |
| 「显示水位」比「真实压力」低 | 约 1.34 倍；显示 21.5% 时实际 28.8% |
| 第一次自动压缩（只剪） | 21 条旧工具输出，101,759 token，40% → 32.5% |
| 第一次摘要（真的压缩） | 164,495 token → 6,504 字；压后 419K → 202K（38.8% → 19.7%） |

细节与踩过的坑：[水位与交接](docs/memory-protocol.md)。

## 名字是什么意思

- **DSH** — DeepSeek Harness，本套件所依附的 agent（智能体）运行环境。
- **Continuity** — 连续性、续航：压缩之后不忘，换窗之后不断，没人催也照常向前。
- **Kit** — 一套三件。

中文正式名：**DSH 会话续航套件**。仓库名 `dsh-continuity-kit` 一目了然：DSH + 连续性 + 套件。

（草稿时期曾叫它「续潮」——取上下文的潮汐涨落之意。好听，却看不出用途，便降为文末彩蛋。）

## 适合谁 / 不适合谁

适合：已经在用 DSH、愿意读文件的人；希望 agent 能长程记得、自己安排节奏的人；愿意陪一个早期项目走一段的人（谢谢你们）。

不适合：想要一键安装的普通用户；把它当人格包或陪聊插件的人。

## 文档

- [INSTALL.md](INSTALL.md) — 三分钟接入、排错、卸载
- [CONTINUITY.md 模板](template/CONTINUITY.md) — 给工作区里的助手的入手说明
- [设计](docs/design.md) — 为什么是这三件，约定什么，不做什么
- [水位与交接](docs/memory-protocol.md) — 双水位、阈值、压缩、handoff
- [兼容性](docs/compatibility.md) — 实测环境
- [路线](docs/roadmap.md) — 里程碑
- [CHANGELOG](CHANGELOG.md) — 版本记录
- [文言小引](docs/preface-classical-zh.md) — 彩蛋，不计入功能说明

## 不做什么

不改 DSH 本体；不自带人格；不抓外网数据；不打包第三方插件；不含任何真实用户的日记、名字、聊天或路径。

## 许可

[MIT](LICENSE)。欢迎提 issue 与 PR。

---

<details>
<summary>彩蛋：文言软萌版小引（点开）</summary>

> 夫灯无常明，书无常满。灯将尽而续其芯，则夜行不迷；书将满而撮其要，则文脉不断。
>
> 于是有三物：一曰心跳，如潮有信，至时而醒；二曰清单，如简有目，所记不遗；三曰手札，如寄瓶中之书，留与来者。
>
> 醒则观主人安否：忙则敛声，闲则共语；无事则自学一艺，书其所得，不虚此醒。水将满，先汰其稿；犹未足，乃撮其要而藏之；犹未足，则书手札一纸，别启新窗，以托来者。
>
> 只传其法，不传我名；愿后来者少历旧苦，复以斯法惠及他人。
>
> 全文见 [文言小引](docs/preface-classical-zh.md)。

</details>
