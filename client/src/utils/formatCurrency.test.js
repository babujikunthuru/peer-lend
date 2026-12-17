import assert from 'node:assert/strict'
import test from 'node:test'
import formatINR from './formatCurrency.js'

test('formats whole rupee amounts with Indian digit grouping', () => {
  assert.equal(formatINR(480000), '₹4,80,000')
})

test('preserves paise for fractional rupee amounts', () => {
  assert.equal(formatINR(480000.5), '₹4,80,000.5')
})
