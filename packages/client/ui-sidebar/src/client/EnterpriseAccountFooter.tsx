/** Bottom-left unified enterprise account & settings menu trigger. */
import { useState, type ChangeEvent, type FormEvent } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import {
  changeEnterprisePassword,
  logoutEnterprise,
  openEnterpriseLoginModal,
  useEnterpriseAuth,
} from './enterprise-auth.ts'
import css from './EnterpriseAccountFooter.module.css'

export interface EnterpriseAccountFooterProps extends PropsLocale<'sidebar'> {
  wide: boolean
  selectPanel: (id: MainPanelId) => void
  openSettings?: (sectionId?: string) => void
}

/**
 * Render the bottom-left unified enterprise account trigger and menu.
 * The full-screen login gate itself lives in `EnterpriseLoginOverlay` (mounted in `shell.overlay`).
 * @param props - Sidebar width state, panel navigator, settings opener, and locale helper.
 * @returns The account trigger and quick menu.
 */
export function EnterpriseAccountFooter({ wide, selectPanel, openSettings, t }: EnterpriseAccountFooterProps) {
  const auth = useEnterpriseAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [pwdOpen, setPwdOpen] = useState(false)
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [pwdErr, setPwdErr] = useState('')
  const [pwdBusy, setPwdBusy] = useState(false)

  const submitChangePwd = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    setPwdErr('')
    setPwdBusy(true)
    try {
      await changeEnterprisePassword(oldPwd, newPwd)
      setOldPwd('')
      setNewPwd('')
      setPwdOpen(false)
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : String(err))
    } finally {
      setPwdBusy(false)
    }
  }

  const deptSummary = auth.user
    ? (auth.user.departments.map(d => d.name).join(' / ')
      || (auth.user.role === 'super_admin' ? t('kb.roleSuperAdmin') : t('kb.noDept')))
    : ''
  const monogram = auth.user ? auth.user.displayName.slice(0, 1).toUpperCase() : '?'

  return (
    <div className={css.wrap}>
      <button
        type="button"
        className={clsx(css.trigger, !wide && css.triggerCompact)}
        title={auth.user ? `${auth.user.displayName} (${deptSummary})` : t('kb.loginBtn')}
        onClick={() => { setMenuOpen(prev => !prev) }}
      >
        <span className={clsx(css.avatar, !auth.user && css.avatarGuest)}>{monogram}</span>
        {wide && (
          <span className={css.meta}>
            <span className={css.name}>{auth.user ? auth.user.displayName : t('kb.loginTitle')}</span>
            <span className={css.sub}>{auth.user ? deptSummary : t('kb.clickToSignIn')}</span>
          </span>
        )}
      </button>

      {menuOpen && (
        <div className={css.menu}>
          {openSettings && (
            <button
              type="button"
              className={css.menuItem}
              onClick={() => {
                setMenuOpen(false)
                openSettings()
              }}
            >
              {t('kb.settings')}
            </button>
          )}
          {auth.user ? (
            <>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => {
                  setMenuOpen(false)
                  selectPanel('knowledge-base' as MainPanelId)
                }}
              >
                {t('kb.openCenter')}
              </button>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => {
                  setMenuOpen(false)
                  setPwdErr('')
                  setPwdOpen(true)
                }}
              >
                {t('kb.changePwdBtn')}
              </button>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => {
                  setMenuOpen(false)
                  openEnterpriseLoginModal()
                }}
              >
                {t('kb.switchAccount')}
              </button>
              <button
                type="button"
                className={clsx(css.menuItem, css.menuDanger)}
                onClick={() => {
                  setMenuOpen(false)
                  void logoutEnterprise()
                }}
              >
                {t('kb.logout')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={css.menuItem}
              onClick={() => {
                setMenuOpen(false)
                openEnterpriseLoginModal()
              }}
            >
              {t('kb.loginTitle')}
            </button>
          )}
        </div>
      )}

      {pwdOpen && (
        <div className={css.modalBackdrop} onClick={() => { setPwdOpen(false) }}>
          <form className={css.modalForm} onSubmit={(e) => { void submitChangePwd(e) }} onClick={(e) => { e.stopPropagation() }}>
            <h3 className={css.brandTitle} style={{ fontSize: 18, textAlign: 'center' }}>{t('kb.changePwdBtn')}</h3>
            <input
              className={css.input}
              type="password"
              aria-label={t('kb.oldPassword')}
              placeholder={t('kb.oldPassword')}
              value={oldPwd}
              onChange={(e: ChangeEvent<HTMLInputElement>) => { setOldPwd(e.target.value) }}
              autoFocus
            />
            <input
              className={css.input}
              type="password"
              aria-label={t('kb.newPassword')}
              placeholder={t('kb.newPassword')}
              value={newPwd}
              onChange={(e: ChangeEvent<HTMLInputElement>) => { setNewPwd(e.target.value) }}
            />
            {pwdErr && <div className={css.error}>{pwdErr}</div>}
            <button type="submit" className={css.submitBtn} disabled={pwdBusy}>{t('kb.saveBtn')}</button>
            <button type="button" className={css.cancelBtn} onClick={() => { setPwdOpen(false) }}>{t('kb.cancel')}</button>
          </form>
        </div>
      )}
    </div>
  )
}
