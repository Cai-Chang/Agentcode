// @vitest-environment jsdom
/** The body registers into the shared card registry with its copy and leaves both on unload. */
import { cleanup, render, screen } from '@testing-library/react'
import { Context } from '@bld/cordis'
import { LocaleRuntime } from '@bld/bld-client-locale/client'
import { brandString } from '@bld/bld-brand'
import type { ActionCardId } from '@bld/bld-action-cards/types'
import type { SessionId } from '@bld/bld-session/types'
import type { ActionCardDescriptor } from '@bld/bld-client-ui-action-cards/client'
import { FoldedText } from '@bld/bld-client-ui-action-cards/src/client/Card.tsx'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { apply, inject } from '../src/client/mount.ts'
import { apply as hostApply } from '../src/index.ts'
import { en } from '../src/client/locales.ts'

afterEach(() => { cleanup(); localStorage.clear() })

it('registers the page body and its copy for the plugin lifetime', async () => {
  hostApply()
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const unregister = vi.fn()
  const register = vi.fn((_descriptor: ActionCardDescriptor<'creationRecommendations'>) => unregister)
  ctx.provide('actionCards', { register })
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  const fiber = await ctx.plugin({ inject, apply })
  const descriptor = register.mock.calls[0]![0]
  expect(descriptor).toMatchObject({ action: 'create_personalized_page', locale: 'creationRecommendations' })
  expect(locale.bind('creationRecommendations')('heading')).toBe('Personalized pages')
  const t = locale.bind('creationRecommendations')
  render(<descriptor.Body proposal={{ cardId: brandString<ActionCardId>('card'), turn: 1, action: 'create_personalized_page', title: 'Counter', brief: 'Keep count.',
    details: { slot: 'page' } }} decision={undefined} sessionId={brandString<SessionId>('session')} summary={null} fallback={null} Folded={FoldedText} act={vi.fn()} t={t} />)
  expect(screen.getByRole('note').textContent).toContain(en.creationCost)
  await fiber.dispose()
  expect(unregister).toHaveBeenCalledOnce()
  expect(locale.bind('creationRecommendations')('heading')).toBe('heading')
})
