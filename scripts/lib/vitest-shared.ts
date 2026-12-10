import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');

export type VitestConfigScope = 'root' | 'astro';

export interface VitestProjectConfig {
  extends: true;
  test: {
    name: string;
    environment: 'node' | 'happy-dom';
    globals: true;
    include: string[];
    exclude: string[];
  };
}

export interface SharedVitestConfigOptions {
  scope: VitestConfigScope;
  extraProjects?: VitestProjectConfig[];
}

export const SHARED_VITEST_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  '@google/generative-ai': path.resolve(REPO_ROOT, 'node_modules/@google/generative-ai'),
  dotenv: path.resolve(REPO_ROOT, 'node_modules/dotenv'),
  stripe: path.resolve(REPO_ROOT, 'node_modules/stripe'),
  sharp: path.resolve(REPO_ROOT, 'node_modules/sharp'),
  resend: path.resolve(REPO_ROOT, 'node_modules/resend'),
});

// 20s: IO-heavy tests (article corpus parsing, vault-sync shell scripts)
// routinely exceed vitest's 5s default when the full 1200-test suite
// saturates the runner. 5s flaked ~2-3 tests per run, different each time.
export const SHARED_TEST_TIMEOUT = 20000;

export const SHARED_UNIT_INCLUDE_BASES: readonly string[] = Object.freeze([
  'astro/src/**/*.{test,spec}',
  'netlify/functions/**/*.{test,spec}',
  'shared/**/*.{test,spec}',
  'scripts/__tests__/**/*.{test,spec}',
  'scripts/lib/__tests__/**/*.{test,spec}',
  'scripts/verify/__tests__/**/*.{test,spec}',
]);

export const SHARED_UNIT_EXCLUDES: readonly string[] = Object.freeze([
  'scripts/__tests__/audit-a11y.test.ts',
  'scripts/seo/__tests__/**',
  'knowledge/__tests__/**',
  '**/node_modules/**',
  '**/dist/**',
  '**/tests/e2e/**',
]);

export const SHARED_COVERAGE_REPORTERS: readonly string[] = Object.freeze([
  'text',
  'json',
  'json-summary',
  'html',
]);

export const SHARED_COVERAGE_INCLUDE = 'astro/src/**/*.{ts,tsx,js,jsx}';

export const SHARED_COVERAGE_EXCLUDES: readonly string[] = Object.freeze([
  '**/*.{test,spec}.{ts,tsx,js,jsx}',
  '**/__tests__/**',
  '**/*.d.ts',
  '**/dist/**',
  '**/node_modules/**',
  '**/coverage/**',
]);

export const SHARED_COVERAGE_THRESHOLDS = Object.freeze({
  statements: 91.95,
  branches: 77.01,
  functions: 91.35,
  lines: 93.28,
});

function toWorkspaceGlob(pattern: string, scope: VitestConfigScope): string {
  if (scope === 'root' || pattern.startsWith('**/')) {
    return pattern;
  }
  if (pattern.startsWith('astro/')) {
    return pattern.slice('astro/'.length);
  }
  return `../${pattern}`;
}

export function createSharedVitestConfig({ scope, extraProjects = [] }: SharedVitestConfigOptions) {
  const unitExclude = SHARED_UNIT_EXCLUDES.map((pattern) => toWorkspaceGlob(pattern, scope));

  const unitProject: VitestProjectConfig = {
    extends: true,
    test: {
      name: 'unit',
      environment: 'node',
      globals: true,
      include: SHARED_UNIT_INCLUDE_BASES.map((base) => toWorkspaceGlob(`${base}.ts`, scope)),
      exclude: [...unitExclude],
    },
  };

  const unitDomProject: VitestProjectConfig = {
    extends: true,
    test: {
      name: 'unit-dom',
      environment: 'happy-dom',
      globals: true,
      include: SHARED_UNIT_INCLUDE_BASES.map((base) => toWorkspaceGlob(`${base}.tsx`, scope)),
      exclude: [...unitExclude],
    },
  };

  return {
    resolve: {
      alias: { ...SHARED_VITEST_ALIASES },
    },
    test: {
      testTimeout: SHARED_TEST_TIMEOUT,
      projects: [unitProject, unitDomProject, ...extraProjects],
      coverage: {
        provider: 'v8' as const,
        reporter: [...SHARED_COVERAGE_REPORTERS],
        reportsDirectory: scope === 'root' ? './astro/coverage' : './coverage',
        include: [toWorkspaceGlob(SHARED_COVERAGE_INCLUDE, scope)],
        exclude: [...SHARED_COVERAGE_EXCLUDES],
        thresholds: { ...SHARED_COVERAGE_THRESHOLDS },
      },
    },
  };
}
