import fs from 'node:fs';
import path from 'node:path';
import { walkFiles } from './fs-traversal.ts';

export type EnvVarScope = 'client' | 'server' | 'tooling' | 'netlify-platform';

export interface EnvVarSpec {
  readonly name: string;
  readonly scope: EnvVarScope;
  readonly clientSafe: boolean;
  readonly required: boolean;
  readonly fallback: string;
  readonly inEnvExample: boolean;
  readonly inEnvironmentDoc: boolean;
  readonly inSecurityDoc: boolean;
}

/**
 * Canonical environment variable manifest for Mailbox Plus Website.
 * Single source of truth for:
 * - scripts/verify-build-env.mjs (CLIENT_SAFE_VITE_VARS allowlist)
 * - scripts/verify/verify.mjs (env:completeness, env:section-placement, env:docs-parity, env:source-scan)
 * - .env.example, docs/ENVIRONMENT.md, and docs/SECURITY.md parity
 */
export const ENV_MANIFEST: readonly EnvVarSpec[] = Object.freeze([
  // 1. Client Build & Frontend Assets (Vite)
  Object.freeze({
    name: 'VITE_R2_PUBLIC_BASE_URL',
    scope: 'client',
    clientSafe: true,
    required: true,
    fallback:
      'https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev (dev fallback; required in prod)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'VITE_RECAPTCHA_SITE_KEY',
    scope: 'client',
    clientSafe: true,
    required: true,
    fallback: 'omitted in dev mode; required in prod (or RECAPTCHA_SITE_KEY)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_SITE_KEY',
    scope: 'client',
    clientSafe: true,
    required: false,
    fallback: 'alias for VITE_RECAPTCHA_SITE_KEY',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'VITE_SITE_URL',
    scope: 'client',
    clientSafe: true,
    required: false,
    fallback: 'https://mailboxplusohio.com',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'VITE_NETLIFY_CONTEXT',
    scope: 'client',
    clientSafe: true,
    required: false,
    fallback: 'development',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'VITE_SENTRY_DSN',
    scope: 'client',
    clientSafe: true,
    required: false,
    fallback: '(none)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'VITE_SENTRY_ENVIRONMENT',
    scope: 'client',
    clientSafe: true,
    required: false,
    fallback: 'production',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),

  // 2. Netlify Serverless Functions & Backend API (Server-only)
  Object.freeze({
    name: 'NETLIFY_SITE_ID',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'in-memory fallback for cache and rate limiting',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'NETLIFY_AUTH_TOKEN',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'in-memory fallback for cache and rate limiting',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'GOOGLE_PLACES_API_KEY',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'cached/static reviews fallback',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_ENTERPRISE_PROJECT',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'falls back to classic siteverify when any Enterprise var is unset',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_ENTERPRISE_KEY_ID',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'falls back to classic siteverify when any Enterprise var is unset',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_SA_JSON_B64',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'falls back to classic siteverify when any Enterprise var is unset',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_SECRET_KEY',
    scope: 'server',
    clientSafe: false,
    required: true,
    fallback: 'fails closed (verification returns false)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RECAPTCHA_MIN_SCORE',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: '0.5',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'RESEND_API_KEY',
    scope: 'server',
    clientSafe: false,
    required: true,
    fallback: 'fails closed with HTTP 500',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'CONTACT_EMAIL',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'help@mailboxplusohio.com',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'STRIPE_SECRET_KEY',
    scope: 'server',
    clientSafe: false,
    required: true,
    fallback: 'fails closed with HTTP 500',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'SITE_URL',
    scope: 'server',
    clientSafe: false,
    required: false,
    fallback: 'https://mailboxplusohio.com',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),

  // 3. Netlify Platform Runtime / Build Variables
  Object.freeze({
    name: 'CONTEXT',
    scope: 'netlify-platform',
    clientSafe: false,
    required: false,
    fallback: 'unknown',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'DEPLOY_PRIME_URL',
    scope: 'netlify-platform',
    clientSafe: false,
    required: false,
    fallback: 'URL, then https://mailboxplusohio.com',
    inEnvExample: false,
    inEnvironmentDoc: true,
    inSecurityDoc: false,
  }),
  Object.freeze({
    name: 'URL',
    scope: 'netlify-platform',
    clientSafe: false,
    required: false,
    fallback: 'https://mailboxplusohio.com',
    inEnvExample: false,
    inEnvironmentDoc: true,
    inSecurityDoc: false,
  }),
  Object.freeze({
    name: 'NETLIFY_DEV',
    scope: 'netlify-platform',
    clientSafe: false,
    required: false,
    fallback: 'false (unset)',
    inEnvExample: false,
    inEnvironmentDoc: true,
    inSecurityDoc: false,
  }),

  // 4. Tooling, Knowledge Base & Pre-Flight Verification Scripts
  Object.freeze({
    name: 'GEMINI_API_KEY',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '(none)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'GEMINI_TIMEOUT_SECONDS',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '90',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'OPENROUTER_API_KEY',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '(none)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'MODEL_API_KEY',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '(none)',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'AUDIT_BASE_URL',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: 'http://localhost:4173',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'BASE_URL',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: 'http://localhost:4173',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'DIST_DIR',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: 'dist',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'R2_PUBLIC_BASE',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: 'https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'ARTICLE_DRAFTS_DIR',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '.factchecks',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
  Object.freeze({
    name: 'HEADING_OVERLAP_MAX',
    scope: 'tooling',
    clientSafe: false,
    required: false,
    fallback: '0.6',
    inEnvExample: true,
    inEnvironmentDoc: true,
    inSecurityDoc: true,
  }),
]);

/**
 * Known Node, Vite, Vitest, GitHub Actions, and internal CI/verification harness
 * environment variables excluded from the undocumented source-read scan.
 */
export const IGNORED_SOURCE_ENV_VARS: ReadonlySet<string> = new Set([
  // Standard Node / Vite / Vitest / CI runtime flags
  'NODE_ENV',
  'VITEST',
  'DEV',
  'PROD',
  'SSR',
  'MODE',
  'CI',
  // GitHub Actions runtime variables
  'GITHUB_ACTIONS',
  'GITHUB_BASE_REF',
  'GITHUB_BASE_SHA',
  'GITHUB_EVENT_PATH',
  'GITHUB_REPOSITORY',
  // Internal CI & verification script harness controls
  'AUDIT_ALLOW',
  'AUDIT_MOCK_RAW',
  'AUDIT_OUTPUT_DIR',
  'AUTHORIZED_AUTHORS',
  'LOOP_LEDGER_ALLOW',
  'PR_AUTHOR',
  'PR_BODY_FILE',
  'PR_FILES_FILE',
  'PR_FILE_STATUS_FILE',
  'REPO_OWNER',
  'REVIEW_SCORE_LOG',
  'SKIP_GITLEAKS',
]);

export function getManifestByName(): Map<string, EnvVarSpec> {
  return new Map(ENV_MANIFEST.map((entry) => [entry.name, entry]));
}

export function getClientSafeViteVars(): Set<string> {
  return new Set(
    ENV_MANIFEST.filter((entry) => entry.clientSafe && entry.name.startsWith('VITE_')).map(
      (entry) => entry.name
    )
  );
}

export function getExpectedEnvExampleKeys(): string[] {
  return ENV_MANIFEST.filter((entry) => entry.inEnvExample).map((entry) => entry.name);
}

export function getExpectedEnvironmentDocKeys(): string[] {
  return ENV_MANIFEST.filter((entry) => entry.inEnvironmentDoc).map((entry) => entry.name);
}

export function getExpectedSecurityDocKeys(): string[] {
  return ENV_MANIFEST.filter((entry) => entry.inSecurityDoc).map((entry) => entry.name);
}

export function extractEnvKeys(content: string): Set<string> {
  const keys = new Set<string>();
  const re = /^(?:#\s*)?([A-Za-z_][A-Za-z0-9_]*)=/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    keys.add(match[1]);
  }
  return keys;
}

/**
 * Validates that no non-client-safe server secrets are placed under the Vite client
 * section of `.env.example`.
 */
export function checkEnvExampleSectionPlacement(content: string): {
  pass: boolean;
  misplaced: string[];
} {
  const manifestByName = getManifestByName();
  const lines = content.split(/\r?\n/);
  let inClientSection = false;
  const misplaced: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^#\s*\d+\.\s+/.test(trimmed)) {
      inClientSection =
        /client|vite/i.test(trimmed) && !/serverless|function|tooling/i.test(trimmed);
      continue;
    }

    if (!inClientSection) continue;

    const match = trimmed.match(/^(?:#\s*)?([A-Za-z_][A-Za-z0-9_]*)=/);
    if (!match) continue;

    const key = match[1];
    const spec = manifestByName.get(key);
    if (!spec || !spec.clientSafe) {
      misplaced.push(key);
    }
  }

  return {
    pass: misplaced.length === 0,
    misplaced,
  };
}

/**
 * Extracts backticked UPPER_SNAKE_CASE variable names from the first column of
 * markdown tables in `docs/ENVIRONMENT.md`.
 */
export function extractEnvironmentDocTableKeys(markdown: string): Set<string> {
  const keys = new Set<string>();
  const re = /^\|\s*`([A-Z][A-Z0-9_]+)`\s*\|/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown)) !== null) {
    keys.add(match[1]);
  }
  return keys;
}

/**
 * Extracts backticked UPPER_SNAKE_CASE variable names from Section 4 (Secret Rotation Guide)
 * of `docs/SECURITY.md`.
 */
export function extractSecurityDocTableKeys(markdown: string): Set<string> {
  const sectionMatch = markdown.match(/##\s+4\.\s+Secret Rotation Guide[\s\S]*?(?=\n##\s+5\.|$)/);
  const scope = sectionMatch ? sectionMatch[0] : markdown;
  const keys = new Set<string>();
  const re = /^\|\s*`([A-Z][A-Z0-9_]+)`\s*\|/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(scope)) !== null) {
    keys.add(match[1]);
  }
  return keys;
}

function stripComments(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutBlocks
    .split('\n')
    .map((line) => {
      const trimmed = line.trimStart();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) {
        return '';
      }
      return line;
    })
    .join('\n');
}

const SOURCE_SCAN_DIRS = ['astro/src', 'netlify/functions', 'scripts'];
const SOURCE_SCAN_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.astro'];
const SOURCE_ENV_DOT_RE = /(?:process\.env|import\.meta\.env)(?:\?\.)?\.([A-Z][A-Z0-9_]*)\b/g;
const SOURCE_ENV_BRACKET_RE =
  /(?:process\.env|import\.meta\.env)(?:\?\.)?\[['"]([A-Z][A-Z0-9_]*)['"]\]/g;

/**
 * Scans `astro/src/`, `netlify/functions/`, and `scripts/` (excluding tests) for static
 * `process.env` and `import.meta.env` key reads and returns a map of key -> relative file paths.
 */
export function scanSourceEnvReads(rootDir: string): Map<string, string[]> {
  const reads = new Map<string, Set<string>>();

  for (const relDir of SOURCE_SCAN_DIRS) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) continue;

    const files = walkFiles(absDir, {
      extensions: SOURCE_SCAN_EXTENSIONS,
      ignoreDirs: ['node_modules', '.git', 'dist', 'coverage', '__tests__'],
      filter: (_filePath, entryName) => !/\.(?:test|spec)\.[^.]+$/i.test(entryName),
    });

    for (const filePath of files) {
      const content = stripComments(fs.readFileSync(filePath, 'utf8'));
      const relFile = path.relative(rootDir, filePath).split(path.sep).join('/');

      for (const re of [SOURCE_ENV_DOT_RE, SOURCE_ENV_BRACKET_RE]) {
        re.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = re.exec(content)) !== null) {
          const key = match[1];
          if (!reads.has(key)) {
            reads.set(key, new Set());
          }
          reads.get(key)!.add(relFile);
        }
      }
    }
  }

  return new Map([...reads.entries()].map(([k, files]) => [k, [...files].sort()]));
}

/**
 * Returns any `process.env` / `import.meta.env` keys read in source code that are
 * neither declared in `ENV_MANIFEST` nor listed in `IGNORED_SOURCE_ENV_VARS`.
 */
export function findUndocumentedSourceEnvReads(rootDir: string): Array<{
  key: string;
  files: string[];
}> {
  const manifestByName = getManifestByName();
  const reads = scanSourceEnvReads(rootDir);
  const undocumented: Array<{ key: string; files: string[] }> = [];

  for (const [key, files] of [...reads.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (!manifestByName.has(key) && !IGNORED_SOURCE_ENV_VARS.has(key)) {
      undocumented.push({ key, files });
    }
  }

  return undocumented;
}
