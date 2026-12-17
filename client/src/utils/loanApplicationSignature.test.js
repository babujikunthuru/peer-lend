import assert from 'node:assert/strict'
import test from 'node:test'
import { validateLoanApplicationSignature } from './loanApplicationSignature.js'

test('reports missing signature and declaration acceptance separately', () => {
  assert.deepEqual(
    validateLoanApplicationSignature({
      typedName: '',
      accountName: 'Samantha Lee',
      consentAccepted: false,
    }),
    {
      signatureError: 'Type your full account name as your electronic signature.',
      consentError: 'Accept the electronic signature declaration before submitting.',
    },
  )
})

test('rejects a signature that does not match the authenticated account name', () => {
  const validation = validateLoanApplicationSignature({
    typedName: 'Samantha L.',
    accountName: 'Samantha Lee',
    consentAccepted: true,
  })

  assert.match(validation.signatureError, /Samantha Lee/)
  assert.equal(validation.consentError, '')
})

test('accepts the account name with case and spacing differences only', () => {
  assert.deepEqual(
    validateLoanApplicationSignature({
      typedName: '  SAMANTHA   Lee ',
      accountName: 'Samantha Lee',
      consentAccepted: true,
    }),
    { signatureError: '', consentError: '' },
  )
})

test('requires declaration acceptance even when the account name matches', () => {
  const validation = validateLoanApplicationSignature({
    typedName: 'Samantha Lee',
    accountName: 'Samantha Lee',
    consentAccepted: false,
  })

  assert.equal(validation.signatureError, '')
  assert.equal(validation.consentError, 'Accept the electronic signature declaration before submitting.')
})
