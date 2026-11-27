import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const ROUTE = 'zai-coding-cn'
const SECRET = 'sk-test-secret-123'

function credentialStore({ refs = {}, records = {} } = {}) {
  return {
    async resolve(ref) { return refs[ref] !== undefined ? { value: refs[ref], source: 'stored' } : undefined },
    async readRecord(key) { return records[key] },
  }
}

/** Mount the plugin against a fake ctx; returns the route and the upstream call log. */
async function mount({ config = {}, refs = {}, records = {}, credentials = true, upstream } = {}) {
  const calls = []
  let route
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization })
    if (typeof upstream === 'function') return upstream(String(url), init)
    return { ok: true, status: 200, json: async () => ({ code: 200, success: true, data: { level: 'lite', limits: [{ type: 'TOKENS_LIMIT', unit: 3, usage: 2000, currentValue: 763, percentage: 38 }] } }) }
  }
  const ctx = {
    get: (name) => (name === 'credentials' && credentials ? credentialStore({ refs, records }) : undefined),
    effect: (factory) => factory(),
    connection: { fetch: { register: (r) => { route = r; return async () => {} } } },
  }
  apply(ctx, { fetchSubscription: false, fetchUsage24h: false, ...config })
  return { route, calls }
}

const get = (route, query = '') => route.fetch(new Request(`http://host/api/zai-usage${query}`))

test('route: registered under /api/zai-usage as GET only', async () => {
  const { route } = await mount()
  assert.equal(route.path, '/api/zai-usage')
  assert.deepEqual(route.methods, ['GET'])
})

test('route: resolves the key from the stored reference named by the route and never returns it', async () => {
  const { route, calls } = await mount({ refs: { ZAI_CODING_CN_API_KEY: SECRET } })
  const response = await get(route)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/json')
  assert.equal(body.status, 'ok')
  assert.equal(body.provider, ROUTE)
  assert.equal(body.session.percent, 38)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://open.bigmodel.cn/api/monitor/usage/quota/limit')
  assert.equal(calls[0].auth, `Bearer ${SECRET}`)
  assert.ok(!JSON.stringify(body).includes(SECRET), 'response body must not contain the key')
})

test('route: env variable fallback when the store has nothing', async () => {
  const previous = process.env.ZAI_CODING_CN_API_KEY
  process.env.ZAI_CODING_CN_API_KEY = SECRET
  try {
    const { route, calls } = await mount({ refs: {} })
    const body = await (await get(route)).json()
    assert.equal(body.status, 'ok')
    assert.equal(calls[0].auth, `Bearer ${SECRET}`)
  } finally {
    if (previous === undefined) delete process.env.ZAI_CODING_CN_API_KEY
    else process.env.ZAI_CODING_CN_API_KEY = previous
  }
})

test('route: falls back to the llm-pi-ai record for the route', async () => {
  const { route, calls } = await mount({ records: { 'llm-pi-ai/zai-coding-cn': { kind: 'api-key', key: SECRET } } })
  const body = await (await get(route)).json()
  assert.equal(body.status, 'ok')
  assert.equal(calls[0].auth, `Bearer ${SECRET}`)
})

test('route: no credential anywhere reports only the reference name', async () => {
  const { route, calls } = await mount()
  const previous = process.env.ZAI_CODING_CN_API_KEY
  delete process.env.ZAI_CODING_CN_API_KEY
  try {
    const body = await (await get(route)).json()
    assert.deepEqual(body, { status: 'no-credential', provider: ROUTE, apiKeyEnv: 'ZAI_CODING_CN_API_KEY' })
    assert.equal(calls.length, 0, 'no upstream call without a key')
  } finally {
    if (previous !== undefined) process.env.ZAI_CODING_CN_API_KEY = previous
  }
})

test('route: unknown provider is not-applicable, malformed provider is 400', async () => {
  const { route, calls } = await mount({ refs: { ZAI_CODING_CN_API_KEY: SECRET } })
  assert.deepEqual(await (await get(route, '?provider=openai')).json(), { status: 'not-applicable', provider: 'openai' })
  assert.equal((await get(route, '?provider=..%2Fetc')).status, 400)
  assert.equal(calls.length, 0)
})

test('route: retries with the bare key when the upstream rejects Bearer', async () => {
  const { route, calls } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    upstream: (url, init) => init.headers.Authorization.startsWith('Bearer ')
      ? { ok: false, status: 401, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 1 }] } }) },
  })
  const body = await (await get(route)).json()
  assert.equal(body.status, 'ok')
  assert.deepEqual(calls.map(c => c.auth), [`Bearer ${SECRET}`, SECRET])
})

test('route: maps upstream failures to client-safe statuses', async () => {
  const cases = [
    [401, 'auth-failed'], [403, 'auth-failed'], [500, 'http-500'], [429, 'http-429'],
  ]
  for (const [status, expected] of cases) {
    const { route } = await mount({ refs: { ZAI_CODING_CN_API_KEY: SECRET }, upstream: () => ({ ok: false, status, json: async () => ({}) }) })
    const body = await (await get(route)).json()
    assert.equal(body.status, expected)
    assert.ok(!JSON.stringify(body).includes(SECRET))
  }
  const { route } = await mount({ refs: { ZAI_CODING_CN_API_KEY: SECRET }, upstream: () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json') } }) })
  assert.equal((await (await get(route)).json()).status, 'bad-json')
})

test('route: caches successful reads and refresh=1 bypasses the cache', async () => {
  const { route, calls } = await mount({ refs: { ZAI_CODING_CN_API_KEY: SECRET }, config: { cacheMs: 60_000 } })
  await get(route)
  await get(route)
  assert.equal(calls.length, 1, 'second read served from cache')
  await get(route, '?refresh=1')
  assert.equal(calls.length, 2)
})

test('route: coalesces concurrent requests for one route', async () => {
  let release
  const { route, calls } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    upstream: () => new Promise((resolve) => { release = () => resolve({ ok: true, status: 200, json: async () => ({ success: true, data: { limits: [] } }) }) }),
  })
  const a = get(route)
  const b = get(route)
  await new Promise((r) => setTimeout(r, 10))
  release()
  await Promise.all([a, b])
  assert.equal(calls.length, 1)
})

test('route: 24h usage is fetched in China Standard Time and per-model rows are returned', async () => {
  const { route, calls } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    config: { fetchUsage24h: true },
    upstream: (url) => {
      if (url.includes('model-usage')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: { totalUsage: { totalTokensUsage: 10582245, totalModelCallCount: 118 }, modelSummaryList: [{ modelName: 'GLM-5.4', totalTokens: 10582245 }] } }) }
      }
      if (url.includes('tool-usage')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: { totalUsage: { totalNetworkSearchCount: 2 } } }) }
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 38 }] } }) }
    },
  })
  const body = await (await get(route)).json()
  assert.deepEqual(body.usage24h, { tokens: 10582245, calls: 118, models: [{ code: 'GLM-5.4', totalTokens: 10582245 }] })
  assert.equal(body.tools24h.searches, 2)
  assert.equal(body.raw, undefined, 'raw payloads only with raw=1')

  const modelCall = calls.find(c => c.url.includes('model-usage'))
  const params = new URL(modelCall.url).searchParams
  const stamp = (s) => {
    const [date, time] = s.split(' ')
    return Date.parse(`${date}T${time}+08:00`)
  }
  const start = stamp(params.get('startTime'))
  const end = stamp(params.get('endTime'))
  assert.match(params.get('startTime'), /^\d{4}-\d{2}-\d{2} \d{2}:00:00$/, 'window starts on the hour')
  assert.ok(end - start > 24 * 3600_000 && end - start < 25 * 3600_000, 'window spans the current hour yesterday → the end of the current hour today')
  assert.ok(Math.abs(Date.now() - end) < 3600_000, 'window ends within the current hour (CST)')
})

test('route: a failing usage endpoint never blanks the quota', async () => {
  const { route } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    config: { fetchUsage24h: true },
    upstream: (url) => url.includes('usage/') && !url.includes('quota')
      ? { ok: false, status: 503, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 5 }] } }) },
  })
  const body = await (await get(route)).json()
  assert.equal(body.status, 'ok')
  assert.equal(body.usage24h, null)
  assert.equal(body.tools24h, null)
})

test('route: raw=1 includes the untouched usage payloads and carries no secret', async () => {
  const payload = { success: true, data: { totalUsage: { totalTokensUsage: 7 }, modelSummaryList: [] } }
  const { route } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    config: { fetchUsage24h: true },
    upstream: (url) => ({ ok: true, status: 200, json: async () => (url.includes('quota') ? { success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 1 }] } } : payload) }),
  })
  const body = await (await get(route, '?raw=1')).json()
  assert.deepEqual(body.raw.modelUsage, payload)
  assert.deepEqual(body.raw.toolUsage, payload)
  assert.ok(!JSON.stringify(body).includes(SECRET))
})

test('route: subscription plan is read best-effort after a successful quota', async () => {
  const { route, calls } = await mount({
    refs: { ZAI_CODING_CN_API_KEY: SECRET },
    config: { fetchSubscription: true },
    upstream: (url) => url.includes('subscription')
      ? { ok: true, status: 200, json: async () => ({ code: 200, data: [{ productName: 'GLM Coding Lite', status: 'VALID', inCurrentPeriod: true, autoRenew: 1, nextRenewTime: '2026-12-11' }] }) }
      : { ok: true, status: 200, json: async () => ({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 1 }] } }) },
  })
  const body = await (await get(route)).json()
  assert.deepEqual(body.plan, { name: 'GLM Coding Lite', active: true, renewAt: Date.parse('2026-12-11T00:00:00Z'), autoRenew: true })
  assert.equal(calls.filter(c => c.url.includes('subscription')).length, 1)
})

test('route: defaultProvider config serves a request without ?provider', async () => {
  const { route, calls } = await mount({ refs: { ZAI_API_KEY: SECRET }, config: { defaultProvider: 'zai' } })
  const body = await (await get(route)).json()
  assert.equal(body.provider, 'zai')
  assert.equal(body.label, 'Z.ai GLM Coding Plan')
  assert.ok(calls[0].url.startsWith('https://api.z.ai/'))
})

test('route: a custom route in config is served with its own root and reference', async () => {
  const { route, calls } = await mount({
    refs: { ACME_KEY: SECRET },
    config: { routes: { acme: { label: 'Acme', apiRoot: 'https://gateway.example', apiKeyEnv: 'ACME_KEY' } } },
  })
  const body = await (await get(route, '?provider=acme')).json()
  assert.equal(body.status, 'ok')
  assert.equal(body.label, 'Acme')
  assert.equal(calls[0].url, 'https://gateway.example/api/monitor/usage/quota/limit')
  assert.equal(calls[0].auth, `Bearer ${SECRET}`)
})
