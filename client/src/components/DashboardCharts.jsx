const chartWidth = 720
const chartHeight = 250
const chartPadding = { left: 36, right: 12, top: 14, bottom: 34 }

function chartPoints(data) {
  const values = data.map((item) => {
    const value = Number(item.value)
    return Number.isFinite(value) ? Math.max(0, value) : 0
  })
  const maximum = Math.max(1, ...values)
  const plotWidth = chartWidth - chartPadding.left - chartPadding.right
  const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom

  return data.map((item, index) => ({
    ...item,
    value: values[index],
    x: chartPadding.left + (data.length > 1 ? index * plotWidth / (data.length - 1) : plotWidth / 2),
    y: chartPadding.top + plotHeight - (values[index] / maximum) * plotHeight,
  }))
}

function chartGrid() {
  const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom
  return Array.from({ length: 4 }, (_, index) => {
    const y = chartPadding.top + index * plotHeight / 3
    return <line className="ui-chart-grid-line" key={index} x1={chartPadding.left} x2={chartWidth - chartPadding.right} y1={y} y2={y} />
  })
}

function LineChart({ data = [], valueFormatter = (value) => String(value), ariaLabel = 'నెలవారీ విలువలు' }) {
  const points = chartPoints(data)

  if (!points.length) return <p className="ui-chart-empty">చార్ట్ సమాచారం అందుబాటులో లేదు.</p>

  const baseline = chartHeight - chartPadding.bottom
  const linePath = points.map(({ x, y }, index) => `${index ? 'L' : 'M'} ${x} ${y}`).join(' ')
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`

  return (
    <figure className="ui-chart" role="img" aria-label={ariaLabel}>
      <svg className="ui-chart-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" aria-hidden="true">
        {chartGrid()}
        <path className="ui-line-area" d={areaPath} />
        <path className="ui-line-path" d={linePath} />
        {points.map((point) => (
          <g key={point.label}>
            <circle className="ui-line-point" cx={point.x} cy={point.y} r="3" />
            <title>{`${point.label}: ${valueFormatter(point.value)}`}</title>
          </g>
        ))}
        {points.map((point) => (
          <text className="ui-chart-label" key={`label-${point.label}`} x={point.x} y={chartHeight - 8} textAnchor="middle">
            {point.label}
          </text>
        ))}
      </svg>
    </figure>
  )
}

function DonutChart({
  data = [],
  totalLabel = 'రుణాలు',
  ariaLabel = 'ప్రమాద స్థాయి విభజన',
  valueFormatter = (value) => String(value),
}) {
  const total = data.reduce((sum, item) => {
    const value = Number(item.value)
    return sum + (Number.isFinite(value) ? Math.max(0, value) : 0)
  }, 0)
  const circumference = 2 * Math.PI * 44
  const segments = data.reduce((result, item) => {
    const value = Number(item.value)
    const amount = Number.isFinite(value) ? Math.max(0, value) : 0
    const segment = total ? amount / total * circumference : 0

    return segment
      ? {
          offset: result.offset + segment,
          items: [...result.items, { label: item.label, segment, offset: result.offset }],
        }
      : result
  }, { offset: 0, items: [] }).items

  return (
    <div className="ui-donut-layout">
      <figure className="ui-donut-chart" role="img" aria-label={`${ariaLabel}: ${total} ${totalLabel}`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="ui-donut-track" cx="60" cy="60" r="44" />
          {segments.map((item) => {
            return (
              <circle
                className={`ui-donut-segment ui-donut-segment--${String(item.label).toLowerCase()}`}
                key={item.label}
                cx="60"
                cy="60"
                r="44"
                transform="rotate(-90 60 60)"
                strokeDasharray={`${item.segment} ${circumference - item.segment}`}
                strokeDashoffset={-item.offset}
              />
            )
          })}
          <text className="ui-donut-total" x="60" y="58" textAnchor="middle">{total}</text>
          <text className="ui-donut-label" x="60" y="74" textAnchor="middle">{totalLabel}</text>
        </svg>
      </figure>
      <ul className="ui-donut-legend" aria-label="ప్రమాద స్థాయి సంఖ్యలు">
        {data.map((item) => (
          <li key={item.label}>
            <span className={`ui-donut-key ui-donut-key--${String(item.label).toLowerCase()}`} aria-hidden="true" />
            <span>{item.label}</span>
            <strong>{valueFormatter(Number(item.value) || 0, total)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function BarChart({ data = [], valueFormatter = (value) => String(value), ariaLabel = 'ఇటీవలి నెలవారీ విలువలు' }) {
  const points = chartPoints(data)

  if (!points.length) return <p className="ui-chart-empty">చార్ట్ సమాచారం అందుబాటులో లేదు.</p>

  const plotWidth = chartWidth - chartPadding.left - chartPadding.right
  const step = plotWidth / points.length
  const barWidth = Math.min(44, step * 0.62)
  const maximum = Math.max(1, ...points.map((point) => point.value))
  const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom

  return (
    <figure className="ui-chart" role="img" aria-label={ariaLabel}>
      <svg className="ui-chart-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" aria-hidden="true">
        {chartGrid()}
        {points.map((point, index) => {
          const height = point.value / maximum * plotHeight
          const center = chartPadding.left + step * (index + 0.5)
          const x = center - barWidth / 2
          const y = chartPadding.top + plotHeight - height
          return (
            <g key={point.label}>
              <rect
                className="ui-bar"
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(0, height)}
                rx="6"
                opacity={index === points.length - 1 ? 1 : 0.55}
              />
              <title>{`${point.label}: ${valueFormatter(point.value)}`}</title>
              <text className="ui-chart-label" x={center} y={chartHeight - 8} textAnchor="middle">
                {point.label}
              </text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

export { BarChart, DonutChart, LineChart }
