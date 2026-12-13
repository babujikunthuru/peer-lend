export async function verifyIdentityInSandbox({ pan, aadhaarLast4 }) {
  const panFormatValid = /^[A-Z]{5}\d{4}[A-Z]$/.test(pan)
  const aadhaarFormatValid = /^\d{4}$/.test(aadhaarLast4)
  return {
    mode: 'SANDBOX',
    pan: { passed: panFormatValid, provider: 'PeerLend mock verification' },
    aadhaar: { passed: aadhaarFormatValid, provider: 'PeerLend mock verification' },
  }
}
