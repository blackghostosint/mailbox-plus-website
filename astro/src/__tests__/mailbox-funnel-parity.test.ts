// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import facts from '../../../content/facts.json';
import { TIER_CONFIG } from '../../../netlify/functions/lib/fallbacks';
import { MAILBOX_TIERS, MAILBOX_TIER_KEYS } from '../../../shared/mailboxTiers';
import {
  BUSINESS_MAILBOX_TIERS,
  BUSINESS_PRICING_NOTE_HTML,
  CONSUMER_MAILBOX_TIERS,
  CONSUMER_PRICING_NOTE_HTML,
  MAILBOX_KEY_DEPOSIT_OFFER,
  MAILBOX_USAGE_FEE_OFFERS,
  buildAllMailboxOffers,
  buildBusinessMailboxOffers,
  buildConsumerMailboxOffers,
} from '../config/mailbox-pricing';
import { CreateCheckoutRequestSchema } from '../lib/contracts/index';
import mainMailboxRoutesSnapshot from './__snapshots__/mailbox-routes-main.snapshot.json';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distRoot = path.resolve(__dirname, '../../../dist');

const MAILBOX_FUNNEL_ROUTES = [
  '/private-mailbox-rental/',
  '/home-business/mailbox-rental/',
  '/mailbox-rental-concord-ohio/',
  '/thank-you/',
] as const;

type MailboxRoutePath = (typeof MAILBOX_FUNNEL_ROUTES)[number];

const SHOW_COMMENT_NODE_FILTER = 128;
const SHOW_TEXT_NODE_FILTER = 4;

const GLOBAL_SCHEMA_IDS = new Set([
  'https://mailboxplusohio.com#localbusiness',
  'https://mailboxplusohio.com#website',
]);

export interface RouteHeadMeta {
  title: string;
  description: string | null;
  canonical: string | null;
  robots: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogUrl: string | null;
  ogImage: string | null;
  ogImageWidth: string | null;
  ogImageHeight: string | null;
}

function normalizeMailboxMainHtml(rawHtml: string): string {
  const win = new Window();
  win.document.write(rawHtml);
  const doc = win.document;
  const mainEl = doc.querySelector('main#main-content');
  if (!mainEl) {
    win.close();
    throw new Error('Expected <main id="main-content"> in rendered route HTML');
  }

  const commentWalker = doc.createTreeWalker(mainEl, SHOW_COMMENT_NODE_FILTER);
  type HappyNode = NonNullable<ReturnType<typeof commentWalker.nextNode>>;
  const comments: HappyNode[] = [];
  let currentComment = commentWalker.nextNode();
  while (currentComment) {
    comments.push(currentComment);
    currentComment = commentWalker.nextNode();
  }
  for (const comment of comments) {
    comment.parentNode?.removeChild(comment);
  }

  for (const el of [mainEl, ...Array.from(mainEl.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) {
      const attrValue = attr.value ?? '';
      if (attr.name.startsWith('data-astro-cid-')) {
        el.removeAttribute(attr.name);
      } else if (attr.name === 'uid') {
        el.setAttribute('uid', '[uid]');
      } else if (attr.name === 'data-astro-transition-persist') {
        el.setAttribute('data-astro-transition-persist', '[persist]');
      } else if (attrValue.startsWith('/_astro/') && attrValue.endsWith('.css')) {
        el.setAttribute(attr.name, '/_astro/[asset].css');
      } else if (attrValue.startsWith('/_astro/') && attrValue.endsWith('.js')) {
        el.setAttribute(attr.name, '/_astro/[asset].js');
      }
    }
  }

  const textWalker = doc.createTreeWalker(mainEl, SHOW_TEXT_NODE_FILTER);
  const emptyTextNodes: HappyNode[] = [];
  let textNode = textWalker.nextNode();
  while (textNode) {
    const parentTag = textNode.parentElement?.tagName.toLowerCase();
    if (parentTag !== 'script' && parentTag !== 'style' && parentTag !== 'pre') {
      const val = textNode.nodeValue ?? '';
      if (val.trim() === '' && val.includes('\n')) {
        emptyTextNodes.push(textNode);
      } else if (val.includes('\n')) {
        textNode.nodeValue = val.replace(/\s+/g, ' ');
      }
    }
    textNode = textWalker.nextNode();
  }
  for (const node of emptyTextNodes) {
    node.parentNode?.removeChild(node);
  }

  const serialized = mainEl.outerHTML;
  win.close();
  return serialized;
}

function extractRouteHeadMeta(rawHtml: string): RouteHeadMeta {
  const win = new Window();
  win.document.write(rawHtml);
  const doc = win.document;
  const getMeta = (selector: string): string | null =>
    doc.head.querySelector(selector)?.getAttribute('content') ?? null;

  const meta: RouteHeadMeta = {
    title: doc.title,
    description: getMeta('meta[name="description"]'),
    canonical: doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    robots: getMeta('meta[name="robots"]'),
    ogTitle: getMeta('meta[property="og:title"]'),
    ogDescription: getMeta('meta[property="og:description"]'),
    ogUrl: getMeta('meta[property="og:url"]'),
    ogImage: getMeta('meta[property="og:image"]'),
    ogImageWidth: getMeta('meta[property="og:image:width"]'),
    ogImageHeight: getMeta('meta[property="og:image:height"]'),
  };
  win.close();
  return meta;
}

function extractRouteJsonLd(rawHtml: string): unknown[] {
  const win = new Window();
  win.document.write(rawHtml);
  const scripts = Array.from(win.document.querySelectorAll('script[type="application/ld+json"]'));
  const parsed: unknown[] = scripts.flatMap((el) => {
    const data = JSON.parse(el.textContent || '{}') as Record<string, unknown>;
    if (Array.isArray(data['@graph'])) {
      return (data['@graph'] as Record<string, unknown>[]).filter(
        (node) => typeof node['@id'] !== 'string' || !GLOBAL_SCHEMA_IDS.has(node['@id'])
      );
    }
    return [data];
  });
  win.close();
  return parsed;
}

describe('mailbox-pricing canonical module', () => {
  it('aligns all 4 consumer tiers and 2 business tiers with TIER_CONFIG in fallbacks.ts', () => {
    const allFrontendTiers = [...CONSUMER_MAILBOX_TIERS, ...BUSINESS_MAILBOX_TIERS];
    expect(CONSUMER_MAILBOX_TIERS).toHaveLength(4);
    expect(BUSINESS_MAILBOX_TIERS).toHaveLength(2);
    expect(allFrontendTiers.map((tier) => tier.tierKey)).toEqual(Object.keys(TIER_CONFIG));

    for (const tier of allFrontendTiers) {
      const backendTier = TIER_CONFIG[tier.tierKey];
      const sharedTier = MAILBOX_TIERS.find((t) => t.tierKey === tier.tierKey);
      expect(backendTier).toBeDefined();
      expect(sharedTier).toBeDefined();
      expect(tier.lookupKey).toBe(backendTier.lookupKey);
      expect(tier.name).toBe(backendTier.name);
      expect(tier.monthlyPrice).toBe(backendTier.monthlyPrice);
      expect(tier.hasSms).toBe(sharedTier!.hasSms);
      expect(
        CreateCheckoutRequestSchema.safeParse({
          tier: tier.tierKey,
          recaptchaToken: 'test-token',
        }).success
      ).toBe(true);
    }

    expect(allFrontendTiers.map((tier) => tier.tierKey)).toEqual([...MAILBOX_TIER_KEYS]);
    expect(CONSUMER_MAILBOX_TIERS.map((t) => t.hasSms)).toEqual([false, true, false, true]);
    expect(BUSINESS_MAILBOX_TIERS.map((t) => t.hasSms)).toEqual([true, true]);
  });

  it('builds 10 combined offers in buildAllMailboxOffers() without mutating shared constants', () => {
    const allOffers = buildAllMailboxOffers();
    expect(allOffers).toHaveLength(10);
    allOffers[0]!.price = '999.00';
    expect(buildAllMailboxOffers()[0]!.price).toBe('15.00');
  });

  it('aligns monthly rates and flat usage fees with pmb_pricing in content/facts.json', () => {
    const { pmb_pricing: pmbPricing } = facts;

    expect(CONSUMER_MAILBOX_TIERS.map((t) => `$${t.monthlyPrice}/mo`)).toEqual([
      pmbPricing.personal.small_mail_only,
      pmbPricing.personal.small_plus_10_packages,
      pmbPricing.personal.large_mail_only,
      pmbPricing.personal.large_plus_10_packages,
    ]);

    expect(BUSINESS_MAILBOX_TIERS.map((t) => `$${t.monthlyPrice}/mo`)).toEqual([
      pmbPricing.business.business_small_10_packages,
      pmbPricing.business.business_large_25_packages,
    ]);

    expect(MAILBOX_USAGE_FEE_OFFERS.map((offer) => `$${offer.price}`)).toEqual([
      pmbPricing.overage_per_package,
      pmbPricing.oversized_flat,
      pmbPricing.long_hold_after_5_days_per_day,
    ]);
    expect(`$${MAILBOX_KEY_DEPOSIT_OFFER.price}`).toBe(pmbPricing.key_deposit_refundable);
    expect(CONSUMER_PRICING_NOTE_HTML).toContain('$1/day');
    expect(BUSINESS_PRICING_NOTE_HTML).toContain('Business Large includes 25');
  });

  it('builds exact Schema.org Offer arrays matching origin/main for consumer, Concord OH, and business pages', () => {
    assert.deepStrictEqual(
      buildConsumerMailboxOffers(),
      mainMailboxRoutesSnapshot.offers.consumerWithUsageFees
    );
    assert.deepStrictEqual(
      buildConsumerMailboxOffers({ includeUsageFees: true }),
      mainMailboxRoutesSnapshot.offers.consumerWithUsageFees
    );
    assert.deepStrictEqual(
      buildConsumerMailboxOffers({ includeUsageFees: false }),
      mainMailboxRoutesSnapshot.offers.concordOhioWithoutUsageFees
    );
    assert.deepStrictEqual(buildBusinessMailboxOffers(), mainMailboxRoutesSnapshot.offers.business);
  });

  it('returns fresh Offer object copies so callers cannot mutate shared pricing constants', () => {
    const consumerOffers = buildConsumerMailboxOffers({ includeUsageFees: true });
    consumerOffers[0]!.price = '999.00';
    consumerOffers[4]!.price = '999.00';
    consumerOffers[7]!.price = '999.00';

    expect(MAILBOX_USAGE_FEE_OFFERS[0]!.price).toBe('5.00');
    expect(MAILBOX_KEY_DEPOSIT_OFFER.price).toBe('5.00');
    assert.deepStrictEqual(
      buildConsumerMailboxOffers({ includeUsageFees: true }),
      mainMailboxRoutesSnapshot.offers.consumerWithUsageFees
    );
  });
  it('isolates route parity from global Header/Footer shell and #localbusiness mutations while catching main content changes', () => {
    const sampleHtml = `<!DOCTYPE html><html lang="en"><head>
      <title>Sample Title</title>
      <meta name="description" content="Sample description">
      <link rel="canonical" href="https://mailboxplusohio.com/private-mailbox-rental/">
      <meta property="og:title" content="Sample Title">
      <meta property="og:description" content="Sample description">
      <meta property="og:url" content="https://mailboxplusohio.com/private-mailbox-rental/">
      <meta property="og:image" content="https://mailboxplusohio.com/og/private-mailbox-rental.png">
      <script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'LocalBusiness',
            '@id': 'https://mailboxplusohio.com#localbusiness',
            name: 'Old Shell',
          },
          {
            '@type': 'WebSite',
            '@id': 'https://mailboxplusohio.com#website',
            name: 'Mailbox Plus',
          },
          {
            '@type': 'Service',
            '@id': 'https://mailboxplusohio.com#service-private-mailbox-rental',
            name: 'Private Mailbox Rental',
          },
        ],
      })}</script>
    </head><body>
      <header><astro-island uid="abc" component-url="/_astro/HeaderNav.oldHash.js"><a href="/" class="old-logo">Logo</a></astro-island></header>
      <main id="main-content" data-astro-cid-xyz=""><div class="mailbox-funnel"><!-- comment --><astro-island uid="123" component-url="/_astro/Widget.abc123.js"></astro-island><h1>Stop Checking Your Phone</h1></div></main>
      <footer>Old Footer</footer>
    </body></html>`;

    const updatedShellHtml = sampleHtml
      .replace('Old Shell', 'New Shell Review Count 99')
      .replace('HeaderNav.oldHash.js', 'HeaderNav.newHash.js')
      .replace('class="old-logo"', 'class="bg-white rounded-lg px-3 py-1.5 shadow-sm"')
      .replace('Old Footer', 'New Footer 2027')
      .replace('Widget.abc123.js', 'Widget.def456.js');

    assert.deepStrictEqual(
      extractRouteHeadMeta(updatedShellHtml),
      extractRouteHeadMeta(sampleHtml)
    );
    assert.deepStrictEqual(extractRouteJsonLd(updatedShellHtml), extractRouteJsonLd(sampleHtml));
    assert.deepStrictEqual(
      normalizeMailboxMainHtml(updatedShellHtml),
      normalizeMailboxMainHtml(sampleHtml)
    );

    const mutatedMainHtml = updatedShellHtml.replace('Stop Checking Your Phone', 'Mutated Heading');
    expect(normalizeMailboxMainHtml(mutatedMainHtml)).not.toBe(
      normalizeMailboxMainHtml(sampleHtml)
    );
  });

  it('fails closed when built dist route HTML is absent', () => {
    expect(() =>
      readBuiltRouteHtml('/private-mailbox-rental/', '/tmp/non-existent-mailbox-dist-dir')
    ).toThrow(/Run `npm run build` before running mailbox route parity tests/);
  });
});

function readBuiltRouteHtml(route: string, rootDir: string = distRoot): string {
  const relativeRoute = route.replace(/^\/+/, '');
  const htmlPath = path.join(rootDir, relativeRoute, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    throw new Error(
      `Fail-closed parity check: missing built HTML at ${htmlPath}. Run \`npm run build\` before running mailbox route parity tests.`
    );
  }
  return fs.readFileSync(htmlPath, 'utf-8');
}

describe('mailbox funnel routes zero-diff HTML and JSON-LD parity vs origin/main', () => {
  it.each(MAILBOX_FUNNEL_ROUTES)(
    'renders identical head metadata, JSON-LD, and normalized main HTML on %s',
    (route: MailboxRoutePath) => {
      const rawHtml = readBuiltRouteHtml(route);
      const expected = mainMailboxRoutesSnapshot.routes[route];

      assert.deepStrictEqual(extractRouteHeadMeta(rawHtml), expected.headMeta);
      assert.deepStrictEqual(extractRouteJsonLd(rawHtml), expected.jsonLd);
      assert.deepStrictEqual(normalizeMailboxMainHtml(rawHtml), expected.normalizedMainHtml);
    }
  );

  it('keeps checkout script bundled on sales pages and excluded from /thank-you/', () => {
    const thankYouHtml = readBuiltRouteHtml('/thank-you/');
    expect(thankYouHtml).not.toContain('checkout-btn');
    expect(thankYouHtml).toContain('id="what-to-bring"');

    for (const salesRoute of [
      '/private-mailbox-rental/',
      '/home-business/mailbox-rental/',
      '/mailbox-rental-concord-ohio/',
    ]) {
      const salesHtml = readBuiltRouteHtml(salesRoute);
      expect(salesHtml).toContain('checkout-btn');
      expect(salesHtml).toContain('id="pricing"');
    }
  });

  it('emits 6 business Offer items and business-accurate wedge copy on /home-business/mailbox-rental/', () => {
    const rawHtml = readBuiltRouteHtml('/home-business/mailbox-rental/');
    const jsonLd = extractRouteJsonLd(rawHtml) as Array<Record<string, unknown>>;
    const serviceNode = jsonLd.find((node) => node['@type'] === 'Service');
    expect(serviceNode?.offers).toHaveLength(6);
    expect(normalizeMailboxMainHtml(rawHtml)).not.toContain('+10 plans');
  });

  it('emits 10 Offer items, all 6 checkout buttons, and compliant copy on /mailbox-rental-concord-ohio/', () => {
    const rawHtml = readBuiltRouteHtml('/mailbox-rental-concord-ohio/');
    const jsonLd = extractRouteJsonLd(rawHtml) as Array<Record<string, unknown>>;
    const serviceNode = jsonLd.find((node) => node['@type'] === 'Service');
    expect(serviceNode?.offers).toHaveLength(10);

    for (const tierKey of MAILBOX_TIER_KEYS) {
      expect(rawHtml).toContain(`data-tier="${tierKey}"`);
    }

    const mainHtml = normalizeMailboxMainHtml(rawHtml);
    expect(mainHtml).not.toMatch(/24\/7/i);
    expect(mainHtml).not.toMatch(/7\s*AM\s*[-–—]\s*7\s*PM/i);
    expect(mainHtml).not.toMatch(/long-term discount/i);
  });
});
