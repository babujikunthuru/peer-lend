import assert from 'node:assert/strict'
import test from 'node:test'
import translateApiMessage from './translateApiMessage.js'

test('translates exact server notices while retaining API identifiers', () => {
  assert.equal(translateApiMessage('Password changed successfully.'), 'పాస్‌వర్డ్ విజయవంతంగా మార్చబడింది.')
  assert.equal(translateApiMessage('LOAN_FUNDING_WINDOW_DAYS must be between 1 and 180.'), 'LOAN_FUNDING_WINDOW_DAYS విలువ 1 నుండి 180 మధ్య ఉండాలి.')
})

test('translates safe dynamic templates and preserves their supplied values', () => {
  assert.equal(
    translateApiMessage('Wait 37 seconds before requesting another code.'),
    'మరో కోడ్ కోరడానికి ముందు 37 సెకన్లు వేచి ఉండండి.',
  )
  assert.equal(
    translateApiMessage('Your KYC was rejected: Address proof is unclear.'),
    'మీ KYC తిరస్కరించబడింది: Address proof is unclear.',
  )
  assert.equal(
    translateApiMessage('KYC status updated to VERIFIED.'),
    'KYC స్థితి: ధృవీకరించబడింది.',
  )
})

test('translates generated Admin Overview activity labels and keeps free text intact', () => {
  assert.equal(translateApiMessage('Loan Under Review'), 'రుణం పరిశీలనలో ఉంది')
  assert.equal(translateApiMessage('KYC application resubmission required.'), 'KYC దరఖాస్తు మళ్లీ సమర్పించాలి.')
  assert.equal(translateApiMessage('Funding completed.'), 'నిధుల సమీకరణ పూర్తయింది.')
  assert.equal(translateApiMessage('User record updated.'), 'వినియోగదారు రికార్డు నవీకరించబడింది.')
  assert.equal(translateApiMessage('Document rejected.'), 'పత్రం తిరస్కరించబడింది.')
  assert.equal(translateApiMessage('Lender suspended.'), 'రుణదాత నిలిపివేయబడ్డారు.')
  assert.equal(translateApiMessage('Complaint marked in_review.'), 'ఫిర్యాదు స్థితి: పరిశీలనలో ఉంది.')
  assert.equal(translateApiMessage('KYC status updated to VERIFIED.'), 'KYC స్థితి: ధృవీకరించబడింది.')
  assert.equal(translateApiMessage('Arun Rao'), 'Arun Rao')
  assert.equal(translateApiMessage('Home renovation'), 'Home renovation')
  assert.equal(translateApiMessage('Please update the cancelled cheque.'), 'Please update the cancelled cheque.')
  assert.equal(translateApiMessage('65f2a63b9123456789abcdef'), '65f2a63b9123456789abcdef')
})

test('returns unknown messages and non-string values unchanged', () => {
  const original = 'Provider detail: SMS gateway returned code 502.'
  assert.equal(translateApiMessage(original), original)
  assert.equal(translateApiMessage(null), null)
})
