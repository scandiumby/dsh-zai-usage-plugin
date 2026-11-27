import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeQuota, normalizeModelUsage, normalizeToolUsage, perModelList } from '../index.js'

test('normalizeQuota: full payload, windows keyed by unit regardless of order', () => {
  const result = normalizeQuota({
    code: 200, success: true,
    data: {
      level: 'pro',
      limits: [
        { type: 'TIME_LIMIT', unit: 5, number: 1, usage: 4000, currentValue: 1828, remaining: 2172, percentage: 45, nextResetTime: 1773596236982,
          usageDetails: [{ modelCode: 'search-prime', usage: 1433 }, { modelCode: 'web-reader', usage: 462 }] },
        { type: 'TOKENS_LIMIT', unit: 3, number: 5, usage: 800000000, currentValue: 127694464, remaining: 672305536, percentage: 15, nextResetTime: 1770648402389 },
        { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 53, nextResetTime: 1772272034 },
      ],
    },
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.level, 'pro')
  assert.deepEqual(result.session, { percent: 15, used: 127694464, limit: 800000000, remaining: 672305536, resetAt: 1770648402389, unit: 3, number: 5 })
  assert.equal(result.weekly.percent, 53)
  assert.equal(result.weekly.resetAt, 1772272034000, 'epoch seconds are normalised to milliseconds')
  assert.equal(result.weekly.used, null)
  assert.equal(result.tools.percent, 45)
  assert.deepEqual(result.tools.details, [{ code: 'search-prime', usage: 1433 }, { code: 'web-reader', usage: 462 }])
  assert.deepEqual(result.other, [])
})

test('normalizeQuota: CREDIT_LIMIT alias and unknown units land in other', () => {
  const result = normalizeQuota({ success: true, data: { limits: [
    { type: 'CREDIT_LIMIT', unit: 3, usage: 2000, currentValue: 763, remaining: 1236, percentage: 38 },
    { type: 'TOKENS_LIMIT', unit: 9, percentage: 10 },
    { type: 'MYSTERY_LIMIT', unit: 1, percentage: 5 },
  ] } })
  assert.equal(result.status, 'ok')
  assert.equal(result.session.percent, 38)
  assert.equal(result.weekly, null)
  assert.equal(result.other.length, 2)
  assert.match(result.other[0].label, /TOKENS_LIMIT unit 9/)
})

test('normalizeQuota: percent computed from counts when absent, clamped', () => {
  const result = normalizeQuota({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, usage: 200, currentValue: 300 }] } })
  assert.equal(result.session.percent, 100)
  const zero = normalizeQuota({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, usage: 0, currentValue: 5 }] } })
  assert.equal(zero.status, 'no-data', 'a zero denominator yields no window')
})

test('normalizeQuota: failure envelopes', () => {
  assert.deepEqual(normalizeQuota({ success: false, msg: 'no plan' }), { status: 'no-subscription', message: 'no plan' })
  assert.equal(normalizeQuota({ code: 500, data: { limits: [] } }).status, 'no-subscription')
  assert.equal(normalizeQuota({ code: 200, data: { limits: [] } }).status, 'no-data')
  assert.equal(normalizeQuota(null).status, 'no-data')
  assert.equal(normalizeQuota({ code: 200, data: null }).status, 'no-data')
})

test('normalizeModelUsage: live BigModel CN payload', () => {
  const result = normalizeModelUsage({ code: 200, success: true, data: {
    x_time: ['2026-11-27 04:00', '2026-11-28 04:00'],
    modelCallCount: [0, 118], tokensUsage: [0, 10582245],
    totalUsage: { totalModelCallCount: 118, totalTokensUsage: 10582245, modelSummaryList: [{ modelName: 'GLM-5.4', totalTokens: 10582245, sortOrder: 1 }] },
    modelDataList: [{ modelName: 'GLM-5.4', sortOrder: 1, tokensUsage: [0, 10582245], totalTokens: 10582245 }],
    modelSummaryList: [{ modelName: 'GLM-5.4', totalTokens: 10582245, sortOrder: 1 }],
  } })
  assert.deepEqual(result, { tokens: 10582245, calls: 118, models: [{ code: 'GLM-5.4', totalTokens: 10582245 }] })
})

test('perModelList: prefers modelSummaryList, falls back to modelDataList, sorts by tokens, skips junk', () => {
  const data = {
    modelSummaryList: [{ modelName: 'B', totalTokens: 10 }, { modelName: 'A', totalTokens: 300 }, { modelName: 'C' }, null],
    modelDataList: [{ modelName: 'Z', totalTokens: 1 }],
  }
  assert.deepEqual(perModelList(data), [{ code: 'A', totalTokens: 300 }, { code: 'B', totalTokens: 10 }])
  assert.deepEqual(perModelList({ modelDataList: [{ modelName: 'Z', totalTokens: 1 }] }), [{ code: 'Z', totalTokens: 1 }])
  assert.deepEqual(perModelList({}), [])
  assert.deepEqual(perModelList(null), [])
  assert.deepEqual(perModelList({ toolSummaryList: [{ modelCode: 'search-prime', usage: 3 }] }), [])
})

test('normalizeModelUsage / normalizeToolUsage: empty or missing totals are null', () => {
  assert.equal(normalizeModelUsage({ data: {} }), null)
  assert.equal(normalizeModelUsage(null), null)
  assert.deepEqual(normalizeModelUsage({ data: { totalUsage: { totalTokensUsage: 0, totalModelCallCount: 0 } } }), { tokens: 0, calls: 0, models: [] })
  assert.equal(normalizeToolUsage({ data: { totalUsage: {} } }), null)
  assert.deepEqual(normalizeToolUsage({ data: { totalUsage: { totalNetworkSearchCount: 3 } } }), { searches: 3, reads: null, zreads: null, searchMcp: null })
})
