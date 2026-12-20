import { expect, test, type Page } from '@playwright/test'

async function checkNoOverflow(page: Page): Promise<void> {
  const overflow = await page.locator('html').evaluate((el) => {
    const htmlEl = el as unknown as { scrollWidth: number; clientWidth: number }
    return htmlEl.scrollWidth > htmlEl.clientWidth
  })
  expect(overflow).toBe(false)
}

async function onboardGuest(page: Page, lang: 'en' | 'ar' = 'en'): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try it now' }).click()
  if (lang === 'ar') {
    await page.getByRole('button', { name: 'العربية' }).click()
    await page.getByRole('button', { name: 'متابعة' }).click()
    await page.getByRole('button', { name: /متوازن/i }).click()
    await page.getByRole('button', { name: 'متابعة' }).click()
    await page.getByRole('button', { name: 'ابدأ اليوم' }).click()
  } else {
    await page.getByRole('button', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: /Steady/i }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Start today' }).click()
  }
  await expect(page).toHaveURL(/\/$/)
}

test.describe('Tazkiyah E2E journeys', () => {
  test('onboarding -> complete Foundations lesson -> XP updates on Today', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    await onboardGuest(page, 'en')

    // Open Foundations Lesson 1
    await page.getByRole('link', { name: 'Learn' }).click()
    await expect(page).toHaveURL(/\/learn$/)
    await page.goto('/learn/lesson/f00_l1')

    // Walk through read + question steps until summary appears
    for (let step = 0; step < 12; step++) {
      await page.waitForTimeout(150)
      if (!page.url().includes('/learn/lesson/')) break
      if (await page.getByRole('heading', { name: 'Lesson complete' }).isVisible()) break

      const checkBtn = page.getByRole('button', { name: 'Check', exact: true })
      if (await checkBtn.isVisible()) {
        const optionBtns = page.locator('main button.w-full.text-start:not([disabled])')
        await optionBtns.first().click()
        await checkBtn.click()

        const dialog = page.getByRole('dialog')
        await expect(dialog).toBeVisible()

        const tryAgain = dialog.getByRole('button', { name: 'Try again', exact: true })
        if (await tryAgain.isVisible()) {
          await tryAgain.click()
          await expect(dialog).toBeHidden()
          await optionBtns.first().click()
          await checkBtn.click()
          await expect(dialog).toBeVisible()
        }

        await dialog.getByRole('button', { name: /^(Continue|Finish)$/ }).click()
        await expect(dialog).toBeHidden()
      } else {
        const nextBtn = page.locator('main').getByRole('button', { name: /^(Continue|Finish)$/ })
        await nextBtn.click()
      }
    }

    await expect(page.getByRole('heading', { name: 'Lesson complete' })).toBeVisible()
    await page.goto('/')
    await expect(page.getByText(/^[1-9]\d* of 30 XP today$/)).toBeVisible()

    expect(errors).toEqual([])
  })

  test('host + join iftar across two isolated browser contexts', async ({ browser }) => {
    const hostCtx = await browser.newContext({ viewport: { width: 375, height: 812 } })
    const guestCtx = await browser.newContext({ viewport: { width: 375, height: 812 } })
    const hostPage = await hostCtx.newPage()
    const guestPage = await guestCtx.newPage()

    try {
      await onboardGuest(hostPage, 'en')
      await hostPage.goto('/settings')
      await hostPage.getByRole('switch', { name: 'Preview Ramadan' }).click()
      await expect(hostPage.getByRole('button', { name: 'Day 5' })).toBeVisible()

      await onboardGuest(guestPage, 'en')
      await guestPage.goto('/settings')
      await guestPage.getByRole('switch', { name: 'Preview Ramadan' }).click()
      await expect(guestPage.getByRole('button', { name: 'Day 5' })).toBeVisible()

      // Host creates an iftar
      await hostPage.goto('/iftar/host')
      await hostPage.getByRole('button', { name: 'Home' }).click()
      await hostPage.getByRole('button', { name: 'Brothers only' }).click()
      await hostPage.getByPlaceholder('e.g. Bole, near Edna Mall').fill('E2E Courtyard')
      await hostPage
        .getByPlaceholder('Building, floor, gate — shown only to accepted guests')
        .fill('Blue door next to bakery')
      await hostPage.getByRole('button', { name: 'Publish iftar' }).click()
      await hostPage.getByRole('button', { name: 'Got it, continue' }).click()
      await hostPage.getByRole('button', { name: 'Brother', exact: true }).click()

      await expect(hostPage).toHaveURL(/\/iftar\/(?!host$).+/)
      const hostDetailPath = new URL(hostPage.url()).pathname
      await expect(hostPage.getByText('E2E Courtyard')).toBeVisible()

      // Guest opens iftar detail; exact meeting address is hidden before acceptance
      await guestPage.goto(hostDetailPath)
      await expect(guestPage.getByText('E2E Courtyard')).toBeVisible()
      await expect(guestPage.getByText('Blue door next to bakery')).not.toBeVisible()

      await guestPage.getByRole('button', { name: 'Ask to join' }).click()
      await guestPage.getByRole('button', { name: 'Got it, continue' }).click()
      await guestPage.getByRole('button', { name: 'Brother', exact: true }).click()
      await guestPage.getByRole('button', { name: 'Send request' }).click()
      await expect(guestPage.getByText('Waiting for the host').first()).toBeVisible()

      // Host reloads and accepts request
      await hostPage.reload()
      await expect(hostPage.getByRole('button', { name: 'Accept' })).toBeVisible()
      await hostPage.getByRole('button', { name: 'Accept' }).click()
      await expect(hostPage.getByText('1 / 2 seats taken')).toBeVisible()

      // Guest reloads and sees accepted badge + exact meeting place
      await guestPage.reload()
      await expect(guestPage.getByText('Exact meeting place')).toBeVisible()
      await expect(guestPage.getByText('Blue door next to bakery')).toBeVisible()
    } finally {
      await hostCtx.close()
      await guestCtx.close()
    }
  })

  test('Arabic RTL layout at 320px in dark mode has zero overflow on Learn and Quran', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    try {
      await onboardGuest(page, 'ar')
      await page.goto('/settings')
      await page.getByRole('button', { name: 'داكن' }).click()

      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar')

      // Check Learn & verify wheel scrolling works vertically
      await page.goto('/learn')
      await expect(page.locator('h1')).toBeVisible()
      await checkNoOverflow(page)
      await page.mouse.move(160, 320)
      await page.mouse.wheel(0, 300)
      await expect
        .poll(() =>
          page.locator('html').evaluate((el) => (el as unknown as { scrollTop: number }).scrollTop),
        )
        .toBeGreaterThan(0)
      await page
        .locator('html')
        .evaluate((el) => ((el as unknown as { scrollTop: number }).scrollTop = 0))
      await page.screenshot({ path: 'test-results/ar-learn-dark-320.png' })

      // Check Quran reader
      await page.goto('/quran/114')
      await expect(page.locator('.font-quran').first()).toBeVisible()
      await checkNoOverflow(page)
      await page.screenshot({ path: 'test-results/ar-quran-dark-320.png' })

      // Check Together (Leagues & Circles)
      await page.goto('/together?section=leagues')
      await expect(page.locator('h1')).toBeVisible()
      await checkNoOverflow(page)

      expect(errors).toEqual([])
    } finally {
      await ctx.close()
    }
  })

  test('Tilawa test screen shows the passage before anything is downloaded', async ({ page }) => {
    await onboardGuest(page, 'en')
    await page.goto('/lab/tilawa')
    const passage = page.locator('p[lang="ar"]').last()
    await expect(passage).toContainText('ٱلۡحَمۡدُ لِلَّهِ')
    await expect(passage).toContainText('﴿٧﴾')
    await expect(page.getByTestId('tilawa-start')).toBeEnabled()
    await checkNoOverflow(page)
    await page.screenshot({ path: 'test-results/tilawa-lab.png', fullPage: true })
  })
})
