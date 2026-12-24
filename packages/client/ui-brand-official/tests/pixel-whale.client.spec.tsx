// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import { PixelWhale } from '../src/client/home-whale/PixelWhale.tsx'

afterEach(cleanup)

it('shows the decorative Beiliande mark only on the home screen', () => {
  const theme = themeHooks()
  const view = render(<PixelWhale {...theme} hero><p>content</p></PixelWhale>)
  const mark = view.container.querySelector('svg')
  expect(mark?.getAttribute('aria-hidden')).toBe('true')
  expect(mark?.querySelectorAll('path')).toHaveLength(2)
  expect(mark?.nextElementSibling?.textContent).toBe('content')
  view.rerender(<PixelWhale {...theme} hero={false}><p>session</p></PixelWhale>)
  expect(view.container.querySelector('svg')).toBeNull()
  expect(view.container.textContent).toBe('session')
})
