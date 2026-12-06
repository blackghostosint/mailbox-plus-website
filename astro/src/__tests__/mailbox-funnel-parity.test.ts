// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import facts from '../../../content/facts.json';
import { TIER_CONFIG } from '../../../netlify/functions/lib/fallbacks';
import {
  BUSINESS_MAILBOX_TIERS,
  BUSINESS_PRICING_NOTE_HTML,
  CONSUMER_MAILBOX_TIERS,
  CONSUMER_PRICING_NOTE_HTML,
  MAILBOX_KEY_DEPOSIT_OFFER,
  MAILBOX_USAGE_FEE_OFFERS,
  buildBusinessMailboxOffers,
  buildConsumerMailboxOffers,
} from '../config/mailbox-pricing';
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

function normalizeMailboxHtml(rawHtml: string): string {
  const win = new Window();
  win.document.write(rawHtml);
  const doc = win.document;

  const commentWalker = doc.createTreeWalker(doc, SHOW_COMMENT_NODE_FILTER);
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

  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const attrValue = attr.value ?? '';
      if (attr.name.startsWith('data-astro-cid-')) {
        el.removeAttribute(attr.name);
      } else if (attr.name === 'uid') {
        el.setAttribute('uid', '[uid]');
      } else if (attr.name === 'data-astro-transition-persist') {
        el.setAttribute('data-astro-transition-persist', '[persist]');
      } else if (attr.name === 'href' || attr.name === 'src') {
        if (attrValue.startsWith('/_astro/') && attrValue.endsWith('.css')) {
          el.setAttribute(attr.name, '/_astro/[asset].css');
        } else if (attrValue.startsWith('/_astro/') && attrValue.endsWith('.js')) {
          el.setAttribute(attr.name, '/_astro/[asset].js');
        }
      }
    }
  }

  const textWalker = doc.createTreeWalker(doc, SHOW_TEXT_NODE_FILTER);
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

  const serialized = doc.documentElement.outerHTML;
  win.close();
  return serialized;
}

function extractRouteJsonLd(rawHtml: string): unknown[] {
  const win = new Window();
  win.document.write(rawHtml);
  const scripts = Array.from(win.document.querySelectorAll('script[type="application/ld+json"]'));
  const parsed: unknown[] = scripts.map((el) => JSON.parse(el.textContent || '{}'));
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
      expect(backendTier).toBeDefined();
      expect(tier.lookupKey).toBe(backendTier.lookupKey);
      expect(tier.name).toBe(backendTier.name);
      expect(tier.monthlyPrice).toBe(backendTier.monthlyPrice);
    }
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
});

describe.skipIf(!fs.existsSync(distRoot))(
  'mailbox funnel routes zero-diff HTML and JSON-LD parity vs origin/main',
  () => {
    it.each(MAILBOX_FUNNEL_ROUTES)(
      'renders identical JSON-LD and normalized HTML on %s',
      (route: MailboxRoutePath) => {
        const htmlPath = path.join(distRoot, route.slice(1), 'index.html');
        expect(fs.existsSync(htmlPath)).toBe(true);

        const rawHtml = fs.readFileSync(htmlPath, 'utf-8');
        const expected = mainMailboxRoutesSnapshot.routes[route];

        assert.deepStrictEqual(extractRouteJsonLd(rawHtml), expected.jsonLd);
        assert.deepStrictEqual(normalizeMailboxHtml(rawHtml), expected.normalizedHtml);
      }
    );

    it('keeps checkout script bundled on sales pages and excluded from /thank-you/', () => {
      const thankYouHtml = fs.readFileSync(path.join(distRoot, 'thank-you/index.html'), 'utf-8');
      expect(thankYouHtml).not.toContain('checkout-btn');
      expect(thankYouHtml).toContain('id="what-to-bring"');

      for (const salesRoute of ['private-mailbox-rental', 'home-business/mailbox-rental']) {
        const salesHtml = fs.readFileSync(path.join(distRoot, salesRoute, 'index.html'), 'utf-8');
        expect(salesHtml).toContain('checkout-btn');
        expect(salesHtml).toContain('id="pricing"');
      }
    });
  }
);
