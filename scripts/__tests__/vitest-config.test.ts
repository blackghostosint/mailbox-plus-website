import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  createSharedVitestConfig,
  SHARED_COVERAGE_THRESHOLDS,
  SHARED_TEST_TIMEOUT,
  SHARED_VITEST_ALIASES,
  type VitestProjectConfig,
} from '../lib/vitest-shared.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const VITEST_CONFIG_PATHS = ['vitest.config.ts', 'astro/vitest.config.ts'] as const;
const ALL_VITEST_CONFIG_SOURCES = ['scripts/lib/vitest-shared.ts', ...VITEST_CONFIG_PATHS] as const;

type ViteAliasEntry = { find: string | RegExp; replacement: string };

interface ResolvedVitestConfig {
  resolve?: {
    alias?: Record<string, string> | ViteAliasEntry[];
  };
  test?: {
    testTimeout?: number;
    projects?: VitestProjectConfig[];
    coverage?: {
      provider?: string;
      reporter?: string[];
      reportsDirectory?: string;
      include?: string[];
      exclude?: string[];
      thresholds?: {
        statements?: number;
        branches?: number;
        functions?: number;
        lines?: number;
      };
    };
  };
}

function normalizeAliases(
  alias: Record<string, string> | ViteAliasEntry[] | undefined
): Record<string, string> {
  if (!alias) return {};
  if (!Array.isArray(alias)) return alias;
  const entries: Record<string, string> = {};
  for (const item of alias) {
    if (typeof item.find === 'string') {
      entries[item.find] = item.replacement;
    }
  }
  return entries;
}

interface ParsedWrapperSource {
  raw: string;
  propertyNames: Set<string>;
  importSpecifiers: string[];
  callsGetViteConfigWithSharedFactory: boolean;
}

function getPropertyName(nameNode: ts.PropertyName): string | null {
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text;
  }
  return null;
}

function inspectConfigSource(relPath: string): ParsedWrapperSource {
  const absPath = path.join(REPO_ROOT, relPath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const sourceFile = ts.createSourceFile(
    relPath,
    raw,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );

  const propertyNames = new Set<string>();
  const importSpecifiers: string[] = [];
  let callsGetViteConfigWithSharedFactory = false;

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      importSpecifiers.push(node.moduleSpecifier.text);
    }
    if (ts.isPropertyAssignment(node)) {
      const name = getPropertyName(node.name);
      if (name) propertyNames.add(name);
    }
    if (
      ts.isExportAssignment(node) &&
      ts.isCallExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'getViteConfig' &&
      node.expression.arguments.length > 0 &&
      ts.isCallExpression(node.expression.arguments[0]) &&
      ts.isIdentifier(node.expression.arguments[0].expression) &&
      node.expression.arguments[0].expression.text === 'createSharedVitestConfig'
    ) {
      callsGetViteConfigWithSharedFactory = true;
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return {
    raw,
    propertyNames,
    importSpecifiers,
    callsGetViteConfigWithSharedFactory,
  };
}

async function resolveWrapperConfig(relPath: string): Promise<ResolvedVitestConfig> {
  const absPath = path.join(REPO_ROOT, relPath);
  const mod = (await import(pathToFileURL(absPath).href)) as {
    default: (env: { mode: string; command: string }) => Promise<ResolvedVitestConfig>;
  };
  expect(typeof mod.default).toBe('function');
  return mod.default({ mode: 'test', command: 'serve' });
}

function collectTsxTestFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxTestFiles(fullPath));
    } else if (/\.(test|spec)\.tsx$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

describe('vitest-config', () => {
  it.each(ALL_VITEST_CONFIG_SOURCES)('%s removes Vitest 3 environmentMatchGlobs', (relPath) => {
    const { raw, propertyNames } = inspectConfigSource(relPath);

    expect(raw).not.toContain('environmentMatchGlobs');
    expect(propertyNames.has('environmentMatchGlobs')).toBe(false);
  });

  it.each(VITEST_CONFIG_PATHS)(
    '%s delegates to scripts/lib/vitest-shared.ts without duplicating shared settings',
    (relPath) => {
      const { raw, propertyNames, importSpecifiers, callsGetViteConfigWithSharedFactory } =
        inspectConfigSource(relPath);

      expect(callsGetViteConfigWithSharedFactory).toBe(true);
      expect(importSpecifiers.some((spec) => spec.endsWith('scripts/lib/vitest-shared.ts'))).toBe(
        true
      );

      // Shared aliases, timeout, and coverage thresholds must live only in vitest-shared.ts
      expect(propertyNames.has('alias')).toBe(false);
      expect(propertyNames.has('testTimeout')).toBe(false);
      expect(propertyNames.has('thresholds')).toBe(false);
      expect(raw).not.toContain('@google/generative-ai');
      expect(raw).not.toContain('91.95');
      expect(raw).not.toContain('77.01');
      expect(raw).not.toContain('91.35');
      expect(raw).not.toContain('93.28');
    }
  );

  it('builds aligned root and astro configs from createSharedVitestConfig', () => {
    const rootConfig = createSharedVitestConfig({ scope: 'root' });
    const astroConfig = createSharedVitestConfig({ scope: 'astro' });

    for (const cfg of [rootConfig, astroConfig]) {
      expect(cfg.resolve.alias).toEqual(SHARED_VITEST_ALIASES);
      expect(Object.keys(cfg.resolve.alias)).toEqual([
        '@google/generative-ai',
        'dotenv',
        'stripe',
        'sharp',
        'resend',
      ]);
      expect(cfg.test.testTimeout).toBe(SHARED_TEST_TIMEOUT);
      expect(cfg.test.coverage.provider).toBe('v8');
      expect(cfg.test.coverage.reporter).toEqual(['text', 'json', 'json-summary', 'html']);
      expect(cfg.test.coverage.thresholds).toEqual(SHARED_COVERAGE_THRESHOLDS);
    }

    expect(rootConfig.test.coverage.reportsDirectory).toBe('./astro/coverage');
    expect(rootConfig.test.coverage.include).toEqual(['astro/src/**/*.{ts,tsx,js,jsx}']);

    expect(astroConfig.test.coverage.reportsDirectory).toBe('./coverage');
    expect(astroConfig.test.coverage.include).toEqual(['src/**/*.{ts,tsx,js,jsx}']);

    const astroUnit = astroConfig.test.projects.find((p) => p.test.name === 'unit')!;
    expect(astroUnit.test.include).toEqual([
      'src/**/*.{test,spec}.ts',
      '../netlify/functions/**/*.{test,spec}.ts',
      '../shared/**/*.{test,spec}.ts',
      '../scripts/__tests__/**/*.{test,spec}.ts',
      '../scripts/lib/__tests__/**/*.{test,spec}.ts',
      '../scripts/verify/__tests__/**/*.{test,spec}.ts',
    ]);
    expect(astroUnit.test.exclude).toContain('../knowledge/__tests__/**');
    expect(astroUnit.test.include).not.toContain('../knowledge/**/*.{test,spec}.ts');
    expect(astroUnit.test.include).not.toContain('../scripts/**/*.{test,spec}.ts');
  });

  it.each([
    {
      relPath: 'vitest.config.ts',
      expectedProjects: ['unit', 'unit-dom', 'retrieval', 'seo', 'a11y'],
      expectedReportsDir: './astro/coverage',
      expectedCoverageInclude: ['astro/src/**/*.{ts,tsx,js,jsx}'],
      expectedKnowledgeExclude: 'knowledge/__tests__/**',
    },
    {
      relPath: 'astro/vitest.config.ts',
      expectedProjects: ['unit', 'unit-dom'],
      expectedReportsDir: './coverage',
      expectedCoverageInclude: ['src/**/*.{ts,tsx,js,jsx}'],
      expectedKnowledgeExclude: '../knowledge/__tests__/**',
    },
  ])(
    '$relPath resolves expected projects, aliases, timeout, and coverage config',
    async ({
      relPath,
      expectedProjects,
      expectedReportsDir,
      expectedCoverageInclude,
      expectedKnowledgeExclude,
    }) => {
      const resolved = await resolveWrapperConfig(relPath);

      expect(resolved.test?.testTimeout).toBe(20000);
      expect(normalizeAliases(resolved.resolve?.alias)).toMatchObject(SHARED_VITEST_ALIASES);

      const projects = resolved.test?.projects ?? [];
      expect(projects.map((p) => p.test.name)).toEqual(expectedProjects);

      const unit = projects.find((p) => p.test.name === 'unit');
      const unitDom = projects.find((p) => p.test.name === 'unit-dom');

      expect(unit).toBeDefined();
      expect(unitDom).toBeDefined();

      expect(unit!.extends).toBe(true);
      expect(unit!.test.environment).toBe('node');
      expect(unit!.test.globals).toBe(true);
      expect(unit!.test.include.length).toBeGreaterThan(0);
      for (const pattern of unit!.test.include) {
        expect(pattern.endsWith('.ts')).toBe(true);
        expect(pattern).not.toContain('tsx');
      }
      expect(unit!.test.exclude).toContain(expectedKnowledgeExclude);

      expect(unitDom!.extends).toBe(true);
      expect(unitDom!.test.environment).toBe('happy-dom');
      expect(unitDom!.test.globals).toBe(true);
      expect(unitDom!.test.include).toEqual(
        unit!.test.include.map((pattern) => pattern.replace(/\.ts$/, '.tsx'))
      );
      expect(unitDom!.test.exclude).toEqual(unit!.test.exclude);

      expect(resolved.test?.coverage?.provider).toBe('v8');
      expect(resolved.test?.coverage?.reportsDirectory).toBe(expectedReportsDir);
      expect(resolved.test?.coverage?.include).toEqual(expectedCoverageInclude);
      expect(resolved.test?.coverage?.thresholds).toEqual({
        statements: 91.95,
        branches: 77.01,
        functions: 91.35,
        lines: 93.28,
      });
    }
  );

  it('routes existing .test.tsx suites through unit-dom without inline happy-dom pragmas', () => {
    const tsxTests = collectTsxTestFiles(path.join(REPO_ROOT, 'astro/src'));
    expect(tsxTests.length).toBeGreaterThanOrEqual(4);

    for (const absFile of tsxTests) {
      const content = fs.readFileSync(absFile, 'utf8');
      expect(
        content,
        `${path.relative(REPO_ROOT, absFile)} should rely on unit-dom instead of an inline happy-dom pragma`
      ).not.toMatch(/@vitest-environment\s+happy-dom/);
    }
  });
});
