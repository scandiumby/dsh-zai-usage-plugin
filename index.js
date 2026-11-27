/**
 * Host half of the Z.ai usage plugin.
 *
 * Exposes one authenticated exact Fetch route (`GET /api/zai-usage?provider=`)
 * that the browser pill calls. The API key is NEVER stored, cached or logged
 * here: for every request it is resolved through the Harness credential seam
 * (`ctx.credentials`) from the reference the provider route names
 * (`apiKeyEnv`, e.g. ZAI_CODING_CN_API_KEY) or from the record dsh-llm-pi-ai
 * stored for that route, used for one upstream call, and dropped.
 */

export const name = 'zai-usage'
export const inject = ['connection']

const REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
const SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const PI_AI_SCOPE = 'llm-pi-ai'
const QUOTA_PATH = '/api/monitor/usage/quota/limit'
const SUBSCRIPTION_PATH = '/api/biz/subscription/list'
const MODEL_USAGE_PATH = '/api/monitor/usage/model-usage'
const TOOL_USAGE_PATH = '/api/monitor/usage/tool-usage'

const DEFAULT_ROUTES = {
  'zai-coding-cn': { label: 'BigModel GLM Coding Plan', apiRoot: 'https://open.bigmodel.cn', apiKeyEnv: 'ZAI_CODING_CN_API_KEY' },
  zai: { label: 'Z.ai GLM Coding Plan', apiRoot: 'https://api.z.ai', apiKeyEnv: 'ZAI_API_KEY' },
}

const CONFIG_DEFAULTS = {
  defaultProvider: 'zai-coding-cn',
  cacheMs: 30_000,
  timeoutMs: 15_000,
  fetchSubscription: true,
  fetchUsage24h: true,
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Normalise an epoch (ms or s) or ISO string to epoch milliseconds; null when absent. */
function toEpochMs(value) {
  const n = toNumber(value)
  if (n !== null) {
    if (n <= 0) return null
    return n < 100_000_000_000 ? n * 1000 : n
  }
  if (typeof value === 'string' && value !== '') {
    const t = Date.parse(value)
    return Number.isFinite(t) ? t : null
  }
  return null
}

function usedPercent(entry) {
  const p = toNumber(entry.percentage)
  if (p !== null) return p >= 0 && p <= 100 ? p : null
  const used = toNumber(entry.currentValue)
  const limit = toNumber(entry.usage)
  if (used === null || limit === null || limit <= 0) return null
  return Math.max(0, Math.min(100, (used / limit) * 100))
}

/**
 * Map the quota envelope onto a client-safe summary. Tolerant to reordering
 * and missing fields: window identity comes from `unit`, never position.
 */
export function normalizeQuota(payload) {
  if (payload === null || typeof payload !== 'object') return { status: 'no-data' }
  if (payload.success === false || (payload.code !== undefined && payload.code !== 200 && payload.code !== 0)) {
    return { status: 'no-subscription', message: typeof payload.msg === 'string' ? payload.msg : null }
  }
  const data = payload.data
  if (data === null || typeof data !== 'object' || !Array.isArray(data.limits)) return { status: 'no-data' }

  const result = { status: 'ok', level: null, session: null, weekly: null, tools: null, other: [], usage24h: null, tools24h: null, window24h: null }
  if (typeof data.level === 'string' && data.level) result.level = data.level

  for (const entry of data.limits) {
    if (entry === null || typeof entry !== 'object') continue
    const type = String(entry.type ?? '').toUpperCase()
    const unit = toNumber(entry.unit)
    const resetAt = toEpochMs(entry.nextResetTime)
    const used = toNumber(entry.currentValue)
    const limit = toNumber(entry.usage)
    const remaining = toNumber(entry.remaining)
    const percent = usedPercent(entry)

    if ((type === 'TOKENS_LIMIT' || type === 'CREDIT_LIMIT') && percent !== null) {
      const window = { percent, used, limit, remaining, resetAt, unit, number: toNumber(entry.number) }
      if (unit === 3) result.session = window
      else if (unit === 6) result.weekly = window
      else result.other.push({ kind: 'tokens', label: `${type} unit ${unit ?? '?'}`, ...window })
    } else if (type === 'TIME_LIMIT') {
      const details = Array.isArray(entry.usageDetails)
        ? entry.usageDetails
          .filter(d => d && typeof d === 'object')
          .map(d => ({ code: String(d.modelCode ?? ''), usage: toNumber(d.usage) ?? 0 }))
        : []
      result.tools = { percent, used, limit, remaining, resetAt, details }
    } else if (!(type === 'TOKENS_LIMIT' || type === 'CREDIT_LIMIT')) {
      // A token/credit window without a usable percent is not a meter at all.
      result.other.push({ kind: type || 'unknown', label: type, percent, used, limit, remaining, resetAt })
    }
  }
  if (result.session === null && result.weekly === null && result.tools === null && result.other.length === 0) {
    return { status: 'no-data' }
  }
  return result
}

/** `yyyy-MM-dd HH:mm:ss` in China Standard Time, the zone the BigModel monitor aggregates in. */
function monitorTimestamp(date) {
  const p = (n) => String(n).padStart(2, '0')
  const cst = new Date(date.getTime() + 8 * 3600_000) // UTC+8 has no DST
  return `${cst.getUTCFullYear()}-${p(cst.getUTCMonth() + 1)}-${p(cst.getUTCDate())} ${p(cst.getUTCHours())}:${p(cst.getUTCMinutes())}:${p(cst.getUTCSeconds())}`
}

/** Rolling window the monitor expects: yesterday at the current hour → today at the hour end (CST). */
function buildUsageWindow(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, now.getHours(), 0, 0, 0)
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 59, 59, 999)
  return `startTime=${encodeURIComponent(monitorTimestamp(start))}&endTime=${encodeURIComponent(monitorTimestamp(end))}`
}

const num = (value) => (typeof value === 'number' || typeof value === 'string') && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null

/**
 * Per-model rows of the monitor: `modelSummaryList` / `modelDataList` carry
 * `modelName` + `totalTokens`; a `modelCode` list (tools) is accepted too.
 */
export function perModelList(data) {
  if (data === null || typeof data !== 'object') return []
  const list = Array.isArray(data.modelSummaryList) ? data.modelSummaryList
    : Array.isArray(data.modelDataList) ? data.modelDataList : null
  if (list === null) return []
  return list
    .map(item => {
      if (item === null || typeof item !== 'object' || typeof (item.modelName ?? item.modelCode) !== 'string') return null
      const tokens = num(item.totalTokens)
      const calls = num(item.totalCallCount ?? item.modelCallCount ?? item.callCount)
      if (tokens === null && calls === null) return null
      return { code: String(item.modelName ?? item.modelCode), ...(tokens === null ? {} : { totalTokens: tokens }), ...(calls === null ? {} : { calls }) }
    })
    .filter(Boolean)
    .sort((a, b) => (b.totalTokens ?? 0) - (a.totalTokens ?? 0))
}

/** Client-safe view of `/api/monitor/usage/model-usage` (24-hour rolling window). */
export function normalizeModelUsage(payload) {
  if (payload === null || typeof payload !== 'object') return null
  const data = payload.data ?? payload
  const total = data?.totalUsage ?? {}
  const tokens = num(total.totalTokensUsage)
  const calls = num(total.totalModelCallCount)
  const models = perModelList(data)
  if (tokens === null && calls === null && models.length === 0) return null
  return { tokens, calls, models }
}

/** Client-safe view of `/api/monitor/usage/tool-usage` (24-hour rolling window). */
export function normalizeToolUsage(payload) {
  if (payload === null || typeof payload !== 'object') return null
  const total = (payload.data ?? payload)?.totalUsage ?? {}
  const result = { searches: num(total.totalNetworkSearchCount), reads: num(total.totalWebReadMcpCount), zreads: num(total.totalZreadMcpCount), searchMcp: num(total.totalSearchMcpCount) }
  return Object.values(result).every(v => v === null) ? null : result
}

function subscriptionPlan(payload) {
  if (payload === null || typeof payload !== 'object' || !Array.isArray(payload.data)) return null
  for (const item of payload.data) {
    if (item === null || typeof item !== 'object') continue
    if (item.valid === false) continue
    const name = String(item.productName ?? item.name ?? '').trim()
    if (!name) continue
    const valid = item.valid === true || item.inCurrentPeriod === true || String(item.status ?? '').toUpperCase() === 'VALID'
    return {
      name,
      active: valid,
      renewAt: toEpochMs(item.nextRenewTime ?? item.expireTime),
      autoRenew: item.autoRenew === 1 || item.autoRenew === true,
    }
  }
  return null
}

/** Resolve the upstream key for one route through the credential seam; never persisted. */
async function resolveApiKey(ctx, provider, route) {
  const credentials = ctx.get('credentials')
  const candidates = []
  if (route.apiKeyEnv && REF_PATTERN.test(route.apiKeyEnv)) candidates.push(route.apiKeyEnv)
  for (const env of Object.keys(process.env)) {
    if (/^(ZAI|Z_AI|GLM|BIGMODEL)[A-Z0-9_]*API_KEY$/.test(env) && !candidates.includes(env)) candidates.push(env)
  }

  for (const ref of candidates) {
    try {
      const hit = credentials !== undefined ? await credentials.resolve(ref) : undefined
      const value = hit?.value ?? (process.env[ref] ?? '')
      if (typeof value === 'string' && value.trim() !== '') return value.trim()
    } catch { /* a reference outside the grammar or an unreadable store: try the next source */ }
  }

  // dsh-llm-pi-ai may have stored the key as a record for this very route.
  if (credentials !== undefined && SEGMENT_PATTERN.test(provider)) {
    try {
      const record = await credentials.readRecord(`${PI_AI_SCOPE}/${provider}`)
      if (record !== undefined) {
        if (record.kind === 'api-key' && typeof record.key === 'string' && record.key.trim() !== '') return record.key.trim()
        if (record.kind === 'api-key' && record.env && typeof record.env === 'object') {
          for (const value of Object.values(record.env)) {
            if (typeof value === 'string' && value.trim() !== '') return value.trim()
          }
        }
      }
    } catch { /* record unreadable: report "no credential" below */ }
  }
  return null
}

async function getJson(url, apiKey, signal) {
  // Upstream accepts both a bare key and a Bearer token depending on region;
  // Bearer first, bare key on 401/403.
  let response = await fetch(url, {
    signal,
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', 'Accept-Language': 'en-US,en' },
  })
  if (response.status === 401 || response.status === 403) {
    response = await fetch(url, {
      signal,
      headers: { Authorization: apiKey, Accept: 'application/json', 'Accept-Language': 'en-US,en' },
    })
  }
  if (!response.ok) {
    const error = new Error(`http-${response.status}`)
    error.code = `http-${response.status}`
    throw error
  }
  return response.json()
}

export function apply(ctx, config = {}) {
  const settings = { ...CONFIG_DEFAULTS, ...config }
  const routes = { ...DEFAULT_ROUTES, ...(settings.routes ?? {}) }
  const cache = new Map()
  const inFlight = new Map()

  const load = async (provider, signal, rawRequested = false) => {
    const route = routes[provider]
    if (route === undefined) return { status: 'not-applicable', provider }
    const cached = cache.get(provider)
    if (cached !== undefined && Date.now() - cached.at < settings.cacheMs) return cached.data

    const apiKey = await resolveApiKey(ctx, provider, route)
    if (apiKey === null) return { status: 'no-credential', provider, apiKeyEnv: route.apiKeyEnv ?? null }

    const root = String(route.apiRoot ?? 'https://api.z.ai').replace(/\/+$/, '')
    try {
      const quota = normalizeQuota(await getJson(`${root}${QUOTA_PATH}`, apiKey, signal))
      const result = { ...quota, provider, label: route.label ?? provider, plan: null, fetchedAt: Date.now(), refreshMs: settings.cacheMs }
      if (quota.status === 'ok' && settings.fetchSubscription !== false) {
        try {
          result.plan = subscriptionPlan(await getJson(`${root}${SUBSCRIPTION_PATH}`, apiKey, signal))
        } catch { /* plan name is best-effort and never blanks the meters */ }
      }
      if (quota.status === 'ok' && settings.fetchUsage24h !== false) {
        // Token statistics: best effort, each independent of the others.
        const window = buildUsageWindow()
        const [models, tools] = await Promise.allSettled([
          getJson(`${root}${MODEL_USAGE_PATH}?${window}`, apiKey, signal),
          getJson(`${root}${TOOL_USAGE_PATH}?${window}`, apiKey, signal),
        ])
        const raw = { modelUsage: models.status === 'fulfilled' ? models.value : { error: String(models.reason?.message ?? models.reason) },
          toolUsage: tools.status === 'fulfilled' ? tools.value : { error: String(tools.reason?.message ?? tools.reason) } }
        result.usage24h = models.status === 'fulfilled' ? normalizeModelUsage(models.value) : null
        result.tools24h = tools.status === 'fulfilled' ? normalizeToolUsage(tools.value) : null
        result.window24h = { from: Date.now() - 24 * 3600_000, to: Date.now() }
        if (rawRequested) result.raw = raw
      }
      if (quota.status === 'ok') cache.set(provider, { at: Date.now(), data: result })
      return result
    } catch (error) {
      if (signal?.aborted) throw error
      const code = typeof error?.code === 'string' ? error.code : (error instanceof SyntaxError ? 'bad-json' : 'fetch-error')
      return { status: code === 'http-401' || code === 'http-403' ? 'auth-failed' : code, provider, label: route.label ?? provider, fetchedAt: Date.now() }
    }
  }

  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/zai-usage',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url)
      const provider = url.searchParams.get('provider') ?? settings.defaultProvider
      if (typeof provider !== 'string' || !SEGMENT_PATTERN.test(provider)) return json(400, { status: 'bad-request' })
      const refresh = url.searchParams.get('refresh') === '1'
      // `raw=1` (diagnostics): include the untouched 24h usage payloads; they carry no secret.
      const rawRequested = url.searchParams.get('raw') === '1'
      if (refresh || rawRequested) cache.delete(provider)
      const timeout = AbortSignal.timeout(settings.timeoutMs)
      const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout
      try {
        // Coalesce concurrent pill refreshes for the same route.
        let pending = inFlight.get(provider)
        if (pending === undefined) {
          pending = load(provider, signal, rawRequested).finally(() => { inFlight.delete(provider) })
          inFlight.set(provider, pending)
        }
        return json(200, await pending)
      } catch {
        return json(200, { status: 'fetch-error', provider })
      }
    },
  }), 'zai-usage: /api/zai-usage')
}
