import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Service } from '../types/services';

export const DEFAULT_PAGES_DIR = fileURLToPath(new URL('../pages', import.meta.url));

/**
 * Service slugs that intentionally have dedicated static page templates in
 * `astro/src/pages/`, allowing `[...slug].astro` to bypass generating them
 * dynamically without triggering a slug collision error.
 */
export const STATIC_SERVICE_SLUGS: ReadonlySet<string> = new Set([
  'home-business/mailbox-rental',
  'pack-ship/postage-stamps',
]);

const ROUTE_EXTENSION_RE = /\.(astro|ts|js)$/;
const DYNAMIC_SEGMENT_RE = /\[.*\]/;

/**
 * Strips leading and trailing slashes from a service slug.
 */
export function normalizeServiceSlug(slug: string): string {
  return slug.replace(/^\/+/, '').replace(/\/+$/, '');
}

/**
 * Recursively discovers all non-dynamic `.astro`, `.ts`, and `.js` route slugs
 * under `pagesDir` (defaulting to `astro/src/pages/`).
 *
 * Examples:
 * - `about-us.astro` -> `"about-us"`
 * - `home-business/index.astro` -> `"home-business"`
 * - `pack-ship/postage-stamps.astro` -> `"pack-ship/postage-stamps"`
 * - `index.astro` -> skipped (root route)
 * - `[...slug].astro`, `articles/[slug].astro` -> skipped (dynamic routes)
 */
export function discoverStaticPageSlugs(pagesDir: string = DEFAULT_PAGES_DIR): Set<string> {
  const staticSlugs = new Set<string>();
  if (!fs.existsSync(pagesDir)) {
    return staticSlugs;
  }

  const stack = [pagesDir];
  while (stack.length > 0) {
    const currentDir = stack.pop()!;
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (!entry.isFile() || !ROUTE_EXTENSION_RE.test(entry.name)) {
        continue;
      }

      const relPosix = path.relative(pagesDir, fullPath).split(path.sep).join('/');
      if (DYNAMIC_SEGMENT_RE.test(relPosix)) {
        continue;
      }

      const slug = relPosix.replace(ROUTE_EXTENSION_RE, '').replace(/(^|\/)index$/, '');
      if (slug) {
        staticSlugs.add(slug);
      }
    }
  }

  return staticSlugs;
}

export interface DynamicServiceStaticPath {
  params: { slug: string };
  props: { service: Service };
}

export interface ResolveDynamicServicePathsOptions {
  pagesDir?: string;
  staticServiceSlugs?: ReadonlySet<string>;
}

/**
 * Builds Astro `getStaticPaths()` entries for all non-overridden service routes
 * and throws fast if any service slug collides with an unlisted static page file.
 */
export function resolveDynamicServicePaths(
  serviceList: readonly Service[],
  options: ResolveDynamicServicePathsOptions = {}
): DynamicServiceStaticPath[] {
  const { pagesDir = DEFAULT_PAGES_DIR, staticServiceSlugs = STATIC_SERVICE_SLUGS } = options;
  const staticPageSlugs = discoverStaticPageSlugs(pagesDir);

  const seenSlugs = new Set<string>();
  const paths: DynamicServiceStaticPath[] = [];

  for (const service of serviceList) {
    if (!service.slug) continue;
    const cleanSlug = normalizeServiceSlug(service.slug);
    if (!cleanSlug) continue;

    if (staticPageSlugs.has(cleanSlug)) {
      if (staticServiceSlugs.has(cleanSlug)) {
        continue;
      }
      throw new Error(
        `[...slug].astro: Service slug collision detected. Service "${service.id}" with slug "${cleanSlug}" collides with an existing static page file in astro/src/pages/. ` +
          `If this static page is intended to override the dynamic config route, add "${cleanSlug}" to STATIC_SERVICE_SLUGS in astro/src/utils/slug-routing.ts. ` +
          `Otherwise, rename the static page file or change the service slug.`
      );
    }

    if (seenSlugs.has(cleanSlug)) continue;
    seenSlugs.add(cleanSlug);

    paths.push({
      params: { slug: cleanSlug },
      props: { service },
    });
  }

  return paths;
}
