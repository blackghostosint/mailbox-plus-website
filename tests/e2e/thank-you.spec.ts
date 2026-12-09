import { test, expect } from '@playwright/test';

test.describe('Post-Checkout Confirmation Flow', () => {
  test('renders confirmation state, scrubs session_id, hashes transaction_id, and omits pixel noscript', async ({
    page,
  }) => {
    let sessionVerifyCalled = false;
    const outboundTrackerUrls: string[] = [];

    // Block external tracker network calls and record their URLs for leak assertions
    await page.route(
      /(googletagmanager\.com|google-analytics\.com|facebook\.com|connect\.facebook\.net)/,
      async (route) => {
        outboundTrackerUrls.push(route.request().url());
        await route.abort();
      }
    );

    // Stub session verification endpoint response
    await page.route('**/.netlify/functions/verify-session*', async (route) => {
      sessionVerifyCalled = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          data: {
            amount: 2500,
            currency: 'USD',
            product: 'Small +10 Packages',
            tier: 'small_packages10',
          },
        }),
      });
    });

    // Navigate to thank-you confirmation page with test session_id and trailing slash
    await page.goto('/thank-you/?session_id=cs_test_mock_123');

    // URL must be scrubbed to /thank-you/ immediately via history.replaceState
    await expect(page).toHaveURL(/\/thank-you\/$/);

    // Verify hero section confirmation text
    await expect(page.locator('h1')).toContainText("You're All Set. Your Mailbox Is Reserved.");
    await expect(page.locator('.trust-pill')).toContainText(
      'Payment received · Your mailbox is reserved'
    );

    // Verify ID checklist section
    const idSection = page.locator('#what-to-bring');
    await expect(idSection).toBeVisible();
    await expect(idSection.locator('h2')).toContainText("Two IDs. That's It.");
    await expect(page.locator('.id-card').nth(0)).toContainText('Primary Photo ID');
    await expect(page.locator('.id-card').nth(1)).toContainText('Address Proof');

    // Verify explicit warning banner about utility bills
    await expect(page.locator('.no-banner')).toContainText("Don't bring a utility bill");

    // Verify store info and location details
    const visitSection = page.locator('#visit');
    await expect(visitSection).toBeVisible();
    await expect(visitSection).toContainText('Fredle Square retail center');
    await expect(visitSection).toContainText('Store Hours');
    await expect(visitSection).toContainText('Monday – Friday');

    // Verify session verification API was called
    expect(sessionVerifyCalled).toBe(true);

    // Verify Meta Pixel <noscript> beacon is omitted on /thank-you/
    const noscriptPixelCount = await page.locator('noscript:has-text("facebook.com/tr")').count();
    expect(noscriptPixelCount).toBe(0);

    // Verify purchase event was queued with a 64-char SHA-256 transaction_id (not raw cs_test_)
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const dl = (window as unknown as { dataLayer?: unknown[][] }).dataLayer || [];
          const purchase = dl.find((entry) => entry[0] === 'event' && entry[1] === 'purchase');
          return (purchase?.[2] as { transaction_id?: string } | undefined)?.transaction_id || null;
        });
      })
      .toMatch(/^[0-9a-f]{64}$/);

    // Verify zero outbound tracker URLs contain Stripe session tokens
    for (const url of outboundTrackerUrls) {
      expect(url).not.toContain('cs_test_');
      expect(url).not.toContain('cs_live_');
    }
  });

  test('gates trackers and omits noscript pixel on /accessibility/ and /contact-us/', async ({
    page,
  }) => {
    const trackerRequests: string[] = [];
    await page.route(
      /(googletagmanager\.com|google-analytics\.com|facebook\.com|connect\.facebook\.net)/,
      async (route) => {
        trackerRequests.push(route.request().url());
        await route.abort();
      }
    );

    for (const routePath of ['/accessibility/', '/contact-us/']) {
      await page.goto(routePath);
      await expect(page.locator('html')).toHaveAttribute('data-disable-trackers', 'true');

      const noscriptCount = await page.locator('noscript:has-text("facebook.com/tr")').count();
      expect(noscriptCount).toBe(0);

      const analyticsDefined = await page.evaluate(() => ({
        hasGtag: typeof (window as unknown as { gtag?: unknown }).gtag === 'function',
        hasFbq: typeof (window as unknown as { fbq?: unknown }).fbq === 'function',
      }));
      expect(analyticsDefined.hasGtag).toBe(false);
      expect(analyticsDefined.hasFbq).toBe(false);
    }

    expect(trackerRequests).toHaveLength(0);
  });
});
