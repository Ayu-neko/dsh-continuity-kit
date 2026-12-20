/**
 * 续航清单 —— Web 端。
 *
 * 在右侧栏注册一页（走 better-sidebar 的 registerTab）：
 *   上半：待办（memory/todo.md 里没打勾的行）
 *   下半：自动化任务，按下次触发时间排序，最上面那条高亮并显示倒计时
 *         每条右侧可删除 / 暂停，标题旁可新建
 *
 * 数据来自同源 GET /api/continuity-board，改动走 POST /api/continuity-board，30 秒拉一次。
 */
window.__ModuleLoader__.load({
  id: 'dsh-continuity-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const ACCENT = '#4d6bfe'
    const TZ = 'Asia/Shanghai'
    const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

    const pad = (n) => String(n).padStart(2, '0')

    function clockText(ts) {
      const d = new Date(ts)
      return pad(d.getHours()) + ':' + pad(d.getMinutes())
    }

    /** 这一条什么时候触发：今天只给时分，明天加「明天」，更远加日期。 */
    function whenText(ts) {
      const now = new Date()
      const d = new Date(ts)
      const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      if (sameDay) return clockText(ts)
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      const isTomorrow =
        d.getFullYear() === tomorrow.getFullYear() &&
        d.getMonth() === tomorrow.getMonth() &&
        d.getDate() === tomorrow.getDate()
      if (isTomorrow) return '明天 ' + clockText(ts)
      return d.getMonth() + 1 + '月' + d.getDate() + '日 ' + clockText(ts)
    }

    /** 「还有 2h13m」这种倒计时。 */
    function untilText(ts, now) {
      const diff = ts - now
      if (diff <= 0) return '就现在'
      const mins = Math.round(diff / 60000)
      if (mins < 60) return '还有 ' + mins + ' 分钟'
      const hours = Math.floor(mins / 60)
      const rest = mins % 60
      if (hours < 24) return '还有 ' + hours + ' 小时' + (rest ? ' ' + rest + ' 分' : '')
      return '还有 ' + Math.floor(hours / 24) + ' 天'
    }

    function ruleText(item) {
      if (item.expression) return item.expression
      if (item.rrule) {
        const m = /FREQ=([A-Z]+)/.exec(item.rrule)
        const map = { DAILY: '每天', WEEKLY: '每周', MONTHLY: '每月', YEARLY: '每年' }
        return m && map[m[1]] ? map[m[1]] : item.rrule
      }
      if (item.time) return '每天 ' + item.time
      if (item.kind === 'at') return '一次'
      return item.kind || ''
    }

    const sectionTitle = {
      fontSize: 11,
      letterSpacing: '0.08em',
      opacity: 0.5,
      margin: '16px 0 6px',
      textTransform: 'uppercase',
    }

    const rowStyle = {
      display: 'flex',
      alignItems: 'flex-start',
      gap: 8,
      padding: '6px 0',
      borderTop: '1px solid rgba(127,127,127,0.14)',
    }

    const iconButton = {
      border: 'none',
      background: 'transparent',
      color: 'inherit',
      cursor: 'pointer',
      padding: '0 2px',
      fontSize: 14,
      lineHeight: '18px',
      opacity: 0.35,
      flex: '0 0 auto',
    }

    const fieldStyle = {
      width: '100%',
      boxSizing: 'border-box',
      marginTop: 4,
      padding: '5px 7px',
      fontSize: 12,
      color: 'inherit',
      background: 'rgba(127,127,127,0.10)',
      border: '1px solid rgba(127,127,127,0.22)',
      borderRadius: 5,
      outline: 'none',
      fontFamily: 'inherit',
    }

    const labelStyle = { fontSize: 11, opacity: 0.55, marginTop: 8, display: 'block' }

    function TodoList(props) {
      const items = props.items
      const busy = props.busy
      if (!items.length) {
        return h('div', { style: { opacity: 0.45, padding: '4px 0', fontSize: 12 } }, '（还没写）')
      }
      return h(
        'div',
        null,
        items.map((item, i) =>
          h(
            'div',
            { key: item.line != null ? 'l' + item.line : i, style: rowStyle },
            h('span', {
              style: {
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'currentColor',
                opacity: 0.35,
                marginTop: 7,
                flex: '0 0 auto',
              },
            }),
            h('span', { style: { flex: 1, wordBreak: 'break-word' } }, item.text),
            h(
              'button',
              {
                type: 'button',
                title: '做完了',
                style: iconButton,
                disabled: busy,
                onClick: () => props.done(item),
              },
              '✓',
            ),
            h(
              'button',
              {
                type: 'button',
                title: '删掉',
                style: iconButton,
                disabled: busy,
                onClick: () => props.remove(item),
              },
              '×',
            ),
          ),
        ),
      )
    }

    function ScheduleList(props) {
      const items = props.items
      const now = props.now
      const busy = props.busy

      const remove = (item) => {
        const ok = window.confirm('删掉「' + item.title + '」？这条自动化以后不会再响。')
        if (!ok) return
        props.post({ action: 'delete', id: item.id })
      }

      const toggle = (item) => {
        props.post({ action: 'toggle', id: item.id, active: item.status !== 'active' })
      }

      if (!items.length) {
        return h('div', { style: { opacity: 0.45, padding: '4px 0', fontSize: 12 } }, '（没有在跑的自动化）')
      }
      return h(
        'div',
        null,
        items.map((item, i) => {
          const next = item.nextAt
          const isNext = i === 0 && next && item.status === 'active'
          const paused = item.status === 'paused'
          return h(
            'div',
            {
              key: item.id || i,
              style: Object.assign(
                {},
                rowStyle,
                isNext ? { borderLeft: '2px solid ' + ACCENT, paddingLeft: 8, marginLeft: -10 } : null,
                paused ? { opacity: 0.45 } : null,
              ),
            },
            h(
              'span',
              {
                style: {
                  flex: '0 0 auto',
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: 12,
                  opacity: isNext ? 0.9 : 0.55,
                  minWidth: 52,
                  paddingTop: 1,
                },
              },
              next ? whenText(next) : '—',
            ),
            h(
              'span',
              { style: { flex: 1, wordBreak: 'break-word', opacity: isNext ? 1 : 0.8 } },
              item.title,
              h('span', { style: { opacity: 0.45, fontSize: 11, marginLeft: 6 } }, ruleText(item)),
              paused ? h('span', { style: { opacity: 0.6, fontSize: 11, marginLeft: 6 } }, '已暂停') : null,
            ),
            isNext && next
              ? h(
                  'span',
                  { style: { flex: '0 0 auto', fontSize: 11, color: ACCENT, paddingTop: 1 } },
                  untilText(next, now),
                )
              : null,
            h(
              'button',
              {
                type: 'button',
                title: paused ? '恢复' : '暂停',
                style: iconButton,
                disabled: busy,
                onClick: () => toggle(item),
              },
              paused ? '▶' : '⏸',
            ),
            h(
              'button',
              {
                type: 'button',
                title: '删除',
                style: iconButton,
                disabled: busy,
                onClick: () => remove(item),
              },
              '×',
            ),
          )
        }),
      )
    }

    function CreateForm(props) {
      const [title, setTitle] = useState('')
      const [prompt, setPrompt] = useState('')
      const [mode, setMode] = useState('daily')
      const [time, setTime] = useState('08:00')
      const [weekday, setWeekday] = useState(0)
      const [hours, setHours] = useState(6)

      const submit = () => {
        const t = title.trim()
        const p = prompt.trim()
        if (!t) {
          window.alert('先给它起个名字')
          return
        }
        if (!p) {
          window.alert('写上到时候要我做什么，不然我醒来会不知道该干嘛')
          return
        }
        let timing
        if (mode === 'daily') {
          timing = { kind: 'daily', daily: { time: time, time_zone: TZ } }
        } else if (mode === 'weekly') {
          timing = { kind: 'weekly', weekly: { time: time, time_zone: TZ, weekdays: [Number(weekday)] } }
        } else {
          const sec = Math.max(60, Math.round(Number(hours) * 3600))
          timing = { kind: 'every', every_seconds: sec }
        }
        props.submit({ action: 'create', title: t, prompt: p, timing })
      }

      return h(
        'div',
        {
          style: {
            marginTop: 8,
            padding: '10px 12px',
            border: '1px solid rgba(127,127,127,0.22)',
            borderRadius: 8,
            background: 'rgba(127,127,127,0.06)',
          },
        },
        h('div', { style: { fontSize: 12, fontWeight: 600 } }, '新建一条自动化'),
        h('label', { style: labelStyle }, '名字'),
        h('input', {
          style: fieldStyle,
          value: title,
          placeholder: '比如：午后看一眼行情',
          onChange: (e) => setTitle(e.target.value),
        }),
        h('label', { style: labelStyle }, '到时候要我做什么'),
        h('textarea', {
          style: Object.assign({}, fieldStyle, { resize: 'vertical', minHeight: 54 }),
          value: prompt,
          placeholder: '写具体一点。写「看一眼」我会去刷一圈，写「整理」我会去整理文件。',
          onChange: (e) => setPrompt(e.target.value),
        }),
        h('label', { style: labelStyle }, '多久一次'),
        h(
          'select',
          {
            style: fieldStyle,
            value: mode,
            onChange: (e) => setMode(e.target.value),
          },
          h('option', { value: 'daily' }, '每天'),
          h('option', { value: 'weekly' }, '每周'),
          h('option', { value: 'every' }, '每隔几小时'),
        ),
        mode === 'every'
          ? h('label', { style: labelStyle }, '间隔小时数')
          : h('label', { style: labelStyle }, '几点'),
        mode === 'every'
          ? h('input', {
              style: fieldStyle,
              type: 'number',
              min: 1,
              max: 168,
              value: hours,
              onChange: (e) => setHours(e.target.value),
            })
          : h('input', {
              style: fieldStyle,
              type: 'time',
              value: time,
              onChange: (e) => setTime(e.target.value),
            }),
        mode === 'weekly'
          ? h(
              'select',
              { style: fieldStyle, value: weekday, onChange: (e) => setWeekday(e.target.value) },
              WEEKDAYS.map((name, i) => h('option', { key: i, value: i }, name)),
            )
          : null,
        h(
          'div',
          { style: { display: 'flex', gap: 8, marginTop: 12 } },
          h(
            'button',
            {
              type: 'button',
              disabled: props.busy,
              style: {
                flex: 1,
                padding: '6px 0',
                fontSize: 12,
                borderRadius: 6,
                border: 'none',
                background: ACCENT,
                color: '#fff',
                cursor: 'pointer',
                opacity: props.busy ? 0.6 : 1,
              },
              onClick: submit,
            },
            '建好',
          ),
          h(
            'button',
            {
              type: 'button',
              style: {
                flex: '0 0 auto',
                padding: '6px 12px',
                fontSize: 12,
                borderRadius: 6,
                border: '1px solid rgba(127,127,127,0.3)',
                background: 'transparent',
                color: 'inherit',
                cursor: 'pointer',
              },
              onClick: props.cancel,
            },
            '取消',
          ),
        ),
      )
    }

    function Board(props) {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [now, setNow] = useState(Date.now())
      const [busy, setBusy] = useState(false)
      const [creating, setCreating] = useState(false)
      const [notice, setNotice] = useState(null)
      const [draft, setDraft] = useState('')

      const sessionId = props && props.scope ? props.scope.sessionId : null

      const pull = useCallback(async () => {
        try {
          const res = await fetch('/api/continuity-board', { cache: 'no-store' })
          if (!res.ok) throw new Error('HTTP ' + res.status)
          const json = await res.json()
          setData(json)
          setError(null)
        } catch (err) {
          setError(String((err && err.message) || err))
        }
      }, [])

      const post = useCallback(
        async (body) => {
          setBusy(true)
          setNotice(null)
          try {
            const payload = Object.assign({}, body)
            if (payload.action === 'create' && sessionId) {
              payload.target = { kind: 'session', sessionId }
            }
            const res = await fetch('/api/continuity-board', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            })
            const json = await res.json()
            if (!res.ok || json.ok === false) throw new Error(json.error || 'HTTP ' + res.status)
            setNotice(
              {
                create: '建好了',
                delete: '删掉了',
                toggle: '改好了',
                'todo-add': '记下了',
                'todo-del': '划掉了',
                'todo-done': '做完了',
              }[body.action] || '好了',
            )
            if (body.action === 'create') setCreating(false)
            await pull()
          } catch (err) {
            setNotice('没成功：' + String((err && err.message) || err))
          } finally {
            setBusy(false)
          }
        },
        [pull, sessionId],
      )

      useEffect(() => {
        pull()
        const timer = setInterval(pull, 30000)
        return () => clearInterval(timer)
      }, [pull])

      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 20000)
        return () => clearInterval(timer)
      }, [])

      if (error && !data) {
        return h('div', { style: { padding: 16, fontSize: 12, opacity: 0.6 } }, '读不到清单：' + error)
      }
      if (!data) {
        return h('div', { style: { padding: 16, fontSize: 12, opacity: 0.5 } }, '在读…')
      }

      const todo = data.todo || []
      const doneItems = data.done || []
      const schedules = data.schedules || []

      return h(
        'div',
        { style: { padding: '12px 14px 20px', fontSize: 13, lineHeight: 1.55, height: '100%', overflow: 'auto' } },
        h('div', { style: Object.assign({}, sectionTitle, { marginTop: 0 }) }, '待办 · ' + todo.length),
        h('input', {
          style: Object.assign({}, fieldStyle, { marginTop: 0, marginBottom: 6 }),
          value: draft,
          placeholder: '记一件要做的事，回车就加上',
          disabled: busy,
          onChange: (e) => setDraft(e.target.value),
          onKeyDown: (e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              const text = draft.trim()
              if (!text) return
              setDraft('')
              post({ action: 'todo-add', text })
            }
          },
        }),
        h(TodoList, {
          items: todo,
          busy,
          done: (item) => post({ action: 'todo-done', line: item.line, text: item.text }),
          remove: (item) => {
            if (!window.confirm('删掉「' + item.text + '」？')) return
            post({ action: 'todo-del', line: item.line, text: item.text })
          },
        }),
        doneItems.length
          ? h(
              'div',
              null,
              h(
                'div',
                { style: Object.assign({}, sectionTitle, { margin: '10px 0 2px', opacity: 0.32 }) },
                '做完的 · ' + doneItems.length,
              ),
              doneItems.map((item, i) =>
                h(
                  'div',
                  { key: 'done-' + i, style: Object.assign({}, rowStyle, { opacity: 0.38 }) },
                  h(
                    'span',
                    {
                      style: {
                        flex: 1,
                        wordBreak: 'break-word',
                        textDecoration: 'line-through',
                        textDecorationThickness: '1px',
                      },
                    },
                    item.text,
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      title: '撤回，放回待办',
                      style: iconButton,
                      disabled: busy,
                      onClick: () => post({ action: 'todo-undone', line: item.line, text: item.text }),
                    },
                    '↩',
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      title: '从记录里划掉',
                      style: iconButton,
                      disabled: busy,
                      onClick: () => post({ action: 'todo-del', line: item.line, text: item.text }),
                    },
                    '×',
                  ),
                ),
              ),
            )
          : null,
        h(
          'div',
          { style: Object.assign({}, sectionTitle, { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }) },
          h('span', null, '定时任务 · ' + schedules.length),
          h(
            'button',
            {
              type: 'button',
              title: '新建一条自动化',
              style: {
                border: 'none',
                background: 'transparent',
                color: ACCENT,
                cursor: 'pointer',
                fontSize: 12,
                padding: 0,
                letterSpacing: 0,
                textTransform: 'none',
              },
              onClick: () => setCreating((v) => !v),
            },
            creating ? '收起' : '+ 新建',
          ),
        ),
        creating
          ? h(CreateForm, { busy, submit: post, cancel: () => setCreating(false) })
          : null,
        h(ScheduleList, { items: schedules, now, busy, post }),
        notice ? h('div', { style: { marginTop: 12, fontSize: 11, opacity: 0.6 } }, notice) : null,
        error ? h('div', { style: { marginTop: 8, fontSize: 11, opacity: 0.5 } }, '上次刷新失败：' + error) : null,
      )
    }

    return {
      name: 'continuity-board',
      inject: ['slots', 'betterSidebar'],
      apply(ctx) {
        ctx.effect(() =>
          ctx.betterSidebar.registerTab({
            id: 'continuity-board',
            title: '续航清单',
            description: '待办，和接下来几点会醒',
            order: 20,
            single: true,
            component: Board,
          }),
        )

        // 右栏的页是按会话独立存的：换了新会话（比如搬家换窗）那边是空的，
        // 所以每个会话第一次露面时，替主人把「续航清单」摆上去。
        ctx.effect(() => {
          const KEY = 'continuity-board:auto-open:'
          let timer = null
          const tryOpen = () => {
            let snap = null
            try {
              snap = ctx.betterSidebar.getSnapshot()
            } catch (e) {
              return false
            }
            const sid = snap && snap.sessionId
            if (!sid) return false
            let seen = null
            try {
              seen = window.localStorage.getItem(KEY + sid)
            } catch (e) {
              seen = null
            }
            if (seen) return true
            try {
              ctx.betterSidebar.openTab({ type: 'continuity-board', id: 'continuity-board', target: 'right' })
              window.localStorage.setItem(KEY + sid, '1')
            } catch (e) {
              console.warn('[continuity-board] 自动打开失败', e)
            }
            return true
          }
          if (!tryOpen()) {
            timer = window.setInterval(() => {
              if (tryOpen() && timer) {
                window.clearInterval(timer)
                timer = null
              }
            }, 800)
          }
          return () => {
            if (timer) {
              window.clearInterval(timer)
              timer = null
            }
          }
        })
      },
    }
  },
})

