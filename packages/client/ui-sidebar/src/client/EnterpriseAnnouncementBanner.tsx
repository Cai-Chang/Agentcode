/** Top floating enterprise announcement banner (polls Hub every 30s, dismissible per announcement ID via ×). */
import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { enterpriseApi, useEnterpriseAuth } from './enterprise-auth.ts'
import css from './EnterpriseAnnouncementBanner.module.css'

const DISMISSED_STORAGE_KEY = 'beiliande_dismissed_announcements_v1'
const POLL_INTERVAL_MS = 30_000
/** Custom window event dispatched when an admin publishes or withdraws an announcement locally. */
export const ANNOUNCEMENT_UPDATED_EVENT = 'beiliande:announcement-updated'

interface ActiveAnnouncement {
  readonly id: string
  readonly title: string
  readonly content: string
  readonly level: 'update' | 'info' | 'warning'
  readonly authorName: string
  readonly createdAt: string
}

function readDismissedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(parsed) ? parsed.map(String) : [])
  } catch {
    return new Set()
  }
}

function saveDismissedId(id: string): void {
  try {
    const set = readDismissedIds()
    set.add(id)
    // Keep only the latest 50 dismissed IDs to bound storage.
    const trimmed = [...set].slice(-50)
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(trimmed))
  } catch { /* ignore storage quota errors */ }
}

function levelLabel(level: ActiveAnnouncement['level']): string {
  if (level === 'warning') return '重要提醒'
  if (level === 'info') return '系统通知'
  return '版本更新'
}

/**
 * Render the top floating enterprise announcement toast when an undismissed announcement is active.
 * @returns Floating announcement element or null.
 */
export function EnterpriseAnnouncementBanner() {
  const auth = useEnterpriseAuth()
  const [announcement, setAnnouncement] = useState<ActiveAnnouncement | null>(null)
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => readDismissedIds())

  const fetchLatest = useCallback(async (): Promise<void> => {
    if (!auth.token || !auth.user) {
      setAnnouncement(null)
      return
    }
    try {
      const res = await enterpriseApi<{ announcement: ActiveAnnouncement | null }>('/api/announcements/active')
      setAnnouncement(res.announcement ?? null)
    } catch {
      /* ignore transient network errors during background polling */
    }
  }, [auth.token, auth.user])

  useEffect(() => {
    if (!auth.token || !auth.user) {
      setAnnouncement(null)
      return
    }
    void fetchLatest()
    const timer = window.setInterval(() => { void fetchLatest() }, POLL_INTERVAL_MS)
    const onRefresh = (): void => { void fetchLatest() }
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void fetchLatest()
    }
    window.addEventListener(ANNOUNCEMENT_UPDATED_EVENT, onRefresh)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(ANNOUNCEMENT_UPDATED_EVENT, onRefresh)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [auth.token, auth.user, fetchLatest])

  if (!announcement || dismissedIds.has(announcement.id)) return null

  const dismiss = (): void => {
    saveDismissedId(announcement.id)
    setDismissedIds((prev) => {
      const next = new Set(prev)
      next.add(announcement.id)
      return next
    })
  }

  return (
    <div className={css.anchor} role="status" aria-live="polite">
      <div
        className={clsx(css.banner, announcement.level === 'warning' && css.bannerWarning)}
        title={announcement.content ? `${announcement.title} — ${announcement.content}` : announcement.title}
      >
        <span
          className={clsx(
            css.badge,
            announcement.level === 'info' && css.badgeInfo,
            announcement.level === 'warning' && css.badgeWarning,
          )}
        >
          {levelLabel(announcement.level)}
        </span>
        <div className={css.body}>
          <span className={css.title}>{announcement.title}</span>
          {announcement.content && <span className={css.content}>{announcement.content}</span>}
        </div>
        <button
          type="button"
          className={css.closeBtn}
          aria-label="关闭通知"
          title="关闭通知"
          onClick={dismiss}
        >
          ×
        </button>
      </div>
    </div>
  )
}
