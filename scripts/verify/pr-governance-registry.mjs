/**
 * Canonical PR governance registry.
 *
 * Single source of truth aggregating active PR gate constants, protected path
 * patterns, CI workflow job names, article authorship stamp, paperwork score
 * floor, and CLI runner command so documentation, templates, and preflight
 * scripts stay in parity with active CI enforcement.
 */
import {
  DEFAULT_AUTHORIZED_BOTS,
  DEFAULT_OWNER,
  PROTECTED,
  STRICT_OWNER_ONLY,
} from './check-supply-chain-actor.mjs';
import { DEFAULT_AUTHORIZED_AUTHORS, IN_HOUSE_STAMP } from './check-article-ownership.mjs';
import { DEFAULT_MIN_SCORE } from './check-article-paperwork.mjs';

export {
  DEFAULT_AUTHORIZED_AUTHORS,
  DEFAULT_AUTHORIZED_BOTS,
  DEFAULT_MIN_SCORE,
  DEFAULT_OWNER,
  IN_HOUSE_STAMP,
  PROTECTED,
  STRICT_OWNER_ONLY,
};

export const VERIFY_CLI_SCRIPT = 'scripts/verify/verify.mjs';
export const VERIFY_CLI_RUNNER = `npx tsx ${VERIFY_CLI_SCRIPT}`;

export const STRICT_OWNER_ONLY_PATHS = Object.freeze([
  'package.json',
  'package-lock.json',
  'astro/package.json',
  'astro/package-lock.json',
  'netlify.toml',
]);

export const PROTECTED_NON_STRICT_PATHS = Object.freeze([
  '.github/workflows/',
  'scripts/verify/',
  '.gitleaks.toml',
]);

export const PROTECTED_PATHS = Object.freeze([
  ...PROTECTED_NON_STRICT_PATHS,
  ...STRICT_OWNER_ONLY_PATHS,
]);

export const PR_GATES = Object.freeze([
  Object.freeze({
    id: 'check-auth-model',
    script: 'scripts/verify/check-auth-model.mjs',
    rule: 'Rule 7',
    enforcedInCi: true,
    runInLocalPreflight: true,
  }),
  Object.freeze({
    id: 'check-owner-claims',
    script: 'scripts/verify/check-owner-claims.mjs',
    rule: 'Rule 3',
    enforcedInCi: true,
    runInLocalPreflight: true,
  }),
  Object.freeze({
    id: 'check-article-ownership',
    script: 'scripts/verify/check-article-ownership.mjs',
    rule: 'Article ownership',
    enforcedInCi: true,
    runInLocalPreflight: true,
  }),
  Object.freeze({
    id: 'check-supply-chain-actor',
    script: 'scripts/verify/check-supply-chain-actor.mjs',
    rule: 'Rule 2',
    enforcedInCi: true,
    runInLocalPreflight: false,
  }),
  Object.freeze({
    id: 'check-article-paperwork',
    script: 'scripts/verify/check-article-paperwork.mjs',
    rule: 'Rule 6',
    enforcedInCi: false,
    runInLocalPreflight: true,
  }),
]);

export const CI_PR_GATES = Object.freeze(PR_GATES.filter((gate) => gate.enforcedInCi));
export const LOCAL_PR_BODY_GATES = Object.freeze(
  PR_GATES.filter((gate) => gate.runInLocalPreflight)
);

export const CI_WORKFLOW_JOBS = Object.freeze([
  Object.freeze({
    id: 'build-and-test',
    workflow: '.github/workflows/ci.yml',
  }),
  Object.freeze({
    id: 'e2e',
    workflow: '.github/workflows/ci.yml',
    matrixProjects: Object.freeze(['chromium', 'firefox']),
  }),
  Object.freeze({
    id: 'secret-scanning',
    workflow: '.github/workflows/ci.yml',
  }),
  Object.freeze({
    id: 'codeql-analysis',
    workflow: '.github/workflows/ci.yml',
  }),
  Object.freeze({
    id: 'lighthouse',
    workflow: '.github/workflows/lighthouse.yml',
  }),
  Object.freeze({
    id: 'accessibility-audit',
    workflow: '.github/workflows/accessibility-audit.yml',
  }),
]);

/**
 * Validates that AGENTS.md matches strict owner-only paths, protected paths,
 * supply-chain gate enforcement, and all active CI workflow jobs.
 *
 * @param {string} content
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateAgentsDocParity(content) {
  const errors = [];

  if (!content.includes('scripts/verify/check-supply-chain-actor.mjs')) {
    errors.push('AGENTS.md must reference scripts/verify/check-supply-chain-actor.mjs in Rule 2.');
  }

  for (const strictPath of STRICT_OWNER_ONLY_PATHS) {
    if (!content.includes(strictPath)) {
      errors.push(`AGENTS.md is missing strict owner-only path "${strictPath}".`);
    }
  }

  for (const protectedPath of PROTECTED_NON_STRICT_PATHS) {
    if (!content.includes(protectedPath)) {
      errors.push(`AGENTS.md is missing protected path "${protectedPath}".`);
    }
  }

  if (/disclose it in the PR body and request sign-off/i.test(content)) {
    errors.push(
      'AGENTS.md must not claim non-owners can submit disclosed dependency changes for sign-off.'
    );
  }

  for (const job of CI_WORKFLOW_JOBS) {
    if (!content.includes(`\`${job.id}\``)) {
      errors.push(`AGENTS.md Rule 5 is missing CI workflow job \`${job.id}\`.`);
    }
    if (job.matrixProjects) {
      for (const project of job.matrixProjects) {
        if (!content.includes(`\`${project}\``)) {
          errors.push(`AGENTS.md Rule 5 is missing E2E matrix project \`${project}\`.`);
        }
      }
    }
  }

  if (!content.includes(`≥${DEFAULT_MIN_SCORE}`)) {
    errors.push(
      `AGENTS.md must document the check-article-paperwork.mjs sanity floor ≥${DEFAULT_MIN_SCORE}.`
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that .github/pull_request_template.md includes the exact
 * IN_HOUSE_STAMP line and owner-only supply-chain guidance.
 *
 * @param {string} content
 * @param {{ stamp?: string }} [options]
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validatePrTemplateParity(content, { stamp = IN_HOUSE_STAMP } = {}) {
  const errors = [];
  const lines = content.split(/\r?\n/);

  if (!lines.some((line) => line.trim() === stamp)) {
    errors.push(
      `.github/pull_request_template.md must include the exact authorship stamp line "${stamp}".`
    );
  }

  if (!content.includes('scripts/verify/check-supply-chain-actor.mjs')) {
    errors.push(
      '.github/pull_request_template.md must reference scripts/verify/check-supply-chain-actor.mjs.'
    );
  }

  if (!content.includes('scripts/verify/check-article-ownership.mjs')) {
    errors.push(
      '.github/pull_request_template.md must reference scripts/verify/check-article-ownership.mjs.'
    );
  }

  if (/Dependency changes.*state them \+ owner sign-off/i.test(content)) {
    errors.push(
      '.github/pull_request_template.md must not imply non-owners can submit dependency edits for sign-off.'
    );
  }

  for (const strictPath of STRICT_OWNER_ONLY_PATHS) {
    if (!content.includes(strictPath)) {
      errors.push(
        `.github/pull_request_template.md is missing strict owner-only path "${strictPath}".`
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that docs/ARTICLE-WORKFLOW.md uses `npx tsx scripts/verify/verify.mjs`
 * with no bare `node scripts/verify/verify.mjs` invocations, and documents
 * the exact IN_HOUSE_STAMP and DEFAULT_MIN_SCORE floor.
 *
 * @param {string} content
 * @param {{ stamp?: string, minScore?: number }} [options]
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateArticleWorkflowParity(
  content,
  { stamp = IN_HOUSE_STAMP, minScore = DEFAULT_MIN_SCORE } = {}
) {
  const errors = [];

  if (/\bnode\s+scripts\/verify\/verify\.mjs\b/.test(content)) {
    errors.push(
      'docs/ARTICLE-WORKFLOW.md must not invoke bare `node scripts/verify/verify.mjs`; use `npx tsx scripts/verify/verify.mjs`.'
    );
  }

  if (!content.includes(`${VERIFY_CLI_RUNNER} review`)) {
    errors.push(`docs/ARTICLE-WORKFLOW.md must document \`${VERIFY_CLI_RUNNER} review\`.`);
  }

  if (!content.includes(`${VERIFY_CLI_RUNNER} article`)) {
    errors.push(`docs/ARTICLE-WORKFLOW.md must document \`${VERIFY_CLI_RUNNER} article\`.`);
  }

  if (!content.includes(stamp)) {
    errors.push(`docs/ARTICLE-WORKFLOW.md must document the exact authorship stamp "${stamp}".`);
  }

  if (!content.includes(`≥ ${minScore}`) && !content.includes(`≥${minScore}`)) {
    errors.push(
      `docs/ARTICLE-WORKFLOW.md must document the paperwork sanity floor >= ${minScore}.`
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that scripts/preflight-article.sh contains no bare `node scripts/verify/verify.mjs`.
 *
 * @param {string} content
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validatePreflightArticleScriptParity(content) {
  const errors = [];

  if (/\bnode\s+scripts\/verify\/verify\.mjs\b/.test(content)) {
    errors.push(
      'scripts/preflight-article.sh must not contain bare `node scripts/verify/verify.mjs`.'
    );
  }

  if (!content.includes(`${VERIFY_CLI_RUNNER} review`)) {
    errors.push(`scripts/preflight-article.sh must document \`${VERIFY_CLI_RUNNER} review\`.`);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that scripts/verify/preflight-pr-body.mjs documents all 4 local PR
 * body gates and clarifies CI vs local enforcement.
 *
 * @param {string} content
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validatePreflightPrBodyDocParity(content) {
  const errors = [];

  if (/Validates PR body against the 3 deterministic PR gates/i.test(content)) {
    errors.push('scripts/verify/preflight-pr-body.mjs still documents 3 gates instead of 4.');
  }

  for (const gate of LOCAL_PR_BODY_GATES) {
    if (!content.includes(gate.id)) {
      errors.push(`scripts/verify/preflight-pr-body.mjs must document local gate "${gate.id}".`);
    }
  }

  if (!content.includes('check-supply-chain-actor.mjs')) {
    errors.push(
      'scripts/verify/preflight-pr-body.mjs must note that .github/workflows/ci.yml also enforces check-supply-chain-actor.mjs.'
    );
  }

  if (!content.includes('.github/workflows/ci.yml')) {
    errors.push(
      'scripts/verify/preflight-pr-body.mjs must clarify which gates run in .github/workflows/ci.yml vs locally.'
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that scripts/verify/check-article-paperwork.mjs JSDoc matches DEFAULT_MIN_SCORE.
 *
 * @param {string} content
 * @param {{ minScore?: number }} [options]
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validatePaperworkDocParity(content, { minScore = DEFAULT_MIN_SCORE } = {}) {
  const errors = [];
  const match = content.match(/meeting or exceeding `minScore` \(default (\d+)/);

  if (!match) {
    errors.push(
      'scripts/verify/check-article-paperwork.mjs JSDoc must document `minScore` default value.'
    );
  } else if (Number(match[1]) !== minScore) {
    errors.push(
      `scripts/verify/check-article-paperwork.mjs JSDoc documents default ${match[1]}, expected ${minScore}.`
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates that .github/workflows/ci.yml enforces the expected CI PR gates,
 * omits check-article-paperwork.mjs, and defines the expected jobs.
 *
 * @param {string} ciYmlContent
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateCiWorkflowParity(ciYmlContent) {
  const errors = [];

  for (const gate of CI_PR_GATES) {
    if (!ciYmlContent.includes(gate.script)) {
      errors.push(`.github/workflows/ci.yml is missing CI PR gate "${gate.script}".`);
    }
  }

  if (ciYmlContent.includes('check-article-paperwork.mjs')) {
    errors.push(
      '.github/workflows/ci.yml must not wire local-only scripts/verify/check-article-paperwork.mjs.'
    );
  }

  for (const job of CI_WORKFLOW_JOBS.filter((j) => j.workflow === '.github/workflows/ci.yml')) {
    const jobHeaderPattern = new RegExp(`^\\s{2}${job.id}:`, 'm');
    if (!jobHeaderPattern.test(ciYmlContent)) {
      errors.push(`.github/workflows/ci.yml is missing job "${job.id}".`);
    }
    if (job.matrixProjects) {
      for (const project of job.matrixProjects) {
        if (!ciYmlContent.includes(project)) {
          errors.push(
            `.github/workflows/ci.yml job "${job.id}" is missing matrix project "${project}".`
          );
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
