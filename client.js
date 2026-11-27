/**
 * Client half of the Z.ai usage plugin.
 *
 * Adds one `conversation.composer.dock` entry (next to the standard activity /
 * usage pills and the context meter) that shows the GLM Coding Plan quota of
 * the provider route the session's model uses. A compact reading (5-hour window
 * percent) opens a dialog with every window, the tool-call allowance, the plan,
 * and this session's token accounting.
 *
 * The browser never sees the API key: it only calls the Host route
 * `GET /api/zai-usage?provider=<route>` which resolves the credential.
 */
window.__ModuleLoader__.load({
  id: '@ek/dsh-zai-usage-plugin',
  factory(require) {
    const React = require('react')
    const { createElement: h, useEffect, useId, useRef, useState } = React
    const { createPortal } = require('react-dom')

    const NS = 'zai-usage'
    const SLOT = 'conversation.composer.dock'
    const ROUTE = '/api/zai-usage'
    const REFRESH_MS = 60_000

    const DICTIONARY = {
      en: {
        title: 'GLM Coding Plan usage',
        creditsUnit: '',
        pill: 'Plan usage {percent}',
        window5h: '5-hour window',
        weekly: 'Weekly limit',
        tools: 'Monthly tool calls',
        plan: 'Plan',
        level: 'Tier',
        renews: 'Renews',
        autoRenew: 'auto-renew',
        resets: 'Reset',
        resetsIn: 'resets in {duration}',
        usedOf: '{used} / {limit} {unit}',
        left: '{remaining} left',
        calls: '{used} / {limit} calls',
        callsCount: '{count} calls',
        session: 'This session',
        route: 'Route',
        model: 'Model',
        input: 'Input (uncached)',
        cacheRead: 'Cache read',
        cacheWrite: 'Cache write',
        output: 'Output',
        updated: 'Updated',
        refresh: 'Refresh',
        close: 'Close',
        notApplicable: 'Not a Z.ai route',
        noCredential: 'API key {env} is not set',
        noSubscription: 'No active GLM Coding Plan',
        authFailed: 'API key rejected (401/403)',
        noData: 'No quota data returned',
        fetchError: 'Usage request failed',
        httpError: 'Usage request failed (HTTP {status})',
        loading: 'Loading…',
        durationH: '{h}h {m}m',
        durationM: '{m}m',
        durationD: '{d}d {h}h',
        usage24h: 'Last 24 hours',
        tokens24h: 'Tokens',
        calls: '{count} calls',
        searches: 'Web searches',
        reads: 'Page reads',
        zreads: 'ZRead',
        searchMcp: 'Search MCP',
        byModel: 'By model',
      },
      zh: {
        title: 'GLM Coding Plan 用量',
        creditsUnit: '积分',
        pill: '套餐用量 {percent}',
        window5h: '5 小时窗口',
        weekly: '每周额度',
        tools: '每月工具调用',
        plan: '套餐',
        level: '等级',
        renews: '续费',
        autoRenew: '自动续费',
        resets: '重置',
        resetsIn: '{duration}后重置',
        usedOf: '{used} / {limit} {unit}',
        left: '剩余 {remaining}',
        calls: '{used} / {limit} 次',
        callsCount: '{count} 次调用',
        session: '本会话',
        route: '路由',
        model: '模型',
        input: '输入（未缓存）',
        cacheRead: '缓存读取',
        cacheWrite: '缓存写入',
        output: '输出',
        updated: '更新于',
        refresh: '刷新',
        close: '关闭',
        notApplicable: '不是 Z.ai 路由',
        noCredential: '未设置 API Key {env}',
        noSubscription: '没有生效的 GLM Coding Plan',
        authFailed: 'API Key 被拒绝 (401/403)',
        noData: '未返回额度数据',
        fetchError: '用量请求失败',
        httpError: '用量请求失败 (HTTP {status})',
        loading: '加载中…',
        durationH: '{h}小时{m}分',
        durationM: '{m}分钟',
        durationD: '{d}天{h}小时',
        usage24h: '最近 24 小时',
        tokens24h: 'Token',
        calls: '{count} 次调用',
        searches: '联网搜索',
        reads: '网页读取',
        zreads: 'ZRead',
        searchMcp: '搜索 MCP',
        byModel: '按模型',
      },
      ru: {
        title: 'Расход GLM Coding Plan',
        creditsUnit: 'кредитов',
        pill: 'Расход тарифа {percent}',
        window5h: 'Окно 5 часов',
        weekly: 'Недельный лимит',
        tools: 'Инструменты за месяц',
        plan: 'Тариф',
        level: 'Уровень',
        renews: 'Продление',
        autoRenew: 'автопродление',
        resets: 'Сброс',
        resetsIn: 'сброс через {duration}',
        usedOf: '{used} / {limit} {unit}',
        left: 'осталось {remaining}',
        calls: '{used} / {limit} вызовов',
        callsCount: '{count} вызовов',
        session: 'Эта сессия',
        route: 'Провайдер',
        model: 'Модель',
        input: 'Ввод (без кэша)',
        cacheRead: 'Чтение кэша',
        cacheWrite: 'Запись кэша',
        output: 'Вывод',
        updated: 'Обновлено',
        refresh: 'Обновить',
        close: 'Закрыть',
        notApplicable: 'Не маршрут Z.ai',
        noCredential: 'API-ключ {env} не задан',
        noSubscription: 'Нет активного GLM Coding Plan',
        authFailed: 'API-ключ отклонён (401/403)',
        noData: 'Сервер не вернул данные о квоте',
        fetchError: 'Не удалось получить расход',
        httpError: 'Не удалось получить расход (HTTP {status})',
        loading: 'Загрузка…',
        durationH: '{h} ч {m} мин',
        durationM: '{m} мин',
        durationD: '{d} д {h} ч',
        usage24h: 'За последние 24 часа',
        tokens24h: 'Токены',
        calls: '{count} вызовов',
        searches: 'Веб-поиск',
        reads: 'Чтение страниц',
        zreads: 'ZRead',
        searchMcp: 'Поиск MCP',
        byModel: 'По моделям',
      },
    }

    // Host pill/dialog patterns (ui-chat StatsPills / stat-dialog), class prefix `zu-`,
    // theme tokens only.
    const CSS = `
.zu-anchor{display:inline-flex;min-width:0;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
.zu-pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;cursor:pointer}
.zu-pill:hover,.zu-pill[aria-expanded='true']{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.zu-pill svg{width:14px;height:14px;flex:none}
.zu-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.zu-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none}
.zu-dot[data-tone='warn']{background:var(--dsw-alias-state-warn-primary)}
.zu-dot[data-tone='danger']{background:var(--dsw-alias-state-error-primary)}
.zu-dot[data-tone='off']{background:var(--dsw-alias-label-tertiary)}
.zu-panel{position:fixed;z-index:1100;box-sizing:border-box;width:max-content;min-width:min(320px,calc(100vw - 24px));max-width:min(460px,calc(100vw - 24px));padding:16px;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);cursor:default;max-height:calc(100dvh - 24px);overflow-x:hidden;overflow-y:auto;top:var(--dsh-frame-overlay-top,12px);bottom:calc(anchor(top) + 8px);left:max(12px,anchor(left));right:12px;align-self:end;justify-self:start;height:fit-content;min-height:0;margin:0;position-area:none;position-try-fallbacks:--zu-wide,--zu-below}
@position-try --zu-wide{top:var(--dsh-frame-overlay-top,12px);bottom:calc(anchor(top) + 8px);left:12px;right:12px;align-self:safe end;justify-self:safe end}
@position-try --zu-below{top:calc(anchor(bottom) + 8px);bottom:12px;align-self:start;justify-self:start}
.zu-title{display:flex;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary);font-weight:500;align-items:center}
.zu-titleLeft{display:inline-flex;align-items:center;gap:6px;min-width:0}
.zu-titleLeft svg{width:14px;height:14px;flex:none}
.zu-titleActions{display:inline-flex;gap:4px}
.zu-iconBtn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;padding:0}
.zu-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.zu-iconBtn svg{width:12px;height:12px}
.zu-iconBtn[aria-busy='true'] svg{animation:zu-spin .8s linear infinite}
@keyframes zu-spin{to{transform:rotate(360deg)}}
.zu-rule{margin-bottom:10px;border-top:.5px solid var(--dsw-alias-border-l2)}
.zu-section{margin-bottom:12px}
.zu-section:last-child{margin-bottom:0}
.zu-row{display:flex;justify-content:space-between;gap:16px;align-items:baseline}
.zu-row dt{color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.zu-row dd{margin:0;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere;min-width:0}
.zu-dl{display:flex;flex-direction:column;gap:4px;margin:0}
.zu-note{margin:2px 0 0;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.zu-bar{position:relative;height:4px;border-radius:2px;background:var(--dsw-alias-separator-primary);margin:6px 0;overflow:hidden}
.zu-bar>i{position:absolute;top:0;bottom:0;left:0;background:var(--dsw-alias-state-success-primary);border-radius:2px}
.zu-bar>i[data-tone='warn']{background:var(--dsw-alias-state-warn-primary)}
.zu-bar>i[data-tone='danger']{background:var(--dsw-alias-state-error-primary)}
.zu-muted{color:var(--dsw-alias-label-tertiary)}
.zu-sub{margin:4px 0 0;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.zu-tools{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:4px 12px;margin:6px 0 0}
.zu-tool{display:flex;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-tertiary)}
.zu-tool b{font-weight:400;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.zu-error{color:var(--dsw-alias-state-error-primary);margin:0}
`

    const Icon = () => h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
      h('path', { fill: 'currentColor', d: 'M2 13.5V12h12v1.5H2Zm1.2-3V5.6h1.9v4.9H3.2Zm3.1 0V3h1.9v7.5H6.3Zm3.1 0V6.8h1.9v3.7H9.4Zm3.1 0V4.4h1.9v6.1h-1.9Z' }))
    const RefreshIcon = () => h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
      h('path', { fill: 'currentColor', d: 'M8 2.5a5.5 5.5 0 1 0 5.5 5.5H12A4 4 0 1 1 8 4v2.3l3.5-2.9L8 .5v2Z' }))
    const CloseIcon = () => h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
      h('path', { fill: 'currentColor', d: 'M3.7 2.3 8 6.6l4.3-4.3 1.4 1.4L9.4 8l4.3 4.3-1.4 1.4L8 9.4l-4.3 4.3-1.4-1.4L6.6 8 2.3 3.7l1.4-1.4Z' }))

    /**
     * Translate with placeholders. Passes params to the locale seat (the Host
     * contract `t(key, params)`) and substitutes any `{name}` the seat left,
     * so it also works with a seat that only returns templates.
     */
    const fmt = (t, key, params = {}) => String(t(key, params)).replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? '' : String(params[k])))

    function compact(n) {
      if (n === null || n === undefined || !Number.isFinite(n)) return '—'
      if (n >= 1e9) return `${(n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1)}B`
      if (n >= 1e6) return `${(n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1)}M`
      if (n >= 1e4) return `${Math.round(n / 1e3)}k`
      return String(Math.round(n))
    }

    function tone(percent) {
      if (percent === null || percent === undefined) return 'off'
      if (percent >= 85) return 'danger'
      if (percent >= 60) return 'warn'
      return 'ok'
    }

    function duration(t, ms) {
      if (!(ms > 0)) return null
      const mins = Math.max(1, Math.round(ms / 60_000))
      if (mins < 60) return fmt(t, 'durationM', { m: mins })
      const hours = Math.floor(mins / 60)
      if (hours < 48) return fmt(t, 'durationH', { h: hours, m: mins % 60 })
      return fmt(t, 'durationD', { d: Math.floor(hours / 24), h: hours % 24 })
    }

    const dateTime = (ms) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

    // Module-level cache so switching sessions does not refetch immediately.
    const cache = new Map()

    async function fetchUsage(provider, refresh) {
      const hit = cache.get(provider)
      if (!refresh && hit !== undefined && Date.now() - hit.at < hit.ttl) return hit.data
      const response = await fetch(`${ROUTE}?provider=${encodeURIComponent(provider)}${refresh ? '&refresh=1' : ''}`, { credentials: 'include' })
      const data = await response.json()
      if (data.status === 'ok') cache.set(provider, { at: Date.now(), ttl: data.refreshMs ?? REFRESH_MS, data })
      return data
    }

    function statusMessage(t, data) {
      switch (data.status) {
        case 'no-credential': return fmt(t, 'noCredential', { env: data.apiKeyEnv ?? '' })
        case 'no-subscription': return data.message ?? t('noSubscription')
        case 'auth-failed': return t('authFailed')
        case 'no-data': case 'bad-json': return t('noData')
        case 'not-applicable': return t('notApplicable')
        default:
          return typeof data.status === 'string' && data.status.startsWith('http-')
            ? fmt(t, 'httpError', { status: data.status.slice(5) })
            : t('fetchError')
      }
    }

    function Reset({ t, at }) {
      if (!at) return null
      const left = duration(t, at - Date.now())
      return h('span', { className: 'zu-muted' }, left ? ` · ${fmt(t, 'resetsIn', { duration: left })}` : ` · ${t('resets')} ${dateTime(at)}`)
    }

    function Bar({ percent, label }) {
      if (percent === null || percent === undefined) return null
      const pct = Math.max(2, Math.round(percent))
      return h('div', { className: 'zu-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label },
        h('i', { 'data-tone': tone(percent), style: { width: `${pct}%` } }))
    }

    function Meter({ t, label, window }) {
      if (!window) return null
      const hasCounts = window.used !== null && window.used !== undefined && window.limit !== null && window.limit !== undefined
      const notes = []
      if (hasCounts) {
        notes.push(`${fmt(t, 'usedOf', { used: compact(window.used), limit: compact(window.limit), unit: t('creditsUnit') }).trim()}${window.remaining !== null && window.remaining !== undefined ? ` · ${fmt(t, 'left', { remaining: compact(window.remaining) })}` : ''}`)
      }
      const left = window.resetAt ? duration(t, window.resetAt - Date.now()) : null
      notes.push(left ? fmt(t, 'resetsIn', { duration: left }) : (window.resetAt ? `${t('resets')}: ${dateTime(window.resetAt)}` : null))
      return h('div', { className: 'zu-section' },
        h('dl', { className: 'zu-dl' },
          h('div', { className: 'zu-row' }, h('dt', null, label), h('dd', null, `${Math.round(window.percent)}%`)),
          ...notes.filter(Boolean).map(note => h('div', { key: note, className: 'zu-note' }, note)),
        ),
        h(Bar, { percent: window.percent, label }),
      )
    }

    function Tools({ t, tools }) {
      if (!tools) return null
      const hasCounts = tools.used !== null && tools.used !== undefined && tools.limit !== null && tools.limit !== undefined
      const rows = (tools.details ?? []).filter(d => d.code)
      const left = tools.resetAt ? duration(t, tools.resetAt - Date.now()) : null
      const heading = hasCounts ? fmt(t, 'calls', { used: compact(tools.used), limit: compact(tools.limit) }) : (tools.percent !== null && tools.percent !== undefined ? `${Math.round(tools.percent)}%` : '—')
      return h('div', { className: 'zu-section' },
        h('dl', { className: 'zu-dl' },
          h('div', { className: 'zu-row' }, h('dt', null, t('tools')), h('dd', null, heading)),
          left && h('div', { className: 'zu-note' }, fmt(t, 'resetsIn', { duration: left })),
          tools.remaining !== null && tools.remaining !== undefined && h('div', { className: 'zu-note' }, fmt(t, 'left', { remaining: compact(tools.remaining) })),
          ...rows.map(d => h('div', { key: d.code, className: 'zu-row' }, h('dt', { className: 'zu-muted' }, d.code), h('dd', null, compact(d.usage)))),
        ),
        h(Bar, { percent: tools.percent, label: t('tools') }),
      )
    }

    const TOOL_KEYS = [['searches', 'searches'], ['reads', 'reads'], ['zreads', 'zreads'], ['searchMcp', 'searchMcp']]
    /** 24-hour token statistics from the monitor: totals, per-model rows, and tool calls. */
    function Usage24h({ t, usage, tools }) {
      if (!usage && !tools) return null
      const rows = []
      if (usage?.tokens !== null && usage?.tokens !== undefined) rows.push([t('tokens24h'), compact(usage.tokens)])
      if (usage?.calls !== null && usage?.calls !== undefined) rows.push([t('callsCount', { count: compact(usage.calls) }), ''])
      if (tools) {
        for (const [key, label] of TOOL_KEYS) {
          if (tools[key] !== null && tools[key] !== undefined) rows.push([t(label), compact(tools[key])])
        }
      }
      const models = usage?.models ?? []
      return h('div', { className: 'zu-section' },
        h('div', { className: 'zu-note', style: { margin: '0 0 6px' } }, t('usage24h')),
        h('dl', { className: 'zu-dl' }, ...rows.map(([label, value]) => h('div', { key: label, className: 'zu-row' }, h('dt', null, label), h('dd', null, value)))),
        models.length > 0 && h('div', { className: 'zu-note', style: { marginTop: 8 } },
          t('byModel'),
          ...models.map(m => h('div', { key: m.code, className: 'zu-row' },
            h('dt', { className: 'zu-muted' }, m.code),
            h('dd', null, `${compact(m.totalTokens ?? 0)}${m.calls !== undefined ? ` · ${fmt(t, 'calls', { count: compact(m.calls) })}` : ''}`))),
        ),
      )
    }

    function Session({ t, usage, selection, provider }) {
      const row = (label, value, key) => h('div', { key, className: 'zu-row' }, h('dt', null, label), h('dd', null, value))
      return h('div', { className: 'zu-section' },
        h('dl', { className: 'zu-dl' },
          row(t('route'), provider, 'route'),
          selection?.model ? row(t('model'), selection.model, 'model') : null,
          row(t('input'), compact(usage?.uncachedInputTokens ?? 0), 'input'),
          row(t('cacheRead'), compact(usage?.cacheReadTokens ?? 0), 'cacheRead'),
          row(t('cacheWrite'), compact(usage?.cacheWriteTokens ?? 0), 'cacheWrite'),
          row(t('output'), compact(usage?.outputTokens ?? 0), 'output'),
        ),
      )
    }

    function ZaiUsagePill({ useProjection, zaiT: t }) {
      const selection = useProjection('modelSelection', s => s?.next ?? s?.lastUsed ?? null)
      const usage = useProjection('tokenUsage')
      const provider = selection?.provider ?? null
      const [open, setOpen] = useState(false)
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(false)
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const anchorName = `--zu-${useId().replaceAll(':', '')}`
      const request = useRef(0)

      const load = async (refresh) => {
        if (provider === null) return
        const id = ++request.current
        setLoading(true)
        try {
          const next = await fetchUsage(provider, refresh)
          if (id === request.current) setData(next)
        } catch {
          if (id === request.current) setData({ status: 'fetch-error', provider })
        } finally {
          if (id === request.current) setLoading(false)
        }
      }

      useEffect(() => {
        setData(null)
        if (provider === null) return
        void load(false)
        const interval = setInterval(() => { void load(false) }, REFRESH_MS)
        const onFocus = () => { void load(false) }
        window.addEventListener('focus', onFocus)
        return () => {
          request.current += 1
          clearInterval(interval)
          window.removeEventListener('focus', onFocus)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [provider])

      // Close on Escape and on an outside pointer press, like the host stat dialogs.
      useEffect(() => {
        if (!open) return
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        const onPointer = (e) => {
          if (rootRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return
          setOpen(false)
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('pointerdown', onPointer)
        return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer) }
      }, [open])

      if (provider === null) return null
      const ok = data?.status === 'ok'
      const percent = ok && data.session ? Math.round(data.session.percent) : null
      const heading = data?.label ?? 'Z.ai'
      const reading = ok && percent !== null ? fmt(t, 'pill', { percent: `${percent}%` }) : (data ? statusMessage(t, data) : t('loading'))

      return h('span', { ref: rootRef, style: { anchorName }, className: 'zu-anchor', 'data-composer-stat': 'zai-usage' },
        h('style', null, CSS),
        h('button', {
          type: 'button', className: 'zu-pill', 'aria-haspopup': 'dialog', 'aria-expanded': open, 'aria-label': `${heading} · ${reading}`,
          onClick: () => { setOpen(!open); if (!open && !ok) void load(true) },
        },
          h(Icon),
          h('span', { className: 'zu-dot', 'data-tone': !data ? 'off' : ok ? tone(percent ?? 0) : 'danger', 'aria-hidden': true }),
          h('span', { className: 'zu-label' }, reading),
        ),
        open && createPortal(
          h('div', { ref: panelRef, className: 'zu-panel', role: 'dialog', 'aria-label': t('title'), style: { positionAnchor: anchorName } },
            h('div', { className: 'zu-title' },
              h('span', { className: 'zu-titleLeft' }, h(Icon), heading),
              h('span', { className: 'zu-titleActions' },
                h('button', { type: 'button', className: 'zu-iconBtn', 'aria-busy': loading ? 'true' : 'false', 'aria-label': t('refresh'), title: t('refresh'), onClick: () => { void load(true) } }, h(RefreshIcon)),
                h('button', { type: 'button', className: 'zu-iconBtn', 'aria-label': t('close'), title: t('close'), onClick: () => setOpen(false) }, h(CloseIcon)),
              ),
            ),
            h('div', { className: 'zu-rule', 'aria-hidden': true }),
            !data ? h('p', { className: 'zu-muted' }, t('loading')) : null,
            data && !ok ? h('p', { className: 'zu-error' }, statusMessage(t, data)) : null,
            ok && h(React.Fragment, null,
              (data.plan?.name || data.level || data.plan?.renewAt) && h('div', { className: 'zu-section' },
                h('dl', { className: 'zu-dl' },
                  data.plan?.name ? h('div', { className: 'zu-row' }, h('dt', null, t('plan')), h('dd', null, data.plan.name)) : null,
                  data.level ? h('div', { className: 'zu-row' }, h('dt', null, t('level')), h('dd', null, data.level)) : null,
                  data.plan?.renewAt ? h('div', { className: 'zu-row' }, h('dt', null, t('renews')), h('dd', null, `${dateTime(data.plan.renewAt)}${data.plan.autoRenew ? ` · ${t('autoRenew')}` : ''}`)) : null,
                ),
                h('div', { className: 'zu-rule', 'aria-hidden': true }),
              ),
              h(Meter, { t, label: t('window5h'), window: data.session }),
              h(Meter, { t, label: t('weekly'), window: data.weekly }),
              (data.other ?? []).map((entry, i) => h(Meter, { key: `${entry.label}-${i}`, t, label: entry.label, window: entry })),
              h(Tools, { t, tools: data.tools }),
              h(Usage24h, { t, usage: data.usage24h, tools: data.tools24h }),
              h('div', { className: 'zu-rule', 'aria-hidden': true }),
              h(Session, { t, usage, selection, provider }),
              h('p', { className: 'zu-sub' }, `${t('updated')} ${dateTime(data.fetchedAt)}${data.session?.resetAt ? ` · ${t('resets')}: ${dateTime(data.session.resetAt)}` : ''}`),
            ),
          ),
          document.body,
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARY), 'zai-usage: dictionary')
        // The bound translate function is stable per namespace and rides the
        // inject surface, so slot-rendered copy follows locale changes.
        const zaiT = ctx.locale.bind(NS)
        ctx.slots.inject(SLOT, () => ctx.slots.register({
          name: SLOT, id: 'zai-usage', order: 2, locale: NS, inject: () => ({ zaiT }),
        }, ZaiUsagePill))
      },
    }
  },
})
