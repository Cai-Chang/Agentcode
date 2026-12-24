/** Keyless real-profile checks for the default official-home decoration and native input isolation. */
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { ZH_BROWSER_LOCALE } from './support.ts'

const artifacts = fileURLToPath(new URL('../../../.artifacts/home-whale/', import.meta.url))

describe('Beiliande home mark in the default web profile', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let consoleState: ReturnType<typeof watchConsole>
  let captureDir: string

  beforeAll(async () => {
    await mkdir(artifacts, { recursive: true })
    captureDir = await mkdtemp(join(artifacts, 'run-'))
    scaffold = await launchWebScaffold({ firstUse: true })
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: ZH_BROWSER_LOCALE })
    consoleState = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl)
    await page.locator('svg[width="176"][aria-hidden="true"]').waitFor()
    await page.locator('[data-composer-input]').waitFor()
  }, 120_000)

  afterAll(async () => {
    try {
      await browser?.close()
    } finally {
      await scaffold?.close()
    }
  })

  it('displays Beiliande without intercepting draft input', async () => {
    const mark = page.locator('svg[width="176"][aria-hidden="true"]')
    expect(await mark.locator('path').evaluateAll(paths => paths.map(path => path.getAttribute('fill'))))
      .toEqual(['#183170', '#ed1b10'])
    const input = page.locator('[data-composer-input]')
    await input.fill('保留这个试用草稿')
    expect(await input.innerText()).toBe('保留这个试用草稿')
    await input.fill('')
  })

  it('paints the decoration between the Conversation background and the home content', async () => {
    const order = await page.locator('svg[width="176"][aria-hidden="true"]').evaluate((node) => {
      // The canvas's negative z-index resolves in the nearest ancestor that establishes a stacking context. Walk up to
      // the document root and report the first one, which must be the home Conversation root that paints the background.
      const stacking = (element: Element): boolean => {
        const style = getComputedStyle(element)
        return style.isolation === 'isolate' || (style.zIndex !== 'auto' && style.position !== 'static')
          || style.transform !== 'none' || style.opacity !== '1' || style.filter !== 'none'
      }
      let context: Element | null = node.parentElement
      while (context !== null && context !== document.documentElement && !stacking(context)) context = context.parentElement
      if (context === null || context === document.documentElement) return { found: false }
      return {
        found: true,
        canvasZIndex: getComputedStyle(node).zIndex,
        conversationPhase: context.getAttribute('data-phase'),
        isolation: getComputedStyle(context).isolation,
        paintsBackground: getComputedStyle(context).backgroundColor !== 'rgba(0, 0, 0, 0)',
      }
    })
    expect(order).toEqual({
      found: true, canvasZIndex: '-1', conversationPhase: 'hero', isolation: 'isolate', paintsBackground: true,
    })
  })

  it('loads from the default composition without a separately enabled bundle', async () => {
    await page.reload()
    await page.locator('svg[width="176"][aria-hidden="true"]').waitFor()
    const facts = await page.locator('svg[width="176"][aria-hidden="true"]').evaluate(node => ({
      count: document.querySelectorAll('svg[width="176"][aria-hidden="true"]').length,
      hiddenFromAssistiveTech: node.getAttribute('aria-hidden'),
      pointerEvents: getComputedStyle(node).pointerEvents,
      nativeComposer: document.querySelectorAll('[data-composer-seat]').length,
      scrollInChildrenOutlet: node.parentElement?.querySelector(
        ':scope > [data-slot-children="conversation.hero.frame"] > [data-conversation-scroll]',
      ) != null,
    }))
    expect(facts).toMatchInlineSnapshot(`
      {
        "count": 1,
        "hiddenFromAssistiveTech": "true",
        "nativeComposer": 1,
        "pointerEvents": "none",
        "scrollInChildrenOutlet": true,
      }
    `)
    expect(consoleState.pageErrors).toEqual([])
    expect(consoleState.warnings).toEqual([])
  })

  it('fits a narrow home in either theme', async () => {
    const settings = scaffold.ctx.get('settings')!
    try {
      await page.setViewportSize({ width: 390, height: 844 })
      for (const preference of ['light', 'dark'] as const) {
        await settings.update('ui-theme', { preference })
        const box = (await page.locator('svg[width="176"][aria-hidden="true"]').boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(390)
        await page.screenshot({ path: join(captureDir, preference + '.png') })
      }
    } finally {
      await page.setViewportSize({ width: 1440, height: 960 })
      await settings.update('ui-theme', { preference: 'light' })
    }
  })
})
