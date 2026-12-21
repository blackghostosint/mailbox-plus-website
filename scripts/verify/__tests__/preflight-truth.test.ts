import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  callNousTruthReviewer,
  parseTruthVerdictJson,
  resolveNousConfig,
  runTruthPreflight,
} from '../preflight-truth.mjs';

describe('preflight-truth', () => {
  it('parses fenced and bare JSON truth verdicts safely', () => {
    const bare = parseTruthVerdictJson('{"verdict":"APPROVE","objections":[]}');
    expect(bare).toEqual({ verdict: 'APPROVE', objections: [] });

    const fenced = parseTruthVerdictJson(
      'Here is the check:\n```json\n{"verdict":"object","objections":[{"line_quote":"most stores","defect":"mismatch","fix":"select stores"}]}\n```'
    );
    expect(fenced.verdict).toBe('OBJECT');
    expect(fenced.objections).toHaveLength(1);
  });

  it('resolves Nous API key from repo .env and auth.json without requiring global env', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'truth-env-'));
    try {
      writeFileSync(
        path.join(dir, '.env'),
        'NOUS_API_KEY="test-key-123"\nNOUS_BASE_URL=https://example.nous/v1/\n',
        'utf8'
      );
      const cfg = resolveNousConfig({ root: dir, env: {}, homeDir: dir });
      expect(cfg.apiKey).toBe('test-key-123');
      expect(cfg.baseUrl).toBe('https://example.nous/v1');

      mkdirSync(path.join(dir, '.hermes'), { recursive: true });
      writeFileSync(
        path.join(dir, '.hermes', 'auth.json'),
        JSON.stringify({ credential_pool: { nous: [{ access_token: 'oauth-tok-999' }] } }),
        'utf8'
      );
      const emptyRoot = path.join(dir, 'empty-root');
      mkdirSync(emptyRoot, { recursive: true });
      const authCfg = resolveNousConfig({ root: emptyRoot, env: {}, homeDir: dir });
      expect(authCfg.apiKey).toBe('oauth-tok-999');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips cleanly when no article markdown files changed', async () => {
    const res = await runTruthPreflight({
      root: process.cwd(),
      files: ['scripts/verify/preflight-truth.mjs', 'package.json'],
      reviewer: async () => {
        throw new Error('reviewer should not be called');
      },
    });
    expect(res.success).toBe(true);
    expect(res.applicable).toBe(false);
  });

  it('loads SOT, approved claims, factcheck, and sources and fails closed on OBJECT', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'truth-run-'));
    try {
      mkdirSync(path.join(dir, 'docs'), { recursive: true });
      mkdirSync(path.join(dir, 'content', 'articles', 'pack-ship'), { recursive: true });
      mkdirSync(path.join(dir, '.factchecks'), { recursive: true });

      writeFileSync(
        path.join(dir, 'docs', 'SOURCE_OF_TRUTH.md'),
        'Never pitch carrier return guides.',
        'utf8'
      );
      writeFileSync(
        path.join(dir, 'content', 'approved-store-claims.json'),
        JSON.stringify({ version: '1', approved_capabilities: [], forbidden_without_signoff: [] }),
        'utf8'
      );
      writeFileSync(
        path.join(dir, 'content', 'articles', 'pack-ship', 'demo.md'),
        '---\nslug: demo\n---\nBody text\n',
        'utf8'
      );
      writeFileSync(path.join(dir, '.factchecks', 'demo.factcheck.md'), '# Receipt\n', 'utf8');
      writeFileSync(
        path.join(dir, '.factchecks', 'demo.sources.json'),
        JSON.stringify({ numeric_claims: [] }),
        'utf8'
      );

      let seenPayload: Record<string, unknown> | null = null;
      const res = await runTruthPreflight({
        root: dir,
        files: ['content/articles/pack-ship/demo.md'],
        env: { NOUS_API_KEY: 'dummy-key' },
        reviewer: async (payload) => {
          seenPayload = payload as Record<string, unknown>;
          return {
            verdict: 'OBJECT',
            objections: [{ line_quote: 'Body text', defect: 'Policy drift', fix: 'New text' }],
          };
        },
      });

      expect(res.success).toBe(false);
      expect(res.checked).toHaveLength(1);
      expect(res.checked[0].verdict).toBe('OBJECT');
      expect(seenPayload).not.toBeNull();
      expect(seenPayload!.source_of_truth_md).toContain('Never pitch');
      expect(seenPayload!.factcheck_md).toContain('# Receipt');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('pins reasoning_effort=high for google/gemini-helium and omits it for other models', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: string }) => {
      bodies.push(JSON.parse(init?.body ?? '{}') as Record<string, unknown>);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '{"verdict":"APPROVE","objections":[]}' } }],
        }),
      };
    });
    const originalFetch = globalThis.fetch;
    (globalThis as { fetch: unknown }).fetch = fetchMock;
    try {
      await callNousTruthReviewer(
        { probe: true },
        { apiKey: 'k', baseUrl: 'https://example.nous/v1', model: 'google/gemini-helium' }
      );
      await callNousTruthReviewer(
        { probe: true },
        { apiKey: 'k', baseUrl: 'https://example.nous/v1', model: 'meta/muse-ember-1.1' }
      );
    } finally {
      (globalThis as { fetch: unknown }).fetch = originalFetch;
    }
    expect(bodies).toHaveLength(2);
    expect(bodies[0].model).toBe('google/gemini-helium');
    expect(bodies[0].reasoning_effort).toBe('high');
    expect(bodies[1].model).toBe('meta/muse-ember-1.1');
    expect(bodies[1]).not.toHaveProperty('reasoning_effort');
  });
});
