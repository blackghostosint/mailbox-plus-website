import { initAnalyticsStubs } from '../utils/hydration-helpers';
import { onPageLifecycle, type PageCleanup } from './dom-utils';

export const GA_MEASUREMENT_ID = 'G-W2J1KV96YJ';
export const META_PIXEL_ID = '1684128789653811';

const ALLOWED_CAMPAIGN_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'gbraid',
  'wbraid',
]);

const SENSITIVE_QUERY_PARAMS = ['session_id', 'checkout_session_id', 'token', 'email', 'phone'];
const RAW_STRIPE_SESSION_RE = /^cs_(?:live|test)_/i;

let capturedCheckoutSessionId: string | null = null;

function normalizeRoutePathname(pathname: string): string {
  if (!pathname) return '/';
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/**
 * Returns true when third-party trackers (GA4, Meta Pixel) must be suppressed
 * for the current document/route via `<html data-disable-trackers="true">`.
 */
export function isTrackersDisabled(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  return document.documentElement?.getAttribute('data-disable-trackers') === 'true';
}

/**
 * Returns a sanitized page URL containing only origin, pathname, and allowlisted
 * campaign query parameters (never session_id, PII, or URL fragments).
 */
export function sanitizePageLocation(rawUrl?: string): string {
  const fallbackOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://mailboxplusohio.com';
  const input =
    rawUrl ??
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : fallbackOrigin);

  try {
    const parsed = new URL(input, fallbackOrigin);
    const filtered = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      if (ALLOWED_CAMPAIGN_PARAMS.has(key.toLowerCase())) {
        filtered.append(key, value);
      }
    });
    const query = filtered.toString();
    return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ''}`;
  } catch {
    return fallbackOrigin;
  }
}

/**
 * Captures `session_id` once on `/thank-you/` and scrubs sensitive query parameters
 * from the browser URL via `window.history.replaceState` before third-party scripts load.
 */
export function captureCheckoutSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = new URL(window.location.href);
    const pathname = normalizeRoutePathname(parsed.pathname);
    const sessionId = parsed.searchParams.get('session_id')?.trim() || null;

    if (sessionId && pathname === '/thank-you/') {
      capturedCheckoutSessionId = sessionId;
    }

    let modified = false;
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_PARAMS.includes(key.toLowerCase())) {
        parsed.searchParams.delete(key);
        modified = true;
      }
    }

    if (modified && typeof window.history?.replaceState === 'function') {
      const cleanUrl = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      window.history.replaceState(window.history.state, '', cleanUrl);
    }

    return sessionId;
  } catch {
    return null;
  }
}

/**
 * Consumes the captured checkout `session_id` (or captures and scrubs it on demand
 * during client-side transitions) and clears the in-memory reference.
 */
export function consumeCheckoutSessionId(): string | null {
  captureCheckoutSessionId();
  const sessionId = capturedCheckoutSessionId;
  capturedCheckoutSessionId = null;
  return sessionId;
}

/**
 * Computes a lowercase 64-character SHA-256 hex digest using native Web Crypto.
 * Returns null if `crypto.subtle.digest` is unavailable.
 */
export async function sha256Hex(input: string): Promise<string | null> {
  if (!input || typeof globalThis.crypto?.subtle?.digest !== 'function') {
    return null;
  }
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isNorthAmericaTimezone(): boolean {
  const tz =
    typeof Intl !== 'undefined' && Intl.DateTimeFormat
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : null;
  return tz ? tz.startsWith('America/') || tz === 'Pacific/Honolulu' : false;
}

export interface PurchaseParams {
  transactionId?: string;
  transaction_id?: string;
  value?: number;
  currency?: string;
  contentName?: string;
  content_name?: string;
  contentType?: string;
  content_type?: string;
  tier?: string;
  items?: Array<{ item_name?: string; item_id?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

/**
 * Dispatches a Google Analytics 4 event via window.gtag.
 * Initializes queue stubs synchronously before pushing to dataLayer.
 */
export function trackEvent(eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || isTrackersDisabled()) return;
  initAnalyticsStubs(window);
  if (params) {
    window.gtag?.('event', eventName, params);
  } else {
    window.gtag?.('event', eventName);
  }
}

/**
 * Dispatches a Meta Pixel event via window.fbq.
 * Initializes queue stubs synchronously before queuing in fbq.queue.
 */
export function trackPixelEvent(eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || isTrackersDisabled()) return;
  initAnalyticsStubs(window);
  if (params) {
    window.fbq?.('track', eventName, params);
  } else {
    window.fbq?.('track', eventName);
  }
}

/**
 * Dispatches a timezone-gated GA4 page_view with a sanitized page_location
 * and a Meta Pixel PageView when trackers are enabled for the current route.
 */
export function trackPageView(): void {
  if (typeof window === 'undefined' || isTrackersDisabled()) return;
  const sanitizedLocation = sanitizePageLocation();

  if (isNorthAmericaTimezone() && window.gtag) {
    window.gtag('event', 'page_view', {
      page_location: sanitizedLocation,
      page_path: window.location.pathname,
      page_title: document.title,
    });
  }

  if (window.fbq) {
    window.fbq('track', 'PageView');
  }
}

/**
 * Dispatches formatted purchase conversions to both GA4 (gtag) and Meta Pixel (fbq) simultaneously.
 */
export function trackPurchase(params: PurchaseParams = {}): void {
  if (typeof window === 'undefined' || isTrackersDisabled()) return;

  const rawTransactionId = params.transactionId || params.transaction_id;
  // Defense-in-depth: never emit raw Stripe Checkout session tokens to third-party analytics
  const transactionId =
    rawTransactionId && !RAW_STRIPE_SESSION_RE.test(rawTransactionId)
      ? rawTransactionId
      : undefined;
  const value = typeof params.value === 'number' ? params.value : 0;
  const currency = params.currency || 'USD';
  const contentName = params.contentName || params.content_name || 'Mailbox Rental';
  const contentType = params.contentType || params.content_type || 'product';
  const tier = params.tier;

  const items = params.items || [
    {
      item_name: contentName,
      item_id: tier || contentName,
    },
  ];

  trackPixelEvent('Purchase', {
    value,
    currency,
    content_name: contentName,
    content_type: contentType,
  });

  const gtagPayload: Record<string, unknown> = {
    value,
    currency,
    items,
  };

  if (transactionId) {
    gtagPayload.transaction_id = transactionId;
  }

  trackEvent('purchase', gtagPayload);
}

export function initAnalytics(): void {
  if (typeof window === 'undefined') return;

  // Always capture & scrub sensitive URL parameters before any tracker runs
  captureCheckoutSessionId();

  // Do not initialize stubs, load SDKs, or emit events on tracker-disabled routes
  if (isTrackersDisabled()) return;

  // Initialize GA4 dataLayer, gtag & Meta Pixel stubs
  initAnalyticsStubs(window);
  window.gtag?.('js', new Date());

  // Always disable GA4's automatic page_view so only sanitized page_location is sent
  const sanitizedLocation = sanitizePageLocation();
  window.gtag?.('config', GA_MEASUREMENT_ID, {
    send_page_view: false,
    page_location: sanitizedLocation,
  });

  if (isNorthAmericaTimezone()) {
    window.gtag?.('event', 'page_view', {
      page_location: sanitizedLocation,
      page_path: window.location.pathname,
      page_title: document.title,
    });
  }

  if (typeof window.fbq === 'function') {
    // Disable automatic configuration before init so Meta Pixel never scrapes form fields/buttons
    window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
    window.fbq('init', META_PIXEL_ID);
    trackPixelEvent('PageView');
  }

  // Lazy-load function
  let trackingSDKsLoaded = false;
  function loadTrackingSDKs(): void {
    if (trackingSDKsLoaded || isTrackersDisabled()) return;
    trackingSDKsLoaded = true;

    const events = ['click', 'scroll', 'touchstart', 'mousemove', 'keydown'];
    events.forEach((e) => {
      window.removeEventListener(e, loadTrackingSDKs);
    });

    // Ensure sensitive URL parameters are scrubbed immediately before external SDK injection
    captureCheckoutSessionId();

    // Load GA4 SDK
    const gaScript = document.createElement('script');
    gaScript.async = true;
    gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(gaScript);

    // Load Meta Pixel SDK
    const fbScript = document.createElement('script');
    fbScript.async = true;
    fbScript.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(fbScript);
  }

  // Attach interaction listeners
  const interactionEvents = ['click', 'scroll', 'touchstart', 'mousemove', 'keydown'];
  interactionEvents.forEach((e) => {
    window.addEventListener(e, loadTrackingSDKs, { passive: true, once: true });
  });

  // Setup delayed trigger: 3s timer (never requestIdleCallback — it fires as soon
  // as the main thread idles, i.e. right after first paint, re-introducing the
  // third-party blocking that this deferral exists to prevent).
  window.setTimeout(loadTrackingSDKs, 3000);

  // --- 1. Element click tracking ---
  document.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (isTrackersDisabled()) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Exclude form controls and buttons inside <form> elements from global click tracking
      if (target.closest?.('form') || target.closest?.('input, select, textarea, label')) {
        return;
      }
      const el = target.closest ? (target.closest('a[href], button') as HTMLElement | null) : null;
      if (!el || el.id === 'main-content') return;
      if (el.closest?.('form')) return;
      const href = el.getAttribute('href') || '';
      if (href.indexOf('#') === 0) return;
      const destination = href || el.getAttribute('data-cta-destination') || '';
      const label = (
        el.getAttribute('data-cta') ||
        el.getAttribute('aria-label') ||
        el.textContent ||
        ''
      )
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60);
      const page = window.location.pathname;
      const isExternal =
        href.indexOf('http') === 0 &&
        href.indexOf(window.location.hostname) === -1 &&
        href.indexOf('maps.google') === -1 &&
        href.indexOf('google.com/maps') === -1;

      trackEvent('element_click', {
        element_type: el.tagName.toLowerCase(),
        element_label: label,
        element_destination: destination.slice(0, 120),
        is_external: isExternal,
        page_path: page,
      });

      if (el.matches('a.btn, .checkout-btn, a[href^="tel:"], a[href^="mailto:"]')) {
        trackEvent('cta_click', {
          cta_label: label,
          cta_tier: el.getAttribute('data-tier') || null,
          cta_destination: href.indexOf('#') === 0 ? 'pricing_section' : destination,
          page_path: page,
        });
      }

      if (el.classList.contains('checkout-btn')) {
        trackPixelEvent('InitiateCheckout', {
          content_name: el.getAttribute('data-tier') || label,
        });
      }
    },
    false
  );

  // --- 2. Scroll depth ---
  const scrollThresholds: Record<number, boolean> = { 25: false, 50: false, 75: false, 90: false };
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener(
    'scroll',
    () => {
      if (isTrackersDisabled() || scrollTimer) return;
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        if (isTrackersDisabled()) return;
        const doc = document.documentElement;
        const max = Math.max(doc.scrollHeight - window.innerHeight, 1);
        const pct = Math.min(Math.round((window.scrollY / max) * 100), 100);
        for (const key in scrollThresholds) {
          const t = Number(key);
          if (!scrollThresholds[t] && pct >= t) {
            scrollThresholds[t] = true;
            trackEvent('scroll_depth', {
              percent_scrolled: t,
              page_path: window.location.pathname,
            });
          }
        }
      }, 250);
    },
    { passive: true }
  );

  // --- 3. Pricing section visibility ---
  function watchPricing(): PageCleanup | void {
    if (isTrackersDisabled()) return;
    const el = document.querySelector('#pricing');
    if (!el || !('IntersectionObserver' in window)) return;
    let pricingSeen = false;
    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((en) => {
          if (en.isIntersecting && !pricingSeen && !isTrackersDisabled()) {
            pricingSeen = true;
            obs.disconnect();
            trackEvent('pricing_view', { page_path: window.location.pathname });
          }
        });
      },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }

  onPageLifecycle(watchPricing);

  // --- 4. Outbound provider sign-up clicks ---
  const PROVIDER_HOSTS = ['ipostal1.com', 'anytimemailbox.com', 'postscanmail.com'];
  document.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (isTrackersDisabled()) return;
      const target = e.target as HTMLElement | null;
      const a = target?.closest ? (target.closest('a[href]') as HTMLAnchorElement | null) : null;
      if (!a || a.closest?.('form')) return;
      const href = a.getAttribute('href') || '';
      if (href.indexOf('http') !== 0) return;
      let host = '';
      try {
        host = new URL(href).hostname.replace(/^www\./, '');
      } catch {
        return;
      }
      let isProvider = false;
      for (let i = 0; i < PROVIDER_HOSTS.length; i++) {
        if (
          host === PROVIDER_HOSTS[i] ||
          host.indexOf('.' + PROVIDER_HOSTS[i]) === host.length - PROVIDER_HOSTS[i].length - 1
        ) {
          isProvider = true;
          break;
        }
      }
      if (!isProvider) return;
      const label = (a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      trackEvent('provider_signup_click', {
        provider:
          host.indexOf('ipostal1') !== -1
            ? 'ipostal1'
            : host.indexOf('anytimemailbox') !== -1
              ? 'anytime_mailbox'
              : 'postscan_mail',
        provider_url: href.slice(0, 120),
        link_label: label,
        page_path: window.location.pathname,
      });
    },
    false
  );
}
