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
  ['EDUCATION', 'విద్య'],
  ['MEDICAL', 'వైద్యం'],
  ['BUSINESS', 'వ్యాపారం'],
  ['HOME_IMPROVEMENT', 'ఇంటి మెరుగుదల'],
  ['PERSONAL', 'వ్యక్తిగత అవసరాలు'],
  ['OTHER', 'ఇతర'],
]

const loanStatuses = {
  DRAFT: 'ముసాయిదా',
  SUBMITTED: 'సమర్పించబడింది',
  PENDING: 'పెండింగ్‌లో ఉంది',
  UNDER_REVIEW: 'సమీక్షలో ఉంది',
  VERIFIED: 'ధృవీకరించబడింది',
  APPROVED: 'ఆమోదించబడింది',
  MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
  REJECTED: 'తిరస్కరించబడింది',
}

function localizeSignatureError(message, accountName) {
  if (message === 'Type your full account name as your electronic signature.') {
    return 'ఎలక్ట్రానిక్ సంతకంగా మీ పూర్తి ఖాతా పేరును టైప్ చేయండి.'
  }
  if (message === 'Your account name could not be verified. Reload the page and try again.') {
    return 'మీ ఖాతా పేరును ధృవీకరించలేకపోయాం. పేజీని మళ్లీ లోడ్ చేసి ప్రయత్నించండి.'
  }
  if (message.startsWith('Type your full account name as registered:')) {
    return `నమోదైన మీ పూర్తి ఖాతా పేరును టైప్ చేయండి: ${String(accountName).trim()}.`
  }
  if (message === 'Accept the electronic signature declaration before submitting.') {
    return 'సమర్పించే ముందు ఎలక్ట్రానిక్ సంతక ప్రకటనకు సమ్మతించండి.'
  }
  return message
}

function monthlyPayment(amount, rate, months) {
  if (!amount || !months) return 0
  const monthlyRate = rate / 1200
  if (!monthlyRate) return amount / months
  const factor = (1 + monthlyRate) ** months
  return amount * monthlyRate * factor / (factor - 1)
}

function currency(value) {
  return new Intl.NumberFormat('te-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0)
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
      .catch((requestError) => setError(getApiErrorMessage(requestError, 'మీ ధృవీకరించిన ప్రొఫైల్ లేదా రుణ సెట్టింగ్‌లను లోడ్ చేయలేకపోయాం.')))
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
      return `${settings?.minimumLoanAmount || 100} నుంచి ${settings?.maximumLoanAmount || 100000} మధ్య మొత్తాన్ని కోరండి.`
    }
    if (!values.purposeCategory || values.purpose.trim().length < 2 || values.description.trim().length < 20) {
      return 'ఉద్దేశ్యాన్ని ఎంచుకుని, కనీసం 20 అక్షరాల వివరణ ఇవ్వండి.'
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 60) return '1 నుంచి 60 నెలల మధ్య రుణ కాలాన్ని ఎంచుకోండి.'
    if (!Number.isFinite(rate) || rate < settings.minimumInterestRate || rate > settings.maximumInterestRate) {
      return `${settings.minimumInterestRate}% నుంచి ${settings.maximumInterestRate}% మధ్య వార్షిక వడ్డీ రేటును ఎంచుకోండి.`
    }
    if (payment > Math.max(0, income * maxDti / 100 - obligations)) {
      return `ఈ నెలవారీ చెల్లింపు మీ ఆదాయంలో ${maxDti}% పరిమితిని మించుతోంది. ఈ కాలవ్యవధి, వడ్డీ రేటుతో అర్హమైన గరిష్ఠ మొత్తం ${Math.floor(maximumEligibleAmount)}.`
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
    setNotice(`ముసాయిదా ${loan.applicationNumber}గా సేవ్ చేయబడింది.`)
    return loan
  }

  async function refreshKycIfRequired(requestError) {
    if (requestError.response?.data?.code !== 'KYC_REQUIRED') return false
    try {
      const { data } = await kycApi.getMine()
      setKyc(data.data.application)
      setError('మీ KYC దరఖాస్తు సమర్పించిన స్థితిలో లేదు. ఈ రుణ దరఖాస్తును కొనసాగించే ముందు KYCని మళ్లీ సమర్పించండి.')
    } catch (refreshError) {
      setError(getApiErrorMessage(refreshError, 'మీ KYC స్థితిని తాజా చేయలేకపోయాం. పేజీని మళ్లీ లోడ్ చేసి ప్రయత్నించండి.'))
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
        setError(getApiErrorMessage(requestError, 'మీ రుణ దరఖాస్తు ముసాయిదాను సేవ్ చేయలేకపోయాం.'))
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
        setError(getApiErrorMessage(requestError, 'మీ దరఖాస్తు వివరాలను సేవ్ చేయలేకపోయాం.'))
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
      setNotice('సహాయక పత్రం సురక్షితంగా అప్‌లోడ్ చేయబడింది.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, '5 MB వరకు ఉన్న JPG, PNG లేదా PDF ఫైల్‌ను అప్‌లోడ్ చేయండి.'))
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
      setError('వైద్య లేదా వ్యాపార రుణ దరఖాస్తులకు సహాయక పత్రాన్ని అప్‌లోడ్ చేయండి.')
      setStep(2)
      return
    }
    const signatureValidation = validateLoanApplicationSignature({
      typedName,
      accountName: user.name,
      consentAccepted: esignConsent,
    })
    setSignatureError(localizeSignatureError(signatureValidation.signatureError, user.name))
    setConsentError(localizeSignatureError(signatureValidation.consentError, user.name))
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
      setNotice(`దరఖాస్తు ${data.data.loan.applicationNumber} సమీక్ష కోసం సమర్పించబడింది.`)
      window.setTimeout(() => navigate('/my-loans'), 900)
    } catch (requestError) {
      const fieldErrors = requestError.response?.data?.errors
      if (fieldErrors?.typedName || fieldErrors?.esignConsent) {
        setSignatureError(localizeSignatureError(fieldErrors.typedName || '', user.name))
        setConsentError(localizeSignatureError(fieldErrors.esignConsent || '', user.name))
      } else if (!await refreshKycIfRequired(requestError)) {
        setError(getApiErrorMessage(requestError, 'మీ రుణ దరఖాస్తును సమర్పించలేకపోయాం.'))
      }
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <main className="loan-wizard-loading">మీ KYC ప్రొఫైల్ లోడ్ అవుతోంది…</main>

  return (
    <main className="loan-app-page loan-wizard-page">
      <header className="dashboard-nav">
        <Logo home />
        <nav className="loan-nav-links" aria-label="ఖాతా నావిగేషన్">
          <Link to="/borrower/dashboard">డాష్‌బోర్డ్</Link>
          <Link to="/my-loans">నా రుణాలు</Link>
          <NotificationBell />
        </nav>
      </header>
      <div className="loan-page-shell">
        <Link className="loan-back-link" to="/borrower/dashboard">← డాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి</Link>
        <div className="loan-page-heading">
          <p className="section-eyebrow">రుణగ్రహీత దరఖాస్తు</p>
          <h1>రుణం కోసం దరఖాస్తు చేయండి</h1>
          <p>రుణ అభ్యర్థనకు మీరు సమర్పించిన KYC ప్రొఫైల్ ఉపయోగించబడుతుంది, రుణదాత సమీక్షిస్తారు, నిర్వాహకుడి ఆమోదానికి KYC ధృవీకరణ అవసరం.</p>
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {!kycSubmitted ? (
          <section className="loan-wizard-card">
            <h2>ముందుగా మీ KYC సమర్పించండి</h2>
            <p>రుణానికి దరఖాస్తు చేసే ముందు KYC దరఖాస్తును పూర్తి చేసి సమర్పించండి. ప్రస్తుత స్థితి: <strong>{loanStatuses[kyc?.status] || 'ప్రారంభించలేదు'}</strong></p>
            <Link className="button button-primary" to="/borrower/onboarding">KYC పూర్తి చేయండి</Link>
          </section>
        ) : (
          <section className="loan-wizard-card">
            <div className="loan-wizard-progress">
              <span>దశ {step} / 3</span>
              <strong>{['రుణ వివరాలు', 'సహాయక పత్రాలు', 'సమీక్ష & ఇ-సంతకం'][step - 1]}</strong>
            </div>
            <div className="loan-wizard-track"><span style={{ width: `${(step / 3) * 100}%` }} /></div>
            {step === 1 && (
              <div className="loan-wizard-content">
                <div className="loan-wizard-fields">
                  <label className="auth-field"><span>రుణ మొత్తం</span><input name="amount" type="number" min={settings.minimumLoanAmount} max={settings.maximumLoanAmount} step="0.01" value={values.amount} onChange={update} placeholder={`${settings.minimumLoanAmount}–${settings.maximumLoanAmount}`} /></label>
                  <label className="auth-field"><span>ఉద్దేశ్యం</span><select name="purposeCategory" value={values.purposeCategory} onChange={update}><option value="">ఉద్దేశ్యాన్ని ఎంచుకోండి</option>{categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
                  <label className="auth-field"><span>ఉద్దేశ్య శీర్షిక</span><input name="purpose" maxLength={100} value={values.purpose} onChange={update} placeholder="ఉదా: నర్సింగ్ కోర్సు ఫీజు" /></label>
                  <label className="auth-field"><span>కాలవ్యవధి (నెలలు)</span><select name="duration" value={values.duration} onChange={update}>{[3, 6, 9, 12, 18, 24, 36, 48, 60].map((months) => <option value={months} key={months}>{months} నెలలు</option>)}</select></label>
                  <label className="auth-field"><span>కోరుకున్న వార్షిక వడ్డీ రేటు (%)</span><input name="preferredInterestRate" type="number" min={settings.minimumInterestRate} max={settings.maximumInterestRate} step="0.01" value={values.preferredInterestRate} onChange={update} placeholder={`${settings.minimumInterestRate}–${settings.maximumInterestRate}`} /></label>
                  <label className="auth-field loan-wizard-wide"><span>రుణాన్ని ఎలా ఉపయోగిస్తారో వివరించండి</span><textarea name="description" rows="4" minLength="20" maxLength="2000" value={values.description} onChange={update} placeholder="ఖర్చు, సమయం, తిరిగి చెల్లించే విధానాన్ని వివరించండి." /></label>
                </div>
                <div className="loan-calculator-card">
                  <div><span>అంచనా నెలవారీ EMI</span><strong>{currency(payment)}</strong></div>
                  <div><span>మొత్తం వడ్డీ</span><strong>{currency(totalInterest)}</strong></div>
                  <div><span>మొత్తం తిరిగి చెల్లించాల్సినది</span><strong>{currency(totalRepayable)}</strong></div>
                </div>
                <p className={`loan-eligibility-note${amount > maximumEligibleAmount ? ' is-warning' : ''}`}>
                  {income > 0
                    ? `ధృవీకరించిన ఆదాయం, బాధ్యతల ఆధారంగా అర్హత లెక్కిస్తాం; EMI పరిమితి ఆదాయంలో ${maxDti}%. ఈ కాలానికి అంచనా గరిష్ఠ మొత్తం: ${currency(maximumEligibleAmount)}.`
                    : 'అర్హత లెక్కించడానికి ధృవీకరించిన ఆదాయ వివరాలు అవసరం.'}
                </p>
                <details className="loan-schedule-preview">
                  <summary>నెలవారీ తిరిగి చెల్లింపు షెడ్యూల్ ప్రివ్యూ చూడండి (మొదటి 12 నెలలు)</summary>
                  <div className="loan-schedule-scroll"><table><thead><tr><th>నెల</th><th>గడువు</th><th>EMI</th><th>అసలు</th><th>వడ్డీ</th><th>బాకీ</th></tr></thead><tbody>
                    {schedule.map((row) => <tr key={row.month}><td>{row.month}</td><td>{row.dueDate.toLocaleDateString('te-IN')}</td><td>{currency(row.installment)}</td><td>{currency(row.principal)}</td><td>{currency(row.interest)}</td><td>{currency(row.balance)}</td></tr>)}
                    {!schedule.length && <tr><td colSpan="6">షెడ్యూల్ ప్రివ్యూ చూడటానికి మొత్తం, కాలవ్యవధి నమోదు చేయండి.</td></tr>}
                  </tbody></table></div>
                </details>
              </div>
            )}
            {step === 2 && (
              <div className="loan-wizard-content">
                <h2>సహాయక పత్రాలు</h2>
                <p>వైద్య, వ్యాపార దరఖాస్తులకు పేర్కొన్న ఉద్దేశ్యానికి మద్దతిచ్చే పత్రం అవసరం. ఇతర ఉద్దేశ్యాలకు అందుబాటులో ఉంటే జతచేయవచ్చు.</p>
                <label className="loan-support-upload">
                  <strong>{supportDocument ? 'సహాయక పత్రం అప్‌లోడ్ చేయబడింది' : 'సహాయక పత్రాన్ని ఎంచుకోండి'}</strong>
                  <span>{supportFile?.name || 'JPG, PNG లేదా PDF · గరిష్ఠం 5 MB'}</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" disabled={busy} onChange={(event) => uploadSupport(event.target.files?.[0])} />
                </label>
                {supportRequired && !supportDocument && <p className="loan-eligibility-note is-warning">ఈ రుణ ఉద్దేశ్యానికి ఇది తప్పనిసరి.</p>}
                <p className="loan-data-note">మీరు సమర్పించినప్పుడు ధృవీకరించిన ఆదాయం, బాధ్యతలు, ఉద్యోగం, తిరిగి చెల్లింపు చరిత్ర ఆధారంగా సర్వర్ రిస్క్ స్కోరు, గ్రేడ్‌ను లెక్కిస్తుంది.</p>
              </div>
            )}
            {step === 3 && (
              <div className="loan-wizard-content">
                <h2>సమీక్ష మరియు ఎలక్ట్రానిక్ సంతకం</h2>
                <dl className="loan-review-list">
                  <div><dt>దరఖాస్తు సంఖ్య</dt><dd>{draftId ? 'సేవ్ చేసిన ముసాయిదాకు కేటాయించబడింది' : 'సేవ్ చేసినప్పుడు కేటాయించబడుతుంది'}</dd></div>
                  <div><dt>కోరిన మొత్తం</dt><dd>{currency(amount)}</dd></div>
                  <div><dt>ఉద్దేశ్యం</dt><dd>{categories.find(([key]) => key === values.purposeCategory)?.[1] || '—'} · {values.purpose || '—'}</dd></div>
                  <div><dt>కాలవ్యవధి / కోరిన రేటు</dt><dd>{duration} నెలలు · {rate}% APR</dd></div>
                  <div><dt>అంచనా EMI / మొత్తం వడ్డీ</dt><dd>{currency(payment)} / {currency(totalInterest)}</dd></div>
                  <div><dt>తిరిగి చెల్లింపు ఖాతా</dt><dd>{kyc?.bank?.accountNumberMasked || 'ధృవీకరించిన ఖాతా నమోదు చేయబడింది'}</dd></div>
                  <div><dt>రిస్క్ అంచనా</dt><dd>సమర్పించినప్పుడు సర్వర్ లెక్కిస్తుంది</dd></div>
                </dl>
                <label className="auth-field loan-esign-name">
                  <span>ఎలక్ట్రానిక్ సంతకంగా మీ పూర్తి ఖాతా పేరును టైప్ చేయండి: <strong>{user.name}</strong></span>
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
                  <span>ఈ దరఖాస్తును నిర్వాహక సమీక్షకు సమర్పించడానికి PeerLend‌కు అనుమతిస్తున్నాను; వివరాలు సరైనవని నిర్ధారిస్తున్నాను.</span>
                </label>
                {consentError && <p className="loan-esign-field-error loan-consent-error" id="loan-consent-error" role="alert">{consentError}</p>}
              </div>
            )}
            <div className="loan-wizard-actions">
              <button type="button" className="button button-outline" disabled={step === 1 || busy} onClick={() => setStep((current) => Math.max(1, current - 1))}>వెనుకకు</button>
              <button type="button" className="button button-outline loan-wizard-save" disabled={busy} onClick={saveAndExit}>{busy ? 'సేవ్ అవుతోంది…' : 'సేవ్ చేసి తర్వాత కొనసాగించండి'}</button>
              {step < 3
                ? <button type="button" className="button button-primary" disabled={busy} onClick={step === 1 ? continueFromDetails : () => setStep(3)}>{busy ? 'సేవ్ అవుతోంది…' : 'కొనసాగించండి'} →</button>
                : <button type="button" className="button button-primary" disabled={busy} onClick={submitApplication}>{busy ? 'సమర్పిస్తోంది…' : 'దరఖాస్తు సమర్పించండి'} →</button>}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default LoanApplicationPage
