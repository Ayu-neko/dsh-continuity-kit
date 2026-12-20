/**
 * 续航清单 —— Host 半。
 *
 * 两件事：
 *   · GET  /api/continuity-board          读：待办清单 + 自动化任务
 *   · POST /api/continuity-board          改：新建 / 删除 / 暂停恢复一条自动化
 *
 * 数据来源：
 *   · 待办：memory/todo.md 里所有 `- [ ] ...` 行（未完成项）
 *   · 自动化：Host 的 schedule 服务（catalog()，不激活任何会话）
 */
import path from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'

export const name = 'continuity-board'

// webServer must be ready before apply() runs, otherwise the route never gets
// registered and the page shows "读不到清单：HTTP 404".
export const inject = ['webServer']

/**
 * Where is todo.md? In order:
 *   1. config.todoFile (set it in cordis.patch.yml when your workspace is unusual)
 *   2. DSH_CONTINUITY_WORKSPACE env var
 *   3. the profile's default working directory (workingDirectory.defaultDirectory)
 *   4. process cwd
 * Nothing personal is compiled in.
 */
function resolveTodoFile(ctx, config) {
  if (config.todoFile) return config.todoFile
  const env = process.env.DSH_CONTINUITY_WORKSPACE
  if (env) return path.join(env, 'memory', 'todo.md')
  try {
    const wd = ctx.get('workingDirectory')
    if (wd && wd.defaultDirectory) return path.join(wd.defaultDirectory, 'memory', 'todo.md')
  } catch {
    // optional service: fall through
  }
  return path.join(process.cwd(), 'memory', 'todo.md')
}

// todo 的读-改-写串成一条链：两次点击同时落下来时，后一次等前一次写完再读，
// 否则两边都读到旧内容，后写的会把前一次改动覆盖掉。
let todoQueue = Promise.resolve()

function serialized(fn) {
  const run = todoQueue.then(fn, fn)
  todoQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function asTime(value) {
  if (!value) return null
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : null
}

async function readJson(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  if (!chunks.length) return {}
  const text = Buffer.concat(chunks).toString('utf8').trim()
  return text ? JSON.parse(text) : {}
}

function send(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

export function apply(ctx, config = {}) {
  const todoFile = resolveTodoFile(ctx, config)

  const server = ctx.webServer

  async function readTodo() {
    try {
      const text = await readFile(todoFile, 'utf8')
      const todo = []
      const done = []
      text.split(/\r?\n/).forEach((raw, index) => {
        const m = /^\s*[-*]\s*\[([ xX])\]\s*(.+)$/.exec(raw)
        if (!m) return
        const item = { line: index, text: m[2].trim() }
        if (m[1] === ' ') todo.push(item)
        else done.push(item)
      })
      return { todo, done }
    } catch {
      return { todo: [], done: [], error: 'todo file not found: ' + todoFile }
    }
  }

  /**
   * 待办的三件小事：加一条、勾掉一条、删掉一条。
   * 行号可能因为别处改动而漂移，所以定位时行号对不上就退回按文本找。
   */
  async function mutateTodo(action, body) {
    return serialized(async () => {
      const raw = await readFile(todoFile, 'utf8').catch(() => '')
      const eol = raw.includes('\r\n') ? '\r\n' : '\n'
      const lines = raw.length ? raw.split(/\r?\n/) : []

      const matches = (line, text) =>
        /^\s*[-*]\s*\[[ xX]\]\s*/.exec(line) &&
        line.replace(/^\s*[-*]\s*\[[ xX]\]\s*/, '').trim() === text

      const locate = (lineNo, text) => {
        if (Number.isInteger(lineNo) && lineNo >= 0 && lineNo < lines.length && matches(lines[lineNo], text)) {
          return lineNo
        }
        return lines.findIndex((line) => matches(line, text))
      }

      if (action === 'todo-add') {
        const text = String(body.text || '').trim()
        if (!text) throw new Error('text required')
        let insertAt = lines.length
        for (let i = lines.length - 1; i >= 0; i -= 1) {
          if (/^\s*[-*]\s*\[[ xX]\]/.test(lines[i])) {
            insertAt = i + 1
            break
          }
        }
        lines.splice(insertAt, 0, '- [ ] ' + text)
        await writeFile(todoFile, lines.join(eol), 'utf8')
        return { ok: true, action, line: insertAt }
      }

      const target = locate(Number(body.line), String(body.text || '').trim())
      if (target < 0) throw new Error('todo line not found')

      if (action === 'todo-del') {
        lines.splice(target, 1)
        await writeFile(todoFile, lines.join(eol), 'utf8')
        return { ok: true, action, line: target }
      }

      if (action === 'todo-done') {
        lines[target] = lines[target].replace(/\[([ ])\]/, '[x]')
        await writeFile(todoFile, lines.join(eol), 'utf8')
        return { ok: true, action, line: target }
      }

      if (action === 'todo-undone') {
        lines[target] = lines[target].replace(/\[[xX]\]/, '[ ]')
        await writeFile(todoFile, lines.join(eol), 'utf8')
        return { ok: true, action, line: target }
      }

      throw new Error('unknown todo action: ' + String(action))
    })
  }

  async function readSchedules() {
    const schedule = ctx.get('schedule')
    if (!schedule || typeof schedule.catalog !== 'function') return []
    const all = await schedule.catalog()
    return all
      .filter((item) => item && (item.status === 'active' || item.status === 'paused'))
      .map((item) => ({
        id: item.id,
        title: item.title,
        kind: item.kind,
        status: item.status,
        expression: item.expression || null,
        rrule: item.rrule || null,
        time: item.time || null,
        timeZone: item.timeZone || null,
        scheduledAt: item.scheduledAt || null,
        nextAt: asTime(item.scheduledAt),
      }))
      .sort((a, b) => (a.nextAt || 0) - (b.nextAt || 0))
  }

  async function collect() {
    const payload = { at: Date.now(), todo: [], done: [], schedules: [], errors: [], todoFile }
    const [todo, schedules] = await Promise.allSettled([readTodo(), readSchedules()])
    if (todo.status === 'fulfilled') {
      payload.todo = todo.value.todo
      payload.done = todo.value.done
      if (todo.value.error) payload.errors.push(todo.value.error)
    } else {
      payload.errors.push(String(todo.reason && todo.reason.message ? todo.reason.message : todo.reason))
    }
    if (schedules.status === 'fulfilled') payload.schedules = schedules.value
    else payload.errors.push(String(schedules.reason && schedules.reason.message ? schedules.reason.message : schedules.reason))
    return payload
  }

  async function mutate(body) {
    const action = body && body.action

    if (
      action === 'todo-add' ||
      action === 'todo-del' ||
      action === 'todo-done' ||
      action === 'todo-undone'
    ) {
      return await mutateTodo(action, body)
    }

    const schedule = ctx.get('schedule')
    if (!schedule) throw new Error('schedule service unavailable')

    if (action === 'delete') {
      if (!body.id) throw new Error('id required')
      const result = await schedule.edit({ id: body.id, action: 'delete' })
      return { ok: true, action, result }
    }

    if (action === 'toggle') {
      if (!body.id) throw new Error('id required')
      const result = await schedule.edit({
        id: body.id,
        action: 'update',
        patch: { active: !!body.active },
      })
      return { ok: true, action, result }
    }

    if (action === 'create') {
      const title = String(body.title || '').trim()
      const prompt = String(body.prompt || '').trim()
      if (!title) throw new Error('title required')
      if (!prompt) throw new Error('prompt required')
      if (!body.timing || !body.timing.kind) throw new Error('timing required')
      const request = { title, prompt, timing: body.timing }
      if (body.target && body.target.kind) request.target = body.target
      const result = await schedule.create(request)
      return { ok: true, action, result }
    }

    throw new Error('unknown action: ' + String(action))
  }

  const handler = async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    try {
      if (req.method === 'POST') {
        const body = await readJson(req)
        send(res, 200, await mutate(body))
        return
      }
      send(res, 200, await collect())
    } catch (error) {
      send(res, statusOf(error), {
        ok: false,
        error: String((error && error.message) || error),
        stack: String((error && error.stack) || ''),
      })
    }
  }

  function statusOf(error) {
    const code = error && error.code
    if (code === 'schedule/input-invalid') return 400
    if (code === 'schedule/not-found') return 404
    return 500
  }

  ctx.effect(() => {
    const disposer = server.register({ kind: 'prefix', path: '/api/continuity-board', handler })
    return () => {
      try {
        if (typeof disposer === 'function') disposer()
      } catch {
        /* ignore */
      }
    }
  })
}
