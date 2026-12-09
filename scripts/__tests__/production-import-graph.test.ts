import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeExportReachability,
  type UnreferencedExportFinding,
} from '../lib/export-reachability';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const IGNORED_DIRS = new Set(['node_modules', '.git', '.astro', 'dist', 'coverage']);

const SOURCE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs|astro)$/;
const TEST_FILE_RE = /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/;

/**
 * Intentional build/sync scripts under astro/src/scripts/ that run via Vitest CLI
 * (e.g. `npm run vault:extract`) to export live configuration data.
 */
const INTENTIONAL_BUILD_SCRIPTS = new Set([
  'astro/src/scripts/vault-extract.test.ts',
  'astro/src/scripts/facts-sync.test.ts',
]);

const DEFERRED_ORPHAN_ALLOWLIST = new Set<string>();

/**
 * Narrow, explicitly documented allowlist for named value exports that have no
 * non-test production caller. CI fails via `staleAllowlistEntries` if any entry
 * is removed or gains a production caller.
 */
const EXPORT_REACHABILITY_ALLOWLIST = new Set<string>([
  // Intentional unit-test isolation & state-inspection hooks
  'astro/src/lib/announcer.ts#getPoliteMessage',
  'astro/src/lib/announcer.ts#getAssertiveMessage',
  'astro/src/lib/announcer.ts#resetAnnouncer',
  'astro/src/lib/browser-storage.ts#resetMemoryStorage',
  'astro/src/lib/recaptcha-loader.ts#resetRecaptchaLoader',
  'astro/src/lib/reviews.ts#resetReviewsCache',
  'astro/src/utils/articleLoader.ts#invalidateArticleCache',
  'netlify/functions/lib/cors.ts#resetDefaultAllowedOriginsState',
  'netlify/functions/lib/rate-limiter.ts#resetRateLimitMemory',
  'netlify/functions/lib/rate-limiter.ts#getMemoryStoreSize',

  // Out-of-scope / deferred pre-existing exports
  'astro/src/config/locations.ts#primaryLocations',
  'astro/src/config/locations.ts#secondaryLocations',
  'astro/src/utils/site-registry.ts#getParentPillarByServiceId',
  'astro/src/utils/url-normalization.ts#toPathKey',
  'astro/src/utils/url-normalization.ts#normalizeRoute',
  'astro/src/utils/url-normalization.ts#normalizePath',
  'netlify/functions/lib/fallbacks.ts#DEFAULT_REVIEW_AUTHOR',
  'netlify/functions/lib/fallbacks.ts#DEFAULT_REVIEW_RATING',
  'netlify/functions/lib/fallbacks.ts#getFallbackReviewAuthor',
  'netlify/functions/lib/fallbacks.ts#getFallbackReviewRating',
]);

function toPosixRel(rootDir: string, absPath: string): string {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

function walkRepoFiles(rootDir: string, subDir = ''): string[] {
  const startDir = subDir ? path.join(rootDir, subDir) : rootDir;
  if (!fs.existsSync(startDir)) return [];

  const results: string[] = [];
  const stack = [startDir];

  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        results.push(toPosixRel(rootDir, fullPath));
      }
    }
  }

  return results.sort();
}

function isTestFile(relPath: string): boolean {
  return TEST_FILE_RE.test(relPath) || relPath.includes('/__tests__/');
}

function resolveImportSpecifier(
  rootDir: string,
  fromRelPath: string,
  specifier: string
): string | null {
  let targetBase: string;
  if (specifier.startsWith('@/')) {
    targetBase = path.join(rootDir, 'astro/src', specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    targetBase = path.resolve(rootDir, path.dirname(fromRelPath), specifier);
  } else {
    return null;
  }

  const stripped = targetBase.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '');
  const candidates = [
    targetBase,
    `${targetBase}.ts`,
    `${targetBase}.tsx`,
    `${targetBase}.js`,
    `${targetBase}.mjs`,
    `${targetBase}.astro`,
    `${targetBase}.json`,
    `${stripped}.ts`,
    `${stripped}.tsx`,
    `${stripped}.js`,
    `${stripped}.mjs`,
    `${stripped}.astro`,
    path.join(targetBase, 'index.ts'),
    path.join(targetBase, 'index.tsx'),
    path.join(targetBase, 'index.js'),
    path.join(targetBase, 'index.astro'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return toPosixRel(rootDir, candidate);
    }
  }

  return null;
}

const IMPORT_SPECIFIER_RE = /(?:from|import)\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

export function analyzeProductionGraph(
  rootDir: string,
  options: { deferredAllowlist?: Set<string> } = {}
): {
  iconImportViolations: Array<{ file: string; specifier: string }>;
  decommissionedTokenViolations: Array<{ file: string; token: string }>;
  orphanedModules: string[];
  reachableModules: Set<string>;
} {
  const allowlist = options.deferredAllowlist ?? DEFERRED_ORPHAN_ALLOWLIST;
  const allFiles = [
    ...walkRepoFiles(rootDir, 'astro'),
    ...walkRepoFiles(rootDir, 'netlify/functions'),
    ...walkRepoFiles(rootDir, 'scripts'),
    ...walkRepoFiles(rootDir, 'knowledge'),
    ...walkRepoFiles(rootDir, 'shared'),
  ];
  for (const rootConfig of ['tsconfig.json', 'vitest.config.ts']) {
    if (fs.existsSync(path.join(rootDir, rootConfig))) {
      allFiles.push(rootConfig);
    }
  }

  const iconImportViolations: Array<{ file: string; specifier: string }> = [];
  const decommissionedTokenViolations: Array<{ file: string; token: string }> = [];

  const scanTargets = allFiles.filter(
    (f) => f.startsWith('astro/') || f === 'tsconfig.json' || f === 'vitest.config.ts'
  );

  for (const relFile of scanTargets) {
    const content = fs.readFileSync(path.join(rootDir, relFile), 'utf8');

    IMPORT_SPECIFIER_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = IMPORT_SPECIFIER_RE.exec(content)) !== null) {
      const spec = match[1] || match[2];
      if (spec && spec.startsWith('~icons/')) {
        iconImportViolations.push({ file: relFile, specifier: spec });
      }
    }

    for (const token of ['~icons/', 'IconComponent', 'isFullWidth']) {
      if (content.includes(token)) {
        decommissionedTokenViolations.push({ file: relFile, token });
      }
    }
  }

  // Entrypoints: live pages, Astro config, serverless handlers, CLI/audit scripts, and intentional build extractors
  const entrypoints = allFiles.filter((f) => {
    if (f.startsWith('astro/src/pages/') && SOURCE_FILE_RE.test(f) && !isTestFile(f)) return true;
    if (f === 'astro/astro.config.mjs') return true;
    if (/^netlify\/functions\/[^/]+\.ts$/.test(f) && !isTestFile(f)) return true;
    if (INTENTIONAL_BUILD_SCRIPTS.has(f)) return true;
    if (
      (f.startsWith('scripts/') || f.startsWith('knowledge/')) &&
      SOURCE_FILE_RE.test(f) &&
      !isTestFile(f)
    ) {
      return true;
    }
    return false;
  });

  const reachable = new Set<string>();
  const queue = [...entrypoints];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (reachable.has(current)) continue;
    reachable.add(current);

    const absCurrent = path.join(rootDir, current);
    if (!fs.existsSync(absCurrent) || !SOURCE_FILE_RE.test(current)) continue;

    const content = fs.readFileSync(absCurrent, 'utf8');
    IMPORT_SPECIFIER_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = IMPORT_SPECIFIER_RE.exec(content)) !== null) {
      const spec = match[1] || match[2];
      if (!spec) continue;
      const resolved = resolveImportSpecifier(rootDir, current, spec);
      if (resolved && !reachable.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  const productionCandidates = allFiles.filter(
    (f) =>
      (f.startsWith('astro/src/') || f.startsWith('netlify/functions/lib/')) &&
      SOURCE_FILE_RE.test(f) &&
      !f.endsWith('.d.ts') &&
      !isTestFile(f) &&
      !allowlist.has(f)
  );

  const orphanedModules = productionCandidates.filter((f) => !reachable.has(f));

  return {
    iconImportViolations,
    decommissionedTokenViolations,
    orphanedModules,
    reachableModules: reachable,
  };
}

describe('production-import-graph', () => {
  it('rejects ~icons/* imports, IconComponent, and isFullWidth across astro/, tsconfig.json, and vitest.config.ts', () => {
    const { iconImportViolations, decommissionedTokenViolations } =
      analyzeProductionGraph(REPO_ROOT);

    expect(iconImportViolations).toEqual([]);
    expect(decommissionedTokenViolations).toEqual([]);
  });

  it('reports zero unreferenced production modules in astro/src/ and netlify/functions/lib/', () => {
    const { orphanedModules } = analyzeProductionGraph(REPO_ROOT);
    expect(orphanedModules).toEqual([]);
  });

  it('reports zero unreferenced named value exports or unused re-exports in reachable production modules', () => {
    const { reachableModules } = analyzeProductionGraph(REPO_ROOT);
    const { unreferencedExports, staleAllowlistEntries } = analyzeExportReachability(REPO_ROOT, {
      reachableFiles: reachableModules,
      allowlist: EXPORT_REACHABILITY_ALLOWLIST,
    });

    const formatFinding = (f: UnreferencedExportFinding) =>
      `${f.file}:${f.line} ${f.symbol} (${f.kind})`;

    expect(unreferencedExports.map(formatFinding)).toEqual([]);
    expect(staleAllowlistEntries).toEqual([]);
  });

  it('ensures every individual FAQ module in astro/src/config/faqs/ is consumed outside the faqs barrel', () => {
    const faqFiles = walkRepoFiles(REPO_ROOT, 'astro/src/config/faqs').filter(
      (f) => f.endsWith('.ts') && path.basename(f) !== 'index.ts'
    );
    const consumerFiles = walkRepoFiles(REPO_ROOT, 'astro/src').filter(
      (f) => !f.startsWith('astro/src/config/faqs/') && SOURCE_FILE_RE.test(f)
    );
    const consumerContents = consumerFiles.map((f) =>
      fs.readFileSync(path.join(REPO_ROOT, f), 'utf8')
    );

    const unreferencedFaqFiles: string[] = [];
    for (const faqFile of faqFiles) {
      const content = fs.readFileSync(path.join(REPO_ROOT, faqFile), 'utf8');
      const exportedSymbols = [...content.matchAll(/export const (\w+)/g)].map((m) => m[1]);
      const baseName = path.basename(faqFile, '.ts');

      const hasConsumer = consumerContents.some(
        (c) => c.includes(baseName) || exportedSymbols.some((sym) => c.includes(sym))
      );
      if (!hasConsumer) {
        unreferencedFaqFiles.push(faqFile);
      }
    }

    expect(unreferencedFaqFiles).toEqual([]);
  });

  it('detects synthetic ~icons/* imports and test-only orphaned modules in fixture workspaces', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'import-graph-guard-'));
    try {
      fs.mkdirSync(path.join(tmpRoot, 'astro/src/pages'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'astro/src/components'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'netlify/functions/lib'), { recursive: true });

      // Live page importing ActiveBanner
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/pages/index.astro'),
        `---\nimport ActiveBanner from '../components/ActiveBanner';\n---\n<ActiveBanner />\n`
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/components/ActiveBanner.tsx'),
        `export default function ActiveBanner() { return null; }\n`
      );

      // Test-only orphan in astro/src/components + ~icons import
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/components/DeadModal.tsx'),
        `import Box from '~icons/lucide/box';\nexport const DeadModal = () => Box;\n`
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/components/DeadModal.test.tsx'),
        `import { DeadModal } from './DeadModal';\nconsole.log(DeadModal);\n`
      );

      // Test-only orphan in netlify/functions/lib
      fs.writeFileSync(
        path.join(tmpRoot, 'netlify/functions/lib/dead-cache.ts'),
        `export const deadCache = new Map();\n`
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'netlify/functions/lib/dead-cache.test.ts'),
        `import { deadCache } from './dead-cache';\nconsole.log(deadCache);\n`
      );

      const report = analyzeProductionGraph(tmpRoot, { deferredAllowlist: new Set() });
      expect(report.iconImportViolations).toEqual([
        { file: 'astro/src/components/DeadModal.tsx', specifier: '~icons/lucide/box' },
      ]);
      expect(report.orphanedModules).toEqual([
        'astro/src/components/DeadModal.tsx',
        'netlify/functions/lib/dead-cache.ts',
      ]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('detects completely unreferenced exports, test-only barrel re-exports, and stale allowlist entries in synthetic fixtures', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'export-reachability-guard-'));
    try {
      fs.mkdirSync(path.join(tmpRoot, 'astro/src/pages'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'astro/src/utils'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, 'astro/src/config/barrel'), { recursive: true });

      // Live Astro page consuming `activeHelper` in frontmatter, `clientHook` in <script>, and `publicItems` from barrel
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/pages/index.astro'),
        [
          '---',
          "import { activeHelper } from '../utils/helpers';",
          "import { publicItems } from '../config/barrel';",
          'const title = activeHelper(publicItems.length);',
          '---',
          '<h1>{title}</h1>',
          '<script>',
          "  import { clientHook } from '../utils/helpers';",
          '  clientHook();',
          '</script>',
        ].join('\n')
      );

      // Reachable utility module with:
      // - activeHelper (used in Astro frontmatter)
      // - clientHook (used in Astro <script>)
      // - internalHelper (used internally by activeHelper, exported for unit tests)
      // - deadExport (completely unreferenced)
      // - resetCache (intentional allowlisted test hook)
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/utils/helpers.ts'),
        [
          'export const internalHelper = (n: number) => `items:${n}`;',
          'export const activeHelper = (n: number) => internalHelper(n);',
          'export const clientHook = () => true;',
          'export const deadExport = () => "unused";',
          'export const resetCache = () => undefined;',
        ].join('\n')
      );

      // Barrel module with a live export + a test-only re-export from ./factory
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/config/barrel/factory.ts'),
        [
          'export const buildItem = (name: string) => ({ name });',
          'export const testOnlyFactoryHelper = () => "only-for-tests";',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/config/barrel/index.ts'),
        [
          "import { buildItem } from './factory';",
          "export { testOnlyFactoryHelper } from './factory';",
          "export const publicItems = [buildItem('a')];",
        ].join('\n')
      );

      // Unit test importing the test-only barrel re-export (must NOT count as a production caller)
      fs.writeFileSync(
        path.join(tmpRoot, 'astro/src/config/barrel/index.test.ts'),
        [
          "import { testOnlyFactoryHelper } from './index';",
          'console.log(testOnlyFactoryHelper());',
        ].join('\n')
      );

      const { reachableModules } = analyzeProductionGraph(tmpRoot, {
        deferredAllowlist: new Set(),
      });
      const report = analyzeExportReachability(tmpRoot, {
        reachableFiles: reachableModules,
        allowlist: new Set([
          'astro/src/utils/helpers.ts#resetCache',
          'astro/src/utils/helpers.ts#activeHelper', // stale: has a live Astro caller
        ]),
      });

      expect(report.unreferencedExports).toEqual([
        {
          file: 'astro/src/config/barrel/factory.ts',
          symbol: 'testOnlyFactoryHelper',
          line: 2,
          kind: 'declaration',
        },
        {
          file: 'astro/src/config/barrel/index.ts',
          symbol: 'testOnlyFactoryHelper',
          line: 2,
          kind: 're-export',
        },
        {
          file: 'astro/src/utils/helpers.ts',
          symbol: 'deadExport',
          line: 4,
          kind: 'declaration',
        },
      ]);
      expect(report.staleAllowlistEntries).toEqual(['astro/src/utils/helpers.ts#activeHelper']);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
