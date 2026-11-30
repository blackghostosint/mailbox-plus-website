import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toRouteKey } from '../../astro/src/utils/url-normalization.ts';
import { getHtmlFiles } from './dist-path.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_SITE_STRUCTURE_PATH: string = path.resolve(
  __dirname,
  '../../astro/src/data/siteStructure.json'
);

export const DEFAULT_ALLOWLIST_PATH: string = path.resolve(
  __dirname,
  '../seo/route-registry-allowlist.json'
);

export type SiteStructureChildrenMode = 'none' | 'pillars' | 'recursive';

export interface SiteStructureNode {
  id?: string;
  url?: string;
  title?: string;
  children?: SiteStructureNode[];
  [key: string]: unknown;
}

export interface SiteStructureData {
  homepage?: SiteStructureNode;
  pillars?: SiteStructureNode[];
  subSupporting?: SiteStructureNode[];
  'seo-landing'?: SiteStructureNode[];
  [key: string]: unknown;
}

export interface SiteStructureOptions {
  children?: SiteStructureChildrenMode;
  defaultHomepageId?: string;
  ignoreParseError?: boolean;
}

export interface ParsedSiteStructure {
  routes: Set<string>;
  ids: Set<string>;
  idToRoute: Map<string, string>;
}

export interface DistRouteOptions {
  trailingSlash?: boolean;
}

const SECTION_KEYS: readonly ('subSupporting' | 'seo-landing')[] = ['subSupporting', 'seo-landing'];

/**
 * Parses an in-memory `siteStructure` object into normalized route keys, registered IDs,
 * and `idToRoute` mappings according to the requested child-traversal mode.
 */
export function parseSiteStructure(
  siteStructure: unknown,
  options: SiteStructureOptions = {}
): ParsedSiteStructure {
  const routes = new Set<string>();
  const ids = new Set<string>();
  const idToRoute = new Map<string, string>();

  if (!siteStructure || typeof siteStructure !== 'object') {
    return { routes, ids, idToRoute };
  }

  const childrenMode: SiteStructureChildrenMode = options.children ?? 'pillars';
  const struct = siteStructure as SiteStructureData;

  function registerNode(item: unknown, fallbackId?: string): void {
    if (!item || typeof item !== 'object') return;
    const node = item as SiteStructureNode;
    const effectiveId = typeof node.id === 'string' && node.id ? node.id : fallbackId;
    if (effectiveId) {
      ids.add(effectiveId);
    }
    if (typeof node.url === 'string' && node.url) {
      const normalized = toRouteKey(node.url);
      if (normalized) {
        routes.add(normalized);
        if (effectiveId) {
          idToRoute.set(effectiveId, normalized);
        }
      }
    }
  }

  function visitRecursive(item: unknown, fallbackId?: string): void {
    if (!item || typeof item !== 'object') return;
    registerNode(item, fallbackId);
    const node = item as SiteStructureNode;
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        visitRecursive(child);
      }
    }
  }

  if (struct.homepage && typeof struct.homepage === 'object') {
    if (childrenMode === 'recursive') {
      visitRecursive(struct.homepage, options.defaultHomepageId);
    } else {
      registerNode(struct.homepage, options.defaultHomepageId);
    }
  }

  if (Array.isArray(struct.pillars)) {
    for (const pillar of struct.pillars) {
      if (childrenMode === 'recursive') {
        visitRecursive(pillar);
      } else {
        registerNode(pillar);
        if (
          childrenMode === 'pillars' &&
          pillar &&
          typeof pillar === 'object' &&
          Array.isArray((pillar as SiteStructureNode).children)
        ) {
          const children = (pillar as SiteStructureNode).children as unknown[];
          for (const child of children) {
            registerNode(child);
          }
        }
      }
    }
  }

  for (const sectionKey of SECTION_KEYS) {
    const entries = struct[sectionKey];
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (childrenMode === 'recursive') {
          visitRecursive(entry);
        } else {
          registerNode(entry);
        }
      }
    }
  }

  return { routes, ids, idToRoute };
}

/**
 * Loads and parses `siteStructure` from either a JSON file path or an already-parsed object.
 */
export function loadSiteStructure(
  source: string | SiteStructureData | null | undefined = DEFAULT_SITE_STRUCTURE_PATH,
  options: SiteStructureOptions = {}
): ParsedSiteStructure {
  if (!source) {
    return {
      routes: new Set<string>(),
      ids: new Set<string>(),
      idToRoute: new Map<string, string>(),
    };
  }

  if (typeof source === 'object') {
    return parseSiteStructure(source, options);
  }

  if (!fs.existsSync(source)) {
    return {
      routes: new Set<string>(),
      ids: new Set<string>(),
      idToRoute: new Map<string, string>(),
    };
  }

  try {
    const raw = fs.readFileSync(source, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return parseSiteStructure(parsed, options);
  } catch (error) {
    if (options.ignoreParseError) {
      return {
        routes: new Set<string>(),
        ids: new Set<string>(),
        idToRoute: new Map<string, string>(),
      };
    }
    throw error;
  }
}

/**
 * Loads and normalizes `allowed_exact` entries from `route-registry-allowlist.json` when present,
 * ignoring missing or malformed allowlist files.
 */
export function loadRouteAllowlist(allowlistPath: string = DEFAULT_ALLOWLIST_PATH): string[] {
  if (!allowlistPath || !fs.existsSync(allowlistPath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(allowlistPath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return [];
    }
    const allowedExact = (parsed as { allowed_exact?: unknown }).allowed_exact;
    if (!Array.isArray(allowedExact)) {
      return [];
    }

    const normalized: string[] = [];
    for (const entry of allowedExact) {
      if (typeof entry === 'string') {
        const norm = toRouteKey(entry);
        if (norm) {
          normalized.push(norm);
        }
      }
    }
    return normalized;
  } catch {
    return [];
  }
}

/**
 * Converts a built HTML file path under `distDir` into an unslashed route key by default,
 * or a trailing-slashed canonical route when `options.trailingSlash` is true.
 */
export function htmlFileToRoute(
  distDir: string,
  filePath: string,
  options: DistRouteOptions = {}
): string {
  const rel = (
    process.platform !== 'win32' && (distDir.includes('\\') || filePath.includes('\\'))
      ? path.posix.relative(distDir.replace(/\\/g, '/'), filePath.replace(/\\/g, '/'))
      : path.relative(distDir, filePath).replace(/\\/g, '/')
  ).replace(/^\/+/, '');
  let rawPath: string;
  if (rel === '' || rel === 'index.html') {
    rawPath = '/';
  } else if (rel.endsWith('/index.html')) {
    rawPath = '/' + rel.slice(0, -11);
  } else if (rel.endsWith('.html')) {
    rawPath = '/' + rel.slice(0, -5);
  } else {
    rawPath = '/' + rel;
  }

  const routeKey = toRouteKey(rawPath) || '/';
  if (options.trailingSlash) {
    return routeKey === '/' ? '/' : `${routeKey}/`;
  }
  return routeKey;
}

/**
 * Maps an iterable of HTML file paths in `distDir` into a Set of normalized routes.
 */
export function mapHtmlFilesToRoutes(
  distDir: string,
  htmlFiles: Iterable<string>,
  options: DistRouteOptions = {}
): Set<string> {
  const routes = new Set<string>();
  for (const file of htmlFiles) {
    routes.add(htmlFileToRoute(distDir, file, options));
  }
  return routes;
}

/**
 * Scans `distDir` via `getHtmlFiles` and returns normalized built routes.
 */
export function loadDistRoutes(distDir: string, options: DistRouteOptions = {}): Set<string> {
  const htmlFiles = getHtmlFiles(distDir);
  return mapHtmlFilesToRoutes(distDir, htmlFiles, options);
}
