/**
 * Smooth streamline (monotone cubic spline) Token consumption area chart.
 * Supports 24h / 7d / 30d windows down to exact hourly granularity, with
 * All / Department / Personal scope selectors and interactive hover tooltips.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { enterpriseApi } from './enterprise-auth.ts'
import css from './TokenUsageChart.module.css'

export interface ChartDeptOption {
  readonly id: string
  readonly name: string
}

export interface ChartUserOption {
  readonly id: string
  readonly username: string
  readonly display_name: string
}

interface TimeseriesPoint {
  readonly bucket: string
  readonly label: string
  readonly requests: number
  readonly promptTokens: number
  readonly completionTokens: number
  readonly cacheHitTokens: number
  readonly totalTokens: number
  readonly costCny: number
}

interface TimeseriesResponse {
  readonly days: number
  readonly granularity: 'hour' | 'day'
  readonly points: TimeseriesPoint[]
  readonly peakTokens: number
  readonly totalTokens: number
  readonly totalRequests: number
  readonly totalCostCny: number
}

type DaysOption = 1 | 7 | 30
type ScopeMode = 'all' | 'department' | 'user'

function fmtCompactTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0'
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(Math.round(n))
}

function fmtFullTokens(n: number): string {
  return Number(n || 0).toLocaleString()
}

/**
 * Fritsch-Carlson monotone cubic Hermite spline path builder.
 * Guarantees a fluid, streamline curve that never overshoots below the baseline.
 */
function buildMonotonePath(coords: ReadonlyArray<{ x: number; y: number }>): string {
  const n = coords.length
  if (n === 0) return ''
  const first = coords[0]
  if (!first) return ''
  if (n === 1) return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`

  const dxs: number[] = []
  const dys: number[] = []
  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const p0 = coords[i]
    const p1 = coords[i + 1]
    if (!p0 || !p1) continue
    const dx = Math.max(0.0001, p1.x - p0.x)
    const dy = p1.y - p0.y
    dxs.push(dx)
    dys.push(dy)
    slopes.push(dy / dx)
  }

  const tangents: number[] = new Array<number>(n).fill(0)
  tangents[0] = slopes[0] ?? 0
  tangents[n - 1] = slopes[n - 2] ?? 0
  for (let i = 1; i < n - 1; i++) {
    const m0 = slopes[i - 1] ?? 0
    const m1 = slopes[i] ?? 0
    if (m0 * m1 <= 0) {
      tangents[i] = 0
    } else {
      const dx0 = dxs[i - 1] ?? 1
      const dx1 = dxs[i] ?? 1
      const common = dx0 + dx1
      tangents[i] = (3 * common) / ((common + dx1) / m0 + (common + dx0) / m1)
    }
  }

  let d = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = coords[i]
    const p1 = coords[i + 1]
    if (!p0 || !p1) continue
    const dx = dxs[i] ?? 1
    const t0 = tangents[i] ?? 0
    const t1 = tangents[i + 1] ?? 0
    const c1x = p0.x + dx / 3
    const c1y = p0.y + (t0 * dx) / 3
    const c2x = p1.x - dx / 3
    const c2y = p1.y - (t1 * dx) / 3
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`
  }
  return d
}

/**
 * Interactive 30-day hourly Token consumption streamline chart.
 * @param props - organization selectors, optional model filter, and admin flag.
 */
export function TokenUsageChart({
  departments,
  users,
  modelId,
  isSuperAdmin = true,
  refreshKey = 0,
}: {
  readonly departments: readonly ChartDeptOption[]
  readonly users: readonly ChartUserOption[]
  readonly modelId?: string
  readonly isSuperAdmin?: boolean
  readonly refreshKey?: number
}) {
  const [days, setDays] = useState<DaysOption>(7)
  const [granularity, setGranularity] = useState<'hour' | 'day'>('hour')
  const [scope, setScope] = useState<ScopeMode>('all')
  const [selectedDeptId, setSelectedDeptId] = useState('')
  const [selectedUserId, setSelectedUserId] = useState('')
  const [showCacheLine, setShowCacheLine] = useState(true)
  const [data, setData] = useState<TimeseriesResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const loadSeries = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const q = new URLSearchParams({
        days: String(days),
        granularity,
      })
      if (isSuperAdmin) {
        if (scope === 'department' && selectedDeptId) q.set('departmentId', selectedDeptId)
        if (scope === 'user' && selectedUserId) q.set('userId', selectedUserId)
      }
      if (modelId) q.set('modelId', modelId)
      const res = await enterpriseApi<TimeseriesResponse>(`/api/admin/llm/usage/timeseries?${q.toString()}`)
      setData(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [days, granularity, isSuperAdmin, modelId, scope, selectedDeptId, selectedUserId])

  useEffect(() => {
    void loadSeries()
  }, [loadSeries, refreshKey])

  // SVG layout geometry
  const W = 920
  const H = 250
  const padL = 56
  const padR = 18
  const padT = 18
  const padB = 34
  const plotW = W - padL - padR
  const plotH = H - padT - padB

  const points = data?.points ?? []
  const maxVal = useMemo(() => {
    let m = 0
    for (const p of points) {
      if (p.totalTokens > m) m = p.totalTokens
    }
    return m > 0 ? m * 1.12 : 1000
  }, [points])

  const { totalCoords, cacheCoords, totalPath, areaPath, cachePath } = useMemo(() => {
    if (points.length === 0) {
      return { totalCoords: [], cacheCoords: [], totalPath: '', areaPath: '', cachePath: '' }
    }
    const stepX = points.length > 1 ? plotW / (points.length - 1) : 0
    const tCoords = points.map((p, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (p.totalTokens / maxVal) * plotH,
    }))
    const cCoords = points.map((p, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (p.cacheHitTokens / maxVal) * plotH,
    }))
    const tPath = buildMonotonePath(tCoords)
    const firstPt = tCoords[0]
    const lastPt = tCoords[tCoords.length - 1]
    const baseY = padT + plotH
    const aPath = firstPt && lastPt
      ? `${tPath} L ${lastPt.x.toFixed(2)} ${baseY.toFixed(2)} L ${firstPt.x.toFixed(2)} ${baseY.toFixed(2)} Z`
      : ''
    const cPath = buildMonotonePath(cCoords)
    return { totalCoords: tCoords, cacheCoords: cCoords, totalPath: tPath, areaPath: aPath, cachePath: cPath }
  }, [points, maxVal, plotW, plotH])

  const xTicks = useMemo(() => {
    if (points.length === 0) return []
    const count = Math.min(7, points.length)
    const result: Array<{ index: number; x: number; label: string }> = []
    for (let i = 0; i < count; i++) {
      const idx = count === 1 ? 0 : Math.round((i * (points.length - 1)) / (count - 1))
      const pt = points[idx]
      const coord = totalCoords[idx]
      if (!pt || !coord) continue
      const shortLabel = granularity === 'hour' && days === 1
        ? pt.label.slice(6) // HH:00
        : pt.label
      result.push({ index: idx, x: coord.x, label: shortLabel })
    }
    return result
  }, [points, totalCoords, granularity, days])

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
    y: padT + plotH - ratio * plotH,
    label: fmtCompactTokens(maxVal * ratio),
  }))

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (points.length === 0 || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const relX = ((e.clientX - rect.left) / rect.width) * W
    const clamped = Math.max(padL, Math.min(padL + plotW, relX))
    const ratio = (clamped - padL) / plotW
    const idx = Math.round(ratio * (points.length - 1))
    setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)))
  }

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null
  const activeCoord = hoverIdx !== null ? totalCoords[hoverIdx] : null
  const activeCacheCoord = hoverIdx !== null ? cacheCoords[hoverIdx] : null

  return (
    <section className={css.chartCard}>
      <div className={css.chartHeader}>
        <div className={css.chartTitleBlock}>
          <div className={css.chartTitleRow}>
            <span className={css.chartTitle}>Token 消耗流线趋势</span>
            <span className={css.retentionPill}>保留近 30 天 · 精确到小时</span>
          </div>
          <div className={css.chartStats}>
            <span>区间总计 <strong>{fmtCompactTokens(data?.totalTokens ?? 0)}</strong> tok</span>
            <span className={css.dotSep}>·</span>
            <span>峰值 <strong>{fmtCompactTokens(data?.peakTokens ?? 0)}</strong> tok/{granularity === 'hour' ? '时' : '天'}</span>
            <span className={css.dotSep}>·</span>
            <span>调用 <strong>{data?.totalRequests ?? 0}</strong> 次</span>
            <span className={css.dotSep}>·</span>
            <span>预估 <strong>￥{Number(data?.totalCostCny ?? 0).toFixed(4)}</strong></span>
          </div>
        </div>

        <div className={css.controls}>
          {/* Time window pills */}
          <div className={css.segmented}>
            {([
              [1, '近 24 小时'],
              [7, '近 7 天'],
              [30, '近 30 天'],
            ] as const).map(([d, label]) => (
              <button
                key={d}
                type="button"
                className={`${css.segBtn} ${days === d ? css.segBtnActive : ''}`}
                onClick={() => {
                  setDays(d)
                  if (d === 1) setGranularity('hour')
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Hour / Day granularity toggle */}
          <div className={css.segmented}>
            <button
              type="button"
              className={`${css.segBtn} ${granularity === 'hour' ? css.segBtnActive : ''}`}
              onClick={() => { setGranularity('hour') }}
            >
              按小时
            </button>
            <button
              type="button"
              className={`${css.segBtn} ${granularity === 'day' ? css.segBtnActive : ''}`}
              onClick={() => { setGranularity('day') }}
              disabled={days === 1}
            >
              按天
            </button>
          </div>
        </div>
      </div>

      {/* Scope bar: All / By Department / By Person */}
      <div className={css.scopeBar}>
        {isSuperAdmin ? (
          <div className={css.scopeGroup}>
            <div className={css.segmented}>
              <button
                type="button"
                className={`${css.segBtn} ${scope === 'all' ? css.segBtnActive : ''}`}
                onClick={() => { setScope('all') }}
              >
                全公司汇总
              </button>
              <button
                type="button"
                className={`${css.segBtn} ${scope === 'department' ? css.segBtnActive : ''}`}
                onClick={() => { setScope('department') }}
              >
                按部门查看
              </button>
              <button
                type="button"
                className={`${css.segBtn} ${scope === 'user' ? css.segBtnActive : ''}`}
                onClick={() => { setScope('user') }}
              >
                按个人查看
              </button>
            </div>

            {scope === 'department' && (
              <select
                className={css.select}
                value={selectedDeptId}
                onChange={(e) => { setSelectedDeptId(e.target.value) }}
              >
                <option value="">全部部门</option>
                {departments.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}

            {scope === 'user' && (
              <select
                className={css.select}
                value={selectedUserId}
                onChange={(e) => { setSelectedUserId(e.target.value) }}
              >
                <option value="">全部员工</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>{u.display_name} ({u.username})</option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <span className={css.personalHint}>当前显示您本人的 Token 消耗趋势</span>
        )}

        <div className={css.legend}>
          <span className={css.legendItem}>
            <span className={css.swatchTotal} />
            总 Token
          </span>
          <button
            type="button"
            className={`${css.legendBtn} ${showCacheLine ? '' : css.legendBtnOff}`}
            onClick={() => { setShowCacheLine(v => !v) }}
          >
            <span className={css.swatchCache} />
            缓存命中
          </button>
        </div>
      </div>

      {error && <div className={css.errText}>{error}</div>}

      <div className={css.canvasWrap}>
        <svg
          ref={svgRef}
          className={css.svg}
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          preserveAspectRatio="none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => { setHoverIdx(null) }}
        >
          <defs>
            <linearGradient id="tokenAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.28" />
              <stop offset="65%" stopColor="#3b82f6" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="tokenStrokeGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2563eb" />
              <stop offset="50%" stopColor="#4f46e5" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>

          {/* Horizontal dashed gridlines & Y-axis labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padL}
                y1={tick.y}
                x2={padL + plotW}
                y2={tick.y}
                stroke={idx === 0 ? '#d1d5db' : '#eef1f6'}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#9ca3af"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* X-axis labels */}
          {xTicks.map(tick => (
            <text
              key={tick.index}
              x={tick.x}
              y={H - 10}
              textAnchor="middle"
              fontSize="11"
              fill="#9ca3af"
            >
              {tick.label}
            </text>
          ))}

          {/* Area fill */}
          {areaPath && <path d={areaPath} fill="url(#tokenAreaGrad)" />}

          {/* Cache-hit streamline */}
          {showCacheLine && cachePath && (
            <path
              d={cachePath}
              fill="none"
              stroke="#10b981"
              strokeWidth="1.75"
              strokeDasharray="5 4"
              strokeLinecap="round"
              opacity="0.85"
            />
          )}

          {/* Primary total Token streamline */}
          {totalPath && (
            <path
              d={totalPath}
              fill="none"
              stroke="url(#tokenStrokeGrad)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Interactive hover crosshair & glowing dots */}
          {activeCoord && (
            <g>
              <line
                x1={activeCoord.x}
                y1={padT}
                x2={activeCoord.x}
                y2={padT + plotH}
                stroke="#2563eb"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.55"
              />
              {showCacheLine && activeCacheCoord && (
                <circle
                  cx={activeCacheCoord.x}
                  cy={activeCacheCoord.y}
                  r="4"
                  fill="#10b981"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="8"
                fill="#2563eb"
                opacity="0.16"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="4.5"
                fill="#2563eb"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {loading && points.length === 0 && (
          <div className={css.overlayMsg}>正在加载趋势数据…</div>
        )}

        {activePoint && activeCoord && (
          <div
            className={css.tooltip}
            style={{
              left: `${Math.min(72, Math.max(4, (activeCoord.x / W) * 100))}%`,
            }}
          >
            <div className={css.ttTime}>{activePoint.bucket}</div>
            <div className={css.ttRow}>
              <span>总 Token</span>
              <strong>{fmtFullTokens(activePoint.totalTokens)}</strong>
            </div>
            <div className={css.ttRow}>
              <span>输入 / 输出</span>
              <span>{fmtCompactTokens(activePoint.promptTokens)} / {fmtCompactTokens(activePoint.completionTokens)}</span>
            </div>
            <div className={css.ttRow}>
              <span>缓存命中</span>
              <span className={css.ttGreen}>{fmtFullTokens(activePoint.cacheHitTokens)}</span>
            </div>
            <div className={css.ttRow}>
              <span>调用 / 费用</span>
              <span>{activePoint.requests} 次 · ￥{activePoint.costCny.toFixed(4)}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
