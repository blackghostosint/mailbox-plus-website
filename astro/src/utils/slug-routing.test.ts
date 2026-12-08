import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { services } from '../config/services';
import type { Service } from '../types/services';
import {
  STATIC_SERVICE_SLUGS,
  discoverStaticPageSlugs,
  normalizeServiceSlug,
  resolveDynamicServicePaths,
} from './slug-routing';

describe('slug routing collision guard', () => {
  it('no service slug (root or nested) collides with an unlisted static page file in pages/', () => {
    const staticSlugs = discoverStaticPageSlugs();
    const collisions: string[] = [];

    for (const service of services) {
      if (!service.slug) continue;
      const cleanSlug = normalizeServiceSlug(service.slug);
      if (!cleanSlug) continue;

      if (staticSlugs.has(cleanSlug) && !STATIC_SERVICE_SLUGS.has(cleanSlug)) {
        collisions.push(`Service "${service.id}" (${cleanSlug}) collides with pages/${cleanSlug}`);
      }
    }

    expect(collisions).toEqual([]);
  });

  it('all entries in STATIC_SERVICE_SLUGS correspond to actual static route files (not bare directories)', () => {
    const staticSlugs = discoverStaticPageSlugs();

    expect(STATIC_SERVICE_SLUGS.size).toBe(2);
    expect(STATIC_SERVICE_SLUGS.has('home-business/mailbox-rental')).toBe(true);
    expect(STATIC_SERVICE_SLUGS.has('pack-ship/postage-stamps')).toBe(true);

    for (const slug of STATIC_SERVICE_SLUGS) {
      expect(
        staticSlugs.has(slug),
        `STATIC_SERVICE_SLUGS entry "${slug}" must correspond to a real static route file in pages/`
      ).toBe(true);
    }
  });

  it('resolves all non-overridden service routes via [...slug].astro', () => {
    const paths = resolveDynamicServicePaths(services);
    const slugs = new Set(paths.map((p) => p.params.slug));

    expect(paths.length).toBe(162);
    expect(slugs.has('copy-print')).toBe(true);
    expect(slugs.has('pack-ship')).toBe(true);
    expect(slugs.has('pack-ship/fedex-shipping')).toBe(true);
    expect(slugs.has('specialty/insurance')).toBe(true);
    expect(slugs.has('guide/shipping-wine')).toBe(true);
    expect(slugs.has('home-business/notary-services')).toBe(true);

    // Overridden static service pages must be omitted from dynamic generation
    for (const staticSlug of STATIC_SERVICE_SLUGS) {
      expect(slugs.has(staticSlug)).toBe(false);
    }
  });

  it('discovers non-dynamic .astro, .ts, and .js routes while ignoring dynamic brackets and empty dirs', () => {
    const tmpPagesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'slug-routing-test-'));
    try {
      fs.mkdirSync(path.join(tmpPagesDir, 'nested'), { recursive: true });
      fs.mkdirSync(path.join(tmpPagesDir, 'empty-dir'), { recursive: true });
      fs.mkdirSync(path.join(tmpPagesDir, 'articles'), { recursive: true });

      fs.writeFileSync(path.join(tmpPagesDir, 'index.astro'), '');
      fs.writeFileSync(path.join(tmpPagesDir, '[...slug].astro'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'about.astro'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'feed.ts'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'legacy.js'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'nested', 'index.astro'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'nested', 'custom.astro'), '');
      fs.writeFileSync(path.join(tmpPagesDir, 'articles', '[slug].astro'), '');

      const discovered = discoverStaticPageSlugs(tmpPagesDir);

      expect(discovered).toEqual(new Set(['about', 'feed', 'legacy', 'nested', 'nested/custom']));
      expect(discovered.has('empty-dir')).toBe(false);
      expect(discovered.has('articles')).toBe(false);
    } finally {
      fs.rmSync(tmpPagesDir, { recursive: true, force: true });
    }
  });

  it('throws fast when a service slug collides with an unlisted static page file', () => {
    const tmpPagesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'slug-collision-test-'));
    try {
      fs.mkdirSync(path.join(tmpPagesDir, 'pack-ship'), { recursive: true });
      fs.writeFileSync(path.join(tmpPagesDir, 'pack-ship', 'colliding-service.astro'), '');

      const fakeServices = [
        {
          id: 'colliding-service',
          slug: '/pack-ship/colliding-service',
        } as Service,
      ];

      expect(() =>
        resolveDynamicServicePaths(fakeServices, {
          pagesDir: tmpPagesDir,
          staticServiceSlugs: new Set(),
        })
      ).toThrow(/Service slug collision detected/);
    } finally {
      fs.rmSync(tmpPagesDir, { recursive: true, force: true });
    }
  });
});
