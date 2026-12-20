import { describe, it, expect, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeSourceConstraintGate } from '../source-constraint-gate.mjs';

type CheckResult = {
  name: string;
  pass: boolean;
  detail: string;
  fix?: string;
};

function createCheckCollector() {
  const results: CheckResult[] = [];
  const check = (name: string, pass: boolean | number, detail: string, fix?: string) => {
    results.push({ name, pass: !!pass, detail, fix });
  };
  const byName = (name: string) => results.filter((r) => r.name === name);
  const must = (name: string) => {
    const rows = byName(name);
    expect(rows.length, `expected check ${name} to run`).toBeGreaterThan(0);
    return rows;
  };
  return { results, check, byName, must };
}

// mockFs keyed by exact path — the gate asks for one sources.json path.
function createMockFs(files: Record<string, object | string>) {
  return {
    readFileSync: vi.fn().mockImplementation((p: string) => {
      const key = Object.keys(files).find((k) => String(p).endsWith(k));
      if (!key) throw new Error(`ENOENT: ${p}`);
      const v = files[key];
      return typeof v === 'string' ? v : JSON.stringify(v);
    }),
    existsSync: vi
      .fn()
      .mockImplementation((p: string) => Object.keys(files).some((k) => String(p).endsWith(k))),
  };
}

const slug = 'cheapest-mailbox-rental-options-compared';

// Sources mirror the live pricing page (private-mailbox-rental.astro):
// $15/$30 Mail Only, $25/$40 +10 Packages, ~10 minutes setup.
const goodSources = {
  source_extracts: [
    {
      label: 'pricing page',
      url: 'https://mailboxplusohio.com/private-mailbox-rental/',
      quote: 'Setup takes about 10 minutes. We handle the paperwork.',
    },
  ],
  numeric_claims: [
    { value: '$15', scope: 'Small Mail Only tier' },
    { value: '$25', scope: 'Small +10 Packages' },
    { value: '$30', scope: 'Large Mail Only tier' },
    { value: '$40', scope: 'Large +10 Packages' },
    { value: '$5', scope: 'key deposit / oversized flat fee' },
    { value: '10 packages', scope: 'monthly package allowance on +10 plans' },
    { value: '10 minutes', scope: 'setup time per pricing page' },
    { value: '5 days', scope: 'storage before $/day fee' },
    { value: '$1', scope: 'per-day storage fee' },
    { value: '20 pounds', scope: 'oversized threshold' },
    { value: '18 inches', scope: 'oversized threshold' },
  ],
  scope_rules: [
    {
      forbid: 'all four carriers[,.]?( every| all) plans?',
      reason: 'Mail Only tiers ($15/$30) do not take carrier packages — package plans only',
    },
  ],
  required_when: [
    {
      trigger: 'sign for (your |the )?deliveries',
      must_include: 'when a carrier requires',
    },
  ],
};

describe('source-constraint-gate', () => {
  describe('source:constraints — file presence', () => {
    it('fails closed when sources.json is missing', () => {
      const mockFs = createMockFs({});
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { results, check } = createCheckCollector();
      runSourceConstraintGate(slug, 'Body.', check, '/root', '/drafts');
      const rows = results.filter((r) => r.name === 'source:constraints');
      expect(rows.length).toBe(1);
      expect(rows[0].pass).toBe(false);
      expect(rows[0].fix).toMatch(/sources\.json/);
    });

    it('fails on unparseable JSON', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: '{not json' });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { results, check } = createCheckCollector();
      runSourceConstraintGate(slug, 'Body.', check, '/root', '/drafts');
      const rows = results.filter((r) => r.name === 'source:constraints');
      expect(rows[0].pass).toBe(false);
    });
  });

  describe('source:number-coverage — the PR 898 failure class', () => {
    it('FAILS the pre-fix 898 copy: word-number "five minutes" is unregistered', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      // "five minutes" was the invented setup timing; source says about 10 minutes
      const preFix = "It's five minutes at our counter and you're done.";
      runSourceConstraintGate(slug, preFix, check, '/root', '/drafts');
      const rows = must('source:number-coverage');
      expect(rows[0].pass).toBe(false);
      expect(rows[0].detail).toMatch(/five/i);
    });

    it('FAILS when a digit number is missing from numeric_claims', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const bad = 'Setup takes 45 minutes at the counter.';
      runSourceConstraintGate(slug, bad, check, '/root', '/drafts');
      const rows = must('source:number-coverage');
      expect(rows[0].pass).toBe(false);
      expect(rows[0].detail).toContain('45');
    });

    it('PASSES when every number (digit and word form) is registered', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const good =
        'Tiers are $15, $25, $30, and $40. Setup takes about 10 minutes. Oversized starts at 18 inches or 20 pounds. Storage past 5 days costs $1 a day.';
      runSourceConstraintGate(slug, good, check, '/root', '/drafts');
      expect(must('source:number-coverage')[0].pass).toBe(true);
    });
  });

  describe('source:scope-rule — tier overreach (the PR 898 pricing contradiction)', () => {
    it('FAILS "all four carriers, every plan"', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const bad = 'Carriers that can reach you: All four carriers, every plan.';
      runSourceConstraintGate(slug, bad, check, '/root', '/drafts');
      const rows = must('source:scope-rule');
      const failing = rows.filter((r) => !r.pass);
      expect(failing.length).toBeGreaterThan(0);
      expect(failing[0].detail).toMatch(/Mail Only tiers/);
    });

    it('PASSES tier-scoped phrasing', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const good = 'All four carriers on package plans; Mail Only tiers receive USPS.';
      runSourceConstraintGate(slug, good, check, '/root', '/drafts');
      expect(must('source:scope-rule').every((r) => r.pass)).toBe(true);
    });
  });

  describe('source:required-qualifier — the signing-claim rule', () => {
    it('FAILS unqualified signing claim', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const bad = 'We sign for your deliveries, so you never miss a drop.';
      runSourceConstraintGate(slug, bad, check, '/root', '/drafts');
      const rows = must('source:required-qualifier').filter((r) => !r.pass);
      expect(rows.length).toBeGreaterThan(0);
    });

    it('PASSES when the qualifier is present', () => {
      const mockFs = createMockFs({ [`${slug}.sources.json`]: goodSources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      const good = 'We sign for your deliveries when a carrier requires it.';
      runSourceConstraintGate(slug, good, check, '/root', '/drafts');
      const failing = must('source:required-qualifier').filter((r) => !r.pass);
      expect(failing.length).toBe(0);
    });
  });

  describe('parseValueToken normalization', () => {
    it('normalizes currency, word numbers, clock times, comma thousands, and units', () => {
      const mockFs = createMockFs({});
      const { parseValueToken } = makeSourceConstraintGate(mockFs, path);
      expect(parseValueToken('$15')).toBe('$15');
      expect(parseValueToken('$100,000')).toBe('$100000');
      expect(parseValueToken('3,456')).toBe('3456');
      expect(parseValueToken('9:00 AM')).toBe('9:00');
      expect(parseValueToken('11:59 PM CST')).toBe('11:59');
      expect(parseValueToken('five')).toBe('5');
      expect(parseValueToken('10 minutes')).toBe('10 minutes');
      expect(parseValueToken('5%')).toBe('5%');
      expect(parseValueToken('tuesday')).toBeNull();
    });
  });

  describe('clock times & comma-grouped numbers (anti-bogus-split)', () => {
    it('treats 9:00 AM / 6:00 PM as clock tokens without splitting into bare 00', () => {
      const sources = {
        numeric_claims: [
          { value: '9:00 AM', scope: 'store open' },
          { value: '6:00 PM', scope: 'store close' },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(slug, 'Open 9:00 AM to 6:00 PM weekdays.', check, '/root', '/drafts');
      expect(must('source:number-coverage')[0].pass).toBe(true);
    });

    it('treats $100,000 and 3,456 as single numbers without splitting into bare 000 or 456', () => {
      const sources = {
        numeric_claims: [
          { value: '$100,000', scope: 'maximum statutory civil penalty' },
          { value: '3,456', scope: 'two cubic feet in cubic inches' },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(
        slug,
        'Up to $100,000 penalty; over 3,456 cubic inches.',
        check,
        '/root',
        '/drafts'
      );
      expect(must('source:number-coverage')[0].pass).toBe(true);
    });

    it('still fails unregistered clock times like 4:37 PM', () => {
      const sources = {
        numeric_claims: [{ value: '9:00 AM', scope: 'store open' }],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(slug, 'Cutoff is 4:37 PM sharp.', check, '/root', '/drafts');
      expect(must('source:number-coverage')[0].pass).toBe(false);
    });

    it('fails closed when only split fragments ("9" + "00" or "$1" + "000") are allowlisted', () => {
      const sources = {
        numeric_claims: [
          { value: '9', scope: 'bare digit' },
          { value: '00', scope: 'zeros' },
          { value: '$1', scope: 'dollar' },
          { value: '000', scope: 'zeros' },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check: c1, must: m1 } = createCheckCollector();
      runSourceConstraintGate(slug, 'Open 9:00 AM sharp.', c1, '/root', '/drafts');
      expect(m1('source:number-coverage')[0].pass).toBe(false);

      const { check: c2, must: m2 } = createCheckCollector();
      runSourceConstraintGate(slug, 'Fee is $1,000 maximum.', c2, '/root', '/drafts');
      expect(m2('source:number-coverage')[0].pass).toBe(false);
    });
  });

  describe('compileGateRegex — Python-style leading inline flags (2026-11-17 held-draft class)', () => {
    it('folds a leading (?i) into the case-insensitive flag instead of throwing', () => {
      const mockFs = createMockFs({});
      const { compileGateRegex } = makeSourceConstraintGate(mockFs, path);
      const re = compileGateRegex('(?i)(cheapest|best)');
      expect(re.flags).toContain('i');
      expect(re.test('The CHEAPEST option')).toBe(true);
      expect(re.test('a fine option')).toBe(false);
    });

    it('folds (?im) into both flags', () => {
      const mockFs = createMockFs({});
      const { compileGateRegex } = makeSourceConstraintGate(mockFs, path);
      const re = compileGateRegex('(?im)^guaranteed');
      expect(re.flags).toContain('i');
      expect(re.flags).toContain('m');
      expect(re.test('line one\nGUARANTEED same-day')).toBe(true);
    });

    it('leaves plain patterns untouched', () => {
      const mockFs = createMockFs({});
      const { compileGateRegex } = makeSourceConstraintGate(mockFs, path);
      expect(compileGateRegex('all four carriers').test('All Four Carriers')).toBe(true);
    });

    it('still rejects mid-pattern inline flags (unsupported in JS)', () => {
      const mockFs = createMockFs({});
      const { compileGateRegex } = makeSourceConstraintGate(mockFs, path);
      expect(() => compileGateRegex('foo(?i)bar')).toThrow();
    });

    it('gate: scope_rule with (?i) prefix compiles and still FAILS matching copy', () => {
      const sources = {
        ...goodSources,
        scope_rules: [
          { forbid: '(?i)(cheapest|best|\\#1)', reason: 'no superlatives without sign-off' },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(
        slug,
        'We are the Cheapest mailbox in town.',
        check,
        '/root',
        '/drafts'
      );
      const rows = must('source:scope-rule');
      expect(rows.some((r) => !r.pass && /scope violation/.test(r.detail))).toBe(true);
      expect(rows.some((r) => /bad scope_rule regex/.test(r.detail))).toBe(false);
    });

    it('gate: scope_rule with (?i) prefix PASSES clean copy', () => {
      const sources = {
        ...goodSources,
        scope_rules: [
          { forbid: '(?i)(cheapest|best|\\#1)', reason: 'no superlatives without sign-off' },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(slug, 'Tiers are $15 and $25.', check, '/root', '/drafts');
      const failing = must('source:scope-rule').filter((r) => !r.pass);
      expect(failing.length).toBe(0);
    });

    it('gate: genuinely malformed regex still fails closed', () => {
      const sources = {
        ...goodSources,
        scope_rules: [{ forbid: '(?i)(unclosed', reason: 'broken pattern' }],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(slug, 'Body.', check, '/root', '/drafts');
      const rows = must('source:scope-rule');
      expect(rows.some((r) => !r.pass && /bad scope_rule regex/.test(r.detail))).toBe(true);
    });

    it('gate: required_when trigger with (?i) prefix compiles and enforces the qualifier', () => {
      const sources = {
        ...goodSources,
        required_when: [
          {
            trigger: '(?i)sign for (your |the )?deliveries',
            must_include: 'when a carrier requires',
          },
        ],
      };
      const mockFs = createMockFs({ [`${slug}.sources.json`]: sources });
      const { runSourceConstraintGate } = makeSourceConstraintGate(mockFs, path);
      const { check, must } = createCheckCollector();
      runSourceConstraintGate(
        slug,
        'We SIGN FOR your deliveries, always.',
        check,
        '/root',
        '/drafts'
      );
      const failing = must('source:required-qualifier').filter((r) => !r.pass);
      expect(failing.length).toBeGreaterThan(0);
    });
  });

  describe('CLI execution via cli-utils', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
    const relScript = 'scripts/verify/source-constraint-gate.mjs';

    it('runs directly via relative path in Node 22 and via tsx, exiting 0 on pass and 1 on fail', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-cli-'));
      try {
        const draftsDir = path.join(tmpDir, '.factchecks');
        fs.mkdirSync(draftsDir, { recursive: true });
        fs.writeFileSync(
          path.join(draftsDir, 'demo.sources.json'),
          JSON.stringify({
            numeric_claims: [{ value: '$15', scope: 'Small Mail Only tier' }],
          }),
          'utf8'
        );
        const passArticle = path.join(tmpDir, 'pass.md');
        const failArticle = path.join(tmpDir, 'fail.md');
        fs.writeFileSync(passArticle, 'Mail-only plans start at $15.\n', 'utf8');
        fs.writeFileSync(failArticle, 'Mail-only plans start at $99.\n', 'utf8');

        const okNode = spawnSync(
          process.execPath,
          [
            relScript,
            '--slug',
            'demo',
            '--article',
            passArticle,
            '--root',
            tmpDir,
            '--drafts',
            draftsDir,
          ],
          { cwd: repoRoot, encoding: 'utf8' }
        );
        expect(okNode.status).toBe(0);
        const okJson = JSON.parse(okNode.stdout) as Array<{ name: string; pass: boolean }>;
        expect(okJson.every((r) => r.pass)).toBe(true);

        const okTsx = spawnSync(
          process.execPath,
          [
            '--import',
            'tsx',
            relScript,
            '--slug',
            'demo',
            '--article',
            passArticle,
            '--root',
            tmpDir,
            '--drafts',
            draftsDir,
          ],
          { cwd: repoRoot, encoding: 'utf8' }
        );
        expect(okTsx.status).toBe(0);

        const badNode = spawnSync(
          process.execPath,
          [
            relScript,
            '--slug',
            'demo',
            '--article',
            failArticle,
            '--root',
            tmpDir,
            '--drafts',
            draftsDir,
          ],
          { cwd: repoRoot, encoding: 'utf8' }
        );
        expect(badNode.status).toBe(1);
        const badJson = JSON.parse(badNode.stdout) as Array<{ name: string; pass: boolean }>;
        expect(badJson.some((r) => r.name === 'source:number-coverage' && !r.pass)).toBe(true);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
