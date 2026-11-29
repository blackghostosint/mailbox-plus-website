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

function isHtmlTagBoundary(ch: string | undefined): boolean {
  return (
    ch === undefined ||
    ch === '>' ||
    ch === '/' ||
    ch === ' ' ||
    ch === '\t' ||
    ch === '\n' ||
    ch === '\r' ||
    ch === '\f'
  );
}

function stripAstroFrontmatter(astroSource: string): string {
  if (!astroSource.startsWith('---')) {
    return astroSource;
  }
  const afterOpen = astroSource[3];
  if (afterOpen !== '\n' && afterOpen !== '\r') {
    return astroSource;
  }
  let searchFrom = 3;
  while (searchFrom < astroSource.length) {
    const fenceIdx = astroSource.indexOf('\n---', searchFrom);
    if (fenceIdx === -1) {
      return astroSource;
    }
    const afterClose = astroSource[fenceIdx + 4];
    if (afterClose === undefined || afterClose === '\n' || afterClose === '\r') {
      return astroSource.slice(fenceIdx + 4);
    }
    searchFrom = fenceIdx + 4;
  }
  return astroSource;
}

function scanScriptOpenTag(
  source: string,
  attrStart: number
): { endIndex: number; selfClosing: boolean; attrs: string } {
  let quote: '"' | "'" | null = null;
  let braceDepth = 0;
  let jsString: '"' | "'" | '`' | null = null;
  let lastTokenBeforeClose = '';

  for (let i = attrStart; i < source.length; i++) {
    const ch = source[i];

    if (braceDepth > 0) {
      if (jsString !== null) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === jsString) {
          jsString = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        jsString = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth--;
      }
      continue;
    }

    if (quote !== null) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      lastTokenBeforeClose = ch;
      continue;
    }

    if (ch === '{') {
      braceDepth = 1;
      lastTokenBeforeClose = ch;
      continue;
    }

    if (ch === '>') {
      return {
        endIndex: i,
        selfClosing: lastTokenBeforeClose === '/',
        attrs: source.slice(attrStart, i),
      };
    }

    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r' && ch !== '\f') {
      lastTokenBeforeClose = ch;
    }
  }

  return {
    endIndex: source.length,
    selfClosing: false,
    attrs: source.slice(attrStart),
  };
}

function isJsonDataScript(attrs: string): boolean {
  return /\btype\s*=\s*(?:["']application\/(?:ld\+)?json["']|application\/(?:ld\+)?json(?=[/\s>]|$))/i.test(
    attrs
  );
}

export function extractExecutableScripts(astroSource: string): string[] {
  const scripts: string[] = [];
  const templateBody = stripAstroFrontmatter(astroSource);
  const lowerBody = templateBody.toLowerCase();

  let cursor = 0;
  while (cursor < templateBody.length) {
    const ltIndex = templateBody.indexOf('<', cursor);
    if (ltIndex === -1) {
      break;
    }

    if (templateBody.startsWith('<!--', ltIndex)) {
      const commentEnd = templateBody.indexOf('-->', ltIndex + 4);
      cursor = commentEnd === -1 ? templateBody.length : commentEnd + 3;
      continue;
    }

    if (lowerBody.startsWith('<script', ltIndex) && isHtmlTagBoundary(lowerBody[ltIndex + 7])) {
      const openTag = scanScriptOpenTag(templateBody, ltIndex + 7);
      if (openTag.endIndex >= templateBody.length) {
        break;
      }

      if (openTag.selfClosing) {
        if (!isJsonDataScript(openTag.attrs) && /\bset:html\s*=/i.test(openTag.attrs)) {
          scripts.push(openTag.attrs);
        }
        cursor = openTag.endIndex + 1;
        continue;
      }

      let searchCloseFrom = openTag.endIndex + 1;
      let closeStart = -1;
      let closeEnd = templateBody.length;

      while (searchCloseFrom < templateBody.length) {
        const candidate = lowerBody.indexOf('</script', searchCloseFrom);
        if (candidate === -1) {
          break;
        }
        if (isHtmlTagBoundary(lowerBody[candidate + 8])) {
          closeStart = candidate;
          const gtIdx = templateBody.indexOf('>', candidate + 8);
          closeEnd = gtIdx === -1 ? templateBody.length : gtIdx + 1;
          break;
        }
        searchCloseFrom = candidate + 8;
      }

      const bodyEnd = closeStart === -1 ? templateBody.length : closeStart;
      const body = templateBody.slice(openTag.endIndex + 1, bodyEnd);

      if (!isJsonDataScript(openTag.attrs)) {
        scripts.push(body);
      }

      cursor = closeEnd;
      continue;
    }

    cursor = ltIndex + 1;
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

  it('extracts executable scripts across spaced closing tags, self-closing JSON-LD tags, comments, and frontmatter', () => {
    const fixture = [
      '---',
      'const inlineExample = "<script>ignoredInFrontmatter()</script>";',
      '---',
      '<!-- <script>ignoredInComment()</script> -->',
      '<script type="application/ld+json" set:html={a > b ? "{}" : "[]"} />',
      '<script>firstBlock();</script >',
      '<SCRIPT data-test="a > b">secondBlock();</SCRIPT\t\n bar="baz">',
      '<script type="application/json">{"ignored":true}</script >',
    ].join('\n');

    expect(extractExecutableScripts(fixture)).toEqual(['firstBlock();', 'secondBlock();']);

    const baseLayoutPath = path.join(astroSrcDir, 'layouts/BaseLayout.astro');
    const baseLayoutScripts = extractExecutableScripts(fs.readFileSync(baseLayoutPath, 'utf-8'));
    expect(baseLayoutScripts).toHaveLength(1);
    expect(baseLayoutScripts[0]).toContain('onPageLifecycle');
  });
});
