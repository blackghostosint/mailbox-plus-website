import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_ALLOWLIST_PATH,
  DEFAULT_SITE_STRUCTURE_PATH,
  htmlFileToRoute,
  loadDistRoutes,
  loadRouteAllowlist,
  loadSiteStructure,
  mapHtmlFilesToRoutes,
  parseSiteStructure,
} from '../route-registry.ts';
import { initRouteRegistry } from '../article-utils.ts';
import { checkRouteRegistry } from '../../seo/check-route-registry.mjs';
import { auditInternalLinkStrategy } from '../../seo/check-internal-link-strategy.mjs';
import { discoverRoutes } from '../../audit-a11y.mjs';

describe('route-registry shared module', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'route-registry-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('parseSiteStructure', () => {
    const sampleStructure = {
      homepage: { url: '/?utm=home#hero', title: 'Home' },
      pillars: [
        {
          id: 'pack-ship',
          url: '/pack-ship/',
          children: [
            {
              id: 'fedex-shipping',
              url: '/pack-ship/fedex-shipping/',
              children: [{ id: 'fedex-express', url: '/pack-ship/fedex-express/' }],
            },
          ],
        },
      ],
      subSupporting: [
        {
          id: 'faq',
          url: 'https://mailboxplusohio.com/faq/',
          children: [{ id: 'faq-nested', url: '/faq/nested/' }],
        },
      ],
      'seo-landing': [
        {
          id: 'ups-alt',
          url: '/ups-store-alternative/',
          children: [{ id: 'ups-alt-nested', url: '/ups-store-alternative/nested/' }],
        },
      ],
    };

    it('traverses only top-level entries when children is "none"', () => {
      const parsed = parseSiteStructure(sampleStructure, { children: 'none' });

      expect([...parsed.routes]).toEqual(['/', '/pack-ship', '/faq', '/ups-store-alternative']);
      expect([...parsed.ids]).toEqual(['pack-ship', 'faq', 'ups-alt']);
      expect(Object.fromEntries(parsed.idToRoute)).toEqual({
        'pack-ship': '/pack-ship',
        faq: '/faq',
        'ups-alt': '/ups-store-alternative',
      });
    });

    it('traverses direct pillar children only when children is "pillars"', () => {
      const parsed = parseSiteStructure(sampleStructure, { children: 'pillars' });

      expect([...parsed.routes]).toEqual([
        '/',
        '/pack-ship',
        '/pack-ship/fedex-shipping',
        '/faq',
        '/ups-store-alternative',
      ]);
      expect([...parsed.ids]).toEqual(['pack-ship', 'fedex-shipping', 'faq', 'ups-alt']);
      expect(parsed.routes.has('/pack-ship/fedex-express')).toBe(false);
      expect(parsed.routes.has('/faq/nested')).toBe(false);
      expect(parsed.routes.has('/ups-store-alternative/nested')).toBe(false);
    });

    it('traverses nested children across all sections when children is "recursive"', () => {
      const parsed = parseSiteStructure(sampleStructure, { children: 'recursive' });

      expect([...parsed.routes]).toEqual([
        '/',
        '/pack-ship',
        '/pack-ship/fedex-shipping',
        '/pack-ship/fedex-express',
        '/faq',
        '/faq/nested',
        '/ups-store-alternative',
        '/ups-store-alternative/nested',
      ]);
      expect([...parsed.ids]).toEqual([
        'pack-ship',
        'fedex-shipping',
        'fedex-express',
        'faq',
        'faq-nested',
        'ups-alt',
        'ups-alt-nested',
      ]);
    });

    it('applies defaultHomepageId when homepage lacks an explicit id and preserves explicit homepage.id', () => {
      const withDefault = parseSiteStructure(sampleStructure, {
        children: 'none',
        defaultHomepageId: 'homepage',
      });
      expect(withDefault.ids.has('homepage')).toBe(true);
      expect(withDefault.idToRoute.get('homepage')).toBe('/');

      const withExplicit = parseSiteStructure(
        { homepage: { id: 'custom-home', url: '/' } },
        { children: 'none', defaultHomepageId: 'homepage' }
      );
      expect(withExplicit.ids.has('custom-home')).toBe(true);
      expect(withExplicit.ids.has('homepage')).toBe(false);
      expect(withExplicit.idToRoute.get('custom-home')).toBe('/');
    });

    it('handles null, primitive, or empty structures safely', () => {
      expect(parseSiteStructure(null).routes.size).toBe(0);
      expect(parseSiteStructure(undefined).ids.size).toBe(0);
      expect(parseSiteStructure('invalid').idToRoute.size).toBe(0);
      expect(parseSiteStructure({}).routes.size).toBe(0);
    });
  });

  describe('loadSiteStructure', () => {
    it('loads valid siteStructure JSON file and propagates JSON.parse errors by default', () => {
      const validFile = path.join(tempDir, 'valid-structure.json');
      fs.writeFileSync(
        validFile,
        JSON.stringify({
          homepage: { url: '/' },
          pillars: [{ id: 'p1', url: '/p1/', children: [{ id: 'c1', url: '/p1/c1/' }] }],
        })
      );

      const loaded = loadSiteStructure(validFile, {
        children: 'pillars',
        defaultHomepageId: 'homepage',
      });
      expect([...loaded.routes]).toEqual(['/', '/p1', '/p1/c1']);
      expect([...loaded.ids]).toEqual(['homepage', 'p1', 'c1']);

      const badFile = path.join(tempDir, 'malformed.json');
      fs.writeFileSync(badFile, '{ bad json');

      expect(() => loadSiteStructure(badFile, { ignoreParseError: false })).toThrow(SyntaxError);
    });

    it('suppresses JSON.parse errors when ignoreParseError is true and handles missing files', () => {
      const badFile = path.join(tempDir, 'malformed.json');
      fs.writeFileSync(badFile, '{ bad json');

      const ignored = loadSiteStructure(badFile, { ignoreParseError: true });
      expect(ignored.routes.size).toBe(0);
      expect(ignored.ids.size).toBe(0);
      expect(ignored.idToRoute.size).toBe(0);

      const missing = loadSiteStructure(path.join(tempDir, 'missing.json'));
      expect(missing.routes.size).toBe(0);
    });

    it('loads repository default siteStructure.json', () => {
      const repoStruct = loadSiteStructure(DEFAULT_SITE_STRUCTURE_PATH, {
        children: 'pillars',
        defaultHomepageId: 'homepage',
      });
      expect(repoStruct.routes.has('/')).toBe(true);
      expect(repoStruct.ids.has('homepage')).toBe(true);
      expect(repoStruct.routes.size).toBeGreaterThan(100);
    });
  });

  describe('loadRouteAllowlist', () => {
    it('loads and normalizes allowed_exact routes', () => {
      const allowlistFile = path.join(tempDir, 'allowlist.json');
      fs.writeFileSync(
        allowlistFile,
        JSON.stringify({
          allowed_exact: ['/city-one/', 'https://mailboxplusohio.com/city-two/?x=1#top', ''],
        })
      );

      expect(loadRouteAllowlist(allowlistFile)).toEqual(['/city-one', '/city-two']);
    });

    it('ignores missing, malformed, or schema-mismatched allowlist files', () => {
      expect(loadRouteAllowlist(path.join(tempDir, 'missing.json'))).toEqual([]);

      const malformed = path.join(tempDir, 'bad.json');
      fs.writeFileSync(malformed, '{nope');
      expect(loadRouteAllowlist(malformed)).toEqual([]);

      const wrongShape = path.join(tempDir, 'wrong.json');
      fs.writeFileSync(wrongShape, JSON.stringify({ allowed_exact: 'not-an-array' }));
      expect(loadRouteAllowlist(wrongShape)).toEqual([]);
    });

    it('loads repository default route-registry-allowlist.json', () => {
      const entries = loadRouteAllowlist(DEFAULT_ALLOWLIST_PATH);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries).toContain('/thank-you');
    });
  });

  describe('HTML route conversion (htmlFileToRoute, mapHtmlFilesToRoutes, loadDistRoutes)', () => {
    it('formats unslashed route keys by default and trailing-slashed routes when requested', () => {
      const distDir = path.join(tempDir, 'dist');
      fs.mkdirSync(path.join(distDir, 'pack-ship', 'fedex-shipping'), { recursive: true });

      const indexFile = path.join(distDir, 'index.html');
      const notFoundFile = path.join(distDir, '404.html');
      const flatHtmlFile = path.join(distDir, 'about-us.html');
      const nestedIndexFile = path.join(distDir, 'pack-ship', 'fedex-shipping', 'index.html');

      for (const f of [indexFile, notFoundFile, flatHtmlFile, nestedIndexFile]) {
        fs.writeFileSync(f, '<!doctype html><html></html>');
      }

      const unslashed = loadDistRoutes(distDir);
      expect([...unslashed].sort()).toEqual([
        '/',
        '/404',
        '/about-us',
        '/pack-ship/fedex-shipping',
      ]);

      const slashed = loadDistRoutes(distDir, { trailingSlash: true });
      expect([...slashed].sort()).toEqual([
        '/',
        '/404/',
        '/about-us/',
        '/pack-ship/fedex-shipping/',
      ]);

      expect(
        htmlFileToRoute('C:\\site\\dist', 'C:\\site\\dist\\services\\index.html', {
          trailingSlash: true,
        })
      ).toBe('/services/');

      expect([
        ...mapHtmlFilesToRoutes(distDir, [indexFile, nestedIndexFile], { trailingSlash: false }),
      ]).toEqual(['/', '/pack-ship/fedex-shipping']);
    });
  });

  describe('caller parity across refactored scripts', () => {
    it('preserves caller behavior across article-utils, check-route-registry, check-internal-link-strategy, and audit-a11y', () => {
      const distDir = path.join(tempDir, 'dist');
      const pagesDir = path.join(tempDir, 'astro', 'src', 'pages');
      const dataDir = path.join(tempDir, 'astro', 'src', 'data');
      const configDir = path.join(tempDir, 'astro', 'src', 'config', 'services');
      const microProblemsDir = path.join(tempDir, 'astro', 'src', 'config', 'micro-problems');
      const contentDir = path.join(tempDir, 'content', 'articles');

      for (const dir of [distDir, pagesDir, dataDir, configDir, microProblemsDir, contentDir]) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.mkdirSync(path.join(distDir, 'pack-ship', 'ups-shipping'), { recursive: true });
      fs.mkdirSync(path.join(distDir, 'allowed-extra'), { recursive: true });
      fs.writeFileSync(path.join(distDir, 'index.html'), '<html></html>');
      fs.writeFileSync(path.join(distDir, '404.html'), '<html></html>');
      fs.writeFileSync(path.join(distDir, 'pack-ship', 'index.html'), '<html></html>');
      fs.writeFileSync(
        path.join(distDir, 'pack-ship', 'ups-shipping', 'index.html'),
        '<html></html>'
      );
      fs.writeFileSync(path.join(distDir, 'allowed-extra', 'index.html'), '<html></html>');

      const siteStructurePath = path.join(dataDir, 'siteStructure.json');
      const siteStructureData = {
        homepage: { url: '/' },
        pillars: [
          {
            id: 'pack-ship',
            url: '/pack-ship/',
            children: [{ id: 'ups-shipping', url: '/pack-ship/ups-shipping/' }],
          },
        ],
        subSupporting: [],
        'seo-landing': [],
      };
      fs.writeFileSync(siteStructurePath, JSON.stringify(siteStructureData));

      const allowlistPath = path.join(tempDir, 'allowlist.json');
      fs.writeFileSync(allowlistPath, JSON.stringify({ allowed_exact: ['/allowed-extra/'] }));

      const internalLinksPath = path.join(dataDir, 'internalLinks.json');
      fs.writeFileSync(
        internalLinksPath,
        JSON.stringify({
          homepage: { related: ['pack-ship'] },
          'pack-ship': { related: ['ups-shipping'], parent: 'homepage' },
          'ups-shipping': { related: ['pack-ship'], parent: 'pack-ship' },
        })
      );

      // 1) article-utils initRouteRegistry
      const articleRegistry = initRouteRegistry(pagesDir, contentDir, {
        siteStructurePath,
        allowlistPath,
      });
      expect(articleRegistry.validRoutes.has('/')).toBe(true);
      expect(articleRegistry.validRoutes.has('/pack-ship')).toBe(true);
      expect(articleRegistry.validRoutes.has('/pack-ship/ups-shipping')).toBe(true);
      expect(articleRegistry.validRoutes.has('/allowed-extra')).toBe(true);

      // 2) check-route-registry checkRouteRegistry
      const seoResult = checkRouteRegistry({
        distDir,
        siteStructurePath,
        allowlistPath,
        internalLinksPath,
      });
      expect(seoResult.success).toBe(true);
      expect(seoResult.missingFromBuild).toEqual([]);
      expect(seoResult.orphans).toEqual([]);
      expect(seoResult.registryIdsMissingFromLinks).toEqual([]);

      // 3) check-internal-link-strategy auditInternalLinkStrategy (preserves top-level-only idToRoute)
      const linkAudit = auditInternalLinkStrategy({
        dataDir,
        configDir,
        microProblemsDir,
        articlesDir: contentDir,
        distDir,
      });
      expect(linkAudit.success).toBe(true);
      expect(linkAudit.knownRoutesCount).toBe(3);
      expect(linkAudit.builtRoutesCount).toBe(5);
      // Because ups-shipping is a pillar child (omitted from top-level idToRoute) and configDir is empty,
      // internalLinks related:['ups-shipping'] resolves to fallback '/ups-shipping' rather than '/pack-ship/ups-shipping',
      // leaving '/pack-ship/ups-shipping' in orphanRoutes — verifying exact preservation of top-level-only idToRoute.
      expect(linkAudit.orphanRoutes).toEqual(['/pack-ship/ups-shipping']);

      // 4) audit-a11y discoverRoutes (trailing slashes preserved)
      const a11yRoutes = discoverRoutes(distDir);
      expect(a11yRoutes).toEqual([
        '/',
        '/404/',
        '/allowed-extra/',
        '/pack-ship/',
        '/pack-ship/ups-shipping/',
      ]);
    });
  });
});
