import type { FAQ } from '../../../types/faq';
import type { CTA, InternalLinkConfig, Service, ServiceCategory } from '../../../types/services';
import { getServiceImageUrl } from '../../../lib/media';
import { getImageObjectSchema } from '../../../utils/schema';

export type CompetitiveCarrierType =
  | 'fedex-drop-off'
  | 'happy-returns'
  | 'ups-drop-off'
  | 'dhl-drop-off'
  | 'fedex-office-alternative'
  | 'ups-store-alternative'
  | 'pack-and-ship'
  | 'post-office-alternative';

export type LakeCountyMunicipality =
  | 'Willoughby'
  | 'Mentor'
  | 'Painesville'
  | 'Eastlake'
  | 'Kirtland'
  | 'Chardon'
  | 'Madison'
  | 'Fairport Harbor';

export interface MunicipalParams {
  city: string;
  distanceMiles: number;
  highwayRoutes: string;
  citySlug?: string;
}

export const LAKE_COUNTY_MUNICIPALITIES: Record<
  LakeCountyMunicipality,
  Required<MunicipalParams>
> = {
  Willoughby: {
    city: 'Willoughby',
    citySlug: 'willoughby',
    distanceMiles: 5,
    highwayRoutes: 'Crile Road, minutes from SR-44 and I-90',
  },
  Mentor: {
    city: 'Mentor',
    citySlug: 'mentor',
    distanceMiles: 6,
    highwayRoutes: 'I-90, SR 2, and SR 615',
  },
  Painesville: {
    city: 'Painesville',
    citySlug: 'painesville',
    distanceMiles: 8,
    highwayRoutes: 'SR 2, SR 20, and SR 44',
  },
  Eastlake: {
    city: 'Eastlake',
    citySlug: 'eastlake',
    distanceMiles: 9,
    highwayRoutes: 'SR 2 and SR 91',
  },
  Kirtland: {
    city: 'Kirtland',
    citySlug: 'kirtland',
    distanceMiles: 4,
    highwayRoutes: 'SR 306 and SR 6', // Kirtland municipal highway access
  },
  Chardon: {
    city: 'Chardon',
    citySlug: 'chardon',
    distanceMiles: 12,
    highwayRoutes: 'SR 44 and SR 6',
  },
  Madison: {
    city: 'Madison',
    citySlug: 'madison',
    distanceMiles: 18,
    highwayRoutes: 'I-90, SR 20, and SR 528',
  },
  'Fairport Harbor': {
    city: 'Fairport Harbor',
    citySlug: 'fairport-harbor',
    distanceMiles: 11,
    highwayRoutes: 'SR 2, SR 535, and SR 283',
  },
};

export type UpsStoreVariantOptions =
  | {
      hasLocalStore: true;
      corridorLabel: string;
      corridorPhrase: string;
      milesFromCorridor: number;
      driveMinutes: number;
    }
  | {
      hasLocalStore?: false;
      closestStoreCity?: string;
      closestStoreMiles?: number;
      concordMiles?: number;
      driveMinutes?: number;
      omitStateInPageTitle?: boolean;
    };

export interface PostOfficeVariantOptions {
  dash?: '---' | '\u2014';
  heroSubtitle?: string;
  fasterServiceFeature?: string;
  introLeadParagraph?: string;
  introSecondParagraph?: string;
  whyBullets?: [string, string, string, string];
  certifiedMailDetail?: string;
  privateMailboxDetail?: string;
  fourthServiceBullet?: string;
  faqs?: FAQ[];
}

interface BaseCompetitiveOptions {
  carrier: CompetitiveCarrierType;
  routeSlug?: string;
  preposition?: 'in' | 'Near';
  tagline?: string;
  shortTitle?: boolean;
  introRoutes?: string;
  imagePath?: string;
  imageDescription?: string;
  schemaName?: string;
  upsStoreVariant?: UpsStoreVariantOptions;
  postOfficeVariant?: PostOfficeVariantOptions;
  overrides?: Partial<Service>;
}

export type CompetitiveServiceInput =
  | (BaseCompetitiveOptions & {
      municipality: LakeCountyMunicipality;
      city?: string;
      citySlug?: string;
      distanceMiles?: number;
      highwayRoutes?: string;
    })
  | (BaseCompetitiveOptions &
      MunicipalParams & {
        municipality?: undefined;
      });

const DEFAULT_RATING = {
  ratingValue: 5.0,
  reviewCount: 32,
} as const;

const DEFAULT_CTA: CTA = {
  title: 'Ready to Save Time?',
  subtitle: 'Bring your package to 7554 Fredle Drive in Concord Township.',
  buttonText: 'Get Directions',
  buttonLink: '/contact-us',
};

const SHARED_DROP_OFF_FEATURES: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'In & Out Fast',
    description: 'No franchise wait times. Drop your package and go.',
  },
  {
    title: 'Multi-Carrier',
    description: 'FedEx, UPS, USPS, DHL — compare rates at one counter.',
  },
  {
    title: 'Drop-Off Receipt',
    description: 'We scan and provide a tracking receipt every time.',
  },
];

const FEDEX_OFFICE_ALT_FEATURES: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'Carrier Choice',
    description: "FedEx, UPS, USPS, DHL — the chains can't match this.",
  },
  {
    title: 'Locally Owned',
    description: 'Part of the community, not a corporate franchise.',
  },
  {
    title: 'Full Service',
    description: 'Shipping, mailboxes, notary, printing — all in one trip.',
  },
];

const INTERNAL_LINK_BY_CARRIER: Record<CompetitiveCarrierType, InternalLinkConfig> = {
  'fedex-drop-off': {
    parent: 'pack-ship',
    related: ['fedex-shipping', 'package-drop-offs', 'shipping-partners', 'happy-returns'],
    priority: false,
  },
  'happy-returns': {
    parent: 'pack-ship',
    related: ['happy-returns', 'fedex-easy-returns', 'package-drop-offs', 'shipping-partners'],
    priority: false,
  },
  'ups-drop-off': {
    parent: 'pack-ship',
    related: ['ups-shipping', 'package-drop-offs', 'shipping-partners', 'fedex-shipping'],
    priority: false,
  },
  'dhl-drop-off': {
    parent: 'pack-ship',
    related: ['dhl-express', 'package-drop-offs', 'shipping-partners', 'fedex-shipping'],
    priority: false,
  },
  'fedex-office-alternative': {
    parent: 'pack-ship',
    related: [
      'fedex-office-alternative-concord-township',
      'fedex-shipping',
      'package-drop-offs',
      'copy-print',
    ],
    priority: false,
  },
  'ups-store-alternative': {
    parent: 'pack-ship',
    related: [
      'ups-store-alternative-concord-township',
      'fedex-shipping',
      'ups-shipping',
      'usps-services',
    ],
    priority: false,
  },
  'pack-and-ship': {
    parent: 'pack-ship',
    related: ['pack-ship', 'fedex-shipping', 'ups-shipping', 'usps-services'],
    priority: false,
  },
  'post-office-alternative': {
    parent: 'pack-ship',
    related: [
      'post-office-alternative-concord-township',
      'fedex-shipping',
      'ups-shipping',
      'usps-services',
    ],
    priority: false,
  },
};

export function slugifyCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cloneFeatures(
  items: ReadonlyArray<{ title: string; description: string }>
): Array<{ title: string; description: string }> {
  return items.map((item) => ({ ...item }));
}

function cloneInternalLink(config: InternalLinkConfig): InternalLinkConfig {
  return {
    ...config,
    ...(config.related ? { related: [...config.related] } : {}),
  };
}

export function buildHowItWorksSection(
  city: string,
  imageUrl: string,
  heading = `How It Works — Drop Off or Ship From ${city}`,
  imageAlt = `Mailbox Plus shipping service for ${city} customers`
): { heading: string; body: string } {
  return {
    heading,
    body: `<img src="${imageUrl}" alt="${imageAlt}" class="w-full rounded-2xl shadow-md my-8" loading="lazy" width="1200" height="675" /><div class="grid md:grid-cols-3 gap-6 mb-8"><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">1. Bring Your Package</h4><p class="text-sm text-[var(--color-text-secondary)]">Pre-labeled or need help packing — we handle both.</p></div><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">2. Quick Scan</h4><p class="text-sm text-[var(--color-text-secondary)]">We scan and provide a drop-off receipt on the spot.</p></div><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">3. You're Done</h4><p class="text-sm text-[var(--color-text-secondary)]">Back in your day. In and out in under 2 minutes.</p></div></div>`,
  };
}

export function buildDontSettleSection(
  city: string,
  distanceMiles: number,
  highwayRoutes: string
): { heading: string; body: string } {
  return {
    heading: `Don't Settle — ${city} Deserves Better Service`,
    body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed">${city} residents deserve a shipping experience that respects their time. Just off ${highwayRoutes}, Mailbox Plus is only ${distanceMiles} miles from ${city}. Whether you're dropping off a return, shipping a birthday gift, or picking up a held package, Mailbox Plus is just ${distanceMiles} miles away on 7554 Fredle Drive in Concord Township. Come see the difference local service makes.</p>`,
  };
}

export function buildWhatToExpectSection(linkMailboxRentals: boolean): {
  heading: string;
  body: string;
} {
  const mailboxLabel = linkMailboxRentals
    ? '<a href="/home-business/mailbox-rental" class="text-[var(--color-primary)] hover:underline">mailbox rentals</a>'
    : 'mailbox rentals';
  return {
    heading: 'What to Expect When You Visit',
    body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">We accept packages from all major carriers — FedEx, UPS, USPS, and DHL — at one counter. No running between different stores. We scan every drop-off and provide a tracking receipt on the spot.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">If your package isn't ready to ship, we sell boxes, tape, bubble wrap, and packing peanuts. We can also professionally pack fragile or awkward items. For pre-labeled packages, just bring them in — we handle the rest.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">We're open Monday through Saturday with walk-in friendly service. Most drop-offs take under 2 minutes. While you're here, ask about our ${mailboxLabel}, notary services, and printing — one trip can check off half your to-do list.</p>`,
  };
}

function buildPackageDropOffIntroSection(city: string): { heading: string; body: string } {
  return {
    heading: `Package Drop-Off in ${city} — In & Out Fast`,
    body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">Need to <a href="/pack-ship/package-drop-offs" class="text-[var(--color-primary)] hover:underline">drop off a pre-labeled package</a> near ${city}? Mailbox Plus on Fredle Drive in Concord Township accepts drop-offs for <strong>FedEx, UPS, USPS, and DHL</strong> — all at one counter.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">No waiting in franchise lines. No running between different stores for different carriers. Drop your package, get your receipt, done.</p>`,
  };
}

export const SHARED_FAQ_ITEMS = {
  distance: (city: string, distanceMiles: number): FAQ => ({
    question: `How far is Mailbox Plus from ${city}?`,
    answer: `Mailbox Plus is located at 7554 Fredle Drive in Concord Township, just ${distanceMiles} miles from ${city}. The drive is quick and easy.`,
  }),
  preLabeled: (): FAQ => ({
    question: 'Can I drop off pre-labeled packages?',
    answer:
      'Yes! We accept pre-labeled drop-offs for FedEx, UPS, USPS, and DHL. We scan and provide a receipt every time.',
  }),
  multiCarrierSameTime: (): FAQ => ({
    question: 'Can I drop off packages for different carriers at the same time?',
    answer:
      'Yes! Unlike single-carrier stores, we accept drop-offs for FedEx, UPS, USPS, and DHL at one counter. One trip, all your packages handled.',
  }),
  hours: (): FAQ => ({
    question: 'What are your hours?',
    answer:
      "Visit our pickup hours page for current business hours. We're open regular business hours and welcome walk-ins.",
  }),
  whatToBring: (): FAQ => ({
    question: 'What should I bring when I visit?',
    answer:
      "For drop-offs: your package with a shipping label attached. If you don't have a label, we can help you create one. For packing: bring your item and we'll box it up with the right materials. For mailbox rental: bring two forms of valid ID (driver's license, passport, or state ID).",
  }),
  bestTime: (): FAQ => ({
    question: "What's the best time to come?",
    answer:
      "Mid-mornings and early afternoons (9:30 AM to 2:30 PM) on weekdays tend to be the quietest. Saturdays can get busier. If you're in a hurry, call ahead and we'll let you know our current wait — but most visits are in and out in under 5 minutes.",
  }),
};

function buildStandardDropOffFaqs(city: string, distanceMiles: number): FAQ[] {
  return [
    SHARED_FAQ_ITEMS.distance(city, distanceMiles),
    SHARED_FAQ_ITEMS.preLabeled(),
    SHARED_FAQ_ITEMS.multiCarrierSameTime(),
    SHARED_FAQ_ITEMS.hours(),
    SHARED_FAQ_ITEMS.whatToBring(),
    SHARED_FAQ_ITEMS.bestTime(),
  ];
}

function renderCheckListItem(innerHtml: string): string {
  return `            <li class="flex items-start gap-4">
              <div class="mt-1 bg-[var(--color-bg-warm-tint)] p-1.5 rounded-full text-[var(--color-primary)] shrink-0 border border-[var(--color-border-strong)]">
                <svg aria-hidden="true" focusable="false" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"></path></svg>
              </div>
              <div class="text-[var(--color-text-primary)] leading-relaxed">${innerHtml}</div>
            </li>`;
}

function renderCheckList(items: ReadonlyArray<string>): string {
  return `\n          <ul class="space-y-4 my-6">\n${items.map(renderCheckListItem).join('\n')}\n          </ul>`;
}

interface ResolvedParams {
  city: string;
  citySlug: string;
  distanceMiles: number;
  highwayRoutes: string;
}

function resolveMunicipalParams(input: CompetitiveServiceInput): ResolvedParams {
  if (input.municipality) {
    const preset = LAKE_COUNTY_MUNICIPALITIES[input.municipality];
    const city = input.city ?? preset.city;
    return {
      city,
      citySlug: input.citySlug ?? (input.city ? slugifyCity(city) : preset.citySlug),
      distanceMiles: input.distanceMiles ?? preset.distanceMiles,
      highwayRoutes: input.highwayRoutes ?? preset.highwayRoutes,
    };
  }
  return {
    city: input.city,
    citySlug: input.citySlug ?? slugifyCity(input.city),
    distanceMiles: input.distanceMiles,
    highwayRoutes: input.highwayRoutes,
  };
}

interface CarrierTemplateOutput {
  category: ServiceCategory;
  defaultImage: string;
  defaultImageDescription: string;
  schemaName: string;
  serviceName: string;
  pageTitle: string;
  metaDescription: string;
  keywords: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage?: string;
  features: Array<{ title: string; description: string }>;
  content: Array<{ heading: string; body: string }>;
  faqs: FAQ[];
  cta: CTA;
}

function buildUpsStoreAlternativeTemplate(
  params: ResolvedParams,
  variant: UpsStoreVariantOptions | undefined
): CarrierTemplateOutput {
  const { city, distanceMiles } = params;
  const hasLocalStore = variant?.hasLocalStore === true;

  const fasterDescription = hasLocalStore
    ? `No waiting in ${variant.corridorLabel} TUPS lines.`
    : 'We prioritize efficiency so you can get in and out quickly. No franchise wait times.';

  const driveMinutes = variant?.driveMinutes ?? Math.max(8, Math.round(distanceMiles * 1.5));
  const omitState = !hasLocalStore && Boolean(variant?.omitStateInPageTitle);

  const introHeading = hasLocalStore
    ? `Looking for a UPS Store in ${city}? We Do Everything They Do — Plus More`
    : `There’s No UPS Store in ${city}, but These Services Are Closer Than You Think`;

  const introFirstP = hasLocalStore
    ? `If you're searching for a <strong>UPS Store in ${city}</strong>, you've probably been to ${variant.corridorPhrase} before — the line, the franchise pricing, and the fact that they can only ship UPS. What if you could walk into a place that offers everything The UPS Store does, but also gives you access to FedEx, USPS, and DHL?`
    : `If you've been searching for a <strong>UPS Store in ${city}</strong>, you probably already know there isn't one nearby. The closest is ${variant?.closestStoreCity ?? 'Willoughby'} (about ${variant?.closestStoreMiles ?? distanceMiles} miles away) — and it’s a drive. But you don't need a franchise to get everything they offer.`;

  const introThirdP = hasLocalStore
    ? `And since we're locally owned and operated in Concord Township — just ${variant.milesFromCorridor} miles from ${variant.corridorLabel} TUPS — you get personalized service with shorter wait times. No franchise overhead, no pressure to use one carrier.`
    : `And since we're independently owned, you get personalized service without franchise overhead. No pressure to use one carrier. Just honest advice and faster service — ${variant?.concordMiles ?? distanceMiles} miles from ${city} at 7554 Fredle Drive in Concord Township.`;

  const introBody = `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">
              ${introFirstP}
            </p>
            <p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">
              That's Mailbox Plus. We are your locally owned <strong>UPS Store alternative in ${city}, Ohio</strong>. We offer the same UPS authorized shipping, <a href="/home-business/mailbox-rental" class="text-[var(--color-primary)] hover:underline">mailbox rentals</a>, <a href="/copy-print" class="text-[var(--color-primary)] hover:underline">printing</a>, and <a href="/home-business/notary-services" class="text-[var(--color-primary)] hover:underline">notary services</a> — plus we can ship FedEx, USPS, and DHL too. One counter, four carriers, faster service.
            </p>
            <p class="text-lg text-[var(--color-text-primary)] leading-relaxed">
              ${introThirdP}
            </p>`;

  const firstFaq: FAQ = hasLocalStore
    ? {
        question: `Can I ship FedEx or USPS at Mailbox Plus in ${city}?`,
        answer: `Yes! Unlike ${variant.corridorPhrase}, we are an authorized shipping center for FedEx, USPS, UPS, and DHL — giving you more choices at one counter.`,
      }
    : {
        question: 'Can I ship FedEx or USPS at Mailbox Plus?',
        answer:
          'Yes! Unlike The UPS Store, we are an authorized shipping center for FedEx, USPS, UPS, and DHL, giving you more choices at one counter.',
      };

  const fullTitle = `UPS Store Alternative in ${city}, Ohio | Mailbox Plus`;

  return {
    category: 'pack-ship',
    defaultImage: '/articles/pack-ship/ups-drop-off-mentor-featured.webp',
    defaultImageDescription: `Mailbox Plus UPS Store Alternative serving ${city} customers`,
    schemaName: fullTitle,
    serviceName: 'UPS Store Alternative',
    pageTitle: omitState ? `UPS Store Alternative in ${city} | Mailbox Plus` : fullTitle,
    metaDescription: `Looking for a UPS Store Alternative in ${city}, OH? We offer UPS, FedEx, USPS, and DHL at one counter — mailbox rentals, printing, notary, locally owned.`,
    keywords: `UPS Store alternative, ${city}, Mailbox Plus, shipping, ${city} ups store, ${city} shipping, ${city} printing`,
    heroTitle: hasLocalStore
      ? `Similar to the UPS Store in ${city}, But With All 4 Carriers — and Shorter Lines`
      : `The UPS Store Alternative ${city} Needs — All 4 Carriers at One Counter`,
    heroSubtitle:
      'UPS, FedEx, USPS, and DHL at one counter. Mailbox rentals, printing, notary, and packing services. Locally owned, faster service, same convenience.',
    features: [
      {
        title: 'Faster Service',
        description: fasterDescription,
      },
      {
        title: 'Multi-Carrier Options',
        description: 'We ship with UPS, FedEx, USPS, and DHL.',
      },
      {
        title: 'Locally Owned',
        description: `We are proud to serve the ${city} community.`,
      },
    ],
    content: [
      {
        heading: introHeading,
        body: introBody,
      },
      {
        heading: "The Multi-Carrier Advantage: What the Franchise Can't Offer",
        body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">
              The UPS Store can only sell you UPS. If FedEx or USPS would be cheaper or faster for your shipment, they can't tell you that. At Mailbox Plus, <strong>we compare rates across all 4 major carriers</strong> and recommend the best option for your budget and timeline.
            </p>
            <p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">
              Need to drop off a pre-labeled FedEx package alongside a UPS return? No problem. We accept drop-offs for all carriers at the same counter.
            </p>
            <p class="text-lg text-[var(--color-text-primary)] leading-relaxed">
              The UPS Store is great for UPS. Mailbox Plus is great for everything.
            </p>`,
      },
      {
        heading: 'Why Mailbox Plus is the Better Choice',
        body: `<div class="grid md:grid-cols-2 gap-6 mb-8">
              <div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Faster Service</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">${fasterDescription}</p>
              </div>
              <div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Multi-Carrier Options</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">UPS, FedEx, USPS, DHL — all at one counter. Compare rates before you ship.</p>
              </div>
              <div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Locally Owned</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">Part of the ${city} community. Friendly faces, no corporate bureaucracy.</p>
              </div>
              <div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Full Service Center</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">Mailboxes, notary, printing, packing, shredding — all in one trip.</p>
              </div>
            </div>`,
      },
      {
        heading: 'Services We Offer',
        body: `<div class="grid md:grid-cols-3 gap-6 my-8">
              <div class="p-6 bg-[var(--color-bg-primary)] rounded-2xl border border-[var(--color-border)] shadow-sm">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Shipping &amp; Packing</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">Authorized for UPS, FedEx, USPS, and DHL with professional packing services. We help you choose the best carrier for every package.</p>
              </div>
              <div class="p-6 bg-[var(--color-bg-primary)] rounded-2xl border border-[var(--color-border)] shadow-sm">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Business Services</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">Private mailbox rental, notary public (just $5/sig), faxing, scanning, and secure shredding — everything a small business needs.</p>
              </div>
              <div class="p-6 bg-[var(--color-bg-primary)] rounded-2xl border border-[var(--color-border)] shadow-sm">
                <h4 class="font-bold text-[var(--color-text-primary)] mb-2">Printing &amp; Copying</h4>
                <p class="text-sm text-[var(--color-text-secondary)]">Color and B&W copies, business cards, flyers, laminating — same services as the big print shops, but we do it for you.</p>
              </div>
            </div>`,
      },
    ],
    faqs: [
      firstFaq,
      {
        question: 'Do you offer notary services?',
        answer:
          'Absolutely. We have a commissioned notary public on-site to help with your legal documents. Just $5 per signature — no appointment needed!',
      },
      {
        question: 'Is Mailbox Plus locally owned?',
        answer: `Yes, we are a locally owned and operated independent business serving ${city} and all of Lake County, committed to excellent customer service.`,
      },
      {
        question: `How far is Mailbox Plus from ${city}?`,
        answer: `We're located at 7554 Fredle Drive in Concord Township, about ${driveMinutes} minutes from ${city}. It's an easy drive — and worth it for access to all 4 carriers.`,
      },
      {
        question: `Do you offer mailbox rentals for ${city} residents?`,
        answer: `Absolutely! Our private mailboxes with real street addresses serve customers from ${city} and all across Lake County. From $25/month with 4-hour email notification.`,
      },
      {
        question: 'Can I make Amazon returns at Mailbox Plus?',
        answer:
          'We accept Amazon returns with a pre-paid shipping label — we scan the label and ship it out. We can also print your label for a small fee. We do not process Amazon QR codes.',
      },
    ],
    cta: { ...DEFAULT_CTA },
  };
}

function buildPostOfficeAlternativeTemplate(
  params: ResolvedParams,
  variant: PostOfficeVariantOptions | undefined
): CarrierTemplateOutput {
  const { city, distanceMiles, highwayRoutes } = params;
  const d = variant?.dash ?? '\u2014';
  const pageTitle = `Post Office Alternative in ${city}, OH | Mailbox Plus`;
  const driveMinutes = Math.max(6, Math.round(distanceMiles * 1.1));

  const whyBullets: ReadonlyArray<string> = variant?.whyBullets ?? [
    `<strong>Faster Service:</strong> Quick, efficient transactions ${d} no post office lines, no waiting.`,
    `<strong>Multi-Carrier Choice:</strong> UPS, FedEx, DHL alongside USPS ${d} compare rates at one counter.`,
    `<strong>Convenient Location:</strong> Just ${driveMinutes} minutes from ${city} at 7554 Fredle Drive in Concord Township.`,
    `<strong>Extended Hours:</strong> Open when the ${city} Post Office may be closed ${d} more time to get things done.`,
  ];

  const serviceBullets: ReadonlyArray<string> = [
    `<strong>USPS Priority Mail, Express, First Class & International</strong> ${d} all USPS services at retail rates.`,
    `<strong>Certified Mail with Return Receipt</strong> ${d} ${variant?.certifiedMailDetail ?? 'perfect for legal and business documents.'}`,
    `<a href="/home-business/mailbox-rental" class="text-[var(--color-primary)] hover:underline"><strong>Private Mailbox Rentals</strong></a> ${variant?.privateMailboxDetail ?? `${d} secure mailboxes with a real street address.`}`,
    variant?.fourthServiceBullet ??
      `<strong>Stamp Sales, Notary, Printing & Packing Supplies</strong> ${d} everything you need in one visit.`,
  ];

  const introLead =
    variant?.introLeadParagraph ??
    `Tired of waiting in line at the ${city} Post Office? ${city} residents deserve faster, friendlier postal and shipping options right off ${highwayRoutes}.`;
  const introSecond =
    variant?.introSecondParagraph ??
    `Mailbox Plus is your full-service <a href="/pack-ship/usps-services" class="text-[var(--color-primary)] hover:underline"><strong>Post Office alternative in ${city}, Ohio</strong></a>. We offer <strong>USPS, UPS, FedEx, and DHL</strong> shipping from one counter ${d} plus stamp sales, walk-in notary, packing supplies, and private mailbox rentals. Just ${distanceMiles} miles from ${city} at 7554 Fredle Drive in Concord Township.`;

  return {
    category: 'pack-ship',
    defaultImage: '/articles/pack-ship/dhl-drop-off-chardon-featured.webp',
    defaultImageDescription: `Mailbox Plus post office alternative for ${city} customers`,
    schemaName: pageTitle,
    serviceName: `Post Office Alternative ${d} ${city}`,
    pageTitle,
    metaDescription: `Skip the ${city} Post Office line! Mailbox Plus is your Post Office Alternative with USPS, UPS, FedEx, and DHL — plus notary, printing, and mailbox rentals.`,
    keywords: `post office alternative ${city} OH, USPS alternative, Mailbox Plus, shipping`,
    heroTitle: `The Best Post Office Alternative in ${city}: Mailbox Plus`,
    heroSubtitle:
      variant?.heroSubtitle ??
      `Full-service USPS, UPS, FedEx, and DHL shipping near ${city} ${d} walk-in notary, private mailboxes, and no post office lines.`,
    heroImage: getServiceImageUrl('/images/usps-services.webp'),
    features: [
      {
        title: 'Faster Service',
        description:
          variant?.fasterServiceFeature ??
          `We pride ourselves on quick, efficient transactions ${d} no post office lines.`,
      },
      {
        title: 'Carrier Flexibility',
        description: `USPS, UPS, FedEx, DHL ${d} all at one counter. Compare rates and pick the best.`,
      },
      {
        title: 'Customer Service',
        description: `Personalized, local assistance ${d} not a corporate franchise.`,
      },
    ],
    content: [
      {
        heading: `The Best Post Office Alternative in ${city}: Mailbox Plus`,
        body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">${introLead}</p>\n<p class="text-lg text-[var(--color-text-primary)] leading-relaxed">${introSecond}</p>`,
      },
      {
        heading: `Why Choose Mailbox Plus Over the Post Office in ${city}?`,
        body: renderCheckList(whyBullets),
      },
      {
        heading: 'Complete Shipping & Postal Services',
        body: renderCheckList(serviceBullets),
      },
    ],
    faqs: variant?.faqs
      ? variant.faqs.map((faq) => ({ ...faq }))
      : [
          {
            question: 'Are your USPS prices the same as the Post Office?',
            answer:
              'We offer competitive pricing on all USPS services, often matching retail rates for convenience. Plus we can compare rates across UPS, FedEx, and DHL so you always get the best option.',
          },
          {
            question: 'Can I rent a mailbox here?',
            answer: `Yes! We offer secure private mailbox rentals with real street addresses at 7554 Fredle Drive ${d} perfect for ${city} residents and businesses.`,
          },
          {
            question: 'Do you offer Certified Mail?',
            answer:
              'Yes, we can help you send letters via Certified Mail with Return Receipt, just like the Post Office.',
          },
          {
            question: `How far is Mailbox Plus from ${city}?`,
            answer: `Mailbox Plus is located at 7554 Fredle Drive in Concord Township, just ${driveMinutes} minutes from ${city}. We serve the entire Lake County area.`,
          },
        ],
    cta: {
      title: `Visit Us ${d} ${city} Is Just Minutes Away`,
      subtitle:
        'One counter, four carriers, and all the services you need. No appointment necessary.',
      buttonText: 'Get Directions',
      buttonLink: '/contact-us',
    },
  };
}

function buildDropOffCarrierOutput(options: {
  params: ResolvedParams;
  effectiveImagePath: string;
  defaultImage: string;
  schemaName: string;
  serviceName: string;
  pageTitle: string;
  metaDescription: string;
  keywords: string;
  heroTitle: string;
  introSection: { heading: string; body: string };
  faqs?: FAQ[];
}): CarrierTemplateOutput {
  const { params, effectiveImagePath, introSection } = options;
  const { city, distanceMiles, highwayRoutes } = params;

  return {
    category: 'pack-ship',
    defaultImage: options.defaultImage,
    defaultImageDescription: `Mailbox Plus shipping service for ${city} customers`,
    schemaName: options.schemaName,
    serviceName: options.serviceName,
    pageTitle: options.pageTitle,
    metaDescription: options.metaDescription,
    keywords: options.keywords,
    heroTitle: options.heroTitle,
    heroSubtitle: `Authorized FedEx, UPS, USPS, and DHL drop-off and shipping near ${city}. In and out fast.`,
    features: cloneFeatures(SHARED_DROP_OFF_FEATURES),
    content: [
      introSection,
      buildHowItWorksSection(city, effectiveImagePath),
      buildDontSettleSection(city, distanceMiles, highwayRoutes),
      buildWhatToExpectSection(true),
    ],
    faqs: options.faqs ?? buildStandardDropOffFaqs(city, distanceMiles),
    cta: { ...DEFAULT_CTA },
  };
}

function buildCarrierTemplate(
  input: CompetitiveServiceInput,
  params: ResolvedParams,
  effectiveImagePath: string
): CarrierTemplateOutput {
  const { carrier } = input;
  const { city, citySlug, distanceMiles, highwayRoutes } = params;
  const prep = input.preposition ?? 'in';

  switch (carrier) {
    case 'fedex-drop-off': {
      const tagline = input.tagline ?? 'Authorized Location Near You';
      const heroTitle = `FedEx Drop-Off ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const displayTitle = input.shortTitle
        ? `FedEx Drop-Off in ${city} | Mailbox Plus`
        : fullTitle;
      const introRoutes = input.introRoutes ?? highwayRoutes;

      return buildDropOffCarrierOutput({
        params,
        effectiveImagePath,
        defaultImage: `/articles/pack-ship/fedex-drop-off-${citySlug}-featured.webp`,
        schemaName: fullTitle,
        serviceName: displayTitle,
        pageTitle: displayTitle,
        metaDescription: `Looking for a FedEx drop-off location near ${city}, OH? Mailbox Plus is an authorized FedEx ShipCenter on Fredle Drive — in and out fast.`,
        keywords: `FedEx drop-off ${city}, ${city} FedEx shipping, Mailbox Plus Concord`,
        heroTitle,
        introSection: {
          heading: `FedEx Drop-Off & Shipping in ${city}`,
          body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">Need to <a href="/pack-ship/fedex-shipping" class="text-[var(--color-primary)] hover:underline">drop off a FedEx package</a> or ship something from ${city}? Mailbox Plus on Fredle Drive in Concord Township is your authorized FedEx ShipCenter — just ${distanceMiles} miles from ${city} near ${introRoutes}.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">Skip the corporate FedEx Office lines. Same FedEx service, same tracking, same reliability — with a shorter wait and local service.</p>`,
        },
        faqs: [
          SHARED_FAQ_ITEMS.distance(city, distanceMiles),
          SHARED_FAQ_ITEMS.preLabeled(),
          {
            question: "Can I drop off FedEx packages that weren't printed here?",
            answer:
              "Absolutely. Bring any pre-labeled FedEx package and we'll scan it, provide a receipt, and get it into the FedEx system.",
          },
          {
            question: 'Do you offer FedEx packing services?',
            answer:
              'Yes. We offer professional packing for FedEx shipments, with proper cushioning, boxes, and tape to ensure your package arrives safely.',
          },
          SHARED_FAQ_ITEMS.whatToBring(),
          SHARED_FAQ_ITEMS.bestTime(),
        ],
      });
    }

    case 'happy-returns': {
      const tagline = input.tagline ?? 'Fast & Easy';
      const heroTitle = `Happy Returns Drop-Off ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const linkedServiceName = `<a href="/happy-returns" class="text-[var(--color-primary)] hover:underline">Happy Returns</a> Drop-Off ${prep} ${city} — ${tagline} | Mailbox Plus`;

      return buildDropOffCarrierOutput({
        params,
        effectiveImagePath,
        defaultImage: `/articles/pack-ship/happy-returns-${citySlug}-featured.webp`,
        schemaName: fullTitle,
        serviceName: linkedServiceName,
        pageTitle: input.shortTitle
          ? `Happy Returns Drop-Off in ${city} | Mailbox Plus`
          : fullTitle,
        metaDescription: `Need a Happy Returns drop-off location near ${city}, OH? Mailbox Plus accepts Happy Returns, FedEx Easy Returns, and pre-labeled returns for all carriers.`,
        keywords: `Happy Returns ${city}, return drop-off ${city}, Mailbox Plus Concord`,
        heroTitle,
        introSection: {
          heading: `Return Drop-Off in ${city} — Fast & Easy`,
          body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">Need to drop off a return from ${city}? Mailbox Plus handles Happy Returns, FedEx Easy Returns, and pre-labeled returns for all carriers — one stop, done.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">No running between different stores for different return types. Bring your package to Fredle Drive and we'll take care of it.</p>`,
        },
      });
    }

    case 'ups-drop-off': {
      const tagline = input.tagline ?? 'In & Out Fast';
      const heroTitle = `UPS Drop-Off ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const displayTitle = input.shortTitle ? `UPS Drop-Off in ${city} | Mailbox Plus` : fullTitle;

      return buildDropOffCarrierOutput({
        params,
        effectiveImagePath,
        defaultImage: `/articles/pack-ship/ups-drop-off-${citySlug}-featured.webp`,
        schemaName: fullTitle,
        serviceName: displayTitle,
        pageTitle: displayTitle,
        metaDescription: `Need a UPS drop-off near ${city}, OH? Drop pre-labeled UPS packages at Mailbox Plus on Fredle Drive — no waiting in franchise lines.`,
        keywords: `UPS drop-off ${city}, ${city} UPS shipping, Mailbox Plus Concord`,
        heroTitle,
        introSection: buildPackageDropOffIntroSection(city),
      });
    }

    case 'dhl-drop-off': {
      const tagline = input.tagline ?? 'Quick & Easy';
      const heroTitle = `DHL Drop-Off ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const displayTitle = input.shortTitle ? `DHL Drop-Off in ${city} | Mailbox Plus` : fullTitle;

      return buildDropOffCarrierOutput({
        params,
        effectiveImagePath,
        defaultImage: `/articles/pack-ship/dhl-drop-off-${citySlug}-featured.webp`,
        schemaName: fullTitle,
        serviceName: displayTitle,
        pageTitle: displayTitle,
        metaDescription: `Need a DHL drop-off near ${city}, OH? Mailbox Plus accepts DHL Express packages — also FedEx, UPS, and USPS at one counter.`,
        keywords: `DHL drop-off ${city}, ${city} DHL shipping, Mailbox Plus Concord`,
        heroTitle,
        introSection: buildPackageDropOffIntroSection(city),
      });
    }

    case 'fedex-office-alternative': {
      const tagline = input.tagline ?? '4 Carriers, 1 Counter';
      const heroTitle = `FedEx Office Alternative ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const shortTitleText = `FedEx Office Alternative in ${city} | Mailbox Plus`;
      const displayTitle = input.shortTitle === false ? fullTitle : shortTitleText;

      return {
        category: 'pack-ship',
        defaultImage: `/articles/pack-ship/fedex-office-alternative-${citySlug}-featured.webp`,
        defaultImageDescription: `Mailbox Plus shipping service for ${city} customers`,
        schemaName: fullTitle,
        serviceName: displayTitle,
        pageTitle: displayTitle,
        metaDescription: `Looking for a FedEx Office alternative near ${city}, OH? Mailbox Plus offers FedEx, UPS, USPS, and DHL — plus printing, notary, and mailbox rentals.`,
        keywords: `FedEx Office alternative ${city}, ${city} shipping services, Mailbox Plus Concord`,
        heroTitle,
        heroSubtitle: `Authorized FedEx, UPS, USPS, and DHL drop-off and shipping near ${city}. In and out fast.`,
        features: cloneFeatures(FEDEX_OFFICE_ALT_FEATURES),
        content: [
          {
            heading: `A Better Option Than the Big Box Store Near ${city}`,
            body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">If you're searching for a FedEx Office, UPS Store, or similar chain near ${city}, you already know what to expect — single-carrier service, franchise pricing, and unpredictable wait times.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">Mailbox Plus is different. We're an <a href="/pack-ship/fedex-shipping" class="text-[var(--color-primary)] hover:underline">authorized FedEx ShipCenter</a> with <a href="/copy-print" class="text-[var(--color-primary)] hover:underline">professional printing</a>, packing, notary, and mailbox rentals — but unlike the chains, we also ship <strong>UPS, USPS, and DHL</strong>. Compare rates. Pick the best carrier. All at one counter.</p>`,
          },
          {
            heading: `Why ${city} Customers Choose Mailbox Plus`,
            body: `<div class="grid md:grid-cols-2 gap-6 mb-8"><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">Multi-Carrier Choice</h4><p class="text-sm text-[var(--color-text-secondary)]">FedEx, UPS, USPS, DHL — compare rates at one counter. No chain store can match that.</p></div><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">Shorter Wait Times</h4><p class="text-sm text-[var(--color-text-secondary)]">Locally owned means we move faster. No corporate bureaucracy.</p></div><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">Full Service Center</h4><p class="text-sm text-[var(--color-text-secondary)]">Mailboxes, notary, printing, packing — everything in one trip.</p></div><div class="p-6 bg-[var(--color-bg-secondary)] rounded-2xl border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2">Locally Owned</h4><p class="text-sm text-[var(--color-text-secondary)]">Part of the Concord Township community since day one.</p></div></div>`,
          },
          buildDontSettleSection(city, distanceMiles, highwayRoutes),
          buildWhatToExpectSection(false),
        ],
        faqs: [
          SHARED_FAQ_ITEMS.distance(city, distanceMiles),
          SHARED_FAQ_ITEMS.preLabeled(),
          {
            question: 'Do you offer printing and notary services?',
            answer:
              'Yes — full-service printing, copying, and a commissioned notary public on-site during all business hours. No appointment needed for notary.',
          },
          {
            question: 'Are your prices competitive with the chain stores?',
            answer:
              "Yes. We match retail carrier rates and often beat franchise pricing because we're locally owned with lower overhead. Plus, we can compare rates across all four carriers so you always get the best option.",
          },
          SHARED_FAQ_ITEMS.whatToBring(),
          SHARED_FAQ_ITEMS.bestTime(),
        ],
        cta: { ...DEFAULT_CTA },
      };
    }

    case 'ups-store-alternative':
      return buildUpsStoreAlternativeTemplate(params, input.upsStoreVariant);

    case 'pack-and-ship': {
      const tagline = input.tagline ?? `Drop Off or Ship From ${city}, OH`;
      const heroTitle = `Pack & Ship ${prep} ${city} — ${tagline}`;
      const fullTitle = `${heroTitle} | Mailbox Plus`;
      const displayTitle = input.shortTitle ? `Pack & Ship in ${city} | Mailbox Plus` : fullTitle;

      return buildDropOffCarrierOutput({
        params,
        effectiveImagePath,
        defaultImage: '/articles/pack-ship/dhl-drop-off-chardon-featured.webp',
        schemaName: fullTitle,
        serviceName: displayTitle,
        pageTitle: displayTitle,
        metaDescription: `Need pack and ship services near ${city}, OH? Mailbox Plus is your authorized FedEx, UPS, USPS, and DHL drop-off and shipping center.`,
        keywords: `pack and ship ${city} OH, ${city} OH shipping, Mailbox Plus Concord`,
        heroTitle,
        introSection: buildPackageDropOffIntroSection(city),
      });
    }

    case 'post-office-alternative':
      return buildPostOfficeAlternativeTemplate(params, input.postOfficeVariant);
  }
}

function defaultCarrierImage(carrier: CompetitiveCarrierType, citySlug: string): string {
  switch (carrier) {
    case 'fedex-drop-off':
    case 'happy-returns':
    case 'ups-drop-off':
    case 'dhl-drop-off':
    case 'fedex-office-alternative':
      return `/articles/pack-ship/${carrier}-${citySlug}-featured.webp`;
    case 'ups-store-alternative':
      return '/articles/pack-ship/ups-drop-off-mentor-featured.webp';
    case 'pack-and-ship':
    case 'post-office-alternative':
      return '/articles/pack-ship/dhl-drop-off-chardon-featured.webp';
  }
}

/**
 * Shared competitive service factory builder.
 * Generates complete `Service` configurations with valid `ImageObject` structured data,
 * multi-carrier features, municipal content blocks, and FAQs from minimal municipal parameters.
 */
export function createCompetitiveService(input: CompetitiveServiceInput): Service {
  const params = resolveMunicipalParams(input);
  const { overrides } = input;

  const baseRouteSlug = input.routeSlug ?? `${input.carrier}-${params.citySlug}`;
  const normalizedRoute = baseRouteSlug.replace(/^\/+|\/+$/g, '');
  const resolvedImagePath =
    overrides?.ogImage ?? input.imagePath ?? defaultCarrierImage(input.carrier, params.citySlug);

  const tpl = buildCarrierTemplate(input, params, resolvedImagePath);

  const schemaName = input.schemaName ?? tpl.schemaName;
  const imageDescription = input.imageDescription ?? tpl.defaultImageDescription;

  const headJsonLd =
    overrides?.headJsonLd ??
    getImageObjectSchema({
      contentUrl: resolvedImagePath,
      name: schemaName,
      description: imageDescription,
    });

  const hasExplicitInternalLinkOverride = Boolean(overrides && 'internalLink' in overrides);
  const internalLink = hasExplicitInternalLinkOverride
    ? overrides?.internalLink
    : cloneInternalLink(INTERNAL_LINK_BY_CARRIER[input.carrier]);

  const baseService: Service = {
    id: normalizedRoute,
    ...(internalLink !== undefined ? { internalLink } : {}),
    ogImage: resolvedImagePath,
    headJsonLd,
    category: tpl.category,
    city: params.city,
    serviceName: tpl.serviceName,
    slug: `/${normalizedRoute}`,
    canonicalUrl: `/${normalizedRoute}/`,
    pageTitle: tpl.pageTitle,
    metaDescription: tpl.metaDescription,
    keywords: tpl.keywords,
    heroTitle: tpl.heroTitle,
    heroSubtitle: tpl.heroSubtitle,
    ...(tpl.heroImage ? { heroImage: tpl.heroImage } : {}),
    features: tpl.features,
    content: tpl.content,
    faqs: tpl.faqs,
    aggregateRating: { ...DEFAULT_RATING },
    cta: tpl.cta,
    hideCarrierLogos: true,
  };

  if (!overrides) {
    return baseService;
  }

  const merged: Service = {
    ...baseService,
    ...overrides,
    headJsonLd: overrides.headJsonLd ?? headJsonLd,
  };

  if (hasExplicitInternalLinkOverride && overrides.internalLink === undefined) {
    delete merged.internalLink;
  }

  return merged;
}
