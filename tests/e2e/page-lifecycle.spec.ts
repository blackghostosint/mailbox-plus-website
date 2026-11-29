import { test, expect, type Page } from '@playwright/test';

async function installNavMarker(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as Window & { __spaMarker?: string }).__spaMarker = 'persisted-client-router';
  });
}

async function assertNoFullReload(page: Page): Promise<void> {
  const marker = await page.evaluate(
    () => (window as Window & { __spaMarker?: string }).__spaMarker
  );
  expect(marker).toBe('persisted-client-router');
}

async function clientNavigate(page: Page, href: string): Promise<void> {
  await page.evaluate((targetHref) => {
    let link = document.querySelector<HTMLAnchorElement>(`a[href="${targetHref}"]`);
    if (!link) {
      link = document.createElement('a');
      link.href = targetHref;
      link.textContent = targetHref;
      link.style.position = 'fixed';
      link.style.bottom = '0';
      link.style.left = '0';
      link.style.zIndex = '9999';
      document.body.appendChild(link);
    }
    link.click();
  }, href);
  await page.waitForURL((url) => url.pathname === href);
}

test.describe('ClientRouter View Transitions page script lifecycle', () => {
  test('initializes .checkout-btn across swaps between /private-mailbox-rental/ and /home-business/mailbox-rental/', async ({
    page,
  }) => {
    const requestedTiers: string[] = [];

    await page.route('**/.netlify/functions/create-checkout', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}') as { tier?: string };
      if (body.tier) requestedTiers.push(body.tier);
      // Return non-redirect error so page stays open while proving POST payload reached create-checkout
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'Simulated test checkout check' }),
      });
    });

    await page.goto('/private-mailbox-rental/');
    await installNavMarker(page);

    // Swap 1: /private-mailbox-rental/ -> /home-business/mailbox-rental/
    await clientNavigate(page, '/home-business/mailbox-rental/');
    await assertNoFullReload(page);

    const bizBtn = page.locator('#pricing .checkout-btn').first();
    await expect(bizBtn).toBeVisible();
    const bizTier = await bizBtn.getAttribute('data-tier');
    expect(bizTier).toBeTruthy();

    const bizResp = page.waitForResponse('**/.netlify/functions/create-checkout');
    await bizBtn.click();
    await bizResp;
    expect(requestedTiers).toContain(bizTier);

    // Swap 2: /home-business/mailbox-rental/ -> /private-mailbox-rental/
    await clientNavigate(page, '/private-mailbox-rental/');
    await assertNoFullReload(page);

    const personalBtn = page.locator('#pricing .checkout-btn[data-tier="small_packages10"]');
    await expect(personalBtn).toBeVisible();

    const personalResp = page.waitForResponse('**/.netlify/functions/create-checkout');
    await personalBtn.click();
    await personalResp;
    expect(requestedTiers).toContain('small_packages10');
  });

  test('binds swapped contact and accessibility forms across ClientRouter revisits and posts JSON payloads to sendEmail', async ({
    page,
  }) => {
    const capturedPayloads: Array<Record<string, unknown>> = [];

    await page.route('**/.netlify/functions/sendEmail*', async (route) => {
      capturedPayloads.push(
        JSON.parse(route.request().postData() || '{}') as Record<string, unknown>
      );
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, data: { success: true } }),
      });
    });

    // Start on /services/, swap to /contact-us/, then /accessibility/, then revisit /contact-us/
    await page.goto('/services/');
    await installNavMarker(page);

    await clientNavigate(page, '/contact-us/');
    await assertNoFullReload(page);
    await clientNavigate(page, '/accessibility/');
    await assertNoFullReload(page);

    const accForm = page.locator('form[name="accessibility-barrier"]');
    await expect(accForm).toBeVisible();
    await page.fill('#acc-name', 'Alex Visitor');
    await page.fill('#acc-email', 'alex@example.com');
    await page.fill('#acc-barrier', 'Testing swapped accessibility form submission.');

    const accResp = page.waitForResponse('**/.netlify/functions/sendEmail*');
    await accForm.locator('button[type="submit"]').click();
    await accResp;
    await expect(accForm.locator('[role="status"]')).toContainText(
      'Thank you! Your message has been sent.'
    );
    expect(capturedPayloads[0]?.service).toBe('Accessibility Barrier / Accommodation');

    // Revisit /contact-us/ via ClientRouter swap
    await clientNavigate(page, '/contact-us/');
    await assertNoFullReload(page);

    const contactForm = page.locator('form[name="contact"]');
    await expect(contactForm).toBeVisible();
    await page.fill('#name', 'Taylor Visitor');
    await page.fill('#email', 'taylor@example.com');
    await page.fill('#message', 'Testing swapped contact form submission.');

    const contactResp = page.waitForResponse('**/.netlify/functions/sendEmail*');
    await contactForm.locator('button[type="submit"]').click();
    await contactResp;
    await expect(contactForm.locator('[role="status"]')).toContainText(
      'Thank you! Your message has been sent.'
    );
    expect(capturedPayloads[1]?.name).toBe('Taylor Visitor');
  });

  test('fetches /api/reviews once per session while preserving live review counts and cards across swaps', async ({
    page,
  }) => {
    let reviewApiHits = 0;

    await page.route('**/api/reviews*', async (route) => {
      reviewApiHits += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          data: {
            rating: 5,
            userRatingCount: 777,
            reviews: [
              {
                rating: 5,
                text: 'Live swapped review card alpha',
                author: 'Reviewer Alpha',
                publishTime: '2026-10-10T12:00:00Z',
              },
              {
                rating: 5,
                text: 'Live swapped review card beta',
                author: 'Reviewer Beta',
                publishTime: '2026-10-09T12:00:00Z',
              },
              {
                rating: 5,
                text: 'Live swapped review card gamma',
                author: 'Reviewer Gamma',
                publishTime: '2026-10-08T12:00:00Z',
              },
            ],
          },
        }),
      });
    });

    await page.goto('/');
    await installNavMarker(page);

    await expect(page.locator('#reviews-count')).toHaveText('777');
    await expect(page.locator('#hero-reviews-count')).toHaveText('777');
    await expect(page.locator('#reviews-list')).toContainText('Live swapped review card alpha');
    expect(reviewApiHits).toBe(1);

    await clientNavigate(page, '/pack-ship/');
    await assertNoFullReload(page);
    await expect(page.locator('#reviews-count')).toHaveText('777');
    await expect(page.locator('#reviews-list')).toContainText('Live swapped review card alpha');
    expect(reviewApiHits).toBe(1);

    await clientNavigate(page, '/services/');
    await assertNoFullReload(page);
    await expect(page.locator('#reviews-count')).toHaveText('777');
    await expect(page.locator('#reviews-list')).toContainText('Live swapped review card alpha');
    expect(reviewApiHits).toBe(1);
  });

  test('initializes below-fold data-reveal sections on swap into interior service pages and /research/shipping-label-osint/ with zero leaked listeners', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const counts = { scroll: 0, focusin: 0, beforeprint: 0 };
      (window as Window & { __listenerCounts?: typeof counts }).__listenerCounts = counts;

      const origWinAdd = window.addEventListener.bind(window);
      const origWinRemove = window.removeEventListener.bind(window);
      const origDocAdd = document.addEventListener.bind(document);
      const origDocRemove = document.removeEventListener.bind(document);

      const trackedWin = new Map<string, Set<EventListenerOrEventListenerObject>>();
      const trackedDoc = new Map<string, Set<EventListenerOrEventListenerObject>>();

      window.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) => {
        if (type === 'scroll' || type === 'beforeprint') {
          let set = trackedWin.get(type);
          if (!set) {
            set = new Set();
            trackedWin.set(type, set);
          }
          set.add(listener);
          counts[type] = set.size;
        }
        return origWinAdd(type, listener, options);
      }) as typeof window.addEventListener;

      window.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions
      ) => {
        if (type === 'scroll' || type === 'beforeprint') {
          const set = trackedWin.get(type);
          set?.delete(listener);
          counts[type] = set?.size ?? 0;
        }
        return origWinRemove(type, listener, options);
      }) as typeof window.removeEventListener;

      document.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) => {
        if (type === 'focusin') {
          let set = trackedDoc.get(type);
          if (!set) {
            set = new Set();
            trackedDoc.set(type, set);
          }
          set.add(listener);
          counts.focusin = set.size;
        }
        return origDocAdd(type, listener, options);
      }) as typeof document.addEventListener;

      document.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions
      ) => {
        if (type === 'focusin') {
          const set = trackedDoc.get(type);
          set?.delete(listener);
          counts.focusin = set?.size ?? 0;
        }
        return origDocRemove(type, listener, options);
      }) as typeof document.removeEventListener;
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/contact-us/');
    await installNavMarker(page);

    // Swap into ServiceLayout page (/pack-ship/)
    await clientNavigate(page, '/pack-ship/');
    await assertNoFullReload(page);
    await page.waitForFunction(() => document.documentElement.dataset.motion === 'ready');
    expect(await page.locator('.reveal-pending').count()).toBeGreaterThan(0);

    // Swap into /services/ (registers back-to-top scroll listener) then into /research/shipping-label-osint/
    await clientNavigate(page, '/services/');
    await assertNoFullReload(page);

    await clientNavigate(page, '/research/shipping-label-osint/');
    await assertNoFullReload(page);
    await page.waitForFunction(() => document.documentElement.dataset.motion === 'ready');
    expect(await page.locator('.osint-page section[data-reveal]').count()).toBe(9);
    expect(await page.locator('.osint-page section.reveal-pending').count()).toBeGreaterThan(0);

    // Scroll through OSINT page so all reveals complete
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.reveal-pending')).toHaveCount(0);

    // Swap to calm article page (zero motion listeners, zero services back-to-top listener)
    await clientNavigate(page, '/articles/24-7-mail-access/');
    await assertNoFullReload(page);

    const baselineCounts = await page.evaluate(
      () =>
        (
          window as Window & {
            __listenerCounts?: { scroll: number; focusin: number; beforeprint: number };
          }
        ).__listenerCounts!
    );
    expect(baselineCounts.focusin).toBe(0);
    expect(baselineCounts.beforeprint).toBe(0);

    // Round-trip through /services/ and /research/shipping-label-osint/ back to article page and verify zero listener growth
    await clientNavigate(page, '/services/');
    await clientNavigate(page, '/research/shipping-label-osint/');
    await page.waitForFunction(() => document.documentElement.dataset.motion === 'ready');
    await clientNavigate(page, '/articles/24-7-mail-access/');

    const afterRoundTripCounts = await page.evaluate(
      () =>
        (
          window as Window & {
            __listenerCounts?: { scroll: number; focusin: number; beforeprint: number };
          }
        ).__listenerCounts!
    );
    expect(afterRoundTripCounts).toEqual(baselineCounts);
  });

  test('dispatches pricing_view and article_cta_view analytics events on each matching swap', async ({
    page,
  }) => {
    await page.goto('/');
    await installNavMarker(page);

    // Pricing swap 1: /private-mailbox-rental/
    await clientNavigate(page, '/private-mailbox-rental/');
    await assertNoFullReload(page);
    await page.locator('#pricing').scrollIntoViewIfNeeded();

    await expect
      .poll(async () =>
        page.evaluate(() =>
          ((window as Window & { dataLayer?: unknown[][] }).dataLayer || [])
            .filter((entry) => entry[0] === 'event' && entry[1] === 'pricing_view')
            .map((entry) => (entry[2] as { page_path?: string })?.page_path)
        )
      )
      .toContain('/private-mailbox-rental/');

    // Pricing swap 2: /home-business/mailbox-rental/
    await clientNavigate(page, '/home-business/mailbox-rental/');
    await assertNoFullReload(page);
    await page.locator('#pricing').scrollIntoViewIfNeeded();

    await expect
      .poll(async () =>
        page.evaluate(() =>
          ((window as Window & { dataLayer?: unknown[][] }).dataLayer || [])
            .filter((entry) => entry[0] === 'event' && entry[1] === 'pricing_view')
            .map((entry) => (entry[2] as { page_path?: string })?.page_path)
        )
      )
      .toEqual(['/private-mailbox-rental/', '/home-business/mailbox-rental/']);

    // Discover two article links from /articles/ index or navigate directly to two known articles
    await clientNavigate(page, '/articles/24-7-mail-access/');
    await assertNoFullReload(page);
    await page.locator('#article-bottom-cta').scrollIntoViewIfNeeded();

    await expect
      .poll(async () =>
        page.evaluate(() =>
          ((window as Window & { dataLayer?: unknown[][] }).dataLayer || [])
            .filter((entry) => entry[0] === 'event' && entry[1] === 'article_cta_view')
            .map((entry) => (entry[2] as { page_path?: string })?.page_path)
        )
      )
      .toContain('/articles/24-7-mail-access/');

    // Navigate to /articles/ and pick another article link to swap into
    await clientNavigate(page, '/articles/');
    const secondArticleHref = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('a[href^="/articles/"]')
      )
        .map((a) => a.getAttribute('href') || '')
        .filter((href) => href !== '/articles/' && href !== '/articles/24-7-mail-access/');
      return links[0] || '';
    });
    expect(secondArticleHref).toBeTruthy();

    await clientNavigate(page, secondArticleHref);
    await assertNoFullReload(page);
    await page.locator('#article-bottom-cta').scrollIntoViewIfNeeded();

    await expect
      .poll(async () =>
        page.evaluate(() =>
          ((window as Window & { dataLayer?: unknown[][] }).dataLayer || [])
            .filter((entry) => entry[0] === 'event' && entry[1] === 'article_cta_view')
            .map((entry) => (entry[2] as { page_path?: string })?.page_path)
        )
      )
      .toEqual(['/articles/24-7-mail-access/', secondArticleHref]);
  });
});
