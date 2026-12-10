/**
 * Canonical Mailbox Plus private mailbox (PMB) catalog shared across
 * Netlify Functions, Zod API contracts, and Astro frontend routes/configs.
 *
 * Values match docs/SOURCE_OF_TRUTH.md §1, §4 and content/facts.json.
 */

export type ConsumerMailboxTierKey =
  'small_mail_only' | 'small_packages10' | 'large_mail_only' | 'large_packages10';

export type BusinessMailboxTierKey = 'business_small' | 'business_large';

export type MailboxTierKey = ConsumerMailboxTierKey | BusinessMailboxTierKey;

export type MailboxTierSegment = 'consumer' | 'business';

export interface MailboxTierDefinition<K extends MailboxTierKey = MailboxTierKey> {
  readonly tierKey: K;
  readonly segment: MailboxTierSegment;
  readonly lookupKey: string;
  readonly name: string;
  readonly label: string;
  readonly schemaOfferName: string;
  readonly monthlyPrice: number;
  readonly includedPackages: number;
  readonly hasSms: boolean;
  readonly source: string;
  readonly cancelUrl: string;
  readonly packageInclusionSummary: string;
  readonly agreementSummary: string;
}

export interface MailboxFeeDefinition {
  readonly key: 'overage' | 'oversized' | 'storage' | 'key_deposit';
  readonly lookupKey?: string;
  readonly name: string;
  readonly agreementLabel: string;
  readonly amount: number;
  readonly agreementDetail: string;
}

export interface MailboxStoreHours {
  readonly mondayFriday: string;
  readonly saturday: string;
  readonly sunday: string;
  readonly compactSummary: string;
  readonly fullSummary: string;
}

export interface Form1583IdRequirements {
  readonly primaryPhotoIds: readonly string[];
  readonly secondaryAddressIds: readonly string[];
  readonly rejectedIds: readonly string[];
  readonly shortAddressExamples: string;
  readonly conciseRule: string;
}

export const KEY_DEPOSIT_LOOKUP_KEY = 'pmb_fee_key_deposit' as const;

export const MAILBOX_TIER_KEYS = [
  'small_mail_only',
  'small_packages10',
  'large_mail_only',
  'large_packages10',
  'business_small',
  'business_large',
] as const;

export const MAILBOX_TIERS: readonly MailboxTierDefinition[] = [
  {
    tierKey: 'small_mail_only',
    segment: 'consumer',
    lookupKey: 'pmb_small_mail_only_monthly',
    name: 'Small · Mail Only',
    label: 'Small Mail Only',
    schemaOfferName: 'Private Mailbox - Small Mail Only',
    monthlyPrice: 15,
    includedPackages: 0,
    hasSms: false,
    source: 'private-mailbox-rental',
    cancelUrl: '/private-mailbox-rental/',
    packageInclusionSummary: 'Mail only',
    agreementSummary: 'real street address, secure mailbox',
  },
  {
    tierKey: 'small_packages10',
    segment: 'consumer',
    lookupKey: 'pmb_small_packages10_monthly',
    name: 'Small · +10 Packages',
    label: 'Small +10 Packages',
    schemaOfferName: 'Private Mailbox - Small +10 Packages',
    monthlyPrice: 25,
    includedPackages: 10,
    hasSms: true,
    source: 'private-mailbox-rental',
    cancelUrl: '/private-mailbox-rental/',
    packageInclusionSummary: '10 packages/mo, then $5 each',
    agreementSummary:
      'all 4 carriers deliver, we sign if required, 10 packages/mo included, text & email alerts',
  },
  {
    tierKey: 'large_mail_only',
    segment: 'consumer',
    lookupKey: 'pmb_large_mail_only_monthly',
    name: 'Large · Mail Only',
    label: 'Large Mail Only',
    schemaOfferName: 'Private Mailbox - Large Mail Only',
    monthlyPrice: 30,
    includedPackages: 0,
    hasSms: false,
    source: 'private-mailbox-rental',
    cancelUrl: '/private-mailbox-rental/',
    packageInclusionSummary: 'Mail only',
    agreementSummary: 'roomier box for magazines, catalogs, file folders',
  },
  {
    tierKey: 'large_packages10',
    segment: 'consumer',
    lookupKey: 'pmb_large_packages10_monthly',
    name: 'Large · +10 Packages',
    label: 'Large +10 Packages',
    schemaOfferName: 'Private Mailbox - Large +10 Packages',
    monthlyPrice: 40,
    includedPackages: 10,
    hasSms: true,
    source: 'private-mailbox-rental',
    cancelUrl: '/private-mailbox-rental/',
    packageInclusionSummary: '10 packages/mo, then $5 each',
    agreementSummary:
      'roomier box, all 4 carriers deliver, we sign if required, 10 packages/mo included, text & email alerts',
  },
  {
    tierKey: 'business_small',
    segment: 'business',
    lookupKey: 'pmb_biz_small_monthly',
    name: 'Business Small',
    label: 'Business Small',
    schemaOfferName: 'Business Mailbox - Small',
    monthlyPrice: 35,
    includedPackages: 10,
    hasSms: true,
    source: 'home-business-mailbox-rental',
    cancelUrl: '/home-business/mailbox-rental/',
    packageInclusionSummary: '10 packages/mo, then $5 each (up to 3 recipients)',
    agreementSummary:
      'business filing address, up to 3 recipients, 10 packages/mo included, text & email alerts',
  },
  {
    tierKey: 'business_large',
    segment: 'business',
    lookupKey: 'pmb_biz_large_monthly',
    name: 'Business Large',
    label: 'Business Large',
    schemaOfferName: 'Business Mailbox - Large',
    monthlyPrice: 50,
    includedPackages: 25,
    hasSms: true,
    source: 'home-business-mailbox-rental',
    cancelUrl: '/home-business/mailbox-rental/',
    packageInclusionSummary: '25 packages/mo, then $5 each + free notarizations',
    agreementSummary:
      '25 packages/mo included, free notarizations, 1 forwarding batch/mo, text & email alerts',
  },
] as const;

export const MAILBOX_TIERS_BY_KEY: Readonly<Record<MailboxTierKey, MailboxTierDefinition>> =
  Object.freeze(
    Object.fromEntries(MAILBOX_TIERS.map((tier) => [tier.tierKey, tier])) as Record<
      MailboxTierKey,
      MailboxTierDefinition
    >
  );

export const CONSUMER_MAILBOX_TIER_DEFS: readonly MailboxTierDefinition<ConsumerMailboxTierKey>[] =
  MAILBOX_TIERS.filter(
    (tier): tier is MailboxTierDefinition<ConsumerMailboxTierKey> => tier.segment === 'consumer'
  );

export const BUSINESS_MAILBOX_TIER_DEFS: readonly MailboxTierDefinition<BusinessMailboxTierKey>[] =
  MAILBOX_TIERS.filter(
    (tier): tier is MailboxTierDefinition<BusinessMailboxTierKey> => tier.segment === 'business'
  );

export const MAILBOX_FEES = {
  overage: {
    key: 'overage',
    name: 'Package Overage',
    agreementLabel: 'Package overage',
    amount: 5,
    agreementDetail: '$5/package beyond the included monthly count',
  },
  oversized: {
    key: 'oversized',
    name: 'Oversized Package Fee',
    agreementLabel: 'Oversized package',
    amount: 5,
    agreementDetail: '$5 flat (length over 18 inches or weight over 20 lbs)',
  },
  storage: {
    key: 'storage',
    name: 'Storage Fee (per day after 5 days)',
    agreementLabel: 'Storage',
    amount: 1,
    agreementDetail: '$1/package/day after 5 days held',
  },
  keyDeposit: {
    key: 'key_deposit',
    lookupKey: KEY_DEPOSIT_LOOKUP_KEY,
    name: 'Key Deposit (Refundable)',
    agreementLabel: 'Key deposit',
    amount: 5,
    agreementDetail:
      '$5 refundable, collected at sign-up, refunded on key return within 10 days of termination',
  },
} as const satisfies Record<string, MailboxFeeDefinition>;

export const MAILBOX_FEE_LIST: readonly MailboxFeeDefinition[] = [
  MAILBOX_FEES.overage,
  MAILBOX_FEES.oversized,
  MAILBOX_FEES.storage,
  MAILBOX_FEES.keyDeposit,
] as const;

export const CONSUMER_STARTING_PRICE = MAILBOX_TIERS_BY_KEY.small_mail_only.monthlyPrice;
export const PACKAGE_STARTING_PRICE = MAILBOX_TIERS_BY_KEY.small_packages10.monthlyPrice;
export const BUSINESS_STARTING_PRICE = MAILBOX_TIERS_BY_KEY.business_small.monthlyPrice;

export const MAILBOX_STORE_HOURS: MailboxStoreHours = {
  mondayFriday: '9:00 AM - 6:00 PM',
  saturday: '9:00 AM - 2:00 PM',
  sunday: 'Closed',
  compactSummary: 'Mon–Fri 9AM–6PM, Sat 9AM–2PM',
  fullSummary: 'Monday–Friday 9:00 AM – 6:00 PM and Saturday 9:00 AM – 2:00 PM (Closed Sunday)',
};

export const FORM_1583_ACCEPTED_IDS: Form1583IdRequirements = {
  primaryPhotoIds: [
    "Driver's License or State ID",
    'U.S. Passport or Passport Card',
    'Military / Government / Corporate ID',
  ],
  secondaryAddressIds: [
    'Lease / Rental Agreement',
    'Mortgage or Deed',
    'Voter / Vehicle Registration',
    'Home or Vehicle Insurance Policy',
  ],
  rejectedIds: ['Utility bills', 'Credit cards', 'Birth certificates'],
  shortAddressExamples: 'Lease, Mortgage, or Insurance Policy',
  conciseRule:
    'Form 1583 requires Photo ID + Lease, Mortgage, or Insurance Policy (utility bills are not accepted by USPS).',
};
