import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { getPageMeta } from '../../../astro/src/config/pageMeta.ts';
import {
  checkSeoMetadata,
  discoverServiceMetadata,
  decodeHtml,
  validateBaseLayoutProps,
  validateHtmlTitleAndDescription,
  validateOgImageMeta,
  validateImageObjectSchema,
} from '../check-seo-metadata.ts';

describe('SEO Metadata Verification Check', () => {
  it('discovers service metadata rules', () => {
    const { ogImageChecks, imageObjectSchemaChecks } = discoverServiceMetadata();
    expect(ogImageChecks.length).toBeGreaterThan(0);
    expect(imageObjectSchemaChecks.length).toBeGreaterThan(0);
    expect(ogImageChecks).toContainEqual({
      route: 'copy-print',
      expectedOgImage: '/og/copy-print.png',
    });
  });

  describe('decodeHtml', () => {
    it('decodes standard HTML entities correctly', () => {
      expect(decodeHtml('Mailbox &amp; Shipping')).toBe('Mailbox & Shipping');
      expect(decodeHtml('&lt;div&gt;')).toBe('<div>');
      expect(decodeHtml('&quot;Hello&quot;')).toBe('"Hello"');
      expect(decodeHtml('It&#39;s or &#x27;s')).toBe("It's or 's");
    });

    it('prevents double-unescaping bugs', () => {
      expect(decodeHtml('&amp;lt;')).toBe('&lt;');
      expect(decodeHtml('&amp;quot;')).toBe('&quot;');
    });

    it('leaves unencoded text intact', () => {
      expect(decodeHtml('Mailbox Plus Ohio')).toBe('Mailbox Plus Ohio');
    });
  });

  describe('validateBaseLayoutProps', () => {
    it('passes when BaseLayout has no inline title or description props', () => {
      const astroContent = `<BaseLayout metaKey="/contact-us/"><div>Content</div></BaseLayout>`;
      const res = validateBaseLayoutProps(astroContent);
      expect(res.ok).toBe(true);
      expect(res.errors).toHaveLength(0);
    });

    it('fails when BaseLayout uses inline title or description props', () => {
      const astroContent = `<BaseLayout title="Contact Us" description="Get in touch"><div>Content</div></BaseLayout>`;
      const res = validateBaseLayoutProps(astroContent);
      expect(res.ok).toBe(false);
      expect(res.errors.length).toBeGreaterThan(0);
    });
  });

  describe('validateHtmlTitleAndDescription', () => {
    it('passes when HTML title, description, and JSON-LD match expected meta', () => {
      const html = `
        <html>
          <head>
            <title>Mailbox &amp; Shipping Services</title>
            <meta name="description" content="Professional mailbox rentals &amp; shipping." />
            <script type="application/ld+json">
              {
                "@type": "WebPage",
                "name": "Mailbox & Shipping Services",
                "description": "Professional mailbox rentals & shipping."
              }
            </script>
          </head>
        </html>
      `;
      const meta = {
        title: 'Mailbox & Shipping Services',
        description: 'Professional mailbox rentals & shipping.',
      };
      const res = validateHtmlTitleAndDescription(html, meta);
      expect(res.ok).toBe(true);
      expect(res.errors).toHaveLength(0);
    });

    it('fails when HTML title or description differs from expected meta', () => {
      const html = `
        <html>
          <head>
            <title>Wrong Title</title>
            <meta name="description" content="Wrong description" />
          </head>
        </html>
      `;
      const meta = {
        title: 'Mailbox & Shipping Services',
        description: 'Professional mailbox rentals & shipping.',
      };
      const res = validateHtmlTitleAndDescription(html, meta);
      expect(res.ok).toBe(false);
      expect(res.errors).toHaveLength(2);
      expect(res.errors[0]).toContain('title mismatch.');
      expect(res.errors[1]).toContain('description mismatch.');
    });

    it('fails when WebPage JSON-LD name or description differs from expected meta', () => {
      const html = `
        <html>
          <head>
            <title>Mailbox &amp; Shipping Services</title>
            <meta name="description" content="Professional mailbox rentals &amp; shipping." />
            <script type="application/ld+json">
              {
                "@context": "https://schema.org",
                "@graph": [
                  {
                    "@type": "WebPage",
                    "name": "Stale Schema Title",
                    "description": "Stale schema description."
                  }
                ]
              }
            </script>
          </head>
        </html>
      `;
      const meta = {
        title: 'Mailbox & Shipping Services',
        description: 'Professional mailbox rentals & shipping.',
      };
      const res = validateHtmlTitleAndDescription(html, meta);
      expect(res.ok).toBe(false);
      expect(res.errors).toHaveLength(2);
      expect(res.errors[0]).toContain('WebPage JSON-LD name mismatch.');
      expect(res.errors[1]).toContain('WebPage JSON-LD description mismatch.');
    });

    it('fails when JSON-LD script tag contains invalid JSON', () => {
      const html = `
        <html>
          <head>
            <title>Mailbox &amp; Shipping Services</title>
            <meta name="description" content="Professional mailbox rentals &amp; shipping." />
            <script type="application/ld+json">
              { "@type": "WebPage", invalid-json }
            </script>
          </head>
        </html>
      `;
      const meta = {
        title: 'Mailbox & Shipping Services',
        description: 'Professional mailbox rentals & shipping.',
      };
      const res = validateHtmlTitleAndDescription(html, meta);
      expect(res.ok).toBe(false);
      expect(res.errors).toContain('failed to parse JSON-LD script tag');
    });
  });

  describe('validateOgImageMeta', () => {
    it('returns true when og:image meta tag matches canonical R2 URL', () => {
      const html = `<meta property="og:image" content="https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev/articles/pack-ship/ups-drop-off-mentor-featured.webp" />`;
      expect(
        validateOgImageMeta(html, '/articles/pack-ship/ups-drop-off-mentor-featured.webp')
      ).toBe(true);
    });

    it('returns true when og:image meta tag matches /og/ path on mailboxplusohio.com', () => {
      const html = `<meta property="og:image" content="https://mailboxplusohio.com/og/amazon-returns.png" />`;
      expect(validateOgImageMeta(html, '/og/amazon-returns.png')).toBe(true);
    });

    it('returns false when og:image uses an unknown origin or mismatched path', () => {
      const unknownOriginR2Html = `<meta property="og:image" content="https://example.com/og-shipping.png" />`;
      expect(validateOgImageMeta(unknownOriginR2Html, 'og-shipping.png')).toBe(false);

      const unknownOriginOgHtml = `<meta property="og:image" content="https://example.com/og/amazon-returns.png" />`;
      expect(validateOgImageMeta(unknownOriginOgHtml, '/og/amazon-returns.png')).toBe(false);

      const mismatchedPathHtml = `<meta property="og:image" content="https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev/other.png" />`;
      expect(validateOgImageMeta(mismatchedPathHtml, 'og-shipping.png')).toBe(false);
    });
  });

  describe('validateImageObjectSchema', () => {
    it('returns true when HTML contains ImageObject schema', () => {
      const html = `<script type="application/ld+json">{"@type":"ImageObject"}</script>`;
      expect(validateImageObjectSchema(html)).toBe(true);
    });

    it('returns false when ImageObject schema is missing', () => {
      const html = `<script type="application/ld+json">{"@type":"WebPage"}</script>`;
      expect(validateImageObjectSchema(html)).toBe(false);
    });
  });

  describe('checkSeoMetadata filesystem evaluation', () => {
    const tempDirs: string[] = [];

    function createTempDistDir(): string {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-seo-metadata-'));
      tempDirs.push(dir);
      return dir;
    }

    afterEach(() => {
      vi.restoreAllMocks();
      while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }
    });

    it('returns ok: false and clean error message when directory does not exist', () => {
      const res = checkSeoMetadata('/tmp/non-existent-dist-dir-12345');
      expect(res.ok).toBe(false);
      expect(res.errors).toBe(0);
      expect(res.error).toContain('does not exist');
    });

    it('logs exact missing-HTML errors for static and dynamic service routes', () => {
      const distDir = createTempDistDir();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const res = checkSeoMetadata(distDir);
      const loggedErrors = errorSpy.mock.calls.map((call) => String(call[0]));

      expect(res.ok).toBe(false);
      expect(res.dynamicServiceCount).toBeGreaterThan(0);
      expect(res.errors).toBeGreaterThan(0);
      expect(loggedErrors).toContain(
        `❌ FAIL: Expected build output HTML "${path.join(distDir, 'index.html')}" for route "/" does not exist`
      );
      expect(loggedErrors).toContain(
        `❌ FAIL: Expected build output HTML "${path.join(distDir, 'copy-print', 'index.html')}" for dynamic service route "/copy-print/" does not exist`
      );
    });

    it('logs metadata mismatches and updates error counts for static and dynamic service routes', () => {
      const emptyDistDir = createTempDistDir();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const emptyRes = checkSeoMetadata(emptyDistDir);

      errorSpy.mockClear();

      const distDir = createTempDistDir();
      fs.writeFileSync(
        path.join(distDir, 'index.html'),
        '<html><head><title>Wrong Static Title</title><meta name="description" content="Wrong static description" /></head></html>',
        'utf8'
      );
      fs.mkdirSync(path.join(distDir, 'copy-print'), { recursive: true });
      fs.writeFileSync(
        path.join(distDir, 'copy-print', 'index.html'),
        '<html><head><title>Wrong Dynamic Title</title><meta name="description" content="Wrong dynamic description" /></head></html>',
        'utf8'
      );

      const res = checkSeoMetadata(distDir);
      const loggedErrors = errorSpy.mock.calls.map((call) => String(call[0]));

      expect(res.ok).toBe(false);
      // Each route replaced 1 missing-HTML error with 2 mismatch errors (title + description)
      expect(res.errors).toBe(emptyRes.errors + 2);
      expect(loggedErrors).not.toContain(
        `❌ FAIL: Expected build output HTML "${path.join(distDir, 'index.html')}" for route "/" does not exist`
      );
      expect(loggedErrors).not.toContain(
        `❌ FAIL: Expected build output HTML "${path.join(distDir, 'copy-print', 'index.html')}" for dynamic service route "/copy-print/" does not exist`
      );
      expect(loggedErrors.some((msg) => msg.startsWith('❌ FAIL: "/" title mismatch.'))).toBe(true);
      expect(loggedErrors.some((msg) => msg.startsWith('❌ FAIL: "/" description mismatch.'))).toBe(
        true
      );
      expect(
        loggedErrors.some((msg) => msg.startsWith('❌ FAIL: "/copy-print/" title mismatch.'))
      ).toBe(true);
      expect(
        loggedErrors.some((msg) => msg.startsWith('❌ FAIL: "/copy-print/" description mismatch.'))
      ).toBe(true);
    });

    it('reduces error count when static route HTML matches pageMeta.ts', () => {
      const emptyDistDir = createTempDistDir();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const emptyRes = checkSeoMetadata(emptyDistDir);

      errorSpy.mockClear();

      const distDir = createTempDistDir();
      const homeMeta = getPageMeta('/');
      expect(homeMeta).toBeDefined();
      fs.writeFileSync(
        path.join(distDir, 'index.html'),
        `<html><head><title>${homeMeta!.title}</title><meta name="description" content="${homeMeta!.description}" /></head></html>`,
        'utf8'
      );

      const res = checkSeoMetadata(distDir);
      const loggedErrors = errorSpy.mock.calls.map((call) => String(call[0]));

      expect(res.ok).toBe(false);
      expect(res.errors).toBe(emptyRes.errors - 1);
      expect(loggedErrors.some((msg) => msg.includes('for route "/"'))).toBe(false);
      expect(loggedErrors.some((msg) => msg.startsWith('❌ FAIL: "/"'))).toBe(false);
    });
  });
});
