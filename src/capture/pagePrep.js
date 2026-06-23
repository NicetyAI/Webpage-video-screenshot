// Common selectors/text for cookie & consent accept buttons.
const ACCEPT_SELECTORS = [
  '#accept', '#onetrust-accept-btn-handler',
  'button[aria-label*="accept" i]',
];
const ACCEPT_TEXTS = ['Accept', 'Accept all', 'I agree', 'Got it', 'Allow all'];

// Fixed/sticky overlays that often remain after dismissal.
const BANNER_SELECTORS = [
  '#cookie-banner', '#onetrust-banner-sdk', '[id*="cookie" i]', '[class*="consent" i]',
];

export async function preparePage(page) {
  // 1) Try to click a consent "accept" button.
  for (const sel of ACCEPT_SELECTORS) {
    const el = page.locator(sel).first();
    if (await el.count() && await el.isVisible().catch(() => false)) {
      await el.click({ timeout: 1000 }).catch(() => {});
      break;
    }
  }
  for (const txt of ACCEPT_TEXTS) {
    const el = page.getByRole('button', { name: txt, exact: false }).first();
    if (await el.count() && await el.isVisible().catch(() => false)) {
      await el.click({ timeout: 1000 }).catch(() => {});
      break;
    }
  }

  // 2) Scroll to the bottom in increments to trigger lazy-loaded content.
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let y = 0;
      const step = 400;
      const timer = setInterval(() => {
        window.scrollBy(0, step);
        y += step;
        if (y >= document.body.scrollHeight) { clearInterval(timer); resolve(); }
      }, 50);
    });
  });

  // 3) Hide any leftover fixed consent banners so they don't pollute output.
  await page.evaluate((selectors) => {
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => { el.style.display = 'none'; });
    }
  }, BANNER_SELECTORS);

  // 4) Scroll back to top and wait for the network to settle.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForLoadState('networkidle').catch(() => {});
}
