import { test, expect } from '@playwright/test';

for (const lang of ['en', 'he']) {
  test(`${lang} free sample and optional checkout`, async ({ page }) => {
    await page.route(/^https:/, route => route.abort());
    await page.goto('/' + lang + '/');
    const kit = page.locator('.kit');
    await expect(kit.locator('a[download]')).toHaveAttribute('href', '/review-case.json');
    await expect(page.locator('script[src*="adsbygoogle"], .sticky-mobile-ad')).toHaveCount(0);
    await expect(page.locator('.phase-sessions a')).toHaveCount(17);
    const link = process.env.KIT_PAYMENT_URL;
    if (link) {
      await expect(kit.locator('.buy')).toHaveAttribute('href', link);
      await expect(kit.locator('.buy')).toContainText('$29');
      if (!link.startsWith('https://buy.stripe.com/')) {
        await expect(kit.locator('.buy')).not.toHaveAttribute('data-attribution');
      }
      await kit.locator('.buy').evaluate(a => a.addEventListener('click', e => e.preventDefault()));
      await kit.locator('.buy').click();
      await expect.poll(() => page.evaluate(() => (window as any).dataLayer.map((row: any) => row[1])))
        .toContain('begin_checkout');
    } else {
      await expect(kit.locator('.buy')).toHaveCount(0);
    }
    await page.goto('/' + lang + '/s17-capstone/');
    await expect(kit).toHaveCount(1);
    await page.goto('/' + lang + '/s01-the-agent-loop/');
    await expect(kit).toHaveCount(0);
  });
}
