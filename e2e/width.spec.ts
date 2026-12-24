import { expect, test, type Page } from '@playwright/test';
import { enterApp } from './gate';

/** How far the page can be scrolled sideways, in pixels. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('no public page scrolls sideways, from a small phone to a laptop', async ({ page }) => {
  for (const hash of ['#/', '#/verify', '#/sign-in']) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('main').first()).toBeVisible();
    if (hash === '#/') await expect(page.locator('.section-head .eyebrow').first()).toBeAttached();
    for (const width of [320, 375, 414, 600, 768, 800, 900, 1024]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await overflow(page), `${hash} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('the landing bar fits when someone is signed in', async ({ page }) => {
  await enterApp(page);
  // The build once dropped the blur, and the text below showed through the bar.
  await expect(page.locator('.masthead')).toHaveCSS('backdrop-filter', /blur/);
  await page.goto('/#/');
  await expect(page.getByRole('button', { name: /^Dashboard/ })).toBeVisible();
  for (const width of [320, 414, 768, 960, 1060, 1061, 1240, 1241, 1280, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    // The button is the last thing in the bar, and it has to stay inside it.
    const [bar, button] = await Promise.all([
      page.locator('.landing-bar').boundingBox(),
      page.locator('.landing-enter').boundingBox(),
    ]);
    expect(button!.x + button!.width, `${width}px`).toBeLessThanOrEqual(bar!.x + bar!.width);
  }
});

test('no dashboard view scrolls sideways on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await enterApp(page, 'meko');
  for (const view of ['meko', 'release', 'plan', 'overview', 'web', 'operate', 'audit']) {
    await page.goto(`/#/app/${view}`);
    // The entrance animation starts wider than the screen.
    await expect(page.locator('.gate-doors')).toHaveCount(0);
    await expect.poll(() => overflow(page), { message: view }).toBeLessThanOrEqual(0);
  }
});
