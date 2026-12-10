import {
  BUSINESS_MAILBOX_TIER_DEFS,
  BUSINESS_STARTING_PRICE,
  CONSUMER_MAILBOX_TIER_DEFS,
  CONSUMER_STARTING_PRICE,
  FORM_1583_ACCEPTED_IDS,
  MAILBOX_FEE_LIST,
  MAILBOX_FEES,
  MAILBOX_STORE_HOURS,
  MAILBOX_TIERS_BY_KEY,
  PACKAGE_STARTING_PRICE,
  type BusinessMailboxTierKey,
  type ConsumerMailboxTierKey,
  type Form1583IdRequirements,
  type MailboxFeeDefinition,
  type MailboxStoreHours,
  type MailboxTierDefinition,
  type MailboxTierKey,
} from '../../../shared/mailboxTiers.js';

export {
  BUSINESS_STARTING_PRICE,
  CONSUMER_STARTING_PRICE,
  FORM_1583_ACCEPTED_IDS,
  MAILBOX_FEE_LIST,
  MAILBOX_FEES,
  MAILBOX_STORE_HOURS,
  MAILBOX_TIERS_BY_KEY,
  PACKAGE_STARTING_PRICE,
};
export type {
  BusinessMailboxTierKey,
  ConsumerMailboxTierKey,
  Form1583IdRequirements,
  MailboxFeeDefinition,
  MailboxStoreHours,
  MailboxTierDefinition,
  MailboxTierKey,
};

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

export interface BuildMailboxPricingTableOptions {
  includeBusiness?: boolean;
  priceFormat?: 'decimal' | 'monthly';
  stripeRows?: boolean;
  monthlyHeading?: string;
  inclusionHeading?: string;
  priceCellClass?: string;
  inclusionCellClass?: string;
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
    stripSummary: 'All 4 carriers · we sign for you',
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

export const ALL_MAILBOX_TIERS: readonly MailboxPricingTier[] = [
  ...CONSUMER_MAILBOX_TIERS,
  ...BUSINESS_MAILBOX_TIERS,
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
  createSchemaOffer(MAILBOX_FEES.overage.name, MAILBOX_FEES.overage.amount),
  createSchemaOffer(MAILBOX_FEES.oversized.name, MAILBOX_FEES.oversized.amount),
  createSchemaOffer(MAILBOX_FEES.storage.name, MAILBOX_FEES.storage.amount),
];

export const MAILBOX_KEY_DEPOSIT_OFFER: MailboxSchemaOffer = createSchemaOffer(
  MAILBOX_FEES.keyDeposit.name,
  MAILBOX_FEES.keyDeposit.amount
);

const PRICING_NOTE_TAIL = `Held longer than 5 days: $${MAILBOX_FEES.storage.amount}/day. Key deposit: $${MAILBOX_FEES.keyDeposit.amount} refundable. Existing customers keep their current rate — this pricing is for new customers.`;

export const CONSUMER_PRICING_NOTE_HTML = `+10 Package tiers include 10+ packages/month, then $${MAILBOX_FEES.overage.amount} per package. Oversized packages (over 18" or 20 lbs): $${MAILBOX_FEES.oversized.amount} flat. ${PRICING_NOTE_TAIL}`;

export const BUSINESS_PRICING_NOTE_HTML = `Business Small includes ${MAILBOX_TIERS_BY_KEY.business_small.includedPackages} packages/month, Business Large includes ${MAILBOX_TIERS_BY_KEY.business_large.includedPackages} — beyond that: $${MAILBOX_FEES.overage.amount} per package. Oversized packages (over 18&quot; or 20 lbs): $${MAILBOX_FEES.oversized.amount} flat. ${PRICING_NOTE_TAIL}`;

export const CONCORD_FEE_FOOTER_TEXT = `Overage $${MAILBOX_FEES.overage.amount}/pkg · Oversized $${MAILBOX_FEES.oversized.amount} flat · Storage $${MAILBOX_FEES.storage.amount}/day after 5 days · $${MAILBOX_FEES.keyDeposit.amount} refundable key deposit · Form 1583 requires Photo ID + ${FORM_1583_ACCEPTED_IDS.shortAddressExamples}.`;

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

/**
 * Builds the complete 10-item Schema.org Offer list (all 4 personal tiers,
 * both business tiers, 3 usage fees, and refundable key deposit) for routes
 * presenting both personal and business plans (e.g. `/mailbox-rental-concord-ohio/`).
 */
export function buildAllMailboxOffers(): MailboxSchemaOffer[] {
  const tierOffers = ALL_MAILBOX_TIERS.map((tier) =>
    createSchemaOffer(tier.schemaOfferName, tier.monthlyPrice)
  );
  return [
    ...tierOffers,
    ...MAILBOX_USAGE_FEE_OFFERS.map((offer) => ({ ...offer })),
    { ...MAILBOX_KEY_DEPOSIT_OFFER },
  ];
}

/**
 * Renders a shared HTML pricing table derived from `shared/mailboxTiers.ts`
 * for service config pages and competitive landing pages.
 */
export function buildMailboxPricingTableHtml(
  options: BuildMailboxPricingTableOptions = {}
): string {
  const {
    includeBusiness = true,
    priceFormat = 'decimal',
    stripeRows = false,
    monthlyHeading = 'Monthly',
    inclusionHeading = 'Includes',
    priceCellClass = 'p-4 text-[var(--color-text-primary)] font-bold',
    inclusionCellClass = 'p-4 text-[var(--color-text-secondary)]',
  } = options;

  const tiers = includeBusiness ? ALL_MAILBOX_TIERS : CONSUMER_MAILBOX_TIERS;
  const rowsHtml = tiers
    .map((tier, idx) => {
      const priceText =
        priceFormat === 'monthly' ? `$${tier.monthlyPrice}/mo` : `$${tier.monthlyPrice.toFixed(2)}`;
      const rowClassAttr =
        stripeRows && idx % 2 === 1 ? ' class="bg-[var(--color-bg-warm-tint)]/30"' : '';
      return `<tr${rowClassAttr}><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">${tier.name}</th><td class="${priceCellClass}">${priceText}</td><td class="${inclusionCellClass}">${tier.packageInclusionSummary}</td></tr>`;
    })
    .join('');

  return `<div class="overflow-x-auto my-6"><table class="w-full text-left border-collapse rounded-xl overflow-hidden shadow-sm"><thead class="bg-[var(--color-bg-secondary)]/80"><tr><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">Tier</th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">${monthlyHeading}</th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">${inclusionHeading}</th></tr></thead><tbody class="divide-y divide-[var(--color-border)]">${rowsHtml}</tbody></table></div>`;
}
