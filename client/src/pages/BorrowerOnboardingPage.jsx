import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, kycApi } from '../services/api.js'
import './BorrowerOnboardingPage.css'

const stepNames = ['Account verification', 'Personal details', 'Identity documents', 'Income & work', 'Bank details', 'References & consent', 'Review']
const documentTypes = [
  ['PAN_CARD', 'PAN card'],
  ['AADHAAR_FRONT', 'Aadhaar front'],
  ['AADHAAR_BACK', 'Aadhaar back'],
  ['ADDRESS_PROOF', 'Address proof'],
  ['SELFIE', 'Live selfie or photo'],
  ['SIGNATURE', 'Signature'],
  ['INCOME_PROOF', 'Income proof'],
  ['CANCELLED_CHEQUE', 'Cancelled cheque or passbook'],
]
const correctionSectionSteps = {
  IDENTITY: 3,
  ADDRESS: 2,
  INCOME: 4,
  BANK: 5,
  REFERENCES: 6,
}

function getCorrectionSteps(fixes = []) {
  return [...new Set(fixes.map((fix) => {
    if (fix.startsWith('DOC:')) return 3
    return correctionSectionSteps[fix.replace('SECTION:', '')]
  }).filter(Boolean))].sort((a, b) => a - b)
}

const emptyAddress = { line1: '', line2: '', city: '', state: '', pincode: '', country: 'India' }

function BorrowerOnboardingPage() {
  const { user, refreshUser } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isLender = location.pathname.startsWith('/lender')
  const workspaceHome = isLender ? '/lender' : '/borrower/dashboard'
  const accountLabel = isLender ? 'lender' : 'borrower'
  const [application, setApplication] = useState(null)
  const [documents, setDocuments] = useState([])
  const [contactVerification, setContactVerification] = useState({ emailVerified: false, phoneVerified: false })
  const [step, setStep] = useState(1)
  const [personal, setPersonal] = useState({
    dateOfBirth: '',
    gender: '',
    fatherOrSpouseName: '',
    maritalStatus: '',
    nationality: 'Indian',
    currentAddress: { ...emptyAddress },
    permanentAddress: { ...emptyAddress },
    permanentSameAsCurrent: false,
    yearsAtResidence: '',
  })
  const [pan, setPan] = useState('')
  const [aadhaar, setAadhaar] = useState('')
  const [employment, setEmployment] = useState({
    type: '', employerName: '', designation: '', experienceYears: '',
    monthlyIncome: '', otherMonthlyIncome: '0', monthlyObligations: '0', workAddress: '',
  })
  const [bank, setBank] = useState({
    accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '',
    ifsc: '', branchName: '',
  })
  const [references, setReferences] = useState([
    { name: '', relationship: '', phone: '' },
    { name: '', relationship: '', phone: '' },
  ])
  const [declarations, setDeclarations] = useState({
    informationAccurate: false, creditCheckConsent: false, termsAccepted: false, privacyAccepted: false,
  })
  const [otpCodes, setOtpCodes] = useState({ email: '', phone: '' })
  const [otpSent, setOtpSent] = useState({ email: false, phone: false })
  const [sendingOtp, setSendingOtp] = useState({ email: false, phone: false })
  const [otpCooldowns, setOtpCooldowns] = useState({ email: 0, phone: 0 })
  const [demoOtpMode, setDemoOtpMode] = useState(false)
  const [demoOtpCode, setDemoOtpCode] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState('')

  useEffect(() => {
    if (!otpCooldowns.email && !otpCooldowns.phone) return undefined
    const timer = window.setInterval(() => {
      setOtpCooldowns((current) => ({
        email: Math.max(0, current.email - 1),
        phone: Math.max(0, current.phone - 1),
      }))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [otpCooldowns.email, otpCooldowns.phone])
  const [ifscBusy, setIfscBusy] = useState(false)
  const [ifscMessage, setIfscMessage] = useState('')

  useEffect(() => {
    let active = true
    kycApi.getMine()
      .then(({ data }) => {
        if (!active) return
        const profile = data.data.application
        const verification = data.data.contactVerification
        const verified = verification.emailVerified && (verification.mobileVerified || verification.phoneVerified)
        setApplication(profile)
        setDocuments(profile.documents || [])
        setContactVerification({ ...verification, phoneVerified: verification.mobileVerified || verification.phoneVerified })
        setDemoOtpMode(Boolean(data.data.demoOtpMode))
        setDemoOtpCode(data.data.demoOtpCode || '')
        const correctionSteps = profile.status === 'RESUBMISSION_REQUIRED' ? getCorrectionSteps(profile.requiredFixes) : []
        setStep(correctionSteps.length ? correctionSteps[0] : verified ? Math.max(1, Math.min(7, profile.currentStep || 1)) : 1)
        setPersonal((current) => ({ ...current, ...profile.personal, dateOfBirth: profile.personal?.dateOfBirth?.slice(0, 10) || '' }))
        setEmployment((current) => ({ ...current, ...profile.employment, experienceYears: profile.employment?.experienceYears ?? '', monthlyIncome: profile.employment?.monthlyIncome ?? '', otherMonthlyIncome: profile.employment?.otherMonthlyIncome ?? 0, monthlyObligations: profile.employment?.monthlyObligations ?? 0 }))
        setBank((current) => ({ ...current, accountHolderName: profile.bank?.accountHolderName || '', bankName: profile.bank?.bankName || '', ifsc: profile.bank?.ifsc || '', branchName: profile.bank?.branchName || '' }))
        if (profile.references?.length === 2) setReferences(profile.references)
        setDeclarations((current) => ({ ...current, ...profile.declarations }))
        if (profile.status === 'SUBMITTED' || profile.status === 'UNDER_REVIEW' || profile.status === 'VERIFIED') {
          setNotice(`Your KYC status is ${profile.status.replaceAll('_', ' ').toLowerCase()}.`)
        }
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Could not load your saved KYC application.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  usePeerLendSocket({
    kycStatusChanged: (event) => {
      setApplication((current) => current ? { ...current, status: event.status, reviewReason: event.reason || '', requiredFixes: event.requiredFixes || [] } : current)
      setNotice(`Your KYC status changed to ${event.status.replaceAll('_', ' ').toLowerCase()}.`)
    },
  })

  const income = Number(employment.monthlyIncome || 0) + Number(employment.otherMonthlyIncome || 0)
  const debtRatio = useMemo(() => income > 0
    ? Math.round((Number(employment.monthlyObligations || 0) / income) * 10000) / 100
    : null, [income, employment.monthlyObligations])
  const documentsByType = useMemo(() => Object.fromEntries(documents.map((document) => [document.type, document])), [documents])
  const locked = ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(application?.status)
  const correctionMode = application?.status === 'RESUBMISSION_REQUIRED'
  const correctionFixes = application?.requiredFixes || []
  const correctionSteps = correctionMode ? getCorrectionSteps(correctionFixes) : []
  const correctionDocumentTypes = correctionFixes
    .filter((fix) => fix.startsWith('DOC:'))
    .map((fix) => fix.slice(4))

  function updateNested(setter, section, field, value) {
    setter((current) => ({ ...current, [section]: { ...current[section], [field]: value } }))
  }

  async function sendOtp(channel) {
    setError('')
    setNotice('')
    setSendingOtp((current) => ({ ...current, [channel]: true }))
    try {
      const { data } = await kycApi.sendOtp(channel)
      setOtpSent((current) => ({ ...current, [channel]: true }))
      setOtpCooldowns((current) => ({ ...current, [channel]: data.demoMode ? 0 : 60 }))
      setNotice(data.message)
    } catch (requestError) {
      const message = getApiErrorMessage(requestError, 'Could not send the verification code.')
      const cooldown = message.match(/Wait (\d+) seconds/)
      if (cooldown) {
        setOtpSent((current) => ({ ...current, [channel]: true }))
        setOtpCooldowns((current) => ({ ...current, [channel]: Number(cooldown[1]) }))
      }
      setError(message)
    } finally {
      setSendingOtp((current) => ({ ...current, [channel]: false }))
    }
  }

  async function verifyOtp(channel) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await kycApi.verifyOtp(channel, otpCodes[channel])
      setContactVerification((current) => ({
        ...current,
        [`${channel}Verified`]: true,
        ...(channel === 'phone' ? { mobileVerified: true } : {}),
      }))
      const verifiedNow = channel === 'email'
        ? contactVerification.phoneVerified
        : contactVerification.emailVerified
      if (verifiedNow) await refreshUser()
      setNotice(data.message)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'The verification code could not be checked.'))
    } finally {
      setBusy(false)
    }
  }

  async function saveStep(stepKey, values) {
    const { data } = await kycApi.saveStep(stepKey, values)
    setApplication(data.data.application)
    setDocuments(data.data.application.documents || documents)
  }

  async function saveStepNumber(stepNumber) {
    if (stepNumber === 2) await saveStep('personal', personal)
    if (stepNumber === 3) await saveStep('identity', { pan, aadhaar })
    if (stepNumber === 4) await saveStep('employment', employment)
    if (stepNumber === 5) await saveStep('bank', bank)
    if (stepNumber === 6) {
      await saveStep('references', { references })
      await saveStep('declarations', declarations)
    }
  }

  async function saveCurrentStep() {
    await saveStepNumber(step)
  }

  async function continueStep() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (step === 1 && (!contactVerification.emailVerified || !contactVerification.phoneVerified)) {
        throw new Error('Verify both your email address and mobile number to continue.')
      }
      if (step >= 2 && step <= 6) await saveCurrentStep()
      setStep((current) => Math.min(7, current + 1))
    } catch (requestError) {
      setError(requestError.response
        ? getApiErrorMessage(requestError, 'Please correct the details and try again.')
        : requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveAndExit() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (correctionMode) {
        for (const correctionStep of correctionSteps) {
          if (correctionStep === 3 && !correctionFixes.includes('SECTION:IDENTITY')) continue
          await saveStepNumber(correctionStep)
        }
      } else if (step >= 2 && step <= 6) await saveCurrentStep()
      navigate(workspaceHome)
    } catch (requestError) {
      setError(requestError.response
        ? getApiErrorMessage(requestError, 'Your draft could not be saved.')
        : requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function uploadDocument(type, file) {
    if (!file) return
    setUploading(type)
    setError('')
    setNotice('')
    try {
      const { data } = await kycApi.uploadDocument(type, file)
      setDocuments((current) => [...current.filter((document) => document.type !== type), data.data.document])
      setNotice(`${file.name} uploaded securely.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Document upload failed. JPG, PNG, or PDF files up to 5 MB are accepted.'))
    } finally {
      setUploading('')
    }
  }

  async function lookupIfsc() {
    setIfscBusy(true)
    setIfscMessage('')
    try {
      const { data } = await kycApi.lookupIfsc(bank.ifsc)
      setBank((current) => ({ ...current, bankName: data.data.bankName, branchName: data.data.branchName }))
      setIfscMessage(`${data.data.bankName} · ${data.data.branchName}`)
    } catch (requestError) {
      setIfscMessage(getApiErrorMessage(requestError, 'Bank lookup unavailable. Enter bank and branch manually.'))
    } finally {
      setIfscBusy(false)
    }
  }

  async function submitApplication() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (correctionMode) {
        for (const correctionStep of correctionSteps) {
          if (correctionStep === 3 && !correctionFixes.includes('SECTION:IDENTITY')) continue
          await saveStepNumber(correctionStep)
        }
      }
      const { data } = await kycApi.submit()
      setApplication(data.data.application)
      setNotice(data.message)
      window.setTimeout(() => navigate(workspaceHome), 900)
    } catch (requestError) {
      const responseErrors = requestError.response?.data?.errors
      const details = responseErrors
        ? [...(responseErrors.documents || []), ...(responseErrors.fields || [])].join(', ')
        : ''
      setError(`${getApiErrorMessage(requestError, 'KYC submission failed.')}${details ? ` Missing: ${details}.` : ''}`)
    } finally {
      setBusy(false)
    }
  }

  function renderOtp(channel, label, value, verified) {
    return (
      <div className="kyc-otp-row" key={channel}>
        <div>
          <strong>{label}</strong>
          <span>{channel === 'email' ? user.email : user.phone}</span>
        </div>
        {verified ? <span className="kyc-verified">Verified</span> : (
          <div className="kyc-otp-controls">
            {otpSent[channel] && (
              <>
                <input
                  aria-label={`${label} verification code`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCodes[channel]}
                  onChange={(event) => setOtpCodes((current) => ({ ...current, [channel]: event.target.value.replace(/\D/g, '').slice(0, 6) }))}
                />
                <button className="kyc-secondary-button" type="button" disabled={busy || otpCodes[channel].length !== 6} onClick={() => verifyOtp(channel)}>
                  {busy ? 'Verifying…' : 'Verify'}
                </button>
              </>
            )}
            <button className="kyc-secondary-button" type="button" disabled={busy || sendingOtp[channel] || otpCooldowns[channel] > 0} onClick={() => sendOtp(channel)}>
              {sendingOtp[channel] ? 'Sending…' : otpCooldowns[channel] > 0 ? `Resend in ${otpCooldowns[channel]}s` : otpSent[channel] ? 'Resend code' : 'Send code'}
            </button>
          </div>
        )}
      </div>
    )
  }

  function renderAddress(address, section, title) {
    return (
      <fieldset className="kyc-fieldset">
        <legend>{title}</legend>
        <div className="kyc-form-grid">
          {[
            ['line1', 'Address line 1', true],
            ['line2', 'Address line 2', false],
            ['city', 'City / town', true],
            ['state', 'State', true],
            ['pincode', 'PIN code', true],
            ['country', 'Country', true],
          ].map(([field, label, required]) => (
            <label className="kyc-field" key={`${section}-${field}`}>
              <span>{label}</span>
              <input
                required={required}
                maxLength={field === 'pincode' ? 6 : 150}
                inputMode={field === 'pincode' ? 'numeric' : undefined}
                value={address[field] || ''}
                disabled={section === 'permanentAddress' && personal.permanentSameAsCurrent}
                onChange={(event) => updateNested(setPersonal, section, field, field === 'pincode' ? event.target.value.replace(/\D/g, '').slice(0, 6) : event.target.value)}
              />
            </label>
          ))}
        </div>
      </fieldset>
    )
  }

  function renderDocuments() {
    const visibleDocuments = correctionMode
      ? documentTypes.filter(([type]) => correctionDocumentTypes.includes(type))
      : documentTypes
    if (correctionMode && visibleDocuments.length === 0) return null
    return (
      <div className="kyc-document-grid">
        {visibleDocuments.map(([type, label]) => {
          const document = documentsByType[type]
          return (
            <label className={`kyc-upload-card${document ? ' is-uploaded' : ''}`} key={type}>
              <span className="kyc-upload-icon" aria-hidden="true">{document ? '✓' : '+'}</span>
              <strong>{label}</strong>
              <span>{document ? `${document.status || 'Uploaded'} · ${Math.ceil(document.size / 1024)} KB` : 'JPG, PNG or PDF · max 5 MB'}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                disabled={Boolean(uploading) || locked}
                onChange={(event) => uploadDocument(type, event.target.files?.[0])}
              />
              {uploading === type && <small>Uploading securely…</small>}
            </label>
          )
        })}
      </div>
    )
  }

  function renderStep() {
    if (step === 1) {
      return (
        <div className="kyc-step-content">
          <p className="kyc-step-intro">Confirm the email address and mobile number registered to your {accountLabel} account. {demoOtpMode ? 'Request a code, then enter the demo OTP shown below.' : 'Verification codes expire in five minutes.'}</p>
          {demoOtpMode && demoOtpCode && <div className="kyc-test-note" role="status">DEMO MODE — TESTING ONLY: Use OTP {demoOtpCode} for email and mobile verification. No SMS is sent in demo mode.</div>}
          {renderOtp('email', 'Email address', user.email, contactVerification.emailVerified)}
          {renderOtp('phone', 'Mobile number', user.phone, contactVerification.phoneVerified)}
        </div>
      )
    }
    if (step === 2) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>Date of birth</span><input type="date" required value={personal.dateOfBirth || ''} onChange={(event) => setPersonal({ ...personal, dateOfBirth: event.target.value })} /></label>
            <label className="kyc-field"><span>Gender</span><select required value={personal.gender} onChange={(event) => setPersonal({ ...personal, gender: event.target.value })}><option value="">Choose</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="NON_BINARY">Non-binary</option><option value="PREFER_NOT_TO_SAY">Prefer not to say</option></select></label>
            <label className="kyc-field"><span>Father / spouse name</span><input required maxLength={100} value={personal.fatherOrSpouseName || ''} onChange={(event) => setPersonal({ ...personal, fatherOrSpouseName: event.target.value })} /></label>
            <label className="kyc-field"><span>Marital status</span><select required value={personal.maritalStatus} onChange={(event) => setPersonal({ ...personal, maritalStatus: event.target.value })}><option value="">Choose</option><option value="SINGLE">Single</option><option value="MARRIED">Married</option><option value="DIVORCED">Divorced</option><option value="WIDOWED">Widowed</option></select></label>
            <label className="kyc-field"><span>Nationality</span><input required maxLength={60} value={personal.nationality || ''} onChange={(event) => setPersonal({ ...personal, nationality: event.target.value })} /></label>
            <label className="kyc-field"><span>Years at current residence</span><input required type="number" min="0" max="100" step="0.5" value={personal.yearsAtResidence ?? ''} onChange={(event) => setPersonal({ ...personal, yearsAtResidence: event.target.value })} /></label>
          </div>
          {renderAddress(personal.currentAddress || emptyAddress, 'currentAddress', 'Current address')}
          <label className="kyc-check"><input type="checkbox" checked={Boolean(personal.permanentSameAsCurrent)} onChange={(event) => setPersonal({ ...personal, permanentSameAsCurrent: event.target.checked })} /><span>Permanent address is the same as current address</span></label>
          {!personal.permanentSameAsCurrent && renderAddress(personal.permanentAddress || emptyAddress, 'permanentAddress', 'Permanent address')}
        </div>
      )
    }
    if (step === 3) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>PAN number</span><input autoComplete="off" maxLength={10} placeholder="ABCDE1234F" value={pan} onChange={(event) => setPan(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} /></label>
            <label className="kyc-field"><span>Aadhaar number</span><input autoComplete="off" inputMode="numeric" maxLength={12} placeholder="12 digits; stored as last four only" value={aadhaar} onChange={(event) => setAadhaar(event.target.value.replace(/\D/g, '').slice(0, 12))} /></label>
          </div>
          {application?.identity?.panMasked && <p className="kyc-security-note">Saved PAN: <strong>{application.identity.panMasked}</strong>. The full value is encrypted and not displayed again.</p>}
          {application?.identity?.aadhaarMasked && <p className="kyc-security-note">Saved Aadhaar: <strong>{application.identity.aadhaarMasked}</strong>. Only the last four digits are retained.</p>}
          <h3 className="kyc-subheading">Required documents</h3>
          {renderDocuments()}
          <div className="kyc-test-note"><strong>TEST MODE:</strong> PAN/Aadhaar format checks use a mock sandbox adapter; final approval is performed by an administrator.</div>
        </div>
      )
    }
    if (step === 4) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>Employment type</span><select required value={employment.type} onChange={(event) => setEmployment({ ...employment, type: event.target.value })}><option value="">Choose</option><option value="SALARIED">Salaried</option><option value="SELF_EMPLOYED">Self-employed</option><option value="BUSINESS">Business</option><option value="STUDENT">Student</option><option value="OTHER">Other</option></select></label>
            <label className="kyc-field"><span>Employer / business name</span><input required maxLength={120} value={employment.employerName || ''} onChange={(event) => setEmployment({ ...employment, employerName: event.target.value })} /></label>
            <label className="kyc-field"><span>Designation</span><input maxLength={100} value={employment.designation || ''} onChange={(event) => setEmployment({ ...employment, designation: event.target.value })} /></label>
            <label className="kyc-field"><span>Work experience (years)</span><input required type="number" min="0" max="80" step="0.5" value={employment.experienceYears ?? ''} onChange={(event) => setEmployment({ ...employment, experienceYears: event.target.value })} /></label>
            <label className="kyc-field"><span>Monthly income</span><input required type="number" min="1" step="0.01" value={employment.monthlyIncome ?? ''} onChange={(event) => setEmployment({ ...employment, monthlyIncome: event.target.value })} /></label>
            <label className="kyc-field"><span>Other monthly income</span><input type="number" min="0" step="0.01" value={employment.otherMonthlyIncome ?? 0} onChange={(event) => setEmployment({ ...employment, otherMonthlyIncome: event.target.value })} /></label>
            <label className="kyc-field"><span>Existing monthly EMIs / obligations</span><input type="number" min="0" step="0.01" value={employment.monthlyObligations ?? 0} onChange={(event) => setEmployment({ ...employment, monthlyObligations: event.target.value })} /></label>
            <label className="kyc-field kyc-field-wide"><span>Work address</span><input required maxLength={300} value={employment.workAddress || ''} onChange={(event) => setEmployment({ ...employment, workAddress: event.target.value })} /></label>
          </div>
          <div className="kyc-dti-card"><span>Debt-to-income ratio</span><strong>{debtRatio === null ? 'Enter income to calculate' : `${debtRatio}%`}</strong><small>Existing monthly obligations ÷ total monthly income</small></div>
          <p className="kyc-step-intro">Upload salary slips, bank statement, ITR, or business proof in the Identity documents step under Income proof.</p>
        </div>
      )
    }
    if (step === 5) {
      return (
        <div className="kyc-step-content">
          {application?.bank?.accountNumberMasked && <p className="kyc-security-note">Saved account: <strong>{application.bank.accountNumberMasked}</strong>. Enter a new account number only if you want to replace it.</p>}
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>Account holder name</span><input required maxLength={100} value={bank.accountHolderName} onChange={(event) => setBank({ ...bank, accountHolderName: event.target.value })} /></label>
            <label className="kyc-field"><span>Bank name</span><input required maxLength={100} value={bank.bankName} onChange={(event) => setBank({ ...bank, bankName: event.target.value })} /></label>
            <label className="kyc-field"><span>Account number</span><input autoComplete="off" inputMode="numeric" maxLength={20} value={bank.accountNumber} onChange={(event) => setBank({ ...bank, accountNumber: event.target.value.replace(/\D/g, '').slice(0, 20) })} /></label>
            <label className="kyc-field"><span>Confirm account number</span><input autoComplete="off" inputMode="numeric" maxLength={20} value={bank.confirmAccountNumber} onChange={(event) => setBank({ ...bank, confirmAccountNumber: event.target.value.replace(/\D/g, '').slice(0, 20) })} /></label>
            <label className="kyc-field"><span>IFSC code</span><input maxLength={11} autoCapitalize="characters" value={bank.ifsc} onChange={(event) => setBank({ ...bank, ifsc: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) })} /></label>
            <button className="kyc-secondary-button kyc-ifsc-button" type="button" disabled={ifscBusy || bank.ifsc.length !== 11} onClick={lookupIfsc}>{ifscBusy ? 'Looking up…' : 'Find bank & branch'}</button>
            <label className="kyc-field kyc-field-wide"><span>Branch name</span><input maxLength={120} value={bank.branchName} onChange={(event) => setBank({ ...bank, branchName: event.target.value })} /></label>
          </div>
          {ifscMessage && <p className="kyc-security-note" role="status">{ifscMessage}</p>}
          <p className="kyc-step-intro">Upload your cancelled cheque or passbook in the Identity documents step. Account number is encrypted at rest; only its masked form is returned.</p>
        </div>
      )
    }
    if (step === 6) {
      return (
        <div className="kyc-step-content">
          <h3 className="kyc-subheading">Two references</h3>
          {references.map((reference, index) => (
            <fieldset className="kyc-fieldset" key={`reference-${index}`}>
              <legend>Reference {index + 1}</legend>
              <div className="kyc-form-grid">
                <label className="kyc-field"><span>Name</span><input required value={reference.name} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, name: event.target.value } : item))} /></label>
                <label className="kyc-field"><span>Relationship</span><input required value={reference.relationship} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, relationship: event.target.value } : item))} /></label>
                <label className="kyc-field"><span>Phone number</span><input required inputMode="numeric" maxLength={10} value={reference.phone} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, phone: event.target.value.replace(/\D/g, '').slice(0, 10) } : item))} /></label>
              </div>
            </fieldset>
          ))}
          <div className="kyc-declarations">
            {[
              ['informationAccurate', 'I confirm the information provided is true and complete.'],
              ['creditCheckConsent', 'I consent to a credit and repayment-history check.'],
              ['termsAccepted', 'I accept the PeerLend terms of service.'],
              ['privacyAccepted', 'I accept the privacy policy and document handling notice.'],
            ].map(([field, label]) => <label className="kyc-check" key={field}><input type="checkbox" checked={Boolean(declarations[field])} onChange={(event) => setDeclarations({ ...declarations, [field]: event.target.checked })} /><span>{label}</span></label>)}
          </div>
        </div>
      )
    }
    return (
      <div className="kyc-step-content kyc-review-summary">
        <p>Review your saved information. Sensitive identifiers are shown only in masked form.</p>
        <section><div><h3>Contact verification</h3><button type="button" onClick={() => setStep(1)}>Edit</button></div><p>{user.name} · {contactVerification.emailVerified ? 'Email verified' : 'Email not verified'} · {contactVerification.phoneVerified ? 'Mobile verified' : 'Mobile not verified'}</p></section>
        <section><div><h3>Personal details</h3><button type="button" onClick={() => setStep(2)}>Edit</button></div><p>{personal.dateOfBirth || 'Date of birth not saved'} · {personal.currentAddress?.city}, {personal.currentAddress?.state}</p></section>
        <section><div><h3>Identity & documents</h3><button type="button" onClick={() => setStep(3)}>Edit</button></div><p>{application?.identity?.panMasked || 'PAN pending'} · {application?.identity?.aadhaarMasked || 'Aadhaar pending'} · {documents.length} documents uploaded</p></section>
        <section><div><h3>Employment & income</h3><button type="button" onClick={() => setStep(4)}>Edit</button></div><p>{employment.type || 'Employment type pending'} · Monthly income {employment.monthlyIncome || '—'} · DTI {debtRatio === null ? '—' : `${debtRatio}%`}</p></section>
        <section><div><h3>Bank details</h3><button type="button" onClick={() => setStep(5)}>Edit</button></div><p>{bank.bankName || 'Bank pending'} · {bank.ifsc || 'IFSC pending'} · {application?.bank?.accountNumberMasked || 'Account pending'}</p></section>
        <section><div><h3>References & declaration</h3><button type="button" onClick={() => setStep(6)}>Edit</button></div><p>{references.length} references · Consent {application?.declarations?.declaredAt ? 'recorded' : 'pending'}</p></section>
        <p className="kyc-test-note"><strong>TEST MODE:</strong> Sandbox identity format checks do not replace a real PAN/Aadhaar verification provider.</p>
      </div>
    )
  }

  if (loading) return <main className="kyc-loading">Loading your saved KYC draft…</main>

  return (
    <main className="kyc-onboarding-page">
      <header className="kyc-topbar">
        <Logo home />
        <nav aria-label="Account navigation"><Link to={workspaceHome}>Dashboard</Link><NotificationBell /></nav>
      </header>
      <div className="kyc-shell">
        <Link className="kyc-back" to={workspaceHome}>← Back to dashboard</Link>
        <div className="kyc-heading">
          <p className="kyc-eyebrow">{isLender ? 'Lender onboarding' : 'Borrower onboarding'}</p>
          <h1>{isLender ? 'Lender identity & KYC application' : 'Identity & KYC application'}</h1>
          <p>{isLender ? 'Complete each step to verify your lender account. Your progress is saved securely as you continue.' : 'Complete each step once before applying for your first loan. Your progress is saved securely as you continue.'}</p>
        </div>
        {application?.reviewReason && <div className="kyc-review-reason"><strong>Review note:</strong> {application.reviewReason}{application.requiredFixes?.length > 0 && <ul>{application.requiredFixes.map((item) => <li key={item}>{item.replace(/^DOC:/, '').replace(/^SECTION:/, '').replaceAll('_', ' ')}</li>)}</ul>}</div>}
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {locked ? (
          <section className="kyc-locked-card">
            <strong>KYC status: {application.status.replaceAll('_', ' ')}</strong>
            <p>{application.status === 'VERIFIED' ? 'Your identity has been verified. You can now submit a loan application.' : 'Your application is locked while the administrator reviews it.'}</p>
            <Link className="kyc-primary-button" to={application.status === 'VERIFIED' ? '/loans/new' : '/borrower/dashboard'}>{application.status === 'VERIFIED' ? 'Continue to loan application' : 'Return to dashboard'}</Link>
          </section>
        ) : correctionMode ? (
          <section className="kyc-card kyc-correction-card">
            <div className="kyc-step-title">
              <h2>Update only the returned sections</h2>
              <p>Save the requested changes, then submit them for KYC review before resubmitting your loan request.</p>
            </div>
            <div className="kyc-correction-tabs" aria-label="Sections needing correction">
              {correctionSteps.map((correctionStep) => (
                <button type="button" className={step === correctionStep ? 'is-current' : ''} key={correctionStep} onClick={() => setStep(correctionStep)}>
                  {stepNames[correctionStep - 1]}
                </button>
              ))}
            </div>
            {step === 3 && !correctionFixes.includes('SECTION:IDENTITY') ? (
              <div className="kyc-step-content">
                <p className="kyc-step-intro">Replace only the documents selected by the reviewer.</p>
                {renderDocuments()}
              </div>
            ) : step === 2 ? (
              <div className="kyc-step-content">
                {renderAddress(personal.currentAddress || emptyAddress, 'currentAddress', 'Current address')}
                <label className="kyc-check"><input type="checkbox" checked={Boolean(personal.permanentSameAsCurrent)} onChange={(event) => setPersonal({ ...personal, permanentSameAsCurrent: event.target.checked })} /><span>Permanent address is the same as current address</span></label>
                {!personal.permanentSameAsCurrent && renderAddress(personal.permanentAddress || emptyAddress, 'permanentAddress', 'Permanent address')}
              </div>
            ) : renderStep()}
            <div className="kyc-actions">
              <button type="button" className="kyc-secondary-button" disabled={busy || Boolean(uploading)} onClick={saveAndExit}>Save & continue later</button>
              <button type="button" className="kyc-primary-button" disabled={busy || Boolean(uploading)} onClick={submitApplication}>{busy ? 'Submitting…' : 'Submit corrected KYC'}</button>
            </div>
          </section>
        ) : (
          <section className="kyc-card">
            <div className="kyc-progress-heading"><span>Step {step} of 7</span><strong>{stepNames[step - 1]}</strong></div>
            <div className="kyc-progress-track" role="progressbar" aria-label="KYC application progress" aria-valuenow={step} aria-valuemin="1" aria-valuemax="7"><span style={{ width: `${(step / 7) * 100}%` }} /></div>
            <div className="kyc-step-indicators">{stepNames.map((name, index) => <button type="button" key={name} className={index + 1 === step ? 'is-current' : index + 1 < step ? 'is-complete' : ''} onClick={() => index + 1 < step && setStep(index + 1)} aria-label={`Step ${index + 1}: ${name}`}>{index + 1}</button>)}</div>
            <div className="kyc-step-title"><h2>{stepNames[step - 1]}</h2><p>{step === 1 ? 'Contact verification' : `Step ${step} information`}</p></div>
            {renderStep()}
            <div className="kyc-actions">
              <button type="button" className="kyc-secondary-button" disabled={step === 1 || busy} onClick={() => setStep((current) => Math.max(1, current - 1))}>Back</button>
              <button type="button" className="kyc-secondary-button kyc-save-button" disabled={busy} onClick={saveAndExit}>{busy ? 'Saving…' : 'Save & continue later'}</button>
              {step < 7
                ? <button type="button" className="kyc-primary-button" disabled={busy || Boolean(uploading) || (step === 1 && (!contactVerification.emailVerified || !contactVerification.phoneVerified))} onClick={continueStep}>{busy ? 'Saving…' : 'Continue'} <span aria-hidden="true">→</span></button>
                : <button type="button" className="kyc-primary-button" disabled={busy} onClick={submitApplication}>{busy ? 'Submitting…' : 'Submit KYC for review'}</button>}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default BorrowerOnboardingPage
