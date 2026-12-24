// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { RunningWhaleTail } from '../src/client/chat/RunningWhaleTail.tsx'

afterEach(cleanup)

it('uses the decorative two-color Beiliande icon for running turns', () => {
  const { container } = render(<RunningWhaleTail />)
  const icon = container.firstElementChild!
  expect(icon.getAttribute('aria-hidden')).toBe('true')
  expect(icon.querySelector('svg')?.getAttribute('width')).toBe('14')
  expect([...icon.querySelectorAll('path')].map(path => path.getAttribute('fill'))).toEqual(['#183170', '#ed1b10'])
})
