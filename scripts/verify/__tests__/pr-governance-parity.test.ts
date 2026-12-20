import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTHORIZED_BOTS,
  DEFAULT_OWNER,
  PROTECTED,
  STRICT_OWNER_ONLY,
} from '../check-supply-chain-actor.mjs';
import { DEFAULT_AUTHORIZED_AUTHORS, IN_HOUSE_STAMP } from '../check-article-ownership.mjs';
import { DEFAULT_MIN_SCORE } from '../check-article-paperwork.mjs';
import {
  CI_PR_GATES,
  CI_WORKFLOW_JOBS,
  LOCAL_PR_BODY_GATES,
  PROTECTED_PATHS,
  STRICT_OWNER_ONLY_PATHS,
  VERIFY_CLI_RUNNER,
  validateAgentsDocParity,
  validateArticleWorkflowParity,
  validateCiWorkflowParity,
  validatePaperworkDocParity,
  validatePrTemplateParity,
  validatePreflightArticleScriptParity,
  validatePreflightPrBodyDocParity,
} from '../pr-governance-registry.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('PR governance registry & documentation parity', () => {
  it('re-exports canonical constants matching the gate scripts and regex patterns', () => {
    expect(DEFAULT_OWNER).toBeTruthy();
    expect(DEFAULT_AUTHORIZED_BOTS.length).toBeGreaterThan(0);
    expect(DEFAULT_AUTHORIZED_AUTHORS.length).toBeGreaterThan(0);
    expect(IN_HOUSE_STAMP).toBe('authorship: article-writer-bot (in-house)');
    expect(DEFAULT_MIN_SCORE).toBe(50);
    expect(VERIFY_CLI_RUNNER).toBe('npx tsx scripts/verify/verify.mjs');

    // Every documented strict owner-only path must be matched by STRICT_OWNER_ONLY and PROTECTED
    for (const filePath of STRICT_OWNER_ONLY_PATHS) {
      expect(
        STRICT_OWNER_ONLY.some((rx) => rx.test(filePath)),
        `Expected STRICT_OWNER_ONLY to match "${filePath}"`
      ).toBe(true);
      expect(
        PROTECTED.some((rx) => rx.test(filePath)),
        `Expected PROTECTED to match "${filePath}"`
      ).toBe(true);
    }

    // Every documented protected path must be matched by PROTECTED
    for (const filePath of PROTECTED_PATHS) {
      expect(
        PROTECTED.some((rx) => rx.test(filePath)),
        `Expected PROTECTED to match "${filePath}"`
      ).toBe(true);
    }

    expect(CI_PR_GATES.map((g) => g.id)).toEqual([
      'check-auth-model',
      'check-owner-claims',
      'check-article-ownership',
      'check-supply-chain-actor',
      'check-article-paperwork',
    ]);
    expect(LOCAL_PR_BODY_GATES.map((g) => g.id)).toEqual([
      'check-auth-model',
      'check-owner-claims',
      'check-article-ownership',
      'check-article-paperwork',
    ]);
  });

  it('keeps AGENTS.md in parity with supply-chain paths, paperwork floor, and CI workflow jobs', () => {
    const agentsMd = readRepoFile('AGENTS.md');
    const result = validateAgentsDocParity(agentsMd);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('keeps .github/pull_request_template.md in parity with IN_HOUSE_STAMP and supply-chain rules', () => {
    const template = readRepoFile('.github/pull_request_template.md');
    const result = validatePrTemplateParity(template, { stamp: IN_HOUSE_STAMP });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('keeps docs/ARTICLE-WORKFLOW.md and scripts/preflight-article.sh free of bare node verify.mjs calls', () => {
    const workflowDoc = readRepoFile('docs/ARTICLE-WORKFLOW.md');
    const docResult = validateArticleWorkflowParity(workflowDoc, {
      stamp: IN_HOUSE_STAMP,
      minScore: DEFAULT_MIN_SCORE,
    });
    expect(docResult.errors).toEqual([]);
    expect(docResult.ok).toBe(true);

    const preflightSh = readRepoFile('scripts/preflight-article.sh');
    const scriptResult = validatePreflightArticleScriptParity(preflightSh);
    expect(scriptResult.errors).toEqual([]);
    expect(scriptResult.ok).toBe(true);
  });

  it('keeps scripts/verify/preflight-pr-body.mjs and scripts/verify/check-article-paperwork.mjs docs accurate', () => {
    const preflightPrBody = readRepoFile('scripts/verify/preflight-pr-body.mjs');
    const preflightResult = validatePreflightPrBodyDocParity(preflightPrBody);
    expect(preflightResult.errors).toEqual([]);
    expect(preflightResult.ok).toBe(true);

    const paperworkScript = readRepoFile('scripts/verify/check-article-paperwork.mjs');
    const paperworkResult = validatePaperworkDocParity(paperworkScript, {
      minScore: DEFAULT_MIN_SCORE,
    });
    expect(paperworkResult.errors).toEqual([]);
    expect(paperworkResult.ok).toBe(true);
  });

  it('keeps .github/workflows/ci.yml, lighthouse.yml, and accessibility-audit.yml in parity with registry', () => {
    const ciYml = readRepoFile('.github/workflows/ci.yml');
    const ciResult = validateCiWorkflowParity(ciYml);
    expect(ciResult.errors).toEqual([]);
    expect(ciResult.ok).toBe(true);

    for (const job of CI_WORKFLOW_JOBS) {
      const workflowContent = readRepoFile(job.workflow);
      const jobHeaderPattern = new RegExp(`^\\s{2}${job.id}:`, 'm');
      expect(
        jobHeaderPattern.test(workflowContent),
        `Expected ${job.workflow} to define job "${job.id}"`
      ).toBe(true);
    }
  });

  describe('drift detection fixtures (fail closed)', () => {
    it('fails when a PR template fixture drops the authorship stamp', () => {
      const template = readRepoFile('.github/pull_request_template.md');
      const drifted = template.replaceAll(IN_HOUSE_STAMP, 'authorship: missing-stamp');
      const result = validatePrTemplateParity(drifted, { stamp: IN_HOUSE_STAMP });
      expect(result.ok).toBe(false);
      expect(result.errors.some((e) => e.includes(IN_HOUSE_STAMP))).toBe(true);
    });

    it('fails when check-article-paperwork.mjs threshold changes without updating JSDoc or workflow docs', () => {
      const paperworkScript = readRepoFile('scripts/verify/check-article-paperwork.mjs');
      const driftedPaperwork = validatePaperworkDocParity(paperworkScript, {
        minScore: DEFAULT_MIN_SCORE + 15,
      });
      expect(driftedPaperwork.ok).toBe(false);
      expect(driftedPaperwork.errors[0]).toContain(`expected ${DEFAULT_MIN_SCORE + 15}`);

      const workflowDoc = readRepoFile('docs/ARTICLE-WORKFLOW.md');
      const driftedDoc = validateArticleWorkflowParity(workflowDoc, {
        stamp: IN_HOUSE_STAMP,
        minScore: DEFAULT_MIN_SCORE + 15,
      });
      expect(driftedDoc.ok).toBe(false);
      expect(driftedDoc.errors[0]).toContain(`>= ${DEFAULT_MIN_SCORE + 15}`);
    });

    it('fails when AGENTS.md omits a strict owner-only path or CI workflow job', () => {
      const agentsMd = readRepoFile('AGENTS.md');
      const missingPath = agentsMd.replaceAll('netlify.toml', 'other.toml');
      const pathResult = validateAgentsDocParity(missingPath);
      expect(pathResult.ok).toBe(false);
      expect(pathResult.errors.some((e) => e.includes('netlify.toml'))).toBe(true);

      const missingJob = agentsMd.replaceAll('`codeql-analysis`', '`removed-job`');
      const jobResult = validateAgentsDocParity(missingJob);
      expect(jobResult.ok).toBe(false);
      expect(jobResult.errors.some((e) => e.includes('codeql-analysis'))).toBe(true);
    });

    it('fails when docs/ARTICLE-WORKFLOW.md or scripts/preflight-article.sh reintroduces bare node verify.mjs', () => {
      const workflowDoc = readRepoFile('docs/ARTICLE-WORKFLOW.md').replace(
        VERIFY_CLI_RUNNER,
        'node scripts/verify/verify.mjs'
      );
      const docResult = validateArticleWorkflowParity(workflowDoc);
      expect(docResult.ok).toBe(false);
      expect(
        docResult.errors.some((e) => e.includes('bare `node scripts/verify/verify.mjs`'))
      ).toBe(true);

      const preflightSh = readRepoFile('scripts/preflight-article.sh').replace(
        VERIFY_CLI_RUNNER,
        'node scripts/verify/verify.mjs'
      );
      const scriptResult = validatePreflightArticleScriptParity(preflightSh);
      expect(scriptResult.ok).toBe(false);
      expect(
        scriptResult.errors.some((e) => e.includes('bare `node scripts/verify/verify.mjs`'))
      ).toBe(true);
    });

    it('fails when preflight-pr-body.mjs reverts to documenting 3 gates', () => {
      const drifted = readRepoFile('scripts/verify/preflight-pr-body.mjs').replace(
        'Validates PR body against the 4 deterministic PR body gates',
        'Validates PR body against the 3 deterministic PR gates'
      );
      const result = validatePreflightPrBodyDocParity(drifted);
      expect(result.ok).toBe(false);
      expect(result.errors.some((e) => e.includes('3 gates instead of 4'))).toBe(true);
    });
  });
});
