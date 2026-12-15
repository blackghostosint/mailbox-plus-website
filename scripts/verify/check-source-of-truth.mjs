#!/usr/bin/env node
/**
 * check-source-of-truth — data-driven mechanical preflight lint.
 *
 * Loads all forbidden store-fact rules dynamically from `content/facts.json`
 * (`forbidden[]`), keeping zero business facts hardcoded in script code.
 *
 * Usage:
 *   node scripts/verify/check-source-of-truth.mjs --files <file1> [file2...]
 *   node scripts/verify/check-source-of-truth.mjs --all
 *
 * Exit 0 = clean. Exit 1 = one or more Source of Truth violations found.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_IGNORE_DIRS, walkFiles } from '../lib/fs-traversal.ts';
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import { loadFactsRules, scanTextForFactsViolations } from './lib/facts-rules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Exact pre-existing `file#ruleId` pairs on legacy articles authored before strict
 * Source-of-Truth / receipt gates landed. Deferred ONLY during corpus-wide `--all` scans;
 * `--files <path>` (preflight) and `claims-gate.js` enforce zero exemptions if any of
 * these files are touched in a PR.
 */
export const LEGACY_ARTICLE_BACKLOG = new Set([
  'content/articles/mailbox-rentals/24-7-mail-access.md#banned-24-7-access',
  'content/articles/mailbox-rentals/concord-township-business-real-street-address.md#banned-pmb-suite-format',
  'content/articles/mailbox-rentals/concord-township-mover-mailbox.md#banned-24-7-access',
  'content/articles/mailbox-rentals/eastlake-online-seller-mailbox.md#banned-route-306',
  'content/articles/mailbox-rentals/fincen-bank-address-requirements-commercial-suite.md#banned-route-306',
  'content/articles/mailbox-rentals/kirtland-hills-small-business-mailbox.md#banned-pmb-suite-format',
  'content/articles/mailbox-rentals/registered-agent-vs-mailbox-address-llc.md#banned-pmb-suite-format',
  'content/articles/mailbox-rentals/why-po-boxes-get-rejected-street-address.md#banned-pmb-suite-format',
  'content/articles/pack-ship/pack-ship-kirtland.md#banned-route-306',
  'content/articles/pack-ship/vinted-go-drop-off-concord-township.md#banned-vinted-go',
]);

/**
 * Load and compile Source of Truth lint rules dynamically from `content/facts.json`.
 * @param {string} [root]
 */
export function loadSotRules(root = DEFAULT_ROOT) {
  return loadFactsRules(root);
}

export const SOT_RULES = loadSotRules(DEFAULT_ROOT);

/**
 * Scan a single file's text against rules loaded from `content/facts.json`.
 * @param {string} filePath
 * @param {string} content
 * @param {Array} [rules]
 * @returns {Array<{file: string, line: number, ruleId: string, pattern: string, match: string, message: string}>}
 */
export function scanTextForSotViolations(filePath, content, rules = SOT_RULES) {
  return scanTextForFactsViolations(filePath, content, rules);
}

export function runSotCheck({ root = DEFAULT_ROOT, files = [], all = false } = {}) {
  const rulesRoot = existsSync(path.join(root, 'content', 'facts.json')) ? root : DEFAULT_ROOT;
  const rules = loadSotRules(rulesRoot);
  const targets = [];
  if (all) {
    const ignoreDirs = [...DEFAULT_IGNORE_DIRS, '__tests__'];
    targets.push(
      ...walkFiles(path.join(root, 'content', 'articles'), {
        extensions: ['.md', '.mdx'],
        ignoreDirs,
      })
    );
    targets.push(
      ...walkFiles(path.join(root, 'astro', 'src', 'config'), {
        extensions: ['.ts', '.js'],
        ignoreDirs,
      })
    );
    targets.push(
      ...walkFiles(path.join(root, 'astro', 'src', 'pages'), {
        extensions: ['.astro', '.ts', '.tsx', '.js'],
        ignoreDirs,
      })
    );
    const docsDir = path.join(root, 'docs');
    if (existsSync(docsDir)) {
      targets.push(
        ...walkFiles(docsDir, {
          extensions: ['.md', '.mdx'],
          ignoreDirs,
          ignoreFiles: ['SOURCE_OF_TRUTH.md'],
        })
      );
    }
    const kbPath = path.join(root, 'knowledge', 'kb.entries.json');
    if (existsSync(kbPath)) targets.push(kbPath);
    for (const llmsFile of ['llms.txt', 'llms-full.txt']) {
      const llmsPath = path.join(root, 'public', llmsFile);
      if (existsSync(llmsPath)) targets.push(llmsPath);
    }
  } else {
    for (const f of files) {
      const abs = path.isAbsolute(f) ? f : path.resolve(root, f);
      if (existsSync(abs)) targets.push(abs);
    }
  }

  const allViolations = [];
  for (const abs of targets) {
    const rel = path.relative(root, abs).replace(/\\/g, '/');
    const text = readFileSync(abs, 'utf8');
    const fileViolations = scanTextForSotViolations(rel, text, rules);
    for (const v of fileViolations) {
      if (all && LEGACY_ARTICLE_BACKLOG.has(`${rel}#${v.ruleId}`)) {
        continue;
      }
      allViolations.push(v);
    }
  }
  return {
    scannedCount: targets.length,
    violations: allViolations,
    success: allViolations.length === 0,
  };
}

function main() {
  const { values, positionals } = parseScriptArgs({
    options: {
      all: { type: 'boolean', default: false },
      files: { type: 'boolean', default: false },
    },
    allowPositionals: true,
    strict: false,
  });
  const all = Boolean(values.all);
  const files = values.files ? positionals : [];

  if (!all && files.length === 0) {
    console.error(
      'Usage: node scripts/verify/check-source-of-truth.mjs (--all | --files <file...>)'
    );
    process.exit(2);
  }

  const res = runSotCheck({ root: all ? DEFAULT_ROOT : process.cwd(), files, all });
  if (res.success) {
    console.log(`✅ source-of-truth: ${res.scannedCount} file(s) clean`);
    process.exit(0);
  }

  console.error(
    `❌ source-of-truth: ${res.violations.length} violation(s) across ${res.scannedCount} file(s):`
  );
  for (const v of res.violations) {
    console.error(`  - ${v.file}:${v.line} [${v.ruleId}] matched "${v.match}" — ${v.message}`);
  }
  process.exit(1);
}

if (isMainModule(import.meta.url)) {
  main();
}
