#!/usr/bin/env tsx
/**
 * Deterministically generates the full `public/llms.txt` and `public/llms-full.txt`
 * AI documentation feeds from canonical repository data:
 *   - `content/facts.json` (store identity, hours, contact details, approved pricing & policies)
 *   - `shared/mailboxTiers.ts` (personal & business private mailbox tiers and fees)
 *   - `astro/src/config/services.ts` (all indexable service catalog entries)
 *   - `content/articles/` (published articles; `LEGACY_ARTICLE_BACKLOG` and `LLM_FEED_EXCLUDED_ARTICLES` excluded from both feeds)
 *
 * Run automatically during `npm run prebuild` so public feeds cannot drift from canonical data.
 * Also runnable manually:
 *   npx tsx scripts/generate-llms-articles.ts [--write | --check]
 * Without --write or --check it performs a dry run.
 */
import fs from 'fs';
import path from 'path';
import { loadArticles } from './lib/article-utils.ts';
import { toISODateString } from '../astro/src/utils/dateUtils.ts';
import { toCanonicalUrlPath } from '../astro/src/utils/url-normalization.ts';
import { getWorkspaceRoot, atomicWriteFileSync } from './lib/workspace-paths.ts';
import { isMainModule, parseScriptArgs } from './lib/cli-utils.ts';
import {
  CONSUMER_MAILBOX_TIER_DEFS,
  BUSINESS_MAILBOX_TIER_DEFS,
  MAILBOX_FEES,
  type MailboxTierDefinition,
} from '../shared/mailboxTiers.ts';
import { services as canonicalServices } from '../astro/src/config/services.ts';
import type { Service, ServiceCategory } from '../astro/src/types/services.ts';
import { LEGACY_ARTICLE_BACKLOG } from './verify/check-source-of-truth.mjs';

const ROOT = getWorkspaceRoot();
const CONTENT_DIR = path.join(ROOT, 'content', 'articles');
const LLMS_PATH = path.join(ROOT, 'public', 'llms.txt');
const LLMS_FULL_PATH = path.join(ROOT, 'public', 'llms-full.txt');

export const BASE = 'https://mailboxplusohio.com';

export interface FactsJson {
  legal_name: string;
  founding_year: number;
  official_opening: string;
  address: {
    street: string;
    city: string;
    state: string;
    zip: string;
    plaza: string;
    neighbor: string;
    highways: string[];
  };
  phone: string;
  phone_alt: string;
  email: string;
  hours: {
    monday_friday: string;
    saturday: string;
    sunday_closed: boolean;
  };
  pmb_pricing: {
    personal: Record<string, string>;
    business: Record<string, string>;
    overage_per_package: string;
    non_holder_receiving_per_package: string;
    oversized_flat: string;
    long_hold_after_5_days_per_day: string;
    key_deposit_refundable: string;
  };
  notary_fee_cap_ohio: string;
  shredding_price_per_pound: string;
  label_printing_flat: string;
  reseal_price: string;
}

export interface ArticleItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  pubDate: string | null;
  lastModified: string | null;
  content: string;
  relPath?: string;
}

const SERVICE_CATEGORY_ORDER: readonly ServiceCategory[] = [
  'core',
  'pack-ship',
  'copy-print',
  'mailbox-rentals',
  'document-services',
  'additional-services',
  'notary-services',
  'specialty',
  'micro-problem',
];

const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  core: 'Core Services',
  'pack-ship': 'Pack & Ship Services',
  'copy-print': 'Copy & Print Services',
  'mailbox-rentals': 'Mailbox Rentals',
  'document-services': 'Document Services',
  'additional-services': 'Returns & Additional Services',
  'notary-services': 'Notary Services',
  specialty: 'Specialty Services',
  'micro-problem': 'Shipping Guides & How-Tos',
};

const COMPETITOR_ALTERNATIVE_SLUG_PATTERN = /-alternative(?:-|$)/i;

const SERVICE_TITLE_OVERRIDES: Readonly<Record<string, string>> = {
  '/ship-with-guaranteed-proof-and-tracking-concord-township/': 'Ship with Proof & Tracking',
};

const SERVICE_DESCRIPTION_OVERRIDES: Readonly<Record<string, string>> = {
  '/pack-ship/':
    'Compare UPS, FedEx, USPS, and DHL side by side in Concord Township. Custom packing for fragile items and pre-labeled drop-offs for all four carriers at one counter.',
  '/pack-ship/dhl-express/':
    'DHL Express Service Point in Concord Township. Pre-labeled DHL drop-offs accepted (no in-store international shipment processing).',
  '/pack-ship/fedex-shipping/':
    'Authorized FedEx ShipCenter in Concord Township. Domestic Express, Ground, and Home Delivery shipping, plus pre-labeled drop-offs (including pre-labeled international drop-offs; no in-store international shipment processing).',
  '/pack-ship/ups-authorized-shipper-outlet/':
    'UPS Authorized Shipping Outlet in Concord Township. Domestic Ground and Air shipping, plus pre-labeled drop-offs (including pre-labeled international drop-offs; no in-store international shipment processing).',
  '/home-business/document-scanning/':
    'In-store document scanning in Concord Township — virtually any format or volume offered in store.',
  '/home-business/fax-services/':
    'Digital fax send and receive in Concord Township, OH 44077 — digital-only service with no customer-operated physical fax machine and no printed confirmation slip.',
  '/domestic-package-shipping-company-concord-ohio/':
    'Domestic package shipping in Concord Township (44077). UPS, FedEx, USPS, and DHL shipping and professional packing. Call (440) 709-1946.',
  '/pack-and-ship-concord-ohio/':
    'Pack and ship in Concord Township (44077). Full-service packing and shipping with UPS, FedEx, DHL, and USPS. Call (440) 709-1946.',
  '/pack-and-ship-services-concord-township/':
    'Shipping, mailing, and pack & ship services in Concord Township (44077). UPS, FedEx, USPS, DHL, mailbox rentals, notary, and printing. Call (440) 709-1946.',
  '/shipping-center-concord-township/':
    'Full-service shipping store in Concord Township (44077). UPS, FedEx, USPS, and DHL shipping, packing, printing, and mailbox rentals. Open Mon–Sat. Call (440) 709-1946.',
  '/pack-ship/professional-packing/':
    'Professional packing services in Concord Township. We pack fragile, valuable, and odd-shaped items with carrier-compliant materials.',
  '/pack-ship/artwork-shipping/':
    'Custom packing and domestic shipping for paintings, framed artwork, and fragile items in Concord Township.',
  '/pack-ship/bicycle-shipping/':
    'Custom box making, full-service packing, and domestic shipping for oversized and odd-shaped items in Concord Township via UPS, FedEx, USPS, and DHL.',
  '/pack-ship/golf-club-shipping/':
    'Custom box making, full-service packing, and domestic shipping for oversized and odd-shaped items in Concord Township via UPS, FedEx, USPS, and DHL.',
  '/pack-ship/package-drop-offs/':
    'Pre-labeled package drop-offs in Concord Township (44077) for UPS, FedEx, USPS, and DHL at one counter. Open Mon–Sat.',
  '/pack-ship/package-receiving/':
    'Package receiving in Concord Township for mailbox holders and walk-in non-holders ($10.00/package non-holder fee). We accept deliveries from UPS, FedEx, USPS, and DHL and sign for deliveries if required.',
  '/pack-ship/postage-stamps/':
    'USPS mailing and domestic shipping services in Concord Township, OH, plus UPS, FedEx, and DHL shipping and pre-labeled drop-offs at one counter.',
  '/pack-ship/usps-services/':
    'USPS mailing, Certified Mail (PS Form 3800), and domestic shipping in Concord Township, plus UPS, FedEx, and DHL shipping and pre-labeled drop-offs at one counter.',
  '/copy-print/':
    'Copy & Print services in Concord Township — in-house B&W and color copies, document printing (8.5×11, LEGAL, 11×17), laminating, graphic design, and ordered print products (business cards, flyers, brochures, postcards, posters, and banners). Real people, no self-serve kiosks.',
  '/copy-print/document-printing/':
    'In-house B&W and color document printing in Concord Township from USB, email, or cloud in 8.5×11, LEGAL, and 11×17 sizes.',
  '/mail-forwarding-concord-township/':
    'Mail forwarding from Concord Township, Ohio for private mailbox holders via USPS, UPS, FedEx, and DHL.',
  '/happy-returns/':
    'Official Happy Returns Bar in Concord Township (#1 locator for 44077). Bring your QR code — scan, bag, and receipt with no box or label needed.',
  '/chewy-prescription-mail-in/':
    'Domestic FedEx shipping and pre-labeled drop-offs in Concord Township for mailing pet prescriptions to Chewy Pharmacy.',
  '/drop-off-a-prepaid-label-from-your-phone/':
    'Show us your QR code or email your prepaid PDF label ($2.00 flat label printing) — we print, attach, and drop it off for you.',
  '/print-amazon-return-label/':
    'Have a prepaid PDF Amazon return label? Email it to help@mailboxplusohio.com or show us your phone for $2.00 flat label printing. No Amazon QR codes accepted.',
  '/print-return-label-without-printer/':
    'No printer at home? Email your prepaid PDF shipping label to help@mailboxplusohio.com or bring it on your phone for $2.00 flat label printing.',
  '/guide/common-hazardous-items/':
    'Carrier reference overview of regulated everyday items that carriers restrict for shipping. Check published UPS, FedEx, USPS, and DHL rules directly before shipping.',
  '/guide/prohibited-restricted-items/':
    'Carrier reference overview of items that UPS, FedEx, USPS, and DHL prohibit or restrict. Check published carrier rules directly before shipping.',
  '/guide/shipping-ammunition/':
    'Carrier reference overview of published UPS, FedEx, and USPS restrictions on shipping ammunition. Check published carrier regulations directly before shipping.',
  '/guide/shipping-batteries/':
    'Carrier reference overview of published UPS, FedEx, and USPS rules for shipping batteries. Check published carrier regulations directly before shipping.',
  '/ship-an-odd-shaped-or-oversized-item-in-concord-township-guitars-lamps-sports-equipment/':
    'Custom box making, full-service packing, and domestic shipping for oversized and odd-shaped items in Concord Township via UPS, FedEx, USPS, and DHL.',
  '/ship-with-guaranteed-proof-and-tracking-concord-township/':
    'Domestic shipping and pre-labeled drop-offs in Concord Township with UPS, FedEx, USPS, and DHL — compare live carrier rates side by side at one counter.',
};

const CORE_STATIC_PAGES: ReadonlyArray<{ title: string; path: string; description: string }> = [
  {
    title: 'Services Index',
    path: '/services/',
    description:
      'Complete directory of pack-and-ship, copy-and-print, mailbox rental, notary, and document services.',
  },
  {
    title: 'Private Mailbox Rental',
    path: '/private-mailbox-rental/',
    description:
      'Personal private mailbox rentals from $15/mo (Mail Only) or $25/mo (+10 Packages), month-to-month with no term commitment.',
  },
  {
    title: 'Contact Us (Location & Hours)',
    path: '/contact-us/',
    description: 'Store address, map, daily hours, phone number, and email contact.',
  },
  {
    title: 'About Us',
    path: '/about-us/',
    description: 'Independent local ownership and community mission in Concord Township, Ohio.',
  },
  {
    title: 'Carrier Pickup Hours',
    path: '/pickup-hours/',
    description: 'Daily pickup schedule and cut-off times for UPS, FedEx, USPS, and DHL.',
  },
  {
    title: 'Shipping Partners',
    path: '/shipping-partners/',
    description: 'Overview of authorized shipping and drop-off carrier relationships.',
  },
  {
    title: 'Ask Mailbox Plus (FAQ)',
    path: '/ask-mailbox-plus/',
    description: 'Frequently asked questions about store services, pricing, and policies.',
  },
];

export function fmtDate(iso: string | null | undefined): string {
  return toISODateString(iso, 'unknown');
}

export function toAbsoluteSiteUrl(routePath: string): string {
  return `${BASE}${toCanonicalUrlPath(routePath)}`;
}

export function selectPlainText(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate.includes('<') || candidate.includes('>')) continue;
    const normalized = candidate.replace(/\s+/g, ' ').trim();
    if (normalized) return normalized;
  }
  return '';
}

export function isIndexableService(service: Pick<Service, 'indexable' | 'robots'>): boolean {
  if (service.indexable === false) return false;
  if (service.robots && /\bnoindex\b/i.test(service.robots)) return false;
  return true;
}

/**
 * Additional published articles excluded from both LLM feeds (`public/llms.txt` and
 * `public/llms-full.txt`) without modifying `content/articles/` or protected `scripts/verify/`
 * paths. Excluded pages remain live on the website.
 */
export const LLM_FEED_EXCLUDED_ARTICLES: readonly string[] = [
  // SOT §2 line 46 approves only accepting a Certified Mail letter and stamping PS Form 3800
  // (no Return Receipt / PS Form 3811 entry, line 53 forbids USPS forms work, and article cites
  // carrier prices absent from SOT). Excluded from AI feeds pending owner article update/ruling.
  'content/articles/pack-ship/certified-mail-return-receipt-vs-carrier-signature.md',
  // Sibling Certified Mail article claiming "we fill out these forms every week" and selling
  // Return Receipt green cards (SOT §2 lines 46 & 53). Excluded until SOT/article is amended.
  'content/articles/document-services/how-to-send-certified-mail.md',
  // Included articles discussing USPS Return Receipt pricing/options absent from SOT §2 line 46.
  'content/articles/pack-ship/shipping-mailing-service-explained.md',
  'content/articles/document-services/usps-certified-mail-vs-courier-services.md',
  // Claims notary fee "cannot be calculated per signature", contradicting SOT §5 line 140
  // ("$5.00 per signature/notarization") and the feed preamble. Excluded until owner edits article.
  'content/articles/notary/where-to-get-documents-notarized-walk-in.md',
  // Porch-pirate / porch-theft framing absent from SOT §4 (and removed from preamble/catalog).
  // Note: what-is-a-private-mailbox-pmb.md also references Forever stamps.
  'content/articles/mailbox-rentals/mailbox-rental-cost-comparison.md',
  'content/articles/mailbox-rentals/pmb-vs-po-box-comparison.md',
  'content/articles/mailbox-rentals/porch-piracy-prevention-package-receiving-guide.md',
  'content/articles/mailbox-rentals/what-is-a-private-mailbox-pmb.md',
  'content/articles/pack-ship/ups-schedule-pickup-guide.md',
  'content/articles/pack-ship/usps-delivery-instructions-explained.md',
  // Forever stamp rates / postage pricing absent from SOT §2 (and removed from preamble/catalog).
  'content/articles/pack-ship/envelope-sizes-usps-chart.md',
  'content/articles/pack-ship/forever-stamp-rates-and-postage-weight-guide.md',
  'content/articles/pack-ship/how-to-mail-a-letter.md',
];

export function getLegacyBacklogPaths(): Set<string> {
  const paths = new Set<string>();
  for (const entry of LEGACY_ARTICLE_BACKLOG) {
    const filePath = String(entry).split('#')[0]?.replace(/\\/g, '/');
    if (filePath) paths.add(filePath);
  }
  return paths;
}

export function getExcludedArticlePaths(): Set<string> {
  const paths = getLegacyBacklogPaths();
  for (const relPath of LLM_FEED_EXCLUDED_ARTICLES) {
    paths.add(relPath.replace(/\\/g, '/'));
  }
  return paths;
}

export function loadCanonicalFacts(rootDir: string = ROOT): FactsJson {
  const factsPath = path.join(rootDir, 'content', 'facts.json');
  return JSON.parse(fs.readFileSync(factsPath, 'utf8')) as FactsJson;
}

export function getLLMArticles(
  contentDir: string = CONTENT_DIR,
  rootDir: string = ROOT
): ArticleItem[] {
  const loaded = loadArticles(contentDir, { filterPublished: true, rootDir });
  return loaded.map((art) => ({
    slug: art.frontmatter.slug,
    title: art.frontmatter.title || art.frontmatter.slug,
    description: (art.frontmatter.description || '').replace(/\s+/g, ' ').trim(),
    category: art.frontmatter.category || 'general',
    pubDate: art.frontmatter.pubDate || null,
    lastModified: art.frontmatter.lastModified || null,
    content: art.content,
    relPath: art.relPath.replace(/\\/g, '/'),
  }));
}

function getServiceCatalogDescription(service: Service, canonicalPath: string): string {
  if (COMPETITOR_ALTERNATIVE_SLUG_PATTERN.test(canonicalPath)) {
    const cityLabel = selectPlainText(service.city);
    const areaClause =
      cityLabel && cityLabel.toLowerCase() !== 'concord township'
        ? ` serving ${cityLabel}, OH from Concord Township`
        : ' in Concord Township, OH';
    return `Independent local pack-and-ship center${areaClause} offering UPS, FedEx, USPS, and DHL shipping, packing, printing, private mailbox rentals, and walk-in notary.`;
  }
  return selectPlainText(SERVICE_DESCRIPTION_OVERRIDES[canonicalPath], service.metaDescription);
}

export function renderServicesCatalog(serviceList: readonly Service[]): string {
  const indexable = serviceList.filter((s) => isIndexableService(s));
  const byCat = new Map<ServiceCategory, Service[]>();

  for (const s of indexable) {
    if (!byCat.has(s.category)) byCat.set(s.category, []);
    byCat.get(s.category)!.push(s);
  }

  const lines: string[] = ['## Services', ''];

  const orderedCategories = [
    ...SERVICE_CATEGORY_ORDER.filter((cat) => byCat.has(cat)),
    ...[...byCat.keys()]
      .filter((cat) => !SERVICE_CATEGORY_ORDER.includes(cat))
      .sort((a, b) => a.localeCompare(b)),
  ];

  for (const cat of orderedCategories) {
    const label = SERVICE_CATEGORY_LABELS[cat] || cat;
    lines.push(`### ${label}`);
    lines.push('');

    const seenUrls = new Set<string>();
    const sorted = [...byCat.get(cat)!].sort((a, b) =>
      toCanonicalUrlPath(a.slug).localeCompare(toCanonicalUrlPath(b.slug))
    );

    for (const s of sorted) {
      const canonicalPath = toCanonicalUrlPath(s.slug);
      const url = toAbsoluteSiteUrl(canonicalPath);
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);

      const title = selectPlainText(
        SERVICE_TITLE_OVERRIDES[canonicalPath],
        s.serviceName,
        s.pageTitle,
        canonicalPath
      );
      const desc = getServiceCatalogDescription(s, canonicalPath);
      lines.push(`- [${title}](${url})${desc ? `: ${desc}` : ''}`);
    }
    lines.push('');
  }

  return (
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

export function articleSection(
  articles: ArticleItem[],
  excludedRelPaths: Set<string> = getExcludedArticlePaths()
): string {
  const eligible = articles.filter((a) => {
    if (!a.relPath) return true;
    return !excludedRelPaths.has(a.relPath.replace(/\\/g, '/'));
  });
  const byCat = new Map<string, ArticleItem[]>();
  for (const a of eligible) {
    if (!byCat.has(a.category)) byCat.set(a.category, []);
    byCat.get(a.category)!.push(a);
  }
  const lines: string[] = ['## Articles', ''];
  const cats = [...byCat.keys()].sort();
  for (const cat of cats) {
    lines.push(`### ${cat}`);
    lines.push('');
    for (const a of byCat.get(cat)!.sort((x, y) => x.slug.localeCompare(y.slug))) {
      lines.push(`- [${a.title}](${toAbsoluteSiteUrl(`/articles/${a.slug}/`)})`);
      lines.push(
        `  Published ${fmtDate(a.pubDate)}${a.lastModified ? `, updated ${fmtDate(a.lastModified)}` : ''}.`
      );
    }
    lines.push('');
  }
  return (
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

export function fullSection(
  articles: ArticleItem[],
  excludedRelPaths: Set<string> = getExcludedArticlePaths()
): string {
  const lines: string[] = ['## Articles (Full Text)', ''];
  const eligible = articles.filter((a) => {
    if (!a.relPath) return true;
    return !excludedRelPaths.has(a.relPath.replace(/\\/g, '/'));
  });
  const sorted = [...eligible].sort((a, b) => a.slug.localeCompare(b.slug));
  for (const a of sorted) {
    lines.push(`### ${a.title}`);
    lines.push('');
    lines.push(`URL: ${toAbsoluteSiteUrl(`/articles/${a.slug}/`)}`);
    lines.push(`Category: ${a.category}`);
    lines.push(
      `Published: ${fmtDate(a.pubDate)}${a.lastModified ? ` | Updated: ${fmtDate(a.lastModified)}` : ''}`
    );
    lines.push('');
    lines.push(a.content.trim());
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  return (
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

function formatTierAgreementSummary(tier: MailboxTierDefinition): string {
  if (tier.tierKey === 'business_small') {
    return `${tier.agreementSummary}, Digital Business Card page + 250 business cards (first run)`;
  }
  if (tier.tierKey === 'business_large') {
    return tier.agreementSummary.replace(
      '1 forwarding batch/mo',
      '1 mail-forwarding batch/mo (shipping at cost)'
    );
  }
  return tier.agreementSummary;
}

function formatTierBullet(tier: MailboxTierDefinition): string {
  return `- **${tier.name}** — $${tier.monthlyPrice}/mo: ${tier.packageInclusionSummary} (${formatTierAgreementSummary(tier)}).`;
}

function formatTierTableRow(tier: MailboxTierDefinition): string {
  const prefix = tier.segment === 'business' ? 'Business Mailbox' : 'Personal Mailbox';
  const extraDetail =
    tier.tierKey === 'business_small'
      ? ' Includes Digital Business Card page + 250 business cards (first run).'
      : tier.tierKey === 'business_large'
        ? ' Includes 1 mail-forwarding batch/mo (shipping at cost).'
        : '';
  return `| **${prefix}: ${tier.name}** | $${tier.monthlyPrice}/mo | Month-to-month, no term commitment, cancel anytime. ${tier.packageInclusionSummary}.${extraDetail} |`;
}

export function renderLlmsTxt(params: {
  facts: FactsJson;
  services: readonly Service[];
  articles: ArticleItem[];
  excludedRelPaths?: Set<string>;
}): string {
  const { facts, services, articles, excludedRelPaths } = params;
  const fullAddress = `${facts.address.street}, ${facts.address.city}, ${facts.address.state} ${facts.address.zip}`;
  const sundayHours = facts.hours.sunday_closed ? 'Closed' : 'Open';
  const highways =
    facts.address.highways.length >= 2
      ? `SR-${facts.address.highways[0]} and I-${facts.address.highways[1]}`
      : facts.address.highways.join(', ');

  const lines: string[] = [
    '# Mailbox Plus - Concord Township Pack & Ship',
    '',
    `> Independent local pack-and-ship center, private mailbox provider, copy-and-print counter, and walk-in notary in ${facts.address.city}, ${facts.address.state}.`,
    '',
    `Mailbox Plus (${facts.legal_name}) is a locally owned, independent pack-and-ship store at ${fullAddress} in ${facts.address.plaza}, next to ${facts.address.neighbor}, just off Crile Road, minutes from ${highways}. We pull live rates from all four carriers — UPS, FedEx, USPS, and DHL — side by side. Pre-labeled international drop-offs are accepted (no in-store international shipment processing).`,
    '',
    '## Store Info & Key Pages',
    '',
    `- **Address:** ${fullAddress} (${facts.address.plaza}, next to ${facts.address.neighbor})`,
    `- **Phone:** ${facts.phone} | **Email:** ${facts.email} | **Website:** ${toAbsoluteSiteUrl('/')}`,
    `- **Hours:** Mon–Fri ${facts.hours.monday_friday} | Sat ${facts.hours.saturday} | Sun ${sundayHours}`,
    `- **Full Knowledge Feed:** [${toAbsoluteSiteUrl('/llms-full.txt').replace(/\/$/, '')}](${BASE}/llms-full.txt)`,
    '',
    ...CORE_STATIC_PAGES.map(
      (page) => `- [${page.title}](${toAbsoluteSiteUrl(page.path)}): ${page.description}`
    ),
    '',
    renderServicesCatalog(services).trimEnd(),
    '',
    articleSection(articles, excludedRelPaths).trimEnd(),
  ];

  return (
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

export function renderLlmsFullTxt(params: {
  facts: FactsJson;
  articles: ArticleItem[];
  excludedRelPaths?: Set<string>;
}): string {
  const { facts, articles, excludedRelPaths } = params;
  const fullAddress = `${facts.address.street}, ${facts.address.city}, ${facts.address.state} ${facts.address.zip}`;
  const sundayHours = facts.hours.sunday_closed ? 'Closed' : 'Open';
  const highways =
    facts.address.highways.length >= 2
      ? `SR-${facts.address.highways[0]} and I-${facts.address.highways[1]}`
      : facts.address.highways.join(', ');

  const personalTierBullets = CONSUMER_MAILBOX_TIER_DEFS.map(formatTierBullet);
  const businessTierBullets = BUSINESS_MAILBOX_TIER_DEFS.map(formatTierBullet);
  const pricingTableRows = [
    ...CONSUMER_MAILBOX_TIER_DEFS.map(formatTierTableRow),
    ...BUSINESS_MAILBOX_TIER_DEFS.map(formatTierTableRow),
    `| **Mailbox Key Deposit** | ${facts.pmb_pricing.key_deposit_refundable} | Refundable when you cancel and return the key. |`,
    `| **PMB Package Overage** | ${facts.pmb_pricing.overage_per_package} / package | ${MAILBOX_FEES.overage.agreementDetail}. |`,
    `| **PMB Oversized Package Fee** | ${facts.pmb_pricing.oversized_flat} flat | ${MAILBOX_FEES.oversized.agreementDetail}. |`,
    `| **PMB Long-Hold Storage** | ${facts.pmb_pricing.long_hold_after_5_days_per_day} / package / day | ${MAILBOX_FEES.storage.agreementDetail}. |`,
    `| **Walk-In Package Receiving (Non-Holders)** | ${facts.pmb_pricing.non_holder_receiving_per_package} / package | One-time counter receiving for non-mailbox holders. |`,
    `| **Notary Public Service** | ${facts.notary_fee_cap_ohio} / signature | Ohio statutory fee cap. Walk-in during all open hours, no appointment required. |`,
    `| **Label Printing (Prepaid PDF)** | ${facts.label_printing_flat} flat | Email your PDF label to ${facts.email} or bring it to the counter. |`,
    `| **Package Re-Seal / Tape-Check** | ${facts.reseal_price} | Counter tape-check and box re-sealing service. |`,
    `| **Secure Document Shredding** | ${facts.shredding_price_per_pound} / lb | Drop-off on-site shredding, no minimum, staples OK, Certificate of Destruction provided. |`,
  ];

  const lines: string[] = [
    '# Mailbox Plus - Concord Township Pack & Ship (Full Guide)',
    '',
    `> Independent local pack-and-ship center, private mailbox provider, copy-and-print counter, and walk-in notary in ${facts.address.city}, ${facts.address.state}.`,
    '',
    `Mailbox Plus (${facts.legal_name}) is a locally owned, independent pack-and-ship store in ${facts.address.city}, ${facts.address.state} — not a franchise and not owned by any carrier. We pull live rates from all four carriers — UPS, FedEx, USPS, and DHL — side by side. We are package experts, not your attorneys, and we cannot give legal advice.`,
    '',
    'This document is generated deterministically from canonical store data for use by AI agents and assistants.',
    '',
    '---',
    '',
    '## 1. Business & Contact Info',
    '',
    '- **Brand Name:** Mailbox Plus',
    `- **Legal Business Name:** ${facts.legal_name}`,
    "- **Tagline:** Shipping shouldn't cost you an hour.",
    `- **Location:** ${fullAddress} (${facts.address.plaza}, next to ${facts.address.neighbor}, just off Crile Road, minutes from ${highways})`,
    `- **Phone:** ${facts.phone}`,
    `- **Email:** ${facts.email}`,
    '- **Operating Hours (Regular Store Hours Only):**',
    `  - Monday – Friday: ${facts.hours.monday_friday}`,
    `  - Saturday: ${facts.hours.saturday}`,
    `  - Sunday: ${sundayHours}`,
    `- **Founded:** ${facts.founding_year} | **Official Opening:** ${facts.official_opening}`,
    `- **Primary Website:** ${toAbsoluteSiteUrl('/')}`,
    '- **Areas Served:** Concord Township, Chardon, Eastlake, Fairport Harbor, Geneva, Kirtland, Madison, Mentor, Painesville, Perry, Willoughby, Willoughby Hills, and surrounding Lake County and Geauga County communities in Northeast Ohio.',
    '',
    '---',
    '',
    '## 2. Shipping, Packing & Carrier Capabilities',
    '',
    '- **All Four Major Carriers:** Authorized shipping center and drop-off outlet for UPS, FedEx, USPS, and DHL.',
    '- **Side-by-Side Live Rates:** We pull live rates from all four carriers — UPS, FedEx, USPS, and DHL — side by side.',
    '- **Pre-Labeled Drop-Offs:** Accepts pre-labeled drop-off packages for UPS, FedEx, USPS, and DHL.',
    '- **International Shipments Policy:** Pre-labeled international drop-offs are accepted. There is NO in-store international shipment processing and we do not fill out international customs forms in-store.',
    '- **Custom Packing & Box Making:** Boxes for sale in many sizes, custom box making built in-house, and full-service professional packing for fragile, heavy, or odd-shaped items.',
    `- **Label Printing:** ${facts.label_printing_flat} flat — email your PDF label to ${facts.email} or bring it to the counter.`,
    `- **Re-Seal / Tape-Check Service:** ${facts.reseal_price}.`,
    '- **Shipping Insurance / Declared-Value Coverage:** Third-party shipping insurance through Marsh up to $50,000 per package when packing meets policy standards.',
    '- **Certified Mail:** Can accept a Certified Mail letter and stamp PS Form 3800.',
    '- **Alcohol Policy:** Cannot ship consumer alcohol outbound. Inbound alcohol shipments are accepted, and staff signs if required.',
    '- **Visit Speed:** Most visits are done in under ten minutes.',
    '',
    '---',
    '',
    '## 3. Returns & Drop-Off Rules',
    '',
    '- **QR-Code Boxless Returns (3 Programs Accepted):**',
    '  1. **Happy Returns Bar** — official location (#1 locator for 44077; scan QR, bag, receipt — no box or label needed).',
    '  2. **FedEx Easy Returns** — QR-code returns accepted (no box or label needed).',
    '  3. **USPS Label Broker** — QR-code label printing supported.',
    '- **Amazon Returns:** Accepted ONLY with a pre-printed carrier shipping label already on the package. NO Amazon QR codes are accepted. Mailbox Plus is not an official Amazon Hub or return desk.',
    '- **Other Accepted Drop-Off Partners:** Nuuly returns, SpeedX drop-offs, Vinted drop-offs (via SpeedX, FedEx, or USPS), and pre-labeled returns via UPS, FedEx, USPS, and DHL.',
    '- **Carrier Equipment Returns:** Mailbox Plus does NOT accept AT&T, Verizon, Spectrum, Cox, or Xfinity carrier equipment returns.',
    '',
    '---',
    '',
    '## 4. Private Mailbox Rentals (PMB) & Pricing Rules',
    '',
    '- **Terms:** Month-to-month, no term commitment, cancel anytime.',
    '- **Access:** Available during regular store hours only (no 24/7 access).',
    `- **Address Formatting:** Real street address formatted with \`#\` or \`PMB\` (for example, \`${facts.address.street}, PMB ###, ${facts.address.city}, ${facts.address.state} ${facts.address.zip}\`).`,
    '- **Setup Requirement:** Mandatory one-time in-person USPS Form 1583 with two valid forms of ID (primary photo ID + secondary proof of current address).',
    '- **Notifications & Signing:** Free 4-hour text + email notifications and signature acceptance ("we sign for your deliveries if required") apply to package-receiving ($25/mo+) and Business tiers only. Mail-Only tiers are mail only (no package receiving, no signing, no notifications).',
    '- **Virtual Mail & Forwarding:** Third-party virtual mail supported via Anytime Mail, iPostal1, and PostScan; mail forwarding is offered.',
    '',
    '### Personal Mailbox Tiers (Month-to-Month)',
    '',
    ...personalTierBullets,
    '',
    '### Business Mailbox Tiers (Month-to-Month)',
    '',
    ...businessTierBullets,
    '',
    '---',
    '',
    '## 5. Notary, Copy & Print, Digital Fax, Shredding & Fingerprinting',
    '',
    `- **Notary Public:** Walk-in notary on duty during all open store hours, no appointment required. ${facts.notary_fee_cap_ohio} per signature/notarization (Ohio statutory cap).`,
    '- **Copies & Document Printing (In-House):** B&W and color copies and document printing from USB, email, or cloud in sizes 8.5×11, LEGAL, and 11×17.',
    '- **Laminating (In-House):** Up to 8.5×11 (letter size).',
    '- **Graphic Design (In-House):** Logos, layouts, and marketing design.',
    '- **Outsourced Print Products (Ordered, Not Printed On-Site):** Business cards, flyers & brochures, postcards, posters, banners, and custom prints are ordered through a third-party printer.',
    '- **Every Door Direct Mail (EDDM):** Design, processing, mailing, and route zones.',
    '- **Digital Fax:** Digital fax send and receive only (no customer-operated physical fax machine and no printed confirmation slip).',
    `- **Secure Document Shredding:** Drop-off only, on-site shredding at ${facts.shredding_price_per_pound}/lb, no minimum, staples OK, with a Certificate of Destruction provided.`,
    '- **Document Scanning:** Physical-to-digital scanning offered in store.',
    '- **Digital Fingerprinting:** Live Scan (Ohio BCI/FBI background checks) via fastfingerprints.com.',
    '- **Not Offered In Store:** Passport photos are not offered in store, and a rewards program is not live.',
    '',
    '---',
    '',
    '## 6. Approved Pricing Summary',
    '',
    '| Service | Price | Details |',
    '| --- | --- | --- |',
    ...pricingTableRows,
    '',
    '---',
    '',
    fullSection(articles, excludedRelPaths).trimEnd(),
  ];

  return (
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

export function printDiffSummary(filename: string, existing: string, expected: string): void {
  const existingLines = existing.split('\n');
  const expectedLines = expected.split('\n');

  console.error(`\n--- Diff Summary for ${filename} ---`);
  console.error(`  On-disk line count:  ${existingLines.length}`);
  console.error(`  Expected line count: ${expectedLines.length}`);

  let diffCount = 0;
  const maxDiffs = 10;
  const maxLines = Math.max(existingLines.length, expectedLines.length);

  for (let i = 0; i < maxLines; i++) {
    const actualLine = existingLines[i];
    const expectedLine = expectedLines[i];
    if (actualLine !== expectedLine) {
      diffCount++;
      if (diffCount <= maxDiffs) {
        console.error(`  Difference at line ${i + 1}:`);
        console.error(
          `    - Disk:     ${actualLine !== undefined ? JSON.stringify(actualLine) : '<EOF>'}`
        );
        console.error(
          `    + Expected: ${expectedLine !== undefined ? JSON.stringify(expectedLine) : '<EOF>'}`
        );
      }
    }
  }

  if (diffCount > maxDiffs) {
    console.error(`  ... and ${diffCount - maxDiffs} more differing lines.`);
  }
  console.error(`--------------------------------------\n`);
}

export function runGenerateLLMsArticles(options?: {
  write?: boolean;
  check?: boolean;
  llmsPath?: string;
  llmsFullPath?: string;
  contentDir?: string;
  rootDir?: string;
  services?: readonly Service[];
  facts?: FactsJson;
  excludedRelPaths?: Set<string>;
}): { expectedLlms: string; expectedFull: string } {
  const write = options?.write ?? false;
  const check = options?.check ?? false;
  const llmsPath = options?.llmsPath || LLMS_PATH;
  const llmsFullPath = options?.llmsFullPath || LLMS_FULL_PATH;
  const contentDir = options?.contentDir || CONTENT_DIR;
  const rootDir = options?.rootDir || ROOT;

  const facts = options?.facts || loadCanonicalFacts(rootDir);
  const serviceList = options?.services || canonicalServices;
  const articles = getLLMArticles(contentDir, rootDir);
  console.log(`[llms] loaded ${articles.length} published articles`);

  const expectedLlms = renderLlmsTxt({
    facts,
    services: serviceList,
    articles,
    excludedRelPaths: options?.excludedRelPaths,
  });
  const expectedFull = renderLlmsFullTxt({
    facts,
    articles,
    excludedRelPaths: options?.excludedRelPaths,
  });

  if (check) {
    const llmsExisting = fs.existsSync(llmsPath) ? fs.readFileSync(llmsPath, 'utf8') : '';
    const fullExisting = fs.existsSync(llmsFullPath) ? fs.readFileSync(llmsFullPath, 'utf8') : '';
    let hasDrift = false;

    if (!fs.existsSync(llmsPath)) {
      console.error(`❌ public/llms.txt does not exist on disk.`);
      hasDrift = true;
    } else if (llmsExisting !== expectedLlms) {
      console.error(`❌ Drift detected in public/llms.txt`);
      printDiffSummary('public/llms.txt', llmsExisting, expectedLlms);
      hasDrift = true;
    }

    if (!fs.existsSync(llmsFullPath)) {
      console.error(`❌ public/llms-full.txt does not exist on disk.`);
      hasDrift = true;
    } else if (fullExisting !== expectedFull) {
      console.error(`❌ Drift detected in public/llms-full.txt`);
      printDiffSummary('public/llms-full.txt', fullExisting, expectedFull);
      hasDrift = true;
    }

    if (hasDrift) {
      console.error(
        `❌ LLM documentation feeds are out of sync with canonical sources!\n` +
          `Run "npx tsx scripts/generate-llms-articles.ts --write" or "npm run prebuild" to update public feeds.`
      );
      process.exit(1);
    }

    console.log(
      `✅ LLM documentation feeds (public/llms.txt, public/llms-full.txt) are synchronized with canonical sources.`
    );
    process.exit(0);
  }

  if (!write) {
    console.log('[llms] dry run (pass --write to update files or --check to verify sync)');
    return { expectedLlms, expectedFull };
  }

  atomicWriteFileSync(llmsPath, expectedLlms);
  atomicWriteFileSync(llmsFullPath, expectedFull);

  console.log('[llms] wrote full public/llms.txt + public/llms-full.txt');
  return { expectedLlms, expectedFull };
}

if (isMainModule(import.meta.url)) {
  const { values } = parseScriptArgs({
    options: {
      write: { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });
  runGenerateLLMsArticles({ write: Boolean(values.write), check: Boolean(values.check) });
}
