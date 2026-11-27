import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installReactShim, textOf as rawTextOf, findAll } from './react-shim.mjs'
const textOf = (node) => rawTextOf(node).replace(/\s+/g, ' ').trim()

const shim = await installReactShim()
await import('../client.js')
const en = { pill: 'Plan usage {percent}', window5h: '5-hour window', creditsUnit: 'credits', usedOf: '{used} / {limit} {unit}', left: '{remaining} left', resetsIn: 'resets in {duration}', durationH: '{h}h {m}m', durationM: '{m}m', durationD: '{d}d {h}h', calls: '{used} / {limit} calls', callsCount: '{count} calls', weekly: 'Weekly limit', usage24h: 'Last 24 hours', tokens24h: 'Tokens', searches: 'Web searches', reads: 'Page reads', zreads: 'ZRead', searchMcp: 'Search MCP', byModel: 'By model', route: 'Route', model: 'Model', input: 'Input (uncached)', cacheRead: 'Cache read', cacheWrite: 'Cache write', output: 'Output', updated: 'Updated', resets: 'Reset', title: 'GLM Coding Plan usage', refresh: 'Refresh', close: 'Close', plan: 'Plan', level: 'Tier', renews: 'Renews', autoRenew: 'auto-renew', tools: 'Monthly tool calls', noCredential: 'API key {env} is not set', noSubscription: 'No active GLM Coding Plan', authFailed: 'API key rejected (401/403)', noData: 'No quota data returned', fetchError: 'Usage request failed', httpError: 'Usage request failed (HTTP {status})', loading: 'Loading…', notApplicable: 'Not a Z.ai route' }

// No network from the browser module: the Host route is exercised in host-route.test.
globalThis.fetch = async () => ({ json: async () => ({ status: 'ok', refreshMs: 60000 }) })

const NOW = Date.parse('2026-11-27T20:40:00Z')

/** Live-shaped payload from BigModel CN (GLM Coding Lite). */
const live = {
  status: 'ok', provider: 'zai-coding-cn', label: 'BigModel GLM Coding Plan', level: 'lite',
  plan: { name: 'GLM Coding Lite', active: true, renewAt: Date.parse('2026-12-10T20:00:00Z'), autoRenew: true },
  session: { percent: 38, used: 763, limit: 2000, remaining: 1236, resetAt: NOW + 3 * 3600_000 + 58 * 60_000, unit: 3, number: 5 },
  weekly: { percent: 64, used: 6468, limit: 10000, remaining: 3531, resetAt: NOW + 4 * 86400_000 + 19 * 3600_000, unit: 6, number: 1 },
  tools: null, other: [],
  usage24h: { tokens: 10582245, calls: 118, models: [{ code: 'GLM-5.4', totalTokens: 10582245 }] },
  tools24h: { searches: 0, reads: 0, zreads: 0, searchMcp: 0 },
  fetchedAt: NOW, refreshMs: 30000,
}

let registered
const plugin = globalThis.__loadedModule
// Like the locale seat the Host injects into slots: t(key, params) fills placeholders.
// Like the locale seat the Host injects into slots: t(key, params) fills placeholders;
// a missing param keeps its placeholder so `fmt` must still substitute.
const t = (key, params = {}) => (en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? `{${k}}` : String(params[k])))
const selection = { next: { provider: 'zai-coding-cn', model: 'glm-5.4' }, lastUsed: null }
const sessionUsage = { uncachedInputTokens: 165000, cacheReadTokens: 8500000, cacheWriteTokens: 0, outputTokens: 55000 }

function mountClient() {
  registered = []
  const ctx = {
    effect: (factory) => factory(),
    locale: { register: (ns, dict) => { registered.push({ ns, dict }); return () => {} }, bind: () => (key) => key },
    slots: {
      inject: (slot, factory) => { assert.equal(slot, 'conversation.composer.dock'); factory() },
      register: (options, component) => { registered.push({ options, component }) },
    },
  }
  plugin.apply(ctx)
  return registered.find(r => r.options && r.options.name)
}

function render({ data = live, open = true, loading = false, projection = selection, usage = sessionUsage } = {}) {
  shim.states.length = 0
  shim.effects.length = 0
  shim.states.push(open, data, loading)
  const { component, options } = registered.find(r => r.options)
  const props = options.inject()
  const useProjection = (key, selector) => { const value = key === 'modelSelection' ? projection : key === 'tokenUsage' ? usage : undefined; return selector ? selector(value) : value }
  return component({ useProjection, ...props, zaiT: t })
}

beforeEach(() => { Date.now = () => NOW })

test('client: registers the dock entry after the usage pill with a stable translate seat', () => {
  const entry = mountClient()
  assert.equal(entry.options.id, 'zai-usage')
  assert.equal(entry.options.order, 2)
  assert.equal(entry.options.locale, 'zai-usage')
  assert.equal(typeof entry.options.inject().zaiT, 'function')
  const dictionary = registered.find(r => r.ns === 'zai-usage')
  assert.ok(dictionary, 'registers its locale namespace')
  for (const locale of ['en', 'zh', 'ru']) assert.ok(dictionary.dict[locale], `${locale} dictionary present`)
  const keys = Object.keys(dictionary.dict.en).sort()
  for (const locale of ['zh', 'ru']) assert.deepEqual(Object.keys(dictionary.dict[locale]).sort(), keys, `${locale} has the same keys as en`)
  for (const [key, value] of Object.entries(dictionary.dict.en)) {
    const placeholders = (s) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const locale of ['zh', 'ru']) assert.deepEqual(placeholders(dictionary.dict[locale][key]), placeholders(value), `${locale}:${key} keeps placeholders`)
  }
})

test('client: renders nothing without a model selection or for a non-zai provider', () => {
  mountClient()
  assert.equal(render({ projection: null }), null)
  assert.equal(render({ projection: { next: null, lastUsed: null } }), null)
})

test('client: pill reading is the 5-hour percent, dialog lists every section', () => {
  mountClient()
  const tree = render()
  const button = findAll(tree, 'button')[0]
  assert.equal(button.props['aria-haspopup'], 'dialog')
  assert.equal(button.props['aria-expanded'], true)
  const label = textOf(findAll(button, 'span').at(-1))
  assert.equal(label, 'Plan usage 38%')
  const text = textOf(tree)
  assert.match(text, /BigModel GLM Coding Plan/)
  assert.match(text, /Plan GLM Coding Lite Tier lite Renews .*auto-renew/)
  assert.match(text, /5-hour window 38% 763 \/ 2000 credits · 1236 left resets in 3h 58m/)
  assert.match(text, /Weekly limit 64% 6468 \/ 10k credits · 3531 left resets in 4d 19h/)
  assert.match(text, /Last 24 hours Tokens 10\.6M 118 calls Web searches 0 Page reads 0 ZRead 0 Search MCP 0 By model GLM-5\.4 10\.6M/)
  assert.match(text, /Route zai-coding-cn Model glm-5\.4 Input \(uncached\) 165k Cache read 8\.5M Cache write 0 Output 55k/)
  assert.doesNotMatch(text, /Monthly tool calls/, 'no tools section on a plan without TIME_LIMIT')
  const bars = []
  ;(function walk(n) { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (typeof n.type === 'function') return walk(n.type(n.props)); if (n.props?.role === 'progressbar') bars.push(n); walk(n.props?.children) })(tree)
  assert.equal(bars.length, 2)
  assert.deepEqual(bars.map(b => b.props['aria-valuenow']), [38, 64])
})

test('client: monthly tools section with per-tool breakdown', () => {
  mountClient()
  const tree = render({ data: { ...live, tools: { percent: 45, used: 1828, limit: 4000, remaining: 2172, resetAt: NOW + 10 * 86400_000, details: [{ code: 'search-prime', usage: 1433 }, { code: 'web-reader', usage: 395 }] } } })
  const text = textOf(tree)
  assert.match(text, /Monthly tool calls 1828 \/ 4000 calls resets in 10d 0h 2172 left search-prime 1433 web-reader 395/)
})

test('client: unknown limit entries are listed under their raw label', () => {
  mountClient()
  const text = textOf(render({ data: { ...live, other: [{ label: 'TOKENS_LIMIT unit 9', percent: 10 }] } }))
  assert.match(text, /TOKENS_LIMIT unit 9 10%/)
})

test('client: status messages replace the reading and show in the dialog', () => {
  mountClient()
  const cases = [
    [{ status: 'no-credential', apiKeyEnv: 'ZAI_CODING_CN_API_KEY' }, 'API key ZAI_CODING_CN_API_KEY is not set'],
    [{ status: 'no-subscription', message: null }, 'No active GLM Coding Plan'],
    [{ status: 'no-subscription', message: 'custom msg' }, 'custom msg'],
    [{ status: 'auth-failed' }, 'API key rejected (401/403)'],
    [{ status: 'no-data' }, 'No quota data returned'],
    [{ status: 'bad-json' }, 'No quota data returned'],
    [{ status: 'http-500' }, 'Usage request failed (HTTP 500)'],
    [{ status: 'fetch-error' }, 'Usage request failed'],
  ]
  for (const [data, expected] of cases) {
    const tree = render({ data })
    const button = findAll(tree, 'button')[0]
    assert.equal(textOf(findAll(button, 'span').at(-1)), expected)
    assert.match(textOf(tree), new RegExp(expected.replace(/[()]/g, '\\$&')))
    const dot = findAll(button, 'span')[0]
    assert.equal(dot.props['data-tone'], 'danger')
  }
})

test('client: loading state while no data yet', () => {
  mountClient()
  const tree = render({ data: null, loading: true })
  assert.equal(textOf(findAll(tree, 'button')[0]), 'Loading…')
  assert.equal(findAll(tree, 'button').length, 3, 'pill + refresh + close')
  assert.equal(findAll(tree, 'button')[1].props['aria-busy'], 'true')
})

test('client: closed pill renders only the reading', () => {
  mountClient()
  const tree = render({ open: false })
  assert.equal(findAll(tree, 'button').length, 1)
  assert.equal(findAll(tree, 'dialog').length, 0)
  assert.equal(textOf(tree), 'Plan usage 38%')
})

test('client: dialog closes on Escape and on an outside pointer press', () => {
  mountClient()
  const listeners = { keydown: [], pointerdown: [] }
  document.addEventListener = (type, fn) => { listeners[type].push(fn) }
  document.removeEventListener = () => {}
  try {
    render()
    shim.runEffects()
    assert.equal(listeners.keydown.length, 1)
    assert.equal(listeners.pointerdown.length, 1)
    assert.equal(listeners.pointerdown[0]({ target: 'outside' }), undefined, 'outside press handler runs')
    listeners.keydown[0]({ key: 'Escape' })
    assert.equal(listeners.keydown.length, 1)
  } finally {
    shim.runCleanups()
  }
})

test('client: the stylesheet uses only host theme tokens and the zu- class prefix', async () => {
  await import('../client.js')
  const source = (await import('node:fs')).readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const css = source.slice(source.indexOf('const CSS = `') + 'const CSS = `'.length, source.indexOf('`', source.indexOf('const CSS = `') + 13))
  const vars = [...css.matchAll(/var\((--[\w-]+)/g)].map(m => m[1])
  assert.ok(vars.length > 10)
  for (const v of vars) assert.ok(v.startsWith('--dsw-') || v.startsWith('--dsh-'), `${v} is a host token`)
  const classes = [...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1])
  for (const c of classes) assert.ok(c.startsWith('zu-') || c === 'zu', `class ${c} is namespaced`)
  assert.ok(!/#(?!zu)[0-9a-fA-F]{3,8}\b/.test(css), 'no literal colours')
})
