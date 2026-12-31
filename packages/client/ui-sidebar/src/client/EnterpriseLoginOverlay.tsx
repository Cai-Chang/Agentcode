/** Root-level frameless full-screen enterprise login gate (mounted in shell.overlay, impossible to bypass by resizing). */
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import clsx from 'clsx'
import { FishLogo } from '@bld/bld-client-ui-primitives/client'
import type { PropsLocale } from '@bld/bld-client-ui-slots/client'
import {
  closeEnterpriseLoginModal,
  loginEnterprise,
  refreshEnterpriseSession,
  updateEnterpriseHubUrl,
  useEnterpriseAuth,
} from './enterprise-auth.ts'
import { EnterpriseAnnouncementBanner } from './EnterpriseAnnouncementBanner.tsx'
import css from './EnterpriseAccountFooter.module.css'

/**
 * Render the root-level enterprise login gate & account switch modal.
 * Mounted in `shell.overlay` so collapsing the sidebar or narrowing the window can never dismiss it.
 * @param props - Localized dictionary helper from the sidebar namespace.
 * @returns The full-screen login gate or null when signed in and not switching accounts.
 */
export function EnterpriseLoginOverlay({ t }: PropsLocale<'sidebar'>) {
  const auth = useEnterpriseAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [hubUrlDraft, setHubUrlDraft] = useState(auth.hubUrl)
  const [serverMenuOpen, setServerMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!auth.booted) {
      void refreshEnterpriseSession()
    }
  }, [auth.booted])

  useEffect(() => {
    if (auth.loginModalOpen || (auth.booted && !auth.user)) {
      setHubUrlDraft(auth.hubUrl)
      setError('')
    }
  }, [auth.loginModalOpen, auth.booted, auth.user, auth.hubUrl])

  const isStartupGate = !auth.booted || !auth.user
  const showLoginOverlay = isStartupGate || auth.loginModalOpen

  if (!showLoginOverlay) return <EnterpriseAnnouncementBanner />

  const submitLogin = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await loginEnterprise(username, password)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const saveServerUrl = (): void => {
    updateEnterpriseHubUrl(hubUrlDraft)
    setServerMenuOpen(false)
  }

  return (
    <div
      className={isStartupGate ? css.gateBackdrop : css.modalBackdrop}
      onClick={() => { if (!isStartupGate) closeEnterpriseLoginModal() }}
    >
      <div className={css.serverGearWrap} onClick={(e) => { e.stopPropagation() }}>
        <button
          type="button"
          className={clsx(css.serverGearBtn, serverMenuOpen && css.serverGearBtnActive)}
          aria-label={t('kb.hubUrl')}
          title={t('kb.hubUrl')}
          onClick={() => { setServerMenuOpen(prev => !prev) }}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10" cy="10" r="2.75" />
            <path d="M10 2.5v2m0 11v2m7.5-7.5h-2m-11 0h-2m12.8-5.3-1.4 1.4M6.1 13.9l-1.4 1.4m10.6 0-1.4-1.4M6.1 6.1 4.7 4.7" />
          </svg>
        </button>
        {serverMenuOpen && (
          <div className={css.serverPopover}>
            <span className={css.fieldLabel}>{t('kb.hubUrl')}</span>
            <input
              className={css.input}
              style={{ padding: '7px 10px', fontSize: 12.5 }}
              value={hubUrlDraft}
              onChange={(e: ChangeEvent<HTMLInputElement>) => { setHubUrlDraft(e.target.value) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveServerUrl() } }}
            />
            <div className={css.serverPopoverRow}>
              <button type="button" className={css.serverSaveBtn} onClick={saveServerUrl}>
                {t('kb.saveBtn')}
              </button>
            </div>
          </div>
        )}
      </div>

      <form
        className={isStartupGate ? css.gateForm : css.modalForm}
        onSubmit={(e) => { void submitLogin(e) }}
        onClick={(e) => { e.stopPropagation() }}
      >
        <div className={css.brandHeader}>
          <div className={css.brandLogo} aria-hidden="true">
            <FishLogo size={56} />
          </div>
          <h2 className={css.brandTitle}>{t('kb.welcomeTitle')}</h2>
          <p className={css.brandSubtitle}>{t('kb.welcomeSubtitle')}</p>
        </div>

        <input
          className={css.input}
          aria-label={t('kb.username')}
          placeholder={t('kb.username')}
          value={username}
          onChange={(e: ChangeEvent<HTMLInputElement>) => { setUsername(e.target.value) }}
          autoFocus
        />

        <input
          className={css.input}
          type="password"
          aria-label={t('kb.password')}
          placeholder={t('kb.password')}
          value={password}
          onChange={(e: ChangeEvent<HTMLInputElement>) => { setPassword(e.target.value) }}
        />

        {error && <div className={css.error}>{error}</div>}

        <button type="submit" className={css.submitBtn} disabled={busy}>
          {t('kb.loginBtn')}
        </button>

        {!isStartupGate && (
          <button type="button" className={css.cancelBtn} onClick={() => { closeEnterpriseLoginModal() }}>
            {t('kb.cancel')}
          </button>
        )}
      </form>
    </div>
  )
}
