// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  captureCheckoutSessionId,
  consumeCheckoutSessionId,
  initAnalytics,
  isTrackersDisabled,
  sanitizePageLocation,
  sha256Hex,
  trackEvent,
  trackPageView,
  trackPixelEvent,
  trackPurchase,
} from '../analytics';
import { VerifySessionQuerySchema } from '../contracts';

// eslint-disable-next-line no-unused-vars
type ObserverCb = (...args: unknown[]) => void;
// eslint-disable-next-line no-unused-vars
type EventListenerFn = (...args: unknown[]) => void;

let lastMockIntersectionObserver: MockIntersectionObserver | null = null;

class MockIntersectionObserver {
  callback: ObserverCb;
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();

  constructor(callback: ObserverCb) {
    this.callback = callback;
    lastMockIntersectionObserver = this;
  }

  trigger(entries: unknown[]) {
    this.callback(entries, this);
  }
}

describe('analytics module', () => {
  let activeEventListeners: Array<{
    target: EventTarget;
    type: string;
    listener: EventListenerFn;
    options?: boolean | unknown;
  }> = [];

  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    document.documentElement.removeAttribute('data-disable-trackers');
    window.history.replaceState(null, '', '/');

    // Clear global window analytics properties
    delete (window as unknown as { dataLayer?: unknown }).dataLayer;
    delete (window as unknown as { gtag?: unknown }).gtag;
    delete (window as unknown as { fbq?: unknown }).fbq;
    delete (window as unknown as { _fbq?: unknown })._fbq;

    vi.useFakeTimers();
    vi.restoreAllMocks();

    lastMockIntersectionObserver = null;
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

    // Track event listeners attached to document/window to clean them up between tests
    const originalDocAdd = document.addEventListener.bind(document);
    const originalWinAdd = window.addEventListener.bind(window);

    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      activeEventListeners.push({
        target: document,
        type,
        listener: listener as EventListenerFn,
        options,
      });
      originalDocAdd(type, listener, options);
    });

    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      activeEventListeners.push({
        target: window,
        type,
        listener: listener as EventListenerFn,
        options,
      });
      originalWinAdd(type, listener, options);
    });

    // Suppress happy-dom external script loading errors
    const originalAppendChild = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLElement && node.tagName === 'SCRIPT') {
        const script = node as HTMLScriptElement;
        if (script.src) {
          script.dataset.src = script.src;
          script.removeAttribute('src');
        }
      }
      return originalAppendChild(node);
    });
  });

  afterEach(() => {
    activeEventListeners.forEach(({ target, type, listener, options }) => {
      target.removeEventListener(type, listener as unknown as () => void, options as boolean);
    });
    activeEventListeners = [];

    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('initializes dataLayer, gtag, and fbq stubs with send_page_view false, sanitized page_view, and autoConfig false before init', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () =>
        ({
          resolvedOptions: () => ({ timeZone: 'America/New_York' }),
        }) as unknown as Intl.DateTimeFormat
    );

    window.history.replaceState(null, '', '/services/?session_id=cs_test_leak&utm_source=google');
    initAnalytics();

    expect(window.dataLayer).toBeDefined();
    expect(typeof window.gtag).toBe('function');
    expect(typeof window.fbq).toBe('function');

    // Verify config call always sets send_page_view: false and sanitized page_location
    const gtagCalls = window.dataLayer as unknown[][];
    expect(gtagCalls.some((call) => call[0] === 'js')).toBe(true);
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'config' &&
          call[1] === 'G-W2J1KV96YJ' &&
          (call[2] as { send_page_view?: boolean; page_location?: string })?.send_page_view ===
            false &&
          (call[2] as { page_location?: string })?.page_location?.includes('utm_source=google') &&
          !(call[2] as { page_location?: string })?.page_location?.includes('session_id')
      )
    ).toBe(true);

    // Verify explicit GA4 page_view event for America/New_York with sanitized page_location
    const pageViewCall = gtagCalls.find((call) => call[0] === 'event' && call[1] === 'page_view');
    expect(pageViewCall).toBeDefined();
    const pageViewPayload = pageViewCall?.[2] as { page_location?: string; page_path?: string };
    expect(pageViewPayload.page_location).toContain('/services/?utm_source=google');
    expect(pageViewPayload.page_location).not.toContain('session_id');
    expect(pageViewPayload.page_path).toBe('/services/');

    // Verify fbq disables autoConfig strictly BEFORE init, then tracks PageView
    const fbqQueue = (window.fbq as unknown as { queue?: unknown[][] }).queue;
    expect(fbqQueue).toBeDefined();
    const autoConfigIndex = fbqQueue!.findIndex(
      (call) =>
        call[0] === 'set' &&
        call[1] === 'autoConfig' &&
        call[2] === false &&
        call[3] === '1684128789653811'
    );
    const initIndex = fbqQueue!.findIndex(
      (call) => call[0] === 'init' && call[1] === '1684128789653811'
    );
    expect(autoConfigIndex).toBeGreaterThanOrEqual(0);
    expect(initIndex).toBeGreaterThan(autoConfigIndex);
    expect(fbqQueue?.some((call) => call[0] === 'track' && call[1] === 'PageView')).toBe(true);
  });

  it('sets send_page_view to false and suppresses GA4 page_view for non-North America timezones', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () =>
        ({
          resolvedOptions: () => ({ timeZone: 'Europe/London' }),
        }) as unknown as Intl.DateTimeFormat
    );

    initAnalytics();

    const gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'config' &&
          call[1] === 'G-W2J1KV96YJ' &&
          (call[2] as { send_page_view?: boolean })?.send_page_view === false
      )
    ).toBe(true);
    expect(gtagCalls.some((call) => call[0] === 'event' && call[1] === 'page_view')).toBe(false);
  });

  it('lazy loads GA4 and Meta Pixel SDK scripts on user interaction or timer', () => {
    initAnalytics();

    expect(document.querySelector('script[data-src*="googletagmanager.com"]')).toBeNull();
    expect(document.querySelector('script[data-src*="connect.facebook.net"]')).toBeNull();

    // Trigger the 3s delayed-load timer (idle callback removed: it fired
    // immediately after first paint, defeating the deferral)
    vi.advanceTimersByTime(3000);

    const gaScript = document.querySelector('script[data-src*="googletagmanager.com"]');
    const fbScript = document.querySelector('script[data-src*="connect.facebook.net"]');

    expect(gaScript).not.toBeNull();
    expect(fbScript).not.toBeNull();
  });

  it('tracks element clicks and CTA clicks', () => {
    initAnalytics();

    document.body.innerHTML = `
      <main id="main-content">
        <a id="btn-regular" href="/services/" data-cta="View Services">Our Services</a>
        <a id="btn-cta" class="btn" href="/contact-us/" data-cta="Contact Us Now">Get Started</a>
        <button
          id="btn-checkout"
          type="button"
          class="checkout-btn"
          data-tier="premium"
          data-cta-destination="stripe-checkout"
        >Buy Premium</button>
      </main>
    `;

    const regularBtn = document.getElementById('btn-regular')!;
    const ctaBtn = document.getElementById('btn-cta')!;
    const checkoutBtn = document.getElementById('btn-checkout')!;

    // Click regular link
    regularBtn.click();

    let gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'event' &&
          call[1] === 'element_click' &&
          (call[2] as { element_label?: string })?.element_label === 'View Services'
      )
    ).toBe(true);

    // Click CTA link
    ctaBtn.click();

    gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'event' &&
          call[1] === 'cta_click' &&
          (call[2] as { cta_label?: string })?.cta_label === 'Contact Us Now'
      )
    ).toBe(true);

    // Click checkout button
    checkoutBtn.click();

    gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'event' &&
          call[1] === 'cta_click' &&
          (call[2] as { cta_tier?: string; cta_destination?: string })?.cta_tier === 'premium' &&
          (call[2] as { cta_tier?: string; cta_destination?: string })?.cta_destination ===
            'stripe-checkout'
      )
    ).toBe(true);

    const fbqQueue = (window.fbq as unknown as { queue?: unknown[][] }).queue;
    expect(
      fbqQueue?.some(
        (call) =>
          call[0] === 'track' &&
          call[1] === 'InitiateCheckout' &&
          (call[2] as { content_name?: string })?.content_name === 'premium'
      )
    ).toBe(true);
  });

  it('ignores clicks on hash links and main-content element', () => {
    initAnalytics();

    document.body.innerHTML = `
      <a id="hash-link" href="#section">Jump</a>
      <a id="main-content" href="/services/">Main Content</a>
    `;

    const initialDataLayerLength = (window.dataLayer as unknown[]).length;

    document.getElementById('hash-link')?.click();
    document.getElementById('main-content')?.click();

    expect((window.dataLayer as unknown[]).length).toBe(initialDataLayerLength);
  });

  it('tracks scroll depth thresholds (25%, 50%, 75%, 90%)', () => {
    initAnalytics();

    // Mock document dimensions for scroll calculation
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      value: 1000,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });

    // Scroll to 50% (scrollY = 250 of max 500)
    Object.defineProperty(window, 'scrollY', { value: 250, configurable: true });
    window.dispatchEvent(new Event('scroll'));

    vi.advanceTimersByTime(300);

    const gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'event' &&
          call[1] === 'scroll_depth' &&
          (call[2] as { percent_scrolled?: number })?.percent_scrolled === 25
      )
    ).toBe(true);
    expect(
      gtagCalls.some(
        (call) =>
          call[0] === 'event' &&
          call[1] === 'scroll_depth' &&
          (call[2] as { percent_scrolled?: number })?.percent_scrolled === 50
      )
    ).toBe(true);
  });

  it('observes pricing section on astro:page-load, disconnects on swap, and dispatches pricing_view per route', () => {
    document.body.innerHTML = '<div id="pricing">Pricing Section</div>';

    initAnalytics();
    document.dispatchEvent(new Event('astro:page-load'));

    const firstObserver = lastMockIntersectionObserver;
    expect(firstObserver).not.toBeNull();
    expect(firstObserver?.observe).toHaveBeenCalledWith(document.querySelector('#pricing'));

    // Simulate element entering viewport on first pricing route
    firstObserver?.trigger([{ isIntersecting: true } as IntersectionObserverEntry]);

    const gtagCalls = window.dataLayer as unknown[][];
    expect(
      gtagCalls.filter((call) => call[0] === 'event' && call[1] === 'pricing_view').length
    ).toBe(1);

    // Swap away: disconnects active observer
    document.dispatchEvent(new Event('astro:before-swap'));
    expect(firstObserver?.disconnect).toHaveBeenCalled();

    // Swap to second pricing route: re-binds observer and dispatches pricing_view again
    document.body.innerHTML = '<section id="pricing">Business Pricing Section</section>';
    document.dispatchEvent(new Event('astro:page-load'));

    const secondObserver = lastMockIntersectionObserver;
    expect(secondObserver).not.toBe(firstObserver);
    secondObserver?.trigger([{ isIntersecting: true } as IntersectionObserverEntry]);

    expect(
      gtagCalls.filter((call) => call[0] === 'event' && call[1] === 'pricing_view').length
    ).toBe(2);
  });

  it('tracks outbound provider sign-up clicks', () => {
    initAnalytics();

    document.body.innerHTML = `
      <a id="provider-ipostal" href="https://ipostal1.com/signup.php">iPostal1 Sign Up</a>
      <a id="provider-anytime" href="https://www.anytimemailbox.com/pricing">Anytime Mailbox</a>
      <a id="provider-postscan" href="https://postscanmail.com/register">PostScan Mail</a>
      <a id="other-link" href="https://example.com/other">Other Site</a>
    `;

    document.getElementById('provider-ipostal')?.click();
    document.getElementById('provider-anytime')?.click();
    document.getElementById('provider-postscan')?.click();
    document.getElementById('other-link')?.click();

    const gtagCalls = window.dataLayer as unknown[][];
    const providerEvents = gtagCalls.filter(
      (call) => call[0] === 'event' && call[1] === 'provider_signup_click'
    );

    expect(providerEvents.length).toBe(3);
    expect((providerEvents[0][2] as { provider?: string }).provider).toBe('ipostal1');
    expect((providerEvents[1][2] as { provider?: string }).provider).toBe('anytime_mailbox');
    expect((providerEvents[2][2] as { provider?: string }).provider).toBe('postscan_mail');
  });

  describe('exported modular analytics helpers', () => {
    it('trackEvent initializes stubs and pushes event to dataLayer', () => {
      trackEvent('article_cta_view', { cta_category: 'mailbox-rentals', cta_slug: 'test' });

      expect(window.dataLayer).toBeDefined();
      const gtagCalls = window.dataLayer as unknown[][];
      expect(
        gtagCalls.some(
          (call) =>
            call[0] === 'event' &&
            call[1] === 'article_cta_view' &&
            (call[2] as { cta_category?: string })?.cta_category === 'mailbox-rentals'
        )
      ).toBe(true);
    });

    it('trackEvent works without params', () => {
      trackEvent('simple_event');

      const gtagCalls = window.dataLayer as unknown[][];
      expect(gtagCalls.some((call) => call[0] === 'event' && call[1] === 'simple_event')).toBe(
        true
      );
    });

    it('trackPixelEvent initializes stubs and queues event in fbq.queue', () => {
      trackPixelEvent('Lead', { content_name: 'Contact Form' });

      expect(window.fbq).toBeDefined();
      const fbqQueue = (window.fbq as unknown as { queue?: unknown[][] }).queue;
      expect(
        fbqQueue?.some(
          (call) =>
            call[0] === 'track' &&
            call[1] === 'Lead' &&
            (call[2] as { content_name?: string })?.content_name === 'Contact Form'
        )
      ).toBe(true);
    });

    it('trackPixelEvent works without params', () => {
      trackPixelEvent('PageView');

      const fbqQueue = (window.fbq as unknown as { queue?: unknown[][] }).queue;
      expect(fbqQueue?.some((call) => call[0] === 'track' && call[1] === 'PageView')).toBe(true);
    });

    it('trackPurchase dispatches formatted conversions to GA4 and Meta Pixel simultaneously', () => {
      trackPurchase({
        transactionId: 'sess_999',
        value: 15,
        currency: 'USD',
        contentName: 'Personal Mailbox',
        tier: 'personal',
      });

      // Verify GA4 purchase event
      const gtagCalls = window.dataLayer as unknown[][];
      const gaPurchase = gtagCalls.find(
        (call) => call[0] === 'event' && call[1] === 'purchase'
      ) as unknown[];

      expect(gaPurchase).toBeDefined();
      const gaPayload = gaPurchase[2] as {
        transaction_id?: string;
        value?: number;
        currency?: string;
        items?: Array<{ item_name?: string; item_id?: string }>;
      };

      expect(gaPayload.transaction_id).toBe('sess_999');
      expect(gaPayload.value).toBe(15);
      expect(gaPayload.currency).toBe('USD');
      expect(gaPayload.items).toEqual([{ item_name: 'Personal Mailbox', item_id: 'personal' }]);

      // Verify Meta Pixel Purchase event
      const fbqQueue = (window.fbq as unknown as { queue?: unknown[][] }).queue;
      const fbPurchase = fbqQueue?.find(
        (call) => call[0] === 'track' && call[1] === 'Purchase'
      ) as unknown[];

      expect(fbPurchase).toBeDefined();
      const fbPayload = fbPurchase[2] as {
        value?: number;
        currency?: string;
        content_name?: string;
        content_type?: string;
      };

      expect(fbPayload.value).toBe(15);
      expect(fbPayload.currency).toBe('USD');
      expect(fbPayload.content_name).toBe('Personal Mailbox');
      expect(fbPayload.content_type).toBe('product');
    });

    it('handles SSR environment gracefully without throwing errors', () => {
      const originalWindow = globalThis.window;
      // @ts-expect-error simulating SSR
      delete globalThis.window;

      expect(() => trackEvent('test_ssr')).not.toThrow();
      expect(() => trackPixelEvent('test_ssr')).not.toThrow();
      expect(() => trackPurchase({ value: 10 })).not.toThrow();

      globalThis.window = originalWindow;
    });

    it('sanitizePageLocation keeps only origin, pathname, and allowlisted campaign params', () => {
      const cleaned = sanitizePageLocation(
        'https://mailboxplusohio.com/thank-you/?session_id=cs_live_secret123&utm_source=stripe&utm_campaign=pmb&email=test@example.com#section'
      );
      expect(cleaned).toBe(
        'https://mailboxplusohio.com/thank-you/?utm_source=stripe&utm_campaign=pmb'
      );
      expect(cleaned).not.toContain('session_id');
      expect(cleaned).not.toContain('cs_live_');
      expect(cleaned).not.toContain('email');
      expect(cleaned).not.toContain('#section');
    });

    it('captureCheckoutSessionId scrubs session_id from window.location via replaceState and consumeCheckoutSessionId returns it once', () => {
      window.history.replaceState(null, '', '/thank-you/?session_id=cs_test_abc123');

      const captured = captureCheckoutSessionId();
      expect(captured).toBe('cs_test_abc123');
      expect(window.location.pathname).toBe('/thank-you/');
      expect(window.location.search).toBe('');

      expect(consumeCheckoutSessionId()).toBe('cs_test_abc123');
      expect(consumeCheckoutSessionId()).toBeNull();
    });

    it('sha256Hex produces a 64-char hex digest rejected by VerifySessionQuerySchema', async () => {
      const digest = await sha256Hex('cs_test_abc123');
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
      expect(VerifySessionQuerySchema.safeParse({ session_id: digest }).success).toBe(false);
    });

    it('trackPurchase strips raw Stripe session IDs while keeping hashed transaction_id', async () => {
      const digest = (await sha256Hex('cs_live_secret999'))!;

      trackPurchase({ transactionId: 'cs_live_secret999', value: 45, currency: 'USD' });
      trackPurchase({ transactionId: digest, value: 45, currency: 'USD' });

      const gtagCalls = window.dataLayer as unknown[][];
      const purchases = gtagCalls.filter((call) => call[0] === 'event' && call[1] === 'purchase');
      expect(purchases).toHaveLength(2);
      expect((purchases[0][2] as { transaction_id?: string }).transaction_id).toBeUndefined();
      expect((purchases[1][2] as { transaction_id?: string }).transaction_id).toBe(digest);
    });

    it('ignores submit buttons and form controls inside <form> elements', () => {
      initAnalytics();

      document.body.innerHTML = `
        <form name="contact">
          <input id="form-input" type="text" />
          <select id="form-select"><option value="accessibility">Accessibility</option></select>
          <button id="form-submit" type="submit">Send Message</button>
        </form>
      `;

      const initialLength = (window.dataLayer as unknown[]).length;
      document.getElementById('form-input')?.click();
      document.getElementById('form-select')?.click();
      document.getElementById('form-submit')?.click();

      expect((window.dataLayer as unknown[]).length).toBe(initialLength);
    });

    it('suppresses SDK loading, pageviews, clicks, and scroll events when data-disable-trackers="true"', () => {
      document.documentElement.setAttribute('data-disable-trackers', 'true');
      expect(isTrackersDisabled()).toBe(true);

      initAnalytics();
      vi.advanceTimersByTime(5000);

      expect(window.gtag).toBeUndefined();
      expect(window.fbq).toBeUndefined();
      expect(document.querySelector('script[data-src*="googletagmanager.com"]')).toBeNull();
      expect(document.querySelector('script[data-src*="connect.facebook.net"]')).toBeNull();
    });

    it('suppresses pageviews, clicks, and scroll events after client-side transition to tracker-disabled route', () => {
      vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
        () =>
          ({
            resolvedOptions: () => ({ timeZone: 'America/New_York' }),
          }) as unknown as Intl.DateTimeFormat
      );

      // Initial load on a tracked route
      initAnalytics();
      const beforeTransitionCount = (window.dataLayer as unknown[]).length;
      const beforeFbqCount = ((window.fbq as unknown as { queue?: unknown[][] }).queue || [])
        .length;

      // Simulate View Transition to /contact-us/ with data-disable-trackers="true"
      document.documentElement.setAttribute('data-disable-trackers', 'true');
      window.history.replaceState(null, '', '/contact-us/');
      document.body.innerHTML = `
        <a id="nav-link" href="/pack-ship/">Pack & Ship</a>
        <form name="contact"><button id="contact-submit" type="submit">Send</button></form>
      `;

      trackPageView();
      document.getElementById('nav-link')?.click();
      document.getElementById('contact-submit')?.click();

      Object.defineProperty(document.documentElement, 'scrollHeight', {
        value: 1000,
        configurable: true,
      });
      Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
      Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(300);

      expect((window.dataLayer as unknown[]).length).toBe(beforeTransitionCount);
      expect(((window.fbq as unknown as { queue?: unknown[][] }).queue || []).length).toBe(
        beforeFbqCount
      );
    });
  });
});
