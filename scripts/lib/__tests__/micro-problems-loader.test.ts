import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_R2_PUBLIC_BASE_URL,
  MICRO_PROBLEMS_KNOWN_ORDER,
  ensureR2PublicBaseUrl,
  getMicroProblemShardFiles,
  loadMicroProblems,
  sortMicroProblemFiles,
} from '../micro-problems-loader.ts';

describe('micro-problems-loader', () => {
  const originalR2BaseUrl = process.env.VITE_R2_PUBLIC_BASE_URL;

  afterEach(() => {
    if (originalR2BaseUrl === undefined) {
      delete process.env.VITE_R2_PUBLIC_BASE_URL;
    } else {
      process.env.VITE_R2_PUBLIC_BASE_URL = originalR2BaseUrl;
    }
  });

  describe('ensureR2PublicBaseUrl', () => {
    it('populates VITE_R2_PUBLIC_BASE_URL with canonical fallback when unset or blank', () => {
      delete process.env.VITE_R2_PUBLIC_BASE_URL;
      expect(ensureR2PublicBaseUrl()).toBe(DEFAULT_R2_PUBLIC_BASE_URL);
      expect(process.env.VITE_R2_PUBLIC_BASE_URL).toBe(DEFAULT_R2_PUBLIC_BASE_URL);

      process.env.VITE_R2_PUBLIC_BASE_URL = '   ';
      expect(ensureR2PublicBaseUrl()).toBe(DEFAULT_R2_PUBLIC_BASE_URL);
      expect(process.env.VITE_R2_PUBLIC_BASE_URL).toBe(DEFAULT_R2_PUBLIC_BASE_URL);
    });

    it('preserves existing non-empty VITE_R2_PUBLIC_BASE_URL', () => {
      process.env.VITE_R2_PUBLIC_BASE_URL = 'https://cdn.example.com';
      expect(ensureR2PublicBaseUrl()).toBe('https://cdn.example.com');
      expect(process.env.VITE_R2_PUBLIC_BASE_URL).toBe('https://cdn.example.com');
    });
  });

  describe('sortMicroProblemFiles', () => {
    it('orders known shard files before unknown files in canonical order', () => {
      const unordered = [
        'zeta.ts',
        'regulated.ts',
        'alpha.ts',
        'packaging.ts',
        'returns.ts',
        'misc.ts',
        'shipping.ts',
      ];

      expect(sortMicroProblemFiles(unordered)).toEqual([
        ...MICRO_PROBLEMS_KNOWN_ORDER,
        'alpha.ts',
        'zeta.ts',
      ]);
    });
  });

  describe('getMicroProblemShardFiles & loadMicroProblems', () => {
    it('returns empty arrays when target directory does not exist', async () => {
      const missingDir = path.join(os.tmpdir(), `nonexistent-micro-problems-${Date.now()}`);
      expect(getMicroProblemShardFiles(missingDir)).toEqual([]);
      expect(await loadMicroProblems(missingDir)).toEqual([]);
    });

    it('dynamically evaluates shard files in known order while skipping index.ts, .d.ts, and docs', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'micro-problems-loader-test-'));

      try {
        fs.writeFileSync(
          path.join(tempDir, 'index.ts'),
          `export const ignoredFromIndex = [{ id: 'should-not-load', slug: '/ignored' }];\n`
        );
        fs.writeFileSync(path.join(tempDir, 'types.d.ts'), `export interface Ignored {}\n`);
        fs.writeFileSync(path.join(tempDir, 'README.md'), `# Ignored doc\n`);
        fs.writeFileSync(
          path.join(tempDir, 'shipping.ts'),
          `export const shippingShard = [
            {
              id: 'shard-shipping',
              slug: '/shard-shipping',
              serviceName: 'Shard Shipping',
              content: [{ heading: 'Nested Heading', body: 'Nested Body' }],
            },
          ];\n`
        );
        fs.writeFileSync(
          path.join(tempDir, 'returns.ts'),
          `export const returnsShard = [
            {
              id: 'shard-returns',
              slug: '/shard-returns',
              serviceName: 'Shard Returns',
              faqs: [{ question: 'Q?', answer: 'A.' }],
            },
          ];\n`
        );
        fs.writeFileSync(
          path.join(tempDir, 'custom.ts'),
          `export const customShard = [
            {
              id: 'shard-custom',
              slug: '/shard-custom',
              serviceName: 'Shard Custom',
            },
          ];\n`
        );

        expect(getMicroProblemShardFiles(tempDir)).toEqual([
          'returns.ts',
          'shipping.ts',
          'custom.ts',
        ]);

        delete process.env.VITE_R2_PUBLIC_BASE_URL;
        const loaded = await loadMicroProblems(tempDir);

        expect(process.env.VITE_R2_PUBLIC_BASE_URL).toBe(DEFAULT_R2_PUBLIC_BASE_URL);
        expect(loaded.map((item) => item.id)).toEqual([
          'shard-returns',
          'shard-shipping',
          'shard-custom',
        ]);
        expect(loaded[0].faqs).toEqual([{ question: 'Q?', answer: 'A.' }]);
        expect(loaded[1].content).toEqual([{ heading: 'Nested Heading', body: 'Nested Body' }]);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('loads all 41 production micro-problems with resolved media URLs and nested structures intact', async () => {
      const loaded = await loadMicroProblems();
      expect(loaded).toHaveLength(41);

      for (const item of loaded) {
        expect(item.id).toBeTruthy();
        expect(item.slug).toBeTruthy();
        if (item.heroImage) {
          expect(item.heroImage).not.toBe('[image]');
          expect(item.heroImage).toMatch(/^https?:\/\//);
        }
        if (item.content !== undefined) {
          expect(Array.isArray(item.content)).toBe(true);
        }
        if (item.faqs !== undefined) {
          expect(Array.isArray(item.faqs)).toBe(true);
        }
      }
    });
  });
});
