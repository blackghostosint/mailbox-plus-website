import { describe, it, expect } from 'vitest';
import { extractJsonLdBlocks, traverseJsonLd } from '../jsonld-utils.mjs';

describe('jsonld-utils', () => {
  describe('extractJsonLdBlocks', () => {
    it('extracts and parses multiple valid JSON-LD blocks in document order', () => {
      const html = `
        <html>
          <head>
            <script type="application/ld+json">
              { "@context": "https://schema.org", "@type": "WebSite", "name": "Mailbox Plus" }
            </script>
            <script type="application/ld+json">
              [{ "@type": "WebPage", "url": "https://mailboxplusohio.com/" }]
            </script>
          </head>
        </html>
      `;

      const blocks = extractJsonLdBlocks(html);
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toEqual({
        ok: true,
        data: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Mailbox Plus' },
      });
      expect(blocks[1]).toEqual({
        ok: true,
        data: [{ '@type': 'WebPage', url: 'https://mailboxplusohio.com/' }],
      });
    });

    it('matches script tags with extra attributes, quotes, whitespace, and casing', () => {
      const html = `
        <SCRIPT id="schema-1" data-astro-cid="abc" type = 'application/ld+json' nonce="xyz">
          { "@type": "Organization" }
        </SCRIPT >
        <script data-test="1" type=application/ld+json>
          { "@type": "LocalBusiness" }
        </script>
      `;

      const blocks = extractJsonLdBlocks(html);
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toEqual({ ok: true, data: { '@type': 'Organization' } });
      expect(blocks[1]).toEqual({ ok: true, data: { '@type': 'LocalBusiness' } });
    });

    it('ignores non-JSON-LD script tags', () => {
      const html = `
        <script src="/app.js"></script>
        <script type="module">console.log('hi');</script>
        <script type="text/javascript">var x = 1;</script>
        <script type="application/ld+json">{"@type":"WebPage"}</script>
      `;

      const blocks = extractJsonLdBlocks(html);
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toEqual({ ok: true, data: { '@type': 'WebPage' } });
    });

    it('returns ok: false with error for malformed JSON and empty script bodies while preserving valid blocks', () => {
      const html = `
        <script type="application/ld+json">{ invalid json }</script>
        <script type="application/ld+json">   </script>
        <script type="application/ld+json">{"@type":"WebPage"}</script>
      `;

      const blocks = extractJsonLdBlocks(html);
      expect(blocks).toHaveLength(3);
      expect(blocks[0].ok).toBe(false);
      if (!blocks[0].ok) {
        expect(blocks[0].error).toBeInstanceOf(SyntaxError);
      }
      expect(blocks[1].ok).toBe(false);
      if (!blocks[1].ok) {
        expect(blocks[1].error).toBeInstanceOf(SyntaxError);
      }
      expect(blocks[2]).toEqual({ ok: true, data: { '@type': 'WebPage' } });
    });

    it('returns an empty array when HTML has no JSON-LD scripts', () => {
      expect(extractJsonLdBlocks('')).toEqual([]);
      expect(extractJsonLdBlocks('<html><body>No schemas</body></html>')).toEqual([]);
    });
  });

  describe('traverseJsonLd', () => {
    it('walks nested objects and arrays and invokes onMatch only for target keys', () => {
      const doc = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            '@id': 'https://mailboxplusohio.com/services/#webpage',
            url: 'https://mailboxplusohio.com/services/',
            name: 'Services',
          },
          {
            '@type': 'ImageObject',
            contentUrl: 'https://mailboxplusohio.com/images/logo.png',
            nested: [
              {
                item: {
                  '@id': 'https://mailboxplusohio.com/',
                  other: 'ignored',
                },
              },
            ],
          },
        ],
      };

      const matches: Array<{ key: string; value: unknown }> = [];
      traverseJsonLd(doc, ['@id', 'url', 'contentUrl'], (value, key) => {
        matches.push({ key, value });
      });

      expect(matches).toEqual([
        { key: '@id', value: 'https://mailboxplusohio.com/services/#webpage' },
        { key: 'url', value: 'https://mailboxplusohio.com/services/' },
        { key: 'contentUrl', value: 'https://mailboxplusohio.com/images/logo.png' },
        { key: '@id', value: 'https://mailboxplusohio.com/' },
      ]);
    });

    it('accepts a Set for targetKeys and recurses into matched object/array values', () => {
      const doc = {
        url: {
          '@id': 'https://mailboxplusohio.com/nested/',
        },
        items: [
          {
            url: ['https://mailboxplusohio.com/a/', { '@id': 'https://mailboxplusohio.com/b/' }],
          },
        ],
      };

      const matches: Array<{ key: string; value: unknown }> = [];
      traverseJsonLd(doc, new Set(['@id', 'url']), (value, key) => {
        matches.push({ key, value });
      });

      expect(matches).toEqual([
        { key: 'url', value: { '@id': 'https://mailboxplusohio.com/nested/' } },
        { key: '@id', value: 'https://mailboxplusohio.com/nested/' },
        {
          key: 'url',
          value: ['https://mailboxplusohio.com/a/', { '@id': 'https://mailboxplusohio.com/b/' }],
        },
        { key: '@id', value: 'https://mailboxplusohio.com/b/' },
      ]);
    });

    it('guards safely against null, undefined, primitives, and non-string matched values', () => {
      const matches: Array<{ key: string; value: unknown }> = [];
      const recordMatch = (value: unknown, key: string) => {
        matches.push({ key, value });
      };

      expect(() => traverseJsonLd(null, ['@id', 'url'], recordMatch)).not.toThrow();
      expect(() => traverseJsonLd(undefined, ['@id', 'url'], recordMatch)).not.toThrow();
      expect(() => traverseJsonLd('string', ['@id', 'url'], recordMatch)).not.toThrow();
      expect(() => traverseJsonLd(42, ['@id', 'url'], recordMatch)).not.toThrow();
      expect(() => traverseJsonLd(true, ['@id', 'url'], recordMatch)).not.toThrow();
      expect(matches).toEqual([]);

      traverseJsonLd(
        { '@id': null, url: 123, contentUrl: false, list: [null, 'raw', { url: 'ok' }] },
        ['@id', 'url', 'contentUrl'],
        recordMatch
      );

      expect(matches).toEqual([
        { key: '@id', value: null },
        { key: 'url', value: 123 },
        { key: 'contentUrl', value: false },
        { key: 'url', value: 'ok' },
      ]);
    });
  });
});
