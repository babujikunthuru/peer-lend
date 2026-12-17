import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import { getApiErrorMessage, kycApi, loanApi } from '../services/api.js'
import { validateLoanApplicationSignature } from '../utils/loanApplicationSignature.js'
import './LoanApplicationPage.css'

const categories = [
  ['EDUCATION', 'Education'],
  ['MEDICAL', 'Medical'],
  ['BUSINESS', 'Business'],
  ['HOME_IMPROVEMENT', 'Home improvement'],
  ['PERSONAL', 'Personal'],
  ['OTHER', 'Other'],
]

function monthlyPayment(amount, rate, months) {
  if (!amount || !months) return 0
  const monthlyRate = rate / 1200
  if (!monthlyRate) return amount / months
  const factor = (1 + monthlyRate) ** months
  return amount * monthlyRate * factor / (factor - 1)
}

function currency(value) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value) || 0)
}

function LoanApplicationPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [kyc, setKyc] = useState(null)
  const [settings, setSettings] = useState(null)
  const [draftId, setDraftId] = useState('')
  const [step, setStep] = useState(1)
  const [values, setValues] = useState({
    amount: '',
    purposeCategory: '',
    purpose: '',
    description: '',
    duration: '12',
    preferredInterestRate: '',
  })
  const [supportDocument, setSupportDocument] = useState(null)
  const [supportFile, setSupportFile] = useState(null)
  const [typedName, setTypedName] = useState('')
  const [esignConsent, setEsignConsent] = useState(false)
  const [signatureError, setSignatureError] = useState('')
  const [consentError, setConsentError] = useState('')
  const [scheduleBaseDate] = useState(() => new Date())
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([kycApi.getMine(), kycApi.getSettings(), loanApi.getMine()])
      .then(([kycResult, settingsResult, loansResult]) => {
        if (!active) return
        const application = kycResult.data.data.application
        setKyc(application)
        setSupportDocument(application.documents?.find((document) => document.type === 'LOAN_SUPPORT') || null)
        setSettings(settingsResult.data.data)
        const draft = loansResult.data.data.loans.find((item) => ['DRAFT', 'MORE_INFO_REQUIRED'].includes(item.status))
        if (draft) {
          setDraftId(draft._id)
          setValues({
            amount: draft.amount || '',
            purposeCategory: draft.purposeCategory || '',
            purpose: draft.purpose || '',
            description: draft.description || '',
            duration: String(draft.duration || 12),
            preferredInterestRate: draft.preferredInterestRate ?? '',
          })
          setNotice(draft.rejectionReason || '')
          setStep(1)
        }
        setSupportDocument(application.documents?.find((document) => document.type === 'LOAN_SUPPORT') || null)
      })
      .catch((requestError) => setError(getApiErrorMessage(requestError, 'Could not load your verified profile or loan settings.')))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const amount = Number(values.amount) || 0
  const duration = Number(values.duration) || 0
  const rate = Number(values.preferredInterestRate) || 0
  const payment = monthlyPayment(amount, rate, duration)
  const income = Number(kyc?.employment?.monthlyIncome || 0) + Number(kyc?.employment?.otherMonthlyIncome || 0)
  const obligations = Number(kyc?.employment?.monthlyObligations || 0)
  const maxDti = settings?.maximumDebtToIncomePercent || 40
  const maximumEligibleAmount = useMemo(() => {
    if (!duration || income <= 0) return 0
    const availableEmi = Math.max(0, income * maxDti / 100 - obligations)
    const monthlyRate = rate / 1200
    return monthlyRate === 0
      ? availableEmi * duration
      : availableEmi * (1 - (1 + monthlyRate) ** -duration) / monthlyRate
  }, [duration, income, maxDti, obligations, rate])
  const totalRepayable = payment * duration
  const totalInterest = Math.max(0, totalRepayable - amount)
  const schedule = useMemo(() => {
    const rows = []
    let balance = amount
    const installment = monthlyPayment(amount, rate, duration)
    for (let month = 1; month <= Math.min(duration, 12); month += 1) {
      const interest = balance * rate / 1200
      const principal = Math.min(balance, installment - interest)
      balance = Math.max(0, balance - principal)
      const dueDate = new Date(scheduleBaseDate)
      dueDate.setMonth(dueDate.getMonth() + month)
      rows.push({ month, dueDate, installment, principal, interest, balance })
    }
    return rows
  }, [amount, rate, duration, scheduleBaseDate])

  const supportRequired = ['MEDICAL', 'BUSINESS'].includes(values.purposeCategory)
  const kycSubmitted = ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(kyc?.status)

  function update(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setError('')
    setNotice('')
  }

  function validateDetails() {
    if (!Number.isFinite(amount) || amount < (settings?.minimumLoanAmount || 100) || amount > (settings?.maximumLoanAmount || 100000)) {
      return `Request an amount between ${settings?.minimumLoanAmount || 100} and ${settings?.maximumLoanAmount || 100000}.`
    }
    if (!values.purposeCategory || values.purpose.trim().length < 2 || values.description.trim().length < 20) {
      return 'Choose a purpose and provide a description of at least 20 characters.'
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 60) return 'Choose a loan term from 1 to 60 months.'
    if (!Number.isFinite(rate) || rate < settings.minimumInterestRate || rate > settings.maximumInterestRate) {
      return `Choose a preferred annual interest rate from ${settings.minimumInterestRate}% to ${settings.maximumInterestRate}%.`
    }
    if (payment > Math.max(0, income * maxDti / 100 - obligations)) {
      return `This monthly payment exceeds your ${maxDti}% income-based limit. At this term and rate, the maximum eligible amount is ${Math.floor(maximumEligibleAmount)}.`
    }
    return ''
  }

  async function saveDraft() {
    const { data } = await loanApi.saveDraft({
      ...values,
      amount: amount || '',
      duration: duration || '',
    }, draftId)
    const loan = data.data.loan
    setDraftId(loan._id)
    setNotice(`Draft saved as ${loan.applicationNumber}.`)
    return loan
  }

  async function refreshKycIfRequired(requestError) {
    if (requestError.response?.data?.code !== 'KYC_REQUIRED') return false
    try {
      const { data } = await kycApi.getMine()
      setKyc(data.data.application)
      setError('Your KYC application is no longer submitted. Submit it again before continuing with this loan.')
    } catch (refreshError) {
      setError(getApiErrorMessage(refreshError, 'Your KYC status could not be refreshed. Please reload and try again.'))
    }
    return true
  }

  async function saveAndExit() {
    setBusy(true)
    setError('')
    try {
      await saveDraft()
      navigate('/borrower/dashboard')
    } catch (requestError) {
      if (!await refreshKycIfRequired(requestError)) {
        setError(getApiErrorMessage(requestError, 'Could not save your loan application draft.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function continueFromDetails() {
    const validationMessage = validateDetails()
    if (validationMessage) {
      setError(validationMessage)
      return
    }
    setBusy(true)
    setError('')
    try {
      await saveDraft()
      setStep(2)
    } catch (requestError) {
      if (!await refreshKycIfRequired(requestError)) {
        setError(getApiErrorMessage(requestError, 'Could not save your application details.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function uploadSupport(file) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const { data } = await kycApi.uploadDocument('LOAN_SUPPORT', file)
      setSupportDocument(data.data.document)
      setSupportFile(file)
      setNotice('Supporting document uploaded securely.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Upload a JPG, PNG, or PDF file up to 5 MB.'))
    } finally {
      setBusy(false)
    }
  }

  async function submitApplication() {
    setError('')
    const validationMessage = validateDetails()
    if (validationMessage) {
      setError(validationMessage)
      setStep(1)
      return
    }
    if (supportRequired && !supportDocument) {
      setError('Upload a supporting document for medical or business loan applications.')
      setStep(2)
      return
    }
    const signatureValidation = validateLoanApplicationSignature({
      typedName,
      accountName: user.name,
      consentAccepted: esignConsent,
    })
    setSignatureError(signatureValidation.signatureError)
    setConsentError(signatureValidation.consentError)
    if (signatureValidation.signatureError || signatureValidation.consentError) {
      return
    }
    setBusy(true)
    try {
      const draft = draftId ? { _id: draftId } : await saveDraft()
      const { data } = await loanApi.submitDraft(draft._id, {
        ...values,
        esignConsent,
        typedName,
      })
      setNotice(`Application ${data.data.loan.applicationNumber} submitted for review.`)
      window.setTimeout(() => navigate('/my-loans'), 900)
    } catch (requestError) {
      const fieldErrors = requestError.response?.data?.errors
      if (fieldErrors?.typedName || fieldErrors?.esignConsent) {
        setSignatureError(fieldErrors.typedName || '')
        setConsentError(fieldErrors.esignConsent || '')
      } else if (!await refreshKycIfRequired(requestError)) {
        setError(getApiErrorMessage(requestError, 'Could not submit your loan application.'))
      }
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <main className="loan-wizard-loading">Loading your KYC profile…</main>

  return (
    <main className="loan-app-page loan-wizard-page">
      <header className="dashboard-nav">
        <Logo home />
        <nav className="loan-nav-links" aria-label="Account navigation">
          <Link to="/borrower/dashboard">Dashboard</Link>
          <Link to="/my-loans">My loans</Link>
          <NotificationBell />
        </nav>
      </header>
      <div className="loan-page-shell">
        <Link className="loan-back-link" to="/borrower/dashboard">← Back to dashboard</Link>
        <div className="loan-page-heading">
          <p className="section-eyebrow">Borrower application</p>
          <h1>Apply for a loan</h1>
          <p>Loan requests use your submitted KYC profile, receive lender review, and require verified KYC before administrator approval.</p>
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {!kycSubmitted ? (
          <section className="loan-wizard-card">
            <h2>Submit your KYC first</h2>
            <p>Complete and submit your KYC application before you can apply for a loan. Current status: <strong>{kyc?.status || 'NOT STARTED'}</strong></p>
            <Link className="button button-primary" to="/borrower/onboarding">Complete KYC</Link>
          </section>
        ) : (
          <section className="loan-wizard-card">
            <div className="loan-wizard-progress">
              <span>Step {step} of 3</span>
              <strong>{['Loan details', 'Supporting documents', 'Review & e-sign'][step - 1]}</strong>
            </div>
            <div className="loan-wizard-track"><span style={{ width: `${(step / 3) * 100}%` }} /></div>
            {step === 1 && (
              <div className="loan-wizard-content">
                <div className="loan-wizard-fields">
                  <label className="auth-field"><span>Loan amount</span><input name="amount" type="number" min={settings.minimumLoanAmount} max={settings.maximumLoanAmount} step="0.01" value={values.amount} onChange={update} placeholder={`${settings.minimumLoanAmount}–${settings.maximumLoanAmount}`} /></label>
                  <label className="auth-field"><span>Purpose</span><select name="purposeCategory" value={values.purposeCategory} onChange={update}><option value="">Choose purpose</option>{categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
                  <label className="auth-field"><span>Purpose title</span><input name="purpose" maxLength={100} value={values.purpose} onChange={update} placeholder="e.g. Nursing course tuition" /></label>
                  <label className="auth-field"><span>Tenure (months)</span><select name="duration" value={values.duration} onChange={update}>{[3, 6, 9, 12, 18, 24, 36, 48, 60].map((months) => <option value={months} key={months}>{months} months</option>)}</select></label>
                  <label className="auth-field"><span>Preferred annual interest rate (%)</span><input name="preferredInterestRate" type="number" min={settings.minimumInterestRate} max={settings.maximumInterestRate} step="0.01" value={values.preferredInterestRate} onChange={update} placeholder={`${settings.minimumInterestRate}–${settings.maximumInterestRate}`} /></label>
                  <label className="auth-field loan-wizard-wide"><span>Describe how the loan will be used</span><textarea name="description" rows="4" minLength="20" maxLength="2000" value={values.description} onChange={update} placeholder="Explain the expense, timing, and how you plan to repay." /></label>
                </div>
                <div className="loan-calculator-card">
                  <div><span>Estimated monthly EMI</span><strong>{currency(payment)}</strong></div>
                  <div><span>Total interest</span><strong>{currency(totalInterest)}</strong></div>
                  <div><span>Total repayable</span><strong>{currency(totalRepayable)}</strong></div>
                </div>
                <p className={`loan-eligibility-note${amount > maximumEligibleAmount ? ' is-warning' : ''}`}>
                  {income > 0
                    ? `Eligibility uses verified income and obligations with an EMI limit of ${maxDti}% of income. Estimated maximum for this term: ${currency(maximumEligibleAmount)}.`
                    : 'Verified income data is required for eligibility calculations.'}
                </p>
                <details className="loan-schedule-preview">
                  <summary>View monthly repayment schedule preview (first 12 months)</summary>
                  <div className="loan-schedule-scroll"><table><thead><tr><th>Month</th><th>Due</th><th>EMI</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead><tbody>
                    {schedule.map((row) => <tr key={row.month}><td>{row.month}</td><td>{row.dueDate.toLocaleDateString()}</td><td>{currency(row.installment)}</td><td>{currency(row.principal)}</td><td>{currency(row.interest)}</td><td>{currency(row.balance)}</td></tr>)}
                    {!schedule.length && <tr><td colSpan="6">Enter an amount and term to preview the schedule.</td></tr>}
                  </tbody></table></div>
                </details>
              </div>
            )}
            {step === 2 && (
              <div className="loan-wizard-content">
                <h2>Supporting documents</h2>
                <p>Medical and business applications require a document that supports the stated purpose. Other purposes may add one if available.</p>
                <label className="loan-support-upload">
                  <strong>{supportDocument ? 'Supporting document uploaded' : 'Choose a supporting document'}</strong>
                  <span>{supportFile?.name || 'JPG, PNG, or PDF · maximum 5 MB'}</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" disabled={busy} onChange={(event) => uploadSupport(event.target.files?.[0])} />
                </label>
                {supportRequired && !supportDocument && <p className="loan-eligibility-note is-warning">Required for this loan purpose.</p>}
                <p className="loan-data-note">The server calculates the risk score and grade from your verified income, obligations, employment and repayment history when you submit.</p>
              </div>
            )}
            {step === 3 && (
              <div className="loan-wizard-content">
                <h2>Review and electronic signature</h2>
                <dl className="loan-review-list">
                  <div><dt>Application number</dt><dd>{draftId ? 'Assigned to saved draft' : 'Assigned when saved'}</dd></div>
                  <div><dt>Requested</dt><dd>{currency(amount)}</dd></div>
                  <div><dt>Purpose</dt><dd>{categories.find(([key]) => key === values.purposeCategory)?.[1] || '—'} · {values.purpose || '—'}</dd></div>
                  <div><dt>Term / preferred rate</dt><dd>{duration} months · {rate}% APR</dd></div>
                  <div><dt>Estimated EMI / total interest</dt><dd>{currency(payment)} / {currency(totalInterest)}</dd></div>
                  <div><dt>Repayment account</dt><dd>{kyc?.bank?.accountNumberMasked || 'Verified account on file'}</dd></div>
                  <div><dt>Risk assessment</dt><dd>Calculated by the server on submission</dd></div>
                </dl>
                <label className="auth-field loan-esign-name">
                  <span>Type your full account name as electronic signature: <strong>{user.name}</strong></span>
                  <input
                    value={typedName}
                    onChange={(event) => {
                      setTypedName(event.target.value)
                      setSignatureError('')
                      setError('')
                    }}
                    autoComplete="name"
                    placeholder={user.name}
                    aria-invalid={Boolean(signatureError)}
                    aria-describedby={signatureError ? 'loan-signature-error' : undefined}
                  />
                  {signatureError && <span className="loan-esign-field-error" id="loan-signature-error" role="alert">{signatureError}</span>}
                </label>
                <label className="loan-esign-check">
                  <input
                    type="checkbox"
                    checked={esignConsent}
                    onChange={(event) => {
                      setEsignConsent(event.currentTarget.checked)
                      setConsentError('')
                      setError('')
                    }}
                    aria-invalid={Boolean(consentError)}
                    aria-describedby={consentError ? 'loan-consent-error' : undefined}
                  />
                  <span>I authorize PeerLend to submit this application for admin review and confirm the details are accurate.</span>
                </label>
                {consentError && <p className="loan-esign-field-error loan-consent-error" id="loan-consent-error" role="alert">{consentError}</p>}
              </div>
            )}
            <div className="loan-wizard-actions">
              <button type="button" className="button button-outline" disabled={step === 1 || busy} onClick={() => setStep((current) => Math.max(1, current - 1))}>Back</button>
              <button type="button" className="button button-outline loan-wizard-save" disabled={busy} onClick={saveAndExit}>{busy ? 'Saving…' : 'Save & continue later'}</button>
              {step < 3
                ? <button type="button" className="button button-primary" disabled={busy} onClick={step === 1 ? continueFromDetails : () => setStep(3)}>{busy ? 'Saving…' : 'Continue'} →</button>
                : <button type="button" className="button button-primary" disabled={busy} onClick={submitApplication}>{busy ? 'Submitting…' : 'Submit application'} →</button>}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default LoanApplicationPage
