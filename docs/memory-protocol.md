# 水位与记忆交接

## 两个「水位」

先分清这两个数：

- **显示水位（surface）**：token-meter 的启发式估算，`contextPressure.surfaceTokens`。偏小（cache 命中多时尤其明显）。
- **压缩压力（pressure）**：provider 报回来的真实用量：`inputTokens + cacheReadTokens + cacheWriteTokens`，不含 output。`contextPressure.pressureTokens`。

自动压缩拿来判断的是第三个：

`tokenMeter.measure(session, header).totalTokens = 上次真实 usage 的 totalTokens（含 output）+ 此后新增的 surface 增量`

## 阈值

DSH 的 compaction-basic 用：

```
threshold = floor(min(W * thresholdRatio, W − reservedCompletion − headroomTokens))
```

实测配置：W = 1,048,576，thresholdRatio = 0.4，headroomTokens = 65,536，reservedCompletion = 请求的 maxTokens = 256,000。
→ threshold = min(419,430, 727,040) = **419,430**。每个 step 前比一次，`totalTokens ≥ threshold` 就触发。

`continuity.py status` 从 2026-12-22 起会自动读 profile 的 `thresholdRatio`，但阈值只按 `W × ratio` 这一支算，没读 headroom / reservedCompletion。ratio 很高、后一支先到时它显示的线会偏大；那一步以 DSH 的判定为准。

## 两个水位差多少

2026-12-19 17:44 实测：surface 225,865（21.5%）vs pressure 302,348（28.8%），约 1.34 倍。
所以「显示水位 30–33%」的时候，真实压力已经在 40% 附近。**不要把显示水位当阈值。**

## 触发后发生什么

1. 到线时先跑 **tool-result-pruner**：把旧的、大的工具输出遮起来。
2. 剪完如果已经低于阈值，就结束，**不调摘要**。
3. 还高于阈值 → **摘要**：用当前模型路由重放对话前缀，再加一条 “CONTEXT CHECKPOINT COMPACTION” 指令；结果是一条 user 角色的消息，包在 `<compacted-summary> ... </compacted-summary>` 里，替换最旧的一段。最近约 16% 逐字保留，系统提示与工具定义保留。
4. 失败会在日志里留下 `compaction/end`；旧消息不丢。

两条实测：

- 2026-12-19 18:17:28：usage 419,665 过线 → 只有 prune：21 条旧 tool/result，101,759 token，没摘要。压力 40% → 32.5%。
- 2026-12-20 12:43:51：摘要：替换 164,495 token（382 条）→ 6,504 个字符；摘要请求本身 253,361 token（cacheRead 246,784）；压后 totalTokens 419K → 202K，压力 38.8% → 19.7%。

## 见到摘要怎么办

`<compacted-summary>` 是一条 user 角色的消息，但它不是用户说的话。前面有一段 `This is an automatically generated checkpoint ...`。把它当背景，直接接着干活，不要对它说「收到」。细节丢了去查 `memory/handoff.md`、日记和会话历史文件。

## 什么算危险

- 压力 ≥40%：正常，应该会压。
- 压后未降、连续失败，或日志里出现 compaction/end 错误：先查日志，再试 `/compact`；仍不行就换窗。
- 压力 >45% 还没回落：不必硬撑，写好交接，换窗。
- 也不必见 35% 就换窗：压缩是常规动作，不是事故。

## 换窗（handoff）

先把最近的状态写到 `memory/handoff.md`：

- 现在在做什么、做到哪、下一步是什么
- 关键决定和踩过的坑
- 需要什么文件/路径
- 别把聊天原文抄进去

然后：

1. `schedule_list`，把该跟到新窗口的定时任务逐条改 target 到新会话。
2. 写日记。
3. 新窗口先读 handoff。
4. 新窗口正常后再归档旧窗口（备份 + 卡片 + 归档列表）。

## 日常文件

| 文件 | 作用 |
|---|---|
| `handoff.md` | 换窗第一页：现在的情况和下一步 |
| `facts.md` | 常青事实卡（一屏以内） |
| `warm.md` | 最近聊到哪（有期限） |
| `diary/YYYY-MM.md` | 流水日记 |
| `todo.md` | 待办清单（清单插件的真源） |

## `/compact`

手动压缩：`/compact`（**不带参数**）。只在 agent 空闲、且还没有在压缩时能用；不看压力，立刻把旧的一段换摘要。命令本身不进模型历史，也不能排队等。
