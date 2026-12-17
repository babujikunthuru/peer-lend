import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldResetKycStatusAfterDocumentUpload } from './kycDocumentStatus.js'

test('loan support uploads do not change KYC status', () => {
  for (const status of ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'RESUBMISSION_REQUIRED', 'REJECTED']) {
    assert.equal(shouldResetKycStatusAfterDocumentUpload('LOAN_SUPPORT', status), false)
  }
})

test('editable KYC document uploads reset rejected KYC to draft', () => {
  assert.equal(shouldResetKycStatusAfterDocumentUpload('PAN_CARD', 'REJECTED'), true)
  assert.equal(shouldResetKycStatusAfterDocumentUpload('ADDRESS_PROOF', 'DRAFT'), true)
})

test('KYC document uploads do not reset verified or correction-required applications', () => {
  assert.equal(shouldResetKycStatusAfterDocumentUpload('PAN_CARD', 'VERIFIED'), false)
  assert.equal(shouldResetKycStatusAfterDocumentUpload('PAN_CARD', 'RESUBMISSION_REQUIRED'), false)
})
