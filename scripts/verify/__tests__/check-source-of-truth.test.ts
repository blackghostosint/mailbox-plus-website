import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSotCheck, scanTextForSotViolations } from '../check-source-of-truth.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

describe('check-source-of-truth', () => {
  it('verifies docs/SOURCE_OF_TRUTH.md and content/facts.json exist and stay aligned on key facts', () => {
    const sotPath = path.join(ROOT, 'docs', 'SOURCE_OF_TRUTH.md');
    const factsPath = path.join(ROOT, 'content', 'facts.json');
    expect(existsSync(sotPath)).toBe(true);
    expect(existsSync(factsPath)).toBe(true);

    const sot = readFileSync(sotPath, 'utf8');
    const facts = JSON.parse(readFileSync(factsPath, 'utf8'));
    expect(facts.legal_name).toBe('Mailbox Plus Ohio, LLC');
    expect(sot).toContain('Mailbox Plus Ohio, LLC');
    expect(sot).toContain('Gristmill Village');
    expect(sot).toContain('$10.00/package');
  });

  it('flags banned contract, location, pricing, and capability traps', () => {
    const sample = `---
title: Test Article
---

Our Concord shop is right off Route 306 in Capital Plaza next to Pet Supplies Plus.
Sign up today with no annual contract and a 30-day risk-free guarantee!
Enjoy 24/7 access to your mailbox starting at $35/month.
Mailboxes at 7554 Fredle Drive Suite 100 include $30/mo unlimited receiving.
We also offer passport photos, shredding at $1.25/lb, Vinted Go drop-offs, and Plus Points rewards.
Everything prints here on our own equipment, and we are mail experts who keep the forms in stock and fill them out for you.
Use our physical fax machine for a printed confirmation slip — no door tag will ever be involved.
`;
    const violations = scanTextForSotViolations('content/articles/test.md', sample);
    const ids = new Set(violations.map((v) => v.ruleId));

    expect(ids.has('banned-route-306')).toBe(true);
    expect(ids.has('banned-capital-plaza')).toBe(true);
    expect(ids.has('banned-pet-supplies-plus')).toBe(true);
    expect(ids.has('banned-no-annual-contract')).toBe(true);
    expect(ids.has('banned-30-day-risk-free')).toBe(true);
    expect(ids.has('banned-24-7-access')).toBe(true);
    expect(ids.has('banned-personal-35-anchor')).toBe(true);
    expect(ids.has('banned-pmb-suite-format')).toBe(true);
    expect(ids.has('banned-invented-unlimited-receiving')).toBe(true);
    expect(ids.has('banned-passport-photos')).toBe(true);
    expect(ids.has('banned-stale-shredding-price')).toBe(true);
    expect(ids.has('banned-vinted-go')).toBe(true);
    expect(ids.has('banned-plus-points')).toBe(true);
    expect(ids.has('banned-everything-prints-here')).toBe(true);
    expect(ids.has('banned-mail-experts')).toBe(true);
    expect(ids.has('banned-fill-forms-for-you')).toBe(true);
    expect(ids.has('banned-physical-fax')).toBe(true);
    expect(ids.has('banned-no-door-tag-ever')).toBe(true);
  });

  it('allows legitimate negative-context statements, Kirtland Route 306 references, and Business $35/mo pricing', () => {
    const clean = `---
title: Clean Article
---

Find us in Gristmill Village, next to Pub Frato, just off Crile Road, minutes from SR-44 and I-90.
Driving from Kirtland along Route 306 takes about 12 minutes.
We do not offer 24/7 access, we do not offer passport photos, and there is no physical fax machine.
Personal mailboxes start at $15/month (Mail Only) or $25/month (+10 Packages), month-to-month with no term commitment.
Non-holder walk-in package receiving is $10 per package.

## Business Class Mailbox Pricing
Business mailbox plans start from $35/month for Business Small and $50/month for Business Large.
`;
    const violations = scanTextForSotViolations('content/articles/clean.md', clean);
    expect(violations).toEqual([]);
  });

  it('does not let an unrelated negation in an earlier clause mask a later violation', () => {
    const sample = `---
title: Clause Boundary Test
---

Visit us off Route 306 with no annual contract and 24/7 access.
`;
    const violations = scanTextForSotViolations('content/articles/clause.md', sample);
    const ids = new Set(violations.map((v) => v.ruleId));
    expect(ids.has('banned-route-306')).toBe(true);
    expect(ids.has('banned-no-annual-contract')).toBe(true);
    expect(ids.has('banned-24-7-access')).toBe(true);
  });

  it('runSotCheck traverses symlinked directories, excludes __tests__, and skips broken or circular symlinks', () => {
    const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'sot-walker-'));
    try {
      const articlesDir = path.join(tempRoot, 'content', 'articles');
      const linkedTargetDir = path.join(tempRoot, 'linked-articles');
      const configDir = path.join(tempRoot, 'astro', 'src', 'config');
      const configTestsDir = path.join(configDir, '__tests__');

      mkdirSync(articlesDir, { recursive: true });
      mkdirSync(linkedTargetDir, { recursive: true });
      mkdirSync(configTestsDir, { recursive: true });

      writeFileSync(
        path.join(articlesDir, 'clean.md'),
        'Find us in Gristmill Village next to Pub Frato.\n'
      );
      writeFileSync(
        path.join(linkedTargetDir, 'linked.md'),
        'Personal mailboxes start at $15/month.\n'
      );
      writeFileSync(path.join(configDir, 'site.ts'), 'export const name = "Mailbox Plus";\n');
      writeFileSync(
        path.join(configTestsDir, 'ignored.test.ts'),
        'export const fixture = "24/7 access off Route 306";\n'
      );

      let symlinksSupported = true;
      try {
        symlinkSync(linkedTargetDir, path.join(articlesDir, 'symlinked-dir'), 'dir');
        symlinkSync(
          path.join(tempRoot, 'missing-article.md'),
          path.join(articlesDir, 'broken.md'),
          'file'
        );
        symlinkSync(articlesDir, path.join(articlesDir, 'cycle-dir'), 'dir');
        symlinkSync(
          path.join(tempRoot, 'missing-config.ts'),
          path.join(configDir, 'broken.ts'),
          'file'
        );
        symlinkSync(configDir, path.join(configDir, 'cycle-config'), 'dir');
      } catch {
        symlinksSupported = false;
      }

      const result = runSotCheck({ root: tempRoot, all: true });
      expect(result.success).toBe(true);
      expect(result.violations).toEqual([]);
      expect(result.scannedCount).toBe(symlinksSupported ? 3 : 2);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  describe('CLI execution via cli-utils', () => {
    const relScript = 'scripts/verify/check-source-of-truth.mjs';

    it('exits 2 with usage message when neither --all nor --files is provided', () => {
      const res = spawnSync(process.execPath, [relScript], { cwd: ROOT, encoding: 'utf8' });
      expect(res.status).toBe(2);
      expect(res.stderr).toContain('Usage:');
    });

    it('exits 0 on clean file and 1 on violating file with --files under relative path', () => {
      const tempDir = mkdtempSync(path.join(os.tmpdir(), 'sot-cli-'));
      try {
        const cleanFile = path.join(tempDir, 'clean.md');
        const badFile = path.join(tempDir, 'bad.md');
        writeFileSync(cleanFile, 'Find us in Gristmill Village next to Pub Frato.\n', 'utf8');
        writeFileSync(badFile, 'Enjoy 24/7 access off Route 306.\n', 'utf8');

        const ok = spawnSync(process.execPath, [relScript, '--files', cleanFile], {
          cwd: ROOT,
          encoding: 'utf8',
        });
        expect(ok.status).toBe(0);
        expect(ok.stdout).toContain('source-of-truth: 1 file(s) clean');

        const fail = spawnSync(process.execPath, [relScript, '--files', badFile], {
          cwd: ROOT,
          encoding: 'utf8',
        });
        expect(fail.status).toBe(1);
        expect(fail.stderr).toContain('banned-24-7-access');
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('executes --all under tsx wrapper and exits 0', () => {
      const res = spawnSync(process.execPath, ['--import', 'tsx', relScript, '--all'], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      expect(res.status).toBe(0);
      expect(res.stdout).toContain('source-of-truth:');
    });
  });

  it('runSotCheck scans astro/src/pages/*.astro in --all mode and flags violations', () => {
    const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'sot-pages-'));
    try {
      const pagesDir = path.join(tempRoot, 'astro', 'src', 'pages');
      mkdirSync(pagesDir, { recursive: true });
      writeFileSync(
        path.join(pagesDir, 'sample-page.astro'),
        '---\n---\n<p>Enjoy 24/7 access with a 30-day risk-free guarantee.</p>\n'
      );

      const result = runSotCheck({ root: tempRoot, all: true });
      expect(result.success).toBe(false);
      expect(result.scannedCount).toBe(1);
      const ruleIds = new Set(result.violations.map((v) => v.ruleId));
      expect(ruleIds.has('banned-24-7-access')).toBe(true);
      expect(ruleIds.has('banned-30-day-risk-free')).toBe(true);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('runSotCheck scans docs/*.md and docs/*.mdx in --all mode while skipping docs/SOURCE_OF_TRUTH.md', () => {
    const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'sot-docs-'));
    try {
      const docsDir = path.join(tempRoot, 'docs');
      const nestedDir = path.join(docsDir, 'guides');
      mkdirSync(nestedDir, { recursive: true });

      writeFileSync(
        path.join(docsDir, 'SOURCE_OF_TRUTH.md'),
        '# Source of Truth\nNEVER use "30-day risk-free" or "24/7 access".\n'
      );
      writeFileSync(
        path.join(docsDir, 'clean-guide.md'),
        '# Guide\nPersonal mailboxes are month-to-month with no term commitment.\n'
      );
      writeFileSync(
        path.join(nestedDir, 'drifted-spec.mdx'),
        '# Spec\nPrimary CTA: Get Started — 30-Day Risk-Free!\n'
      );

      const result = runSotCheck({ root: tempRoot, all: true });
      expect(result.success).toBe(false);
      expect(result.scannedCount).toBe(2);
      expect(result.violations).toHaveLength(1);
      expect(result.violations[0].file).toBe('docs/guides/drifted-spec.mdx');
      expect(result.violations[0].ruleId).toBe('banned-30-day-risk-free');
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('runSotCheck scans public/llms.txt and public/llms-full.txt in --all mode with zero exemptions', () => {
    const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'sot-llms-'));
    try {
      const publicDir = path.join(tempRoot, 'public');
      mkdirSync(publicDir, { recursive: true });

      writeFileSync(
        path.join(publicDir, 'llms.txt'),
        '# Mailbox Plus\nDrop off Vinted Go packages with a printed confirmation slip.\n'
      );
      writeFileSync(
        path.join(publicDir, 'llms-full.txt'),
        '# Mailbox Plus Full Guide\nEnjoy 24/7 access at 7554 Fredle Drive, Suite 100.\n'
      );

      const result = runSotCheck({ root: tempRoot, all: true });
      expect(result.success).toBe(false);
      expect(result.scannedCount).toBe(2);

      const byFileAndRule = new Set(result.violations.map((v) => `${v.file}#${v.ruleId}`));
      expect(byFileAndRule.has('public/llms.txt#banned-vinted-go')).toBe(true);
      expect(byFileAndRule.has('public/llms.txt#banned-physical-fax')).toBe(true);
      expect(byFileAndRule.has('public/llms-full.txt#banned-24-7-access')).toBe(true);
      expect(byFileAndRule.has('public/llms-full.txt#banned-pmb-suite-format')).toBe(true);

      // Rewrite both feeds cleanly and verify --all passes
      writeFileSync(
        path.join(publicDir, 'llms.txt'),
        '# Mailbox Plus\nDrop off Vinted (via SpeedX, FedEx, or USPS) during regular store hours.\n'
      );
      writeFileSync(
        path.join(publicDir, 'llms-full.txt'),
        '# Mailbox Plus Full Guide\nMonth-to-month mailboxes at 7554 Fredle Drive, PMB 100.\n'
      );

      const cleanResult = runSotCheck({ root: tempRoot, all: true });
      expect(cleanResult.success).toBe(true);
      expect(cleanResult.scannedCount).toBe(2);
      expect(cleanResult.violations).toEqual([]);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
