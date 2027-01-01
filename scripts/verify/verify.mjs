#!/usr/bin/env node
/**
 * mailboxplus-verify — deterministic pre-flight verification CLI for
 * mailboxplusohio.com content (articles + service pages).
 *
 * Design (lauren/pstack pattern): one agent-friendly entry point, JSON output,
 * exit 0/1, rules compiled in — the agent runs one command instead of
 * improvising the checklist skill step-by-step.
 *
 * Commands:
 *   doctor                       environment sanity (repo root, deps, main branch hygiene)
 *   changed [--strict]           differential verification for newly added or modified articles (default)
 *   article <path.md>            full article pre-flight (frontmatter, links, images, gates)
 *   article <path.md> --strict   gates hard on all standard rules (incl. image:exists, gates:factcheck)
 *   --offline                    skip network checks (image:exists)
 *   articles [--strict]          run verification across all articles in content/articles/
 *   docs                         validate markdown links/paths across repository docs and docs/SECURITY.md
 *   doc <path...>                validate one or more specific markdown documentation files
 *   build                        runs npm run build, reports page-count delta
 *   sitemap <path-or-slug>       confirms URL is in dist/sitemap-0.xml
 *   review <path.md>             grades draft against 5-point DR adversarial rubric (hard floor 70/100; 82+ passes clean, band rules in article-writer SOUL.md)
 *   headings [--json]            heading-variation report across the whole corpus
 *   seo-gates                    runs all CI SEO gate scripts
 *   help                         this text
 *
 * Exit codes: 0 = all checks passed, 1 = one or more failures, 2 = usage error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveDistDir } from '../lib/dist-path.mjs';
import {
  initRouteRegistry as initRouteRegistryUtil,
  walkDir,
  normalizeRoute,
  isKnownRoute as isKnownRouteUtil,
  extractInternalHrefs,
} from '../lib/article-utils.ts';
import { walkFiles } from '../lib/fs-traversal.ts';
import { validateArticleFrontmatter } from '../lib/article-schema.ts';
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import {
  checkEnvExampleSectionPlacement,
  extractEnvKeys,
  extractEnvironmentDocTableKeys,
  extractSecurityDocTableKeys,
  findUndocumentedSourceEnvReads,
  getExpectedEnvExampleKeys,
  getExpectedEnvironmentDocKeys,
  getExpectedSecurityDocKeys,
  getManifestByName,
} from '../lib/env-manifest.ts';
import { validateMarkdownContent } from './check-doc-links.mjs';
import { makeClaimsGate } from './claims-gate.js';
import { makeSourceConstraintGate } from './source-constraint-gate.mjs';
import { resolveFactcheckPath } from './lib/artifact-paths.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const PAGES_DIR = path.resolve(ROOT, 'astro', 'src', 'pages');
const CONTENT_DIR = path.resolve(ROOT, 'content', 'articles');
const R2_PUBLIC_BASE =
  process.env.R2_PUBLIC_BASE || 'https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev';
// Canonical receipt store is .factchecks/ everywhere (local AND CI) — one path, no env drift.
// ARTICLE_DRAFTS_DIR remains as an escape hatch only; CI no longer sets it (see ci.yml history / PR 710 follow-up).
const DRAFTS_DIR = process.env.ARTICLE_DRAFTS_DIR || path.resolve(ROOT, '.factchecks');
const { values: verifyGlobalFlags } = parseScriptArgs({
  options: {
    offline: { type: 'boolean', default: false },
  },
  strict: false,
});
const SKIP_NETWORK = verifyGlobalFlags.offline;
const { runClaimsGate } = makeClaimsGate(fs, path);
const { runSourceConstraintGate } = makeSourceConstraintGate(fs, path);

// HEAD a URL with curl (no fetch dependency, hard timeout). Returns status code string or 'ERR'.
// HEADSTATUS_METHOD_FALLBACK(b528e6b39f45): an origin answering HEAD with 405/501/400 is
// refusing the METHOD, not the resource -- Amazon product pages return 405 to HEAD and 200 to
// GET. A method refusal must never be scored "unreachable source": re-probe with a 1-byte
// ranged GET (the cheapest request that still proves the URL resolves) and report its code.
const HEAD_INCONCLUSIVE = new Set(['400', '405', '501', 'ERR', '', '000']);

// HEADSTATUS_TIMEOUT_RETRY(61a2f4bc): Akamai-fronted origins (fedex.com) routinely sit at
// 9-16s TTFB for scripted probes and intermittently exceed any fixed ceiling -- a curl
// timeout is a TRANSIENT network condition, not evidence a source URL is dead. One failed
// probe must not fail the whole claims gate (it killed cron runs on 2026-12-23 and
// 2027-01-01 on live 200-OK fedex.com URLs). Ceiling is 20s; an inconclusive ranged GET
// gets exactly one retry.
function headStatus(url) {
  const probe = (args) => {
    try {
      return execFileSync(
        'curl',
        [...args, '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '20', url],
        { cwd: ROOT }
      )
        .toString()
        .trim();
    } catch {
      return 'ERR';
    }
  };
  const head = probe(['-sI']);
  if (!HEAD_INCONCLUSIVE.has(head)) return head;
  const ranged = probe(['-s', '-r', '0-0']);
  if (!HEAD_INCONCLUSIVE.has(ranged)) return ranged;
  return probe(['-s', '-r', '0-0']);
}

let gray;
try {
  gray = (await import('gray-matter')).default;
} catch {
  gray = null;
}

let parseValidDate, toISODateString;
try {
  const dateUtils = await import('../../astro/src/utils/dateUtils.ts');
  parseValidDate = dateUtils.parseValidDate;
  toISODateString = dateUtils.toISODateString;
} catch {
  parseValidDate = (input) => {
    if (!input) return null;
    const d = new Date(input);
    return isNaN(d.getTime()) ? null : d;
  };
  toISODateString = (input, fallback = 'unknown', format = 'date') => {
    const d = parseValidDate(input);
    if (!d) return fallback;
    const iso = d.toISOString();
    return format === 'date' ? iso.slice(0, 10) : iso;
  };
}
let currentFile = null;
const results = [];
function check(name, pass, detail, fix, file = currentFile) {
  results.push({ name, pass: !!pass, detail, fix, file });
}

// ---------- Route Registry & Cache ----------
let routeRegistry = null;
function initRouteRegistry() {
  if (!routeRegistry) {
    routeRegistry = initRouteRegistryUtil(PAGES_DIR, CONTENT_DIR);
  }
  return routeRegistry;
}

function isKnownRoute(target) {
  return isKnownRouteUtil(target, initRouteRegistry());
}

// ---------- heading diversity ----------
// Legacy articles shared the same 8 literal H2 strings (58% of all H2s across 179 files),
// which reads as machine output and wastes topical-relevance surface area. Structure is
// frozen; surface text must vary. This gate measures heading-set overlap between articles.
const HEADING_OVERLAP_MAX = Number(process.env.HEADING_OVERLAP_MAX || 0.6);

// Retired fixed headings from the legacy template. Used only to classify the legacy cohort.
const RETIRED_TEMPLATE = [
  'bring it in',
  'what it actually feels like',
  'why it should not be this way',
  'what we see every day',
  'how it works',
  'what you lose by not acting',
  'your afternoon after the change',
  'the scene that starts everything',
  'the direct opening that names the problem',
];

const normHeading = (h) =>
  h
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .trim();

function extractH2s(content) {
  const out = [];
  const re = /^##\s+(.+)$/gm;
  let m;
  while ((m = re.exec(content))) out.push(m[1].trim());
  return out;
}

let headingCorpus = null; // [{ rel, set:Set<string>, legacy:boolean }]
let newArticleCache = null; // Set<relPath> of articles added/changed vs origin/main

function initHeadingCorpus() {
  if (headingCorpus) return headingCorpus;
  headingCorpus = [];
  if (!gray || !fs.existsSync(CONTENT_DIR)) return headingCorpus;
  walkDir(CONTENT_DIR, (filePath) => {
    if (path.extname(filePath) !== '.md') return;
    if (path.basename(filePath).toLowerCase() === 'readme.md') return;
    try {
      const { content } = gray(fs.readFileSync(filePath, 'utf8'));
      const hs = extractH2s(content).map(normHeading);
      if (!hs.length) return;
      const set = new Set(hs);
      const retired = hs.filter((h) => RETIRED_TEMPLATE.includes(h)).length;
      headingCorpus.push({
        rel: path.relative(ROOT, filePath),
        set,
        // Legacy cohort = boilerplate articles. Excluded from the gate so the backlog
        // doesn't drown real signal; the gate self-tightens as varied articles accumulate.
        legacy: retired / hs.length >= 0.6,
      });
    } catch (_e) {
      // Ignore unparseable article frontmatter or structure
    }
  });
  return headingCorpus;
}

// "New" = added or modified relative to origin/main (working tree, index, or commits).
// The gate only hard-fails on new articles, so running `articles --strict` over the
// existing corpus stays green while every new PR is held to the standard.
function initNewArticles() {
  if (newArticleCache) return newArticleCache;
  newArticleCache = new Set();
  let base = '';
  const baseRef = process.env.GITHUB_BASE_REF || 'main';

  try {
    base = execFileSync('git', ['merge-base', 'HEAD', `origin/${baseRef}`], {
      cwd: ROOT,
      stdio: 'pipe',
    })
      .toString()
      .trim();
  } catch {
    try {
      base = execFileSync('git', ['merge-base', 'HEAD', baseRef], { cwd: ROOT, stdio: 'pipe' })
        .toString()
        .trim();
    } catch {
      if (
        process.env.GITHUB_BASE_SHA &&
        /^[0-9a-f]{7,40}$/i.test(process.env.GITHUB_BASE_SHA.trim())
      ) {
        base = process.env.GITHUB_BASE_SHA.trim();
      } else if (process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH)) {
        try {
          const eventPayload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
          if (
            eventPayload.pull_request?.base?.sha &&
            /^[0-9a-f]{7,40}$/i.test(eventPayload.pull_request.base.sha)
          ) {
            base = eventPayload.pull_request.base.sha.trim();
          }
        } catch (_e) {
          // Ignore invalid JSON or missing event payload
        }
      }
    }
  }

  if (!base || !/^[0-9a-f]{7,40}$/i.test(base)) {
    throw new Error(
      `Failed to determine git merge-base against target branch '${baseRef}'. ` +
        `Ensure target branch ref 'origin/${baseRef}' or '${baseRef}' is fetched.`
    );
  }

  const committed = execFileSync('git', ['diff', '--name-only', base, 'HEAD'], {
    cwd: ROOT,
    stdio: 'pipe',
  }).toString();
  for (const line of committed.split('\n')) {
    const rel = line.trim();
    if (rel) newArticleCache.add(rel);
  }

  const status = execFileSync('git', ['status', '--porcelain'], {
    cwd: ROOT,
    stdio: 'pipe',
  }).toString();
  for (const line of status.split('\n')) {
    if (!line.trim()) continue;
    const rel = line
      .slice(3)
      .trim()
      .replace(/^.*-> /, '');
    if (rel) newArticleCache.add(rel);
  }

  return newArticleCache;
}

function loadStorePhotoManifest() {
  const manifestPath = path.join(ROOT, 'content', 'store-photos.json');
  if (!fs.existsSync(manifestPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : parsed.photos || [];
  } catch {
    return [];
  }
}

function normalizeStorePhotoKey(ref) {
  let key = String(ref || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/^pub-[a-z0-9]+\.r2\.dev\//, '')
    .replace(/^\/+/, '');
  if (key.startsWith('store-library/')) {
    key = 'articles/' + key;
  }
  return key;
}

function getChangedArticleFiles() {
  const allChanged = initNewArticles();
  const changedArticles = [];
  for (const rel of allChanged) {
    const abs = path.isAbsolute(rel) ? rel : path.join(ROOT, rel);
    const relPath = path.relative(ROOT, abs);
    if (!fs.existsSync(abs)) continue;
    if (!relPath.startsWith('content/articles/') || !relPath.endsWith('.md')) continue;
    if (path.basename(relPath).toLowerCase() === 'readme.md') continue;
    changedArticles.push(relPath);
  }
  return changedArticles;
}

function cmdChanged(isStrict = false) {
  initRouteRegistry();
  const changedFiles = getChangedArticleFiles();
  if (changedFiles.length === 0) {
    console.log('ℹ️ No changed or newly added article files detected.');
    check('changed:articles', true, '0 changed articles found');
    return;
  }

  console.log(
    `🔍 Verifying ${changedFiles.length} changed article(s) (${isStrict ? 'STRICT' : 'STANDARD'} mode)...\n`
  );

  for (const rel of changedFiles) {
    const abs = path.join(ROOT, rel);
    cmdArticle(abs, isStrict);
  }
}

function headingOverlap(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const h of a) if (b.has(h)) inter++;
  return inter / Math.min(a.size, b.size);
}

function cmdHeadings() {
  const corpus = initHeadingCorpus();
  if (!corpus.length) {
    check('headings:corpus', false, 'no articles found', 'run from the repo root');
    return;
  }
  const counter = new Map();
  for (const { set } of corpus) for (const h of set) counter.set(h, (counter.get(h) || 0) + 1);

  const totalH2 = [...counter.values()].reduce((a, b) => a + b, 0);
  const retiredHits = RETIRED_TEMPLATE.reduce((a, h) => a + (counter.get(h) || 0), 0);
  const legacyCount = corpus.filter((c) => c.legacy).length;

  check(
    'headings:corpus',
    true,
    `${corpus.length} articles, ${totalH2} H2s; ${retiredHits} (${Math.round((retiredHits / totalH2) * 100)}%) still on a retired template string`
  );
  check(
    'headings:legacy-cohort',
    true,
    `${legacyCount}/${corpus.length} articles are ≥60% boilerplate headings (backlog)`
  );

  const top = [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log('Most-reused H2s:');
  for (const [h, c] of top) console.log(`  ${String(c).padStart(4)}  ${h}`);
}

const EXPECTED_ENV_MANIFEST = getExpectedEnvExampleKeys();

function cmdDoctor() {
  check(
    'repo-root',
    fs.existsSync(path.join(ROOT, 'astro', 'package.json')),
    `resolved ${ROOT}`,
    'run from scripts/verify/ inside the repo; never from ~/Projects clone (stale)'
  );
  check(
    'node-modules',
    fs.existsSync(path.join(ROOT, 'node_modules')),
    'node_modules present',
    'npm ci'
  );

  try {
    const nodeCmd = process.platform === 'win32' ? 'node.exe' : 'node';
    execFileSync(nodeCmd, ['scripts/verify/audit-functions-gate.mjs'], {
      cwd: ROOT,
      stdio: 'pipe',
    });
    check('audit:functions', true, 'netlify/functions dependency security audit clean');
  } catch {
    check(
      'audit:functions',
      false,
      'unhandled high-severity dependency advisory in netlify/functions',
      'run npm audit in netlify/functions or update AUDIT_ALLOW'
    );
  }
  check(
    'gray-matter',
    !!gray,
    gray ? 'gray-matter available' : 'gray-matter missing',
    'npm install gray-matter --save-dev'
  );

  let gitleaksInstalled = false;
  let gitleaksVersion = '';
  try {
    gitleaksVersion = execFileSync('gitleaks', ['version'], { cwd: ROOT, stdio: 'pipe' })
      .toString()
      .trim();
    gitleaksInstalled = true;
  } catch {
    gitleaksInstalled = false;
  }

  if (process.env.SKIP_GITLEAKS === '1') {
    check(
      'gitleaks',
      true,
      gitleaksInstalled
        ? `gitleaks present (${gitleaksVersion}); check bypassed via SKIP_GITLEAKS=1`
        : 'gitleaks check bypassed via SKIP_GITLEAKS=1',
      'unset SKIP_GITLEAKS to enforce local secret scanning'
    );
  } else {
    check(
      'gitleaks',
      gitleaksInstalled,
      gitleaksInstalled
        ? `gitleaks executable found on PATH (${gitleaksVersion})`
        : 'gitleaks binary missing from PATH',
      'install gitleaks (https://github.com/gitleaks/gitleaks) or set SKIP_GITLEAKS=1 to bypass local pre-commit check'
    );
  }

  let branch = '',
    ahead = 0;
  try {
    branch = execFileSync('git', ['branch', '--show-current'], { cwd: ROOT }).toString().trim();
    ahead = parseInt(
      execFileSync('git', ['rev-list', '--count', 'origin/main..HEAD'], { cwd: ROOT })
        .toString()
        .trim() || '0',
      10
    );
    check(
      'branch-hygiene',
      branch !== 'main' || ahead === 0,
      `branch=${branch} ahead=${ahead}`,
      'work on a feature branch; never commit directly to main'
    );
  } catch (e) {
    check(
      'branch-hygiene',
      false,
      'git check failed: ' + e.message.slice(0, 80),
      'run inside the repo clone'
    );
  }

  // Git hooks integrity check
  try {
    let hooksPath = '';
    try {
      hooksPath = execFileSync('git', ['config', '--get', 'core.hooksPath'], {
        cwd: ROOT,
        stdio: 'pipe',
      })
        .toString()
        .trim();
    } catch {
      hooksPath = '';
    }

    const normHooksPath = hooksPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
    const validHooksPath = normHooksPath === '.husky' || normHooksPath === '.husky/_';

    const requiredHooks = ['.husky/pre-commit', '.husky/pre-push'];
    const missingHooks = [];
    const nonExecutableHooks = [];

    for (const hookRel of requiredHooks) {
      const hookAbs = path.join(ROOT, hookRel);
      if (!fs.existsSync(hookAbs)) {
        missingHooks.push(hookRel);
      } else if (process.platform !== 'win32') {
        try {
          fs.accessSync(hookAbs, fs.constants.X_OK);
        } catch {
          nonExecutableHooks.push(hookRel);
        }
      }
    }

    let pass = true;
    const details = [];

    if (!validHooksPath) {
      pass = false;
      details.push(
        `core.hooksPath not configured to .husky or .husky/_ (got: ${hooksPath ? `'${hooksPath}'` : 'unset'})`
      );
    }
    if (missingHooks.length > 0) {
      pass = false;
      details.push(`missing hook script(s): ${missingHooks.join(', ')}`);
    }
    if (nonExecutableHooks.length > 0) {
      pass = false;
      details.push(`non-executable hook script(s): ${nonExecutableHooks.join(', ')}`);
    }

    if (pass) {
      check(
        'git-hooks',
        true,
        `git core.hooksPath configured (${hooksPath}) and hooks present (.husky/pre-commit, .husky/pre-push)`
      );
    } else {
      const fixes = [];
      if (!validHooksPath || missingHooks.length > 0) {
        fixes.push('npm run prepare (or npx husky)');
      }
      if (nonExecutableHooks.length > 0) {
        fixes.push(`chmod +x ${nonExecutableHooks.join(' ')}`);
      }
      check('git-hooks', false, details.join('; '), fixes.join('; '));
    }
  } catch (e) {
    check(
      'git-hooks',
      false,
      'git hooks check failed: ' + e.message.slice(0, 80),
      'run inside the repo clone and run npm run prepare'
    );
  }

  check(
    'scripts-present',
    ['validate-articles.ts', 'seo'].every((p) => fs.existsSync(path.join(ROOT, 'scripts', p))),
    'scripts/seo + validate-articles.ts present',
    'git checkout main && git pull'
  );

  // CSP header alignment with R2_PUBLIC_BASE
  const netlifyTomlPath = path.join(ROOT, 'netlify.toml');
  if (fs.existsSync(netlifyTomlPath)) {
    const netlifyToml = fs.readFileSync(netlifyTomlPath, 'utf8');
    const imgSrcMatch = netlifyToml.match(/img-src\s+([^;]+);/);
    if (imgSrcMatch) {
      const imgSrc = imgSrcMatch[1];
      const imgSrcTokens = new Set(imgSrc.trim().split(/\s+/));
      const activeDomain = R2_PUBLIC_BASE;
      const obsoleteDomain = 'https://pub-4515923f088c4228b1756250c1b20c6f.r2.dev';
      const hasActive = imgSrcTokens.has(activeDomain);
      const hasWildcard = imgSrcTokens.has('https://*.r2.dev');
      const hasObsolete = imgSrcTokens.has(obsoleteDomain);

      const pass = hasActive && !hasWildcard && !hasObsolete;
      let detail = `img-src aligned with ${activeDomain}`;
      if (!hasActive) detail = `img-src missing active R2 base domain '${activeDomain}'`;
      else if (hasWildcard) detail = 'img-src contains generic wildcard origin https://*.r2.dev';
      else if (hasObsolete)
        detail = 'img-src contains obsolete R2 bucket domain pub-4515923f088c4228b1756250c1b20c6f';

      check(
        'csp:r2-domain',
        pass,
        detail,
        'update netlify.toml Content-Security-Policy img-src directive to whitelist active R2 domain and remove obsolete/wildcard domains'
      );
    } else {
      check(
        'csp:r2-domain',
        false,
        'img-src directive not found in netlify.toml',
        'check netlify.toml CSP configuration'
      );
    }

    const scriptSrcMatch = netlifyToml.match(/script-src\s+([^;]+);/);
    if (scriptSrcMatch) {
      const scriptSrc = scriptSrcMatch[1];
      const scriptSrcTokens = new Set(scriptSrc.trim().split(/\s+/));
      const requiredOrigins = [
        "'self'",
        'https://www.googletagmanager.com',
        'https://connect.facebook.net',
        'https://www.google.com',
        'https://www.gstatic.com',
        'https://news.google.com',
      ];
      const obsoleteOrigins = ['identity.netlify.com', 'ssl.gstatic.com', 'www.googleapis.com'];

      const tokenMatchesDomain = (token, domain) => {
        const clean = token
          .replace(/^'|'$/g, '')
          .replace(/^https?:\/\//, '')
          .split('/')[0]
          .split(':')[0];
        return clean === domain || clean.endsWith('.' + domain);
      };

      const missingRequired = requiredOrigins.filter((o) => !scriptSrcTokens.has(o));
      const foundObsolete = obsoleteOrigins.filter((obs) =>
        Array.from(scriptSrcTokens).some((t) => tokenMatchesDomain(t, obs))
      );

      const pass = missingRequired.length === 0 && foundObsolete.length === 0;
      let detail = 'script-src aligned with required active origins and free of obsolete domains';
      if (missingRequired.length > 0) {
        detail = `script-src missing required origin(s): ${missingRequired.join(', ')}`;
      } else if (foundObsolete.length > 0) {
        detail = `script-src contains obsolete origin(s): ${foundObsolete.join(', ')}`;
      }

      check(
        'csp:script-src',
        pass,
        detail,
        'update netlify.toml Content-Security-Policy script-src directive to whitelist active origins and remove obsolete domains (identity.netlify.com, ssl.gstatic.com, www.googleapis.com)'
      );
    } else {
      check(
        'csp:script-src',
        false,
        'script-src directive not found in netlify.toml',
        'check netlify.toml CSP configuration'
      );
    }
  } else {
    check(
      'csp:r2-domain',
      false,
      'netlify.toml not found',
      'ensure netlify.toml exists in repository root'
    );
  }

  // Environment completeness, section placement, docs parity, and source scan checks
  const envExamplePath = path.join(ROOT, '.env.example');
  const envPath = path.join(ROOT, '.env');
  const envDocPath = path.join(ROOT, 'docs', 'ENVIRONMENT.md');
  const securityDocPath = path.join(ROOT, 'docs', 'SECURITY.md');
  const expectedEnvSet = new Set(EXPECTED_ENV_MANIFEST);

  if (!fs.existsSync(envExamplePath)) {
    check(
      'env:completeness',
      false,
      '.env.example missing from repository root',
      'create .env.example with expected environment variable manifest'
    );
    check(
      'env:section-placement',
      false,
      '.env.example missing from repository root',
      'create .env.example with expected environment variable manifest'
    );
  } else {
    const exampleContent = fs.readFileSync(envExamplePath, 'utf8');
    const exampleKeys = extractEnvKeys(exampleContent);
    const missingInExample = EXPECTED_ENV_MANIFEST.filter((k) => !exampleKeys.has(k));
    const unexpectedInExample = [...exampleKeys].filter((k) => !expectedEnvSet.has(k));

    if (missingInExample.length > 0 || unexpectedInExample.length > 0) {
      const parts = [];
      if (missingInExample.length > 0) {
        parts.push(
          `.env.example missing ${missingInExample.length} key(s): ${missingInExample.join(', ')}`
        );
      }
      if (unexpectedInExample.length > 0) {
        parts.push(
          `.env.example has ${unexpectedInExample.length} unmanifested key(s): ${unexpectedInExample.join(', ')}`
        );
      }
      check(
        'env:completeness',
        false,
        parts.join('; '),
        'sync .env.example with scripts/lib/env-manifest.ts'
      );
    } else if (fs.existsSync(envPath)) {
      const dotEnvContent = fs.readFileSync(envPath, 'utf8');
      const dotEnvKeys = extractEnvKeys(dotEnvContent);
      const missingInDotEnv = EXPECTED_ENV_MANIFEST.filter((k) => !dotEnvKeys.has(k));

      if (missingInDotEnv.length > 0) {
        check(
          'env:completeness',
          false,
          `.env missing ${missingInDotEnv.length} key(s): ${missingInDotEnv.join(', ')}`,
          'copy missing variable definitions from .env.example to .env'
        );
      } else {
        check(
          'env:completeness',
          true,
          `.env and .env.example verified complete (${EXPECTED_ENV_MANIFEST.length} keys mapped)`
        );
      }
    } else {
      check(
        'env:completeness',
        true,
        `.env.example verified complete (${EXPECTED_ENV_MANIFEST.length} keys mapped); .env absent (copy .env.example to .env for local development)`
      );
    }

    const placement = checkEnvExampleSectionPlacement(exampleContent);
    check(
      'env:section-placement',
      placement.pass,
      placement.pass
        ? '.env.example Vite client section contains only client-safe variables'
        : `non-client-safe variable(s) placed under Vite client section of .env.example: ${placement.misplaced.join(', ')}`,
      'move server-only secrets out of Section 1 (Client Build & Frontend Assets) into Section 2 (Netlify Serverless Functions & Backend API)'
    );
  }

  // Docs parity check (docs/ENVIRONMENT.md and docs/SECURITY.md vs canonical manifest)
  const manifestByName = getManifestByName();
  const expectedEnvDocKeys = getExpectedEnvironmentDocKeys();
  const expectedSecDocKeys = getExpectedSecurityDocKeys();
  const docsParityIssues = [];

  if (!fs.existsSync(envDocPath)) {
    docsParityIssues.push('docs/ENVIRONMENT.md missing');
  } else {
    const envDocContent = fs.readFileSync(envDocPath, 'utf8');
    const envDocKeys = extractEnvironmentDocTableKeys(envDocContent);
    const missingInEnvDoc = expectedEnvDocKeys.filter((k) => !envDocKeys.has(k));
    const staleInEnvDoc = [...envDocKeys].filter((k) => !manifestByName.has(k));

    if (missingInEnvDoc.length > 0) {
      docsParityIssues.push(`docs/ENVIRONMENT.md missing: ${missingInEnvDoc.join(', ')}`);
    }
    if (staleInEnvDoc.length > 0) {
      docsParityIssues.push(
        `docs/ENVIRONMENT.md has unmanifested key(s): ${staleInEnvDoc.join(', ')}`
      );
    }
  }

  if (!fs.existsSync(securityDocPath)) {
    docsParityIssues.push('docs/SECURITY.md missing');
  } else {
    const secDocContent = fs.readFileSync(securityDocPath, 'utf8');
    const secDocKeys = extractSecurityDocTableKeys(secDocContent);
    const missingInSecDoc = expectedSecDocKeys.filter((k) => !secDocKeys.has(k));
    const staleInSecDoc = [...secDocKeys].filter((k) => !manifestByName.has(k));

    if (missingInSecDoc.length > 0) {
      docsParityIssues.push(`docs/SECURITY.md missing: ${missingInSecDoc.join(', ')}`);
    }
    if (staleInSecDoc.length > 0) {
      docsParityIssues.push(
        `docs/SECURITY.md has unmanifested key(s): ${staleInSecDoc.join(', ')}`
      );
    }
  }

  check(
    'env:docs-parity',
    docsParityIssues.length === 0,
    docsParityIssues.length === 0
      ? `docs/ENVIRONMENT.md (${expectedEnvDocKeys.length} keys) and docs/SECURITY.md (${expectedSecDocKeys.length} keys) aligned with canonical manifest`
      : docsParityIssues.join('; '),
    'sync docs/ENVIRONMENT.md and docs/SECURITY.md with scripts/lib/env-manifest.ts'
  );

  // Source scan check for undocumented process.env / import.meta.env reads
  const undocumentedReads = findUndocumentedSourceEnvReads(ROOT);
  check(
    'env:source-scan',
    undocumentedReads.length === 0,
    undocumentedReads.length === 0
      ? 'all process.env and import.meta.env reads in astro/src/, netlify/functions/, and scripts/ are accounted for in canonical manifest'
      : `undocumented env read(s): ${undocumentedReads
          .map((item) => `${item.key} (${item.files.join(', ')})`)
          .join('; ')}`,
    'register new runtime variables in scripts/lib/env-manifest.ts (and update .env.example, docs/ENVIRONMENT.md, docs/SECURITY.md) or add CI/runtime flags to IGNORED_SOURCE_ENV_VARS'
  );
}

// ---------- article ----------
const REQUIRED_FRONTMATTER = [
  'title',
  'description',
  'slug',
  'category',
  'intentKey',
  'pubDate',
  'status',
  'image',
  'imageAlt',
  'keywords',
  'relatedServices',
  'author',
];
const BANNED_TERMS_RE = /\b(PostalMate|Stamps\.com|Endicia)\b/i;

// Ogilvy memo rule 4 (adopted 2026-09-24): abstraction jargon is a "hallmark of a
// pretentious ass" — plain words only. See the Ogilvy section of the article workflow.
const JARGON_RE =
  /\b(leverag(?:e|ing)|utiliz(?:e|ation|ing)|solutions?|seamless(?:ly)?|state-of-the-art|cutting-edge|next-generation|streamlin(?:e|ed|ing)|empower(?:ing|ment)?|robust(?:ness)?|ecosystem|synerg(?:y|ies|istic)|best-in-class|world-class|unparalleled|unrivaled|game-changer|holistic(?:ally)?|innovative|turnkey|mission-critical|enterprise-grade|optimiz(?:e|ation|ing)|facilitat(?:e|ion|ing)|commenc(?:e|ing)|reconceptualiz(?:e|ation)|demassification|attitudinally|judgmentally)\b/i;

function cmdArticle(arg, isStrict = false) {
  const abs = path.isAbsolute(arg) ? arg : path.join(ROOT, arg);
  const relPath = path.relative(ROOT, abs);
  const prevFile = currentFile;
  currentFile = relPath;
  try {
    if (!fs.existsSync(abs)) {
      check(
        'file-exists',
        false,
        `${arg} not found`,
        'pass a path relative to repo root, e.g. content/articles/pack-ship/foo.md'
      );
      return;
    }
    const raw = fs.readFileSync(abs, 'utf8');
    if (!gray) {
      check('parse', false, 'gray-matter unavailable', 'npm install gray-matter --save-dev');
      return;
    }
    const { data, content } = gray(raw);

    initRouteRegistry();

    // 1) Required frontmatter & Zod schema check
    if (validateArticleFrontmatter) {
      const zres = validateArticleFrontmatter(data, path.basename(abs));
      if (!zres.success) {
        for (const err of zres.errors) {
          check('frontmatter:schema', false, err, 'fix frontmatter schema error');
        }
      } else {
        check('frontmatter:schema', true, 'valid Zod frontmatter schema');
      }
    } else {
      check(
        'frontmatter:schema',
        false,
        'article-schema.ts could not be loaded (run verify via tsx for Zod schema checks)',
        'run verify via tsx or npm run verify'
      );
    }
    for (const f of REQUIRED_FRONTMATTER) {
      if (data[f] === undefined || data[f] === null || data[f] === '') {
        if (f === 'status') {
          check('frontmatter:status', true, 'absent (advisory — defaults to published)');
        } else {
          check(`frontmatter:${f}`, false, 'missing or empty', `add '${f}' to frontmatter`);
        }
      } else {
        check(`frontmatter:${f}`, true, 'present');
      }
    }

    // 2) Description length (150-160 target, hard fail outside 100-280)
    const desc = String(data.description || '');
    const dlen = desc.length;
    if (dlen < 100 || dlen > 280) {
      check(
        'meta:description-length',
        false,
        `${dlen} chars (target 150-160)`,
        'rewrite description'
      );
    } else {
      check('meta:description-length', true, `${dlen} chars`);
    }

    // 3) Title rules: No pipes (|), no brand suffixes (" | Mailbox Plus", " - Mailbox Plus")
    const title = String(data.title || '');
    const hasPipe = /\|/.test(title);
    const hasBrandSuffix = /\s*[|—-]\s*Mailbox Plus\s*$/i.test(title);
    if (hasPipe || hasBrandSuffix) {
      if (isStrict) {
        check(
          'meta:title-rule',
          false,
          `title contains pipe or brand suffix: "${title}"`,
          "remove pipes ('|') and brand suffixes; titles must read naturally without 'Mailbox Plus'"
        );
      } else {
        check(
          'meta:title-rule',
          true,
          `title has suffix/pipe (advisory in non-strict): "${title}"`
        );
      }
    } else {
      check('meta:title-rule', true, 'clean (no pipes or brand suffixes)');
    }

    // 4) Slug hygiene
    const slug = String(data.slug || '');
    check(
      'meta:slug-format',
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug),
      slug,
      'slug must be lowercase kebab-case'
    );

    // 4b) Quick Answer block (AI Overview / featured-snippet extraction)
    // Required for pillar/comparison/guide articles; optional (but validated) elsewhere.
    const articleType = typeof data.articleType === 'string' ? data.articleType : undefined;
    const quickAnswerRequired = ['pillar', 'comparison', 'guide'].includes(String(articleType));
    const quickAnswer = typeof data.quickAnswer === 'string' ? data.quickAnswer.trim() : '';
    const qaWords = quickAnswer ? quickAnswer.split(/\s+/).length : 0;
    const qaIsNew = initNewArticles().has(relPath);
    if (quickAnswerRequired && !quickAnswer) {
      if (isStrict && qaIsNew) {
        check(
          'content:quick-answer',
          false,
          "missing 'quickAnswer' frontmatter (required for pillar/comparison/guide articles)",
          "add a 40-80 word 'quickAnswer' that directly answers the intentKey query — see docs/ARTICLE-WORKFLOW.md"
        );
      } else {
        check('content:quick-answer', true, 'missing quickAnswer (advisory — legacy article)');
      }
    } else if (quickAnswer) {
      if (qaWords < 40 || qaWords > 80) {
        check(
          'content:quick-answer',
          false,
          `${qaWords} words (must be 40-80 — long enough to be a complete answer, short enough to lift verbatim)`,
          'rewrite the quickAnswer to a 40-80 word self-contained answer'
        );
      } else if (!/\d|[$]/.test(quickAnswer)) {
        check(
          'content:quick-answer',
          false,
          'no concrete number, price, or figure — vague answers are not extractable',
          'include at least one specific number, price, or measurable fact'
        );
      } else {
        check('content:quick-answer', true, `${qaWords} words, concrete`);
      }
      // Trailing-slash hygiene inside the quickAnswer
      for (const href of extractInternalHrefs(quickAnswer)) {
        if (!href.endsWith('/')) {
          check(
            'content:quick-answer',
            false,
            `internal link '${href}' in quickAnswer missing trailing slash`,
            'add trailing slash: ' + href + '/'
          );
        }
      }
    } else {
      check('content:quick-answer', true, 'not applicable (batch article, no quickAnswer)');
    }

    // 4c) FAQ block (FAQPage rich results / People-Also-Ask coverage)
    // Required: >= 4 Q&As on new/changed articles under --strict; validated for all.
    const faqsArr = Array.isArray(data.faqs) ? data.faqs : [];
    const faqIsNew = initNewArticles().has(relPath);
    if (faqsArr.length >= 4) {
      let faqBad = '';
      for (const f of faqsArr) {
        const q = typeof f?.question === 'string' ? f.question.trim() : '';
        const a = typeof f?.answer === 'string' ? f.answer.trim() : '';
        if (!q || !a) {
          faqBad = 'a FAQ entry is missing question or answer text';
          break;
        }
        for (const href of extractInternalHrefs(a)) {
          if (!href.endsWith('/')) {
            faqBad = `internal link '${href}' in a FAQ answer missing trailing slash`;
          }
        }
        if (faqBad) break;
      }
      if (faqBad) {
        check(
          'content:faqs',
          false,
          faqBad,
          'give every FAQ a real question and a substantive answer'
        );
      } else {
        check('content:faqs', true, `${faqsArr.length} Q&As present`);
      }
    } else if (isStrict && faqIsNew) {
      check(
        'content:faqs',
        false,
        `only ${faqsArr.length} FAQ entries (need >= 4)`,
        "add a 'faqs:' frontmatter array with 4-6 genuine customer questions (PAA / voice-query coverage) — see docs/ARTICLE-WORKFLOW.md"
      );
    } else {
      check('content:faqs', true, `missing/faqs light (advisory — legacy article)`);
    }

    // 4d) Article-to-article linking (topic-cluster authority)
    const articleLinks = extractInternalHrefs(content).filter((h) =>
      /^\/articles\/[^/]+\/$/.test(h)
    );
    const linkIsNew = initNewArticles().has(relPath);
    if (articleLinks.length >= 2) {
      check('content:article-links', true, `${articleLinks.length} article-to-article links`);
    } else if (isStrict && linkIsNew) {
      check(
        'content:article-links',
        false,
        `only ${articleLinks.length} links to other articles (need >= 2)`,
        'link to at least 2 related /articles/{slug}/ pages (topic-cluster authority) with trailing slashes'
      );
    } else {
      check('content:article-links', true, 'advisory — legacy article');
    }

    // 4e) Reviewer attribution (editorial policy entity or named human reviewer)
    const authorStr = typeof data.author === 'string' ? data.author : '';
    const authIsNew = initNewArticles().has(relPath);
    if (
      /Frank Schwarz/i.test(authorStr) ||
      /frank schwarz/i.test(content.slice(0, 2000)) ||
      /Mailbox Plus Editorial Team\s*[—–-]\s*Verified Against Store Policy/i.test(authorStr)
    ) {
      check('content:reviewer-entity', true, 'editorial/owner attribution present');
    } else if (isStrict && authIsNew) {
      check(
        'content:reviewer-entity',
        false,
        'no editorial or owner attribution',
        "set author: 'Mailbox Plus Editorial Team — Verified Against Store Policy' (or 'Reviewed by Frank Schwarz, COO' for owner-reviewed pieces)"
      );
    } else {
      check('content:reviewer-entity', true, 'advisory — legacy article');
    }

    // 5) IntentKey uniqueness across corpus
    const ik = String(data.intentKey || '');
    if (ik) {
      const matchingFiles = (initRouteRegistry().intentKeyMap.get(ik) || []).filter(
        (p) => p !== relPath
      );
      if (matchingFiles.length > 0) {
        check(
          'meta:intentKey-unique',
          false,
          `duplicate intentKey '${ik}' (also in ${matchingFiles.join(', ')})`,
          'intentKey must be unique across all articles to prevent cannibalization'
        );
      } else {
        check('meta:intentKey-unique', true, `'${ik}' is unique`);
      }
    }

    // 6) pubDate parses + is not in the future
    const pd = parseValidDate(data.pubDate);
    if (!pd) {
      check(
        'meta:pubDate',
        false,
        String(data.pubDate),
        'ISO 8601 with offset, e.g. 2026-09-08T17:30:00-04:00'
      );
    } else {
      check(
        'meta:pubDate',
        pd.getTime() <= Date.now() + 86400000,
        toISODateString(pd, 'unknown', 'iso'),
        'pubDate more than 1 day in the future'
      );
    }

    // 7) Internal links: count, trailing slashes, and route existence
    const hrefs = extractInternalHrefs(content);
    const noSlash = hrefs.filter((h) => h.length > 1 && !h.endsWith('/'));
    const unknownHrefs = hrefs.filter((h) => !isKnownRoute(h));

    if (hrefs.length >= 2) {
      check('links:minimum', true, `${hrefs.length} internal links`);
    } else if (isStrict) {
      check(
        'links:minimum',
        false,
        `${hrefs.length} internal links (min 2)`,
        'add at least 2 contextual links to related Mailbox Plus pages'
      );
    } else {
      check(
        'links:minimum',
        true,
        `${hrefs.length} internal links (advisory — min 2 for new articles)`
      );
    }
    check(
      'links:trailing-slash',
      noSlash.length === 0,
      noSlash.length
        ? `missing trailing slash: ${noSlash.join(', ')}`
        : 'all internal links end with /',
      'CI seo:check-href-slash will fail — add trailing slashes'
    );
    check(
      'links:valid-targets',
      unknownHrefs.length === 0,
      unknownHrefs.length
        ? `unknown route targets: ${unknownHrefs.join(', ')}`
        : `all ${hrefs.length} targets exist`,
      'link points to non-existent route — verify path matches a published page or article'
    );

    // 8) relatedServices canonical form + route existence
    const rel = data.relatedServices || [];
    if (Array.isArray(rel)) {
      const badSlash = rel.filter((r) => typeof r === 'string' && r.length > 1 && !r.endsWith('/'));
      const unknownServices = rel.filter((r) => typeof r === 'string' && !isKnownRoute(r));

      if (badSlash.length === 0) {
        check('frontmatter:relatedServices-slash', true, 'all canonical');
      } else if (isStrict) {
        check(
          'frontmatter:relatedServices-slash',
          false,
          `non-canonical: ${badSlash.join(', ')}`,
          'add trailing slashes — canonical form required'
        );
      } else {
        check(
          'frontmatter:relatedServices-slash',
          true,
          `non-canonical (advisory in non-strict): ${badSlash.join(', ')}`
        );
      }

      check(
        'frontmatter:relatedServices-targets',
        unknownServices.length === 0,
        unknownServices.length
          ? `unknown route targets: ${unknownServices.join(', ')}`
          : `all ${rel.length} services exist`,
        'relatedServices entry does not match any known route'
      );
    }

    // 9) Featured image: frontmatter.image + imageAlt
    const img = String(data.image || '');
    const imgAlt = String(data.imageAlt || '');
    if (!img) {
      check(
        'image:featured',
        false,
        'missing frontmatter image',
        "add image: 'articles/<category>/<slug>-featured.webp'"
      );
    } else if (!/^articles\/[a-z-]+\/[a-z0-9-]+\.(webp|jpg|png)$/.test(img)) {
      check(
        'image:featured',
        false,
        img,
        'expected R2 path shape: articles/<category>/<slug>-featured.webp'
      );
    } else {
      check('image:featured', true, img);
    }
    if (!imgAlt || imgAlt.length < 15) {
      check('image:alt', false, imgAlt || '(empty)', 'imageAlt must be descriptive (15+ chars)');
    } else {
      check('image:alt', true, `${imgAlt.length} chars`);
    }

    // 9b) Featured image must actually exist on the CDN — path shape alone shipped a 404 hero (painesville-notary, 9/9/26).
    if (img && /^articles\//.test(img)) {
      if (SKIP_NETWORK) {
        check('image:exists', true, 'skipped (--offline)');
      } else {
        const url = `${R2_PUBLIC_BASE}/${img}`;
        const code = headStatus(url);
        if (code === '200') {
          check('image:exists', true, `HTTP 200 ${url}`);
        } else if (isStrict) {
          check(
            'image:exists',
            false,
            `HTTP ${code} ${url}`,
            'generate + upload the featured image (rclone copyto → mailboxplus-r2:mailbox-plus-images/<image>) before PR'
          );
        } else {
          check('image:exists', true, `HTTP ${code} (advisory in non-strict) ${url}`);
        }
      }
    }

    // 9c) Real-store body image (PR #636 pattern → gate, 2026-09-23). New/changed articles must
    // reference at least one in-body photo: a per-article body-N file OR a vetted store-library
    // asset listed in content/store-photos.json. Library photos are pre-vetted by the owner's
    // Immich pipeline: tag 'Mailbox Plus/Captioned' + store-GPS geofence, no readable labels/PII.
    const markdownImgRefs = [
      ...content.matchAll(
        /!\[[^\]]*\]\((\/?[^)\s]+(?:body-\d+|store-library\/[^)\s]+)\.(webp|jpg|jpeg|png))\)/gi
      ),
    ].map((m) => m[1]);
    const storeLibRawRefs = [
      ...content.matchAll(
        /(?:https?:\/\/[^/]+\/|^\/+|\b)((?:articles\/)?store-library\/[^\s"')]+\.(webp|jpg|jpeg|png))/gi
      ),
    ].map((m) => m[1]);
    const bodyImgRefs = Array.from(new Set([...markdownImgRefs, ...storeLibRawRefs]));

    if (bodyImgRefs.length > 0) {
      let allOk = true;
      const details = [];
      for (const ref of bodyImgRefs) {
        const normKey = normalizeStorePhotoKey(ref);
        if (normKey.includes('store-library/')) {
          const manifest = loadStorePhotoManifest();
          const entry = manifest.find((e) => e.key === normKey);
          if (!entry) {
            allOk = false;
            details.push(
              `${normKey} not in content/store-photos.json (unvetted store-library ref — publish via npm run store-photos -- publish)`
            );
            continue;
          }
        }
        if (SKIP_NETWORK) {
          details.push(`${normKey} (HTTP check skipped --offline)`);
          continue;
        }
        const url = normKey.startsWith('http') ? normKey : `${R2_PUBLIC_BASE}/${normKey}`;
        const code = headStatus(url);
        if (code !== '200') {
          allOk = false;
          details.push(`HTTP ${code} ${url}`);
        } else {
          details.push(`HTTP 200 ${normKey}`);
        }
      }
      check(
        'image:body',
        allOk,
        details.join('; '),
        'fix or replace the broken/unvetted body image reference(s); publish store photos via npm run store-photos -- publish and register in content/store-photos.json'
      );
    } else {
      const isNew = initNewArticles().has(relPath);
      if (isStrict && isNew) {
        check(
          'image:body',
          false,
          'no in-body real-store photo',
          'add one: pick a vetted asset from content/store-photos.json (store-library/ on R2), publish a store photo via npm run store-photos -- publish, or upload a per-article body-1.webp — see the Real-Store Photo Gate in docs/ARTICLE-WORKFLOW.md. If no privacy-clean photo fits the topic, remove this gate failure by noting the gap to the owner; a generated image never fills the body slot.'
        );
      } else {
        check('image:body', true, 'no body image (advisory — legacy article)');
      }
    }

    // 10) Astro layout hygiene: No H1 in body & no duplicate featured image
    const bodyH1Match = content.match(/^#\s+([^\n]+)/m);
    if (bodyH1Match) {
      if (isStrict) {
        check(
          'layout:no-body-h1',
          false,
          `H1 in markdown body: "${bodyH1Match[1]}"`,
          'remove "# Title" from markdown body; Astro layout renders H1 automatically from frontmatter'
        );
      } else {
        check(
          'layout:no-body-h1',
          true,
          `H1 in body (advisory in non-strict): "${bodyH1Match[1]}"`
        );
      }
    } else {
      check('layout:no-body-h1', true, 'no H1 in body (Astro layout safe)');
    }

    const embedsFeatured = img && content.includes(img);
    if (embedsFeatured) {
      if (isStrict) {
        check(
          'layout:no-featured-in-body',
          false,
          'featured image embedded in body',
          'remove featured image markdown from body; Astro layout floats it automatically from frontmatter'
        );
      } else {
        check(
          'layout:no-featured-in-body',
          true,
          'featured image in body (advisory in non-strict)'
        );
      }
    } else {
      check('layout:no-featured-in-body', true, 'featured image not duplicated in body');
    }

    // 11) Banned vendor / software terms
    const bannedMatch = content.match(BANNED_TERMS_RE);
    if (bannedMatch) {
      check(
        'content:no-banned-terms',
        false,
        `found banned software term: "${bannedMatch[0]}"`,
        "refer to software generically (e.g. 'point-of-sale software', 'computers behind counter')"
      );
    } else {
      check('content:no-banned-terms', true, 'clean (no banned vendor terms)');

      // 11b) Ogilvy jargon gate (strict-fails new/changed articles; advisory for legacy)
      const isNewForJargon = initNewArticles().has(relPath);
      const jargonMatches = [...new Set(content.match(new RegExp(JARGON_RE.source, 'gi')) || [])];
      if (jargonMatches.length > 0) {
        const detectedStr = jargonMatches.map((t) => `"${t}"`).join(', ');
        if (isStrict && isNewForJargon) {
          check(
            'content:no-jargon',
            false,
            `Ogilvy jargon: ${detectedStr}`,
            'replace with plain words (use, new, help, smooth...) — see docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate'
          );
        } else {
          check(
            'content:no-jargon',
            true,
            `${detectedStr} (advisory — ${isNewForJargon ? 'non-strict' : 'legacy article'})`
          );
        }
      } else {
        check('content:no-jargon', true, 'clean (no abstraction jargon)');
      }
    }

    // 12) Word count guardrails
    const words = content.split(/\s+/).filter(Boolean).length;
    check(
      'content:word-count',
      words >= 400 && words <= 5300,
      `${words} words (workflow target 1200-4000)`,
      'article body out of publishable range'
    );

    // 12b) Fact-check receipt — the gate that would have caught the $3-vs-$5 notary fee error. Strict-only, new articles.
    // Receipt lookup is tolerant of location: the canonical store is .factchecks/ (what CI
    // sets ARTICLE_DRAFTS_DIR to), but a bot that wrote the receipt to content/drafts/ still
    // satisfies the gate — the file exists in-repo, so a stale-branch or drifted-bot PR cannot
    // fail on a pure file-location technicality. content/drafts/ is the fallback of last resort.
    const fcFound = resolveFactcheckPath(
      {
        slug,
        draftsDir: DRAFTS_DIR,
        articleDir: path.dirname(abs),
        root: ROOT,
      },
      { fs, path }
    );
    if (fcFound) {
      const fcSize = fs.statSync(fcFound).size;
      check(
        'gates:factcheck',
        fcSize > 200,
        `${path.relative(ROOT, fcFound)} (${fcSize} bytes)`,
        'fact-check file exists but is nearly empty — fill the claim table'
      );
    } else if (isStrict) {
      check(
        'gates:factcheck',
        false,
        `no ${slug}.factcheck.md in ${DRAFTS_DIR}`,
        'run the Fact-Check Gate and write the claim/verdict/source table before PR'
      );
    } else {
      check('gates:factcheck', true, 'no receipt (advisory in non-strict)');
    }

    // 12b-ii) No stale unpublished draft/receipt leftovers in content/drafts/ for published articles
    if (isStrict && String(data.status || 'published').toLowerCase() === 'published') {
      const staleDrafts = [
        path.join(ROOT, 'content', 'drafts', `${slug}.factcheck.md`),
        path.join(ROOT, 'content', 'drafts', `${slug}.sources.json`),
        path.join(ROOT, 'content', 'drafts', `${slug}.md`),
      ].filter((p) => fs.existsSync(p));
      check(
        'gates:factcheck-drafts-clean',
        staleDrafts.length === 0,
        staleDrafts.length === 0
          ? 'no stale leftovers in content/drafts/'
          : `stale leftovers found: ${staleDrafts.map((p) => path.relative(ROOT, p)).join(', ')}`,
        'delete stale content/drafts/<slug>.* files when shipping to content/articles/'
      );
    }

    // 12c) claims:verify — Layer A deterministic claim-verification (Frank, 2026-09-15).
    // Forbidden phrases, canonical value checks, receipt coverage of numeric claims,
    // source-URL resolution, and verdict sanity. Strict-only, executed in-process.
    if (isStrict) {
      try {
        const fcText = fcFound ? fs.readFileSync(fcFound, 'utf8') : null;
        runClaimsGate(slug, raw, fcText, check, headStatus, SKIP_NETWORK, ROOT, DRAFTS_DIR);
      } catch (e) {
        const errMsg = (e?.message || String(e)).slice(-400);
        check(
          'claims:verify',
          false,
          `gate error: ${errMsg}`,
          'inspect scripts/verify/claims-gate.js'
        );
      }
    }

    // 12d) source:constraints — Layer A+ source-reconciliation gate (Frank, 2026-10-29).
    // Constraint-first: numbers and scope rules are pre-registered in
    // .factchecks/<slug>.sources.json DURING the Fact-Check Gate; this fails the PR
    // when the copy uses an unregistered number (incl. word-form "five minutes"),
    // violates a scope rule (tier/plan overreach), or misses a required qualifier.
    // Strict-only, same tier as claims:verify, executed in-process.
    if (isStrict) {
      try {
        runSourceConstraintGate(slug, raw, check, ROOT, DRAFTS_DIR, path.dirname(abs));
      } catch (e) {
        const errMsg = (e?.message || String(e)).slice(-400);
        check(
          'source:constraints',
          false,
          `gate error: ${errMsg}`,
          'inspect scripts/verify/source-constraint-gate.mjs'
        );
      }
    }

    // 13) Robots status
    const status = String(data.status || 'published').toLowerCase();
    check(
      'meta:robots',
      status !== 'draft-noindex',
      `status='${status}' → index,follow (BaseLayout default)`,
      'set status: published unless intentionally excluding from search'
    );

    // 14) Heading variation — the structural skeleton is frozen, the surface text is not.
    //     Retired headings are the legacy boilerplate strings; reusing them is a regression.
    const h2set = new Set(extractH2s(content).map(normHeading));
    if (h2set.size >= 4) {
      const isNew = initNewArticles().has(relPath);
      const retiredHits = [...h2set].filter((h) => RETIRED_TEMPLATE.includes(h)).length;
      const retiredRatio = retiredHits / h2set.size;

      if (retiredHits >= 3) {
        if (isStrict && isNew) {
          check(
            'content:no-retired-headings',
            false,
            `${retiredHits} retired template headings (${Math.round(retiredRatio * 100)}% of H2s)`,
            'assign headings from content/heading_banks.json via scripts/assign_headings.py — do not hand-write the old template'
          );
        } else {
          check(
            'content:no-retired-headings',
            true,
            `${retiredHits} retired headings${isNew ? '' : ' (advisory — existing article)'}`
          );
        }
      } else {
        check('content:no-retired-headings', true, `${retiredHits} retired headings`);
      }

      // Legacy subjects are skipped so the existing backlog doesn't drown out new signal.
      // Everything else is compared against the full corpus, so copying the old template still fails.
      if (retiredRatio < 0.6) {
        let worst = 0;
        let worstRel = null;
        for (const entry of initHeadingCorpus()) {
          if (entry.rel === relPath) continue;
          const o = headingOverlap(h2set, entry.set);
          if (o > worst) {
            worst = o;
            worstRel = entry.rel;
          }
          if (!worstRel) worstRel = entry.rel;
        }
        const pct = Math.round(worst * 100);
        const detail = worstRel
          ? `max ${pct}% overlap with ${worstRel} (limit ${Math.round(HEADING_OVERLAP_MAX * 100)}%)`
          : 'no other articles in baseline';
        if (isStrict && isNew && worst > HEADING_OVERLAP_MAX) {
          check(
            'content:heading-diversity',
            false,
            detail,
            'vary the H2 wording: python3 scripts/assign_headings.py --slug <slug> --villain "<villain>" --json'
          );
        } else {
          check('content:heading-diversity', true, detail);
        }
      } else {
        check(
          'content:heading-diversity',
          true,
          'legacy boilerplate article — baseline excluded (backlog)'
        );
      }
    }
  } finally {
    currentFile = prevFile;
  }
}

function cmdArticles(isStrict = false) {
  initRouteRegistry();
  const files = [];
  walkDir(CONTENT_DIR, (f) => {
    if (f.endsWith('.md') && path.basename(f).toLowerCase() !== 'readme.md') {
      files.push(f);
    }
  });

  console.log(
    `🔍 Verifying ${files.length} articles (${isStrict ? 'STRICT' : 'STANDARD'} mode)...\n`
  );
  let totalPass = 0;
  let totalFail = 0;
  const failedArticles = [];

  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const startIdx = results.length;
    cmdArticle(f, isStrict);
    const fileChecks = results.slice(startIdx);
    const fileFailed = fileChecks.filter((c) => !c.pass);
    if (fileFailed.length === 0) {
      totalPass++;
    } else {
      totalFail++;
      failedArticles.push({ file: rel, failures: fileFailed });
    }
  }

  for (const { file, failures } of failedArticles) {
    console.log(`❌ ${file}:`);
    for (const f of failures) {
      console.log(`   - ${f.name}: ${f.detail}`);
      if (f.fix) console.log(`     fix: ${f.fix}`);
    }
  }

  console.log(
    `\nSummary: ${totalPass} passed, ${totalFail} failed out of ${files.length} articles.`
  );
  process.exit(totalFail === 0 ? 0 : 1);
}

// ---------- build, sitemap, seo-gates ----------
function countHtmlFiles(dir) {
  return walkFiles(dir, { extensions: ['.html'], ignoreDirs: [] }).length;
}

function cmdBuild() {
  const targetDistBefore = resolveDistDir();
  const before = countHtmlFiles(targetDistBefore);

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  try {
    execFileSync(npmCmd, ['run', 'build'], { cwd: ROOT, stdio: 'inherit', timeout: 600000 });
  } catch (_e) {
    check('build', false, 'npm run build failed', 'fix build errors first');
    return;
  }
  const targetDistAfter = resolveDistDir();
  const after = countHtmlFiles(targetDistAfter);
  check('build', true, `page count: ${before} → ${after}`);
}

function cmdSitemap(expectPath) {
  const sm = path.join(resolveDistDir(), 'sitemap-0.xml');
  if (!fs.existsSync(sm)) {
    check(
      'sitemap',
      false,
      `${path.relative(ROOT, sm)} missing — run build first`,
      'npm run build'
    );
    return;
  }
  const xml = fs.readFileSync(sm, 'utf8');
  if (expectPath) {
    const url = `https://mailboxplusohio.com/${expectPath.replace(/^\/+/, '')}`;
    const found = xml.includes(url);
    if (found) {
      check('sitemap:contains', true, url);
    } else {
      const slug = path.basename(expectPath.replace(/\/+$/, ''));
      const alt = `https://mailboxplusohio.com/articles/${slug}/`;
      if (xml.includes(alt)) {
        check('sitemap:contains', true, `${alt} (article route)`);
      } else {
        check(
          'sitemap:contains',
          false,
          `${url} NOT in sitemap (also tried ${alt})`,
          'route not generated — check slug/filename'
        );
      }
    }
  } else {
    const n = (xml.match(/<loc>/g) || []).length;
    check('sitemap', true, `${n} URLs in sitemap`);
  }
}

function cmdReview(targetPath, rest = [], asJson = false) {
  const abs = path.isAbsolute(targetPath) ? targetPath : path.join(ROOT, targetPath);
  if (!fs.existsSync(abs)) {
    check('review:file-exists', false, `${targetPath} not found`, 'check file path');
    return;
  }
  const scriptPath = path.join(ROOT, 'scripts', 'review-article-copy.ts');
  if (!fs.existsSync(scriptPath)) {
    check(
      'review:script-exists',
      false,
      'scripts/review-article-copy.ts not found',
      'script missing'
    );
    return;
  }

  const providerIdx = rest.indexOf('--provider');
  const provider = providerIdx !== -1 ? rest[providerIdx + 1] : 'nous';
  const modelIdx = rest.indexOf('--model');
  const model = modelIdx !== -1 ? rest[modelIdx + 1] : 'deepseek/deepseek-v4.1-flash';
  const minScoreIdx = rest.indexOf('--min-score');
  const minScore = minScoreIdx !== -1 ? rest[minScoreIdx + 1] : '70';

  console.log(
    `🤖 Running 5-point Direct Response Review Rubric on ${path.basename(abs)} (provider=${provider}, model=${model}, min=${minScore})...\n`
  );
  // Gate model: DeepSeek V4.1 Flash (3-run median; hard floor 70 per owner
  // ruling 2026-11-02: >=82 clean pass, 78-81 pre-review APPROVE, 70-77 hold).
  // Scale-separated borderline rule: scores in [78, 84] get ONE advisory Kimi
  // K2.6 rescore inside review-article-copy.ts (qualitative critiques + <60
  // hard-floor veto; flash median remains the gate score).
  // API calls occasionally return empty, so
  // retry API-style failures up to 3 attempts, then FAIL CLOSED (no fallback
  // pass on reviewer outage). Genuine score failures are not retried.
  const MAX_ATTEMPTS = 3;
  const apiErrorRe =
    /ValueError|not found in environment|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up|rate.?limit|50[023]|empty|SyntaxError: Unexpected end/i;
  let lastOutput = '';
  let attempt = 0;
  let success = false;
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const reviewArgs = [
    'tsx',
    scriptPath,
    abs,
    '--provider',
    provider,
    '--model',
    model,
    '--min-score',
    minScore,
  ];
  if (asJson) reviewArgs.push('--json');

  for (attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      lastOutput = execFileSync(npxCmd, reviewArgs, {
        stdio: 'pipe',
        cwd: ROOT,
        timeout: 600000,
        encoding: 'utf8',
      });
      process.stdout.write(lastOutput);
      success = true;
      break;
    } catch (e) {
      const out = ((e && e.stdout) || '') + ((e && e.stderr) || '');
      lastOutput = out;
      const isApiError = apiErrorRe.test(out) && !/EVALUATION/.test(out);
      if (!isApiError || attempt === MAX_ATTEMPTS) break;
      console.log(
        `⚠️  review attempt ${attempt} hit an API error — retrying (${attempt}/${MAX_ATTEMPTS - 1} retries)...\n`
      );
    }
  }
  if (!success) {
    process.stdout.write(lastOutput);
  }
  if (success) {
    check(
      'review:rubric-score',
      true,
      `passed review matrix (score >= ${minScore}, model=${model})`
    );
  } else if (apiErrorRe.test(lastOutput) && !/EVALUATION/.test(lastOutput)) {
    check(
      'review:rubric-score',
      false,
      'reviewer API unavailable after retries',
      'reviewer API down — retry later; do NOT pass without a completed review'
    );
  } else {
    check(
      'review:rubric-score',
      false,
      `failed review matrix (score < ${minScore} or error)`,
      'review feedback above and revise draft'
    );
  }
}

function cmdSeoGates() {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  for (const script of [
    'seo:check-redirects',
    'seo:check-href-slash',
    'seo:check-canonical',
    'seo:check-jsonld',
    'seo:check-routes',
  ]) {
    try {
      execFileSync(npmCmd, ['run', script], { cwd: ROOT, stdio: 'pipe', timeout: 300000 });
      check(script, true, 'pass');
    } catch (e) {
      const out = (e.stdout || e.stderr || '').toString();
      const firstFail = out.split('\n').find((l) => l.includes('FAIL')) || `${script} failed`;
      check(
        script,
        false,
        firstFail.trim().slice(0, 160),
        'run npm run ' + script + ' for full output'
      );
    }
  }
}

// ---------- Documentation Verification ----------
// Path and link validation is delegated to check-doc-links.mjs so `check:docs`
// and `verify:doc-links` share one canonical engine instead of competing regexes.
function verifyDocFile(arg, headingCache = new Map()) {
  const abs = path.isAbsolute(arg) ? arg : path.join(ROOT, arg);
  const relPath = path.relative(ROOT, abs);
  const prevFile = currentFile;
  currentFile = relPath;

  if (!fs.existsSync(abs)) {
    check('file-exists', false, `${arg} not found`, 'check file path', relPath);
    currentFile = prevFile;
    return;
  }

  const docDir = path.dirname(abs);
  const content = fs.readFileSync(abs, 'utf8');
  const errors = validateMarkdownContent(content, docDir, ROOT, headingCache);

  for (const err of errors) {
    const checkName = err.type === 'LINK' ? 'doc:link' : 'doc:path-ref';
    const detailText = err.detail ?? err.message ?? 'Invalid documentation reference';
    check(
      checkName,
      false,
      `Line ${err.lineNum}: ${detailText}`,
      `Correct path/link reference in ${relPath}:${err.lineNum}`,
      relPath
    );
  }

  if (errors.length === 0) {
    check(
      'doc:valid',
      true,
      'validated via check-doc-links engine (0 broken references)',
      null,
      relPath
    );
  }
  if (relPath === 'docs/SECURITY.md') {
    verifySecurityDocs();
  }
  currentFile = prevFile;
}

function getDocFiles() {
  const targets = [];

  for (const dirName of ['docs', 'knowledge']) {
    const absDir = path.join(ROOT, dirName);
    if (fs.existsSync(absDir)) {
      walkDir(absDir, (filePath) => {
        if (path.extname(filePath) === '.md') {
          targets.push(filePath);
        }
      });
    }
  }

  for (const rootFile of ['AGENTS.md', 'CONTRIBUTING.md', 'README.md', 'SECURITY.md']) {
    const absRootFile = path.join(ROOT, rootFile);
    if (fs.existsSync(absRootFile)) {
      targets.push(absRootFile);
    }
  }

  return targets;
}

function verifySecurityDocs() {
  const prevFile = currentFile;
  const secDocRel = 'docs/SECURITY.md';
  currentFile = secDocRel;
  const secDocAbs = path.join(ROOT, secDocRel);
  const envExampleAbs = path.join(ROOT, '.env.example');
  const netlifyTomlAbs = path.join(ROOT, 'netlify.toml');

  if (!fs.existsSync(secDocAbs)) {
    check(
      'doc:security-exists',
      false,
      `${secDocRel} not found on disk`,
      'create docs/SECURITY.md',
      secDocRel
    );
    currentFile = prevFile;
    return;
  }

  const secContent = fs.readFileSync(secDocAbs, 'utf8');

  // 1) Environment variable synchronization check
  if (fs.existsSync(envExampleAbs)) {
    const envContent = fs.readFileSync(envExampleAbs, 'utf8');
    const envKeys = extractEnvKeys(envContent);
    const missingEnvKeys = [];
    for (const key of envKeys) {
      if (!secContent.includes(key)) {
        missingEnvKeys.push(key);
      }
    }

    if (missingEnvKeys.length > 0) {
      check(
        'doc:security-env-vars',
        false,
        `${missingEnvKeys.length} environment variable(s) from .env.example missing in ${secDocRel}: ${missingEnvKeys.join(', ')}`,
        `Add missing environment variables to ${secDocRel} Section 4 Secret Rotation Guide`,
        secDocRel
      );
    } else {
      check(
        'doc:security-env-vars',
        true,
        `all ${envKeys.size} environment variable(s) from .env.example are documented in ${secDocRel}`,
        null,
        secDocRel
      );
    }
  } else {
    check(
      'doc:security-env-vars',
      false,
      '.env.example missing on disk',
      'ensure .env.example exists in repository root',
      secDocRel
    );
  }

  // 2) Header configuration and rate limiter reference check
  if (fs.existsSync(netlifyTomlAbs)) {
    const tomlContent = fs.readFileSync(netlifyTomlAbs, 'utf8');
    const lines = tomlContent.split('\n');
    let headerStartLine = -1;
    let headerEndLine = -1;
    const expectedHeaderRefs = new Map();

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      const lineNum = idx + 1;

      if (line.trim() === '[[headers]]' && headerStartLine === -1) {
        headerStartLine = lineNum;
      }
      if (headerStartLine !== -1 && line.includes('Report-To =')) {
        headerEndLine = lineNum;
      }

      if (line.includes('X-Frame-Options =')) {
        expectedHeaderRefs.set('X-Frame-Options', `netlify.toml:${lineNum}`);
      } else if (line.includes('X-Content-Type-Options =')) {
        expectedHeaderRefs.set('X-Content-Type-Options', `netlify.toml:${lineNum}`);
      } else if (line.includes('Referrer-Policy =')) {
        expectedHeaderRefs.set('Referrer-Policy', `netlify.toml:${lineNum}`);
      } else if (line.includes('Permissions-Policy =')) {
        expectedHeaderRefs.set('Permissions-Policy', `netlify.toml:${lineNum}`);
      } else if (line.includes('Strict-Transport-Security =')) {
        expectedHeaderRefs.set('Strict-Transport-Security', `netlify.toml:${lineNum}`);
      } else if (line.includes('Content-Security-Policy =')) {
        const cspStart = lineNum;
        let cspEnd = lineNum;
        if (line.includes('"""')) {
          for (let j = idx + 1; j < lines.length; j++) {
            if (lines[j].includes('"""')) {
              cspEnd = j + 1;
              break;
            }
          }
        }
        expectedHeaderRefs.set('Content-Security-Policy', `netlify.toml:${cspStart}-${cspEnd}`);
      }
    }

    const docTomlRefs = secContent.match(/netlify\.toml:\d+(?:-\d+)?/g) || [];
    const validRefs = new Set(expectedHeaderRefs.values());

    // Extract documented header-to-reference mapping from table rows in docs/SECURITY.md
    const docHeaderRefs = new Map();
    const secLines = secContent.split('\n');
    for (const line of secLines) {
      if (line.includes('|') && line.includes('netlify.toml:')) {
        const parts = line.split('|').map((p) => p.trim());
        if (parts.length >= 4) {
          const controlText = parts[1];
          const locText = parts[3];
          const refMatch = locText.match(/netlify\.toml:\d+(?:-\d+)?/);
          if (refMatch) {
            const refStr = refMatch[0];
            if (/CSP|Content-Security-Policy/i.test(controlText)) {
              docHeaderRefs.set('Content-Security-Policy', refStr);
            } else if (/HSTS|Strict-Transport-Security/i.test(controlText)) {
              docHeaderRefs.set('Strict-Transport-Security', refStr);
            } else if (/X-Frame-Options/i.test(controlText)) {
              docHeaderRefs.set('X-Frame-Options', refStr);
            } else if (/X-Content-Type-Options/i.test(controlText)) {
              docHeaderRefs.set('X-Content-Type-Options', refStr);
            } else if (/Referrer-Policy/i.test(controlText)) {
              docHeaderRefs.set('Referrer-Policy', refStr);
            } else if (/Permissions-Policy/i.test(controlText)) {
              docHeaderRefs.set('Permissions-Policy', refStr);
            }
          }
        }
      }
    }

    let headerMismatch = null;
    for (const [hdrName, expectedRef] of expectedHeaderRefs.entries()) {
      const docRef = docHeaderRefs.get(hdrName);
      if (!docRef) {
        headerMismatch = {
          hdrName,
          expectedRef,
          docRef: null,
          reason: `missing documented table row for ${hdrName} in ${secDocRel} (expected ${expectedRef})`,
        };
        break;
      }
      if (docRef !== expectedRef) {
        headerMismatch = {
          hdrName,
          expectedRef,
          docRef,
          reason: `mismatched netlify.toml reference for ${hdrName} in ${secDocRel}: table row specifies ${docRef}, expected ${expectedRef}`,
        };
        break;
      }
    }

    const invalidDocRef = docTomlRefs.find((ref) => !validRefs.has(ref));

    const mentionsRateLimiter = secContent.includes('netlify/functions/lib/rate-limiter.ts');
    const mentionsKnownGapRateLimiting = /No rate limiting on `?\/api\/\*`?/i.test(secContent);

    if (headerMismatch) {
      check(
        'doc:security-headers',
        false,
        headerMismatch.reason,
        `Update ${headerMismatch.hdrName} reference in ${secDocRel} table row to match current line ${headerMismatch.expectedRef}`,
        secDocRel
      );
    } else if (invalidDocRef) {
      check(
        'doc:security-headers',
        false,
        `invalid netlify.toml reference ${invalidDocRef} found in ${secDocRel}`,
        `Update or remove invalid reference ${invalidDocRef} in ${secDocRel} to match active netlify.toml header line numbers`,
        secDocRel
      );
    } else if (!mentionsRateLimiter) {
      check(
        'doc:security-headers',
        false,
        `rate-limiter control (netlify/functions/lib/rate-limiter.ts) missing in ${secDocRel}`,
        `Add rate limiting to "What's already protected" in ${secDocRel}`,
        secDocRel
      );
    } else if (mentionsKnownGapRateLimiting) {
      check(
        'doc:security-headers',
        false,
        `rate limiting is still listed as a known gap in ${secDocRel}`,
        `Remove rate limiting from "Known gaps" in ${secDocRel}`,
        secDocRel
      );
    } else {
      check(
        'doc:security-headers',
        true,
        `header configurations (lines ${headerStartLine}-${headerEndLine}) and rate limiting control accurately referenced in ${secDocRel}`,
        null,
        secDocRel
      );
    }
  } else {
    check(
      'doc:security-headers',
      false,
      'netlify.toml missing on disk',
      'ensure netlify.toml exists in repository root',
      secDocRel
    );
  }

  currentFile = prevFile;
}

function cmdDocs() {
  const docTargets = getDocFiles();
  const headingCache = new Map();
  for (const target of docTargets) {
    verifyDocFile(target, headingCache);
  }
}

// ---------- CLI dispatch ----------
export function runCli() {
  const rawArgs = process.argv.slice(2);
  let cmd = rawArgs[0];

  // Default command if none provided or if first arg starts with --
  if (!cmd || cmd.startsWith('--')) {
    cmd = 'changed';
  }

  const rest = cmd === rawArgs[0] ? rawArgs.slice(1) : rawArgs;
  const asJson = rest.includes('--json');
  const isStrict = rest.includes('--strict');
  const fileArgs = rest.filter((r) => !r.startsWith('--'));

  if (cmd === 'doctor') {
    cmdDoctor();
  } else if (cmd === 'changed') {
    cmdChanged(isStrict);
  } else if (cmd === 'article') {
    if (fileArgs.length === 0) {
      check(
        'article:args',
        false,
        'no article path provided',
        'provide path to article markdown file'
      );
    } else {
      for (const f of fileArgs) {
        const abs = path.isAbsolute(f) ? f : path.join(ROOT, f);
        const relPath = path.relative(ROOT, abs);
        if (!fs.existsSync(abs)) {
          check('file-exists', false, `${f} not found`, 'check file path');
        } else if (
          !relPath.startsWith('content/articles/') ||
          path.basename(relPath).toLowerCase() === 'readme.md'
        ) {
          check(
            'article:skipped',
            true,
            `${relPath} is not an article in content/articles/ — skipping`
          );
        } else {
          cmdArticle(abs, isStrict);
        }
      }
    }
  } else if (cmd === 'articles') {
    cmdArticles(isStrict);
  } else if (cmd === 'docs') {
    cmdDocs();
  } else if (cmd === 'doc') {
    if (fileArgs.length === 0) {
      check(
        'doc:args',
        false,
        'no doc path provided',
        'provide path to markdown guide or documentation file'
      );
    } else {
      const headingCache = new Map();
      for (const f of fileArgs) {
        verifyDocFile(f, headingCache);
      }
    }
  } else if (cmd === 'build') {
    cmdBuild();
  } else if (cmd === 'sitemap') {
    cmdSitemap(fileArgs[0]);
  } else if (cmd === 'review' && fileArgs[0]) {
    cmdReview(fileArgs[0], rest, asJson);
  } else if (cmd === 'headings') {
    cmdHeadings();
  } else if (cmd === 'seo-gates') {
    cmdSeoGates();
  } else {
    console.log(
      'usage: npx tsx scripts/verify/verify.mjs <doctor|changed [--strict]|article <path...> [--strict]|articles [--strict]|docs|doc <path...>|review <path>|headings|build|sitemap [path]|seo-gates> [--json] [--offline]'
    );
    process.exit(2);
  }

  if (cmd !== 'articles') {
    const failed = results.filter((r) => !r.pass);
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            ok: failed.length === 0,
            passed: results.length - failed.length,
            failed: failed.length,
            results,
          },
          null,
          2
        )
      );
    } else {
      for (const r of results) {
        const icon = r.pass ? '✅' : '❌';
        const filePrefix = r.file ? `[${r.file}] ` : '';
        console.log(`${icon} ${filePrefix}${r.name}${r.detail ? ' — ' + r.detail : ''}`);
        if (!r.pass && r.fix) console.log(`   fix: ${r.fix}`);
      }
      console.log(
        `\n${failed.length === 0 ? 'ALL CHECKS PASSED' : `${failed.length} FAILURE(S)`} (${results.length} checks)`
      );
    }
    process.exit(failed.length === 0 ? 0 : 1);
  }
}

export {
  cmdDoctor,
  cmdArticle,
  cmdArticles,
  cmdChanged,
  cmdDocs,
  cmdHeadings,
  cmdBuild,
  cmdSitemap,
  cmdReview,
  cmdSeoGates,
  verifyDocFile,
  check,
  results,
  isKnownRoute,
  initRouteRegistry,
  getChangedArticleFiles,
  normalizeRoute,
  extractH2s,
};

if (isMainModule(import.meta.url)) {
  runCli();
}
