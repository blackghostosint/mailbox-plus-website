import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  fmtDate,
  toAbsoluteSiteUrl,
  selectPlainText,
  isIndexableService,
  LLM_FEED_EXCLUDED_ARTICLES,
  getLegacyBacklogPaths,
  getExcludedArticlePaths,
  loadCanonicalFacts,
  renderServicesCatalog,
  articleSection,
  fullSection,
  renderLlmsTxt,
  renderLlmsFullTxt,
  runGenerateLLMsArticles,
  type ArticleItem,
} from '../generate-llms-articles.ts';
import { services as canonicalServices } from '../../astro/src/config/services.ts';
import { toCanonicalUrlPath } from '../../astro/src/utils/url-normalization.ts';
import type { Service } from '../../astro/src/types/services.ts';
import {
  LEGACY_ARTICLE_BACKLOG,
  scanTextForSotViolations,
} from '../verify/check-source-of-truth.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function makeMockService(overrides: Partial<Service>): Service {
  return {
    id: 'mock-service',
    category: 'pack-ship',
    serviceName: 'Mock Service',
    slug: '/mock-service',
    city: 'Concord Township',
    pageTitle: 'Mock Service',
    metaDescription: 'Mock service description.',
    heroTitle: 'Mock Service',
    heroSubtitle: 'Mock subtitle',
    ...overrides,
  };
}

describe('generate-llms-articles', () => {
  describe('fmtDate', () => {
    it('formats valid ISO date strings to YYYY-MM-DD', () => {
      expect(fmtDate('2026-05-12T10:30:00.000Z')).toBe('2026-05-12');
      expect(fmtDate('2025-01-01')).toBe('2025-01-01');
    });

    it('returns "unknown" for null or undefined values', () => {
      expect(fmtDate(null)).toBe('unknown');
      expect(fmtDate(undefined)).toBe('unknown');
    });

    it('returns "unknown" for invalid date strings', () => {
      expect(fmtDate('invalid-date-string')).toBe('unknown');
      expect(fmtDate('')).toBe('unknown');
    });
  });

  describe('toAbsoluteSiteUrl & selectPlainText', () => {
    it('normalizes internal routes with a trailing slash', () => {
      expect(toAbsoluteSiteUrl('/')).toBe('https://mailboxplusohio.com/');
      expect(toAbsoluteSiteUrl('/pack-ship')).toBe('https://mailboxplusohio.com/pack-ship/');
      expect(toAbsoluteSiteUrl('copy-print/copies')).toBe(
        'https://mailboxplusohio.com/copy-print/copies/'
      );
      expect(toAbsoluteSiteUrl('/services/')).toBe('https://mailboxplusohio.com/services/');
    });

    it('skips tag-bearing text in favor of clean plain-text fallbacks', () => {
      expect(
        selectPlainText(
          '<a href="/happy-returns" class="link">Happy Returns</a> Drop-Off in Mentor',
          'Happy Returns Drop-Off in Mentor | Mailbox Plus'
        )
      ).toBe('Happy Returns Drop-Off in Mentor | Mailbox Plus');
      expect(selectPlainText('<scr<script>ipt>alert(1)</script>')).toBe('');
      expect(selectPlainText('plain > text', 'Clean  Fallback')).toBe('Clean Fallback');
      expect(selectPlainText(undefined, '  Normal   spacing  ')).toBe('Normal spacing');
    });
  });

  describe('articleSection', () => {
    it('groups articles by category and formats Markdown list entries', () => {
      const mockArticles: ArticleItem[] = [
        {
          slug: 'ups-shipping-guide',
          title: 'UPS Shipping Guide',
          description: 'A comprehensive guide to UPS shipping.',
          category: 'pack-ship',
          pubDate: '2026-02-10',
          lastModified: '2026-02-15',
          content: 'Sample content',
        },
        {
          slug: 'mailbox-benefits',
          title: 'Mailbox Benefits',
          description: 'Why rent a mailbox?',
          category: 'mailbox-rentals',
          pubDate: '2026-01-05',
          lastModified: null,
          content: 'Sample content 2',
        },
      ];

      const result = articleSection(mockArticles);

      expect(result).toContain('## Articles');
      expect(result).toContain('### mailbox-rentals');
      expect(result).toContain('### pack-ship');
      expect(result).toContain(
        '- [UPS Shipping Guide](https://mailboxplusohio.com/articles/ups-shipping-guide/)'
      );
      expect(result).not.toContain('A comprehensive guide to UPS shipping.');
      expect(result).toContain('Published 2026-02-10, updated 2026-02-15.');
      expect(result).toContain(
        '- [Mailbox Benefits](https://mailboxplusohio.com/articles/mailbox-benefits/)'
      );
      expect(result).not.toContain('Why rent a mailbox?');
      expect(result).toContain('Published 2026-01-05.');
    });

    it('excludes LEGACY_ARTICLE_BACKLOG and LLM_FEED_EXCLUDED_ARTICLES so the index matches the full-text export', () => {
      const backlogEntry = [...LEGACY_ARTICLE_BACKLOG][0];
      const backlogRelPath = backlogEntry.split('#')[0];
      const feedExcludedRelPath = LLM_FEED_EXCLUDED_ARTICLES[0];

      const mockArticles: ArticleItem[] = [
        {
          slug: 'legacy-article',
          title: 'Legacy Backlog Article',
          description: 'Legacy desc',
          category: 'mailbox-rentals',
          pubDate: '2026-01-01',
          lastModified: null,
          content: 'Legacy body',
          relPath: backlogRelPath,
        },
        {
          slug: 'certified-mail-return-receipt-vs-carrier-signature',
          title: 'Certified Mail With Return Receipt vs Carrier Signature Required',
          description: 'Return receipt desc',
          category: 'pack-ship',
          pubDate: '2026-01-15',
          lastModified: null,
          content: 'PS Form 3811 body',
          relPath: feedExcludedRelPath,
        },
        {
          slug: 'clean-article',
          title: 'Clean Article',
          description: 'Clean desc',
          category: 'pack-ship',
          pubDate: '2026-02-01',
          lastModified: null,
          content: 'Clean body',
          relPath: 'content/articles/pack-ship/clean-article.md',
        },
      ];

      const result = articleSection(mockArticles);
      expect(result).not.toContain('Legacy Backlog Article');
      expect(result).not.toContain('certified-mail-return-receipt-vs-carrier-signature');
      expect(result).toContain('Clean Article');
      expect(getExcludedArticlePaths().has(feedExcludedRelPath)).toBe(true);
    });
  });

  describe('fullSection', () => {
    it('formats full text entries for each article sorted by slug', () => {
      const mockArticles: ArticleItem[] = [
        {
          slug: 'b-article',
          title: 'Article B',
          description: 'Desc B',
          category: 'general',
          pubDate: '2026-03-01',
          lastModified: null,
          content: 'Content B',
        },
        {
          slug: 'a-article',
          title: 'Article A',
          description: 'Desc A',
          category: 'general',
          pubDate: '2026-02-01',
          lastModified: '2026-02-05',
          content: 'Content A',
        },
      ];

      const result = fullSection(mockArticles);

      expect(result).toContain('## Articles (Full Text)');
      expect(result.indexOf('Article A')).toBeLessThan(result.indexOf('Article B'));
      expect(result).toContain('URL: https://mailboxplusohio.com/articles/a-article/');
      expect(result).toContain('Category: general');
      expect(result).toContain('Published: 2026-02-01 | Updated: 2026-02-05');
      expect(result).toContain('Content A');
    });

    it('excludes LEGACY_ARTICLE_BACKLOG and LLM_FEED_EXCLUDED_ARTICLES from the full-text export', () => {
      const backlogEntry = [...LEGACY_ARTICLE_BACKLOG][0];
      const backlogRelPath = backlogEntry.split('#')[0];
      const feedExcludedRelPath = LLM_FEED_EXCLUDED_ARTICLES[0];

      const mockArticles: ArticleItem[] = [
        {
          slug: 'legacy-article',
          title: 'Legacy Backlog Article',
          description: 'Legacy desc',
          category: 'mailbox-rentals',
          pubDate: '2026-01-01',
          lastModified: null,
          content: 'Legacy body with 24/7 access',
          relPath: backlogRelPath,
        },
        {
          slug: 'certified-mail-return-receipt-vs-carrier-signature',
          title: 'Certified Mail With Return Receipt vs Carrier Signature Required',
          description: 'Return receipt desc',
          category: 'pack-ship',
          pubDate: '2026-01-15',
          lastModified: null,
          content: 'PS Form 3811 green card body',
          relPath: feedExcludedRelPath,
        },
        {
          slug: 'clean-article',
          title: 'Clean Article',
          description: 'Clean desc',
          category: 'pack-ship',
          pubDate: '2026-02-01',
          lastModified: null,
          content: 'Clean body content',
          relPath: 'content/articles/pack-ship/clean-article.md',
        },
      ];

      const result = fullSection(mockArticles);
      expect(result).not.toContain('Legacy Backlog Article');
      expect(result).not.toContain('Legacy body with 24/7 access');
      expect(result).not.toContain('certified-mail-return-receipt-vs-carrier-signature');
      expect(result).not.toContain('PS Form 3811 green card body');
      expect(result).toContain('Clean Article');
      expect(result).toContain('Clean body content');
      expect(getLegacyBacklogPaths().has(backlogRelPath)).toBe(true);
      expect(getExcludedArticlePaths().has(feedExcludedRelPath)).toBe(true);
    });
  });

  describe('renderServicesCatalog', () => {
    it('excludes non-indexable and noindex services and enforces trailing slashes', () => {
      const sample: Service[] = [
        makeMockService({
          id: 'core-pack',
          category: 'core',
          serviceName: 'Pack & Ship',
          slug: '/pack-ship',
          metaDescription: 'Multi-carrier shipping.',
        }),
        makeMockService({
          id: 'copy-copies',
          category: 'copy-print',
          serviceName: 'Copies',
          slug: '/copy-print/copies',
          metaDescription: 'B&W and color copies.',
        }),
        makeMockService({
          id: 'hidden-indexable-false',
          category: 'pack-ship',
          serviceName: 'Hidden Service',
          slug: '/hidden-service',
          indexable: false,
        }),
        makeMockService({
          id: 'hidden-noindex',
          category: 'pack-ship',
          serviceName: 'Noindex Service',
          slug: '/noindex-service',
          robots: 'noindex, nofollow',
        }),
      ];

      const rendered = renderServicesCatalog(sample);
      expect(rendered).toContain('- [Pack & Ship](https://mailboxplusohio.com/pack-ship/)\n');
      expect(rendered).toContain('- [Copies](https://mailboxplusohio.com/copy-print/copies/)\n');
      expect(rendered).not.toContain('Multi-carrier shipping.');
      expect(rendered).not.toContain('B&W and color copies.');
      expect(rendered).not.toContain('hidden-service');
      expect(rendered).not.toContain('noindex-service');
    });

    it('includes every indexable service slug from astro/src/config/services.ts as title+URL lines with no descriptions', () => {
      const rendered = renderServicesCatalog(canonicalServices);
      const indexableServices = canonicalServices.filter((s) => isIndexableService(s));
      expect(indexableServices.length).toBeGreaterThan(0);

      for (const s of indexableServices) {
        const expectedUrl = `https://mailboxplusohio.com${toCanonicalUrlPath(s.slug)}`;
        expect(expectedUrl.endsWith('/')).toBe(true);
        expect(rendered).toContain(`(${expectedUrl})\n`);
      }

      const itemLines = rendered.split('\n').filter((line) => line.startsWith('- '));
      expect(itemLines.length).toBeGreaterThan(0);
      for (const line of itemLines) {
        expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/mailboxplusohio\.com\/[^)]*\/\)$/);
      }

      expect(rendered).toContain('(https://mailboxplusohio.com/pack-ship/)');
      expect(rendered).toContain('(https://mailboxplusohio.com/copy-print/)');
      expect(rendered).toContain('(https://mailboxplusohio.com/copy-print/copies/)');
    });

    it('omits raw metaDescription copy for competitor alternative and service pages', () => {
      const sample: Service[] = [
        makeMockService({
          id: 'alt-eastlake',
          category: 'pack-ship',
          serviceName: 'Mail Boxes Etc. Alternative',
          slug: '/mail-boxes-etc-alternative-eastlake',
          city: 'Eastlake',
          metaDescription: 'Eastlake has no shipping store. No UPS Store, no FedEx Office.',
        }),
        makeMockService({
          id: 'alt-concord',
          category: 'copy-print',
          serviceName: 'Office Depot Alternative',
          slug: '/office-depot-alternative-concord-township',
          city: 'Concord Township',
          metaDescription: 'The best Office Depot alternative in town.',
        }),
      ];

      const rendered = renderServicesCatalog(sample);
      expect(rendered).toContain(
        '- [Mail Boxes Etc. Alternative](https://mailboxplusohio.com/mail-boxes-etc-alternative-eastlake/)'
      );
      expect(rendered).toContain(
        '- [Office Depot Alternative](https://mailboxplusohio.com/office-depot-alternative-concord-township/)'
      );
      expect(rendered).not.toMatch(/no shipping store/i);
      expect(rendered).not.toMatch(/No UPS Store/i);
      expect(rendered).not.toMatch(/The best Office Depot/i);
    });
  });

  describe('renderLlmsTxt & renderLlmsFullTxt', () => {
    const facts = loadCanonicalFacts(ROOT);

    it('renders full public/llms.txt deterministically with trailing slashes on all internal page links', () => {
      const output = renderLlmsTxt({
        facts,
        services: canonicalServices,
        articles: [],
      });

      expect(output).toContain(facts.legal_name);
      expect(output).toContain(facts.address.street);
      expect(output).toContain(facts.phone);
      expect(output).toContain(facts.email);
      expect(output).toContain('https://mailboxplusohio.com/');
      expect(output).toContain('## Services');
      expect(output).toContain('## Articles');

      // Unapproved site-copy claims & competitor-absence claims absent from Services catalog
      expect(output).not.toMatch(/Rated 5\.0/i);
      expect(output).not.toMatch(/does everything FedEx Office does/i);
      expect(output).not.toMatch(/Damage-free delivery guaranteed/i);
      expect(output).not.toMatch(/The best Office Depot/i);
      expect(output).not.toMatch(/no shipping store/i);
      expect(output).not.toMatch(/No UPS Store/i);
      expect(output).not.toMatch(/Post Office closes at/i);
      expect(output).not.toMatch(/in under 60 seconds/i);
      expect(output).not.toMatch(/Takes 2 minutes/i);
      expect(output).not.toMatch(/in 30 seconds/i);
      expect(output).not.toMatch(/porch pirate/i);
      expect(output).not.toMatch(/travel light/i);
      expect(output).not.toMatch(/frame protection and axle guards/i);
      expect(output).not.toMatch(/clubs arrive ready to play/i);
      expect(output).not.toMatch(/\bhazmat\b/i);
      expect(output).not.toMatch(/We can help at our Concord Township counter/i);
      expect(output).not.toMatch(/a bicycle wheel/i);
      expect(output).not.toMatch(/We ship weird-shaped stuff/i);
      expect(output).not.toMatch(/Forever stamps/i);
      expect(output).not.toMatch(/metered mail/i);
      expect(output).not.toMatch(/Same-day service/i);
      expect(output).not.toMatch(/same-day/i);
      expect(output).not.toMatch(/Real people, fast turnaround/i);
      expect(output).not.toMatch(/before 3 PM/i);
      expect(output).not.toMatch(/We guarantee tracking numbers/i);
      expect(output).not.toMatch(/not from a UPS Store or drop box/i);
      expect(output).not.toMatch(/Free package drop-offs?/i);
      expect(output).not.toMatch(/\bNo charge\b/i);
      expect(output).not.toMatch(/No post office lines/i);
      // Regression guards for flagged description claims & HTML entity leaks
      expect(output).not.toMatch(/fast local turnaround/i);
      expect(output).not.toMatch(/Envelope scans within 4 hours/i);
      expect(output).not.toMatch(/Takes about 5 minutes/i);
      expect(output).not.toMatch(/in under 10 minutes/i);
      expect(output).not.toMatch(/no franchise wait/i);
      expect(output).not.toMatch(/shorter waits/i);
      expect(output).not.toMatch(/without the corporate lines/i);
      expect(output).not.toMatch(/Tired of waiting in line/i);
      expect(output).not.toMatch(/no waiting in franchise lines/i);
      expect(output).not.toMatch(/in and out fast/i);
      expect(output).not.toMatch(/handle all your .*printing locally/i);
      expect(output).not.toMatch(/Order 100 or 10,000/i);
      expect(output).not.toMatch(/design, printing, and USPS paperwork/i);
      expect(output).not.toMatch(/USPS stamps/i);
      expect(output).not.toMatch(/digital mail scanning/i);
      expect(output).not.toMatch(/We scan your envelopes/i);
      expect(output).not.toMatch(/micro-cut/i);
      expect(output).not.toMatch(/P-4 security/i);
      expect(output).not.toMatch(/full insurance/i);
      expect(output).not.toMatch(/handwritten note/i);
      expect(output).not.toMatch(/Volume discounts available/i);
      expect(output).not.toMatch(/appointments required/i);
      expect(output).not.toContain('&apos;');
      expect(output).not.toContain('[Ship with Guaranteed Proof & Tracking]');
      expect(output).toContain(
        '- [Ship with Proof & Tracking](https://mailboxplusohio.com/ship-with-guaranteed-proof-and-tracking-concord-township/)\n'
      );
      expect(output).toContain('- [Pack & Ship](https://mailboxplusohio.com/pack-ship/)\n');
      expect(output).toContain(
        '- [Document Scanning](https://mailboxplusohio.com/home-business/document-scanning/)\n'
      );

      const internalLinks = [...output.matchAll(/https:\/\/mailboxplusohio\.com[^\s)\]>]*/g)].map(
        (m) => m[0]
      );
      expect(internalLinks.length).toBeGreaterThan(10);
      for (const url of internalLinks) {
        if (url.endsWith('/llms-full.txt')) continue;
        expect(url.endsWith('/'), `Expected trailing slash on ${url}`).toBe(true);
      }

      expect(scanTextForSotViolations('public/llms.txt', output)).toEqual([]);
    });

    it('renders full public/llms-full.txt from facts.json and mailboxTiers.ts with zero SOT violations', () => {
      const output = renderLlmsFullTxt({
        facts,
        articles: [],
      });

      // Canonical personal and business mailbox tiers
      expect(output).toContain('Small · Mail Only');
      expect(output).toContain('$15/mo');
      expect(output).toContain('Small · +10 Packages');
      expect(output).toContain('$25/mo');
      expect(output).toContain('Large · Mail Only');
      expect(output).toContain('$30/mo');
      expect(output).toContain('Large · +10 Packages');
      expect(output).toContain('$40/mo');
      expect(output).toContain('Business Small');
      expect(output).toContain('$35/mo');
      expect(output).toContain('Digital Business Card page + 250 business cards (first run)');
      expect(output).toContain('Business Large');
      expect(output).toContain('$50/mo');
      expect(output).toContain('1 mail-forwarding batch/mo (shipping at cost)');

      // Canonical policies & pricing
      expect(output).toContain(`- **Phone:** ${facts.phone}\n`);
      expect(output).not.toContain(`${facts.phone} (${facts.phone_alt})`);
      expect(output).toContain(
        '- **Amazon Returns:** Accepted ONLY with a pre-printed carrier shipping label already on the package. NO Amazon QR codes are accepted. Mailbox Plus is not an official Amazon Hub or return desk.'
      );
      expect(output).toContain(
        '- **Certified Mail:** Can accept a Certified Mail letter and stamp PS Form 3800.'
      );
      expect(output).not.toContain('customers complete their own');
      expect(output).toContain('Month-to-month, no term commitment, cancel anytime');
      expect(output).toContain('Free 4-hour text + email notifications');
      expect(output).toContain('Refundable when you cancel and return the key.');
      expect(output).not.toMatch(/within 10 days/i);
      expect(output).toContain('$2.00 flat');
      expect(output).toContain('$1.00/lb');
      expect(output).toContain('Digital fax send and receive only');
      expect(output).toContain('Pre-labeled international drop-offs are accepted');
      expect(output).toContain('NO in-store international shipment processing');
      expect(output).toContain('https://mailboxplusohio.com/');

      // Prohibited claims absent
      expect(output).not.toMatch(/billed annually/i);
      expect(output).not.toMatch(/\$1\s*[–-]\s*\$?2/);
      expect(output).not.toMatch(/Vinted Go/i);
      expect(output).not.toContain('Posters & Posters Printing');

      expect(scanTextForSotViolations('public/llms-full.txt', output)).toEqual([]);
    });

    it('writes identical output across repeated runs in write mode', () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llms-gen-'));
      try {
        const llmsPath = path.join(tempDir, 'llms.txt');
        const llmsFullPath = path.join(tempDir, 'llms-full.txt');

        const first = runGenerateLLMsArticles({
          write: true,
          llmsPath,
          llmsFullPath,
          rootDir: ROOT,
        });
        const second = runGenerateLLMsArticles({
          write: true,
          llmsPath,
          llmsFullPath,
          rootDir: ROOT,
        });

        expect(first.expectedLlms).toBe(second.expectedLlms);
        expect(first.expectedFull).toBe(second.expectedFull);
        expect(fs.readFileSync(llmsPath, 'utf8')).toBe(first.expectedLlms);
        expect(fs.readFileSync(llmsFullPath, 'utf8')).toBe(first.expectedFull);

        // Verify all LLM_FEED_EXCLUDED_ARTICLES slugs are absent from both feeds
        for (const relPath of LLM_FEED_EXCLUDED_ARTICLES) {
          const slug = path.basename(relPath, '.md');
          expect(first.expectedLlms).not.toContain(`/articles/${slug}/`);
          expect(first.expectedFull).not.toContain(
            `URL: https://mailboxplusohio.com/articles/${slug}/`
          );
        }
        expect(first.expectedFull).not.toContain('we fill out these forms every week');
        expect(first.expectedFull).not.toContain('cannot be calculated per signature');
        expect(first.expectedFull).not.toContain('Return Receipt Electronic');
        expect(first.expectedFull).not.toMatch(/porch\s+pirat/i);
        // Consumer USPS explainers (e.g. roll-of-stamps-cost) may name USPS Forever stamps;
        // ban claiming Mailbox Plus sells/carries them (store services stay guarded at L391/L416).
        expect(first.expectedFull).not.toMatch(
          /\b(?:we|mailbox\s+plus|our\s+(?:store|counter|team|staff))\s+(?:sell|sells|carry|carries|stock|stocks|offer|offers)\b[^.\n]{0,40}\bforever\s+stamp|\b(?:buy|purchase|pick\s+up)\s+forever\s+stamps?\s+(?:at|from)\s+(?:mailbox\s+plus|our\s+(?:store|counter))\b/i
        );
        expect(first.expectedFull).not.toMatch(/has a fax machine/i);
        expect(first.expectedFull).not.toMatch(/The confirmation prints/i);
        expect(first.expectedFull).not.toMatch(/printed confirmation sheet/i);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });
});
