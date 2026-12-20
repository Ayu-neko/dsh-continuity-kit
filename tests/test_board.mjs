// dsh-continuity-board host 半的单元测试（fake ctx，不需要真 DSH）。
// 运行：node --test tests/test_board.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')))
const mod = await import(pathToFileURL(path.join(ROOT, 'plugins', 'dsh-continuity-board', 'index.js')).href)

function mkctx(root, schedule) {
  const routes = []
  const ctx = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    effect(fn) {
      fn()
    },
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: root }
      if (name === 'schedule') return schedule
      return undefined
    },
  }
  return { ctx, routes }
}

async function call(route, method, body) {
  let status = 0
  let text = ''
  const res = {
    writeHead(s) { status = s },
    end(s) { text = s || '' },
  }
  const req = body === undefined
    ? { method }
    : { method, [Symbol.asyncIterator]: async function* () { yield Buffer.from(JSON.stringify(body)) } }
  await route.handler(req, res)
  return { status, json: text ? JSON.parse(text) : null }
}

test('GET reads default memory/todo.md under the workingDirectory', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  fs.mkdirSync(path.join(root, 'memory'), { recursive: true })
  fs.writeFileSync(path.join(root, 'memory', 'todo.md'),
    '# 待办\n\n- [ ] 第一件\n- [x] 做完了的\n- 普通行\n', 'utf8')
  const { ctx, routes } = mkctx(root)
  mod.apply(ctx, {})
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, '/api/continuity-board')

  const r = await call(routes[0], 'GET')
  assert.equal(r.status, 200)
  assert.equal(r.json.todo.length, 1)
  assert.equal(r.json.todo[0].text, '第一件')
  assert.equal(r.json.done.length, 1)
  assert.ok(r.json.todoFile.endsWith(path.join('memory', 'todo.md')))
  assert.deepEqual(r.json.errors, [])
})

test('POST todo-add / todo-done / todo-del edit todo.md', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  fs.mkdirSync(path.join(root, 'memory'), { recursive: true })
  const todo = path.join(root, 'memory', 'todo.md')
  fs.writeFileSync(todo, '# 待办\n\n- [ ] 第一件\n', 'utf8')
  const { ctx, routes } = mkctx(root)
  mod.apply(ctx, {})
  const route = routes[0]

  let r = await call(route, 'POST', { action: 'todo-add', text: '新事' })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  let lines = fs.readFileSync(todo, 'utf8').split(/\r?\n/)
  const line = lines.findIndex((l) => l.includes('新事'))
  assert.ok(line >= 0)

  r = await call(route, 'POST', { action: 'todo-done', line, text: '新事' })
  assert.equal(r.json.ok, true)
  assert.match(fs.readFileSync(todo, 'utf8'), /- \[x\] 新事/)

  r = await call(route, 'POST', { action: 'todo-del', line, text: '新事' })
  assert.equal(r.json.ok, true)
  assert.doesNotMatch(fs.readFileSync(todo, 'utf8'), /新事/)
})

test('config.todoFile overrides the default', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  const other = path.join(root, 'custom.md')
  fs.writeFileSync(other, '- [ ] 来自 custom\n', 'utf8')
  const { ctx, routes } = mkctx(root)
  mod.apply(ctx, { todoFile: other })
  const r = await call(routes[0], 'GET')
  assert.equal(r.json.todo[0].text, '来自 custom')
  assert.equal(r.json.todoFile, other)
})

test('schedules come from the schedule service and delete calls it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  fs.mkdirSync(path.join(root, 'memory'), { recursive: true })
  fs.writeFileSync(path.join(root, 'memory', 'todo.md'), '- [ ] x\n', 'utf8')
  const calls = []
  const schedule = {
    async catalog() {
      return [
        { id: 's1', title: '心跳', kind: 'rrule', status: 'active', scheduledAt: '2099-01-01T00:00:00Z' },
        { id: 's2', title: '已停', kind: 'daily', status: 'paused', scheduledAt: '2099-01-02T00:00:00Z' },
        { id: 's3', title: '老任务', kind: 'daily', status: 'done' },
      ]
    },
    async edit(arg) { calls.push(arg); return { ok: true } },
    async create(arg) { calls.push(arg); return { id: 's4' } },
  }
  const { ctx, routes } = mkctx(root, schedule)
  mod.apply(ctx, {})
  let r = await call(routes[0], 'GET')
  assert.equal(r.json.schedules.length, 2)
  assert.equal(r.json.schedules[0].id, 's1')

  r = await call(routes[0], 'POST', { action: 'toggle', id: 's1', active: false })
  assert.equal(r.json.ok, true)
  assert.deepEqual(calls.at(-1), { id: 's1', action: 'update', patch: { active: false } })

  r = await call(routes[0], 'POST', { action: 'delete', id: 's2' })
  assert.equal(r.json.ok, true)
  assert.deepEqual(calls.at(-1), { id: 's2', action: 'delete' })
})

test('missing todo file produces a readable error', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  const { ctx, routes } = mkctx(root)
  mod.apply(ctx, {})
  const r = await call(routes[0], 'GET')
  assert.equal(r.status, 200)
  assert.equal(r.json.todo.length, 0)
  assert.ok(r.json.errors[0].includes('todo file not found'))
})
