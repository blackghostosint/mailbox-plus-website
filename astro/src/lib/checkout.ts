/* global process */
import { apiFetch } from './api-client';
import { siteConfig } from '../config/siteConfig';
import {
  CreateCheckoutSuccessSchema,
  isValidCheckoutUrl,
  type CreateCheckoutSuccess,
} from './contracts';
import { loadRecaptchaScript, executeRecaptcha } from './recaptcha-loader';
import { executeAction } from './action-controller';
import { announcePolite } from './announcer';

const CHECKOUT_OVERLAY_ID = 'checkout-redirect-overlay';

function getCheckoutOverlay(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById(CHECKOUT_OVERLAY_ID);
}

export function showCheckoutOverlay(): void {
  const overlay = getCheckoutOverlay();
  if (!overlay) return;
  overlay.hidden = false;
  overlay.setAttribute('aria-busy', 'true');
  announcePolite('Taking you to secure checkout…');
}

export function hideCheckoutOverlay(): void {
  const overlay = getCheckoutOverlay();
  if (!overlay) return;
  overlay.hidden = true;
  overlay.setAttribute('aria-busy', 'false');
}

function getRecaptchaSiteKey(): string {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    if (import.meta.env.VITE_RECAPTCHA_SITE_KEY) return import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (import.meta.env.RECAPTCHA_SITE_KEY) return import.meta.env.RECAPTCHA_SITE_KEY;
  }
  if (typeof process !== 'undefined' && process.env) {
    if (process.env.VITE_RECAPTCHA_SITE_KEY) return process.env.VITE_RECAPTCHA_SITE_KEY;
    if (process.env.RECAPTCHA_SITE_KEY) return process.env.RECAPTCHA_SITE_KEY;
  }
  return '';
}

export async function createCheckoutSession(tier: string): Promise<CreateCheckoutSuccess> {
  const siteKey = getRecaptchaSiteKey();
  let recaptchaToken = '';
  if (siteKey) {
    recaptchaToken = await executeRecaptcha(siteKey, 'checkout');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (recaptchaToken) {
    headers['X-Recaptcha-Token'] = recaptchaToken;
  }

  const payload: Record<string, unknown> = { tier };
  if (recaptchaToken) {
    payload.recaptchaToken = recaptchaToken;
  }

  const data = await apiFetch<unknown>('/.netlify/functions/create-checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeout: 20000,
  });
  return CreateCheckoutSuccessSchema.parse(data);
}

export function initCheckoutButtons(): (() => void) | void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.checkout-btn');
  if (!buttons.length) return;

  const siteKey = getRecaptchaSiteKey();
  if (siteKey) {
    loadRecaptchaScript(siteKey);
  }

  const cleanups: Array<() => void> = [];
  let redirectInFlight = false;

  const handlePageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      redirectInFlight = false;
      hideCheckoutOverlay();
    }
  };
  window.addEventListener('pageshow', handlePageShow);
  cleanups.push(() => {
    window.removeEventListener('pageshow', handlePageShow);
    redirectInFlight = false;
    hideCheckoutOverlay();
  });

  buttons.forEach((btn) => {
    if (btn.hasAttribute('data-checkout-initialized')) return;
    btn.setAttribute('data-checkout-initialized', 'true');

    const handleClick = async (e: MouseEvent) => {
      e.preventDefault();
      if (redirectInFlight) return;
      const tier = btn.getAttribute('data-tier');
      if (!tier) return;

      redirectInFlight = true;
      showCheckoutOverlay();

      try {
        await executeAction(
          async () => {
            const res = await createCheckoutSession(tier);
            if (res && res.data && res.data.url && isValidCheckoutUrl(res.data.url)) {
              window.location.href = res.data.url;
            } else {
              console.error(
                'Security alert: Unapproved checkout redirect URL detected:',
                res?.data?.url
              );
              throw new Error('Checkout failed: Unapproved redirect URL');
            }
          },
          {
            button: btn,
            pendingText: 'Opening secure checkout…',
            container: btn.parentElement || btn,
            errorClassName:
              'checkout-error mt-2 p-3 text-xs text-red-800 bg-red-50 rounded-lg border border-red-200 focus:outline-none',
            errorSelector: '[role="alert"].checkout-error',
            getErrorMessage: () =>
              `Sorry, we couldn’t open checkout. Please call us at ${siteConfig.contact.phone}.`,
          }
        );
      } catch (err) {
        redirectInFlight = false;
        hideCheckoutOverlay();
        console.error('Checkout error:', err);
      }
    };

    btn.addEventListener('click', handleClick);
    cleanups.push(() => {
      btn.removeEventListener('click', handleClick);
      btn.removeAttribute('data-checkout-initialized');
    });
  });

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
