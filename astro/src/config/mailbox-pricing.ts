import {
  BUSINESS_MAILBOX_TIER_DEFS,
  CONSUMER_MAILBOX_TIER_DEFS,
  MAILBOX_FEES,
  MAILBOX_TIERS_BY_KEY,
  type BusinessMailboxTierKey,
  type ConsumerMailboxTierKey,
  type MailboxTierKey,
} from '../../../shared/mailboxTiers.js';

export interface MailboxPricingTier<K extends MailboxTierKey = MailboxTierKey> {
  tierKey: K;
  lookupKey: string;
  name: string;
  schemaOfferName: string;
  monthlyPrice: number;
  includedPackages: number;
  hasSms: boolean;
  packageInclusionSummary: string;
  agreementSummary: string;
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
  '<strong>We sign for packages if required</strong>',
] as const;

const SHARED_CONSUMER_PACKAGE_BULLETS = [
  'Real street address (not a PO Box)',
  ...SHARED_CARRIER_PACKAGE_BULLETS,
  '<strong>10 packages included</strong>',
  `Beyond that: $${MAILBOX_FEES.overage.amount} per package`,
  '<strong>Text + email alerts</strong> for every item',
] as const;

const SHARED_BUSINESS_CARD_BULLET =
  '<strong>Digital Business Card page</strong> + 250 business cards';

const CONSUMER_PRESENTATION: Record<
  ConsumerMailboxTierKey,
  {
    featured: boolean;
    stripSummary: string;
    stripCtaLabel: string;
    bullets: readonly string[];
    valueMathHtml?: string;
    ctaLabel: string;
  }
> = {
  small_mail_only: {
    featured: false,
    stripSummary: 'Mail behind the counter',
    stripCtaLabel: `Choose $${MAILBOX_TIERS_BY_KEY.small_mail_only.monthlyPrice} →`,
    bullets: [
      'Real street address (not a PO Box)',
      'Your box + unit number',
      'Secure, behind the counter',
    ],
    ctaLabel: 'Choose Small Mail Only →',
  },
  small_packages10: {
    featured: true,
    stripSummary: 'All 4 carriers on $25+ & Business plans',
    stripCtaLabel: `Choose $${MAILBOX_TIERS_BY_KEY.small_packages10.monthlyPrice} →`,
    bullets: [...SHARED_CONSUMER_PACKAGE_BULLETS, 'Best for frequent online shoppers'],
    // $25/mo ÷ 10 included packages = $2.50 per package.
    valueMathHtml:
      "At 10 packages a month, that's <strong>about $2.50 per package</strong> — less than the gas to drive to the depot once.",
    ctaLabel: 'Choose Small +10 →',
  },
  large_mail_only: {
    featured: false,
    stripSummary: 'Roomier box, same security',
    stripCtaLabel: `Choose $${MAILBOX_TIERS_BY_KEY.large_mail_only.monthlyPrice} →`,
    bullets: [
      'Real street address (not a PO Box)',
      'Your box + unit number',
      'Roomier box for bulk mail',
      'Secure, behind the counter',
    ],
    ctaLabel: 'Choose Large Mail Only →',
  },
  large_packages10: {
    featured: false,
    stripSummary: 'Everything, room for it all',
    stripCtaLabel: `Choose $${MAILBOX_TIERS_BY_KEY.large_packages10.monthlyPrice} →`,
    bullets: [...SHARED_CONSUMER_PACKAGE_BULLETS, 'Room for everything'],
    // $40/mo ÷ 10 included packages = $4.00 per package.
    valueMathHtml:
      "At 10 packages a month, that's <strong>about $4.00 per package</strong> — for a signature, a secure shelf, and a text the second it lands.",
    ctaLabel: 'Choose Large +10 →',
  },
};

const BUSINESS_PRESENTATION: Record<
  BusinessMailboxTierKey,
  {
    featured: boolean;
    bullets: readonly string[];
    ctaLabel: string;
  }
> = {
  business_small: {
    featured: true,
    bullets: [
      '<strong>Real business filing address</strong> (LLC/DBL, website, cards, vendors)',
      ...SHARED_CARRIER_PACKAGE_BULLETS,
      `<strong>${MAILBOX_TIERS_BY_KEY.business_small.includedPackages} packages included</strong>`,
      `Beyond that: $${MAILBOX_FEES.overage.amount} per package`,
      '<strong>Text + email alerts</strong> for every item',
      '<strong>Up to 3 authorized recipients</strong> included',
      SHARED_BUSINESS_CARD_BULLET,
    ],
    ctaLabel: 'Choose Business Small →',
  },
  business_large: {
    featured: false,
    bullets: [
      'Everything in Small',
      '<strong>Roomier box</strong> for bulk mail',
      `<strong>${MAILBOX_TIERS_BY_KEY.business_large.includedPackages} packages included</strong>`,
      `Beyond that: $${MAILBOX_FEES.overage.amount} per package`,
      '<strong>Free notarizations included</strong>',
      '<strong>1 mail-forwarding batch/mo</strong> (shipping at cost)',
      SHARED_BUSINESS_CARD_BULLET,
    ],
    ctaLabel: 'Choose Business Large →',
  },
};

export const CONSUMER_MAILBOX_TIERS: readonly ConsumerMailboxPricingTier[] =
  CONSUMER_MAILBOX_TIER_DEFS.map((tier) => {
    const ui = CONSUMER_PRESENTATION[tier.tierKey];
    return {
      tierKey: tier.tierKey,
      lookupKey: tier.lookupKey,
      name: tier.name,
      schemaOfferName: tier.schemaOfferName,
      monthlyPrice: tier.monthlyPrice,
      includedPackages: tier.includedPackages,
      hasSms: tier.hasSms,
      packageInclusionSummary: tier.packageInclusionSummary,
      agreementSummary: tier.agreementSummary,
      per: NO_LOCK_IN_PER,
      featured: ui.featured,
      stripSummary: ui.stripSummary,
      stripCtaLabel: ui.stripCtaLabel,
      bullets: ui.bullets,
      ...(ui.valueMathHtml ? { valueMathHtml: ui.valueMathHtml } : {}),
      ctaLabel: ui.ctaLabel,
    };
  });

export const BUSINESS_MAILBOX_TIERS: readonly BusinessMailboxPricingTier[] =
  BUSINESS_MAILBOX_TIER_DEFS.map((tier) => {
    const ui = BUSINESS_PRESENTATION[tier.tierKey];
    return {
      tierKey: tier.tierKey,
      lookupKey: tier.lookupKey,
      name: tier.name,
      schemaOfferName: tier.schemaOfferName,
      monthlyPrice: tier.monthlyPrice,
      includedPackages: tier.includedPackages,
      hasSms: tier.hasSms,
      packageInclusionSummary: tier.packageInclusionSummary,
      agreementSummary: tier.agreementSummary,
      per: NO_LOCK_IN_PER,
      featured: ui.featured,
      bullets: ui.bullets,
      ctaLabel: ui.ctaLabel,
    };
  });

function createSchemaOffer(name: string, dollarAmount: number): MailboxSchemaOffer {
  return {
    name,
    price: dollarAmount.toFixed(2),
    currency: DEFAULT_CURRENCY,
    availability: IN_STOCK_AVAILABILITY,
  };
}

export const MAILBOX_USAGE_FEE_OFFERS: readonly MailboxSchemaOffer[] = [
  createSchemaOffer(MAILBOX_FEES.overage.name, MAILBOX_FEES.overage.amount),
  createSchemaOffer(MAILBOX_FEES.oversized.name, MAILBOX_FEES.oversized.amount),
  createSchemaOffer(MAILBOX_FEES.storage.name, MAILBOX_FEES.storage.amount),
];

export const MAILBOX_KEY_DEPOSIT_OFFER: MailboxSchemaOffer = createSchemaOffer(
  MAILBOX_FEES.keyDeposit.name,
  MAILBOX_FEES.keyDeposit.amount
);

const PRICING_NOTE_TAIL = `Held longer than 5 days: $${MAILBOX_FEES.storage.amount}/day. Key deposit: $${MAILBOX_FEES.keyDeposit.amount} refundable. Existing customers keep their current rate — this pricing is for new customers.`;

export const CONSUMER_PRICING_NOTE_HTML = `Consumer $25 and $40 tiers include 10 packages/month; Business Large includes 25, then $${MAILBOX_FEES.overage.amount} per package. Oversized packages (over 18" or 20 lbs): $${MAILBOX_FEES.oversized.amount} flat. ${PRICING_NOTE_TAIL}`;

export const BUSINESS_PRICING_NOTE_HTML = `Business Small includes ${MAILBOX_TIERS_BY_KEY.business_small.includedPackages} packages/month, Business Large includes ${MAILBOX_TIERS_BY_KEY.business_large.includedPackages} — beyond that: $${MAILBOX_FEES.overage.amount} per package. Oversized packages (over 18&quot; or 20 lbs): $${MAILBOX_FEES.oversized.amount} flat. ${PRICING_NOTE_TAIL}`;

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
 * `home-business/mailbox-rental.astro` and `services/mailbox-rentals.ts`.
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
