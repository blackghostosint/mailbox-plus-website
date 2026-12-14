// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { initCheckoutButtons } from '../checkout';
import { siteConfig } from '../../config/siteConfig';

describe('checkout module', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks checkout buttons with data-checkout-initialized and avoids duplicate handlers', () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="personal">Select Personal</button>
      </div>
    `;

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    expect(btn.hasAttribute('data-checkout-initialized')).toBe(false);

    initCheckoutButtons();
    expect(btn.getAttribute('data-checkout-initialized')).toBe('true');

    initCheckoutButtons();
    expect(btn.getAttribute('data-checkout-initialized')).toBe('true');
  });

  it('does nothing if button lacks data-tier attribute', () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn">No Tier Button</button>
      </div>
    `;

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toBe('No Tier Button');
  });

  it('handles successful checkout button click and redirects window.location', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="business">Subscribe Business</button>
      </div>
    `;

    const checkoutUrl = 'https://checkout.stripe.com/c/pay/cs_test_12345';
    const mockLocation = { href: 'http://localhost:3000/' };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, data: { url: checkoutUrl } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    expect(btn.textContent).toBe('Opening secure checkout…');
    expect(btn.disabled).toBe(true);

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(mockLocation.href).toBe(checkoutUrl);
    });

    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'business' }),
      signal: expect.any(AbortSignal),
    });
  });

  it('handles API failure and renders checkout error message with hotline number', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="premium">Subscribe Premium</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: 'Invalid tier specified' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    expect(btn.textContent).toBe('Subscribe Premium');

    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toBe(
      `Sorry, we couldn’t open checkout. Please call us at ${siteConfig.contact.phone}.`
    );

    consoleErrorSpy.mockRestore();
  });

  it('updates existing checkout error element when called multiple times', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="enterprise">Enterprise</button>
        <div role="alert" class="checkout-error">Previous error message</div>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: 'Failed' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    const errorEls = btn.parentElement?.querySelectorAll('[role="alert"].checkout-error');
    expect(errorEls?.length).toBe(1);
    expect(errorEls?.[0].textContent).toBe(
      `Sorry, we couldn’t open checkout. Please call us at ${siteConfig.contact.phone}.`
    );

    consoleErrorSpy.mockRestore();
  });

  it('handles network error / timeout abort gracefully and restores button state', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="starter">Starter Plan</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    expect(btn.textContent).toBe('Starter Plan');

    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toBe(
      `Sorry, we couldn’t open checkout. Please call us at ${siteConfig.contact.phone}.`
    );

    consoleErrorSpy.mockRestore();
  });

  it('fetches reCAPTCHA token using executeRecaptcha and includes it in request when site key is present', async () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'test_site_key_123');

    (window as unknown as Record<string, unknown>).grecaptcha = {
      ready: (cb: () => void) => cb(),
      execute: vi.fn().mockResolvedValue('mocked_checkout_recaptcha_token'),
    };

    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="small_mail_only">Subscribe</button>
      </div>
    `;

    const checkoutUrl = 'https://checkout.stripe.com/c/pay/cs_test_999';
    const mockLocation = { href: 'http://localhost:3000/' };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, data: { url: checkoutUrl } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/create-checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Recaptcha-Token': 'mocked_checkout_recaptcha_token',
      },
      body: JSON.stringify({
        tier: 'small_mail_only',
        recaptchaToken: 'mocked_checkout_recaptcha_token',
      }),
      signal: expect.any(AbortSignal),
    });

    vi.unstubAllEnvs();
  });

  it('blocks redirect, logs security error, and displays user alert when response contains an unapproved external origin', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="business_small">Subscribe</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const maliciousUrl = 'https://attacker.com/phishing-checkout';
    const initialHref = 'http://localhost:3000/';
    const mockLocation = { href: initialHref };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      set: (val: string) => {
        mockLocation.href = val;
      },
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: maliciousUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    // Navigation must be cancelled and window.location.href unchanged
    expect(mockLocation.href).toBe(initialHref);

    // Localized user error alert must be displayed
    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toBe(
      `Sorry, we couldn’t open checkout. Please call us at ${siteConfig.contact.phone}.`
    );

    consoleErrorSpy.mockRestore();
  });

  it('blocks redirect when URL uses non-HTTPS scheme such as javascript: or data:', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="business_large">Subscribe</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const dangerousUrl = 'javascript:alert("xss")';
    const initialHref = 'http://localhost:3000/';
    const mockLocation = { href: initialHref };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      set: (val: string) => {
        mockLocation.href = val;
      },
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: dangerousUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    expect(mockLocation.href).toBe(initialHref);
    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toContain('Sorry, we couldn’t open checkout.');

    consoleErrorSpy.mockRestore();
  });

  it('blocks redirect when hostname attempts host spoofing (e.g. checkout.stripe.com.evil.com)', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="small_packages10">Subscribe</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spoofedUrl = 'https://checkout.stripe.com.evil.com/c/pay/cs_test_123';
    const initialHref = 'http://localhost:3000/';
    const mockLocation = { href: initialHref };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      set: (val: string) => {
        mockLocation.href = val;
      },
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: spoofedUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    expect(mockLocation.href).toBe(initialHref);
    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();

    consoleErrorSpy.mockRestore();
  });

  it('blocks redirect when hostname is an unapproved Stripe subdomain (e.g. evil.stripe.com)', async () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="small_packages10">Subscribe</button>
      </div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spoofedUrl = 'https://evil.stripe.com/phishing';
    const initialHref = 'http://localhost:3000/';
    const mockLocation = { href: initialHref };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      set: (val: string) => {
        mockLocation.href = val;
      },
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: spoofedUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    initCheckoutButtons();

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    btn.click();

    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
    });

    expect(mockLocation.href).toBe(initialHref);
    const errorEl = btn.parentElement?.querySelector('[role="alert"].checkout-error');
    expect(errorEl).not.toBeNull();

    consoleErrorSpy.mockRestore();
  });

  it('skips loading reCAPTCHA script when no .checkout-btn elements exist on the page', () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'test_site_key_guard');
    document.head.innerHTML = '';
    document.body.innerHTML = '<main><p>Interior non-checkout page</p></main>';

    const cleanup = initCheckoutButtons();
    expect(cleanup).toBeUndefined();
    expect(document.getElementById('recaptcha-v3-script')).toBeNull();

    vi.unstubAllEnvs();
  });

  it('returns a cleanup callback that detaches click listeners and clears data-checkout-initialized', () => {
    document.body.innerHTML = `
      <div>
        <button class="checkout-btn" data-tier="personal">Select Personal</button>
      </div>
    `;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    const cleanup = initCheckoutButtons();
    expect(typeof cleanup).toBe('function');
    expect(btn.getAttribute('data-checkout-initialized')).toBe('true');

    cleanup?.();
    expect(btn.hasAttribute('data-checkout-initialized')).toBe(false);

    btn.click();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the redirect overlay synchronously on click and keeps it visible on redirect while blocking duplicate submits (AC1.1, AC1.6)', async () => {
    document.body.innerHTML = `
      <div>
        <button type="button" class="checkout-btn" data-tier="small_packages10">Choose $25</button>
      </div>
      <div id="checkout-redirect-overlay" role="status" aria-live="polite" aria-busy="false" hidden></div>
    `;

    const mockLocation = { href: 'https://mailboxplusohio.com/private-mailbox-rental/' };
    Object.defineProperty(window, 'location', {
      get: () => mockLocation,
      set: (val: string) => {
        mockLocation.href = val;
      },
      configurable: true,
    });

    let resolveFetch!: (value: unknown) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal('fetch', fetchMock);

    const cleanup = initCheckoutButtons();
    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    const overlay = document.getElementById('checkout-redirect-overlay')!;

    expect(overlay.hidden).toBe(true);

    // AC1.1: synchronous visibility in the same task before any promise settles
    btn.click();
    expect(overlay.hidden).toBe(false);
    expect(overlay.getAttribute('aria-busy')).toBe('true');

    // Resolve checkout session with valid Stripe URL
    resolveFetch({
      ok: true,
      json: async () => ({
        ok: true,
        data: { url: 'https://checkout.stripe.com/c/pay/cs_test_123' },
      }),
    });

    await vi.waitFor(() => {
      expect(mockLocation.href).toBe('https://checkout.stripe.com/c/pay/cs_test_123');
    });

    // Overlay stays visible during redirect handoff (not hidden by ActionController.finally)
    expect(overlay.hidden).toBe(false);
    expect(overlay.getAttribute('aria-busy')).toBe('true');

    // AC1.6: second click during redirect handoff cannot fire another create-checkout POST
    btn.click();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Back-button bfcache restore resets overlay and in-flight guard
    const persistedEvent = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(persistedEvent, 'persisted', { value: true });
    window.dispatchEvent(persistedEvent);
    expect(overlay.hidden).toBe(true);
    expect(overlay.getAttribute('aria-busy')).toBe('false');

    cleanup?.();
  });

  it('hides the redirect overlay after a failed create-checkout request and on lifecycle cleanup (AC1.2, AC1.3)', async () => {
    document.body.innerHTML = `
      <div>
        <button type="button" class="checkout-btn" data-tier="small_packages10">Choose $25</button>
      </div>
      <div id="checkout-redirect-overlay" role="status" aria-live="polite" aria-busy="false" hidden></div>
    `;

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network failure'));
    vi.stubGlobal('fetch', fetchMock);

    const cleanup = initCheckoutButtons();
    const btn = document.querySelector<HTMLButtonElement>('.checkout-btn')!;
    const overlay = document.getElementById('checkout-redirect-overlay')!;

    btn.click();
    expect(overlay.hidden).toBe(false);

    await vi.waitFor(() => {
      expect(overlay.hidden).toBe(true);
    });
    expect(overlay.getAttribute('aria-busy')).toBe('false');

    // AC1.3: cleanup (astro:before-swap) hides an active overlay
    overlay.hidden = false;
    overlay.setAttribute('aria-busy', 'true');
    cleanup?.();
    expect(overlay.hidden).toBe(true);
    expect(overlay.getAttribute('aria-busy')).toBe('false');

    consoleErrorSpy.mockRestore();
  });
});
