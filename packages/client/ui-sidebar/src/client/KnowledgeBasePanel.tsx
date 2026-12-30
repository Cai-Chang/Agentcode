/** Native Enterprise Knowledge Base & Scalable Organization/Permission Admin Console inside Beiliande Desktop. */
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@bld/bld-client-ui-slots/client'
import {
  enterpriseApi,
  logoutEnterprise,
  openEnterpriseLoginModal,
  useEnterpriseAuth,
} from './enterprise-auth.ts'
import { LlmGatewayTab } from './LlmGatewayTab.tsx'
import { TokenUsageChart } from './TokenUsageChart.tsx'
import css from './KnowledgeBasePanel.module.css'

interface AccessibleKb {
  id: string
  name: string
  description: string
  visibility: string
  ownerName: string
  docCount: number
}

interface RequestableKb {
  id: string
  name: string
  description: string
  ownerName: string
  pendingRequestId: string | null
}

interface SearchHit {
  chunkId: string
  kbName: string
  docTitle: string
  version: number
  section: string
  snippet: string
  score: number
}

interface AccessReqRow {
  id: string
  kb_name: string
  applicant_name?: string
  reason: string
  duration_days: number
  status: string
  review_note?: string | null
  created_at: string
}

interface GrantRow {
  id: string
  user_name: string
  kb_name: string
  status: string
  expires_at: string | null
}

interface DocRow {
  id: string
  title: string
  file_type: string
  version: number
  chunk_count: number
  effective_date: string
  status: string
}

interface SnapshotRow {
  id: string
  kb_id: string
  version_num: number
  summary: string
  doc_count: number
  created_at: string
  created_by_name: string
}

interface ConflictDoc {
  id: string
  title: string
  version: number
  effectiveDate: string
  similarity: number
}

interface AdminKbRow {
  id: string
  name: string
  description: string
  visibility: 'public' | 'discoverable' | 'hidden'
  owner_user_id: string
  owner_name: string
  status: 'active' | 'disabled' | string
  doc_count: number
  deptAllow: string[]
  userAllow: string[]
  userDeny: string[]
}

interface AdminDeptRow {
  id: string
  name: string
  status: string
  member_count: number
}

interface AdminUserRow {
  id: string
  username: string
  display_name: string
  role: 'member' | 'kb_admin' | 'super_admin'
  status: string
  departments: Array<{ id: string; name: string }>
}

interface AuditRow {
  id: number
  created_at: string
  actor_id: string | null
  action: string
  target_type: string
  target_id: string
  result: string
  meta_json: string
}

type TabKey = 'kbs' | 'reqs' | 'approvals' | 'manageKbs' | 'org' | 'llmGateway' | 'audit'

const USERS_PAGE_SIZE = 10

function matchUserQuery(u: AdminUserRow, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  if (u.display_name.toLowerCase().includes(q)) return true
  if (u.username.toLowerCase().includes(q)) return true
  return u.departments.some(d => d.name.toLowerCase().includes(q))
}

/**
 * Render the native Enterprise Knowledge Base workspace (KB search, requests, approvals, KB matrix).
 * @param props - Localized dictionary helper from the sidebar namespace.
 * @returns The full-pane enterprise knowledge base workspace.
 */
export function KnowledgeBasePanel({ t }: PropsLocale<'sidebar'>) {
  return <EnterpriseWorkspacePanel t={t} mode="kb" />
}

/**
 * Render the separated Enterprise Management Console (LLM Gateway & 30d Token Analytics, Org/Users, Audit Logs).
 * @param props - Localized dictionary helper from the sidebar namespace.
 * @returns The full-pane enterprise management console.
 */
export function EnterpriseAdminPanel({ t }: PropsLocale<'sidebar'>) {
  return <EnterpriseWorkspacePanel t={t} mode="admin" />
}

function EnterpriseWorkspacePanel({ t, mode }: PropsLocale<'sidebar'> & { readonly mode: 'kb' | 'admin' }) {
  const auth = useEnterpriseAuth()
  const { user } = auth
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<TabKey>(mode === 'admin' ? 'llmGateway' : 'kbs')

  // Employee state
  const [accessible, setAccessible] = useState<AccessibleKb[]>([])
  const [requestable, setRequestable] = useState<RequestableKb[]>([])
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searchedCount, setSearchedCount] = useState(0)
  const [myReqs, setMyReqs] = useState<AccessReqRow[]>([])
  const [requestDraft, setRequestDraft] = useState<{ kbId: string; kbName: string; reason: string; days: string } | null>(null)

  // Admin state
  const [adminReqs, setAdminReqs] = useState<AccessReqRow[]>([])
  const [grants, setGrants] = useState<GrantRow[]>([])
  const [adminKbs, setAdminKbs] = useState<AdminKbRow[]>([])
  const [adminDepts, setAdminDepts] = useState<AdminDeptRow[]>([])
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([])

  // KB editor, scalable user-search pickers, & doc management state
  const [selectedKbId, setSelectedKbId] = useState('')
  const [editKbName, setEditKbName] = useState('')
  const [editKbDesc, setEditKbDesc] = useState('')
  const [editKbVis, setEditKbVis] = useState<'public' | 'discoverable' | 'hidden'>('discoverable')
  const [editKbOwner, setEditKbOwner] = useState('')
  const [editKbStatus, setEditKbStatus] = useState<'active' | 'disabled'>('active')
  const [allowSearch, setAllowSearch] = useState('')
  const [denySearch, setDenySearch] = useState('')
  const [kbDocs, setKbDocs] = useState<DocRow[]>([])
  const [kbSnapshots, setKbSnapshots] = useState<SnapshotRow[]>([])
  const [snapshotSummary, setSnapshotSummary] = useState('')
  const [snapshotSearch, setSnapshotSearch] = useState('')
  const [uploadConflicts, setUploadConflicts] = useState<ConflictDoc[]>([])
  const [updatingDoc, setUpdatingDoc] = useState<{ id: string; title: string; content: string; file: File | null } | null>(null)
  const [docTitle, setDocTitle] = useState('')
  const [docDate, setDocDate] = useState('2026-03-01')
  const [docContent, setDocContent] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)

  // Create KB draft
  const [newKbName, setNewKbName] = useState('')
  const [newKbDesc, setNewKbDesc] = useState('')
  const [newKbVis, setNewKbVis] = useState<'public' | 'discoverable' | 'hidden'>('discoverable')
  const [newKbOwner, setNewKbOwner] = useState('')
  const [newKbDepts, setNewKbDepts] = useState<string[]>([])

  // Org management drafts + scalable filter/pagination
  const [newDeptName, setNewDeptName] = useState('')
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null)
  const [editingDeptName, setEditingDeptName] = useState('')
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const [newPassword, setNewPassword] = useState('123456')
  const [newUserRole, setNewUserRole] = useState<'member' | 'kb_admin' | 'super_admin'>('member')
  const [newUserDepts, setNewUserDepts] = useState<string[]>([])
  const [userFilterQuery, setUserFilterQuery] = useState('')
  const [userFilterDept, setUserFilterDept] = useState('')
  const [userPage, setUserPage] = useState(1)

  const isAdmin = user !== null && (user.role === 'super_admin' || user.role === 'kb_admin')
  const isSuperAdmin = user !== null && user.role === 'super_admin'

  const loadKbs = useCallback(async () => {
    const data = await enterpriseApi<{ accessible: AccessibleKb[]; requestable: RequestableKb[] }>('/api/me/kbs')
    setAccessible(data.accessible)
    setRequestable(data.requestable)
  }, [])

  const loadKbDocs = useCallback(async (kbId: string) => {
    if (!kbId) {
      setKbDocs([])
      setKbSnapshots([])
      return
    }
    try {
      const [docData, snapData] = await Promise.all([
        enterpriseApi<{ documents: DocRow[] }>(`/api/admin/kbs/${encodeURIComponent(kbId)}/documents`),
        enterpriseApi<{ snapshots: SnapshotRow[] }>(`/api/admin/kbs/${encodeURIComponent(kbId)}/snapshots`),
      ])
      setKbDocs(docData.documents)
      setKbSnapshots(snapData.snapshots)
    } catch {
      setKbDocs([])
      setKbSnapshots([])
    }
  }, [])

  const loadAdminMetadata = useCallback(async () => {
    const [kbsRes, deptsRes, usersRes] = await Promise.all([
      enterpriseApi<{ kbs: AdminKbRow[] }>('/api/admin/kbs'),
      enterpriseApi<{ departments: AdminDeptRow[] }>('/api/admin/departments'),
      enterpriseApi<{ users: AdminUserRow[] }>('/api/admin/users'),
    ])
    setAdminKbs(kbsRes.kbs)
    setAdminDepts(deptsRes.departments)
    setAdminUsers(usersRes.users)
    const nextKbId = selectedKbId && kbsRes.kbs.some(k => k.id === selectedKbId)
      ? selectedKbId
      : (kbsRes.kbs[0]?.id || '')
    setSelectedKbId(nextKbId)
    await loadKbDocs(nextKbId)
  }, [loadKbDocs, selectedKbId])

  const loadApprovals = useCallback(async () => {
    const [reqData, grantData] = await Promise.all([
      enterpriseApi<{ requests: AccessReqRow[] }>('/api/admin/access-requests'),
      enterpriseApi<{ grants: GrantRow[] }>('/api/admin/grants'),
    ])
    setAdminReqs(reqData.requests)
    setGrants(grantData.grants)
  }, [])

  useEffect(() => {
    setError('')
    setNotice('')
    setHits(null)
    if (!user) return
    void loadKbs().catch((e) => { setError(e instanceof Error ? e.message : String(e)) })
  }, [user, loadKbs])

  useEffect(() => {
    if (!user) return
    setError('')
    if (tab === 'reqs') {
      void enterpriseApi<{ requests: AccessReqRow[] }>('/api/me/access-requests').then((r) => { setMyReqs(r.requests) }).catch(() => {})
    } else if (tab === 'approvals' && isAdmin) {
      void loadApprovals().catch(() => {})
    } else if ((tab === 'manageKbs' || tab === 'org') && isAdmin) {
      void loadAdminMetadata().catch(() => {})
    } else if (tab === 'audit' && isAdmin) {
      void enterpriseApi<{ logs: AuditRow[] }>('/api/admin/audit-logs').then((r) => { setAuditLogs(r.logs) }).catch(() => {})
    }
  }, [tab, user, isAdmin, loadApprovals, loadAdminMetadata])

  const selectedAdminKb = useMemo(
    () => adminKbs.find(k => k.id === selectedKbId) ?? null,
    [adminKbs, selectedKbId],
  )

  useEffect(() => {
    if (!selectedAdminKb) return
    setEditKbName(selectedAdminKb.name)
    setEditKbDesc(selectedAdminKb.description)
    setEditKbVis(selectedAdminKb.visibility)
    setEditKbOwner(selectedAdminKb.owner_user_id)
    setEditKbStatus(selectedAdminKb.status === 'disabled' ? 'disabled' : 'active')
  }, [selectedAdminKb])

  const toggleInList = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter(x => x !== id) : [...list, id]

  // Users who already inherit access via currently checked departments or KB ownership
  const inheritedUsers = useMemo(() => {
    if (!selectedAdminKb) return []
    const deptSet = new Set(selectedAdminKb.deptAllow)
    return adminUsers.filter(u =>
      u.status === 'active'
      && (u.id === selectedAdminKb.owner_user_id || u.departments.some(d => deptSet.has(d.id))),
    )
  }, [selectedAdminKb, adminUsers])

  const inheritedUserIdSet = useMemo(() => new Set(inheritedUsers.map(u => u.id)), [inheritedUsers])
  const userById = useMemo(() => new Map(adminUsers.map(u => [u.id, u])), [adminUsers])

  const allowPickerCandidates = useMemo(() => {
    if (!selectedAdminKb || !allowSearch.trim()) return []
    return adminUsers
      .filter(u => u.status === 'active' && matchUserQuery(u, allowSearch))
      .slice(0, 8)
  }, [selectedAdminKb, adminUsers, allowSearch])

  const denyPickerCandidates = useMemo(() => {
    if (!selectedAdminKb || !denySearch.trim()) return []
    return adminUsers
      .filter(u => u.status === 'active' && matchUserQuery(u, denySearch))
      .slice(0, 8)
  }, [selectedAdminKb, adminUsers, denySearch])

  const filteredOrgUsers = useMemo(() => {
    return adminUsers.filter((u) => {
      if (userFilterDept && !u.departments.some(d => d.id === userFilterDept)) return false
      return matchUserQuery(u, userFilterQuery)
    })
  }, [adminUsers, userFilterDept, userFilterQuery])

  const totalUserPages = Math.max(1, Math.ceil(filteredOrgUsers.length / USERS_PAGE_SIZE))
  const safeUserPage = Math.min(userPage, totalUserPages)
  const pagedOrgUsers = filteredOrgUsers.slice((safeUserPage - 1) * USERS_PAGE_SIZE, safeUserPage * USERS_PAGE_SIZE)

  const handleSearch = async (): Promise<void> => {
    if (!query.trim()) return
    setError('')
    try {
      const res = await enterpriseApi<{ hits: SearchHit[]; searchedKbCount: number }>('/api/rag/search', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim(), topK: 5 }),
      })
      setHits(res.hits)
      setSearchedCount(res.searchedKbCount)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const submitAccessRequest = async (): Promise<void> => {
    if (!requestDraft) return
    setError('')
    try {
      const res = await enterpriseApi<{ message: string }>('/api/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          kbId: requestDraft.kbId,
          reason: requestDraft.reason.trim() || t('kb.defaultReason'),
          durationDays: Number(requestDraft.days) || 7,
        }),
      })
      setNotice(res.message)
      setRequestDraft(null)
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDecision = async (id: string, decision: 'approved' | 'rejected'): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/access-requests/${encodeURIComponent(id)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      })
      setNotice(decision === 'approved' ? t('kb.approved') : t('kb.rejected'))
      await loadApprovals()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRevoke = async (id: string): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/grants/${encodeURIComponent(id)}/revoke`, { method: 'POST' })
      setNotice(t('kb.revoked'))
      await loadApprovals()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateKb = async (): Promise<void> => {
    if (!newKbName.trim()) return
    setError('')
    try {
      await enterpriseApi('/api/admin/kbs', {
        method: 'POST',
        body: JSON.stringify({
          name: newKbName.trim(),
          description: newKbDesc.trim(),
          visibility: newKbVis,
          ownerUserId: newKbOwner || user?.id,
          deptAllow: newKbDepts,
        }),
      })
      setNewKbName('')
      setNewKbDesc('')
      setNewKbDepts([])
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleUpdateKbMeta = async (): Promise<void> => {
    if (!selectedAdminKb || !editKbName.trim()) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/kbs/${encodeURIComponent(selectedAdminKb.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editKbName.trim(),
          description: editKbDesc.trim(),
          visibility: editKbVis,
          ownerUserId: editKbOwner || selectedAdminKb.owner_user_id,
          status: editKbStatus,
        }),
      })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteKb = async (): Promise<void> => {
    if (!selectedAdminKb) return
    if (!window.confirm(t('kb.confirmDeleteKb', { name: selectedAdminKb.name }))) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/kbs/${encodeURIComponent(selectedAdminKb.id)}`, { method: 'DELETE' })
      setSelectedKbId('')
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSaveKbPermissions = async (kb: AdminKbRow): Promise<void> => {
    setError('')
    try {
      // Automatically clean out redundant userAllow entries who already inherit via department
      const deptSet = new Set(kb.deptAllow)
      const cleanedUserAllow = kb.userAllow.filter((uid) => {
        const u = userById.get(uid)
        if (!u) return false
        return u.id !== kb.owner_user_id && !u.departments.some(d => deptSet.has(d.id))
      })
      await enterpriseApi(`/api/admin/kbs/${encodeURIComponent(kb.id)}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({
          deptAllow: kb.deptAllow,
          userAllow: cleanedUserAllow,
          userDeny: kb.userDeny,
        }),
      })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const updateLocalKbPerm = (kbId: string, field: 'deptAllow' | 'userAllow' | 'userDeny', subjectId: string): void => {
    setAdminKbs(prev => prev.map(kb => (kb.id === kbId ? { ...kb, [field]: toggleInList(kb[field], subjectId) } : kb)))
  }

  const handleDocStatus = async (docId: string, status: 'active' | 'deprecated'): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/documents/${encodeURIComponent(docId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      await loadKbDocs(selectedKbId)
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteDoc = async (docId: string): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/documents/${encodeURIComponent(docId)}`, { method: 'DELETE' })
      await loadKbDocs(selectedKbId)
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleUpdateDocVersion = async (): Promise<void> => {
    if (!updatingDoc) return
    setError('')
    try {
      let payload: Record<string, string> = { title: updatingDoc.title, content: updatingDoc.content.trim() }
      if (updatingDoc.file) {
        const buf = await updatingDoc.file.arrayBuffer()
        const bytes = new Uint8Array(buf)
        let bin = ''
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i] ?? 0)
        payload = { title: updatingDoc.title, fileName: updatingDoc.file.name, fileBase64: btoa(bin) }
      }
      const res = await enterpriseApi<{ version: number; chunkCount: number }>(`/api/admin/documents/${encodeURIComponent(updatingDoc.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      setNotice(t('kb.uploaded', { count: `${res.chunkCount} (v${res.version})` }))
      setUpdatingDoc(null)
      await loadKbDocs(selectedKbId)
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateSnapshot = async (): Promise<void> => {
    if (!selectedKbId) return
    setError('')
    try {
      const res = await enterpriseApi<{ ok: boolean; unchanged?: boolean; latestVersion?: number }>(
        `/api/admin/kbs/${encodeURIComponent(selectedKbId)}/snapshots`,
        { method: 'POST', body: JSON.stringify({ summary: snapshotSummary.trim() }) },
      )
      if (res.unchanged) {
        const confirmed = window.confirm(t('kb.confirmDuplicateSnapshot', { version: String(res.latestVersion ?? 1) }))
        if (!confirmed) return
        await enterpriseApi(`/api/admin/kbs/${encodeURIComponent(selectedKbId)}/snapshots`, {
          method: 'POST',
          body: JSON.stringify({ summary: snapshotSummary.trim(), force: true }),
        })
      }
      setSnapshotSummary('')
      setNotice(t('kb.savedOk'))
      await loadKbDocs(selectedKbId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRollbackSnapshot = async (snap: SnapshotRow): Promise<void> => {
    if (!selectedKbId) return
    if (!window.confirm(t('kb.confirmRollback', { version: String(snap.version_num) }))) return
    setError('')
    try {
      const res = await enterpriseApi<{ restoredFrom: number; newVersion: number }>(`/api/admin/kbs/${encodeURIComponent(selectedKbId)}/rollback`, {
        method: 'POST',
        body: JSON.stringify({ snapshotId: snap.id }),
      })
      setNotice(t('kb.rolledBack', { from: String(res.restoredFrom), to: String(res.newVersion) }))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleUploadDoc = async (): Promise<void> => {
    if (!selectedKbId) return
    setError('')
    setNotice('')
    try {
      let payload: Record<string, string> = {
        title: docTitle.trim(),
        content: docContent.trim(),
        effectiveDate: docDate.trim() || '2026-03-01',
      }
      if (uploadFile) {
        const buf = await uploadFile.arrayBuffer()
        const bytes = new Uint8Array(buf)
        let bin = ''
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i] ?? 0)
        payload = {
          title: docTitle.trim(),
          fileName: uploadFile.name,
          fileBase64: btoa(bin),
          effectiveDate: docDate.trim() || '2026-03-01',
        }
      }
      const res = await enterpriseApi<{ chunkCount: number; conflicts?: ConflictDoc[] }>(`/api/admin/kbs/${encodeURIComponent(selectedKbId)}/documents`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(t('kb.uploaded', { count: String(res.chunkCount) }))
      setUploadConflicts(res.conflicts ?? [])
      setDocTitle('')
      setDocContent('')
      setUploadFile(null)
      await loadKbDocs(selectedKbId)
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateDept = async (): Promise<void> => {
    if (!newDeptName.trim()) return
    setError('')
    try {
      await enterpriseApi('/api/admin/departments', { method: 'POST', body: JSON.stringify({ name: newDeptName.trim() }) })
      setNewDeptName('')
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRenameDept = async (deptId: string): Promise<void> => {
    if (!editingDeptName.trim()) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/departments/${encodeURIComponent(deptId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editingDeptName.trim() }),
      })
      setEditingDeptId(null)
      setEditingDeptName('')
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleToggleDept = async (dept: AdminDeptRow): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/departments/${encodeURIComponent(dept.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: dept.status === 'active' ? 'disabled' : 'active' }),
      })
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteDept = async (dept: AdminDeptRow): Promise<void> => {
    if (!window.confirm(t('kb.confirmDeleteDept', { name: dept.name }))) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/departments/${encodeURIComponent(dept.id)}`, { method: 'DELETE' })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
      await loadKbs()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateUser = async (): Promise<void> => {
    if (!newUsername.trim()) return
    setError('')
    try {
      await enterpriseApi('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername.trim(),
          displayName: newDisplayName.trim() || newUsername.trim(),
          password: newPassword || '123456',
          role: newUserRole,
          departmentIds: newUserDepts,
        }),
      })
      setNewUsername('')
      setNewDisplayName('')
      setNewUserDepts([])
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleUpdateUserDepts = async (targetUser: AdminUserRow, deptId: string): Promise<void> => {
    const currentIds = targetUser.departments.map(d => d.id)
    const nextIds = toggleInList(currentIds, deptId)
    setError('')
    try {
      await enterpriseApi(`/api/admin/users/${encodeURIComponent(targetUser.id)}/departments`, {
        method: 'POST',
        body: JSON.stringify({ departmentIds: nextIds }),
      })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleUpdateUserRole = async (targetUser: AdminUserRow, role: string): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleToggleUserStatus = async (targetUser: AdminUserRow): Promise<void> => {
    setError('')
    try {
      await enterpriseApi(`/api/admin/users/${encodeURIComponent(targetUser.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: targetUser.status === 'active' ? 'disabled' : 'active' }),
      })
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleResetUserPassword = async (targetUser: AdminUserRow): Promise<void> => {
    const nextPwd = window.prompt(t('kb.resetPwdPrompt', { name: targetUser.display_name }), '123456')
    if (nextPwd === null || nextPwd.trim().length < 4) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ password: nextPwd.trim() }),
      })
      setNotice(t('kb.savedOk'))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteUser = async (targetUser: AdminUserRow): Promise<void> => {
    if (!window.confirm(t('kb.confirmDeleteUser', { name: targetUser.display_name }))) return
    setError('')
    try {
      await enterpriseApi(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, { method: 'DELETE' })
      setNotice(t('kb.savedOk'))
      await loadAdminMetadata()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className={css.page}>
      <header className={css.header}>
        <div className={css.titleGroup}>
          <h1 className={css.title}>
            {mode === 'admin'
              ? (isSuperAdmin ? t('kb.adminTitle') : t('kb.accountTitle'))
              : t('kb.title')}
          </h1>
          {user && (
            <>
              <span className={css.badge}>{user.displayName}</span>
              <span className={css.muted}>
                {user.departments.map(d => d.name).join(' / ') || t('kb.noDept')} · {user.role}
              </span>
            </>
          )}
        </div>
        <div className={css.hubInputWrap}>
          {isSuperAdmin && <span className={css.muted}>{auth.hubUrl}</span>}
          <button type="button" className={css.btn} onClick={() => { openEnterpriseLoginModal() }}>
            {user ? t('kb.switchAccount') : t('kb.loginBtn')}
          </button>
        </div>
      </header>

      <div className={css.body}>
        <div className={css.inner}>
          {error && <div className={css.error}>{error}</div>}
          {notice && <div className={css.badge}>{notice}</div>}

          {!user ? (
            <div className={clsx(css.card, css.loginCard)}>
              <h2 className={css.sectionTitle}>{t('kb.needLoginTitle')}</h2>
              <div className={css.muted}>{t('kb.needLoginDesc')}</div>
              <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { openEnterpriseLoginModal() }}>
                {t('kb.loginTitle')}
              </button>
            </div>
          ) : mode === 'admin' && !isSuperAdmin ? (
            <>
              <div className={css.card}>
                <div className={css.row} style={{ justifyContent: 'space-between', marginBottom: 14 }}>
                  <div className={css.row} style={{ gap: 12 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, #2563eb, #0ea5e9)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 18,
                        fontWeight: 700,
                      }}
                    >
                      {(user.displayName || user.username).slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>{user.displayName}</div>
                      <div className={css.muted}>
                        账号：{user.username} · 部门：{user.departments.map(d => d.name).join(' / ') || t('kb.noDept')}
                      </div>
                    </div>
                  </div>
                  <div className={css.row}>
                    <button type="button" className={css.btn} onClick={() => { openEnterpriseLoginModal() }}>
                      {t('kb.switchAccount')}
                    </button>
                    <button
                      type="button"
                      className={clsx(css.btn, css.btnDanger)}
                      onClick={() => { logoutEnterprise() }}
                    >
                      {t('kb.logout')}
                    </button>
                  </div>
                </div>
                <div className={css.kpiGrid} style={{ marginBottom: 0 }}>
                  <div className={css.kpiCard}>
                    <span className={css.kpiLabel}>登录账号</span>
                    <span className={css.kpiValue} style={{ fontSize: 16 }}>{user.username}</span>
                    <span className={css.kpiSub}>企业统一认证</span>
                  </div>
                  <div className={css.kpiCard}>
                    <span className={css.kpiLabel}>所属部门</span>
                    <span className={css.kpiValue} style={{ fontSize: 16 }}>
                      {user.departments.map(d => d.name).join(' / ') || t('kb.noDept')}
                    </span>
                    <span className={css.kpiSub}>自动继承部门知识库权限</span>
                  </div>
                  <div className={css.kpiCard}>
                    <span className={css.kpiLabel}>账号角色</span>
                    <span className={css.kpiValue} style={{ fontSize: 16 }}>
                      {user.role === 'kb_admin' ? '部门库管理员' : '企业成员'}
                    </span>
                    <span className={css.kpiSub}>如需提额或修改权限请联系管理员</span>
                  </div>
                </div>
              </div>
              <TokenUsageChart departments={[]} users={[]} isSuperAdmin={false} />
            </>
          ) : (
            <>
              <div className={css.tabs}>
                {mode === 'kb' ? (
                  <>
                    <button type="button" className={clsx(css.tabBtn, tab === 'kbs' && css.tabBtnActive)} onClick={() => { setTab('kbs') }}>
                      {t('kb.tabKbs')}
                    </button>
                    <button type="button" className={clsx(css.tabBtn, tab === 'reqs' && css.tabBtnActive)} onClick={() => { setTab('reqs') }}>
                      {t('kb.tabReqs')}
                    </button>
                    {isAdmin && (
                      <button type="button" className={clsx(css.tabBtn, tab === 'approvals' && css.tabBtnActive)} onClick={() => { setTab('approvals') }}>
                        {t('kb.tabApprovals')}
                      </button>
                    )}
                    {isAdmin && (
                      <button type="button" className={clsx(css.tabBtn, tab === 'manageKbs' && css.tabBtnActive)} onClick={() => { setTab('manageKbs') }}>
                        {t('kb.tabManageKbs')}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {isSuperAdmin && (
                      <button type="button" className={clsx(css.tabBtn, tab === 'llmGateway' && css.tabBtnActive)} onClick={() => { setTab('llmGateway') }}>
                        {t('kb.tabLlmGateway')}
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button type="button" className={clsx(css.tabBtn, tab === 'org' && css.tabBtnActive)} onClick={() => { setTab('org') }}>
                        {t('kb.tabOrg')}
                      </button>
                    )}
                    {isAdmin && (
                      <button type="button" className={clsx(css.tabBtn, tab === 'audit' && css.tabBtnActive)} onClick={() => { setTab('audit') }}>
                        {t('kb.tabAudit')}
                      </button>
                    )}
                  </>
                )}
              </div>

              {tab === 'kbs' && (
                <>
                  <div className={css.card}>
                    <div className={css.row}>
                      <input
                        className={css.input}
                        style={{ flex: 1, minWidth: 220 }}
                        placeholder={t('kb.searchPlaceholder')}
                        value={query}
                        onChange={(e: ChangeEvent<HTMLInputElement>) => { setQuery(e.target.value) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') void handleSearch() }}
                      />
                      <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleSearch() }}>
                        {t('kb.searchBtn')}
                      </button>
                    </div>
                    {hits !== null && (
                      hits.length === 0
                        ? <div className={css.muted} style={{ marginTop: 10 }}>{t('kb.noHits', { count: String(searchedCount) })}</div>
                        : hits.map(h => (
                          <div key={h.chunkId} className={css.hit}>
                            <div className={css.row}>
                              <strong>{h.docTitle}</strong>
                              <span className={css.badge}>{h.kbName}</span>
                              <span className={css.muted}>v{h.version} · {h.section} · {h.score}</span>
                            </div>
                            <div className={css.hitBody}>{h.snippet}</div>
                          </div>
                        ))
                    )}
                  </div>

                  {requestDraft && (
                    <div className={css.card}>
                      <h3 className={css.sectionTitle}>{t('kb.requestTitle', { name: requestDraft.kbName })}</h3>
                      <div className={css.row}>
                        <input
                          className={css.input}
                          style={{ flex: 1 }}
                          placeholder={t('kb.reasonPlaceholder')}
                          value={requestDraft.reason}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => { setRequestDraft({ ...requestDraft, reason: e.target.value }) }}
                        />
                        <input
                          className={css.input}
                          style={{ width: 90 }}
                          type="number"
                          min={1}
                          max={90}
                          value={requestDraft.days}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => { setRequestDraft({ ...requestDraft, days: e.target.value }) }}
                        />
                        <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void submitAccessRequest() }}>
                          {t('kb.submitReq')}
                        </button>
                        <button type="button" className={css.btn} onClick={() => { setRequestDraft(null) }}>
                          {t('kb.cancel')}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.accessibleTitle')}</h3>
                    <table className={css.table}>
                      <thead>
                        <tr><th>{t('kb.colName')}</th><th>{t('kb.colDesc')}</th><th>{t('kb.colDocs')}</th></tr>
                      </thead>
                      <tbody>
                        {accessible.map(k => (
                          <tr key={k.id}>
                            <td><strong>{k.name}</strong><div className={css.muted}>{k.id}</div></td>
                            <td>{k.description}</td>
                            <td><span className={clsx(css.badge, css.badgeOk)}>{k.docCount}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.requestableTitle')}</h3>
                    {requestable.length === 0 ? <div className={css.muted}>{t('kb.empty')}</div> : (
                      <table className={css.table}>
                        <thead>
                          <tr><th>{t('kb.colName')}</th><th>{t('kb.colDesc')}</th><th>{t('kb.colOwner')}</th><th>{t('kb.colAction')}</th></tr>
                        </thead>
                        <tbody>
                          {requestable.map(k => (
                            <tr key={k.id}>
                              <td><strong>{k.name}</strong></td>
                              <td>{k.description}</td>
                              <td>{k.ownerName}</td>
                              <td>
                                {k.pendingRequestId ? (
                                  <span className={clsx(css.badge, css.badgeWarn)}>{t('kb.pending')}</span>
                                ) : (
                                  <button
                                    type="button"
                                    className={clsx(css.btn, css.btnPrimary)}
                                    onClick={() => { setRequestDraft({ kbId: k.id, kbName: k.name, reason: t('kb.defaultReason'), days: '7' }) }}
                                  >
                                    {t('kb.requestBtn')}
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}

              {tab === 'reqs' && (
                <div className={css.card}>
                  <h3 className={css.sectionTitle}>{t('kb.tabReqs')}</h3>
                  {myReqs.length === 0 ? <div className={css.muted}>{t('kb.empty')}</div> : (
                    <table className={css.table}>
                      <thead>
                        <tr><th>{t('kb.colName')}</th><th>{t('kb.colReason')}</th><th>{t('kb.colDays')}</th><th>{t('kb.colStatus')}</th></tr>
                      </thead>
                      <tbody>
                        {myReqs.map(r => (
                          <tr key={r.id}>
                            <td>{r.kb_name}</td>
                            <td>{r.reason}</td>
                            <td>{r.duration_days}</td>
                            <td><span className={css.badge}>{r.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'approvals' && isAdmin && (
                <>
                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.pendingTitle')}</h3>
                    {adminReqs.length === 0 ? <div className={css.muted}>{t('kb.empty')}</div> : (
                      <table className={css.table}>
                        <thead>
                          <tr><th>{t('kb.colApplicant')}</th><th>{t('kb.colName')}</th><th>{t('kb.colReason')}</th><th>{t('kb.colStatus')}</th><th>{t('kb.colAction')}</th></tr>
                        </thead>
                        <tbody>
                          {adminReqs.map(r => (
                            <tr key={r.id}>
                              <td>{r.applicant_name}</td>
                              <td>{r.kb_name}</td>
                              <td>{r.reason}</td>
                              <td><span className={css.badge}>{r.status}</span></td>
                              <td>
                                {r.status === 'pending' ? (
                                  <div className={css.row}>
                                    <button type="button" className={clsx(css.btn, css.btnOk)} onClick={() => { void handleDecision(r.id, 'approved') }}>{t('kb.approveBtn')}</button>
                                    <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDecision(r.id, 'rejected') }}>{t('kb.rejectBtn')}</button>
                                  </div>
                                ) : (r.review_note || '-')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.grantsTitle')}</h3>
                    {grants.length === 0 ? <div className={css.muted}>{t('kb.empty')}</div> : (
                      <table className={css.table}>
                        <thead>
                          <tr><th>{t('kb.colApplicant')}</th><th>{t('kb.colName')}</th><th>{t('kb.colStatus')}</th><th>{t('kb.colAction')}</th></tr>
                        </thead>
                        <tbody>
                          {grants.map(g => (
                            <tr key={g.id}>
                              <td>{g.user_name}</td>
                              <td>{g.kb_name}</td>
                              <td><span className={css.badge}>{g.status}</span></td>
                              <td>
                                {g.status === 'active'
                                  ? <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleRevoke(g.id) }}>{t('kb.revokeBtn')}</button>
                                  : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}

              {tab === 'manageKbs' && isAdmin && (
                <>
                  {/* Active KB Selector Card */}
                  <div className={css.card}>
                    <div className={css.row} style={{ justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 14 }}>{t('kb.selectActiveKb')}</strong>
                      <select
                        className={css.select}
                        style={{ minWidth: 280 }}
                        value={selectedKbId}
                        onChange={(e) => {
                          setSelectedKbId(e.target.value)
                          setAllowSearch('')
                          setDenySearch('')
                          setUpdatingDoc(null)
                          void loadKbDocs(e.target.value)
                        }}
                      >
                        {adminKbs.map(k => <option key={k.id} value={k.id}>{k.name} ({k.visibility} · {k.status})</option>)}
                      </select>
                    </div>
                  </div>

                  {selectedAdminKb && (
                    <>
                      {/* Independent Card 1: KB Metadata Edit / Disable / Delete */}
                      <div className={css.card}>
                        <h3 className={css.sectionTitle}>{t('kb.editKbTitle')}</h3>
                        <div className={css.row} style={{ marginBottom: 8 }}>
                          <input
                            className={css.input}
                            style={{ flex: 1 }}
                            value={editKbName}
                            onChange={(e) => { setEditKbName(e.target.value) }}
                          />
                          <select className={css.select} value={editKbVis} onChange={(e) => { setEditKbVis(e.target.value as 'public' | 'discoverable' | 'hidden') }}>
                            <option value="public">{t('kb.visPublic')}</option>
                            <option value="discoverable">{t('kb.visDiscoverable')}</option>
                            <option value="hidden">{t('kb.visHidden')}</option>
                          </select>
                          {isSuperAdmin && (
                            <select className={css.select} value={editKbOwner} onChange={(e) => { setEditKbOwner(e.target.value) }}>
                              {adminUsers.map(u => <option key={u.id} value={u.id}>{u.display_name}</option>)}
                            </select>
                          )}
                          <select className={css.select} value={editKbStatus} onChange={(e) => { setEditKbStatus(e.target.value as 'active' | 'disabled') }}>
                            <option value="active">active</option>
                            <option value="disabled">disabled</option>
                          </select>
                        </div>
                        <div className={css.row}>
                          <input className={css.input} style={{ flex: 1 }} value={editKbDesc} onChange={(e) => { setEditKbDesc(e.target.value) }} placeholder={t('kb.colDesc')} />
                          <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleUpdateKbMeta() }}>{t('kb.saveBtn')}</button>
                          {isSuperAdmin && (
                            <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDeleteKb() }}>{t('kb.deleteKbBtn')}</button>
                          )}
                        </div>
                      </div>

                      {/* Independent Card 2: Access Permission Matrix (Department / Extra Allow / Deny) */}
                      <div className={css.card}>
                        <h3 className={css.sectionTitle}>{t('kb.permMatrixTitle')}</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          <div className={css.permBlock}>
                            <div className={css.row}>
                              <strong style={{ fontSize: 12.5 }}>{t('kb.allowedDepts')}:</strong>
                              {adminDepts.filter(d => d.status === 'active').map(d => (
                                <label key={d.id} className={css.row} style={{ gap: 4, fontSize: 12.5 }}>
                                  <input
                                    type="checkbox"
                                    checked={selectedAdminKb.deptAllow.includes(d.id)}
                                    onChange={() => { updateLocalKbPerm(selectedAdminKb.id, 'deptAllow', d.id) }}
                                  />
                                  {d.name}
                                </label>
                              ))}
                            </div>
                            <div className={css.muted}>
                              {t('kb.inheritedMembers', { count: String(inheritedUsers.length) })}
                              {inheritedUsers.length > 0 && `（${inheritedUsers.slice(0, 6).map(u => u.display_name).join('、')}${inheritedUsers.length > 6 ? ' 等' : ''}）`}
                            </div>
                          </div>

                          <div className={css.permBlock}>
                            <strong style={{ fontSize: 12.5 }}>{t('kb.allowedUsers')}</strong>
                            <div className={css.chipList}>
                              {selectedAdminKb.userAllow
                                .filter(uid => !inheritedUserIdSet.has(uid))
                                .map((uid) => {
                                  const u = userById.get(uid)
                                  return (
                                    <span key={uid} className={css.chip}>
                                      {u ? `${u.display_name} (${u.username})` : uid}
                                      <button type="button" className={css.chipRemove} onClick={() => { updateLocalKbPerm(selectedAdminKb.id, 'userAllow', uid) }}>×</button>
                                    </span>
                                  )
                                })}
                            </div>
                            <input
                              className={css.input}
                              placeholder={t('kb.searchUserAllowPlaceholder')}
                              value={allowSearch}
                              onChange={(e) => { setAllowSearch(e.target.value) }}
                            />
                            {allowPickerCandidates.length > 0 && (
                              <div className={css.pickerResults}>
                                {allowPickerCandidates.map((u) => {
                                  const isOwner = u.id === selectedAdminKb.owner_user_id
                                  const isInherited = inheritedUserIdSet.has(u.id)
                                  const isAdded = selectedAdminKb.userAllow.includes(u.id)
                                  return (
                                    <div key={u.id} className={css.pickerRow}>
                                      <span>
                                        <strong>{u.display_name}</strong>{' '}
                                        <span className={css.muted}>{u.username} · {u.departments.map(d => d.name).join('/') || t('kb.noDept')}</span>
                                      </span>
                                      {isOwner ? (
                                        <span className={clsx(css.badge, css.badgeOk)}>{t('kb.ownerBadge')}</span>
                                      ) : isInherited ? (
                                        <span className={clsx(css.badge, css.badgeOk)}>{t('kb.inheritedBadge')}</span>
                                      ) : isAdded ? (
                                        <span className={css.badge}>{t('kb.alreadyAdded')}</span>
                                      ) : (
                                        <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { updateLocalKbPerm(selectedAdminKb.id, 'userAllow', u.id) }}>
                                          {t('kb.addAllowBtn')}
                                        </button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          <div className={css.permBlock}>
                            <strong style={{ fontSize: 12.5 }}>{t('kb.deniedUsers')}</strong>
                            <div className={css.chipList}>
                              {selectedAdminKb.userDeny.map((uid) => {
                                const u = userById.get(uid)
                                return (
                                  <span key={uid} className={clsx(css.chip, css.chipDeny)}>
                                    {u ? `${u.display_name} (${u.username})` : uid}
                                    <button type="button" className={css.chipRemove} onClick={() => { updateLocalKbPerm(selectedAdminKb.id, 'userDeny', uid) }}>×</button>
                                  </span>
                                )
                              })}
                            </div>
                            <input
                              className={css.input}
                              placeholder={t('kb.searchUserDenyPlaceholder')}
                              value={denySearch}
                              onChange={(e) => { setDenySearch(e.target.value) }}
                            />
                            {denyPickerCandidates.length > 0 && (
                              <div className={css.pickerResults}>
                                {denyPickerCandidates.map((u) => {
                                  const isAdded = selectedAdminKb.userDeny.includes(u.id)
                                  return (
                                    <div key={u.id} className={css.pickerRow}>
                                      <span>
                                        <strong>{u.display_name}</strong>{' '}
                                        <span className={css.muted}>{u.username} · {u.departments.map(d => d.name).join('/') || t('kb.noDept')}</span>
                                      </span>
                                      {isAdded ? (
                                        <span className={css.badge}>{t('kb.alreadyAdded')}</span>
                                      ) : (
                                        <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { updateLocalKbPerm(selectedAdminKb.id, 'userDeny', u.id) }}>
                                          {t('kb.addDenyBtn')}
                                        </button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          <div>
                            <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleSaveKbPermissions(selectedAdminKb) }}>
                              {t('kb.savePermBtn')}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Independent Card 3: Version Snapshots (latest 2 + search + hash dedup) & One-Click Rollback */}
                      <div className={css.card}>
                        <h3 className={css.sectionTitle}>{t('kb.snapshotTitle')}</h3>
                        <div className={css.row} style={{ marginBottom: 8 }}>
                          <input
                            className={css.input}
                            style={{ flex: 1 }}
                            placeholder={t('kb.snapshotPlaceholder')}
                            value={snapshotSummary}
                            onChange={(e) => { setSnapshotSummary(e.target.value) }}
                          />
                          <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleCreateSnapshot() }}>
                            {t('kb.createSnapshotBtn')}
                          </button>
                        </div>
                        <div className={css.row} style={{ marginBottom: 8 }}>
                          <input
                            className={css.input}
                            style={{ flex: 1 }}
                            placeholder={t('kb.snapshotSearchPlaceholder')}
                            value={snapshotSearch}
                            onChange={(e) => { setSnapshotSearch(e.target.value) }}
                          />
                          <span className={css.muted}>{t('kb.snapshotHint', { total: String(kbSnapshots.length) })}</span>
                        </div>
                        {(() => {
                          const q = snapshotSearch.trim().toLowerCase()
                          const latestId = kbSnapshots[0]?.id
                          const visibleSnaps = q
                            ? kbSnapshots.filter(s =>
                              `v${s.version_num}`.includes(q)
                              || s.summary.toLowerCase().includes(q)
                              || s.created_by_name.toLowerCase().includes(q)
                              || s.created_at.toLowerCase().includes(q),
                            )
                            : kbSnapshots.slice(0, 2)
                          if (visibleSnaps.length === 0) return <div className={css.muted}>{t('kb.empty')}</div>
                          return (
                            <table className={css.table}>
                              <thead>
                                <tr>
                                  <th>{t('kb.colVersion')}</th>
                                  <th>{t('kb.colSummary')}</th>
                                  <th>{t('kb.colDocs')}</th>
                                  <th>{t('kb.colTime')}</th>
                                  <th>{t('kb.colAction')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {visibleSnaps.map(s => (
                                  <tr key={s.id}>
                                    <td><span className={clsx(css.badge, s.id === latestId && css.badgeOk)}>v{s.version_num}</span></td>
                                    <td>{s.summary} <span className={css.muted}>({s.created_by_name})</span></td>
                                    <td>{s.doc_count}</td>
                                    <td className={css.muted}>{s.created_at}</td>
                                    <td>
                                      {s.id === latestId ? (
                                        <span className={css.muted}>{t('kb.currentVersion')}</span>
                                      ) : (
                                        <button type="button" className={css.btn} onClick={() => { void handleRollbackSnapshot(s) }}>
                                          {t('kb.rollbackBtn')}
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )
                        })()}
                      </div>

                      {/* Independent Card 4: Upload & Manage Documents (with conflict detection & per-doc version update) */}
                      <div className={css.card}>
                        <h3 className={css.sectionTitle}>{t('kb.uploadTitle')}</h3>
                        {uploadConflicts.length > 0 && (
                          <div className={css.permBlock} style={{ marginBottom: 10, borderColor: '#f59e0b' }}>
                            <strong style={{ fontSize: 12.5, color: '#b45309' }}>{t('kb.conflictWarning')}</strong>
                            {uploadConflicts.map(c => (
                              <div key={c.id} className={css.pickerRow}>
                                <span>
                                  <strong>{c.title}</strong>{' '}
                                  <span className={css.muted}>v{c.version} · {c.effectiveDate} · {Math.round(c.similarity * 100)}%</span>
                                </span>
                                <button
                                  type="button"
                                  className={css.btn}
                                  onClick={() => {
                                    void handleDocStatus(c.id, 'deprecated').then(() => {
                                      setUploadConflicts(prev => prev.filter(x => x.id !== c.id))
                                    })
                                  }}
                                >
                                  {t('kb.markDeprecatedNow')}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className={css.row} style={{ marginBottom: 8 }}>
                          <input className={css.input} style={{ flex: 1 }} placeholder={t('kb.docTitlePlaceholder')} value={docTitle} onChange={(e) => { setDocTitle(e.target.value) }} />
                          <input
                            className={css.input}
                            style={{ width: 130 }}
                            value={docDate}
                            onChange={(e) => { setDocDate(e.target.value) }}
                          />
                        </div>
                        <div className={css.row} style={{ marginBottom: 8 }}>
                          <input type="file" accept=".md,.txt,.csv,.docx,.pptx,.xlsx,.pdf" onChange={(e) => { setUploadFile(e.target.files?.[0] ?? null) }} />
                        </div>
                        <textarea className={css.textarea} rows={3} placeholder={t('kb.docContentPlaceholder')} value={docContent} onChange={(e) => { setDocContent(e.target.value) }} />
                        <div style={{ marginTop: 8 }}>
                          <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleUploadDoc() }}>{t('kb.publishBtn')}</button>
                        </div>
                      </div>

                      <div className={css.card}>
                        <h3 className={css.sectionTitle}>{t('kb.docsListTitle')}</h3>
                        {updatingDoc && (
                          <div className={css.permBlock} style={{ marginBottom: 12 }}>
                            <strong style={{ fontSize: 12.5 }}>{t('kb.updateDocTitle', { title: updatingDoc.title })}</strong>
                            <input type="file" accept=".md,.txt,.csv,.docx,.pptx,.xlsx,.pdf" onChange={(e) => { setUpdatingDoc({ ...updatingDoc, file: e.target.files?.[0] ?? null }) }} />
                            <textarea
                              className={css.textarea}
                              rows={3}
                              placeholder={t('kb.docContentPlaceholder')}
                              value={updatingDoc.content}
                              onChange={(e) => { setUpdatingDoc({ ...updatingDoc, content: e.target.value }) }}
                            />
                            <div className={css.row}>
                              <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleUpdateDocVersion() }}>{t('kb.updateDocSaveBtn')}</button>
                              <button type="button" className={css.btn} onClick={() => { setUpdatingDoc(null) }}>{t('kb.cancel')}</button>
                            </div>
                          </div>
                        )}
                        {kbDocs.length === 0 ? <div className={css.muted}>{t('kb.empty')}</div> : (
                          <table className={css.table}>
                            <thead><tr><th>{t('kb.colName')}</th><th>{t('kb.colStatus')}</th><th>{t('kb.colAction')}</th></tr></thead>
                            <tbody>
                              {kbDocs.map(d => (
                                <tr key={d.id}>
                                  <td>
                                    <strong>{d.title}</strong>{' '}
                                    <span className={css.muted}>({d.file_type} · v{d.version} · {d.effective_date})</span>
                                  </td>
                                  <td><span className={clsx(css.badge, d.status === 'active' ? css.badgeOk : css.badgeWarn)}>{d.status}</span></td>
                                  <td>
                                    <div className={css.row}>
                                      <button type="button" className={css.btn} onClick={() => { setUpdatingDoc({ id: d.id, title: d.title, content: '', file: null }) }}>
                                        {t('kb.updateDocBtn')}
                                      </button>
                                      {d.status === 'active'
                                        ? <button type="button" className={css.btn} onClick={() => { void handleDocStatus(d.id, 'deprecated') }}>{t('kb.deprecateBtn')}</button>
                                        : <button type="button" className={clsx(css.btn, css.btnOk)} onClick={() => { void handleDocStatus(d.id, 'active') }}>{t('kb.activateBtn')}</button>}
                                      <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDeleteDoc(d.id) }}>{t('kb.deleteBtn')}</button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </>
                  )}

                  {/* Independent Card 5: Create New Knowledge Base */}
                  {isSuperAdmin && (
                    <div className={css.card}>
                      <h3 className={css.sectionTitle}>{t('kb.createKbTitle')}</h3>
                      <div className={css.row} style={{ marginBottom: 8 }}>
                        <input className={css.input} style={{ flex: 1 }} placeholder={t('kb.kbNamePlaceholder')} value={newKbName} onChange={(e) => { setNewKbName(e.target.value) }} />
                        <select className={css.select} value={newKbVis} onChange={(e) => { setNewKbVis(e.target.value as 'public' | 'discoverable' | 'hidden') }}>
                          <option value="public">{t('kb.visPublic')}</option>
                          <option value="discoverable">{t('kb.visDiscoverable')}</option>
                          <option value="hidden">{t('kb.visHidden')}</option>
                        </select>
                        <select className={css.select} value={newKbOwner} onChange={(e) => { setNewKbOwner(e.target.value) }}>
                          <option value="">{t('kb.selectOwner')}</option>
                          {adminUsers.map(u => <option key={u.id} value={u.id}>{u.display_name}</option>)}
                        </select>
                      </div>
                      <div className={css.row} style={{ marginBottom: 8 }}>
                        <input className={css.input} style={{ flex: 1 }} placeholder={t('kb.colDesc')} value={newKbDesc} onChange={(e) => { setNewKbDesc(e.target.value) }} />
                      </div>
                      <div className={css.row} style={{ marginBottom: 10 }}>
                        <span className={css.muted}>{t('kb.defaultDepts')}:</span>
                        {adminDepts.filter(d => d.status === 'active').map(d => (
                          <label key={d.id} className={css.row} style={{ gap: 4, fontSize: 12 }}>
                            <input type="checkbox" checked={newKbDepts.includes(d.id)} onChange={() => { setNewKbDepts(prev => toggleInList(prev, d.id)) }} />
                            {d.name}
                          </label>
                        ))}
                      </div>
                      <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleCreateKb() }}>{t('kb.createKbBtn')}</button>
                    </div>
                  )}
                </>
              )}

              {tab === 'org' && isSuperAdmin && (
                <>
                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.deptManageTitle')}</h3>
                    <div className={css.row} style={{ marginBottom: 10 }}>
                      <input className={css.input} style={{ flex: 1 }} placeholder={t('kb.newDeptPlaceholder')} value={newDeptName} onChange={(e) => { setNewDeptName(e.target.value) }} />
                      <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleCreateDept() }}>{t('kb.addDeptBtn')}</button>
                    </div>
                    <table className={css.table}>
                      <thead><tr><th>{t('kb.colName')}</th><th>{t('kb.colMembers')}</th><th>{t('kb.colStatus')}</th><th>{t('kb.colAction')}</th></tr></thead>
                      <tbody>
                        {adminDepts.map(d => (
                          <tr key={d.id}>
                            <td>
                              {editingDeptId === d.id ? (
                                <div className={css.row}>
                                  <input
                                    className={css.input}
                                    value={editingDeptName}
                                    onChange={(e) => { setEditingDeptName(e.target.value) }}
                                  />
                                  <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleRenameDept(d.id) }}>{t('kb.saveBtn')}</button>
                                  <button type="button" className={css.btn} onClick={() => { setEditingDeptId(null) }}>{t('kb.cancel')}</button>
                                </div>
                              ) : (
                                <><strong>{d.name}</strong> <span className={css.muted}>({d.id})</span></>
                              )}
                            </td>
                            <td>{d.member_count}</td>
                            <td><span className={clsx(css.badge, d.status === 'active' ? css.badgeOk : css.badgeWarn)}>{d.status}</span></td>
                            <td>
                              <div className={css.row}>
                                <button type="button" className={css.btn} onClick={() => { setEditingDeptId(d.id); setEditingDeptName(d.name) }}>
                                  {t('kb.renameBtn')}
                                </button>
                                <button type="button" className={css.btn} onClick={() => { void handleToggleDept(d) }}>
                                  {d.status === 'active' ? t('kb.disableBtn') : t('kb.enableBtn')}
                                </button>
                                <button type="button" className={clsx(css.btn, css.btnDanger)} onClick={() => { void handleDeleteDept(d) }}>
                                  {t('kb.deleteBtn')}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className={css.card}>
                    <h3 className={css.sectionTitle}>{t('kb.userManageTitle')}</h3>
                    <div className={css.row} style={{ marginBottom: 8 }}>
                      <input className={css.input} placeholder={t('kb.username')} value={newUsername} onChange={(e) => { setNewUsername(e.target.value) }} />
                      <input className={css.input} placeholder={t('kb.displayNamePlaceholder')} value={newDisplayName} onChange={(e) => { setNewDisplayName(e.target.value) }} />
                      <input className={css.input} style={{ width: 120 }} placeholder={t('kb.password')} value={newPassword} onChange={(e) => { setNewPassword(e.target.value) }} />
                      <select className={css.select} value={newUserRole} onChange={(e) => { setNewUserRole(e.target.value as 'member' | 'kb_admin' | 'super_admin') }}>
                        <option value="member">{t('kb.roleMember')}</option>
                        <option value="kb_admin">{t('kb.roleKbAdmin')}</option>
                        <option value="super_admin">{t('kb.roleSuperAdmin')}</option>
                      </select>
                    </div>
                    <div className={css.row} style={{ marginBottom: 12 }}>
                      <span className={css.muted}>{t('kb.assignDepts')}:</span>
                      {adminDepts.filter(d => d.status === 'active').map(d => (
                        <label key={d.id} className={css.row} style={{ gap: 4, fontSize: 12 }}>
                          <input type="checkbox" checked={newUserDepts.includes(d.id)} onChange={() => { setNewUserDepts(prev => toggleInList(prev, d.id)) }} />
                          {d.name}
                        </label>
                      ))}
                      <button type="button" className={clsx(css.btn, css.btnPrimary)} onClick={() => { void handleCreateUser() }}>{t('kb.addUserBtn')}</button>
                    </div>

                    {/* Scalable employee search + department filter */}
                    <div className={css.row} style={{ marginBottom: 10 }}>
                      <input
                        className={css.input}
                        style={{ flex: 1 }}
                        placeholder={t('kb.filterUsersPlaceholder')}
                        value={userFilterQuery}
                        onChange={(e) => { setUserFilterQuery(e.target.value); setUserPage(1) }}
                      />
                      <select
                        className={css.select}
                        value={userFilterDept}
                        onChange={(e) => { setUserFilterDept(e.target.value); setUserPage(1) }}
                      >
                        <option value="">{t('kb.allDepts')}</option>
                        {adminDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>

                    <table className={css.table}>
                      <thead><tr><th>{t('kb.colApplicant')}</th><th>{t('kb.colRole')}</th><th>{t('kb.assignDepts')}</th><th>{t('kb.colAction')}</th></tr></thead>
                      <tbody>
                        {pagedOrgUsers.map(u => (
                          <tr key={u.id}>
                            <td>
                              <strong>{u.display_name}</strong>
                              <div className={css.muted}>{u.username} · {u.status}</div>
                            </td>
                            <td>
                              <select
                                className={css.select}
                                value={u.role}
                                onChange={(e) => { void handleUpdateUserRole(u, e.target.value) }}
                              >
                                <option value="member">{t('kb.roleMember')}</option>
                                <option value="kb_admin">{t('kb.roleKbAdmin')}</option>
                                <option value="super_admin">{t('kb.roleSuperAdmin')}</option>
                              </select>
                            </td>
                            <td>
                              <div className={css.row}>
                                {adminDepts.filter(d => d.status === 'active').map(d => (
                                  <label key={d.id} className={css.row} style={{ gap: 3, fontSize: 12 }}>
                                    <input
                                      type="checkbox"
                                      checked={u.departments.some(ud => ud.id === d.id)}
                                      onChange={() => { void handleUpdateUserDepts(u, d.id) }}
                                    />
                                    {d.name}
                                  </label>
                                ))}
                              </div>
                            </td>
                            <td>
                              <div className={css.row}>
                                <button type="button" className={css.btn} onClick={() => { void handleResetUserPassword(u) }}>
                                  {t('kb.resetPwdBtn')}
                                </button>
                                <button type="button" className={clsx(css.btn, u.status === 'active' ? css.btnDanger : css.btnOk)} onClick={() => { void handleToggleUserStatus(u) }}>
                                  {u.status === 'active' ? t('kb.disableBtn') : t('kb.enableBtn')}
                                </button>
                                {u.id !== user.id && (
                                  <button type="button" className={css.btn} onClick={() => { void handleDeleteUser(u) }}>
                                    {t('kb.deleteBtn')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className={css.pager}>
                      <span>{t('kb.pageInfo', { page: String(safeUserPage), totalPages: String(totalUserPages), total: String(filteredOrgUsers.length) })}</span>
                      <div className={css.row}>
                        <button type="button" className={css.btn} disabled={safeUserPage <= 1} onClick={() => { setUserPage(p => Math.max(1, p - 1)) }}>{t('kb.prevPage')}</button>
                        <button type="button" className={css.btn} disabled={safeUserPage >= totalUserPages} onClick={() => { setUserPage(p => Math.min(totalUserPages, p + 1)) }}>{t('kb.nextPage')}</button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {tab === 'llmGateway' && isSuperAdmin && (
                <LlmGatewayTab departments={adminDepts} users={adminUsers} />
              )}

              {tab === 'audit' && isAdmin && (
                <div className={css.card}>
                  <h3 className={css.sectionTitle}>{t('kb.tabAudit')}</h3>
                  <table className={css.table}>
                    <thead><tr><th>{t('kb.colApplicant')}</th><th>{t('kb.colAction')}</th><th>{t('kb.colStatus')}</th></tr></thead>
                    <tbody>
                      {auditLogs.map(l => (
                        <tr key={l.id}>
                          <td>{l.actor_id || '-'} <div className={css.muted}>{l.created_at}</div></td>
                          <td>{l.action} ({l.target_type}:{l.target_id})</td>
                          <td><span className={css.badge}>{l.result}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
