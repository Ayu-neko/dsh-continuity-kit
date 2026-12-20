# dsh-continuity-board · 续航清单

DSH Continuity Kit 的清单模块：在 DSH 右侧栏加一页。

- **上半**：`memory/todo.md` 里的待办（`- [ ]` 的行），可以加、勾完、删、撤回。
- **下半**：DSH 里全部的定时任务，按下次触发时间排序；可以新建、暂停/恢复、删除。

## 要求

- DSH **0.3.0-rc.4** 测过（Windows 10）。
- **better-sidebar**（另一个 DSH 插件）提供右侧栏的 tab 接口。本插件用它的 `registerTab` / `getSnapshot` / `openTab`；没装它时这个 client 半不会起来。测试版本：**better-sidebar 0.35.1**。
- 数据只在本机：读写的只有 `memory/todo.md` 和 DSH 的 schedule 服务。不联网、不发通知。

## 安装

1. 在 DSH 里打开 **插件（Plugins）** → **添加插件（Add plugin）**，选本目录（`dsh-continuity-board/`）。
2. 启用后在右栏的 **+** 里选「续航清单」；如果是新会话，插件会试着自己打开它。
3. 若看不到，按一次浏览器刷新（Ctrl+R）—— client 半是浏览器里加载的。

也可以对 DSH 的助手说：「用 plugin_manager install_bundle 安装这个目录」。

## todo 文件在哪里？

默认依次找：

1. 本插件 config 的 `todoFile`（若你显式设了）；
2. 环境变量 `DSH_CONTINUITY_WORKSPACE` + `/memory/todo.md`；
3. 这个 profile 的 `workingDirectory.defaultDirectory` + `/memory/todo.md`；
4. 当前进程目录 + `/memory/todo.md`。

所以只要在 DSH 的默认工作区里有一份 `memory/todo.md`（用 `continuity.py init` 会给你建），一般不用改配置。

特殊路径可以在你的 profile patch 里盖掉：

```yaml
- id: continuity-board
  config:
    todoFile: 'D:\my-workspace\memory\todo.md'
```

## 接口（排错用）

同源 HTTP：

- `GET /api/continuity-board` → `{ todo: [...], done: [...], schedules: [...], errors: [...], todoFile }`
- `POST /api/continuity-board` → `action`：`create` / `delete` / `toggle`（定时任务）、`todo-add` / `todo-del` / `todo-done` / `todo-undone`（待办）

如果 GET 返回 `todo: []` 且 `errors` 里有 `todo file not found`，先看 `todoFile` 指到哪去了。

## 已知限制

- 右栏的 tab 是**按会话**记的：新会话第一次要重新选一次；插件会尝试 auto-open（记在 localStorage）。
- 改完 `client.js` 要刷新浏览器；只改 host 半时重载插件即可。
- 只支持 DSH 0.3.0-rc.4 这一代接口。DSH 还是 RC，升级后若报错，先看本仓库的 `docs/compatibility.md`。

## 许可

MIT。
