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

  test('blocked checkout script never navigates to /contact-us/ (AC4.3)', async ({ page }) => {
    await page.route('**/_astro/*MailboxCheckoutScript*.js', (route) => route.abort());
    await page.route('**/_astro/*checkout*.js', (route) => route.abort());

    await page.goto('/private-mailbox-rental/');
    const btn = page.locator('#pricing .checkout-btn[data-tier="small_packages10"]');
    await expect(btn).toBeVisible();
    expect(await btn.getAttribute('href')).toBeNull();
    expect(await btn.getAttribute('type')).toBe('button');

    await btn.click();
    await page.waitForTimeout(300);

    expect(page.url()).toContain('/private-mailbox-rental/');
    expect(page.url()).not.toContain('/contact-us/');
    await expect(page.locator('form[name="contact"]')).toHaveCount(0);
  });

  test('overlay appears immediately on click and hides on create-checkout failure (AC1.1, AC1.2)', async ({
    page,
  }) => {
    await page.route('**/.netlify/functions/create-checkout', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'Simulated checkout failure' }),
      });
    });

    await page.goto('/private-mailbox-rental/');
    const btn = page.locator('#pricing .checkout-btn[data-tier="small_packages10"]');
    const overlay = page.locator('#checkout-redirect-overlay');
    await expect(btn).toHaveAttribute('data-checkout-initialized', 'true');
    await expect(overlay).toBeHidden();

    await btn.click();
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute('aria-busy', 'true');

    await expect(overlay).toBeHidden({ timeout: 5000 });
    await expect(overlay).toHaveAttribute('aria-busy', 'false');
  });
});
