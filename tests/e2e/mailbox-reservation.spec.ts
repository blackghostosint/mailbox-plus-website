import { test, expect } from '@playwright/test';

test.describe('Private Mailbox Reservation Flow', () => {
  const tiers = ['small_mail_only', 'small_packages10', 'large_mail_only', 'large_packages10'];

  for (const tier of tiers) {
    test(`initiating checkout for tier ${tier} sends correct payload`, async ({ page }) => {
      let interceptedTier: string | null = null;

      await page.route('**/.netlify/functions/create-checkout', async (route) => {
        const payload = JSON.parse(route.request().postData() || '{}');
        interceptedTier = payload.tier;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            data: {
              url: `https://checkout.stripe.com/c/pay/test_session_${tier}`,
            },
          }),
        });
      });

      await page.goto('/private-mailbox-rental/');

      // Scope to the canonical pricing grid: the page intentionally has two
      // buy buttons per tier (above-the-fold strip + full grid).
      const btn = page.locator(`#pricing .checkout-btn[data-tier="${tier}"]`);
      await expect(btn).toBeVisible();

      const responsePromise = page.waitForResponse('**/.netlify/functions/create-checkout');
      await btn.click();
      await responsePromise;

      expect(interceptedTier).toBe(tier);
    });
  }

  // Regression guard (2026-10-21 incident): Astro 7.4 changed the default
  // envPrefix, which silently compiled the reCAPTCHA site key to an empty
  // object in the client bundle. CI stayed green because the tier tests mock
  // create-checkout. Walk the page's real /_astro/*.js module graph to find
  // whichever bundle implements /.netlify/functions/create-checkout (whether
  // Rollup splits a shared chunk or inlines into the component entry script)
  // and assert it carries an inlined site key.
  test('checkout bundle inlines the reCAPTCHA site key (env inlining guard)', async ({ page }) => {
    await page.goto('/private-mailbox-rental/');
    await expect(page.locator('#pricing .checkout-btn').first()).toHaveAttribute(
      'data-checkout-initialized',
      'true'
    );

    const checkoutBundle = await page.evaluate(async () => {
      const queue = [...document.querySelectorAll('script[src]')]
        .map((s) => (s as HTMLScriptElement).src)
        .filter((s) => s.includes('/_astro/'));
      const visited = new Set<string>();
      const importPattern = /(?:from\s*|import\s*\(\s*)['"]([^'"]+\.js)['"]/g;

      while (queue.length > 0) {
        const url = queue.shift()!;
        if (visited.has(url)) continue;
        visited.add(url);

        const res = await fetch(url);
        if (!res.ok) continue;
        const code = await res.text();
        if (code.includes('/.netlify/functions/create-checkout')) {
          return { url, code };
        }

        for (const match of code.matchAll(importPattern)) {
          const nextUrl = new URL(match[1], url).href;
          if (nextUrl.includes('/_astro/') && !visited.has(nextUrl)) {
            queue.push(nextUrl);
          }
        }
      }
      return null;
    });

    expect(
      checkoutBundle,
      'bundle targeting /.netlify/functions/create-checkout reachable from page scripts'
    ).toBeTruthy();

    const siteKey = checkoutBundle!.code.match(/['"`](6L[A-Za-z0-9_-]{30,})['"`]/);
    expect(siteKey, 'reCAPTCHA site key inlined into the checkout bundle').toBeTruthy();
    expect(checkoutBundle!.code).not.toContain('{}.VITE_RECAPTCHA_SITE_KEY');
  });
});

test.describe('Concord Ohio Mailbox Reservation Flow', () => {
  const concordTiers = [
    { tier: 'small_packages10', sectionSelector: '#pricing' },
    { tier: 'business_large', sectionSelector: '#business-pricing' },
  ];

  for (const { tier, sectionSelector } of concordTiers) {
    test(`initiating checkout on Concord page for tier ${tier} sends correct payload`, async ({
      page,
    }) => {
      let interceptedTier: string | null = null;

      await page.route('**/.netlify/functions/create-checkout', async (route) => {
        const payload = JSON.parse(route.request().postData() || '{}');
        interceptedTier = payload.tier;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            data: {
              url: `https://checkout.stripe.com/c/pay/test_session_${tier}`,
            },
          }),
        });
      });

      await page.goto('/mailbox-rental-concord-ohio/');

      const btn = page.locator(`${sectionSelector} .checkout-btn[data-tier="${tier}"]`);
      await expect(btn).toBeVisible();

      const responsePromise = page.waitForResponse('**/.netlify/functions/create-checkout');
      await btn.click();
      await responsePromise;

      expect(interceptedTier).toBe(tier);
    });
  }

  test('Concord checkout bundle initializes and inlines the reCAPTCHA site key', async ({
    page,
  }) => {
    await page.goto('/mailbox-rental-concord-ohio/');
    await expect(page.locator('#pricing .checkout-btn').first()).toHaveAttribute(
      'data-checkout-initialized',
      'true'
    );
    await expect(page.locator('#business-pricing .checkout-btn').first()).toHaveAttribute(
      'data-checkout-initialized',
      'true'
    );

    const checkoutBundle = await page.evaluate(async () => {
      const queue = [...document.querySelectorAll('script[src]')]
        .map((s) => (s as HTMLScriptElement).src)
        .filter((s) => s.includes('/_astro/'));
      const visited = new Set<string>();
      const importPattern = /(?:from\s*|import\s*\(\s*)['"]([^'"]+\.js)['"]/g;

      while (queue.length > 0) {
        const url = queue.shift()!;
        if (visited.has(url)) continue;
        visited.add(url);

        const res = await fetch(url);
        if (!res.ok) continue;
        const code = await res.text();
        if (code.includes('/.netlify/functions/create-checkout')) {
          return { url, code };
        }

        for (const match of code.matchAll(importPattern)) {
          const nextUrl = new URL(match[1], url).href;
          if (nextUrl.includes('/_astro/') && !visited.has(nextUrl)) {
            queue.push(nextUrl);
          }
        }
      }
      return null;
    });

    expect(checkoutBundle).toBeTruthy();
    const siteKey = checkoutBundle!.code.match(/['"`](6L[A-Za-z0-9_-]{30,})['"`]/);
    expect(siteKey, 'reCAPTCHA site key inlined into the Concord checkout bundle').toBeTruthy();
    expect(checkoutBundle!.code).not.toContain('{}.VITE_RECAPTCHA_SITE_KEY');
  });
});
