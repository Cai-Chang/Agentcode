/**
 * Super-admin Enterprise LLM Gateway, Per-Department/Per-User Token Usage & Cost Analytics,
 * and Quota Management tab rendered inside the Enterprise Console.
 */
import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import clsx from 'clsx'
import { enterpriseApi, resyncEnterpriseGateway, useEnterpriseAuth } from './enterprise-auth.ts'
import { ANNOUNCEMENT_UPDATED_EVENT } from './EnterpriseAnnouncementBanner.tsx'
import { TokenUsageChart } from './TokenUsageChart.tsx'
import css from './KnowledgeBasePanel.module.css'

export interface LlmDeptOption {
  readonly id: string
  readonly name: string
}

export interface LlmUserOption {
  readonly id: string
  readonly username: string
  readonly display_name: string
}

interface LlmModelRow {
  id: string
  displayName: string
  upstreamUrl: string
  upstreamModel: string
  apiKeyMasked: string
  hasApiKey: boolean
  inputPricePerM: number
  outputPricePerM: number
  cacheHitPricePerM: number
  contextWindow: number
  maxTokens: number
  thinkingFormat: string
  reasoningEfforts?: string
  status: 'active' | 'disabled'
}

interface LlmQuotaRow {
  id: string
  scopeType: 'global' | 'department' | 'user'
  scopeId: string
  scopeLabel: string
  dailyTokenLimit: number
  monthlyTokenLimit: number
  monthlyCostLimitCny: number
}

interface UsageSummary {
  totalRequests: number
  promptTokens: number
  completionTokens: number
  cacheHitTokens: number
  totalTokens: number
  totalCostCny: number
}

interface DeptUsageRow {
  departmentId: string
  departmentName: string
  activeUsers: number
  requests: number
  promptTokens: number
  completionTokens: number
  cacheHitTokens: number
  totalTokens: number
  costCny: number
}

interface UserUsageRow {
  userId: string
  username: string
  displayName: string
  departmentId: string
  departmentName: string
  requests: number
  promptTokens: number
  completionTokens: number
  cacheHitTokens: number
  totalTokens: number
  costCny: number
}

interface ModelUsageRow {
  modelId: string
  requests: number
  totalTokens: number
  costCny: number
}

interface AnnouncementRow {
  id: string
  title: string
  content: string
  level: 'update' | 'info' | 'warning'
  status: 'active' | 'archived'
  authorName: string
  createdAt: string
}

type RangeKey = 'today' | '7d' | 'month' | 'all'

const RANGES: ReadonlyArray<{ readonly key: RangeKey; readonly label: string }> = [
  { key: 'today', label: '今日' },
  { key: '7d', label: '近 7 天' },
  { key: 'month', label: '本月' },
  { key: 'all', label: '全部' },
]

const EFFORT_OPTIONS: ReadonlyArray<{ readonly key: string; readonly label: string }> = [
  { key: 'off', label: '关闭' },
  { key: 'minimal', label: '极低' },
  { key: 'low', label: '低' },
  { key: 'medium', label: '中' },
  { key: 'high', label: '高' },
  { key: 'xhigh', label: '极高' },
]

const EFFORT_ORDER = EFFORT_OPTIONS.map(o => o.key)

function inferThinkingFormat(
  levels: readonly string[],
  modelId: string,
  upstreamModel: string,
  upstreamUrl: string,
): string {
  const active = levels.filter(l => l !== 'off')
  if (active.length === 0) return ''
  const hint = `${modelId} ${upstreamModel} ${upstreamUrl}`.toLowerCase()
  const isMultiLevel = active.some(l => l === 'minimal' || l === 'low' || l === 'medium' || l === 'xhigh')
  if (isMultiLevel) {
    if (hint.includes('openrouter')) return 'openrouter'
    return 'openai'
  }
  if (hint.includes('qwen')) {
    return hint.includes('dashscope') ? 'qwen' : 'qwen-chat-template'
  }
  if (hint.includes('deepseek')) return 'deepseek'
  if (hint.includes('glm') || hint.includes('bigmodel') || hint.includes('zhipu')) return 'zai'
  if (hint.includes('openrouter')) return 'openrouter'
  return 'openai'
}

function parseEffortLevels(raw: string | undefined, thinkingFormat: string | undefined): string[] {
  const tokens = typeof raw === 'string'
    ? raw.split(',').map(s => s.split(':')[0]?.trim().toLowerCase() || '').filter(Boolean)
    : []
  const valid = EFFORT_ORDER.filter(k => tokens.includes(k))
  if (valid.length > 0) return valid
  if (!thinkingFormat) return []
  if (thinkingFormat === 'openai' || thinkingFormat === 'openrouter') {
    return ['off', 'low', 'medium', 'high']
  }
  return ['off', 'high']
}

function fmtNum(n: number): string {
  return Number(n || 0).toLocaleString('zh-CN')
}

function fmtCost(n: number): string {
  return `￥${Number(n || 0).toFixed(4)}`
}

/**
 * Render the LLM Gateway configuration, quota controls, and department/user token usage analytics.
 * @param props - organization departments and users for filters and quota selectors.
 * @returns tab content element.
 */
export function LlmGatewayTab({
  departments,
  users,
}: {
  readonly departments: readonly LlmDeptOption[]
  readonly users: readonly LlmUserOption[]
}) {
  const auth = useEnterpriseAuth()
  const [range, setRange] = useState<RangeKey>('month')
  const [filterDeptId, setFilterDeptId] = useState('')
  const [filterModelId, setFilterModelId] = useState('')
  const [chartRefreshKey, setChartRefreshKey] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [models, setModels] = useState<LlmModelRow[]>([])
  const [quotas, setQuotas] = useState<LlmQuotaRow[]>([])
  const [localDepts, setLocalDepts] = useState<LlmDeptOption[]>([])
  const [localUsers, setLocalUsers] = useState<LlmUserOption[]>([])
  const effectiveDepts = localDepts.length > 0 ? localDepts : departments
  const effectiveUsers = localUsers.length > 0 ? localUsers : users
  const [summary, setSummary] = useState<UsageSummary>({
    totalRequests: 0, promptTokens: 0, completionTokens: 0, cacheHitTokens: 0, totalTokens: 0, totalCostCny: 0,
  })
  const [byDept, setByDept] = useState<DeptUsageRow[]>([])
  const [byUser, setByUser] = useState<UserUsageRow[]>([])
  const [byModel, setByModel] = useState<ModelUsageRow[]>([])

  // Model editor form
  const [mId, setMId] = useState('')
  const [mDisplayName, setMDisplayName] = useState('')
  const [mUpstreamUrl, setMUpstreamUrl] = useState('')
  const [mUpstreamModel, setMUpstreamModel] = useState('')
  const [mApiKey, setMApiKey] = useState('')
  const [mInputPrice, setMInputPrice] = useState('0')
  const [mCachePrice, setMCachePrice] = useState('0')
  const [mOutputPrice, setMOutputPrice] = useState('0')
  const [mContextWindow, setMContextWindow] = useState('131072')
  const [mMaxTokens, setMMaxTokens] = useState('16384')
  const [mThinkingFormat, setMThinkingFormat] = useState('')
  const [mEffortLevels, setMEffortLevels] = useState<string[]>([])
  const [mStatus, setMStatus] = useState<'active' | 'disabled'>('active')

  // Quota form
  const [qScopeType, setQScopeType] = useState<'global' | 'department' | 'user'>('department')
  const [qScopeId, setQScopeId] = useState('')
  const [qDailyTokens, setQDailyTokens] = useState('0')
  const [qMonthlyTokens, setQMonthlyTokens] = useState('0')
  const [qMonthlyCost, setQMonthlyCost] = useState('0')

  // Intranet App Update Hosting state
  const [hostedRelease, setHostedRelease] = useState<{
    available: boolean
    version?: string
    filename?: string
    size?: number
    sha256?: string
    releaseNotes?: string
    publishedAt?: string
  }>({ available: false })
  const [upVersion, setUpVersion] = useState('')
  const [upNotes, setUpNotes] = useState('')
  const [upFile, setUpFile] = useState<File | null>(null)
  const [uploadingRelease, setUploadingRelease] = useState(false)

  // Global top-banner announcement publisher state
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([])
  const [annLevel, setAnnLevel] = useState<'update' | 'info' | 'warning'>('update')
  const [annTitle, setAnnTitle] = useState('')
  const [annContent, setAnnContent] = useState('')
  const [publishingAnn, setPublishingAnn] = useState(false)

  // Blue/Green zero-downtime service ops state
  const [svcStatus, setSvcStatus] = useState<{
    blueGreenEnabled: boolean
    activeSlot: string
    activePort: number
    inFlightByPort: Record<string, number>
    workerPid?: number
    uptimeSec?: number
  } | null>(null)
  const [hotswapping, setHotswapping] = useState(false)

  const gatewayBaseUrl = `${auth.hubUrl.replace(/\/+$/, '')}/v1`

  const loadAll = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({ range })
      if (filterDeptId) qs.set('departmentId', filterDeptId)
      if (filterModelId) qs.set('modelId', filterModelId)

      const [modelsRes, quotasRes, usageRes, deptsRes, usersRes, latestRes, annRes, svcRes] = await Promise.all([
        enterpriseApi<{ models: LlmModelRow[] }>('/api/admin/llm/models'),
        enterpriseApi<{ quotas: LlmQuotaRow[] }>('/api/admin/llm/quotas'),
        enterpriseApi<{
          summary: UsageSummary
          byDepartment: DeptUsageRow[]
          byUser: UserUsageRow[]
          byModel: ModelUsageRow[]
        }>(`/api/admin/llm/usage?${qs.toString()}`),
        enterpriseApi<{ departments: Array<{ id: string; name: string; status?: string }> }>('/api/admin/departments'),
        enterpriseApi<{ users: LlmUserOption[] }>('/api/admin/users'),
        enterpriseApi<{
          available: boolean
          version?: string
          filename?: string
          size?: number
          sha256?: string
          releaseNotes?: string
          publishedAt?: string
        }>('/api/app/latest').catch(() => ({ available: false })),
        enterpriseApi<{ announcements: AnnouncementRow[] }>('/api/admin/announcements').catch(() => ({ announcements: [] })),
        enterpriseApi<{
          blueGreenEnabled: boolean
          activeSlot: string
          activePort: number
          inFlightByPort: Record<string, number>
          workerPid?: number
          uptimeSec?: number
        }>('/api/admin/service/status').catch(() => null),
      ])
      setModels(modelsRes.models || [])
      setQuotas(quotasRes.quotas || [])
      setLocalDepts((deptsRes.departments || []).filter(d => d.status !== 'disabled'))
      setLocalUsers(usersRes.users || [])
      setHostedRelease(latestRes)
      setAnnouncements(annRes.announcements || [])
      setSvcStatus(svcRes)
      setSummary(usageRes.summary)
      setByDept(usageRes.byDepartment || [])
      setByUser(usageRes.byUser || [])
      setByModel(usageRes.byModel || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [range, filterDeptId, filterModelId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleSaveModel = async (): Promise<void> => {
    if (!mId.trim() || !mUpstreamUrl.trim()) {
      setError('请填写模型 ID 和上游接口地址')
      return
    }
    setError('')
    setNotice('')
    const orderedEfforts = EFFORT_ORDER.filter(k => mEffortLevels.includes(k))
    const hasActiveThinking = orderedEfforts.some(k => k !== 'off')
    const effectiveFormat = hasActiveThinking
      ? (mThinkingFormat || inferThinkingFormat(orderedEfforts, mId.trim(), mUpstreamModel.trim(), mUpstreamUrl.trim()))
      : ''
    const effectiveEfforts = hasActiveThinking ? orderedEfforts.join(',') : ''
    try {
      await enterpriseApi('/api/admin/llm/models', {
        method: 'POST',
        body: JSON.stringify({
          id: mId.trim(),
          displayName: mDisplayName.trim() || mId.trim(),
          upstreamUrl: mUpstreamUrl.trim(),
          upstreamModel: mUpstreamModel.trim() || mId.trim(),
          apiKey: mApiKey.trim(),
          inputPricePerM: Number(mInputPrice || 0),
          cacheHitPricePerM: Number(mCachePrice || 0),
          outputPricePerM: Number(mOutputPrice || 0),
          contextWindow: Number(mContextWindow || 131072),
          maxTokens: Number(mMaxTokens || 16384),
          thinkingFormat: effectiveFormat,
          reasoningEfforts: effectiveEfforts,
          status: mStatus,
        }),
      })
      setNotice('模型配置已保存并立即生效')
      setMId('')
      setMDisplayName('')
      setMUpstreamUrl('')
      setMUpstreamModel('')
      setMApiKey('')
      setMInputPrice('0')
      setMCachePrice('0')
      setMOutputPrice('0')
      setMContextWindow('131072')
      setMMaxTokens('16384')
      setMThinkingFormat('')
      setMEffortLevels([])
      setMStatus('active')
      resyncEnterpriseGateway()
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleEditModel = (row: LlmModelRow): void => {
    setMId(row.id)
    setMDisplayName(row.displayName)
    setMUpstreamUrl(row.upstreamUrl)
    setMUpstreamModel(row.upstreamModel)
    setMApiKey('')
    setMInputPrice(String(row.inputPricePerM))
    setMCachePrice(String(row.cacheHitPricePerM))
    setMOutputPrice(String(row.outputPricePerM))
    setMContextWindow(String(row.contextWindow || 131072))
    setMMaxTokens(String(row.maxTokens || 16384))
    const parsedLevels = parseEffortLevels(row.reasoningEfforts, row.thinkingFormat)
    const autoFmt = inferThinkingFormat(parsedLevels, row.id, row.upstreamModel, row.upstreamUrl)
    setMEffortLevels(parsedLevels)
    setMThinkingFormat(row.thinkingFormat && row.thinkingFormat !== autoFmt ? row.thinkingFormat : '')
    setMStatus(row.status)
    setNotice(`正在编辑模型 ${row.id}（API Key 留空则保持服务端原密钥不变）`)
  }

  const handleDeleteModel = async (id: string): Promise<void> => {
    if (!window.confirm(`确认删除网关模型 "${id}"？`)) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/llm/models/${encodeURIComponent(id)}`, { method: 'DELETE' })
      setNotice('模型已删除')
      resyncEnterpriseGateway()
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSaveQuota = async (): Promise<void> => {
    if (qScopeType !== 'global' && !qScopeId) {
      setError('请选择配额适用的部门或员工')
      return
    }
    setError('')
    setNotice('')
    try {
      await enterpriseApi('/api/admin/llm/quotas', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: qScopeType,
          scopeId: qScopeType === 'global' ? 'default' : qScopeId,
          dailyTokenLimit: Number(qDailyTokens || 0),
          monthlyTokenLimit: Number(qMonthlyTokens || 0),
          monthlyCostLimitCny: Number(qMonthlyCost || 0),
        }),
      })
      setNotice('配额策略已保存并立即生效')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteQuota = async (id: string): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/llm/quotas/${encodeURIComponent(id)}`, { method: 'DELETE' })
      setNotice('配额规则已移除')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    setError('')
    try {
      const qs = new URLSearchParams({ range })
      if (filterDeptId) qs.set('departmentId', filterDeptId)
      if (filterModelId) qs.set('modelId', filterModelId)
      const base = auth.hubUrl.replace(/\/+$/, '')
      const res = await fetch(`${base}/api/admin/llm/usage/export?${qs.toString()}`, {
        headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {},
      })
      if (!res.ok) throw new Error(`导出失败 (HTTP ${res.status})`)
      const blob = await res.blob()
      const dlUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = dlUrl
      a.download = `llm-usage-${range}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(dlUrl)
      setNotice('CSV 对账报表已导出')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCopyGateway = (): void => {
    void navigator.clipboard?.writeText(gatewayBaseUrl)
    setNotice(`已复制统一网关地址：${gatewayBaseUrl}`)
  }

  const handlePublishAnnouncement = async (): Promise<void> => {
    if (!annTitle.trim()) {
      setError('请填写全员通知标题')
      return
    }
    setPublishingAnn(true)
    setError('')
    setNotice('')
    try {
      await enterpriseApi('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle.trim(),
          content: annContent.trim(),
          level: annLevel,
        }),
      })
      setNotice('全员顶部通知已发布，所有在线员工将在 30 秒内收到提醒')
      setAnnTitle('')
      setAnnContent('')
      window.dispatchEvent(new CustomEvent(ANNOUNCEMENT_UPDATED_EVENT))
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPublishingAnn(false)
    }
  }

  const handleWithdrawAnnouncement = async (id: string): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' })
      setNotice('通知已撤回下线')
      window.dispatchEvent(new CustomEvent(ANNOUNCEMENT_UPDATED_EVENT))
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleHotswapService = async (): Promise<void> => {
    if (!window.confirm('确认执行企业服务端「蓝绿零停机热切换」？\n正在进行的员工对话不会中断，新请求将在 2 秒内平滑切换至新实例。')) {
      return
    }
    setHotswapping(true)
    setError('')
    setNotice('')
    try {
      await enterpriseApi<{ ok: boolean; output?: string }>('/api/admin/service/hotswap', { method: 'POST' })
      setNotice('零停机热切换成功！新实例已接管流量，旧实例正在优雅排空退出。')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setHotswapping(false)
    }
  }

  const handleUploadIntranetRelease = async (): Promise<void> => {
    if (!upVersion.trim() || !upFile) {
      setError('请填写发布版本号（如 1.5.0）并选择 Windows .exe 安装包')
      return
    }
    setUploadingRelease(true)
    setError('')
    setNotice('')
    try {
      const qs = new URLSearchParams({
        version: upVersion.trim(),
        filename: upFile.name,
        notes: upNotes.trim(),
      })
      const base = auth.hubUrl.replace(/\/+$/, '')
      const res = await fetch(`${base}/api/admin/app/upload?${qs.toString()}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: upFile,
      })
      const data = await res.json().catch(() => ({})) as { ok?: boolean; message?: string }
      if (!res.ok) throw new Error(data.message || `上传失败 (HTTP ${String(res.status)})`)
      setNotice(`内网更新包 v${upVersion.trim()} 已发布！全员点击「应用 → 检查更新…」即可高速自动更新。`)
      setUpVersion('')
      setUpNotes('')
      setUpFile(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setUploadingRelease(false)
    }
  }

  return (
    <>
      {error && <div className={css.error}>{error}</div>}
      {notice && <div className={css.badge}>{notice}</div>}

      {/* Card 0: 30-Day Hourly Streamline Token Usage Chart */}
      <TokenUsageChart
        departments={effectiveDepts}
        users={effectiveUsers}
        modelId={filterModelId}
        isSuperAdmin={true}
        refreshKey={chartRefreshKey}
      />

      {/* Card 1: Usage Overview & Finance Reconciliation */}
      <div className={css.card}>
        <div className={css.row} style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 className={css.sectionTitle} style={{ margin: 0 }}>Token 用量与费用对账</h3>
          <div className={css.row}>
            <div className={css.rangePills}>
              {RANGES.map(item => (
                <button
                  key={item.key}
                  type="button"
                  className={clsx(css.rangePill, range === item.key && css.rangePillActive)}
                  onClick={() => { setRange(item.key) }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <select
              className={css.input}
              value={filterDeptId}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => { setFilterDeptId(e.target.value) }}
            >
              <option value="">全部部门</option>
              {effectiveDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select
              className={css.input}
              value={filterModelId}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => { setFilterModelId(e.target.value) }}
            >
              <option value="">全部模型</option>
              {models.map(m => <option key={m.id} value={m.id}>{m.displayName} ({m.id})</option>)}
            </select>
            <button type="button" className={css.btn} disabled={loading} onClick={() => { setChartRefreshKey(k => k + 1); void loadAll() }}>
              {loading ? '刷新中...' : '刷新'}
            </button>
            <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleExportCsv() }}>
              导出 CSV 报表
            </button>
          </div>
        </div>

        <div className={css.kpiGrid}>
          <div className={css.kpiCard}>
            <span className={css.kpiLabel}>总调用次数</span>
            <span className={css.kpiValue}>{fmtNum(summary.totalRequests)}</span>
            <span className={css.kpiSub}>
              在线 {models.filter(m => m.status === 'active').length} 个 · 区间涉及 {byModel.length} 个
            </span>
          </div>
          <div className={css.kpiCard}>
            <span className={css.kpiLabel}>总 Token 消耗</span>
            <span className={css.kpiValue}>{fmtNum(summary.totalTokens)}</span>
            <span className={css.kpiSub}>输入 {fmtNum(summary.promptTokens)} / 输出 {fmtNum(summary.completionTokens)}</span>
          </div>
          <div className={css.kpiCard}>
            <span className={css.kpiLabel}>缓存命中 Tokens</span>
            <span className={css.kpiValue}>{fmtNum(summary.cacheHitTokens)}</span>
            <span className={css.kpiSub}>云端 KV Cache 自动按优惠价核算</span>
          </div>
          <div className={css.kpiCard}>
            <span className={css.kpiLabel}>累计预估费用</span>
            <span className={css.kpiValue}>{fmtCost(summary.totalCostCny)}</span>
            <span className={css.kpiSub}>按模型单价实时统计</span>
          </div>
        </div>

        <h4 style={{ margin: '10px 0 6px', fontSize: 13 }}>按部门汇总</h4>
        <table className={css.table}>
          <thead>
            <tr>
              <th>部门</th>
              <th>活跃人数</th>
              <th>调用次数</th>
              <th>输入 Tokens</th>
              <th>缓存命中</th>
              <th>输出 Tokens</th>
              <th>总 Tokens</th>
              <th>预估费用</th>
            </tr>
          </thead>
          <tbody>
            {byDept.length === 0 ? (
              <tr><td colSpan={8} className={css.muted}>当前时间范围内暂无通过企业网关产生的调用记录</td></tr>
            ) : byDept.map(row => (
              <tr key={`${row.departmentId}:${row.departmentName}`}>
                <td><strong>{row.departmentName}</strong></td>
                <td>{row.activeUsers}</td>
                <td>{fmtNum(row.requests)}</td>
                <td>{fmtNum(row.promptTokens)}</td>
                <td>{fmtNum(row.cacheHitTokens)}</td>
                <td>{fmtNum(row.completionTokens)}</td>
                <td><strong>{fmtNum(row.totalTokens)}</strong></td>
                <td>{fmtCost(row.costCny)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h4 style={{ margin: '16px 0 6px', fontSize: 13 }}>按员工明细（含所属部门）</h4>
        <table className={css.table}>
          <thead>
            <tr>
              <th>员工</th>
              <th>所属部门</th>
              <th>调用次数</th>
              <th>输入 Tokens</th>
              <th>缓存命中</th>
              <th>输出 Tokens</th>
              <th>总 Tokens</th>
              <th>预估费用</th>
            </tr>
          </thead>
          <tbody>
            {byUser.length === 0 ? (
              <tr><td colSpan={8} className={css.muted}>暂无个人消耗明细</td></tr>
            ) : byUser.map(row => (
              <tr key={`${row.userId}:${row.departmentId}`}>
                <td><strong>{row.displayName}</strong> <span className={css.muted}>({row.username})</span></td>
                <td>{row.departmentName}</td>
                <td>{fmtNum(row.requests)}</td>
                <td>{fmtNum(row.promptTokens)}</td>
                <td>{fmtNum(row.cacheHitTokens)}</td>
                <td>{fmtNum(row.completionTokens)}</td>
                <td><strong>{fmtNum(row.totalTokens)}</strong></td>
                <td>{fmtCost(row.costCny)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Card 2: Unified Model Gateway Configuration */}
      <div className={css.card}>
        <h3 className={css.sectionTitle}>统一模型网关配置（内网 / 云端模型）</h3>
        <div className={css.gatewayBanner}>
          <span>
            <strong>企业模型网关地址：</strong><code>{gatewayBaseUrl}</code>
            {' '}（员工使用登录后的企业 Token 鉴权，真实云端 API Key 仅存服务端，永不下发到员工电脑）
          </span>
          <button type="button" className={css.btn} onClick={handleCopyGateway}>复制网关地址</button>
        </div>

        <div className={css.formGrid}>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>对外模型 ID</span>
            <input className={css.input} placeholder="如 deepseek-chat / Qwen4-35B-A3B" value={mId} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMId(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>显示名称</span>
            <input className={css.input} placeholder="如 云端模型 / 内网 Qwen4" value={mDisplayName} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMDisplayName(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>上游接口地址 (Base URL)</span>
            <input className={css.input} placeholder="如 https://api.xxx.com/v1" value={mUpstreamUrl} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMUpstreamUrl(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>上游真实模型名</span>
            <input className={css.input} placeholder="留空默认同对外模型 ID" value={mUpstreamModel} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMUpstreamModel(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>服务端 API Key（编辑留空不变）</span>
            <input className={css.input} type="password" placeholder="仅保存于服务端，永不下发员工端" value={mApiKey} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMApiKey(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>输入单价（元 / 百万 Tokens）</span>
            <input className={css.input} type="number" step="0.01" value={mInputPrice} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMInputPrice(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>缓存命中单价（元 / 百万 Tokens）</span>
            <input className={css.input} type="number" step="0.01" value={mCachePrice} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMCachePrice(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>输出单价（元 / 百万 Tokens）</span>
            <input className={css.input} type="number" step="0.01" value={mOutputPrice} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMOutputPrice(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>上下文窗口 (Tokens)</span>
            <input className={css.input} type="number" value={mContextWindow} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMContextWindow(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>最大输出 (Tokens)</span>
            <input className={css.input} type="number" value={mMaxTokens} onChange={(e: ChangeEvent<HTMLInputElement>) => { setMMaxTokens(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>状态</span>
            <select className={css.input} value={mStatus} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setMStatus(e.target.value as 'active' | 'disabled') }}>
              <option value="active">启用（active）</option>
              <option value="disabled">停用（disabled）</option>
            </select>
          </label>
          <div className={css.effortPanel}>
            <div className={css.effortHeader}>
              <span className={css.fieldLabel}>思考档位参数（点选该模型支持的档位；全不选或仅选关闭 = 普通对话模型）</span>
              {mEffortLevels.length > 0 && (
                <button
                  type="button"
                  className={css.btn}
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => { setMEffortLevels([]); setMThinkingFormat('') }}
                >
                  清空
                </button>
              )}
            </div>
            <div className={css.effortChips}>
              {EFFORT_OPTIONS.map((opt) => {
                const active = mEffortLevels.includes(opt.key)
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={clsx(css.effortChip, active && css.effortChipActive)}
                    onClick={() => {
                      setMEffortLevels(prev => (
                        prev.includes(opt.key)
                          ? prev.filter(k => k !== opt.key)
                          : EFFORT_ORDER.filter(k => k === opt.key || prev.includes(k))
                      ))
                    }}
                  >
                    <span>{opt.label}</span>
                    <span className={css.effortCode}>{opt.key}</span>
                  </button>
                )
              })}
            </div>
            <div className={css.effortMeta}>
              <span>
                {mEffortLevels.some(k => k !== 'off')
                  ? `已选参数：${EFFORT_ORDER.filter(k => mEffortLevels.includes(k)).join(', ')}`
                  : '未启用思考模式（普通对话模型）'}
              </span>
              {mEffortLevels.some(k => k !== 'off') && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>底层协议：</span>
                  <select
                    className={css.effortProtoSelect}
                    value={mThinkingFormat}
                    onChange={(e: ChangeEvent<HTMLSelectElement>) => { setMThinkingFormat(e.target.value) }}
                  >
                    <option value="">
                      自动识别（当前：{inferThinkingFormat(mEffortLevels, mId, mUpstreamModel, mUpstreamUrl) || 'openai'}）
                    </option>
                    <option value="openai">openai（reasoning_effort）</option>
                    <option value="qwen-chat-template">qwen-chat-template（enable_thinking）</option>
                    <option value="qwen">qwen（DashScope）</option>
                    <option value="deepseek">deepseek</option>
                    <option value="openrouter">openrouter</option>
                    <option value="zai">zai（智谱）</option>
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>
        <div className={css.row} style={{ marginBottom: 14 }}>
          <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleSaveModel() }}>
            保存模型配置
          </button>
        </div>

        <table className={css.table}>
          <thead>
            <tr>
              <th>模型 ID / 名称</th>
              <th>上游接口</th>
              <th>服务端密钥</th>
              <th>单价（元/百万Tokens）</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {models.map(m => (
              <tr key={m.id}>
                <td>
                  <strong>{m.id}</strong>
                  <div className={css.muted}>{m.displayName}</div>
                  {(() => {
                    const lvls = parseEffortLevels(m.reasoningEfforts, m.thinkingFormat)
                    if (!lvls.some(k => k !== 'off')) return null
                    return (
                      <div className={css.muted} style={{ fontSize: 11, marginTop: 2 }}>
                        思考档位：{lvls.join(' / ')}
                      </div>
                    )
                  })()}
                </td>
                <td>{m.upstreamUrl}<div className={css.muted}>upstream: {m.upstreamModel}</div></td>
                <td><code>{m.hasApiKey ? m.apiKeyMasked : '无密钥'}</code></td>
                <td>入 ￥{m.inputPricePerM} / 缓 ￥{m.cacheHitPricePerM} / 出 ￥{m.outputPricePerM}</td>
                <td><span className={css.badge}>{m.status}</span></td>
                <td>
                  <div className={css.row}>
                    <button type="button" className={css.btn} onClick={() => { handleEditModel(m) }}>编辑</button>
                    <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDeleteModel(m.id) }}>删除</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Card 3: Quota Management */}
      <div className={css.card}>
        <h3 className={css.sectionTitle}>部门 / 个人额度配额控制</h3>
        <div className={css.formGrid}>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>配额适用范围</span>
            <select
              className={css.input}
              value={qScopeType}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => {
                setQScopeType(e.target.value as 'global' | 'department' | 'user')
                setQScopeId('')
              }}
            >
              <option value="department">按部门限额</option>
              <option value="user">按员工限额</option>
              <option value="global">全公司默认单人上限</option>
            </select>
          </label>
          {qScopeType === 'department' && (
            <label className={css.fieldGroup}>
              <span className={css.fieldLabel}>目标部门</span>
              <select
                className={css.input}
                value={qScopeId}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => { setQScopeId(e.target.value) }}
              >
                <option value="">选择部门...</option>
                {effectiveDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          )}
          {qScopeType === 'user' && (
            <label className={css.fieldGroup}>
              <span className={css.fieldLabel}>目标员工</span>
              <select
                className={css.input}
                value={qScopeId}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => { setQScopeId(e.target.value) }}
              >
                <option value="">选择员工...</option>
                {effectiveUsers.map(u => <option key={u.id} value={u.id}>{u.display_name} ({u.username})</option>)}
              </select>
            </label>
          )}
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>每日 Token 上限（0=不限）</span>
            <input className={css.input} type="number" value={qDailyTokens} onChange={(e: ChangeEvent<HTMLInputElement>) => { setQDailyTokens(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>每月 Token 上限（0=不限）</span>
            <input className={css.input} type="number" value={qMonthlyTokens} onChange={(e: ChangeEvent<HTMLInputElement>) => { setQMonthlyTokens(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>每月费用上限 ￥（0=不限）</span>
            <input className={css.input} type="number" step="1" value={qMonthlyCost} onChange={(e: ChangeEvent<HTMLInputElement>) => { setQMonthlyCost(e.target.value) }} />
          </label>
        </div>
        <div className={css.row} style={{ marginBottom: 14 }}>
          <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleSaveQuota() }}>
            保存配额策略
          </button>
        </div>

        <table className={css.table}>
          <thead>
            <tr>
              <th>适用范围</th>
              <th>每日 Token 上限</th>
              <th>每月 Token 上限</th>
              <th>每月预算上限</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {quotas.length === 0 ? (
              <tr><td colSpan={5} className={css.muted}>当前未设置限额（所有账号无限制）</td></tr>
            ) : quotas.map(q => (
              <tr key={q.id}>
                <td><strong>{q.scopeLabel}</strong></td>
                <td>{q.dailyTokenLimit > 0 ? fmtNum(q.dailyTokenLimit) : '不限'}</td>
                <td>{q.monthlyTokenLimit > 0 ? fmtNum(q.monthlyTokenLimit) : '不限'}</td>
                <td>{q.monthlyCostLimitCny > 0 ? `￥${q.monthlyCostLimitCny.toFixed(2)}` : '不限'}</td>
                <td>
                  <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDeleteQuota(q.id) }}>删除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Card 4: Intranet Desktop Installer Hosting (Dual-Channel Auto-Update) */}
      <div className={css.card}>
        <h3 className={css.sectionTitle}>客户端内网更新包托管（内网极速 + GitHub 直连双通道）</h3>
        <div className={css.gatewayBanner}>
          <span>
            {hostedRelease.available
              ? (
                <>
                  <strong>当前内网已发布版本：</strong>v{hostedRelease.version}
                  {' '}（{hostedRelease.filename}，{hostedRelease.size ? `${(hostedRelease.size / 1024 / 1024).toFixed(1)} MB` : ''}）
                </>
              )
              : '当前内网暂未托管安装包（客户端「检查更新…」将自动回退至 GitHub 直连通道）'}
          </span>
        </div>
        <div className={css.formGrid}>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>新版本号（如 1.5.0）</span>
            <input className={css.input} placeholder="例如 1.5.0" value={upVersion} onChange={(e: ChangeEvent<HTMLInputElement>) => { setUpVersion(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>更新说明</span>
            <input className={css.input} placeholder="简述本次更新内容..." value={upNotes} onChange={(e: ChangeEvent<HTMLInputElement>) => { setUpNotes(e.target.value) }} />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>选择 Windows 安装包 (.exe)</span>
            <input className={css.input} type="file" accept=".exe" onChange={(e: ChangeEvent<HTMLInputElement>) => { setUpFile(e.target.files?.[0] ?? null) }} />
          </label>
        </div>
        <div className={css.row}>
          <button
            type="button"
            className={clsx(css.btn, css.btnPrimary)}
            disabled={uploadingRelease}
            onClick={() => { void handleUploadIntranetRelease() }}
          >
            {uploadingRelease ? '正在上传至内网服务器...' : '上传并发布内网更新'}
          </button>
        </div>
      </div>

      {/* Card 5: Global Top-Banner Announcement Publisher */}
      <div className={css.card}>
        <h3 className={css.sectionTitle}>全员顶部弹窗通知（版本发布 / Bug 修复提醒）</h3>
        <div className={css.formGrid}>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>通知类型</span>
            <select
              className={css.input}
              value={annLevel}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => { setAnnLevel(e.target.value as 'update' | 'info' | 'warning') }}
            >
              <option value="update">版本更新（蓝青胶囊）</option>
              <option value="info">普通通知（天蓝胶囊）</option>
              <option value="warning">重要提醒（琥珀胶囊）</option>
            </select>
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>通知标题</span>
            <input
              className={css.input}
              placeholder="如：v1.5.9 已发布：修复新机默认模型预选"
              value={annTitle}
              onChange={(e: ChangeEvent<HTMLInputElement>) => { setAnnTitle(e.target.value) }}
            />
          </label>
          <label className={css.fieldGroup}>
            <span className={css.fieldLabel}>补充说明（可选）</span>
            <input
              className={css.input}
              placeholder="如：请点击顶部「应用 → 检查更新…」一键升级"
              value={annContent}
              onChange={(e: ChangeEvent<HTMLInputElement>) => { setAnnContent(e.target.value) }}
            />
          </label>
        </div>
        <div className={css.row} style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={clsx(css.btn, css.btnPrimary)}
            disabled={publishingAnn}
            onClick={() => { void handlePublishAnnouncement() }}
          >
            {publishingAnn ? '正在发布...' : '发布全员通知'}
          </button>
        </div>

        <table className={css.table}>
          <thead>
            <tr>
              <th>类型</th>
              <th>通知内容</th>
              <th>发布时间</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {announcements.length === 0 ? (
              <tr><td colSpan={5} className={css.muted}>暂无已发布的全员通知</td></tr>
            ) : announcements.map(a => (
              <tr key={a.id}>
                <td>{a.level === 'warning' ? '重要提醒' : a.level === 'info' ? '系统通知' : '版本更新'}</td>
                <td>
                  <strong>{a.title}</strong>
                  {a.content && <div className={css.muted}>{a.content}</div>}
                </td>
                <td className={css.muted}>{a.createdAt}</td>
                <td><span className={css.badge}>{a.status === 'active' ? '生效中' : '已撤回'}</span></td>
                <td>
                  {a.status === 'active' && (
                    <button
                      type="button"
                      className={clsx(css.btn, css.btnDanger)}
                      onClick={() => { void handleWithdrawAnnouncement(a.id) }}
                    >
                      撤回
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Card 6: Blue/Green Zero-Downtime Service Hot-Swap */}
      <div className={css.card}>
        <h3 className={css.sectionTitle}>企业服务端零停机热切换（蓝绿双实例运维）</h3>
        <div className={css.gatewayBanner}>
          <span>
            {svcStatus?.blueGreenEnabled
              ? (
                <>
                  <strong>当前服役槽位：</strong>
                  {svcStatus.activeSlot === 'blue' ? '蓝槽 (blue · 18781)' : '绿槽 (green · 18782)'}
                  {' · '}
                  <strong>活跃连接：</strong>
                  蓝 {svcStatus.inFlightByPort['18781'] ?? 0} / 绿 {svcStatus.inFlightByPort['18782'] ?? 0}
                  {svcStatus.workerPid ? ` · PID ${svcStatus.workerPid}` : ''}
                </>
              )
              : '当前服务端未启用蓝绿代理或正在刷新状态'}
          </span>
          <div className={css.row}>
            <button type="button" className={css.btn} onClick={() => { void loadAll() }}>
              刷新状态
            </button>
            <button
              type="button"
              className={clsx(css.btn, css.btnPrimary)}
              disabled={hotswapping || !svcStatus?.blueGreenEnabled}
              onClick={() => { void handleHotswapService() }}
            >
              {hotswapping ? '正在零停机切流...' : '一键零停机平滑重启 / 切流'}
            </button>
          </div>
        </div>
        <div className={css.muted} style={{ fontSize: 12 }}>
          更新服务器代码后，点击上方按钮即可在备用槽位启动新实例并毫秒级切流；正在流式对话的同事会留在原实例自然完成，全员 0 报错、无需停服。
        </div>
      </div>
    </>
  )
}
