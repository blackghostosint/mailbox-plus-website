import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateMarkdownContent,
  isSiteRouteUrl,
  isDynamicOrPlaceholderPath,
  isWebDomain,
  stripLineSuffix,
  slugifyHeading,
  extractMarkdownHeadings,
  ROOT,
} from '../check-doc-links.mjs';

describe('check-doc-links', () => {
  it('passes when markdown contains valid file paths and relative links', () => {
    const markdown = [
      '# Documentation Guide',
      '',
      'Refer to `package.json` and `scripts/verify/README.md`.',
      'Check the security guide at [Security Docs](../../docs/SECURITY.md).',
      'Check website route [Contact Page](/contact-us/).',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, path.join(ROOT, 'scripts', 'verify'), ROOT);
    expect(errors).toHaveLength(0);
  });

  it('detects broken file paths in backticks', () => {
    const markdown = ['# Test Guide', 'Check `non/existent/script/file.js` for details.'].join(
      '\n'
    );

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(1);
    expect(errors[0].type).toBe('BACKTICK');
    expect(errors[0].target).toBe('non/existent/script/file.js');
    expect(errors[0].lineNum).toBe(2);
  });

  it('detects broken markdown link targets', () => {
    const markdown = [
      '# Test Guide',
      'Read the [Nonexistent Guide](./non-existent-guide.md).',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(1);
    expect(errors[0].type).toBe('LINK');
    expect(errors[0].target).toBe('./non-existent-guide.md');
    expect(errors[0].lineNum).toBe(2);
  });

  it('skips external http/https links and website route URLs', () => {
    const markdown = [
      'Visit [Website](https://mailboxplusohio.com).',
      'Check [Services](/services/) and [API Endpoint](/.netlify/functions/health).',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(0);
  });

  it('handles dynamic placeholder paths and wildcard patterns', () => {
    const markdown = [
      'Export search data to `scripts/audits/search-console-data/YYYY-MM-DD.csv`.',
      'Pass parameters `node scripts/verify/verify.mjs article <path.md>`.',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(0);
  });

  it('correctly identifies website route URLs vs repo file paths', () => {
    expect(isSiteRouteUrl('/services/')).toBe(true);
    expect(isSiteRouteUrl('/contact-us/')).toBe(true);
    expect(isSiteRouteUrl('/.netlify/functions/health')).toBe(true);

    expect(isSiteRouteUrl('/docs/SECURITY.md')).toBe(false);
    expect(isSiteRouteUrl('/scripts/verify/README.md')).toBe(false);
  });

  it('correctly detects dynamic path placeholders', () => {
    expect(isDynamicOrPlaceholderPath('search-console-data/YYYY-MM-DD.csv')).toBe(true);
    expect(isDynamicOrPlaceholderPath('reports/*.md')).toBe(true);
    expect(isDynamicOrPlaceholderPath('node verify.mjs <path.md>')).toBe(true);
    expect(isDynamicOrPlaceholderPath('scripts/verify/check-doc-links.mjs')).toBe(false);
  });

  it('correctly identifies web domains and hostnames', () => {
    expect(isWebDomain('mailboxplusohio.com')).toBe(true);
    expect(isWebDomain('google.com')).toBe(true);
    expect(isWebDomain('facebook.com')).toBe(true);
    expect(isWebDomain('subdomain.google.com')).toBe(true);
    expect(isWebDomain('https://mailboxplusohio.com/services/')).toBe(true);

    expect(isWebDomain('scripts/verify/check-doc-links.mjs')).toBe(false);
    expect(isWebDomain('package.json')).toBe(false);
    expect(isWebDomain('google.com.attacker.com')).toBe(false);
  });

  it('does not flag backticked slash prose or prices as broken repo file paths', () => {
    const markdown = [
      '# Pricing & Rules',
      'Avoid `"24/7 access"`, `"USPS/Certified Mail"`, `$5.00 per signature/notarization`, and `$5/pkg`.',
      'Real broken repo path: `docs/does-not-exist-anywhere.md`.',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(1);
    expect(errors[0].target).toBe('docs/does-not-exist-anywhere.md');
    expect(errors[0].lineNum).toBe(3);
  });

  it('rejects missing uppercase dynamic directories without truncating prefix on placeholder letters', () => {
    const markdown = [
      'Missing dir with angle placeholder: `docs/MISSING_DIR/<file>.md`.',
      'Missing uppercase monthly path: `docs/MONTHLY/nonexistent/YYYY-MM.md`.',
      'Missing root uppercase dir: `MISSING_DIR/YYYY-MM.md`.',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(3);
    expect(errors.map((e) => e.target)).toEqual([
      'docs/MISSING_DIR/<file>.md',
      'docs/MONTHLY/nonexistent/YYYY-MM.md',
      'MISSING_DIR/YYYY-MM.md',
    ]);
    expect(errors.every((e) => e.type === 'BACKTICK')).toBe(true);
  });

  it('strips :line and :start-end suffixes (with optional L prefix) when validating backtick paths', () => {
    expect(stripLineSuffix('scripts/verify/verify.mjs:1672')).toBe('scripts/verify/verify.mjs');
    expect(stripLineSuffix('netlify.toml:78-89')).toBe('netlify.toml');
    expect(stripLineSuffix('docs/SECURITY.md:L15-L20')).toBe('docs/SECURITY.md');
    expect(stripLineSuffix('docs/SECURITY.md:L15')).toBe('docs/SECURITY.md');

    const markdown = [
      'Valid single line ref: `scripts/verify/verify.mjs:1672`.',
      'Valid range ref: `netlify.toml:78-89`.',
      'Valid L-prefixed range ref: `docs/SECURITY.md:L15-L20`.',
      'Broken line ref: `NONEXISTENT.md:10`.',
      'Broken L-prefixed range ref: `NONEXISTENT.md:L10-L20`.',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(2);
    expect(errors.map((e) => e.target)).toEqual(['NONEXISTENT.md:10', 'NONEXISTENT.md:L10-L20']);
    expect(errors.map((e) => e.lineNum)).toEqual([4, 5]);
  });

  it('validates same-file heading anchors using GFM rules, skipping fenced code blocks and deduplicating headings', () => {
    const markdown = [
      '# Main Guide',
      '',
      '## 1. Setup & Usage',
      '',
      '```md',
      '## Heading Inside Fence',
      '```',
      '',
      '~~~md',
      '## Heading Inside Tilde Fence',
      '~~~',
      '',
      '## Repeated Section',
      '## Repeated Section',
      '',
      'Valid links: [Main](#main-guide), [Setup](#1-setup--usage), [First](#repeated-section), [Second](#repeated-section-1).',
      'Broken anchor: [Missing](#nonexistent-heading).',
      'Fenced anchor should fail: [Fenced](#heading-inside-fence).',
      'Tilde fenced anchor should fail: [Tilde](#heading-inside-tilde-fence).',
      'Nonexistent duplicate index: [Third](#repeated-section-2).',
    ].join('\n');

    const headings = extractMarkdownHeadings(markdown);
    expect(headings.has('main-guide')).toBe(true);
    expect(headings.has('1-setup--usage')).toBe(true);
    expect(headings.has('repeated-section')).toBe(true);
    expect(headings.has('repeated-section-1')).toBe(true);
    expect(headings.has('heading-inside-fence')).toBe(false);
    expect(headings.has('heading-inside-tilde-fence')).toBe(false);

    const errors = validateMarkdownContent(markdown, ROOT, ROOT);
    expect(errors).toHaveLength(4);
    expect(errors.map((e) => e.target)).toEqual([
      '#nonexistent-heading',
      '#heading-inside-fence',
      '#heading-inside-tilde-fence',
      '#repeated-section-2',
    ]);
    expect(errors.every((e) => e.type === 'LINK')).toBe(true);
  });

  it('validates cross-file markdown anchors and caches parsed target headings', () => {
    const headingCache = new Map<string, Set<string>>();
    const markdown = [
      'Valid cross-file anchor: [Rule 7](AGENTS.md#7-state-the-auth-model-for-every-api-change).',
      'Valid cross-file anchor 2: [Rotation](docs/SECURITY.md#4-secret-rotation-guide).',
      'Broken cross-file anchor: [Missing](README.md#nonexistent-heading).',
    ].join('\n');

    const errors = validateMarkdownContent(markdown, ROOT, ROOT, headingCache);
    expect(errors).toHaveLength(1);
    expect(errors[0].type).toBe('LINK');
    expect(errors[0].target).toBe('README.md#nonexistent-heading');
    expect(errors[0].lineNum).toBe(3);
    expect(errors[0].detail).toContain('#nonexistent-heading');

    expect(headingCache.has(path.resolve(ROOT, 'AGENTS.md'))).toBe(true);
    expect(headingCache.has(path.resolve(ROOT, 'docs/SECURITY.md'))).toBe(true);
    expect(headingCache.has(path.resolve(ROOT, 'README.md'))).toBe(true);
  });

  it('iteratively strips inline and nested HTML tags when slugifying headings', () => {
    expect(slugifyHeading('Heading <span>Details</span>')).toBe('heading-details');
    expect(slugifyHeading('<scr<script>ipt>Heading</scr</script>ipt>')).toBe('heading');
    expect(slugifyHeading('Prefix <unclosed> Suffix')).toBe('prefix--suffix');
  });

  it('prints non-undefined error details from verifyDocFile when running verify.mjs doc', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-doc-test-'));
    const tmpFile = path.join(tmpDir, 'broken-doc.md');
    fs.writeFileSync(
      tmpFile,
      [
        '# Broken Doc',
        '',
        'Broken link: [Missing](./does-not-exist-file.md).',
        'Broken backtick: `NONEXISTENT.md:10`.',
      ].join('\n'),
      'utf8'
    );

    try {
      let stdout = '';
      let exitStatus = 0;
      try {
        stdout = execFileSync('npx', ['tsx', 'scripts/verify/verify.mjs', 'doc', tmpFile], {
          cwd: ROOT,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err: unknown) {
        const execErr = err as { status?: number; stdout?: string; stderr?: string };
        exitStatus = execErr.status ?? 1;
        stdout = `${execErr.stdout ?? ''}${execErr.stderr ?? ''}`;
      }

      expect(exitStatus).toBe(1);
      expect(stdout).toContain(
        'Line 3: Referenced file or directory does not exist: "./does-not-exist-file.md"'
      );
      expect(stdout).toContain(
        'Line 4: Referenced path does not exist on disk: "NONEXISTENT.md:10"'
      );
      expect(stdout).not.toContain('undefined');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 15000);
});
