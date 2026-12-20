#!/usr/bin/env node
/**
 * Article workflow paperwork gate (Rule 6).
 *
 * Ensures any PR adding or modifying `content/articles/` carries BOTH:
 *   1. A `.factchecks/` receipt reference (or explicit `fact-check receipt`)
 *   2. A recorded passing copy review score (`Copy review score: NN/100 PASS` or `NN/100`)
 *      meeting or exceeding `minScore` (default 50, matching `DEFAULT_MIN_SCORE = 50` sanity floor).
 *
 * Pure deletion PRs (`fileStatuses` marking all touched articles `'removed'`) are exempt.
 */

import path from 'node:path';
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import { getPRContext, parsePRCliArgs, sanitizePRBody } from './pr-utils.mjs';

export const DEFAULT_MIN_SCORE = 50;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {Object} [options]
 * @param {string} [options.body]
 * @param {string[]} [options.changedFiles]
 * @param {Record<string,string> | null} [options.fileStatuses]
 * @param {number} [options.minScore]
 */
export function checkArticlePaperwork({
  body = '',
  changedFiles = [],
  fileStatuses = null,
  minScore = DEFAULT_MIN_SCORE,
} = {}) {
  const touched = changedFiles.filter((f) => f.trim().startsWith('content/articles/'));
  if (touched.length === 0) {
    return {
      success: true,
      reason: 'not_applicable',
      score: null,
      message: 'article-paperwork (Rule 6): PR does not touch content/articles/ — not applicable',
    };
  }

  const nonDeleted = fileStatuses
    ? touched.filter((f) => fileStatuses[f.trim()] !== 'removed')
    : touched;
  if (nonDeleted.length === 0) {
    return {
      success: true,
      reason: 'deletions_only',
      score: null,
      message: 'article-paperwork (Rule 6): pure article deletion — paperwork not required',
    };
  }

  const clean = sanitizePRBody(body);
  const slugs = [...new Set(nonDeleted.map((f) => path.basename(f.trim(), '.md')).filter(Boolean))];

  if (slugs.length > 1) {
    const missingReceipts = slugs.filter((slug) => {
      const esc = escapeRegExp(slug);
      return !new RegExp(
        `(?:\\.factchecks?\\/${esc}\\.(?:factcheck\\.md|sources\\.json)|\\b${esc}\\.factcheck\\.md\\b)`,
        'i'
      ).test(clean);
    });
    if (missingReceipts.length > 0) {
      return {
        success: false,
        reason: 'missing_receipt',
        score: null,
        message: `article-paperwork (Rule 6): multi-article PR is missing per-slug .factchecks/<slug>.factcheck.md receipt reference(s) for: ${missingReceipts.join(', ')}.`,
      };
    }

    const lines = clean.split(/\r?\n/);
    const perSlugScores = [];
    const missingOrLowScores = [];
    for (const slug of slugs) {
      const esc = escapeRegExp(slug);
      const slugRe = new RegExp(`\\b${esc}(?:\\.md)?\\b`, 'i');
      const lineScores = [];
      for (const ln of lines) {
        if (!slugRe.test(ln)) continue;
        // Reject shared lines naming 2+ changed slugs so one score cannot cover multiple articles
        const matchedSlugsOnLine = slugs.filter((s) =>
          new RegExp(`\\b${escapeRegExp(s)}(?:\\.md)?\\b`, 'i').test(ln)
        );
        if (matchedSlugsOnLine.length !== 1) continue;
        const sm =
          ln.match(
            /(?:copy\s*(?:review\s*)?score|review\s+feedback)\s*[:=(]\s*(100|[1-9][0-9])\b/i
          ) || ln.match(/\b(100|[1-9][0-9])\s*\/\s*100\b/i);
        if (sm) lineScores.push(Number(sm[1]));
      }
      const best = lineScores.length > 0 ? Math.max(...lineScores) : null;
      if (best === null || best < minScore) {
        missingOrLowScores.push(`${slug}${best !== null ? ` (${best}/100)` : ''}`);
      } else {
        perSlugScores.push(best);
      }
    }
    if (missingOrLowScores.length > 0) {
      return {
        success: false,
        reason: 'missing_or_low_score',
        score: null,
        message: `article-paperwork (Rule 6): multi-article PR requires a per-slug passing score >= ${minScore} on each article line; missing or low for: ${missingOrLowScores.join(', ')}.`,
      };
    }
    const minObserved = Math.min(...perSlugScores);
    return {
      success: true,
      reason: 'verified',
      score: minObserved,
      message: `article-paperwork (Rule 6): verified per-slug receipt references and copy review scores for ${slugs.length} articles (min ${minObserved}/100)`,
    };
  }

  const hasReceipt = /\.factchecks?\/|fact-?check\s+receipt/i.test(clean);
  if (!hasReceipt) {
    return {
      success: false,
      reason: 'missing_receipt',
      score: null,
      message:
        'article-paperwork (Rule 6): PR touches content/articles/ but PR body is missing a `.factchecks/<slug>.factcheck.md` receipt reference.',
    };
  }

  const m1 = clean.match(
    /(?:copy\s*(?:review\s*)?score|review\s+feedback)\s*[:=(]\s*(100|[1-9][0-9])\b/i
  );
  const m2 = clean.match(/\b(100|[1-9][0-9])\s*\/\s*100\b/i);
  const score = m1 ? Number(m1[1]) : m2 ? Number(m2[1]) : null;

  if (score === null || score < minScore) {
    return {
      success: false,
      reason: 'missing_or_low_score',
      score,
      message: `article-paperwork (Rule 6): PR touches content/articles/ but PR body lacks a passing copy review score >= ${minScore} (record literal line: Copy review score: NN/100 PASS).`,
    };
  }

  return {
    success: true,
    reason: 'verified',
    score,
    message: `article-paperwork (Rule 6): verified receipt reference and copy review score (${score}/100)`,
  };
}

if (isMainModule(import.meta.url)) {
  parseScriptArgs({ allowPositionals: true, strict: false });
  const { positional } = parsePRCliArgs(process.argv);
  const ctx = getPRContext(positional, process.env);
  const res = checkArticlePaperwork({
    body: ctx.body,
    changedFiles: ctx.changedFiles,
    fileStatuses: ctx.fileStatuses,
  });
  if (!res.success) {
    console.error(`❌ ${res.message}`);
    process.exit(1);
  }
  console.log(`✅ ${res.message}`);
}
