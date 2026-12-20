#!/usr/bin/env node
/**
 * check-owner-claims — AGENTS.md rule 3 enforcement (owner sign-off on business claims).
 *
 * Scans changed article files for Rule-3 claim classes — superlatives, experience
 * figures, categorical claims about third parties, and packing guidance — whose truth
 * lives with the owner, not with any public source the machine gates can check. If any
 * match, the PR body MUST carry a "Business Claims" section with a real per-claim
 * status ledger (⏳ awaiting / ✅ approved / ⚠️ softened-cut). Hard fail otherwise,
 * consistent with check-auth-model (rule 7).
 *
 * Honest scope note: this gate mechanically enforces SECTION PRESENCE + non-hollow
 * content + status markers. One-entry-per-detected-claim coverage is asserted by the
 * marker count (section must carry at least as many status markers as detected
 * claims) and reviewed by Runa/owner; regex-to-claim-text matching is deliberately
 * NOT attempted because it is fragile against paraphrase.
 *
 * Modes:
 *   CI:     PR context files (PR_BODY_FILE / PR_FILES_FILE); articles read from the
 *           checkout on disk.
 *   Manual: node scripts/verify/check-owner-claims.mjs <body-file> <changed-files.txt>
 *
 * Exit 0 = compliant / not applicable. Exit 1 = missing, hollow, or under-marked section.
 */
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { extractPRSection, getPRContext } from './pr-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

const HEADING = /#{2,4}\s*business\s+claims/i;
const MIN_SECTION_CHARS = 120; // heading + real ledger content, not a bare word
// Status markers that prove the section is a live ledger, not filler prose.
// Base codepoints only (no U+FE0F variation selector in the class): '⚠️' is
// U+26A0 U+FE0F and counting the selector as a separate match inflates coverage
// (Runa OBJECT on #714).
const STATUS_MARKERS = /[⏳✅⚠]/g;

// Rule-3 claim classes (truth lives with the owner — no public source can verify these).
// Conservative on purpose: false negatives are caught by Runa/the owner review; false
// positives cost only a PR-body section. Each entry: category + matcher.
const CLAIM_PATTERNS = [
  {
    category: 'superlative',
    re: /\b(?:the\s+)?(?:best|cheapest|lowest[- ]priced|lowest[- ]cost|most affordable|top[- ]rated|#1|number[- ]one)\b/gi,
  },
  {
    category: 'experience-figure',
    re: /\b(?:thousands|hundreds)(?:\s+of)?\b|\b\d+\+?\s+years\b/gi,
  },
  {
    category: 'third-party-categorical',
    re: /\b(?:better than|unlike|compared to|vs\.?)\s+(?:the\s+)?(?:ups|fedex|usps|post office|postal)\b|\b(?:the\s+)?(?:post office|ups|fedex|usps)\s+(?:does not|doesn't|won't|will not|never|can't|cannot)\b/gi,
  },
  {
    category: 'packing-guidance',
    re: /\b(?:we|our (?:team|staff|clerk|experts?))\s+(?:pack|wrap|crate|box|cushion)\w*\b|\bprofessional(?:ly)?\s+pack\w*\b/gi,
  },
  {
    category: 'turnaround-promise',
    re: /\b(?:in\s+)?under\s+(?:\d+|two|three|five|ten)\s+minutes\b|\b(?:two|three|five)[- ]minute\s+(?:fix|turnaround|setup|drop[- ]?off)\b|\bguaranteed\s+same[- ](?:hour|day)\b|\b(?:in|takes)\s+about\s+a\s+minute\b/gi,
  },
];

export function loadApprovedStoreClaims(root = DEFAULT_ROOT) {
  const manifestPath = path.join(root, 'content', 'approved-store-claims.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing canonical store claims manifest: ${manifestPath}`);
  }
  const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (
    !parsed.version ||
    !Array.isArray(parsed.approved_capabilities) ||
    !Array.isArray(parsed.forbidden_without_signoff)
  ) {
    throw new Error(`Invalid schema in ${manifestPath}`);
  }
  return parsed;
}

const ARTICLE_PATH = /^content\/articles\/.*\.md$/;

function stripFrontmatter(text) {
  if (!text.startsWith('---')) return text;
  const end = text.indexOf('\n---', 3);
  return end === -1 ? text : text.slice(end + 4);
}

/**
 * Extracts visible reader-facing copy for Rule-3 claim scanning:
 * markdown body PLUS frontmatter `quickAnswer` and `faqs` (question/answer).
 * Keeps SEO-only `title` / `description` / `keywords` excluded.
 * @param {string} raw
 * @returns {string}
 */
export function extractClaimScanText(raw) {
  try {
    const parsed = matter(raw);
    const parts = [];
    const data = parsed.data || {};
    if (typeof data.quickAnswer === 'string' && data.quickAnswer.trim()) {
      parts.push(data.quickAnswer);
    }
    if (Array.isArray(data.faqs)) {
      for (const item of data.faqs) {
        if (!item || typeof item !== 'object') continue;
        if (typeof item.question === 'string' && item.question.trim()) parts.push(item.question);
        if (typeof item.answer === 'string' && item.answer.trim()) parts.push(item.answer);
      }
    }
    parts.push(parsed.content || '');
    return parts.join('\n');
  } catch {
    return stripFrontmatter(raw);
  }
}

/**
 * Scans changed article files for Rule-3 claim classes and validates the PR body
 * carries a substantive Business Claims ledger when any are found.
 *
 * @param {Object} params
 * @param {string} [params.body] PR body text.
 * @param {string[]} [params.changedFiles] repo-relative changed file paths.
 * @param {(relPath: string) => string|null} [params.readFile] article content reader
 *        (injectable for tests). Defaults to reading from disk relative to params.root.
 * @param {string} [params.root] repo root for the default reader.
 */
export function checkOwnerClaims({
  body = '',
  changedFiles = [],
  readFile,
  root = process.cwd(),
} = {}) {
  const reader =
    readFile ||
    ((rel) => {
      const abs = path.join(root, rel);
      try {
        return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
      } catch {
        return null;
      }
    });

  const articleFiles = changedFiles.filter((f) => ARTICLE_PATH.test(f));
  if (articleFiles.length === 0) {
    return {
      success: true,
      applicable: false,
      message: `check-owner-claims: no content/articles/ changes (${changedFiles.length} files) — OK`,
    };
  }

  // Collect detected Rule-3 claims (deduped per file+category+match text).
  const detected = [];
  for (const rel of articleFiles) {
    const raw = reader(rel);
    if (raw == null) {
      // Changed article not readable (deleted or outside checkout) — nothing to scan.
      continue;
    }
    const content = extractClaimScanText(raw);
    for (const { category, re } of CLAIM_PATTERNS) {
      re.lastIndex = 0;
      const seen = new Set();
      for (const m of content.matchAll(re)) {
        const key = `${category}:${m[0].toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        detected.push({ file: rel, category, match: m[0].replace(/[<>]/g, '') });
      }
    }
  }

  if (detected.length === 0) {
    return {
      success: true,
      applicable: true,
      detectedCount: 0,
      message: `check-owner-claims: ${articleFiles.length} article file(s), no Rule-3 claim patterns detected — OK`,
    };
  }

  // Strip HTML comments BEFORE any section analysis: the PR template ships the
  // Business Claims heading live but its worked examples inside <!-- -->; counting
  // commented guidance would let an untouched template satisfy the gate (Runa
  // OBJECT on #714). Only uncommented, author-written text counts as a ledger —
  // including the heading itself: a heading that exists ONLY inside a comment is
  // NOT a section (Runa OBJECT on #716 — the pre-sanitization match fallback let
  // commented-heading + uncommented ledger text pass).
  const content = extractPRSection(body, HEADING);
  if (content === null) {
    return {
      success: false,
      applicable: true,
      reason: 'missing_section',
      detected,
      message: `PR touches article copy containing ${detected.length} Rule-3 business claim(s) but the body has no live "Business Claims" section (a heading inside an HTML comment does not count).`,
    };
  }

  if (content.length < MIN_SECTION_CHARS) {
    return {
      success: false,
      applicable: true,
      reason: 'hollow_section',
      contentLength: content.length,
      detected,
      message: `"Business Claims" section exists but is hollow (${content.length} chars, need ${MIN_SECTION_CHARS}). List every detected claim with its status.`,
    };
  }

  const markerCount = (content.match(STATUS_MARKERS) || []).length;
  if (markerCount < detected.length) {
    return {
      success: false,
      applicable: true,
      reason: 'under_marked',
      markerCount,
      detectedCount: detected.length,
      detected,
      message: `"Business Claims" section carries ${markerCount} status marker(s) for ${detected.length} detected claim(s). Every claim needs its own ⏳/✅/⚠️ line.`,
    };
  }

  return {
    success: true,
    applicable: true,
    detectedCount: detected.length,
    markerCount,
    detected,
    message: `check-owner-claims: ${detected.length} Rule-3 claim(s) detected, ledger present with ${markerCount} status marker(s) — OK`,
  };
}

function fail(result) {
  // Echo only gate-authored text; PR-derived strings arrive pre-sanitized (angle
  // brackets stripped) and are listed as category+match pairs, never raw body text.
  console.error(`❌ ${result.message}`);
  for (const d of result.detected || []) {
    console.error(`   - [${d.category}] "${d.match}" in ${d.file}`);
  }
  console.error(
    `   Add a "Business Claims — Rule 3 (owner sign-off required)" section to the PR body:`
  );
  console.error(
    `   one line per claim — quote, class, and status ⏳ awaiting Frank / ✅ approved <date> / ⚠️ softened-cut.`
  );
  console.error(`   See .github/pull_request_template.md and AGENTS.md rule 3.`);
  process.exit(1);
}

if (isMainModule(import.meta.url)) {
  parseScriptArgs({ allowPositionals: true, strict: false });
  const ctx = getPRContext();
  const result = checkOwnerClaims({ body: ctx.body, changedFiles: ctx.changedFiles });

  if (!result.success) {
    fail(result);
  } else {
    console.log(result.message);
    process.exit(0);
  }
}
