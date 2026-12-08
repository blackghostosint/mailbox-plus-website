import { describe, it, expect } from 'vitest';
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
    it('returns ok: false and clean error message when directory does not exist', () => {
      const res = checkSeoMetadata('/tmp/non-existent-dist-dir-12345');
      expect(res.ok).toBe(false);
      expect(res.errors).toBe(0);
      expect(res.error).toContain('does not exist');
    });
  });
});
