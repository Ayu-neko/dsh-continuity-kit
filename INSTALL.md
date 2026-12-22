# 安装 · Getting started

v0.1.0 在 **DSH 0.3.0-rc.4**（Windows 10）上测过。需要 Python 3.10+；清单插件还要 better-sidebar（另一款 DSH 插件，0.35.1 测过）。

> 只有要用右侧栏清单的人需要装插件。水位工具、模板、链式心跳，只靠 Python 就能跑。

## 3 分钟接入

### 1. 拿到仓库

```powershell
git clone https://github.com/Ayu-neko/dsh-continuity-kit.git D:\tools\dsh-continuity-kit
```

（或者网页上 Code → Download ZIP，解压到一个你记得住的地方。）

### 2. 把模板放进你的工作区

```powershell
cd D:\tools\dsh-continuity-kit
python tools\continuity.py init --workspace C:\path\to\your-workspace
```

它会**不覆盖已有文件**地放进这些：

| 文件 | 做什么 |
|---|---|
| `CONTINUITY.md` | 给这个工作区里的 AI 看的接入说明（下一步就是让它读这个） |
| `memory/handoff.md` `facts.md` `warm.md` `todo.md` | 四张记忆卡（空模板） |
| `memory/diary/` `notes/自习/` | 目录，先用着 |
| `tools/continuity.py` | 水位 / 日记 / 检查的小工具 |
| `continuity/heartbeat/prompt.zh.md` | 链式心跳的提示词原文 |
| `continuity/heartbeat/config.example.json` | 默认值（给人看的） |

想覆盖已有文件时加 `--force`（小心）。`init` 必须先在这个 kit 的 checkout 里跑（它要读 `template/`）。

### 3. 让助手读接入说明

在 DSH 里打开你的工作区，对助手说：

> 先读 `CONTINUITY.md`，然后按它给我挂上链式心跳，第一次定在从现在起 90 分钟后。

它会用你的 DSH 的 `schedule_create` 建第一条一次性任务（标题「心跳（链式）」）。
之后每一次被叫醒，prompt 会叫它再排下一条。

### 4. 装续航清单（可选）

在 DSH 里：**插件（Plugins）→ 添加插件（Add plugin）** → 选这个目录：

```
D:\tools\dsh-continuity-kit\plugins\dsh-continuity-board
```

启用它，按一次浏览器刷新（Ctrl+R）。右侧栏的 **+** → 「续航清单」。
也可以对助手说：「用 plugin_manager install_bundle 安装 D:\tools\dsh-continuity-kit\plugins\dsh-continuity-board」。

它需要先装好 **better-sidebar**（提供右侧栏 tab 接口）。没装的话：待办数据不会丢，只是页面上看不到。

### 5. 验一下

```powershell
python tools\continuity.py check
python tools\continuity.py status
```

`status` 会打印两行：显示水位（surface 估算）和压缩压力（provider 真实用量）。
第一行小一点是正常的；**阈值看第二行**。

## 装完以后长什么样

- 每次醒来：`python tools/continuity.py status` → 看水位 → 干活 → 写日记 → 排下一次。
- 换窗前：按 `CONTINUITY.md` 的「换窗口」四步写 handoff。
- 右侧栏「续航清单」：上半是 `memory/todo.md` 的待办，下半是全部定时任务。

## 怎么关掉

- **停心跳**：`schedule_list` 找到标题「心跳（链式）」的任务，`schedule_edit` 暂停或删除它。不回消息不等于停链。
- **关插件**：插件（Plugins）里把「续航清单」关掉。它不改你的 todo 文件。
- **全撤**：把 init 放进工作区的那几份模板删掉（先确认里面没写字）；`tools/continuity.py` 也可以删。没有写到注册表、没有后台服务。

## 常见问题

**`status` 说没找到会话缓存**
DSH 还没跑过会话，或者 DSH 的 home 不在默认的 `~/.dsh`。可以用环境变量 `DSH_HOME` 或 `DSH_CONTINUITY_PROJCACHE` 指路。加 `--session <前缀>` 可以看指定的会话。

**清单里的待办是空的，但有写 todo**
看 `GET /api/continuity-board` 返回的 `todoFile` 指到哪了。默认是 DSH 工作目录 + `/memory/todo.md`；也可以设 `DSH_CONTINUITY_WORKSPACE`，或在 profile patch 里设 `continuity-board` 的 `todoFile`。详见插件的 README。

**没有「续航清单」这一页**
先确认 better-sidebar 在；再确认插件是启用的；然后 Ctrl+R。新会话的右栏是分开记的，要用 **+** 手动加一次。

**能换个压缩阈值吗**
真正生效的是你的 DSH profile 里 `compaction-basic` 的 `thresholdRatio`；改完后直接重跑 `status`，它会自己读（`DSH_PROFILE_DIR`，其次 `DSH_PROFILE`；都没设但只有一个 profile 时也会找到它）。读不到或 disabled 时回退 0.4。想临时看别的值就 `status --ratio 0.5`，手传优先。

**它联网吗**
不。`continuity.py` 只读本地 DSH 缓存和本工作区文件；插件只读写 `memory/todo.md` 与 DSH 自己的 schedule 服务。DSH 自己调用模型是 DSH 的事，与这套模板无关。
