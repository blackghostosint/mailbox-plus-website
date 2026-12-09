import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { competitivePages } from '../config/services/competitive';
import {
  createCompetitiveService,
  LAKE_COUNTY_MUNICIPALITIES,
  slugifyCity,
  type CompetitiveCarrierType,
} from '../config/services/competitive/factory';
import mainCompetitivePagesSnapshot from './__snapshots__/competitive-pages-main.snapshot.json';

const ALL_CARRIERS: CompetitiveCarrierType[] = [
  'fedex-drop-off',
  'happy-returns',
  'ups-drop-off',
  'dhl-drop-off',
  'fedex-office-alternative',
  'ups-store-alternative',
  'pack-and-ship',
  'post-office-alternative',
];

describe('competitive service factory builder', () => {
  it('slugifies municipal names consistently', () => {
    expect(slugifyCity('Willoughby')).toBe('willoughby');
    expect(slugifyCity('Fairport Harbor')).toBe('fairport-harbor');
    expect(slugifyCity('  Willoughby Hills, OH  ')).toBe('willoughby-hills-oh');
  });

  it.each(ALL_CARRIERS)(
    'generates a complete valid Service object for %s from minimal municipal parameters',
    (carrier) => {
      const page = createCompetitiveService({
        carrier,
        city: 'Willoughby Hills',
        distanceMiles: 10,
        highwayRoutes: 'I-90 and SR 91',
      });

      expect(page.id).toBe(`${carrier}-willoughby-hills`);
      expect(page.slug).toBe(`/${carrier}-willoughby-hills`);
      expect(page.canonicalUrl).toBe(`/${carrier}-willoughby-hills/`);
      expect(page.city).toBe('Willoughby Hills');
      expect(page.category).toBe('pack-ship');
      expect(page.pageTitle).toContain('Willoughby Hills');
      expect(page.pageTitle).toContain('Mailbox Plus');
      expect(page.metaDescription).toContain('Willoughby Hills');
      expect(page.heroTitle).toContain('Willoughby Hills');
      expect(page.heroSubtitle.length).toBeGreaterThan(20);
      expect(page.features?.length).toBeGreaterThanOrEqual(3);
      expect(page.content?.length).toBeGreaterThanOrEqual(3);
      expect(page.faqs?.length).toBeGreaterThanOrEqual(4);
      expect(page.aggregateRating).toEqual({ ratingValue: 5.0, reviewCount: 32 });
      expect(page.cta?.buttonLink).toBe('/contact-us');
      expect(page.hideCarrierLogos).toBe(true);

      const jsonLd = page.headJsonLd as Record<string, unknown>;
      expect(jsonLd['@context']).toBe('https://schema.org');
      expect(jsonLd['@type']).toBe('ImageObject');
      expect(typeof jsonLd.contentUrl).toBe('string');
      expect((jsonLd.contentUrl as string).length).toBeGreaterThan(0);
      expect(jsonLd.name).toContain('Willoughby Hills');
      expect(jsonLd.description).toContain('Willoughby Hills');
      expect(jsonLd.author).toEqual({ '@type': 'Organization', name: 'Mailbox Plus' });
      expect(jsonLd.copyrightHolder).toEqual({ '@type': 'Organization', name: 'Mailbox Plus' });
    }
  );

  it('resolves Lake County municipality presets and supports custom city/route overrides on presets', () => {
    const presetPage = createCompetitiveService({
      carrier: 'dhl-drop-off',
      municipality: 'Chardon',
      preposition: 'Near',
      tagline: 'Easy Drop',
    });

    expect(presetPage.id).toBe('dhl-drop-off-chardon');
    expect(presetPage.slug).toBe('/dhl-drop-off-chardon');
    expect(presetPage.canonicalUrl).toBe('/dhl-drop-off-chardon/');
    expect(presetPage.pageTitle).toBe('DHL Drop-Off Near Chardon — Easy Drop | Mailbox Plus');
    expect(presetPage.content?.[2]?.body).toContain(
      LAKE_COUNTY_MUNICIPALITIES.Chardon.highwayRoutes
    );
    expect(presetPage.content?.[2]?.body).toContain('12 miles');

    const overriddenCityOnPreset = createCompetitiveService({
      carrier: 'ups-drop-off',
      municipality: 'Willoughby',
      city: 'West Willoughby',
      distanceMiles: 7,
      shortTitle: true,
    });
    expect(overriddenCityOnPreset.id).toBe('ups-drop-off-west-willoughby');
    expect(overriddenCityOnPreset.pageTitle).toBe('UPS Drop-Off in West Willoughby | Mailbox Plus');
    expect(overriddenCityOnPreset.faqs?.[0]?.answer).toContain('7 miles from West Willoughby');
  });

  it('supports shortTitle options across drop-off and FedEx Office alternative templates', () => {
    const shortPackShip = createCompetitiveService({
      carrier: 'pack-and-ship',
      municipality: 'Madison',
      shortTitle: true,
    });
    expect(shortPackShip.pageTitle).toBe('Pack & Ship in Madison | Mailbox Plus');
    expect((shortPackShip.headJsonLd as Record<string, unknown>).name).toBe(
      'Pack & Ship in Madison — Drop Off or Ship From Madison, OH | Mailbox Plus'
    );

    const fullFedexOfficeAlt = createCompetitiveService({
      carrier: 'fedex-office-alternative',
      municipality: 'Mentor',
      tagline: 'Compare All 4 Carriers',
      shortTitle: false,
    });
    expect(fullFedexOfficeAlt.pageTitle).toBe(
      'FedEx Office Alternative in Mentor — Compare All 4 Carriers | Mailbox Plus'
    );
  });

  it('supports selective field overrides without mutating shared templates across calls', () => {
    const customPage = createCompetitiveService({
      carrier: 'fedex-drop-off',
      city: 'Wickliffe',
      distanceMiles: 14,
      highwayRoutes: 'I-90 East to SR 44 South',
      routeSlug: '/custom-fedex-wickliffe/',
      imageDescription: 'Custom Wickliffe FedEx drop-off image description',
      overrides: {
        ogImage: '/og/default-1200x630.jpg',
        metaDescription: 'Custom Wickliffe meta description with tailored driving directions.',
        cta: {
          title: 'Drive East on I-90',
          subtitle: 'Exit at SR 44 South toward Fredle Drive.',
          buttonText: 'View Map',
          buttonLink: '/contact-us',
        },
        internalLink: undefined,
      },
    });

    expect(customPage.id).toBe('custom-fedex-wickliffe');
    expect(customPage.slug).toBe('/custom-fedex-wickliffe');
    expect(customPage.canonicalUrl).toBe('/custom-fedex-wickliffe/');
    expect('internalLink' in customPage).toBe(false);
    expect(customPage.ogImage).toBe('/og/default-1200x630.jpg');
    expect((customPage.headJsonLd as Record<string, unknown>).contentUrl).toBe(
      '/og/default-1200x630.jpg'
    );
    expect((customPage.headJsonLd as Record<string, unknown>).description).toBe(
      'Custom Wickliffe FedEx drop-off image description'
    );
    expect(customPage.metaDescription).toBe(
      'Custom Wickliffe meta description with tailored driving directions.'
    );
    expect(customPage.cta?.title).toBe('Drive East on I-90');

    // Mutate returned arrays on customPage and verify subsequent factory calls remain clean
    customPage.features?.push({ title: 'Mutated', description: 'Should not leak' });
    customPage.faqs?.pop();

    const baselineNextCall = createCompetitiveService({
      carrier: 'fedex-drop-off',
      municipality: 'Willoughby',
    });
    expect(baselineNextCall.features).toHaveLength(3);
    expect(baselineNextCall.faqs).toHaveLength(6);
    expect(baselineNextCall.internalLink?.parent).toBe('pack-ship');
  });

  it('respects explicit headJsonLd override when provided', () => {
    const customSchema = {
      '@context': 'https://schema.org',
      '@type': 'ImageObject',
      contentUrl: 'https://example.com/custom.webp',
      name: 'Explicit Override Schema',
    };

    const page = createCompetitiveService({
      carrier: 'dhl-drop-off',
      municipality: 'Mentor',
      overrides: {
        headJsonLd: customSchema,
      },
    });

    expect(page.headJsonLd).toEqual(customSchema);
  });

  it('defaults post-office-alternative dash separator to an em dash (\\u2014) when omitted', () => {
    const defaultDashPage = createCompetitiveService({
      carrier: 'post-office-alternative',
      municipality: 'Willoughby',
    });

    expect(defaultDashPage.serviceName).toBe('Post Office Alternative \u2014 Willoughby');
    expect(defaultDashPage.cta?.title).toBe('Visit Us \u2014 Willoughby Is Just Minutes Away');
    expect(defaultDashPage.heroSubtitle).toContain('\u2014');
    expect(JSON.stringify(defaultDashPage)).not.toContain('---');

    const legacyTripleHyphenPage = createCompetitiveService({
      carrier: 'post-office-alternative',
      municipality: 'Willoughby',
      postOfficeVariant: { dash: '---' },
    });
    expect(legacyTripleHyphenPage.cta?.title).toBe('Visit Us --- Willoughby Is Just Minutes Away');
  });

  describe('competitivePages barrel export', () => {
    it('enforces 100% zero-diff deepStrictEqual parity against the committed main snapshot across all 60 routes', () => {
      expect(competitivePages).toHaveLength(60);
      assert.deepStrictEqual(competitivePages, mainCompetitivePagesSnapshot);
    });

    it('exports all 60 active competitive routes with unique IDs and trailing-slash canonical URLs', () => {
      expect(competitivePages).toHaveLength(60);

      const ids = new Set<string>();
      const slugs = new Set<string>();

      const bespokeWithoutHeadJsonLd = new Set([
        'mailbox-rental-willoughby',
        'private-mailbox-rental-lake-county',
        'ship-a-return-with-strict-size-or-weight-limits',
        'shipping-centers-willoughby-ohio',
      ]);

      for (const page of competitivePages) {
        expect(ids.has(page.id)).toBe(false);
        expect(slugs.has(page.slug)).toBe(false);
        ids.add(page.id);
        slugs.add(page.slug);

        expect(page.slug.startsWith('/')).toBe(true);
        expect(page.canonicalUrl).toBe(`${page.slug}/`);
        expect(page.pageTitle.length).toBeGreaterThan(10);
        expect(page.metaDescription.length).toBeGreaterThan(30);
        expect(page.features && page.features.length > 0).toBe(true);
        expect(page.content && page.content.length > 0).toBe(true);
        expect(page.faqs && page.faqs.length > 0).toBe(true);

        if (!bespokeWithoutHeadJsonLd.has(page.id)) {
          expect(page.headJsonLd).toBeDefined();
          const jsonLd = page.headJsonLd as Record<string, unknown>;
          expect(jsonLd['@context']).toBe('https://schema.org');
          expect(jsonLd['@type']).toBe('ImageObject');
        }
      }
    });

    it('preserves representative municipal factory routes and standalone bespoke comparison pages', () => {
      const byId = new Map(competitivePages.map((p) => [p.id, p]));

      expect(byId.get('dhl-drop-off-chardon')?.pageTitle).toBe(
        'DHL Drop-Off Near Chardon — Easy Drop | Mailbox Plus'
      );
      expect(byId.get('fedex-drop-off-mentor')?.heroTitle).toBe(
        'Skip the FedEx Office Line — FedEx Drop-Off in Mentor'
      );
      expect(byId.get('ups-store-alternative-willoughby')?.features?.[0]?.description).toBe(
        'No waiting in Som Center Road TUPS lines.'
      );
      expect(byId.get('ups-store-alternative-fairport-harbor')?.pageTitle).toBe(
        'UPS Store Alternative in Fairport Harbor | Mailbox Plus'
      );
      const fairportPostOffice = byId.get('post-office-alternative-fairport-harbor');
      expect(fairportPostOffice?.serviceName).toBe(
        'Post Office Alternative \u2014 Fairport Harbor'
      );
      expect(fairportPostOffice?.metaDescription).toBe(
        'Fairport Harbor Post Office closes at 4:30PM. Mailbox Plus is your Post Office Alternative with all 4 carriers — open later, walk-in notary, faster service.'
      );
      expect(fairportPostOffice?.heroSubtitle).toBe(
        'Lake Erie village \u2014 seasonal tourism doubles population. Post office has limited hours (8:30-4:30). Only USPS available. No UPS Store or FedEx.'
      );
      expect(byId.get('mailbox-rental-eastlake')?.category).toBe('mailbox-rentals');
      expect(byId.get('package-receiving-lake-county')?.city).toBe('Concord Township');

      // Standalone bespoke pages remain exported intact
      expect(byId.has('mailbox-rental-mentor')).toBe(true);
      expect(byId.has('mailbox-rental-willoughby')).toBe(true);
      expect(byId.has('private-mailbox-rental-lake-county')).toBe(true);
      expect(byId.has('ship-a-return-with-strict-size-or-weight-limits')).toBe(true);
      expect(byId.has('shipping-centers-willoughby-ohio')).toBe(true);
    });
  });
});
