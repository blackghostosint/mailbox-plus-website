import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ensureAuthorshipStamp, parseArgs, prepareAndValidatePRBody } from '../open-article-pr.mjs';
import { IN_HOUSE_STAMP } from '../verify/check-article-ownership.mjs';

describe('open-article-pr', () => {
  it('auto-injects the in-house authorship stamp when touching content/articles/', () => {
    const out = ensureAuthorshipStamp('## Summary\nTest PR', [
      'content/articles/pack-ship/example.md',
    ]);
    expect(out).toContain(IN_HOUSE_STAMP);
  });

  it('does not duplicate the authorship stamp if already present', () => {
    const body = `## Summary\nTest PR\n\n${IN_HOUSE_STAMP}\n`;
    const out = ensureAuthorshipStamp(body, ['content/articles/pack-ship/example.md']);
    expect(out.split(IN_HOUSE_STAMP).length - 1).toBe(1);
  });

  it('does not inject the authorship stamp when no article files are touched', () => {
    const body = '## Summary\nInfra tweak';
    const out = ensureAuthorshipStamp(body, ['scripts/open-article-pr.mjs']);
    expect(out).toBe(body);
  });

  it('passes all gates on a non-article PR without needing article sections', () => {
    const res = prepareAndValidatePRBody({
      body: '## Summary\nTooling update.',
      changedFiles: ['scripts/open-article-pr.mjs'],
    });
    expect(res.success).toBe(true);
  });

  it('fails closed when an article PR is missing required Rule-6 paperwork', () => {
    const res = prepareAndValidatePRBody({
      body: '## Summary\nUpdated article with no paperwork.',
      changedFiles: ['content/articles/pack-ship/compare-shipping-rates-ups-fedex-usps-dhl.md'],
    });
    expect(res.success).toBe(false);
    const ownership = res.results.find((r) => r.gate === 'check-article-ownership');
    expect(ownership?.success).toBe(true);
  });

  it('parses CLI flags cleanly with ready default', () => {
    const opts = parseArgs(['--title', 'Test', '--body-file', 'body.md', '--dry-run']);
    expect(opts.title).toBe('Test');
    expect(opts.bodyFile).toBe('body.md');
    expect(opts.draft).toBe(false);
    expect(opts.dryRun).toBe(true);

    const ready = parseArgs(['--title', 'Test', '--body', 'hi', '--ready']);
    expect(ready.draft).toBe(false);

    const draft = parseArgs(['--title', 'Test', '--body', 'hi', '--draft']);
    expect(draft.draft).toBe(true);
  });

  it('preserves defaults, full option set, unknown-flag tolerance, and last-flag-wins for --draft/--ready', () => {
    const defaults = parseArgs([]);
    expect(defaults).toEqual({
      title: '',
      body: '',
      bodyFile: '',
      base: 'main',
      head: '',
      draft: false,
      dryRun: false,
      skipPreflight: false,
      skipTruth: false,
      author: process.env.PR_AUTHOR || 'blackghostosint',
    });

    const full = parseArgs([
      '--title',
      'Article PR',
      '--body',
      'Body text',
      '--body-file',
      '.pr-body.md',
      '--base',
      'release',
      '--head',
      'feat/article',
      '--author',
      'alice',
      '--skip-preflight',
      '--skip-truth',
      '--dry-run',
      '--unknown-flag',
    ]);
    expect(full).toEqual({
      title: 'Article PR',
      body: 'Body text',
      bodyFile: '.pr-body.md',
      base: 'release',
      head: 'feat/article',
      draft: false,
      dryRun: true,
      skipPreflight: true,
      skipTruth: true,
      author: 'alice',
    });

    expect(parseArgs(['--ready', '--draft']).draft).toBe(true);
    expect(parseArgs(['--draft', '--ready']).draft).toBe(false);
    expect(parseArgs(['--draft', '--ready', '--draft']).draft).toBe(true);
  });

  it('exits 1 when invoked directly under relative path without --title', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..');
    const res = spawnSync(process.execPath, ['scripts/open-article-pr.mjs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('--title is required');
  });
});
