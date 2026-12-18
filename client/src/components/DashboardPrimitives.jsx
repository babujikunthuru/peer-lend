import { useEffect, useState } from 'react'

function Card({ as: Element = 'article', className = '', children, ...props }) {
  return (
    <Element className={`ui-card ${className}`.trim()} {...props}>
      {children}
    </Element>
  )
}

function StatCard({ label, value, delta, trend = 'neutral', footer }) {
  const trendClass = trend === 'up' ? 'is-up' : trend === 'down' ? 'is-down' : 'is-neutral'

  return (
    <Card className="ui-stat-card">
      <span className="ui-stat-label">{label}</span>
      <strong className="ui-stat-value">{value}</strong>
      <span className={`ui-stat-delta ${trendClass}`}>
        {delta ?? 'మునుపటి కాలంతో పోలిక లేదు'}
      </span>
      {footer && <span className="ui-stat-footer">{footer}</span>}
    </Card>
  )
}

function CountUpValue({ target, formatValue, duration, prefersReducedMotion }) {
  const [current, setCurrent] = useState(() => (prefersReducedMotion ? target : 0))
  useEffect(() => {
    if (prefersReducedMotion || duration <= 0) return undefined

    let frame = 0
    let startTime
    const animate = (time) => {
      if (startTime === undefined) startTime = time
      const progress = Math.min(1, (time - startTime) / duration)
      const eased = 1 - (1 - progress) ** 3
      setCurrent(target * eased)
      if (progress < 1) frame = window.requestAnimationFrame(animate)
    }
    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [duration, prefersReducedMotion, target])

  return (
    <span className="ui-count-up" aria-live="off">
      <span className="ui-count-up-reserve" aria-hidden="true">{formatValue(target)}</span>
      <span>{formatValue(prefersReducedMotion ? target : current)}</span>
    </span>
  )
}

function CountUp({ value, formatValue = (amount) => String(Math.round(amount)), duration = 1700 }) {
  const numericValue = Number(value)
  const target = Number.isFinite(numericValue) ? numericValue : 0
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => setPrefersReducedMotion(event.matches)
    if (motionPreference.addEventListener) {
      motionPreference.addEventListener('change', updatePreference)
      return () => motionPreference.removeEventListener('change', updatePreference)
    }
    motionPreference.addListener(updatePreference)
    return () => motionPreference.removeListener(updatePreference)
  }, [])

  return (
    <CountUpValue
      key={`${target}:${prefersReducedMotion}:${duration}`}
      target={target}
      formatValue={formatValue}
      duration={duration}
      prefersReducedMotion={prefersReducedMotion}
    />
  )
}

function Badge({ kind = 'status', value }) {
  const normalizedValue = String(value ?? 'unknown').trim().toUpperCase()
  const rawValue = String(value ?? '').trim()
  const classValue = normalizedValue.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const statusLabels = {
    ACTIVE: 'క్రియాశీలం',
    APPROVED: 'ఆమోదించబడింది',
    CANCELLED: 'రద్దు చేయబడింది',
    COMPLETED: 'పూర్తయింది',
    DEFAULTED: 'చెల్లింపులో విఫలం',
    DISBURSED: 'విడుదల చేయబడింది',
    FAILED: 'విఫలమైంది',
    FUNDED: 'నిధులు సమకూరాయి',
    FUNDING: 'నిధుల సమీకరణలో ఉంది',
    IN_PROGRESS: 'ప్రగతిలో ఉంది',
    MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
    OPEN: 'తెరిచి ఉంది',
    OVERDUE: 'గడువు దాటింది',
    PAID: 'చెల్లించబడింది',
    PENDING: 'పెండింగ్‌లో ఉంది',
    PENDING_APPROVAL: 'ఆమోదం కోసం వేచి ఉంది',
    PROCESSING: 'ప్రాసెస్ అవుతోంది',
    REJECTED: 'తిరస్కరించబడింది',
    REFUNDED: 'తిరిగి చెల్లించబడింది',
    REPAID: 'తిరిగి చెల్లించబడింది',
    SETTLED: 'పరిష్కరించబడింది',
    SUBMITTED: 'సమర్పించబడింది',
    SUCCESS: 'విజయవంతం',
    UNDER_REVIEW: 'పరిశీలనలో ఉంది',
    UPCOMING: 'రాబోతోంది',
    UNKNOWN: 'తెలియదు',
    WITHDRAWAL_REQUESTED: 'డబ్బు ఉపసంహరణ అభ్యర్థించబడింది',
  }
  let label
  if (kind === 'grade') {
    label = normalizedValue === 'UNRATED' ? 'రేటింగ్ లేదు' : normalizedValue
  } else {
    label = statusLabels[normalizedValue] || (/[ఀ-౿]/u.test(rawValue) ? rawValue : 'తెలియని స్థితి')
  }

  return (
    <span className={`ui-badge ui-badge--${kind} ui-badge--${classValue}`}>
      {label}
    </span>
  )
}

function Button({
  as: Element = 'button',
  variant = 'default',
  active = false,
  className = '',
  children,
  type = 'button',
  ...props
}) {
  const activeClass = active ? ' is-active' : ''
  const buttonType = Element === 'button' ? type : undefined

  return (
    <Element
      className={`ui-button ui-button--${variant}${activeClass} ${className}`.trim()}
      type={buttonType}
      {...props}
    >
      {children}
    </Element>
  )
}

function ProgressBar({ value, label = 'పురోగతి' }) {
  const numericValue = Number(value)
  const progress = Number.isFinite(numericValue)
    ? Math.min(100, Math.max(0, numericValue))
    : 0

  return (
    <div
      className="ui-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={progress}
    >
      <span className="ui-progress-fill" style={{ width: `${progress}%` }} />
    </div>
  )
}

function DataTable({ columns = [], rows = [], ariaLabel, emptyMessage = 'రికార్డులు అందుబాటులో లేవు.' }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table" aria-label={ariaLabel}>
        <thead>
          <tr>
            {columns.map((column) => <th key={column.key} scope="col">{column.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
            <tr key={row._id || row.id || index}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render ? column.render(row) : row[column.key] ?? '—'}
                </td>
              ))}
            </tr>
          )) : (
            <tr>
              <td className="ui-table-empty" colSpan={Math.max(columns.length, 1)}>{emptyMessage}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export { Badge, Button, Card, CountUp, DataTable, ProgressBar, StatCard }
