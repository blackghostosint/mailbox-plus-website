import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  normalizeValue,
  parseDocsTokens,
  parseDeprecatedTokens,
  parseCssTokens,
  scanTemplateTokens,
  scanStyleAttributesAndClasses,
  checkDesignTokens,
} from '../check-design-tokens.ts';

describe('check-design-tokens', () => {
  describe('normalizeValue', () => {
    it('strips enclosing backticks from value', () => {
      expect(normalizeValue('`#123456`')).toBe('#123456');
    });

    it('converts hex colors to lowercase', () => {
      expect(normalizeValue('#FFFFFF')).toBe('#ffffff');
      expect(normalizeValue('#0B1D3A')).toBe('#0b1d3a');
    });

    it('formats commas with a single trailing space and normalizes whitespace', () => {
      expect(normalizeValue('rgb(0,0,0)')).toBe('rgb(0, 0, 0)');
      expect(normalizeValue('1px   solid    black')).toBe('1px solid black');
    });
  });

  describe('parseDocsTokens', () => {
    it('extracts design tokens from markdown table content', () => {
      const docsContent = `
# Design Tokens

| Token | Value | Description |
| --- | --- | --- |
| \`--color-navy-dark\` | \`#0b1d3a\` | Primary dark navy background |
| \`--color-accent-warm\` | \`#984b2e\` | Warm accent color |
| Non-token row | random | Should be ignored |
`;
      const tokens = parseDocsTokens(docsContent);
      expect(tokens.get('--color-navy-dark')).toBe('#0b1d3a');
      expect(tokens.get('--color-accent-warm')).toBe('#984b2e');
      expect(tokens.size).toBe(2);
    });

    it('returns empty map when no valid token table is found', () => {
      const docsContent = '# Header\nSome text without tables.';
      const tokens = parseDocsTokens(docsContent);
      expect(tokens.size).toBe(0);
    });
  });

  describe('parseDeprecatedTokens', () => {
    it('extracts deprecated and removed tokens from markdown documentation', () => {
      const docsContent = `
# Design System

**Removed tokens** (no longer used):
- \`--color-bg-blue-tint\` — replaced by warm tints
- \`--color-bg-cyan-tint\` — replaced by warm tints

| Token | Current state | Status |
| \`--color-border-blue\` | Aliased to \`--color-border-strong\` | Migrate callers, then remove alias |
`;
      const deprecated = parseDeprecatedTokens(docsContent);
      expect(deprecated.has('--color-bg-blue-tint')).toBe(true);
      expect(deprecated.has('--color-bg-cyan-tint')).toBe(true);
      expect(deprecated.has('--color-border-blue')).toBe(true);
      expect(deprecated.size).toBe(3);
    });
  });

  describe('parseCssTokens', () => {
    it('extracts CSS custom properties from :root block', () => {
      const cssContent = `
:root {
  --color-navy-dark: #0b1d3a;
  --color-accent-warm: #984b2e;
  --font-sans: system-ui, sans-serif;
}

body {
  --ignored-property: value;
}
`;
      const tokens = parseCssTokens(cssContent);
      expect(tokens.get('--color-navy-dark')).toBe('#0b1d3a');
      expect(tokens.get('--color-accent-warm')).toBe('#984b2e');
      expect(tokens.get('--font-sans')).toBe('system-ui, sans-serif');
      expect(tokens.has('--ignored-property')).toBe(false);
      expect(tokens.size).toBe(3);
    });
  });

  describe('scanTemplateTokens', () => {
    let tempDir: string;

    afterEach(() => {
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('scans var(--token) expressions while ignoring local variable declarations and test files', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-scan-test-'));
      const compFile = path.join(tempDir, 'Component.astro');
      const testFile = path.join(tempDir, 'Component.test.ts');

      fs.writeFileSync(
        compFile,
        `
<style>
  .box {
    --local-var: 10px;
    background: var(--color-bg-primary);
    padding: var(--local-var);
    color: var(--color-text-primary);
  }
</style>
`
      );

      fs.writeFileSync(testFile, `const ignored = 'var(--color-ignored)';`);

      const scanned = scanTemplateTokens(tempDir, tempDir);
      expect(scanned.has('--color-bg-primary')).toBe(true);
      expect(scanned.has('--color-text-primary')).toBe(true);
      expect(scanned.has('--local-var')).toBe(false);
      expect(scanned.has('--color-ignored')).toBe(false);
    });
  });

  describe('scanStyleAttributesAndClasses', () => {
    let tempDir: string;

    afterEach(() => {
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('reports hardcoded hex classes and inline style violations while ignoring test files', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'style-scan-test-'));
      const nestedDir = path.join(tempDir, 'components');
      const testsDir = path.join(tempDir, '__tests__');
      fs.mkdirSync(nestedDir);
      fs.mkdirSync(testsDir);

      fs.writeFileSync(
        path.join(nestedDir, 'Card.astro'),
        [
          `<div class="bg-[#123456]">Hex class</div>`,
          `<p style="color: #abcdef">Hex inline style</p>`,
          `<span style="margin-top: 8px">Static inline style</span>`,
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(nestedDir, 'Widget.tsx'),
        [
          `export const A = () => <div style={{ color: '#ff0000' }} />;`,
          `export const B = () => <div style={{ backgroundColor: 'red' }} />;`,
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(nestedDir, 'Card.test.ts'),
        `const ignored = '<div class="bg-[#111111]" style="color: #222222" />';`
      );
      fs.writeFileSync(
        path.join(nestedDir, 'Widget.spec.tsx'),
        `export const Ignored = () => <div style={{ color: '#333333' }} />;`
      );
      fs.writeFileSync(
        path.join(testsDir, 'Fixture.astro'),
        `<div class="text-[#444444]">Ignored dir</div>`
      );

      const errors = scanStyleAttributesAndClasses(tempDir, tempDir);
      expect(errors).toHaveLength(5);
      expect(
        errors.some(
          (e) =>
            e.includes('Hardcoded hex class in components/Card.astro:1') &&
            e.includes('bg-[#123456]')
        )
      ).toBe(true);
      expect(
        errors.some((e) =>
          e.includes('Hardcoded hex value in inline style attribute in components/Card.astro:2')
        )
      ).toBe(true);
      expect(
        errors.some((e) =>
          e.includes('Static inline style attribute bypass in components/Card.astro:3')
        )
      ).toBe(true);
      expect(
        errors.some((e) =>
          e.includes('Hardcoded hex value in JSX style object in components/Widget.tsx:1')
        )
      ).toBe(true);
      expect(
        errors.some((e) => e.includes('Static inline style object in components/Widget.tsx:2'))
      ).toBe(true);
      expect(errors.some((e) => e.includes('Card.test.ts'))).toBe(false);
      expect(errors.some((e) => e.includes('Widget.spec.tsx'))).toBe(false);
      expect(errors.some((e) => e.includes('Fixture.astro'))).toBe(false);
    });

    it('returns an empty array when srcDir does not exist', () => {
      const missingDir = path.join(os.tmpdir(), `non-existent-style-scan-${Date.now()}`);
      expect(scanStyleAttributesAndClasses(missingDir)).toEqual([]);
    });
  });

  describe('checkDesignTokens', () => {
    let tempDir: string;

    afterEach(() => {
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('verifies token synchronization across docs, CSS, and templates', () => {
      const result = checkDesignTokens();
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('errors');
      expect(Array.isArray(result.errors)).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
    });

    it('reports error when a template references a deprecated token', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-test-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        `
| Token | Value |
| --- | --- |
| \`--color-primary\` | \`#285a8e\` |

**Removed tokens**:
- \`--color-bg-blue-tint\` — removed
`
      );

      fs.writeFileSync(
        cssPath,
        `:root {
  --color-primary: #285a8e;
}`
      );

      fs.writeFileSync(
        path.join(srcDir, 'BadComponent.astro'),
        `<div class="bg-[var(--color-bg-blue-tint)]">Test</div>`
      );

      const result = checkDesignTokens(docsPath, cssPath, srcDir);
      expect(result.success).toBe(false);
      expect(
        result.errors.some(
          (e) => e.includes('--color-bg-blue-tint') && e.includes('deprecated or removed')
        )
      ).toBe(true);
    });

    it('reports error when a template references an invalid or missing token', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-test-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        `
| Token | Value |
| --- | --- |
| \`--color-primary\` | \`#285a8e\` |
`
      );

      fs.writeFileSync(
        cssPath,
        `:root {
  --color-primary: #285a8e;
}`
      );

      fs.writeFileSync(
        path.join(srcDir, 'UnknownComponent.astro'),
        `<div class="bg-[var(--color-unknown-fake)]">Test</div>`
      );

      const result = checkDesignTokens(docsPath, cssPath, srcDir);
      expect(result.success).toBe(false);
      expect(
        result.errors.some(
          (e) =>
            e.includes('--color-unknown-fake') &&
            e.includes('missing in astro/src/styles/global.css')
        )
      ).toBe(true);
    });

    it('reports error when a template contains arbitrary hex classes', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-test-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        '| Token | Value |\n| --- | --- |\n| `--color-primary` | `#285a8e` |'
      );
      fs.writeFileSync(cssPath, ':root { --color-primary: #285a8e; }');
      fs.writeFileSync(
        path.join(srcDir, 'HexClassComponent.astro'),
        `<div class="bg-[#0B5FCC] text-white">Test</div>`
      );

      const result = checkDesignTokens(docsPath, cssPath, srcDir);
      expect(result.success).toBe(false);
      expect(
        result.errors.some((e) => e.includes('Hardcoded hex class') && e.includes('bg-[#0B5FCC]'))
      ).toBe(true);
    });

    it('reports error when a template contains inline style color declarations or hex values', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-test-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        '| Token | Value |\n| --- | --- |\n| `--color-primary` | `#285a8e` |'
      );
      fs.writeFileSync(cssPath, ':root { --color-primary: #285a8e; }');
      fs.writeFileSync(
        path.join(srcDir, 'InlineStyleComponent.astro'),
        `<p style="color: var(--color-primary)">Inline style</p>`
      );

      const result = checkDesignTokens(docsPath, cssPath, srcDir);
      expect(result.success).toBe(false);
      expect(
        result.errors.some(
          (e) =>
            e.includes('Static inline style attribute bypass') &&
            e.includes('style="color: var(--color-primary)"')
        )
      ).toBe(true);
    });

    it('allows valid dynamic animation styles and third-party embeds', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-test-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        '| Token | Value |\n| --- | --- |\n| `--color-primary` | `#285a8e` |'
      );
      fs.writeFileSync(cssPath, ':root { --color-primary: #285a8e; }');
      fs.writeFileSync(
        path.join(srcDir, 'AllowlistComponent.astro'),
        `
<span class="pipeline-node" style="--i: 0">Name</span>
<iframe src="https://example.com" style="border:0;"></iframe>
<noscript><img src="/pixel.gif" style="display:none" /></noscript>
`
      );
      fs.writeFileSync(
        path.join(srcDir, 'AllowlistJsx.tsx'),
        `export function Menu({ isOpen, h }: { isOpen: boolean; h: number }) {
  return <div style={{ maxHeight: isOpen ? \`\${h}px\` : '0px', opacity: isOpen ? 1 : 0 }} />;
}`
      );

      const result = checkDesignTokens(docsPath, cssPath, srcDir);
      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
    });

    it('reads each matched template file in srcDir only once per audit', () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-tokens-single-read-'));
      const docsPath = path.join(tempDir, 'DESIGN_SYSTEM.md');
      const cssPath = path.join(tempDir, 'global.css');
      const srcDir = path.join(tempDir, 'src');
      fs.mkdirSync(srcDir);

      fs.writeFileSync(
        docsPath,
        '| Token | Value |\n| --- | --- |\n| `--color-primary` | `#285a8e` |'
      );
      fs.writeFileSync(cssPath, ':root { --color-primary: #285a8e; }');

      const astroFile = path.join(srcDir, 'Hero.astro');
      const tsxFile = path.join(srcDir, 'Button.tsx');
      const testFile = path.join(srcDir, 'Button.test.tsx');
      fs.writeFileSync(astroFile, `<div class="text-[var(--color-primary)]">Hero</div>`);
      fs.writeFileSync(tsxFile, `export const Button = () => <button>Click</button>;`);
      fs.writeFileSync(testFile, `export const ignored = '<div class="bg-[#000000]" />';`);

      const readSpy = vi.spyOn(fs, 'readFileSync');
      try {
        const result = checkDesignTokens(docsPath, cssPath, srcDir);
        expect(result.success).toBe(true);
        expect(result.errors).toEqual([]);

        const readPaths = readSpy.mock.calls.map(([filePath]) => String(filePath));
        expect(readPaths.filter((p) => p === astroFile)).toHaveLength(1);
        expect(readPaths.filter((p) => p === tsxFile)).toHaveLength(1);
        expect(readPaths.filter((p) => p === testFile)).toHaveLength(0);
      } finally {
        readSpy.mockRestore();
      }
    });
  });
});
