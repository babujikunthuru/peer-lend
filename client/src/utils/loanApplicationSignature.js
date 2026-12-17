function normalizeAccountName(value) {
  return String(value ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function validateLoanApplicationSignature({ typedName, accountName, consentAccepted }) {
  const enteredName = String(typedName ?? '').trim()
  const normalizedAccountName = normalizeAccountName(accountName)
  let signatureError = ''

  if (!enteredName) {
    signatureError = 'Type your full account name as your electronic signature.'
  } else if (!normalizedAccountName) {
    signatureError = 'Your account name could not be verified. Reload the page and try again.'
  } else if (normalizeAccountName(enteredName) !== normalizedAccountName) {
    signatureError = `Type your full account name as registered: ${String(accountName).trim()}.`
  }

  return {
    signatureError,
    consentError: consentAccepted === true
      ? ''
      : 'Accept the electronic signature declaration before submitting.',
  }
}
