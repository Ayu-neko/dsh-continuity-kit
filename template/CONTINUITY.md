# DSH Continuity Kit —— 这个工作区的接入说明

> 这页是写给「接手这个工作区的 AI 助手」看的。读完照做即可，不需要再去读整个仓库。

## 你手上有这些

| 文件 | 是什么 |
|---|---|
| `memory/handoff.md` | 换窗口时第一页要读的交接：现在到哪、下一步是什么 |
| `memory/facts.md` | 常青事实卡：换了窗口也不能错的几条 |
| `memory/warm.md` | 最近聊到哪（有时效，过期清掉） |
| `memory/todo.md` | 待办；也是 DSH 右侧栏「续航清单」的数据源 |
| `memory/diary/YYYY-MM.md` | 流水日记（`continuity.py diary` 会写这里） |
| `tools/continuity.py` | 水位看板 + 写日记的小工具 |
| `continuity/heartbeat/prompt.zh.md` | 链式心跳的提示词（原文） |

## 先认路：看水位

```bash
python tools/continuity.py status
```

它会给你两行数：

- **显示水位**（surface）：启发式估算，**不用来判断压缩阈值**。
- **压缩压力**（pressure）：provider 报回来的真实用量，`contextPressure.pressureTokens`。

自动压缩（`compaction-basic`，`thresholdRatio` 默认 0.4）看的是
`tokenMeter.measure().totalTokens`——大致等于上一次真实 usage 的 totalTokens，
再加那之后新进对话的 surface 增量。对 1,048,576 的窗口，0.4 的线是 **419,430 token**。

怎么理解：

- 压力到 40%：正常，下一步前会自动压缩。压完看它有没有回落。
- 压力过了 45% 还没回落：看日志里的 compaction 事件，可以试 `/compact`；再不行就写 handoff、换窗。
- 不用见 35% 就换窗。压缩是常规动作，不是事故。
- 显示水位一般比真实压力低（我们实测约 1.34 倍）。别拿显示水位当阈值。

每次心跳、每次大活收尾，都看一眼，把数字记进 handoff。

## 挂上「链式心跳」

1. 把 `continuity/heartbeat/prompt.zh.md` 整篇读一遍。
2. 用 DSH 的 `schedule_create` 建一条**一次性**任务：
   - 标题：`心跳（链式）`
   - prompt：用那个文件的原文（里面的「本条原文」指的就是它自己）
   - target：当前会话（`this_session`）
   - 时间：从现在起 1–2 小时随机，具体到分钟，避开整点和半点。
3. 以后每次被这条消息叫醒：先给自己排下一条，再做事。

第一次可以手动建；之后每一次都靠 prompt 里的「排下一次」把链子接下去。

**怎么停：** 删掉或暂停那条「心跳（链式）」任务即可。不回消息不算停。
每一条心跳都会消耗模型 token，别把间隔设得太短。

## 换窗口（handoff）

1. 把当前状态写进 `memory/handoff.md`：在做什么、下一步、哪些文件、踩过什么坑。别抄聊天原文。
2. 用 `schedule_list` 查一遍定时任务；该跟到新窗口的逐条改 target。
3. 写一条日记。
4. 新窗口先读 `memory/handoff.md`，再干活。
5. 新窗口正常后，旧窗口可以归档（备份、索引、归档标记）。

## 第一次醒来可以先做

```bash
python tools/continuity.py check
python tools/continuity.py status
```

`check` 会告诉你还差哪个文件。`memory/handoff.md` 若还是空的，就写下你现在的任务和下一步。
之后每一次醒来，先读 `memory/handoff.md` 的最上面一段。
