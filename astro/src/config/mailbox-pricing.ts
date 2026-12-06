export type ConsumerMailboxTierKey =
  'small_mail_only' | 'small_packages10' | 'large_mail_only' | 'large_packages10';

export type BusinessMailboxTierKey = 'business_small' | 'business_large';

export type MailboxTierKey = ConsumerMailboxTierKey | BusinessMailboxTierKey;

export interface MailboxPricingTier<K extends MailboxTierKey = MailboxTierKey> {
  tierKey: K;
  lookupKey: string;
  name: string;
  schemaOfferName: string;
  monthlyPrice: number;
  per: string;
  featured: boolean;
  bullets: readonly string[];
  valueMathHtml?: string;
  ctaLabel: string;
}

export interface ConsumerMailboxPricingTier extends MailboxPricingTier<ConsumerMailboxTierKey> {
  stripSummary: string;
  stripCtaLabel: string;
}

export type BusinessMailboxPricingTier = MailboxPricingTier<BusinessMailboxTierKey>;

export interface MailboxSchemaOffer {
  name: string;
  price: string;
  currency: 'USD';
  availability: 'https://schema.org/InStock';
}

export interface BuildConsumerMailboxOffersOptions {
  includeUsageFees?: boolean;
}

const DEFAULT_CURRENCY = 'USD' as const;
const IN_STOCK_AVAILABILITY = 'https://schema.org/InStock' as const;
const NO_LOCK_IN_PER = 'No lock-in · Cancel anytime';

const SHARED_CARRIER_PACKAGE_BULLETS = [
  '<strong>All 4 carriers deliver</strong>',
  '<strong>We sign for packages</strong>',
] as const;

const SHARED_CONSUMER_PACKAGE_BULLETS = [
  'Real street address (not a PO Box)',
  ...SHARED_CARRIER_PACKAGE_BULLETS,
  '<strong>10+ packages included</strong>',
  'Beyond that: $5 per package',
  '<strong>Text + email alerts</strong> for every item',
] as const;

const SHARED_BUSINESS_CARD_BULLET =
  '<strong>Digital Business Card page</strong> + 250 business cards';

export const CONSUMER_MAILBOX_TIERS: readonly ConsumerMailboxPricingTier[] = [
  {
    tierKey: 'small_mail_only',
    lookupKey: 'pmb_small_mail_only_monthly',
    name: 'Small · Mail Only',
    schemaOfferName: 'Private Mailbox - Small Mail Only',
    monthlyPrice: 15,
    per: NO_LOCK_IN_PER,
    featured: false,
    stripSummary: 'Mail behind the counter',
    stripCtaLabel: 'Choose $15 →',
    bullets: [
      'Real street address (not a PO Box)',
      'Your box + unit number',
      'Secure, behind the counter',
    ],
    ctaLabel: 'Choose Small Mail Only →',
  },
  {
    tierKey: 'small_packages10',
    lookupKey: 'pmb_small_packages10_monthly',
    name: 'Small · +10 Packages',
    schemaOfferName: 'Private Mailbox - Small +10 Packages',
    monthlyPrice: 25,
    per: NO_LOCK_IN_PER,
    featured: true,
    stripSummary: 'All 4 carriers · we sign for you',
    stripCtaLabel: 'Choose $25 →',
    bullets: [...SHARED_CONSUMER_PACKAGE_BULLETS, 'Best for frequent online shoppers'],
    // Pre-existing main copy (#385): $25 / 10 pkgs = $2.50/pkg (83¢ was $25 / 30 days).
    // Preserved verbatim for zero-diff refactor parity under AGENTS.md Rules 3 & 6
    // pending owner sign-off on corrected per-package copy or line removal.
    valueMathHtml:
      "At 10 packages a month, that's <strong>about 83¢ per package</strong> — less than the gas to drive to the depot once.",
    ctaLabel: 'Choose Small +10 →',
  },
  {
    tierKey: 'large_mail_only',
    lookupKey: 'pmb_large_mail_only_monthly',
    name: 'Large · Mail Only',
    schemaOfferName: 'Private Mailbox - Large Mail Only',
    monthlyPrice: 30,
    per: NO_LOCK_IN_PER,
    featured: false,
    stripSummary: 'Roomier box, same security',
    stripCtaLabel: 'Choose $30 →',
    bullets: [
      'Real street address (not a PO Box)',
      'Your box + unit number',
      'Roomier box for bulk mail',
      'Secure, behind the counter',
    ],
    ctaLabel: 'Choose Large Mail Only →',
  },
  {
    tierKey: 'large_packages10',
    lookupKey: 'pmb_large_packages10_monthly',
    name: 'Large · +10 Packages',
    schemaOfferName: 'Private Mailbox - Large +10 Packages',
    monthlyPrice: 40,
    per: NO_LOCK_IN_PER,
    featured: false,
    stripSummary: 'Everything, room for it all',
    stripCtaLabel: 'Choose $40 →',
    bullets: [...SHARED_CONSUMER_PACKAGE_BULLETS, 'Room for everything'],
    // Pre-existing main copy (#385): $40 / 10 pkgs = $4.00/pkg ($1 was $10 add-on / 10 pkgs).
    // Preserved verbatim for zero-diff refactor parity under AGENTS.md Rules 3 & 6
    // pending owner sign-off on corrected per-package copy or line removal.
    valueMathHtml:
      "At 10 packages a month, that's <strong>about $1 per package</strong> — for a signature, a secure shelf, and a text the second it lands.",
    ctaLabel: 'Choose Large +10 →',
  },
];

export const BUSINESS_MAILBOX_TIERS: readonly BusinessMailboxPricingTier[] = [
  {
    tierKey: 'business_small',
    lookupKey: 'pmb_biz_small_monthly',
    name: 'Business Small',
    schemaOfferName: 'Business Mailbox - Small',
    monthlyPrice: 35,
    per: NO_LOCK_IN_PER,
    featured: true,
    bullets: [
      '<strong>Real business filing address</strong> (LLC/DBL, website, cards, vendors)',
      ...SHARED_CARRIER_PACKAGE_BULLETS,
      '<strong>10 packages included</strong>',
      'Beyond that: $5 per package',
      '<strong>Text + email alerts</strong> for every item',
      '<strong>Up to 3 authorized recipients</strong> included',
      SHARED_BUSINESS_CARD_BULLET,
    ],
    ctaLabel: 'Choose Business Small →',
  },
  {
    tierKey: 'business_large',
    lookupKey: 'pmb_biz_large_monthly',
    name: 'Business Large',
    schemaOfferName: 'Business Mailbox - Large',
    monthlyPrice: 50,
    per: NO_LOCK_IN_PER,
    featured: false,
    bullets: [
      'Everything in Small',
      '<strong>Roomier box</strong> for bulk mail',
      '<strong>25 packages included</strong>',
      'Beyond that: $5 per package',
      '<strong>Free notarizations included</strong>',
      '<strong>1 mail-forwarding batch/mo</strong> (shipping at cost)',
      SHARED_BUSINESS_CARD_BULLET,
    ],
    ctaLabel: 'Choose Business Large →',
  },
];

function createSchemaOffer(name: string, dollarAmount: number): MailboxSchemaOffer {
  return {
    name,
    price: dollarAmount.toFixed(2),
    currency: DEFAULT_CURRENCY,
    availability: IN_STOCK_AVAILABILITY,
  };
}

export const MAILBOX_USAGE_FEE_OFFERS: readonly MailboxSchemaOffer[] = [
  createSchemaOffer('Package Overage', 5),
  createSchemaOffer('Oversized Package Fee', 5),
  createSchemaOffer('Storage Fee (per day after 5 days)', 1),
];

export const MAILBOX_KEY_DEPOSIT_OFFER: MailboxSchemaOffer = createSchemaOffer(
  'Key Deposit (Refundable)',
  5
);

const PRICING_NOTE_TAIL =
  'Held longer than 5 days: $1/day. Key deposit: $5 refundable. Existing customers keep their current rate — this pricing is for new customers.';

export const CONSUMER_PRICING_NOTE_HTML = `+10 Package tiers include 10+ packages/month, then $5 per package. Oversized packages (over 18" or 20 lbs): $5 flat. ${PRICING_NOTE_TAIL}`;

export const BUSINESS_PRICING_NOTE_HTML = `Business Small includes 10 packages/month, Business Large includes 25 — beyond that: $5 per package. Oversized packages (over 18&quot; or 20 lbs): $5 flat. ${PRICING_NOTE_TAIL}`;

export function buildConsumerMailboxOffers(
  options: BuildConsumerMailboxOffersOptions = {}
): MailboxSchemaOffer[] {
  const { includeUsageFees = true } = options;
  const tierOffers = CONSUMER_MAILBOX_TIERS.map((tier) =>
    createSchemaOffer(tier.schemaOfferName, tier.monthlyPrice)
  );
  if (!includeUsageFees) {
    return [...tierOffers, { ...MAILBOX_KEY_DEPOSIT_OFFER }];
  }
  return [
    ...tierOffers,
    ...MAILBOX_USAGE_FEE_OFFERS.map((offer) => ({ ...offer })),
    { ...MAILBOX_KEY_DEPOSIT_OFFER },
  ];
}

/**
 * Builds the 6-item Schema.org Offer list passed to `getServiceSchema` in
 * `home-business/mailbox-rental.astro`.
 *
 * Note: On `origin/main` (and preserved for zero-diff parity), `BaseLayout.astro`
 * prepends `pageMeta['/home-business/mailbox-rental'].schema` (`#service-mailbox-rental`
 * without `offers`) ahead of `propsSchema`, and `getSchemaGraph()` deduplicates by
 * first-seen `@id` — so these offers are currently shadowed in rendered JSON-LD until
 * `BaseLayout` / `getSchemaGraph` schema precedence is updated in a separate PR.
 */
export function buildBusinessMailboxOffers(): MailboxSchemaOffer[] {
  const tierOffers = BUSINESS_MAILBOX_TIERS.map((tier) =>
    createSchemaOffer(tier.schemaOfferName, tier.monthlyPrice)
  );
  return [
    ...tierOffers,
    ...MAILBOX_USAGE_FEE_OFFERS.map((offer) => ({ ...offer })),
    { ...MAILBOX_KEY_DEPOSIT_OFFER },
  ];
}
