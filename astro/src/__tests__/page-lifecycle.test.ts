import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const astroSrcDir = path.resolve(__dirname, '..');

function walkFiles(dir: string, predicate: (_filePath: string) => boolean): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'coverage') {
        continue;
      }
      results.push(...walkFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractExecutableScripts(astroSource: string): string[] {
  const scripts: string[] = [];
  const withoutFrontmatter = astroSource.replace(/^---[\s\S]*?---/, '');
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(withoutFrontmatter)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    if (/type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs)) {
      continue;
    }
    scripts.push(body);
  }
  return scripts;
}

describe('Astro View Transitions page lifecycle governance', () => {
  const astroFiles = walkFiles(astroSrcDir, (f) => f.endsWith('.astro'));

  it('discovers Astro templates across layouts, components, and pages', () => {
    expect(astroFiles.length).toBeGreaterThan(20);
  });

  it('rejects raw onDOMReady calls across all astro/src/**/*.astro templates and production modules', () => {
    const offendingAstro: string[] = [];
    for (const file of astroFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      if (/\bonDOMReady\b/.test(content)) {
        offendingAstro.push(path.relative(astroSrcDir, file));
      }
    }
    expect(offendingAstro).toEqual([]);

    const prodTsFiles = walkFiles(
      astroSrcDir,
      (f) =>
        (f.endsWith('.ts') || f.endsWith('.tsx')) &&
        !f.includes('__tests__') &&
        !/\.(test|spec)\.[jt]sx?$/.test(f) &&
        path.basename(f) !== 'dom-utils.ts'
    );
    const offendingTs: string[] = [];
    for (const file of prodTsFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      if (/\bonDOMReady\b/.test(content)) {
        offendingTs.push(path.relative(astroSrcDir, file));
      }
    }
    expect(offendingTs).toEqual([]);
  });

  it('rejects unmanaged executable <script> blocks and raw lifecycle event listeners across astro/src/**/*.astro', () => {
    const unmanagedScripts: string[] = [];
    const rawLifecycleListeners: string[] = [];

    for (const file of astroFiles) {
      const rel = path.relative(astroSrcDir, file);
      const content = fs.readFileSync(file, 'utf-8');
      const scripts = extractExecutableScripts(content);

      scripts.forEach((scriptBody, idx) => {
        if (!/\bonPageLifecycle\s*\(/.test(scriptBody)) {
          unmanagedScripts.push(`${rel} (script #${idx + 1})`);
        }
        if (
          /addEventListener\s*\(\s*['"](?:astro:page-load|astro:before-swap|astro:after-swap|DOMContentLoaded)['"]/.test(
            scriptBody
          )
        ) {
          rawLifecycleListeners.push(`${rel} (script #${idx + 1})`);
        }
      });
    }

    expect(unmanagedScripts).toEqual([]);
    expect(rawLifecycleListeners).toEqual([]);
  });

  it('uses shared data-reveal attributes instead of bespoke section[data-animate] in shipping-label-osint.astro', () => {
    const osintPath = path.join(astroSrcDir, 'pages/research/shipping-label-osint.astro');
    const osintSource = fs.readFileSync(osintPath, 'utf-8');

    expect(osintSource).not.toContain('data-animate');
    expect(osintSource).not.toContain('section-hidden');
    expect(osintSource).not.toContain('section-visible');
    expect(extractExecutableScripts(osintSource)).toEqual([]);
    expect((osintSource.match(/<section\b[^>]*\bdata-reveal\b/g) || []).length).toBe(9);
  });
});
