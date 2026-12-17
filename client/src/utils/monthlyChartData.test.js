import test from 'node:test'
import assert from 'node:assert/strict'
import createMonthlySeries from './monthlyChartData.js'

test('creates a fixed monthly series across year boundaries and fills missing months with zero', () => {
  const series = createMonthlySeries([
    { _id: { year: 2025, month: 12 }, amount: 12.5 },
    { _id: { year: 2026, month: 1 }, amount: 4 },
  ], 3, new Date(2026, 0, 15))

  assert.deepEqual(series.map(({ key, value }) => [key, value]), [
    ['2025-11', 0],
    ['2025-12', 12.5],
    ['2026-1', 4],
  ])
})

test('returns no points for an invalid count and ignores malformed API rows', () => {
  assert.deepEqual(createMonthlySeries([], 0), [])
  const series = createMonthlySeries([
    { _id: { year: 2026, month: 13 }, amount: 10 },
    { _id: { year: 2026, month: 2 }, amount: 'invalid' },
  ], 1, new Date(2026, 1, 15))

  assert.deepEqual(series.map(({ value }) => value), [0])
})
