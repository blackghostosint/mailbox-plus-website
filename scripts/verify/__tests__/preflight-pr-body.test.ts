import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validatePRBody } from '../preflight-pr-body.mjs';

describe('preflight-pr-body', () => {
  it('passes on non-article, non-function files with minimal body', () => {
    const res = validatePRBody({
      body: '## What this changes\n\nDocs update only.',
      changedFiles: ['docs/README.md', 'astro/src/components/Header.astro'],
      author: 'blackghostosint',
      isLocal: true,
    });
    expect(res.success).toBe(true);
    expect(res.results.every((r) => r.success)).toBe(true);
  });

  it('fails if netlify/functions changed and Auth Model is missing', () => {
    const res = validatePRBody({
      body: '## What this changes\n\nFix function bug.',
      changedFiles: ['netlify/functions/send-email.ts'],
      author: 'blackghostosint',
      isLocal: true,
    });
    expect(res.success).toBe(false);
    const authGate = res.results.find((r) => r.gate === 'check-auth-model');
    expect(authGate?.success).toBe(false);
  });

  it('passes if netlify/functions changed and Auth Model is present', () => {
    const longAuthSection = `## Endpoint Authentication Models\n\n- **send-email** — caller must present a valid reCAPTCHA token verified server-side, plus per-IP rate limiting of 5/min.`;
    const res = validatePRBody({
      body: `## What this changes\n\nFix function bug.\n\n${longAuthSection}`,
      changedFiles: ['netlify/functions/send-email.ts'],
      author: 'blackghostosint',
      isLocal: true,
    });
    expect(res.success).toBe(true);
  });

  it('fails if content/articles changed and authorship stamp is missing', () => {
    const res = validatePRBody({
      body: '## What this changes\n\nNew article.',
      changedFiles: ['content/articles/pack-ship/test.md'],
      author: 'blackghostosint',
      isLocal: false,
    });
    expect(res.success).toBe(false);
    const ownerGate = res.results.find((r) => r.gate === 'check-article-ownership');
    expect(ownerGate?.success).toBe(false);
  });

  it('passes if content/articles changed and authorship stamp + Rule-6 paperwork are present', () => {
    const res = validatePRBody({
      body: [
        '## What this changes',
        'New article.',
        '- Fact-check receipt: `.factchecks/test.factcheck.md`',
        '- Copy review score: 86/100 PASS',
        'authorship: article-writer-bot (in-house)',
      ].join('\n'),
      changedFiles: ['content/articles/pack-ship/test.md'],
      author: 'blackghostosint',
      isLocal: false,
    });
    expect(res.success).toBe(true);
  });

  describe('CLI execution via cli-utils', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
    const relScript = 'scripts/verify/preflight-pr-body.mjs';

    it('reads positional body-file and changed-files.txt under relative path and tsx', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-pr-body-cli-'));
      try {
        const bodyFile = path.join(tmpDir, 'body.md');
        const filesPass = path.join(tmpDir, 'files-pass.txt');
        const filesFail = path.join(tmpDir, 'files-fail.txt');

        fs.writeFileSync(bodyFile, '## What this changes\n\nDocs update only.\n', 'utf8');
        fs.writeFileSync(filesPass, 'docs/README.md\n', 'utf8');
        fs.writeFileSync(filesFail, 'netlify/functions/send-email.ts\n', 'utf8');

        const okNode = spawnSync(process.execPath, [relScript, bodyFile, filesPass], {
          cwd: repoRoot,
          encoding: 'utf8',
        });
        expect(okNode.status).toBe(0);
        expect(okNode.stdout).toContain('All PR body gates PASSED locally.');

        const okTsx = spawnSync(
          process.execPath,
          ['--import', 'tsx', relScript, bodyFile, filesPass],
          { cwd: repoRoot, encoding: 'utf8' }
        );
        expect(okTsx.status).toBe(0);

        const failNode = spawnSync(process.execPath, [relScript, bodyFile, filesFail], {
          cwd: repoRoot,
          encoding: 'utf8',
        });
        expect(failNode.status).toBe(1);
        expect(failNode.stderr).toContain('PR body preflight FAILED');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
