import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Design review P0-3: World starts collapsed on desktop, and EVERY section
// after Today starts collapsed on mobile (coarse pointer) — several tests
// below just need *some* chart DOM to exist/be clickable regardless of
// viewport, so they expand every collapsed section first rather than
// assuming the old "everything expanded by default" behaviour.
async function expandAllSections(page: Page) {
  await page.locator('nav[aria-label="Filters and sections"]').waitFor()
  const collapsed = page.locator('h2 button[aria-expanded="false"]')
  while (await collapsed.count() > 0) await collapsed.first().click()
}

// The first-run modal blocks a cold load. Every test that drives the
// dashboard navigates through this helper, which seeds the "already
// onboarded" flag BEFORE any page script runs (addInitScript), so the modal
// is suppressed. The modal's own tests navigate with a plain page.goto to
// see it.
async function gotoDashboard(page: import('@playwright/test').Page, url = '/') {
  await page.addInitScript(() => {
    try { localStorage.setItem('vh.welcomeSeen', '1') } catch { /* ignore */ }
  })
  await page.goto(briefing(url))
}

// The street is the site's front door; the briefing has its own address.
// Every test here that drives the briefing asks for it by name (the street's
// own tests, at the end of the file, cover the front door and old links).
function briefing(url: string) {
  return /[?&]view=/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}view=briefing`
}

// Shared by every axe scan that runs against the live dashboard (not the
// welcome modal, which is scoped to `dialog[open]` instead and doesn't need
// this): the headline conveyor's lead card fades in on mount (opacity 0 ->
// 1), and axe multiplies a mid-fade element's opacity into its effective
// contrast — scanning during the fade reads the (fully-legible-at-rest) lead
// finding as a transient color-contrast violation. Wait until its EFFECTIVE
// opacity (its own times every ancestor's — exactly what axe blends into
// contrast) reaches 1 before analysing. Callers must also emulateMedia
// reduce first so the 5s rotation timer stays off and no further fade can
// start mid-scan.
async function waitForSettledLeadOpacity(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="lead-finding"]')
    if (!el) return false
    let eff = 1
    for (let n: Element | null = el; n; n = n.parentElement) {
      eff *= parseFloat(getComputedStyle(n).opacity || '1')
    }
    return eff > 0.999
  })
}

test('loads the briefing with real fixture data', async ({ page }) => {
  await gotoDashboard(page, '/')
  await expect(page.getByRole('heading', { name: 'Victorian Housing' })).toBeVisible()
  await expandAllSections(page)
  const charts = page.locator('article svg[role="img"]')
  expect(await charts.count()).toBeGreaterThan(10)      // chart-DOM invariant
  await expect(page.locator('article h3').first()).not.toBeEmpty() // findings non-empty
})

// --- 2.5: collapse defaults ---

test.describe('collapse defaults (2.5: closed everywhere)', () => {
  test('every themed section starts closed on both projects', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    for (const name of ['Prices', 'Rents & vacancy', 'Supply & construction',
                        'Money & credit', 'People', 'Social housing', 'World', 'News']) {
      await expect(page.locator(`section[aria-label="${name}"] h2 button`))
        .toHaveAttribute('aria-expanded', 'false')
    }
  })

  test('a collapsed section is truly bare — heading only', async ({ page }) => {
    await gotoDashboard(page, '/')
    const prices = page.locator('section[aria-label="Prices"]')
    await prices.waitFor()
    expect(await prices.locator(':scope > *:not(h2)').count()).toBe(0)
  })

  test('News still lazy-mounts correctly when opened', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('section[aria-label="News"] h2 button').click()
    await expect(page.locator('section[aria-label="News"]')
      .getByRole('button', { name: /show all \d+ stories/i })).toBeVisible()
  })
})

test('filters update the url and the charts', async ({ page }) => {
  await gotoDashboard(page, '/')
  // On narrow viewports the filter bar's radios live behind a "Filters"
  // disclosure button (a bottom sheet <dialog>) instead of being always
  // visible, per FilterBar.tsx's `hidden sm:flex` / `sm:hidden` split. Wait
  // for the bar to mount (data fetch is async) before checking which layout
  // is in play — isVisible() doesn't itself wait for the element to appear.
  await page.locator('nav[aria-label="Filters and sections"]').waitFor()
  const mobileFilters = page.getByRole('button', { name: 'Filters' })
  if (await mobileFilters.isVisible()) await mobileFilters.click()
  await page.getByRole('radio', { name: '1y' }).first().click()
  await expect(page).toHaveURL(/range=1y/)
})

test('section jump lands with the heading visible below the sticky bar', async ({ page }) => {
  // FilterBar is `sticky top-0` and overlaps the top of the viewport; a
  // scroll-into-view jump must leave the target heading BELOW the bar, not
  // hidden behind it. Both projects render the section chip row (it's
  // outside the `hidden sm:flex` / `sm:hidden` controls split), so this
  // holds on desktop and mobile alike.
  await gotoDashboard(page, '/')
  const nav = page.locator('nav[aria-label="Filters and sections"]')
  await nav.waitFor()
  // Scoped to the jump-chip row: since C1 (collapsible sections) the section
  // heading itself is now ALSO a same-named button (the disclosure toggle).
  // The chip carries its own `aria-label` ("Jump to Prices") specifically so
  // it no longer shares an accessible name with the disclosure toggle.
  await nav.getByRole('button', { name: 'Jump to Prices', exact: true }).click()
  // The jump animates (App.tsx's `jump()` only skips the animation when
  // `prefers-reduced-motion` is actually honoured, which isn't guaranteed
  // across every browser/emulation combination) — wait for window.scrollY
  // to stop moving before measuring, so this isn't a race against the
  // scroll animation still in flight.
  await page.waitForFunction(() => {
    const w = window as unknown as { __lastScrollY?: number }
    const y = window.scrollY
    if (w.__lastScrollY === y) return true
    w.__lastScrollY = y
    return false
  }, undefined, { timeout: 5000, polling: 100 }).catch(() => {})
  const heading = page.locator('section[aria-label="Prices"] h2')
  await expect(heading).toBeVisible()
  const navBox = await nav.boundingBox()
  const headingBox = await heading.boundingBox()
  expect(navBox).not.toBeNull()
  expect(headingBox).not.toBeNull()
  // The heading's top must sit at/below the bottom edge of the sticky bar —
  // i.e. not obscured behind it.
  expect(headingBox!.y).toBeGreaterThanOrEqual(navBox!.y + navBox!.height)
})

test('detail opens, deep-links and closes via back', async ({ page }) => {
  await gotoDashboard(page, '/')
  await expandAllSections(page)   // mobile starts every section collapsed
  await page.getByRole('button', { name: /open details/ }).first().click()
  // Anchored to the query-param boundary (?/&) rather than a bare /s=/:
  // expandAllSections (2.5) leaves a `?sections=...` param in the URL, whose
  // value legitimately contains the substring "s=" and would otherwise
  // false-match the loose regex this test used pre-2.5.
  await expect(page).toHaveURL(/[?&]s=/)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page).not.toHaveURL(/[?&]s=/)
})

test('shared deep link restores the modal', async ({ page }) => {
  await gotoDashboard(page, '/?s=cash_rate')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('axe scan has no serious violations', async ({ page }) => {
  // Scan a SETTLED page. The headline conveyor's cards fade in (opacity
  // 0 -> 1); axe multiplies a mid-fade element's opacity into its effective
  // contrast, so scanning during the fade reads the (fully-legible-at-rest)
  // lead finding as a transient color-contrast violation. Two guards:
  // 1. emulateMedia reduce turns the 5s rotation timer OFF (running folds in
  //    !prefersReducedMotion), so only the single initial mount-fade occurs —
  //    no further fades can start mid-scan. (motion's reducedMotion disables
  //    transform but NOT opacity animations, so this alone is not enough.)
  // 2. Wait until the headline's EFFECTIVE opacity (its own times every
  //    ancestor's — exactly what axe blends into contrast) reaches 1, i.e.
  //    the mount-fade has finished, before analysing. Config-level
  //    reducedMotion does not reach the page in this repo (Playwright quirk);
  //    the per-test emulateMedia above does.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await gotoDashboard(page, '/')
  await waitForSettledLeadOpacity(page)
  const results = await new AxeBuilder({ page }).analyze()
  const serious = results.violations.filter(v =>
    v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map(v => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([])
})

// --- the four keyboard assertions ---
test('keyboard: tab reaches the filter bar radios', async ({ page }) => {
  await gotoDashboard(page, '/')
  // Same mobile bottom-sheet disclosure as above — open it so the radios
  // are actually in the rendered (and therefore tabbable) DOM.
  await page.locator('nav[aria-label="Filters and sections"]').waitFor()
  const mobileFilters = page.getByRole('button', { name: 'Filters' })
  if (await mobileFilters.isVisible()) await mobileFilters.click()
  await page.keyboard.press('Tab')
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() =>
      document.activeElement?.getAttribute('role') === 'radio')) break
    await page.keyboard.press('Tab')
  }
  expect(await page.evaluate(() =>
    document.activeElement?.getAttribute('role'))).toBe('radio')
})

test('keyboard: modal traps focus and escape closes it', async ({ page }) => {
  await gotoDashboard(page, '/?s=cash_rate')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // Native <dialog>+showModal() is expected to make the rest of the document
  // inert, so repeated Tab presses should never move focus outside it.
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab')
  const focusInside = await page.evaluate(() => {
    const d = document.querySelector('dialog[open]')
    return !!d && d.contains(document.activeElement)
  })
  expect(focusInside).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page).not.toHaveURL(/s=/)
})

test('keyboard: charts are reachable as accessible images', async ({ page }) => {
  await gotoDashboard(page, '/')
  await expandAllSections(page)   // mobile starts every section collapsed
  const first = page.locator('article button').first()
  await first.focus()
  expect(await first.evaluate(el => el === document.activeElement)).toBe(true)
  await expect(page.locator('article svg[role="img"]').first())
    .toHaveAttribute('aria-label', /.+/)
})

test('keyboard/motion: reduced motion suppresses the draw-in', async ({ page }) => {
  // Both projects also declare reducedMotion: 'reduce' at the config level,
  // but that context option has been confirmed (via instrumented diagnostic
  // runs) to NOT reliably reach this page's `matchMedia` on this Playwright/
  // Chromium build — colorScheme propagates the same way and does take
  // effect, so this is specific to reducedMotion, not a general emulation
  // failure. Call emulateMedia explicitly so the emulation this test relies
  // on is actually real, not assumed from config.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await gotoDashboard(page, '/')
  await expandAllSections(page)   // mobile starts every section collapsed
  const first = page.locator('article svg[role="img"]').first()
  await first.waitFor()
  // Assert the precondition FIRST: if emulation ever silently stops working
  // again, this fails loudly with an obvious reason instead of racing on
  // IntersectionObserver timing and producing a confusing "Received: 1".
  expect(await page.evaluate(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  // Give the first chart's IntersectionObserver every chance to fire before
  // asserting the negative below — otherwise a pass is ambiguous between
  // "correctly suppressed" and "observer just hadn't run yet", which is
  // exactly the race that made this test flaky.
  await first.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  // LineChart's `reduced()` check must gate the class off entirely — assert
  // the DOM invariant directly rather than a CSS-derived proxy that's empty
  // either way.
  const drawInCount = await page.evaluate(() => document.querySelectorAll('.draw-in').length)
  expect(drawInCount).toBe(0)   // JS gate suppressed the animation entirely
})

// T3 acceptance test (design review P0-1): the approved lead-finding card
// must actually reach the fold. 393×852 is the owner's own phone size cited
// in the design review's evidence (offsetTop 1687 on the old build); the
// "mobile" project's Pixel 7 default (412×839) is close but not that exact
// figure, so this test pins the viewport explicitly rather than trusting
// the project default, and only runs once (under the mobile project) since
// the check is about a touch-device fold, not a breakpoint sweep.
test.describe('mobile fold: lead-finding card', () => {
  test.use({ viewport: { width: 393, height: 852 } })

  test('one full finding sentence is visible at scroll 0', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'phone-fold check, not a breakpoint sweep')
    await gotoDashboard(page, '/')
    const lead = page.getByTestId('lead-finding')
    await lead.waitFor()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    const box = await lead.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.y + box!.height).toBeLessThanOrEqual(852)
  })
})

// Companion to the reduced-motion test above: proves the draw-in class
// actually ships by default when motion IS allowed, so the assertion above
// can't pass simply because the feature was deleted.
test.describe('with motion enabled', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('charts animate in when motion is allowed', async ({ page }) => {
    // Mirrors the reduced-motion test: don't rely solely on the config-level
    // context option (see note above — it's not proven reliable), assert
    // the real, current state explicitly via emulateMedia + matchMedia.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await gotoDashboard(page, '/')
    await expandAllSections(page)   // mobile starts every section collapsed
    const first = page.locator('article svg[role="img"]').first()
    await first.waitFor()
    expect(await page.evaluate(() =>
      matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false)
    // drawn only flips true once the IntersectionObserver reports the chart
    // in view — force that regardless of where it lands in the viewport.
    await first.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => document.querySelectorAll('.draw-in').length > 0)
    const drawIn = await page.evaluate(() => document.querySelectorAll('.draw-in').length)
    expect(drawIn).toBeGreaterThan(0)
  })
})

// 2.5 headline conveyor. page.clock lets us fast-forward the 5s interval
// deterministically; install() must precede goto().
test.describe('headline conveyor', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('the lead finding advances after 5 s when motion is allowed', async ({ page }) => {
    await page.clock.install()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await gotoDashboard(page, '/')
    const lead = page.getByTestId('lead-finding')
    await lead.waitFor()
    const before = await lead.textContent()
    await page.clock.fastForward(5100)
    await expect(lead).not.toHaveText(before!)
  })

  test('pause halts rotation', async ({ page }) => {
    await page.clock.install()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await gotoDashboard(page, '/')
    const lead = page.getByTestId('lead-finding')
    await lead.waitFor()
    const before = await lead.textContent()
    await page.getByRole('button', { name: 'Pause rotating findings' }).click()
    await page.clock.fastForward(15000)
    await expect(lead).toHaveText(before!)
  })
})

test('reduced motion: the conveyor never auto-advances', async ({ page }) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await gotoDashboard(page, '/')
  const lead = page.getByTestId('lead-finding')
  await lead.waitFor()
  // Loud precondition (2.2 gotcha): config-level reducedMotion is not
  // trusted — assert the page actually sees the preference.
  expect(await page.evaluate(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  const before = await lead.textContent()
  await page.clock.fastForward(15000)
  await expect(lead).toHaveText(before!)
})

test.describe('sections personalisation (2.5)', () => {
  test('?sections= deep link opens exactly those sections', async ({ page }) => {
    await gotoDashboard(page, '/?sections=rents,money')
    await expect(page.locator('section[aria-label="Rents & vacancy"] h2 button'))
      .toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('section[aria-label="Money & credit"] h2 button'))
      .toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('section[aria-label="Prices"] h2 button'))
      .toHaveAttribute('aria-expanded', 'false')
  })

  test('Sections popover: open with keyboard, tick a section, Esc closes', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.getByRole('button', { name: 'Sections' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Choose sections' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: 'Prices' }).check()
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(page.locator('section[aria-label="Prices"] h2 button'))
      .toHaveAttribute('aria-expanded', 'true')
    expect(new URL(page.url()).searchParams.get('sections')).toBe('prices')
  })
})

test.describe('first-run welcome modal', () => {
  test('blocks a cold load; Show everything enters and does not re-show on reload', async ({ page }) => {
    await page.goto(briefing('/'))   // plain: no bypass, so the modal appears
    const dialog = page.getByRole('dialog', { name: /choose your sections/i })
    await expect(dialog).toBeVisible()
    // Enter is disabled until at least one section is chosen.
    await expect(dialog.getByRole('button', { name: 'Enter dashboard' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Show everything' }).click()
    await expect(dialog).not.toBeVisible()
    // Every themed section is now open.
    await expect(page.locator('section[aria-label="Prices"] h2 button'))
      .toHaveAttribute('aria-expanded', 'true')
    // Reload: onboarded, so no modal.
    await page.reload()
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await expect(page.getByRole('dialog', { name: /choose your sections/i })).not.toBeVisible()
  })

  test('Enter opens exactly the chosen section and Esc cannot skip', async ({ page }) => {
    await page.goto(briefing('/'))
    const dialog = page.getByRole('dialog', { name: /choose your sections/i })
    await expect(dialog).toBeVisible()
    // Esc does not dismiss a required dialog.
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: 'Money & credit' }).check()
    await dialog.getByRole('button', { name: 'Enter dashboard' }).click()
    await expect(dialog).not.toBeVisible()
    await expect(page.locator('section[aria-label="Money & credit"] h2 button'))
      .toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('section[aria-label="Prices"] h2 button'))
      .toHaveAttribute('aria-expanded', 'false')
    expect(new URL(page.url()).searchParams.get('sections')).toBe('money')
  })

  test('the modal itself has no serious axe violations', async ({ page }) => {
    await page.goto(briefing('/'))
    await expect(page.getByRole('dialog', { name: /choose your sections/i })).toBeVisible()
    // Scope axe to the OPEN dialog only (dialog[open] = the welcome modal;
    // the SectionsControl popover dialog is closed/display:none). This keeps
    // the dashboard CONVEYOR — which is fading in behind the modal on this
    // un-reduced, un-settled load — out of the scan, so the test measures the
    // modal's own contrast without re-inheriting the conveyor-fade race the
    // dashboard axe test guards against separately.
    const results = await new AxeBuilder({ page }).include('dialog[open]').analyze()
    const serious = results.violations.filter(v =>
      v.impact === 'serious' || v.impact === 'critical')
    expect(serious.map(v => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([])
  })
})

// Regression: the detail modal (native <dialog>) rendered its main text black
// because the document never declared a dark color-scheme, so the UA-default
// `color: CanvasText` resolved to black. The two other dialogs masked it by
// setting `text-ink`; DetailView didn't. Fix = `color-scheme: dark` on :root
// (fixes CanvasText + native <select>/checkboxes/scrollbars) plus `text-ink`
// on DetailView so its heading uses the exact token off-white, like its siblings.
test('detail modal heading renders in the light theme ink, not black', async ({ page }) => {
  await gotoDashboard(page, '/?s=cash_rate')   // deep-links the detail modal open
  const heading = page.locator('dialog[open] h2').first()
  await expect(heading).toBeVisible()
  // --ink #ECEAF4 = rgb(236, 234, 244); the bug rendered this near-black.
  await expect
    .poll(() => heading.evaluate(el => getComputedStyle(el).color))
    .toBe('rgb(236, 234, 244)')
  // Root-cause guard: the document declares a dark color-scheme, so every
  // native control (dialogs, <select>, checkboxes) renders dark.
  const scheme = await page.evaluate(() =>
    getComputedStyle(document.documentElement).colorScheme)
  expect(scheme).toContain('dark')
})

// Task 15: the geo-scoping headline guard — switching geo must genuinely
// change what's on screen (the card SET, not just card contents), and the
// footnote must name what isn't published for the selected geo. Re-targeted
// (post-review) at `land` specifically: a bare card-count inequality is
// satisfied by `input_costs` alone (an untouched, permanently
// melbourne-only chart) and stays green whether land's region_mode flip is
// present, absent, or reverted — it doesn't prove the one behaviour this
// task delivered. The assertions below do: land (region_mode="geo", real
// regional_vic data landed in Task 9) must appear in the Regional grid too,
// and the footnote must name input_costs (the genuinely melbourne-only
// chart), never land.
test('switching geo changes which charts exist, and the land chart genuinely tracks the flip', async ({ page }) => {
  const supply = () => page.locator('section[aria-label="Supply & construction"]')

  await gotoDashboard(page, '/?geo=melbourne&sections=supply')
  await supply().waitFor()
  const melbCards = await supply().locator('article').count()
  await expect(supply().getByText('Greenfield land supply', { exact: true })).toBeVisible()

  await gotoDashboard(page, '/?geo=regional_vic&sections=supply')
  await supply().waitFor()
  const regionalCards = await supply().locator('article').count()
  // Supplementary check: the card SET differs by geo — not merely the
  // contents. Kept, but not the guard (see comment above).
  expect(regionalCards).not.toBe(melbCards)
  // THE guard: land is published for Regional Vic too (Task 9 + the
  // region_mode flip) — this fails if the flip is reverted.
  await expect(supply().getByText('Greenfield land supply', { exact: true })).toBeVisible()
  // The footnote names what isn't published here — input_costs (genuinely
  // melbourne-only), never land (which now legitimately covers both regions).
  const footnote = page.getByTestId('geo-footnote')
  await expect(footnote).toContainText(/not published for Regional Vic/i)
  await expect(footnote).toContainText(/Construction input costs/i)
  await expect(footnote).not.toContainText(/Greenfield land supply/i)
})

// 2026-07-24 banner batch: (1) the headline banner is now geo-aware and
// always on, so it must actually rotate under a non-default geo too, not
// just under the default melbourne view (already covered by the "headline
// conveyor" describe above); (2) unavailable-source cards sort to the end of
// their section as compact rows.
test.describe('banner + outage cards (2026-07-24)', () => {
  test.use({ reducedMotion: 'no-preference' })

  // Scratch-checked (see task-3-report.md): site.real.json carries 9 charts
  // with a regional_vic finding, well above the "≥3" bar this test needs to
  // safely assert rotation rather than mere static presence.
  test('the banner rotates under Regional Vic with regional findings', async ({ page }) => {
    await page.clock.install()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await gotoDashboard(page, '/?geo=regional_vic')
    const lead = page.getByTestId('lead-finding')
    await lead.waitFor()
    const before = await lead.textContent()
    await page.clock.fastForward(5100)
    await expect(lead).not.toHaveText(before!)
  })

  // site.real.json's Prices section has two dead charts (reiv_median,
  // auctions — both status 'failed' with no historical geo coverage) and
  // four healthy ones; reiv_median leads auctions in registry order, ahead
  // of two of the healthy charts. Assert the STRUCTURAL invariant (every
  // outage row sits after every healthy card in the section's own chart
  // grid, never interleaved) rather than just "a row exists somewhere" —
  // scoped to the grid's own direct children so the (also healthy,
  // `<article>`-rendering) "Wider context" band underneath it can't
  // false-fail this by sitting after the outage rows in DOM order.
  test('dead sources sit at the end of Prices as compact rows, after every healthy card', async ({ page }) => {
    await gotoDashboard(page, '/?geo=melbourne&sections=prices')
    const prices = page.locator('section[aria-label="Prices"]')
    await prices.waitFor()
    const rows = prices.getByTestId('outage-row')
    await expect(rows.first()).toBeVisible()
    expect(await rows.count()).toBeGreaterThanOrEqual(2)   // reiv_median + auctions
    const orderOk = await page.evaluate(() => {
      const section = document.querySelector('section[aria-label="Prices"]')!
      const grid = section.querySelector(':scope > div.grid')
      if (!grid) return false
      const cells = [...grid.children]
      const isOutage = (el: Element) => el.querySelector('[data-testid="outage-row"]') != null
      const firstOutage = cells.findIndex(isOutage)
      return firstOutage !== -1 &&
        cells.every((c, i) => (i < firstOutage) === !isOutage(c))
    })
    expect(orderOk).toBe(true)
  })
})

// Task 10: staleness-chip explainer popovers + the height-aware grid.
// e2e's `now` is the wall clock running against frozen fixtures, so NOTHING
// below may assert a specific ageing/stale kind or date — every assertion is
// kind-independent (the stable ' — why?' trigger suffix, ' — details' panel
// suffix, 'Latest data:' body text, or a structural DOM/layout check).
test.describe('staleness-chip explainer popovers (Task 10)', () => {
  // Adaptation from the brief: `getByRole('button', { name: 'Rents & vacancy' })`
  // (no `exact`) is ambiguous in the real app — FilterBar's always-rendered
  // "Jump to section" row (outside the hidden sm:flex / sm:hidden split, see
  // the "section jump" test above) has its own button
  // `aria-label="Jump to Rents & vacancy"`, and Playwright's default
  // substring name-matching matches "Rents & vacancy" against that longer
  // label too — two matches, `.click()` throws a strict-mode violation.
  // `exact: true` scopes it to the disclosure toggle alone (confirmed
  // against the built app: non-exact matches 2, exact matches 1).
  test('staleness chip opens a keyboard-operable explainer popover', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Rents & vacancy', exact: true }).click()
    const chip = page.getByRole('button', { name: / — why\?$/ }).first()
    await chip.focus()
    await page.keyboard.press('Enter')
    const panel = page.getByRole('group', { name: / — details$/ }).first()
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Latest data:')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(chip).toBeFocused()
  })

  test('axe: no serious violations with an explainer popover open', async ({ page }) => {
    // Same settled-opacity guard as the main axe scan above (post-2.5
    // lesson: axe must never scan mid-fade) — the popover itself doesn't
    // animate, but the page it's opened on on still carries the headline
    // conveyor's mount-fade.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gotoDashboard(page, '/')
    await waitForSettledLeadOpacity(page)
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Rents & vacancy', exact: true }).click()
    await page.getByRole('button', { name: / — why\?$/ }).first().click()
    await expect(page.getByRole('group', { name: / — details$/ }).first()).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical'))
      .toEqual([])
  })

  // Same exact-match adaptation as above ("Jump to Money & credit" is a
  // substring superset of "Money & credit").
  test('wider-context band never leaves a half-empty row', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Money & credit', exact: true }).click()
    const band = page.getByTestId('context-band').first()
    await expect(band).toBeVisible()
    // every direct child of the band's grid is either paired or spanning:
    // count children with/without the span class; an unpaired non-spanning
    // child is the void this feature removes.
    const counts = await band.locator(':scope > div.grid > div').evaluateAll(els => {
      const spans = els.filter(e => e.className.includes('col-span-2')).length
      return { total: els.length, spans }
    })
    expect((counts.total - counts.spans) % 2).toBe(0)
  })

  // Task 9: the spanning mortgage card lays its two minis ('New' /
  // 'Outstanding') side-by-side once the row gives it the width to
  // (ChartCard's `fullWidth`, driven by buildRows — a JS decision, not a
  // media query), but the `sm:grid-cols-2` class that realises that only
  // takes effect at >=640px, so the visual result still differs by
  // viewport: stacked on the narrow mobile (Pixel 7) project, side-by-side
  // on desktop. Confirmed against the built app: mobile boxes have disjoint
  // y-ranges (dy ~192px); desktop boxes share the same y (dx ~485px, dy 0).
  // Follows the file's existing per-project `test.skip` idiom (see "mobile
  // fold: lead-finding card" above) rather than branching assertions
  // in one test on `testInfo.project.name`.
  test('mortgage minis stack vertically on the mobile project', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'viewport-specific layout check')
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Money & credit', exact: true }).click()
    const newBox = await page.getByText('New', { exact: true }).boundingBox()
    const outBox = await page.getByText('Outstanding', { exact: true }).boundingBox()
    expect(newBox).not.toBeNull()
    expect(outBox).not.toBeNull()
    // Stacked: no vertical overlap between the two headings' bounding boxes.
    const overlapY = newBox!.y < outBox!.y + outBox!.height &&
      outBox!.y < newBox!.y + newBox!.height
    expect(overlapY).toBe(false)
  })

  test('mortgage minis sit side-by-side on the desktop project', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'viewport-specific layout check')
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Money & credit', exact: true }).click()
    const newBox = await page.getByText('New', { exact: true }).boundingBox()
    const outBox = await page.getByText('Outstanding', { exact: true }).boundingBox()
    expect(newBox).not.toBeNull()
    expect(outBox).not.toBeNull()
    // Side-by-side: the two headings' vertical ranges overlap (same row).
    const overlapY = newBox!.y < outBox!.y + outBox!.height &&
      outBox!.y < newBox!.y + newBox!.height
    expect(overlapY).toBe(true)
  })
})

// Task 2 (2026-08-03): the detail modal's always-on geography chip — every
// chart modal must name the ONE geography it plots, both in the dialog's
// accessible name (DetailView's `aria-label={`${chart.title} — ${regionLabel}`}`)
// and as a visible <Chip> inside it. Targets cash_rate (site.real.json:
// region_mode "fixed:australia", section "money") specifically: a
// fixed-region chart's modal geography is always 'Australia' regardless of
// the selected geo filter, so this is a time-independent, filter-independent
// assertion — unlike the geo-scoped charts elsewhere in this file, nothing
// here depends on frozen-fixture staleness kinds or dates.
test.describe('modal geography chip (Task 2, 2026-08-03)', () => {
  test('the chart modal always names its geography', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    // Same exact-match adaptation as the Task 10 tests above ("Jump to Money
    // & credit" is a substring superset of "Money & credit").
    await page.getByRole('button', { name: 'Money & credit', exact: true }).click()
    const money = page.locator('section[aria-label="Money & credit"]')
    // ChartCard's per-card open button: aria-label={`${chart.title} — open
    // details`} (cash_rate's title is "RBA cash rate target").
    await money.getByRole('button', { name: 'RBA cash rate target — open details' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAccessibleName(/ — Australia$/)
    await expect(dialog.getByText('Australia', { exact: true })).toBeVisible()
  })

  // The fixed:australia case above pins a chart whose region never moves
  // with the geo filter. This complements it with a geo-scoped chart (region
  // follows the modal's own geo) — 'Rents & vacancy''s first card
  // (rent_growth, region_mode "geo") under the default geo. Time-independent:
  // asserts one of the five canonical REGION_BADGE labels renders, not any
  // specific one, since the default geo itself isn't pinned by this test.
  test('a geo-scoped chart modal also names its geography', async ({ page }) => {
    await gotoDashboard(page, '/')
    await page.locator('nav[aria-label="Filters and sections"]').waitFor()
    await page.getByRole('button', { name: 'Rents & vacancy', exact: true }).click()
    const rents = page.locator('section[aria-label="Rents & vacancy"]')
    await rents.getByRole('button', { name: /open details/ }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(
      /^(Melbourne|Regional Vic|Victoria-wide|Australia|Global)$/)).toBeVisible()
  })
})

// --- The street: the landing page ---

test.describe('the street', () => {
  const label = (page: Page, id: string) => page.locator(`#street-label-${id}`)
  const panel = (page: Page) => page.getByTestId('street-panel')

  // Still by default, so nothing a test clicks is moving under the pointer;
  // 'with motion allowed' below turns it back on for the tests that need it.
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }) })

  test('is the front door: every stop carries a figure and opens its panel', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'The housing market, as a street' })).toBeVisible()
    await expect(page.locator('.street-label')).toHaveCount(11)
    await expect(label(page, 'bank')).toContainText('%')
    await expect(page.getByText(/Stand-in picture/)).toBeVisible()
    // The page itself never scrolls sideways; only the picture does.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    await label(page, 'bank').click()
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/[?&]h=bank/)
    await expect(panel(page).getByRole('heading', { name: 'The bank' })).toBeFocused()
    await expect(panel(page).locator('article svg[role="img"]').first()).toBeVisible()
    await expect(label(page, 'bank')).toHaveAttribute('aria-expanded', 'true')
    // The open stop is in the part of the picture the panel leaves clear.
    const box = (await label(page, 'bank').boundingBox())!
    const clear = (await page.getByTestId('street-scroller').boundingBox())!
    const covered = await panel(page).evaluate(el => getComputedStyle(el).position === 'absolute'
      ? el.getBoundingClientRect().width : 0)
    expect(box.x).toBeGreaterThanOrEqual(clear.x - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(clear.x + clear.width - covered + 1)

    await page.goBack()
    await expect(panel(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/[?&]h=/)
  })

  test('is operable from the keyboard: Enter opens, Escape closes and focus returns', async ({ page }) => {
    await page.goto('/')
    await label(page, 'people').focus()
    await page.keyboard.press('ArrowRight')
    await expect(label(page, 'rent')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel(page).getByRole('heading', { name: 'The flats to let' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(label(page, 'rent')).toBeFocused()
    await expect(page).not.toHaveURL(/[?&]h=/)
  })

  test('a far stop is brought into view when it is opened from the list', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('region', { name: 'The street at a glance' })
      .getByRole('button', { name: /The land release/ }).click()
    await expect(panel(page)).toBeVisible()
    await expect(label(page, 'land')).toBeInViewport()
    await expect(label(page, 'bank')).not.toBeInViewport()
  })

  test('a chart opened from a panel closes back to the panel', async ({ page }) => {
    await page.goto('/?h=bank')
    await panel(page).getByRole('button', { name: /open details/ }).first().click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toBeVisible()
    await expect(page).toHaveURL(/[?&]h=bank&s=/)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/[?&]h=bank$/)
  })

  test('switches to the briefing and back, and opens the briefing at a section', async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('vh.welcomeSeen', '1') } catch { /* ignore */ }
    })
    await page.goto('/')
    const views = page.getByRole('navigation', { name: 'Views' })
    await views.getByRole('link', { name: 'Briefing' }).click()
    await expect(page).toHaveURL(/[?&]view=briefing/)
    await expect(page.locator('nav[aria-label="Filters and sections"]')).toBeVisible()
    await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Street' }).click()
    await expect(page.getByTestId('street-stage')).toBeVisible()

    await label(page, 'rent').click()
    await panel(page).getByRole('link', { name: /Open the briefing at/ }).click()
    await expect(page).toHaveURL(/view=briefing.*sections=rents/)
    const rents = page.locator('section[aria-label="Rents & vacancy"]')
    await expect(rents.locator('h2 button')).toHaveAttribute('aria-expanded', 'true')
    await expect(rents).toBeInViewport()
    await page.goBack()
    await expect(panel(page)).toBeVisible()
  })

  test('a link written before the street existed still opens the briefing', async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('vh.welcomeSeen', '1') } catch { /* ignore */ }
    })
    await page.goto('/?s=cash_rate')
    await expect(page.locator('dialog[open]')).toBeVisible()
    await expect(page.locator('nav[aria-label="Filters and sections"]')).toBeAttached()
    await expect(page.getByTestId('street-stage')).toHaveCount(0)
  })

  test('starts still for a reader who asked for less motion, with arrows to move the picture', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible()
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    const scroller = page.getByTestId('street-scroller')
    await page.getByRole('button', { name: 'Move along the street, toward the edge of town' }).click()
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(100)
    await expect(page.getByRole('button', { name: 'Move along the street, toward the city' })).toBeVisible()
  })

  test('has no serious axe violations, closed or with a stop open', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.street-label')).toHaveCount(11)
    const scan = async () => {
      const results = await new AxeBuilder({ page }).analyze()
      return results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
        .map(v => `${v.id}: ${v.nodes[0]?.target}`)
    }
    expect(await scan()).toEqual([])
    await label(page, 'house').click()
    await expect(panel(page).locator('article svg[role="img"]').first()).toBeVisible()
    // The panel slides in; scan it at rest.
    await page.waitForTimeout(400)
    expect(await scan()).toEqual([])
  })

  test.describe('with motion allowed', () => {
    test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'no-preference' }) })

    test('the tram, cars and trees run, and Pause holds them where they are', async ({ page }) => {
      await page.goto('/')
      const pause = page.getByRole('button', { name: 'Pause motion' })
      await expect(pause).toBeVisible()
      const running = () => page.evaluate(() =>
        document.getAnimations().filter(a => a.playState === 'running').length)
      await expect.poll(running).toBeGreaterThan(5)
      await pause.click()
      await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible()
      expect(await running()).toBe(0)
      const where = () => page.evaluate(() =>
        [...document.querySelectorAll('.street-mover')].map(m => getComputedStyle(m).transform).join('|'))
      const held = await where()
      await page.waitForTimeout(300)
      expect(await where()).toBe(held)
      // Remembered on the next visit.
      await page.reload()
      await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible()
    })

    test('the picture follows the mouse, far things slower than near, and rests while a stop is open', async ({ page, isMobile }) => {
      test.skip(isMobile, 'a touch screen swipes the picture instead')
      await page.goto('/')
      const scroller = page.getByTestId('street-scroller')
      const box = (await scroller.boundingBox())!
      const left = () => scroller.evaluate(el => el.scrollLeft)
      const y = box.y + box.height * 0.3
      await page.mouse.move(box.x + 60, y)
      await page.mouse.move(box.x + box.width - 60, y, { steps: 20 })
      const max = await scroller.evaluate(el => el.scrollWidth - el.clientWidth)
      await expect.poll(left).toBeGreaterThan(max - 2)
      // The far layer has slid behind the street.
      expect(await page.locator('.street-back').evaluate(el => el.style.transform)).toMatch(/translate3d\(\d/)
      await expect(page.locator('.street-arrow')).toHaveCount(0)
      await page.mouse.move(box.x + box.width / 2, y, { steps: 10 })
      await expect.poll(async () => Math.abs(await left() - max / 2)).toBeLessThan(4)

      // Open a stop: the picture settles on it and stops following.
      await page.locator('#street-label-social').click()
      await expect(page.getByTestId('street-panel')).toBeVisible()
      let settled = -1
      await expect.poll(async () => {
        const was = settled
        settled = await left()
        return settled === was
      }, { intervals: [300] }).toBe(true)
      await page.mouse.move(box.x + 80, y, { steps: 10 })
      await page.waitForTimeout(500)
      expect(await left()).toBe(settled)
      await expect(page.locator('.street-arrow').first()).toBeVisible()
    })
  })
})
