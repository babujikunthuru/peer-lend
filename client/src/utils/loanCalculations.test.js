import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateMonthlyPayment } from './loanCalculations.js'

test('calculates monthly EMI using the standard annual-rate formula', () => {
  assert.equal(Math.round(calculateMonthlyPayment(100000, 12, 12)), 8885)
})

test('handles a zero rate and invalid inputs', () => {
  assert.equal(calculateMonthlyPayment(12000, 0, 12), 1000)
  assert.equal(calculateMonthlyPayment(12000, 12, 0), null)
})
