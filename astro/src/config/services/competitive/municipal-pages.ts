import type { Service } from '../../../types/services';
import {
  buildDontSettleSection,
  buildHowItWorksSection,
  buildWhatToExpectSection,
  createCompetitiveService,
  SHARED_FAQ_ITEMS,
  type CompetitiveServiceInput,
  type LakeCountyMunicipality,
  type PostOfficeVariantOptions,
  type UpsStoreVariantOptions,
} from './factory';

type MunicipalDropOffEntry = Omit<CompetitiveServiceInput, 'carrier' | 'municipality'> & {
  municipality: LakeCountyMunicipality;
};

const FEDEX_DROP_OFF_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Willoughby',
    shortTitle: true,
    introRoutes: 'I-90, SR 2, and SR-44',
  },
  {
    municipality: 'Mentor',
    shortTitle: true,
    schemaName: 'Skip the FedEx Office Line — FedEx Drop-Off in Mentor | Mailbox Plus',
    overrides: {
      heroTitle: 'Skip the FedEx Office Line — FedEx Drop-Off in Mentor',
      metaDescription:
        'FedEx drop-off near Mentor, OH without the corporate lines. Mailbox Plus in Concord Township is your authorized FedEx ShipCenter.',
    },
  },
  {
    municipality: 'Painesville',
    tagline: 'Quick, Local, Reliable',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Need a FedEx drop-off near Painesville, OH? Mailbox Plus is just minutes away with authorized FedEx shipping and drop-off service.',
    },
  },
  {
    municipality: 'Eastlake',
    preposition: 'Near',
    tagline: 'Quick & Easy',
    overrides: {
      metaDescription:
        'Need a FedEx drop-off near Eastlake, OH? Mailbox Plus in Concord Township is your authorized FedEx ShipCenter — fast, local, reliable.',
    },
  },
  {
    municipality: 'Kirtland',
    preposition: 'Near',
    tagline: 'Minutes Away',
    overrides: {
      metaDescription:
        'Looking for a FedEx drop-off near Kirtland, OH? Mailbox Plus is just 4 miles away on Fredle Drive in Concord Township.',
    },
  },
  {
    municipality: 'Chardon',
    preposition: 'Near',
    tagline: 'Local Alternative',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Need a FedEx drop-off near Chardon, OH? Mailbox Plus in Concord Township handles FedEx shipments with shorter waits and local service.',
    },
  },
  {
    municipality: 'Madison',
    preposition: 'Near',
    tagline: 'Worth the Drive',
    overrides: {
      metaDescription:
        'FedEx drop-off near Madison, OH. Mailbox Plus in Concord Township offers authorized FedEx shipping with friendly local service — 18 miles, worth it.',
    },
  },
  {
    municipality: 'Fairport Harbor',
    preposition: 'Near',
    tagline: 'Local Service',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Looking for a FedEx drop-off near Fairport Harbor, OH? Mailbox Plus handles FedEx, UPS, USPS, and DHL — all at one counter.',
    },
  },
];

const HAPPY_RETURNS_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Willoughby',
    tagline: 'Fast & Easy',
    shortTitle: true,
  },
  {
    municipality: 'Mentor',
    tagline: 'One Stop',
    overrides: {
      metaDescription:
        'Happy Returns drop-off near Mentor, OH. Mailbox Plus handles Happy Returns, FedEx Easy Returns, and all carrier returns at one counter.',
    },
  },
  {
    municipality: 'Painesville',
    tagline: 'Quick & Local',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Looking for a Happy Returns drop-off near Painesville, OH? Mailbox Plus on Fredle Drive handles returns fast — just minutes away.',
    },
  },
  {
    municipality: 'Eastlake',
    preposition: 'Near',
    tagline: 'No Hassle',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Happy Returns drop-off near Eastlake, OH. Bring your QR code or pre-labeled return to Mailbox Plus — in and out fast.',
    },
  },
  {
    municipality: 'Kirtland',
    preposition: 'Near',
    tagline: 'Minutes Away',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Need a Happy Returns drop-off near Kirtland, OH? Mailbox Plus is just 4 miles away on Fredle Drive in Concord Township.',
    },
  },
  {
    municipality: 'Chardon',
    preposition: 'Near',
    tagline: 'Local Service',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Happy Returns drop-off near Chardon, OH. Mailbox Plus handles all your returns — Happy Returns, FedEx Easy Returns, and carrier drop-offs.',
    },
  },
  {
    municipality: 'Madison',
    preposition: 'Near',
    tagline: 'Worth the Drive',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Need a Happy Returns drop-off near Madison, OH? Mailbox Plus in Concord Township handles returns for Happy Returns, FedEx, UPS, and USPS.',
    },
  },
  {
    municipality: 'Fairport Harbor',
    preposition: 'Near',
    tagline: 'Easy Returns',
    shortTitle: true,
    overrides: {
      metaDescription:
        'Looking for a Happy Returns drop-off near Fairport Harbor, OH? Mailbox Plus handles returns for all carriers at one counter.',
    },
  },
];

const UPS_DROP_OFF_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Willoughby',
    tagline: 'In & Out Fast',
  },
  {
    municipality: 'Mentor',
    tagline: 'Quick & Easy',
    overrides: {
      metaDescription:
        'Looking for a UPS drop-off near Mentor, OH? Mailbox Plus accepts pre-labeled UPS packages at one counter — also FedEx, USPS, and DHL.',
    },
  },
  {
    municipality: 'Eastlake',
    preposition: 'Near',
    tagline: 'No Waiting',
    overrides: {
      metaDescription:
        'UPS drop-off near Eastlake, OH. Bring your pre-labeled UPS package to Mailbox Plus — in and out fast, just off SR 2.',
    },
  },
  {
    municipality: 'Kirtland',
    preposition: 'Near',
    tagline: 'Minutes Away',
    overrides: {
      metaDescription:
        'Need a UPS drop-off near Kirtland, OH? Mailbox Plus is just 4 miles away on Fredle Drive — drop UPS, FedEx, USPS, and DHL.',
    },
  },
  {
    municipality: 'Chardon',
    preposition: 'Near',
    tagline: 'Local & Fast',
    overrides: {
      metaDescription:
        'Looking for a UPS drop-off near Chardon, OH? Mailbox Plus handles UPS, FedEx, USPS, and DHL — just off SR 44 near Concord Township.',
    },
  },
  {
    municipality: 'Madison',
    preposition: 'Near',
    tagline: 'Worth the Drive',
    overrides: {
      metaDescription:
        'Need a UPS drop-off near Madison, OH? Mailbox Plus in Concord Township accepts UPS packages — just off I-90, 18 miles from Madison.',
    },
  },
];

const DHL_DROP_OFF_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Willoughby',
    tagline: 'Quick & Easy',
  },
  {
    municipality: 'Mentor',
    tagline: 'In & Out Fast',
    overrides: {
      metaDescription:
        'Looking for a DHL drop-off near Mentor, OH? Drop DHL Express packages at Mailbox Plus — all carriers accepted, no franchise wait.',
    },
  },
  {
    municipality: 'Painesville',
    tagline: 'Local & Fast',
    overrides: {
      metaDescription:
        'Need a DHL drop-off near Painesville, OH? Mailbox Plus handles DHL Express — and FedEx, UPS, USPS — all at one counter.',
    },
  },
  {
    municipality: 'Eastlake',
    preposition: 'Near',
    tagline: 'No Hassle',
    overrides: {
      metaDescription:
        'DHL drop-off near Eastlake, OH. Bring your pre-labeled DHL package to Mailbox Plus — in and out fast, near SR 2.',
    },
  },
  {
    municipality: 'Kirtland',
    preposition: 'Near',
    tagline: 'Minutes Away',
    overrides: {
      metaDescription:
        'Need a DHL drop-off near Kirtland, OH? Mailbox Plus is just 4 miles away on Fredle Drive — DHL, FedEx, UPS, USPS accepted.',
    },
  },
  {
    municipality: 'Chardon',
    preposition: 'Near',
    tagline: 'Easy Drop',
    overrides: {
      metaDescription:
        'Looking for a DHL drop-off near Chardon, OH? Mailbox Plus handles DHL Express — just off SR 44 in Concord Township.',
    },
  },
  {
    municipality: 'Madison',
    preposition: 'Near',
    tagline: 'Worth the Drive',
    overrides: {
      metaDescription:
        'Need a DHL drop-off near Madison, OH? Mailbox Plus accepts DHL Express packages — just off I-90, 18 miles from Madison.',
    },
  },
  {
    municipality: 'Fairport Harbor',
    preposition: 'Near',
    tagline: 'Fast Service',
    shortTitle: true,
    overrides: {
      metaDescription:
        'DHL drop-off near Fairport Harbor, OH. Drop your DHL Express package at Mailbox Plus — also FedEx, UPS, USPS at one counter.',
    },
  },
];

const FEDEX_OFFICE_ALT_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Willoughby',
    tagline: '4 Carriers, 1 Counter',
  },
  {
    municipality: 'Mentor',
    tagline: 'Compare All 4 Carriers',
    overrides: {
      metaDescription:
        'Looking for a FedEx Office alternative near Mentor, OH? Mailbox Plus has FedEx, UPS, USPS, and DHL — plus packing, printing, and notary services.',
    },
  },
  {
    municipality: 'Painesville',
    tagline: 'More Options, Less Wait',
    imagePath: '/articles/pack-ship/fedex-office-alternative-mentor-featured.webp',
    overrides: {
      metaDescription:
        'Need a FedEx Office alternative near Painesville, OH? Mailbox Plus offers authorized FedEx shipping plus UPS, USPS, and DHL — all at one counter.',
    },
  },
  {
    municipality: 'Eastlake',
    preposition: 'Near',
    tagline: 'Smarter Choice',
    overrides: {
      metaDescription:
        'Looking for a FedEx Office alternative near Eastlake, OH? Mailbox Plus does everything FedEx Office does — plus UPS, USPS, DHL, mailboxes, and notary.',
    },
  },
  {
    municipality: 'Kirtland',
    preposition: 'Near',
    tagline: 'Local & Fast',
    overrides: {
      metaDescription:
        'Need a FedEx Office alternative near Kirtland, OH? Mailbox Plus is 4 miles away with FedEx, UPS, USPS, DHL, printing, and notary services.',
    },
  },
  {
    municipality: 'Chardon',
    preposition: 'Near',
    tagline: 'More Choices',
    imagePath: '/articles/pack-ship/fedex-office-alternative-mentor-featured.webp',
    overrides: {
      metaDescription:
        'Looking for a FedEx Office alternative near Chardon, OH? Mailbox Plus ships with all 4 carriers — same FedEx service, more options, shorter lines.',
    },
  },
  {
    municipality: 'Madison',
    preposition: 'Near',
    tagline: 'Worth the Drive',
    overrides: {
      metaDescription:
        'Need a FedEx Office alternative near Madison, OH? Mailbox Plus offers FedEx, UPS, USPS, and DHL — plus printing, mailboxes, and notary — all locally owned.',
    },
  },
  {
    municipality: 'Fairport Harbor',
    preposition: 'Near',
    tagline: 'Better Service',
    overrides: {
      metaDescription:
        'Looking for a FedEx Office alternative near Fairport Harbor, OH? Mailbox Plus does FedEx, UPS, USPS, and DHL — one counter, locally owned.',
    },
  },
];

const PACK_AND_SHIP_ENTRIES: ReadonlyArray<MunicipalDropOffEntry> = [
  {
    municipality: 'Madison',
    overrides: {
      metaDescription:
        'Need pack and ship services near Madison, OH 44057? Mailbox Plus is your authorized FedEx, UPS, USPS, and DHL drop-off and shipping center.',
    },
  },
  {
    municipality: 'Kirtland',
  },
  {
    municipality: 'Willoughby',
  },
];

const POST_OFFICE_ALT_ENTRIES: ReadonlyArray<{
  municipality: LakeCountyMunicipality;
  metaDescription?: string;
  postOfficeVariant: PostOfficeVariantOptions;
}> = [
  {
    municipality: 'Eastlake',
    metaDescription:
      'Eastlake has no UPS Store or FedEx. Mailbox Plus is your Post Office Alternative with all 4 carriers, just 10 minutes away. Walk-in notary available.',
    postOfficeVariant: {
      dash: '---',
      heroSubtitle:
        'Manufacturing hub --- Parker Hannifin, PCC Airfoils, Conn-Selmer. No UPS Store, no FedEx Office. Only a UPS drop box. Industrial shipping needs underserved.',
      introLeadParagraph:
        "Tired of waiting in line at the Eastlake Post Office? Eastlake is a manufacturing hub --- home to Parker Hannifin, PCC Airfoils, Conn-Selmer, and Voestalpine --- yet there's no UPS Store, no FedEx Office, and only a single UPS drop box in town.",
      introSecondParagraph:
        'Mailbox Plus is the premier <a href="/pack-ship/usps-services" class="text-[var(--color-primary)] hover:underline"><strong>Post Office alternative for Eastlake, Ohio</strong></a>. We offer <strong>USPS, UPS, FedEx, and DHL</strong> shipping from one counter --- so whether you\'re shipping industrial prototypes, musical instruments, or certified documents, you get the best carrier and the best rate. Just 10 minutes from Eastlake.',
      whyBullets: [
        '<strong>Faster Service:</strong> Quick, efficient transactions --- no post office lines, no waiting.',
        '<strong>Multi-Carrier Choice:</strong> UPS, FedEx, DHL alongside USPS --- compare rates at one counter.',
        '<strong>Convenient Location:</strong> Just 10 minutes from Eastlake at 7554 Fredle Drive in Concord Township.',
        '<strong>Extended Hours:</strong> Open when the Eastlake Post Office may be closed --- perfect for shift workers.',
      ],
    },
  },
  {
    municipality: 'Fairport Harbor',
    metaDescription:
      'Fairport Harbor Post Office closes at 4:30PM. Mailbox Plus is your Post Office Alternative with all 4 carriers — open later, walk-in notary, faster service.',
    postOfficeVariant: {
      dash: '\u2014',
      heroSubtitle:
        'Lake Erie village \u2014 seasonal tourism doubles population. Post office has limited hours (8:30-4:30). Only USPS available. No UPS Store or FedEx.',
      introLeadParagraph:
        "Fairport Harbor is a charming Lake Erie village where the population doubles in summer \u2014 but the local post office closes at 4:30 PM and only offers USPS. There's no UPS Store, no FedEx Office, and no multi-carrier shipping option in town.",
      introSecondParagraph:
        'Mailbox Plus is your full-service <a href="/pack-ship/usps-services" class="text-[var(--color-primary)] hover:underline"><strong>Post Office alternative in Fairport Harbor, Ohio</strong></a>. We offer <strong>USPS, UPS, FedEx, and DHL</strong> shipping from one counter \u2014 plus walk-in notary, stamp sales, printing, and private mailbox rentals with seasonal mail holding. Just 12 minutes from Fairport Harbor at 7554 Fredle Drive.',
      whyBullets: [
        '<strong>Faster Service:</strong> Quick, efficient transactions \u2014 no post office lines, no waiting.',
        '<strong>Multi-Carrier Choice:</strong> UPS, FedEx, DHL alongside USPS \u2014 compare rates at one counter.',
        '<strong>Convenient Location:</strong> Just 12 minutes from Fairport Harbor at 7554 Fredle Drive.',
        '<strong>Extended Hours:</strong> Open after the Fairport Harbor Post Office closes at 4:30 PM.',
      ],
      certifiedMailDetail: 'for important legal and business documents.',
      privateMailboxDetail:
        "\u2014 with seasonal mail holding for Fairport Harbor's summer residents.",
      fourthServiceBullet:
        '<strong>Stamp Sales, Walk-in Notary, Printing & Packing Supplies</strong> \u2014 all the services you need in one trip.',
      faqs: [
        {
          question: 'Are your USPS prices the same as the Post Office?',
          answer:
            'We offer competitive pricing on all USPS services, often matching retail rates for convenience. We also compare rates across UPS, FedEx, and DHL so you always get the best option.',
        },
        {
          question: 'Can I rent a mailbox here?',
          answer:
            "Yes! We offer secure private mailbox rentals with real street addresses at 7554 Fredle Drive \u2014 and we can hold your mail during the off-season if you're a seasonal Fairport Harbor resident.",
        },
        {
          question: 'Do you offer Certified Mail?',
          answer:
            'Yes, we can help you send letters via Certified Mail with Return Receipt, just like the Post Office.',
        },
        {
          question: "Can you hold my mail while I'm away for the season?",
          answer:
            "Yes! If you rent a private mailbox with us, we can hold your mail while you're away and forward it when needed \u2014 perfect for seasonal Fairport Harbor residents.",
        },
      ],
    },
  },
  {
    municipality: 'Madison',
    metaDescription:
      'Madison has no shipping store. Mailbox Plus is your Post Office Alternative with all 4 carriers and mailbox rentals — just 15 minutes away in Concord.',
    postOfficeVariant: {
      dash: '---',
      heroSubtitle:
        'Easternmost Lake County town --- rural, 91% homeownership. No UPS Store, no FedEx Office. Only a post office and a single UPS drop box. Agricultural shipping needs.',
      introLeadParagraph:
        "Madison is the easternmost town in Lake County --- a rural community with 91% homeownership, rolling farmland, and no dedicated shipping store. The local post office is limited, and there's no UPS Store or FedEx Office anywhere nearby.",
      introSecondParagraph:
        'Mailbox Plus is your full-service <a href="/pack-ship/usps-services" class="text-[var(--color-primary)] hover:underline"><strong>Post Office alternative in Madison, Ohio</strong></a>. We offer <strong>USPS, UPS, FedEx, and DHL</strong> shipping from one counter --- plus stamp sales, walk-in notary, packing supplies, and private mailbox rentals. Just 15 minutes from Madison at 7554 Fredle Drive in Concord Township.',
      whyBullets: [
        '<strong>Faster Service:</strong> Quick, efficient transactions --- no post office lines, no waiting.',
        '<strong>Multi-Carrier Choice:</strong> UPS, FedEx, DHL alongside USPS --- compare rates at one counter.',
        '<strong>Convenient Location:</strong> Just 15 minutes from Madison at 7554 Fredle Drive.',
        '<strong>Extended Hours:</strong> Open when the Madison Post Office may be closed --- more time to get things done.',
      ],
      certifiedMailDetail: 'for important documents and legal correspondence.',
      fourthServiceBullet:
        '<strong>Moving Supplies, Notary, Printing & Stamp Sales</strong> --- everything you need for a smooth move or errand run.',
      faqs: [
        {
          question: 'Are your USPS prices the same as the Post Office?',
          answer:
            'We offer competitive pricing on all USPS services, often matching retail rates for convenience. Plus we compare rates across UPS, FedEx, and DHL so you always get the best option.',
        },
        {
          question: 'Can I rent a mailbox here?',
          answer:
            'Yes! We offer secure private mailbox rentals with real street addresses at 7554 Fredle Drive --- ideal for Madison residents who want a mailing address closer to town.',
        },
        {
          question: 'Do you offer Certified Mail?',
          answer:
            'Yes, we can help you send letters via Certified Mail with Return Receipt, just like the Post Office.',
        },
        {
          question: 'How far is Mailbox Plus from Madison?',
          answer:
            'Mailbox Plus is located at 7554 Fredle Drive in Concord Township, just 15 minutes from Madison. We serve the entire Lake County area.',
        },
      ],
    },
  },
  {
    municipality: 'Willoughby',
    postOfficeVariant: {
      dash: '---',
      fasterServiceFeature: 'Quick, efficient transactions --- no long lines, no waiting.',
      heroSubtitle:
        'Has both UPS Store and FedEx Office --- but both are corporate franchises. Differentiators: walk-in notary (vs by appointment), 4-carrier comparison, personal service, no long lines.',
      introLeadParagraph:
        "Willoughby has both a UPS Store and a FedEx Office --- but they're corporate franchises with single-carrier service, appointment-only notary, and unpredictable wait times. The Willoughby Post Office has the usual long lines and limited hours.",
      introSecondParagraph:
        'Mailbox Plus is your full-service <a href="/pack-ship/usps-services" class="text-[var(--color-primary)] hover:underline"><strong>Post Office alternative in Willoughby, Ohio</strong></a>. We offer <strong>USPS, UPS, FedEx, and DHL</strong> from one counter --- plus a walk-in notary available during all business hours (no appointment needed), stamp sales, printing, and private mailbox rentals. Just 6 minutes from Willoughby at 7554 Fredle Drive in Concord Township.',
      whyBullets: [
        '<strong>Faster Service:</strong> Quick, efficient transactions --- no long lines at the Post Office.',
        '<strong>Multi-Carrier Choice:</strong> UPS, FedEx, DHL alongside USPS --- the UPS Store and FedEx Office can only ship their own carrier.',
        '<strong>Walk-in Notary:</strong> No appointment needed --- unlike the UPS Store in Willoughby, our notary is available during all business hours.',
        '<strong>Convenient Location:</strong> Just 6 minutes from Willoughby at 7554 Fredle Drive --- often faster than driving across town to the UPS Store.',
      ],
      certifiedMailDetail: 'for legal, business, and official correspondence.',
      fourthServiceBullet:
        '<strong>Walk-in Notary, Stamp Sales, Printing & Packing Supplies</strong> --- everything you need, no appointment necessary.',
      faqs: [
        {
          question: 'Are your USPS prices the same as the Post Office?',
          answer:
            'We offer competitive pricing on all USPS services, often matching retail rates for convenience. And unlike the UPS Store, we can compare rates across all four carriers so you always get the best option.',
        },
        {
          question: 'Can I rent a mailbox here?',
          answer:
            'Yes! We offer secure private mailbox rentals with real street addresses at 7554 Fredle Drive.',
        },
        {
          question: 'Do I need an appointment for notary services?',
          answer:
            'No! Unlike the UPS Store in Willoughby, our notary is walk-in during all business hours --- no appointment needed.',
        },
        {
          question: 'How does Mailbox Plus compare to the UPS Store in Willoughby?',
          answer:
            'The UPS Store ships only UPS. We ship USPS, UPS, FedEx, and DHL from one counter, so you can compare rates and choose the best carrier. Plus our notary is walk-in (theirs is by appointment), and we offer personalized local service instead of corporate franchise service.',
        },
      ],
    },
  },
];

const UPS_STORE_ALT_ENTRIES: ReadonlyArray<{
  municipality: LakeCountyMunicipality;
  upsStoreVariant: UpsStoreVariantOptions;
}> = [
  {
    municipality: 'Chardon',
    upsStoreVariant: {
      closestStoreCity: 'Mentor',
      closestStoreMiles: 12,
      concordMiles: 15,
      driveMinutes: 20,
    },
  },
  {
    municipality: 'Eastlake',
    upsStoreVariant: {
      hasLocalStore: true,
      corridorLabel: 'Vine Street',
      corridorPhrase: 'The UPS Store on Vine Street',
      milesFromCorridor: 7,
      driveMinutes: 10,
    },
  },
  {
    municipality: 'Fairport Harbor',
    upsStoreVariant: {
      closestStoreCity: 'Willoughby',
      closestStoreMiles: 8,
      concordMiles: 11,
      driveMinutes: 15,
      omitStateInPageTitle: true,
    },
  },
  {
    municipality: 'Kirtland',
    upsStoreVariant: {
      closestStoreCity: 'Willoughby',
      closestStoreMiles: 5,
      concordMiles: 6,
      driveMinutes: 10,
    },
  },
  {
    municipality: 'Madison',
    upsStoreVariant: {
      closestStoreCity: 'Mentor',
      closestStoreMiles: 12,
      concordMiles: 12,
      driveMinutes: 15,
    },
  },
  {
    municipality: 'Mentor',
    upsStoreVariant: {
      hasLocalStore: true,
      corridorLabel: 'Mentor Avenue',
      corridorPhrase: 'The UPS Store locations on Mentor Avenue',
      milesFromCorridor: 8,
      driveMinutes: 12,
    },
  },
  {
    municipality: 'Painesville',
    upsStoreVariant: {
      closestStoreCity: 'Willoughby',
      closestStoreMiles: 5,
      concordMiles: 4,
      driveMinutes: 8,
    },
  },
  {
    municipality: 'Willoughby',
    upsStoreVariant: {
      hasLocalStore: true,
      corridorLabel: 'Som Center Road',
      corridorPhrase: 'The UPS Store on Som Center Road',
      milesFromCorridor: 5,
      driveMinutes: 10,
    },
  },
];

export const fedexDropOffPages: Service[] = FEDEX_DROP_OFF_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'fedex-drop-off', ...entry })
);

export const happyReturnsPages: Service[] = HAPPY_RETURNS_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'happy-returns', ...entry })
);

export const upsDropOffPages: Service[] = UPS_DROP_OFF_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'ups-drop-off', ...entry })
);

export const dhlDropOffPages: Service[] = DHL_DROP_OFF_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'dhl-drop-off', ...entry })
);

export const fedexOfficeAltPages: Service[] = FEDEX_OFFICE_ALT_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'fedex-office-alternative', ...entry })
);

export const packAndShipPages: Service[] = PACK_AND_SHIP_ENTRIES.map((entry) =>
  createCompetitiveService({ carrier: 'pack-and-ship', ...entry })
);

export const postOfficeAltPages: Service[] = POST_OFFICE_ALT_ENTRIES.map((entry) =>
  createCompetitiveService({
    carrier: 'post-office-alternative',
    municipality: entry.municipality,
    postOfficeVariant: entry.postOfficeVariant,
    ...(entry.metaDescription ? { overrides: { metaDescription: entry.metaDescription } } : {}),
  })
);

export const upsStoreAltPages: Service[] = UPS_STORE_ALT_ENTRIES.map((entry) =>
  createCompetitiveService({
    carrier: 'ups-store-alternative',
    municipality: entry.municipality,
    upsStoreVariant: entry.upsStoreVariant,
  })
);

/**
 * Selective-override competitive pages built on the shared SB7 factory structure.
 */
export const mailboxRentalEastlakePage: Service = createCompetitiveService({
  carrier: 'pack-and-ship',
  municipality: 'Eastlake',
  routeSlug: 'mailbox-rental-eastlake',
  schemaName: 'Mailbox Rental in Eastlake — Private Mailbox Near Eastlake, OH | Mailbox Plus',
  overrides: {
    internalLink: {
      parent: 'home-business',
      related: ['mailbox-rental', 'digital-mailbox-rental', 'private-mailbox-rental'],
      priority: false,
    },
    category: 'mailbox-rentals',
    serviceName: 'Mailbox Rental in Eastlake — Private Mailbox Near Eastlake, OH | Mailbox Plus',
    pageTitle: 'Mailbox Rental in Eastlake — Private Mailbox Near Eastlake, OH | Mailbox Plus',
    metaDescription:
      'Private mailbox rental near Eastlake, OH. Get a real street address, package acceptance from all carriers, and secure mail handling at Mailbox Plus.',
    keywords: 'mailbox rental Eastlake OH, private mailbox Eastlake, Mailbox Plus Concord',
    heroTitle: 'Mailbox Rental in Eastlake — Private Mailbox Near Eastlake, OH',
    features: [
      {
        title: 'Direct Service',
        description: 'Work with the local store, not a national middleman.',
      },
      {
        title: 'Real Street Address',
        description: '7554 Fredle Drive — not a P.O. Box number.',
      },
      {
        title: 'All Carriers',
        description: 'FedEx, UPS, USPS, DHL — we accept everything.',
      },
    ],
    content: [
      {
        heading: 'Virtual Mailbox Service Serving Eastlake',
        body: '<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">Looking for a virtual mailbox or <a href="/home-business/digital-mailbox-rental" class="text-[var(--color-primary)] hover:underline">mail forwarding</a> service near Eastlake? Mailbox Plus in Concord Township provides <a href="/home-business/mailbox-rental" class="text-[var(--color-primary)] hover:underline">real street address mailboxes</a>, package acceptance from all carriers, and digital mail management — all without paying a national middleman like iPostal1 or Anytime Mailbox.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">When you use a national service, they subcontract to local stores like ours. Skip the markup. Work directly with the people handling your mail.</p>',
      },
      buildHowItWorksSection('Eastlake', '/articles/pack-ship/dhl-drop-off-chardon-featured.webp'),
      buildDontSettleSection('Eastlake', 9, 'SR 2 and SR 91'),
      buildWhatToExpectSection(false),
    ],
    faqs: [
      SHARED_FAQ_ITEMS.distance('Eastlake', 9),
      SHARED_FAQ_ITEMS.preLabeled(),
      {
        question: 'How is Mailbox Plus different from iPostal1 or Anytime Mailbox?',
        answer:
          'Those national services subcontract to local stores like ours. When you work directly with Mailbox Plus, you cut out the middleman — better pricing, direct communication, and the same real people handling your mail every day.',
      },
      SHARED_FAQ_ITEMS.whatToBring(),
      SHARED_FAQ_ITEMS.bestTime(),
    ],
  },
});

export const packageReceivingLakeCountyPage: Service = createCompetitiveService({
  carrier: 'pack-and-ship',
  city: 'Concord Township',
  distanceMiles: 0,
  highwayRoutes: 'I-90 and SR 44',
  routeSlug: 'package-receiving-lake-county',
  schemaName: 'Package Receiving Service in Lake County, OH — Secure Drop-Offs | Mailbox Plus',
  overrides: {
    internalLink: undefined,
    serviceName: 'Package Receiving Service in Lake County, OH — Secure Drop-Offs | Mailbox Plus',
    pageTitle: 'Package Receiving Service in Lake County, OH — Secure Drop-Offs | Mailbox Plus',
    metaDescription:
      'Secure package receiving service serving all of Lake County, OH. Mailbox Plus accepts FedEx, UPS, USPS, and DHL deliveries — keep your packages safe.',
    keywords:
      'package receiving Lake County, package receiving service Lake County OH, Mailbox Plus Concord',
    heroTitle: 'Package Receiving in Lake County — Secure & Convenient',
    heroSubtitle:
      'Authorized FedEx, UPS, USPS, and DHL drop-off and package receiving for all of Lake County. In and out fast.',
    content: [
      {
        heading: 'Package Receiving & Drop-Off Serving All of Lake County',
        body: '<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">Need a secure place to <a href="/pack-ship/package-receiving" class="text-[var(--color-primary)] hover:underline">receive packages</a> or drop off shipments anywhere in Lake County? Mailbox Plus on Fredle Drive in Concord Township accepts packages and drop-offs for <strong>FedEx, UPS, USPS, and DHL</strong> — all at one counter, serving residents from Willoughby to Madison.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed">No waiting in franchise lines. No running between different stores for different carriers. Drop your package, get your receipt, done.</p>',
      },
      buildHowItWorksSection(
        'Lake County',
        '/articles/pack-ship/dhl-drop-off-chardon-featured.webp',
        'How It Works — Package Receiving in Lake County',
        'Mailbox Plus package receiving service for Lake County customers'
      ),
      {
        heading: 'Serving Willoughby, Mentor, Painesville, Eastlake, Madison & Beyond',
        body: '<p class="text-lg text-[var(--color-text-primary)] leading-relaxed">Lake County residents deserve a shipping experience that respects their time. Centrally located in Concord Township just off I-90, Mailbox Plus is a short drive from every corner of Lake County — Willoughby (5 min), Mentor (6 min), Painesville (8 min), Eastlake (9 min), Kirtland (4 min), and Madison (18 min). Whether you\'re dropping off a return, receiving a package, or shipping a gift, we\'re your local hub.</p>',
      },
      buildWhatToExpectSection(false),
    ],
    faqs: [
      {
        question: 'Do you serve the entire Lake County area?',
        answer:
          "Yes! Mailbox Plus is centrally located in Concord Township and serves all of Lake County — including Willoughby, Mentor, Painesville, Eastlake, Kirtland, Madison, Concord Township, Wickliffe, Willoughby Hills, Fairport Harbor, Perry, and all surrounding communities. We're just a short drive from anywhere in the county.",
      },
      SHARED_FAQ_ITEMS.preLabeled(),
      {
        question:
          'Can I receive packages at Mailbox Plus even if I live in another Lake County town?',
        answer:
          'Yes! If you rent a mailbox with us, you can receive packages from all carriers at our Concord Township location. We accept deliveries from FedEx, UPS, USPS, and DHL and will hold them securely until you pick them up.',
      },
      SHARED_FAQ_ITEMS.hours(),
      SHARED_FAQ_ITEMS.whatToBring(),
      SHARED_FAQ_ITEMS.bestTime(),
    ],
  },
});
