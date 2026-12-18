import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, kycApi } from '../services/api.js'
import translateApiMessage from '../utils/translateApiMessage.js'
import './BorrowerOnboardingPage.css'

const stepNames = ['ఖాతా ధృవీకరణ', 'వ్యక్తిగత వివరాలు', 'గుర్తింపు పత్రాలు', 'ఆదాయం & పని', 'బ్యాంక్ వివరాలు', 'సూచనలు & సమ్మతి', 'సమీక్ష']
const documentTypes = [
  ['PAN_CARD', 'PAN కార్డు'],
  ['AADHAAR_FRONT', 'ఆధార్ ముందు వైపు'],
  ['AADHAAR_BACK', 'ఆధార్ వెనుక వైపు'],
  ['ADDRESS_PROOF', 'చిరునామా రుజువు'],
  ['SELFIE', 'లైవ్ సెల్ఫీ లేదా ఫోటో'],
  ['SIGNATURE', 'సంతకం'],
  ['INCOME_PROOF', 'ఆదాయ రుజువు'],
  ['CANCELLED_CHEQUE', 'రద్దు చేసిన చెక్కు లేదా పాస్‌బుక్'],
]
const maximumDocumentSize = 5 * 1024 * 1024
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

const statusLabels = {
  NOT_STARTED: 'ప్రారంభించలేదు',
  SUBMITTED: 'సమర్పించబడింది',
  UNDER_REVIEW: 'సమీక్షలో ఉంది',
  VERIFIED: 'ధృవీకరించబడింది',
  RESUBMISSION_REQUIRED: 'మళ్లీ సమర్పించాలి',
  PENDING: 'పెండింగ్‌లో ఉంది',
  APPROVED: 'ఆమోదించబడింది',
  REJECTED: 'తిరస్కరించబడింది',
  UPLOADED: 'అప్‌లోడ్ చేయబడింది',
  IN_PROGRESS: 'ప్రగతిలో ఉంది',
  PENDING_APPROVAL: 'ఆమోదం కోసం వేచి ఉంది',
}

function displayStatus(status) {
  return statusLabels[status] || 'తెలియని స్థితి'
}

function displayCorrectionFix(value) {
  const fix = value.replace(/^DOC:/, '').replace(/^SECTION:/, '')
  const sectionLabels = {
    IDENTITY: 'గుర్తింపు',
    ADDRESS: 'చిరునామా',
    INCOME: 'ఆదాయం',
    BANK: 'బ్యాంక్',
    REFERENCES: 'సూచనలు',
  }
  return sectionLabels[fix] || documentTypes.find(([type]) => type === fix)?.[1] || 'సరిచేయాల్సిన అంశం'
}

function BorrowerOnboardingPage() {
  const { user, refreshUser } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isLender = location.pathname.startsWith('/lender')
  const workspaceHome = isLender ? '/lender' : '/borrower/dashboard'
  const accountLabel = isLender ? 'రుణదాత' : 'రుణగ్రహీత'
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
  const [cameraType, setCameraType] = useState('')
  const [cameraStream, setCameraStream] = useState(null)
  const [cameraBusy, setCameraBusy] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef(null)
  const cameraRequestRef = useRef(0)

  useEffect(() => () => {
    cameraRequestRef.current += 1
  }, [])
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
  useEffect(() => {
    if (!cameraStream) return undefined
    const video = videoRef.current
    if (video) {
      const requestId = cameraRequestRef.current
      video.srcObject = cameraStream
      video.play().catch(() => {
        if (cameraRequestRef.current === requestId) {
          setCameraError('కెమెరా ప్రివ్యూను ప్రారంభించలేకపోయాం. మళ్లీ ప్రయత్నించండి.')
        }
      })
    }
    return () => {
      cameraStream.getTracks().forEach((track) => track.stop())
      if (video) video.srcObject = null
    }
  }, [cameraStream])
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
          setNotice(`మీ KYC స్థితి: ${displayStatus(profile.status)}.`)
        }
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'మీరు సేవ్ చేసిన KYC దరఖాస్తును లోడ్ చేయలేకపోయాం.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  usePeerLendSocket({
    kycStatusChanged: (event) => {
      setApplication((current) => current ? { ...current, status: event.status, reviewReason: event.reason || '', requiredFixes: event.requiredFixes || [] } : current)
      setNotice(`మీ KYC స్థితి ${displayStatus(event.status)}గా మారింది.`)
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
      setNotice('ధృవీకరణ కోడ్ పంపబడింది.')
    } catch (requestError) {
      const message = getApiErrorMessage(requestError, 'ధృవీకరణ కోడ్ పంపలేకపోయాం.')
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
      await kycApi.verifyOtp(channel, otpCodes[channel])
      setContactVerification((current) => ({
        ...current,
        [`${channel}Verified`]: true,
        ...(channel === 'phone' ? { mobileVerified: true } : {}),
      }))
      const verifiedNow = channel === 'email'
        ? contactVerification.phoneVerified
        : contactVerification.emailVerified
      if (verifiedNow) await refreshUser()
      setNotice('ధృవీకరణ విజయవంతమైంది.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'ధృవీకరణ కోడ్‌ను తనిఖీ చేయలేకపోయాం.'))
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
        throw new Error('కొనసాగించడానికి మీ ఈమెయిల్ చిరునామా, మొబైల్ నంబర్ రెండింటినీ ధృవీకరించండి.')
      }
      if (step >= 2 && step <= 6) await saveCurrentStep()
      changeStep((current) => Math.min(7, current + 1))
    } catch (requestError) {
      setError(requestError.response
        ? getApiErrorMessage(requestError, 'దయచేసి వివరాలను సరిచేసి మళ్లీ ప్రయత్నించండి.')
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
      ? getApiErrorMessage(requestError, 'మీ ముసాయిదాను సేవ్ చేయలేకపోయాం.')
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
      setNotice(`${file.name} సురక్షితంగా అప్‌లోడ్ చేయబడింది.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'పత్రాన్ని అప్‌లోడ్ చేయలేకపోయాం. 5 MB వరకు ఉన్న JPG, PNG లేదా PDF ఫైళ్లను అంగీకరిస్తాం.'))
    } finally {
      setUploading('')
    }
  }

  function closeCamera() {
    cameraRequestRef.current += 1
    cameraStream?.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    setCameraType('')
    setCameraError('')
    setCameraBusy(false)
  }

  function changeStep(nextStep) {
    if (cameraType || cameraStream) closeCamera()
    setStep(nextStep)
  }

  async function openCamera(type) {
    closeCamera()
    const requestId = cameraRequestRef.current + 1
    cameraRequestRef.current = requestId
    setCameraType(type)
    setCameraBusy(true)
    setCameraError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('కెమెరా అందుబాటులో లేదు. localhost లేదా HTTPS ఉపయోగించి, కెమెరా అనుమతిని ఇవ్వండి; లేదా ఫైల్‌ను అప్‌లోడ్ చేయండి.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: type === 'SELFIE' ? 'user' : 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      if (cameraRequestRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraStream(stream)
    } catch (cameraRequestError) {
      if (cameraRequestRef.current !== requestId) return
      const message = cameraRequestError.name === 'NotAllowedError'
        ? 'కెమెరా అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్‌లలో కెమెరా అనుమతించండి లేదా ఫైల్‌ను అప్‌లోడ్ చేయండి.'
        : cameraRequestError.name === 'NotFoundError'
          ? 'కెమెరా కనబడలేదు. కెమెరాను కనెక్ట్ చేయండి లేదా ఫైల్‌ను అప్‌లోడ్ చేయండి.'
          : 'కెమెరాను యాక్సెస్ చేయలేకపోయాం. ఫైల్‌ను అప్‌లోడ్ చేయండి.'
      setCameraError(message)
    } finally {
      if (cameraRequestRef.current === requestId) setCameraBusy(false)
    }
  }

  function canvasToJpeg(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('ఫోటోను తయారు చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.'))),
        'image/jpeg',
        quality,
      )
    })
  }

  async function capturePhoto() {
    const type = cameraType
    const video = videoRef.current
    if (!type || !video?.videoWidth || !video.videoHeight) {
      setCameraError('కెమెరా ఇంకా సిద్ధంగా లేదు. ప్రివ్యూ కనిపించే వరకు వేచి ఉండి మళ్లీ ప్రయత్నించండి.')
      return
    }

    setCameraBusy(true)
    setCameraError('')
    try {
      const scale = Math.min(1, 2560 / Math.max(video.videoWidth, video.videoHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('ఈ బ్రౌజర్‌లో ఫోటో తీయడం సాధ్యం కాదు.')

      let quality = 0.92
      let photo
      for (let attempt = 0; attempt < 10; attempt += 1) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        photo = await canvasToJpeg(canvas, quality)
        if (photo.size <= maximumDocumentSize) break
        if (quality > 0.76) {
          quality = Math.max(0.76, quality - 0.08)
        } else {
          canvas.width = Math.round(canvas.width * 0.85)
          canvas.height = Math.round(canvas.height * 0.85)
          quality = 0.84
        }
      }
      if (!photo || photo.size > maximumDocumentSize) {
        throw new Error('తీసిన చిత్రం 5 MB కంటే పెద్దది. పత్రానికి దగ్గరగా వెళ్లి మళ్లీ ప్రయత్నించండి.')
      }

      const file = new File([photo], `kyc-${type.toLowerCase()}.jpg`, { type: 'image/jpeg' })
      closeCamera()
      await uploadDocument(type, file)
    } catch (captureError) {
      setCameraError(captureError.message || 'ఫోటో తీయలేకపోయాం. మళ్లీ ప్రయత్నించండి.')
    } finally {
      setCameraBusy(false)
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
      setIfscMessage(getApiErrorMessage(requestError, 'బ్యాంక్ వివరాలు కనుగొనలేకపోయాం. బ్యాంక్, శాఖ వివరాలను స్వయంగా నమోదు చేయండి.'))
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
      setNotice('మీ KYC దరఖాస్తు సమీక్ష కోసం సమర్పించబడింది.')
      window.setTimeout(() => navigate(workspaceHome), 900)
    } catch (requestError) {
      const responseErrors = requestError.response?.data?.errors
      const details = responseErrors
        ? [...(responseErrors.documents || []), ...(responseErrors.fields || [])].map(translateApiMessage).join(', ')
        : ''
      setError(`${getApiErrorMessage(requestError, 'KYC సమర్పణ విఫలమైంది.')}${details ? ` లేని వివరాలు: ${details}.` : ''}`)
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
        {verified ? <span className="kyc-verified">ధృవీకరించబడింది</span> : (
          <div className="kyc-otp-controls">
            {otpSent[channel] && (
              <>
                <input
                  aria-label={`${label} ధృవీకరణ కోడ్`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCodes[channel]}
                  onChange={(event) => setOtpCodes((current) => ({ ...current, [channel]: event.target.value.replace(/\D/g, '').slice(0, 6) }))}
                />
                <button className="kyc-secondary-button" type="button" disabled={busy || otpCodes[channel].length !== 6} onClick={() => verifyOtp(channel)}>
                  {busy ? 'ధృవీకరిస్తోంది…' : 'ధృవీకరించండి'}
                </button>
              </>
            )}
            <button className="kyc-secondary-button" type="button" disabled={busy || sendingOtp[channel] || otpCooldowns[channel] > 0} onClick={() => sendOtp(channel)}>
              {sendingOtp[channel] ? 'పంపిస్తోంది…' : otpCooldowns[channel] > 0 ? `${otpCooldowns[channel]} సెకన్లలో మళ్లీ పంపండి` : otpSent[channel] ? 'కోడ్ మళ్లీ పంపండి' : 'కోడ్ పంపండి'}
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
            ['line1', 'చిరునామా వరుస 1', true],
            ['line2', 'చిరునామా వరుస 2', false],
            ['city', 'నగరం / పట్టణం', true],
            ['state', 'రాష్ట్రం', true],
            ['pincode', 'PIN కోడ్', true],
            ['country', 'దేశం', true],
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
            <article className={`kyc-upload-card${document ? ' is-uploaded' : ''}`} key={type}>
              <span className="kyc-upload-icon" aria-hidden="true">{document ? '✓' : '+'}</span>
              <strong>{label}</strong>
              <span>{document ? `${displayStatus(document.status || 'UPLOADED')} · ${Math.ceil(document.size / 1024)} KB` : 'JPG, PNG లేదా PDF · గరిష్ఠం 5 MB'}</span>
              <div className="kyc-upload-actions">
                <label className={`kyc-file-button${uploading || locked ? ' is-disabled' : ''}`}>
                  ఫైల్ అప్‌లోడ్ చేయండి
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                    disabled={Boolean(uploading) || locked}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) uploadDocument(type, file)
                    }}
                  />
                </label>
                <button type="button" className="kyc-camera-button" disabled={Boolean(uploading) || locked} onClick={() => openCamera(type)}>
                  కెమెరా ఉపయోగించండి
                </button>
              </div>
              {uploading === type && <small>సురక్షితంగా అప్‌లోడ్ అవుతోంది…</small>}
            </article>
          )
        })}
      </div>
    )
  }

  function renderStep() {
    if (step === 1) {
      return (
        <div className="kyc-step-content">
          <p className="kyc-step-intro">మీ {accountLabel} ఖాతాకు నమోదు చేసిన ఈమెయిల్ చిరునామా, మొబైల్ నంబర్‌ను నిర్ధారించండి. {demoOtpMode ? 'కోడ్ కోరుకుని, కింద చూపిన డెమో OTP నమోదు చేయండి.' : 'ధృవీకరణ కోడ్‌ల గడువు ఐదు నిమిషాల్లో ముగుస్తుంది.'}</p>
          {demoOtpMode && demoOtpCode && <div className="kyc-test-note" role="status">డెమో మోడ్ — పరీక్ష కోసం మాత్రమే: ఈమెయిల్, మొబైల్ ధృవీకరణకు OTP {demoOtpCode} ఉపయోగించండి. డెమో మోడ్‌లో SMS పంపబడదు.</div>}
          {renderOtp('email', 'ఈమెయిల్ చిరునామా', user.email, contactVerification.emailVerified)}
          {renderOtp('phone', 'మొబైల్ నంబర్', user.phone, contactVerification.phoneVerified)}
        </div>
      )
    }
    if (step === 2) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>పుట్టిన తేదీ</span><input type="date" required value={personal.dateOfBirth || ''} onChange={(event) => setPersonal({ ...personal, dateOfBirth: event.target.value })} /></label>
            <label className="kyc-field"><span>లింగం</span><select required value={personal.gender} onChange={(event) => setPersonal({ ...personal, gender: event.target.value })}><option value="">ఎంచుకోండి</option><option value="FEMALE">స్త్రీ</option><option value="MALE">పురుషుడు</option><option value="NON_BINARY">నాన్-బైనరీ</option><option value="PREFER_NOT_TO_SAY">చెప్పకూడదనుకుంటున్నాను</option></select></label>
            <label className="kyc-field"><span>తండ్రి / జీవిత భాగస్వామి పేరు</span><input required maxLength={100} value={personal.fatherOrSpouseName || ''} onChange={(event) => setPersonal({ ...personal, fatherOrSpouseName: event.target.value })} /></label>
            <label className="kyc-field"><span>వైవాహిక స్థితి</span><select required value={personal.maritalStatus} onChange={(event) => setPersonal({ ...personal, maritalStatus: event.target.value })}><option value="">ఎంచుకోండి</option><option value="SINGLE">అవివాహితులు</option><option value="MARRIED">వివాహితులు</option><option value="DIVORCED">విడాకులు పొందినవారు</option><option value="WIDOWED">వితంతువు / విధురుడు</option></select></label>
            <label className="kyc-field"><span>జాతీయత</span><input required maxLength={60} value={personal.nationality || ''} onChange={(event) => setPersonal({ ...personal, nationality: event.target.value })} /></label>
            <label className="kyc-field"><span>ప్రస్తుత నివాసంలో ఉన్న సంవత్సరాలు</span><input required type="number" min="0" max="100" step="0.5" value={personal.yearsAtResidence ?? ''} onChange={(event) => setPersonal({ ...personal, yearsAtResidence: event.target.value })} /></label>
          </div>
          {renderAddress(personal.currentAddress || emptyAddress, 'currentAddress', 'ప్రస్తుత చిరునామా')}
          <label className="kyc-check"><input type="checkbox" checked={Boolean(personal.permanentSameAsCurrent)} onChange={(event) => setPersonal({ ...personal, permanentSameAsCurrent: event.target.checked })} /><span>శాశ్వత చిరునామా ప్రస్తుత చిరునామానే</span></label>
          {!personal.permanentSameAsCurrent && renderAddress(personal.permanentAddress || emptyAddress, 'permanentAddress', 'శాశ్వత చిరునామా')}
        </div>
      )
    }
    if (step === 3) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>PAN నంబర్</span><input autoComplete="off" maxLength={10} placeholder="ABCDE1234F" value={pan} onChange={(event) => setPan(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} /></label>
            <label className="kyc-field"><span>Aadhaar నంబర్</span><input autoComplete="off" inputMode="numeric" maxLength={12} placeholder="12 అంకెలు; చివరి నాలుగు మాత్రమే నిల్వ చేస్తాం" value={aadhaar} onChange={(event) => setAadhaar(event.target.value.replace(/\D/g, '').slice(0, 12))} /></label>
          </div>
          {application?.identity?.panMasked && <p className="kyc-security-note">సేవ్ చేసిన PAN: <strong>{application.identity.panMasked}</strong>. పూర్తి విలువ ఎన్‌క్రిప్ట్ చేయబడింది; మళ్లీ చూపించబడదు.</p>}
          {application?.identity?.aadhaarMasked && <p className="kyc-security-note">సేవ్ చేసిన Aadhaar: <strong>{application.identity.aadhaarMasked}</strong>. చివరి నాలుగు అంకెలు మాత్రమే నిల్వ ఉంటాయి.</p>}
          <h3 className="kyc-subheading">అవసరమైన పత్రాలు</h3>
          {renderDocuments()}
          <div className="kyc-test-note"><strong>పరీక్ష మోడ్:</strong> PAN/Aadhaar ఆకృతి తనిఖీలు నమూనా సాండ్‌బాక్స్ ద్వారా జరుగుతాయి; తుది ఆమోదం నిర్వాహకుడు ఇస్తారు.</div>
        </div>
      )
    }
    if (step === 4) {
      return (
        <div className="kyc-step-content">
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>ఉద్యోగ రకం</span><select required value={employment.type} onChange={(event) => setEmployment({ ...employment, type: event.target.value })}><option value="">ఎంచుకోండి</option><option value="SALARIED">జీతభత్య ఉద్యోగి</option><option value="SELF_EMPLOYED">స్వయం ఉపాధి</option><option value="BUSINESS">వ్యాపారం</option><option value="STUDENT">విద్యార్థి</option><option value="OTHER">ఇతర</option></select></label>
            <label className="kyc-field"><span>యజమాని / వ్యాపారం పేరు</span><input required maxLength={120} value={employment.employerName || ''} onChange={(event) => setEmployment({ ...employment, employerName: event.target.value })} /></label>
            <label className="kyc-field"><span>హోదా</span><input maxLength={100} value={employment.designation || ''} onChange={(event) => setEmployment({ ...employment, designation: event.target.value })} /></label>
            <label className="kyc-field"><span>పని అనుభవం (సంవత్సరాలు)</span><input required type="number" min="0" max="80" step="0.5" value={employment.experienceYears ?? ''} onChange={(event) => setEmployment({ ...employment, experienceYears: event.target.value })} /></label>
            <label className="kyc-field"><span>నెలవారీ ఆదాయం</span><input required type="number" min="1" step="0.01" value={employment.monthlyIncome ?? ''} onChange={(event) => setEmployment({ ...employment, monthlyIncome: event.target.value })} /></label>
            <label className="kyc-field"><span>ఇతర నెలవారీ ఆదాయం</span><input type="number" min="0" step="0.01" value={employment.otherMonthlyIncome ?? 0} onChange={(event) => setEmployment({ ...employment, otherMonthlyIncome: event.target.value })} /></label>
            <label className="kyc-field"><span>ప్రస్తుత నెలవారీ EMIలు / బాధ్యతలు</span><input type="number" min="0" step="0.01" value={employment.monthlyObligations ?? 0} onChange={(event) => setEmployment({ ...employment, monthlyObligations: event.target.value })} /></label>
            <label className="kyc-field kyc-field-wide"><span>పని చిరునామా</span><input required maxLength={300} value={employment.workAddress || ''} onChange={(event) => setEmployment({ ...employment, workAddress: event.target.value })} /></label>
          </div>
          <div className="kyc-dti-card"><span>ఆదాయం-బాధ్యతల నిష్పత్తి</span><strong>{debtRatio === null ? 'లెక్కించడానికి ఆదాయాన్ని నమోదు చేయండి' : `${debtRatio}%`}</strong><small>ప్రస్తుత నెలవారీ బాధ్యతలు ÷ మొత్తం నెలవారీ ఆదాయం</small></div>
          <p className="kyc-step-intro">జీతపు స్లిప్‌లు, బ్యాంక్ స్టేట్‌మెంట్, ITR లేదా వ్యాపార రుజువును గుర్తింపు పత్రాల దశలో ఆదాయ రుజువు కింద అప్‌లోడ్ చేయండి.</p>
        </div>
      )
    }
    if (step === 5) {
      return (
        <div className="kyc-step-content">
          {application?.bank?.accountNumberMasked && <p className="kyc-security-note">సేవ్ చేసిన ఖాతా: <strong>{application.bank.accountNumberMasked}</strong>. మార్చాలనుకుంటే మాత్రమే కొత్త ఖాతా నంబర్ నమోదు చేయండి.</p>}
          <div className="kyc-form-grid">
            <label className="kyc-field"><span>ఖాతాదారుడి పేరు</span><input required maxLength={100} value={bank.accountHolderName} onChange={(event) => setBank({ ...bank, accountHolderName: event.target.value })} /></label>
            <label className="kyc-field"><span>బ్యాంక్ పేరు</span><input required maxLength={100} value={bank.bankName} onChange={(event) => setBank({ ...bank, bankName: event.target.value })} /></label>
            <label className="kyc-field"><span>ఖాతా నంబర్</span><input autoComplete="off" inputMode="numeric" maxLength={20} value={bank.accountNumber} onChange={(event) => setBank({ ...bank, accountNumber: event.target.value.replace(/\D/g, '').slice(0, 20) })} /></label>
            <label className="kyc-field"><span>ఖాతా నంబర్‌ను నిర్ధారించండి</span><input autoComplete="off" inputMode="numeric" maxLength={20} value={bank.confirmAccountNumber} onChange={(event) => setBank({ ...bank, confirmAccountNumber: event.target.value.replace(/\D/g, '').slice(0, 20) })} /></label>
            <label className="kyc-field"><span>IFSC కోడ్</span><input maxLength={11} autoCapitalize="characters" value={bank.ifsc} onChange={(event) => setBank({ ...bank, ifsc: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) })} /></label>
            <button className="kyc-secondary-button kyc-ifsc-button" type="button" disabled={ifscBusy || bank.ifsc.length !== 11} onClick={lookupIfsc}>{ifscBusy ? 'వెతుకుతోంది…' : 'బ్యాంక్ & శాఖ కనుగొనండి'}</button>
            <label className="kyc-field kyc-field-wide"><span>శాఖ పేరు</span><input maxLength={120} value={bank.branchName} onChange={(event) => setBank({ ...bank, branchName: event.target.value })} /></label>
          </div>
          {ifscMessage && <p className="kyc-security-note" role="status">{ifscMessage}</p>}
          <p className="kyc-step-intro">మీ రద్దు చేసిన చెక్కు లేదా పాస్‌బుక్‌ను గుర్తింపు పత్రాల దశలో అప్‌లోడ్ చేయండి. ఖాతా నంబర్ నిల్వ సమయంలో ఎన్‌క్రిప్ట్ చేయబడుతుంది; దాని మాస్క్ చేసిన రూపమే తిరిగి చూపబడుతుంది.</p>
        </div>
      )
    }
    if (step === 6) {
      return (
        <div className="kyc-step-content">
          <h3 className="kyc-subheading">రెండు సూచనలు</h3>
          {references.map((reference, index) => (
            <fieldset className="kyc-fieldset" key={`reference-${index}`}>
              <legend>సూచన {index + 1}</legend>
              <div className="kyc-form-grid">
                <label className="kyc-field"><span>పేరు</span><input required value={reference.name} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, name: event.target.value } : item))} /></label>
                <label className="kyc-field"><span>సంబంధం</span><input required value={reference.relationship} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, relationship: event.target.value } : item))} /></label>
                <label className="kyc-field"><span>ఫోన్ నంబర్</span><input required inputMode="numeric" maxLength={10} value={reference.phone} onChange={(event) => setReferences((current) => current.map((item, position) => position === index ? { ...item, phone: event.target.value.replace(/\D/g, '').slice(0, 10) } : item))} /></label>
              </div>
            </fieldset>
          ))}
          <div className="kyc-declarations">
            {[
              ['informationAccurate', 'నేను అందించిన సమాచారం నిజమైనది, పూర్తయినదని ధృవీకరిస్తున్నాను.'],
              ['creditCheckConsent', 'క్రెడిట్, తిరిగి చెల్లింపు చరిత్ర తనిఖీకి సమ్మతిస్తున్నాను.'],
              ['termsAccepted', 'PeerLend సేవా నిబంధనలను అంగీకరిస్తున్నాను.'],
              ['privacyAccepted', 'గోప్యతా విధానం, పత్రాల నిర్వహణ నోటీసును అంగీకరిస్తున్నాను.'],
            ].map(([field, label]) => <label className="kyc-check" key={field}><input type="checkbox" checked={Boolean(declarations[field])} onChange={(event) => setDeclarations({ ...declarations, [field]: event.target.checked })} /><span>{label}</span></label>)}
          </div>
        </div>
      )
    }
    return (
      <div className="kyc-step-content kyc-review-summary">
        <p>మీరు సేవ్ చేసిన సమాచారాన్ని సమీక్షించండి. సున్నితమైన గుర్తింపు వివరాలు మాస్క్ చేసిన రూపంలో మాత్రమే చూపబడతాయి.</p>
        <section><div><h3>సంప్రదింపు ధృవీకరణ</h3><button type="button" onClick={() => changeStep(1)}>సవరించండి</button></div><p>{user.name} · {contactVerification.emailVerified ? 'ఈమెయిల్ ధృవీకరించబడింది' : 'ఈమెయిల్ ధృవీకరించలేదు'} · {contactVerification.phoneVerified ? 'మొబైల్ ధృవీకరించబడింది' : 'మొబైల్ ధృవీకరించలేదు'}</p></section>
        <section><div><h3>వ్యక్తిగత వివరాలు</h3><button type="button" onClick={() => changeStep(2)}>సవరించండి</button></div><p>{personal.dateOfBirth || 'పుట్టిన తేదీ సేవ్ చేయలేదు'} · {personal.currentAddress?.city}, {personal.currentAddress?.state}</p></section>
        <section><div><h3>గుర్తింపు & పత్రాలు</h3><button type="button" onClick={() => changeStep(3)}>సవరించండి</button></div><p>{application?.identity?.panMasked || 'PAN పెండింగ్‌లో ఉంది'} · {application?.identity?.aadhaarMasked || 'Aadhaar పెండింగ్‌లో ఉంది'} · {documents.length} పత్రాలు అప్‌లోడ్ చేయబడ్డాయి</p></section>
        <section><div><h3>ఉద్యోగం & ఆదాయం</h3><button type="button" onClick={() => changeStep(4)}>సవరించండి</button></div><p>{employment.type || 'ఉద్యోగ రకం పెండింగ్‌లో ఉంది'} · నెలవారీ ఆదాయం {employment.monthlyIncome || '—'} · DTI {debtRatio === null ? '—' : `${debtRatio}%`}</p></section>
        <section><div><h3>బ్యాంక్ వివరాలు</h3><button type="button" onClick={() => changeStep(5)}>సవరించండి</button></div><p>{bank.bankName || 'బ్యాంక్ పెండింగ్‌లో ఉంది'} · {bank.ifsc || 'IFSC పెండింగ్‌లో ఉంది'} · {application?.bank?.accountNumberMasked || 'ఖాతా పెండింగ్‌లో ఉంది'}</p></section>
        <section><div><h3>సూచనలు & ప్రకటన</h3><button type="button" onClick={() => changeStep(6)}>సవరించండి</button></div><p>{references.length} సూచనలు · సమ్మతి {application?.declarations?.declaredAt ? 'నమోదైంది' : 'పెండింగ్‌లో ఉంది'}</p></section>
        <p className="kyc-test-note"><strong>పరీక్ష మోడ్:</strong> సాండ్‌బాక్స్ గుర్తింపు ఆకృతి తనిఖీలు నిజమైన PAN/Aadhaar ధృవీకరణ సేవకు ప్రత్యామ్నాయం కావు.</p>
      </div>
    )
  }

  if (loading) return <main className="kyc-loading">మీరు సేవ్ చేసిన KYC ముసాయిదా లోడ్ అవుతోంది…</main>

  return (
    <main className="kyc-onboarding-page">
      <header className="kyc-topbar">
        <Logo home />
        <nav aria-label="ఖాతా నావిగేషన్"><Link to={workspaceHome}>డాష్‌బోర్డ్</Link><NotificationBell /></nav>
      </header>
      <div className="kyc-shell">
        <Link className="kyc-back" to={workspaceHome}>← డాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి</Link>
        <div className="kyc-heading">
          <p className="kyc-eyebrow">{isLender ? 'రుణదాత నమోదు' : 'రుణగ్రహీత నమోదు'}</p>
          <h1>{isLender ? 'రుణదాత గుర్తింపు & KYC దరఖాస్తు' : 'గుర్తింపు & KYC దరఖాస్తు'}</h1>
          <p>{isLender ? 'మీ రుణదాత ఖాతాను ధృవీకరించడానికి ప్రతి దశను పూర్తి చేయండి. కొనసాగుతున్నప్పుడు మీ పురోగతి సురక్షితంగా సేవ్ అవుతుంది.' : 'మొదటి రుణానికి దరఖాస్తు చేసే ముందు ప్రతి దశను ఒకసారి పూర్తి చేయండి. కొనసాగుతున్నప్పుడు మీ పురోగతి సురక్షితంగా సేవ్ అవుతుంది.'}</p>
        </div>
        {application?.reviewReason && <div className="kyc-review-reason"><strong>సమీక్ష గమనిక:</strong> {application.reviewReason}{application.requiredFixes?.length > 0 && <ul>{application.requiredFixes.map((item) => <li key={item}>{displayCorrectionFix(item)}</li>)}</ul>}</div>}
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {locked ? (
          <section className="kyc-locked-card">
            <strong>KYC స్థితి: {displayStatus(application.status)}</strong>
            <p>{application.status === 'VERIFIED' ? 'మీ గుర్తింపు ధృవీకరించబడింది. ఇప్పుడు రుణ దరఖాస్తు సమర్పించవచ్చు.' : 'నిర్వాహకుడు సమీక్షిస్తున్నందున మీ దరఖాస్తు లాక్ చేయబడింది.'}</p>
            <Link className="kyc-primary-button" to={application.status === 'VERIFIED' ? '/loans/new' : '/borrower/dashboard'}>{application.status === 'VERIFIED' ? 'రుణ దరఖాస్తుకు కొనసాగించండి' : 'డాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి'}</Link>
          </section>
        ) : correctionMode ? (
          <section className="kyc-card kyc-correction-card">
            <div className="kyc-step-title">
              <h2>తిరిగి పంపిన విభాగాలను మాత్రమే నవీకరించండి</h2>
              <p>కోరిన మార్పులను సేవ్ చేసి, రుణ అభ్యర్థనను మళ్లీ సమర్పించే ముందు KYC సమీక్షకు పంపండి.</p>
            </div>
            <div className="kyc-correction-tabs" aria-label="దిద్దుబాటు అవసరమైన విభాగాలు">
              {correctionSteps.map((correctionStep) => (
                <button type="button" className={step === correctionStep ? 'is-current' : ''} key={correctionStep} onClick={() => changeStep(correctionStep)}>
                  {stepNames[correctionStep - 1]}
                </button>
              ))}
            </div>
            {step === 3 && !correctionFixes.includes('SECTION:IDENTITY') ? (
              <div className="kyc-step-content">
                <p className="kyc-step-intro">సమీక్షకుడు ఎంచుకున్న పత్రాలను మాత్రమే మార్చండి.</p>
                {renderDocuments()}
              </div>
            ) : step === 2 ? (
              <div className="kyc-step-content">
                {renderAddress(personal.currentAddress || emptyAddress, 'currentAddress', 'ప్రస్తుత చిరునామా')}
                <label className="kyc-check"><input type="checkbox" checked={Boolean(personal.permanentSameAsCurrent)} onChange={(event) => setPersonal({ ...personal, permanentSameAsCurrent: event.target.checked })} /><span>శాశ్వత చిరునామా ప్రస్తుత చిరునామానే</span></label>
                {!personal.permanentSameAsCurrent && renderAddress(personal.permanentAddress || emptyAddress, 'permanentAddress', 'శాశ్వత చిరునామా')}
              </div>
            ) : renderStep()}
            <div className="kyc-actions">
              <button type="button" className="kyc-secondary-button" disabled={busy || Boolean(uploading)} onClick={saveAndExit}>సేవ్ చేసి తర్వాత కొనసాగించండి</button>
              <button type="button" className="kyc-primary-button" disabled={busy || Boolean(uploading)} onClick={submitApplication}>{busy ? 'సమర్పిస్తోంది…' : 'సవరించిన KYC సమర్పించండి'}</button>
            </div>
          </section>
        ) : (
          <section className="kyc-card">
            <div className="kyc-progress-heading"><span>దశ {step} / 7</span><strong>{stepNames[step - 1]}</strong></div>
            <div className="kyc-progress-track" role="progressbar" aria-label="KYC దరఖాస్తు పురోగతి" aria-valuenow={step} aria-valuemin="1" aria-valuemax="7"><span style={{ width: `${(step / 7) * 100}%` }} /></div>
            <div className="kyc-step-indicators">{stepNames.map((name, index) => <button type="button" key={name} className={index + 1 === step ? 'is-current' : index + 1 < step ? 'is-complete' : ''} onClick={() => index + 1 < step && changeStep(index + 1)} aria-label={`దశ ${index + 1}: ${name}`}>{index + 1}</button>)}</div>
            <div className="kyc-step-title"><h2>{stepNames[step - 1]}</h2><p>{step === 1 ? 'సంప్రదింపు ధృవీకరణ' : `దశ ${step} వివరాలు`}</p></div>
            {renderStep()}
            <div className="kyc-actions">
              <button type="button" className="kyc-secondary-button" disabled={step === 1 || busy} onClick={() => changeStep((current) => Math.max(1, current - 1))}>వెనుకకు</button>
              <button type="button" className="kyc-secondary-button kyc-save-button" disabled={busy} onClick={saveAndExit}>{busy ? 'సేవ్ అవుతోంది…' : 'సేవ్ చేసి తర్వాత కొనసాగించండి'}</button>
              {step < 7
                ? <button type="button" className="kyc-primary-button" disabled={busy || Boolean(uploading) || (step === 1 && (!contactVerification.emailVerified || !contactVerification.phoneVerified))} onClick={continueStep}>{busy ? 'సేవ్ అవుతోంది…' : 'కొనసాగించండి'} <span aria-hidden="true">→</span></button>
                : <button type="button" className="kyc-primary-button" disabled={busy} onClick={submitApplication}>{busy ? 'సమర్పిస్తోంది…' : 'KYC సమీక్షకు సమర్పించండి'}</button>}
            </div>
          </section>
        )}
      </div>
      {cameraType && (
        <div className="kyc-camera-backdrop">
          <section className="kyc-camera-dialog" role="dialog" aria-modal="true" aria-labelledby="kyc-camera-title" aria-describedby="kyc-camera-description">
            <div className="kyc-camera-heading">
              <div>
                <h2 id="kyc-camera-title">{documentTypes.find(([type]) => type === cameraType)?.[1] || 'పత్రం'} ఫోటో తీయండి</h2>
                <p id="kyc-camera-description">స్పష్టమైన ఫోటో తీయడానికి కెమెరా అనుమతి ఇవ్వండి. తీసిన చిత్రం మీ ప్రైవేట్ KYC దరఖాస్తుకు అప్‌లోడ్ అవుతుంది.</p>
              </div>
              <button type="button" className="kyc-camera-close" onClick={closeCamera} aria-label="కెమెరా మూసివేయండి">×</button>
            </div>
            {cameraError && <p className="kyc-camera-error" role="alert">{cameraError}</p>}
            <div className="kyc-camera-preview">
              {cameraStream
                ? <video ref={videoRef} autoPlay muted playsInline aria-label="లైవ్ కెమెరా ప్రివ్యూ" />
                : <p>{cameraBusy ? 'కెమెరా అనుమతి కోసం వేచి ఉంది…' : 'కెమెరా ప్రివ్యూ అందుబాటులో లేదు. ఈ విండోను మూసి ఫైల్ అప్‌లోడ్ చేయవచ్చు.'}</p>}
            </div>
            <div className="kyc-camera-actions">
              <button type="button" className="kyc-primary-button" disabled={!cameraStream || cameraBusy || Boolean(uploading)} onClick={capturePhoto}>
                {cameraBusy ? 'సిద్ధం చేస్తోంది…' : 'ఫోటో తీసి అప్‌లోడ్ చేయండి'}
              </button>
              <button type="button" className="kyc-secondary-button" onClick={closeCamera}>రద్దు చేయండి</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

export default BorrowerOnboardingPage
