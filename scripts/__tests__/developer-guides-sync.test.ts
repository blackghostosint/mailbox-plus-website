import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const LIFECYCLE_SCRIPTS = new Set([
  'prebuild',
  'postbuild',
  'pretest:e2e',
  'pretest:e2e:ci',
  'prepare',
]);

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function extractAstroMajorVersion(astroPackageJsonRaw: string): number {
  const pkg = JSON.parse(astroPackageJsonRaw) as {
    dependencies?: Record<string, string>;
  };
  const versionRange = pkg.dependencies?.astro;
  if (!versionRange) {
    throw new Error('astro/package.json is missing dependencies.astro');
  }
  const match = versionRange.match(/(\d+)/);
  if (!match) {
    throw new Error(`Unable to parse major Astro version from "${versionRange}"`);
  }
  return Number.parseInt(match[1], 10);
}

function extractVitestProjectNames(sharedConfigRaw: string, rootConfigRaw: string): string[] {
  const projectNames: string[] = [];
  const nameRe = /\bname:\s*['"]([a-z0-9-]+)['"]/g;
  for (const source of [sharedConfigRaw, rootConfigRaw]) {
    let match: RegExpExecArray | null;
    while ((match = nameRe.exec(source)) !== null) {
      if (!projectNames.includes(match[1])) {
        projectNames.push(match[1]);
      }
    }
  }
  return projectNames;
}

function extractDocumentedScripts(scriptsMd: string): {
  documented: string[];
  duplicates: string[];
} {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const documented: string[] = [];

  for (const line of scriptsMd.split(/\r?\n/)) {
    const match = line.match(/^\|\s*`([^`]+)`\s*\|/);
    if (!match) continue;
    const scriptName = match[1].trim();
    if (seen.has(scriptName)) {
      duplicates.push(scriptName);
    } else {
      seen.add(scriptName);
      documented.push(scriptName);
    }
  }

  return { documented, duplicates };
}

function checkReadmeSync(
  readmeMd: string,
  expectedAstroMajor: number,
  expectedVitestProjects: readonly string[]
): string[] {
  const issues: string[] = [];

  const astroVersionMatches = [...readmeMd.matchAll(/\bAstro\s+(\d+)\b/g)];
  if (astroVersionMatches.length === 0) {
    issues.push(`README.md must mention "Astro ${expectedAstroMajor}"`);
  } else {
    for (const match of astroVersionMatches) {
      const foundMajor = Number.parseInt(match[1], 10);
      if (foundMajor !== expectedAstroMajor) {
        issues.push(
          `README.md mentions "Astro ${foundMajor}", expected "Astro ${expectedAstroMajor}"`
        );
      }
    }
  }

  for (const project of expectedVitestProjects) {
    const projectRe = new RegExp(`(?:\`|\\b)${project}(?:\`|\\b)`);
    if (!projectRe.test(readmeMd)) {
      issues.push(`README.md is missing Vitest project "${project}"`);
    }
  }

  if (!readmeMd.includes('npm run audit:quality')) {
    issues.push('README.md must reference "npm run audit:quality"');
  }

  if (!readmeMd.includes('docs/SCRIPTS.md')) {
    issues.push('README.md must link to "docs/SCRIPTS.md"');
  }

  return issues;
}

function checkScriptsDocSync(
  packageJsonRaw: string,
  scriptsMd: string
): {
  missingScripts: string[];
  staleScripts: string[];
  duplicateScripts: string[];
} {
  const pkg = JSON.parse(packageJsonRaw) as { scripts?: Record<string, string> };
  const expectedScripts = Object.keys(pkg.scripts ?? {})
    .filter((name) => !LIFECYCLE_SCRIPTS.has(name))
    .sort();
  const expectedSet = new Set(expectedScripts);

  const { documented, duplicates } = extractDocumentedScripts(scriptsMd);
  const documentedSet = new Set(documented);

  const missingScripts = expectedScripts.filter((name) => !documentedSet.has(name));
  const staleScripts = documented.filter((name) => !expectedSet.has(name)).sort();

  return {
    missingScripts,
    staleScripts,
    duplicateScripts: duplicates.sort(),
  };
}

describe('developer-guides-sync', () => {
  it('keeps README.md aligned with astro/package.json major version, 5-project Vitest suite, audit:quality, and docs/SCRIPTS.md', () => {
    const readmeMd = readRepoFile('README.md');
    const astroMajor = extractAstroMajorVersion(readRepoFile('astro/package.json'));
    const vitestProjects = extractVitestProjectNames(
      readRepoFile('scripts/lib/vitest-shared.ts'),
      readRepoFile('vitest.config.ts')
    );

    expect(vitestProjects).toEqual(['unit', 'unit-dom', 'retrieval', 'seo', 'a11y']);
    expect(checkReadmeSync(readmeMd, astroMajor, vitestProjects)).toEqual([]);
  });

  it('keeps CONTRIBUTING.md aligned with dynamic service routing, export reachability, and docs/SCRIPTS.md', () => {
    const contributingMd = readRepoFile('CONTRIBUTING.md');

    const requiredReferences = [
      'astro/src/config/services.ts',
      'astro/src/pages/[...slug].astro',
      'astro/src/utils/slug-routing.ts',
      'STATIC_SERVICE_SLUGS',
      'astro/src/layouts/ServiceLayout.astro',
      'astro/src/config/pageMeta.ts',
      'scripts/lib/export-reachability.ts',
      'scripts/__tests__/production-import-graph.test.ts',
      'EXPORT_REACHABILITY_ALLOWLIST',
      'docs/SCRIPTS.md',
    ];

    const missing = requiredReferences.filter((ref) => !contributingMd.includes(ref));
    expect(missing).toEqual([]);
    expect(contributingMd).not.toMatch(/Add page metadata in `astro\/src\/config\/pageMeta\.ts`/);
  });

  it('keeps AGENTS.md aligned with the export reachability gate and allowlist hygiene', () => {
    const agentsMd = readRepoFile('AGENTS.md');

    const requiredReferences = [
      'scripts/lib/export-reachability.ts',
      'scripts/__tests__/production-import-graph.test.ts',
      'EXPORT_REACHABILITY_ALLOWLIST',
    ];

    const missing = requiredReferences.filter((ref) => !agentsMd.includes(ref));
    expect(missing).toEqual([]);
  });

  it('documents every non-lifecycle root script in docs/SCRIPTS.md with zero missing, stale, or duplicate entries', () => {
    const result = checkScriptsDocSync(
      readRepoFile('package.json'),
      readRepoFile('docs/SCRIPTS.md')
    );

    expect(result).toEqual({
      missingScripts: [],
      staleScripts: [],
      duplicateScripts: [],
    });
  });

  it('flags synthetic drift for stale Astro version, missing Vitest projects, and missing/stale scripts', () => {
    const readmeIssues = checkReadmeSync(
      '| Framework | Astro 5 (SSG) |\nVitest: `unit`, `unit-dom`',
      7,
      ['unit', 'unit-dom', 'retrieval', 'seo', 'a11y']
    );
    expect(readmeIssues).toEqual([
      'README.md mentions "Astro 5", expected "Astro 7"',
      'README.md is missing Vitest project "retrieval"',
      'README.md is missing Vitest project "seo"',
      'README.md is missing Vitest project "a11y"',
      'README.md must reference "npm run audit:quality"',
      'README.md must link to "docs/SCRIPTS.md"',
    ]);

    const syntheticPkg = JSON.stringify({
      scripts: {
        prebuild: 'echo prebuild',
        dev: 'astro dev',
        build: 'astro build',
        'new:gate': 'node scripts/new-gate.mjs',
      },
    });
    const syntheticScriptsDoc = [
      '| Script | Description |',
      '| --- | --- |',
      '| `dev` | Start dev server |',
      '| `build` | Build site |',
      '| `old:removed` | Stale script |',
    ].join('\n');

    expect(checkScriptsDocSync(syntheticPkg, syntheticScriptsDoc)).toEqual({
      missingScripts: ['new:gate'],
      staleScripts: ['old:removed'],
      duplicateScripts: [],
    });
  });
});
