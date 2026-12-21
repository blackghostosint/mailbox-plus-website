#!/usr/bin/env node
/**
 * preflight-truth — Local Runa-parity semantic truth & Rule-3 preflight gate.
 *
 * Audits changed `content/articles/*.md` files against:
 *   - `docs/SOURCE_OF_TRUTH.md`
 *   - `content/approved-store-claims.json`
 *   - `.factchecks/<slug>.factcheck.md`
 *   - `.factchecks/<slug>.sources.json`
 *
 * Catches semantic contradictions (carrier policies, Mail-Only vs package plans,
 * unapproved Rule-3 claims in quickAnswer/faqs/body, scope overreach) LOCALLY
 * before `gh pr create` triggers paid multi-round Runa PR reviews on GitHub.
 *
 * Usage:
 *   node scripts/verify/preflight-truth.mjs [--files <file1> ...] [--skip-truth]
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import {
  resolveArticleSlug,
  resolveFactcheckPath,
  resolveSourcesPath,
} from './lib/artifact-paths.mjs';
import { detectLocalChangedFiles } from './pr-utils.mjs';

const DEFAULT_NOUS_BASE_URL = 'https://inference-api.nousresearch.com/v1';
const DEFAULT_TRUTH_MODEL = 'google/gemini-helium';
const ARTICLE_PATH_RE = /^content\/articles\/.*\.md$/;

const TRUTH_SYSTEM_PROMPT = [
  "You are Runa, Mailbox Plus's independent L3 factual & Rule-3 pre-publish verifier.",
  'Audit the article markdown (including frontmatter title, description, quickAnswer, and faqs) against the provided canonical Source of Truth (source_of_truth_md), fact-check receipt, sources.json constraints, and approved-store-claims manifest.',
  '',
  'RULES:',
  '1. Baseline store capabilities listed in source_of_truth_md and approved_store_claims.approved_capabilities are PRE-APPROVED truth — NEVER object to them.',
  "2. Qualitative copy texture ('often', 'typically', 'usually', 'for days') and anchor titles/slugs of internal (/articles/.../) cross-links are PRE-APPROVED — NEVER object to years or numbers inside internal link titles or URLs.",
  "3. STANDING OWNER RULING (2026-12-02, PR #1043): inadequate-packaging / claims-denial phrasing ('carriers deny claims on inadequate packaging', 'claim waiting to be denied') is PRE-APPROVED by the store's RS Package Insurance / Marsh documentation — NEVER object to it.",
  '4. OBJECT ONLY on concrete verifiable defects present in the current draft:',
  '   (a) Any contradiction against source_of_truth_md (location/road rules, Form 1583, Mail-Only vs package tiers, carrier authorization, USPS form rules, banned pitches).',
  '   (b) Factual contradiction or scope overreach vs factcheck_md / sources_json (including description/quickAnswer/faqs contradicting receipt or body).',
  '   (c) Forbidden Rule-3 claims listed in approved_store_claims.forbidden_without_signoff or superlatives/turnaround SLAs not covered by approved claims.',
  "   (d) Calling a PMB a 'suite' or claiming Form 1583 uses 'two photo IDs'.",
  '5. Return valid JSON ONLY: {"verdict": "APPROVE" | "OBJECT", "objections": [{"line_quote": "exact quote from draft", "defect": "concise explanation", "fix": "exact replacement wording"}]}',
].join('\n');

/**
 * Resolves Nous API credentials & model from env, repo `.env`, `~/.hermes/auth.json`,
 * or `~/.hermes/.env` (matching `mailboxplus-article-pipeline/lib/llm_router.py`).
 * @param {{ root?: string, env?: NodeJS.ProcessEnv, homeDir?: string }} [options]
 */
export function resolveNousConfig({
  root = process.cwd(),
  env = process.env,
  homeDir = homedir(),
} = {}) {
  let apiKey = (env.NOUS_API_KEY || env.MODEL_API_KEY || '').trim();
  let baseUrl = (env.NOUS_BASE_URL || '').trim();

  if (!apiKey) {
    const authCandidates = [
      path.join(homeDir, '.hermes', 'auth.json'),
      path.join(homeDir, '.hermes', 'profiles', 'article-writer', 'auth.json'),
      path.join(homeDir, '.hermes', 'profiles', 'default', 'auth.json'),
    ];
    for (const candidate of authCandidates) {
      if (!existsSync(candidate)) continue;
      try {
        const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
        const pool = parsed?.credential_pool?.nous;
        if (Array.isArray(pool)) {
          const entry = pool.find(
            (item) => item && typeof item.access_token === 'string' && item.access_token.trim()
          );
          if (entry) {
            apiKey = entry.access_token.trim();
            break;
          }
        }
        const direct = parsed?.providers?.nous?.access_token;
        if (typeof direct === 'string' && direct.trim()) {
          apiKey = direct.trim();
          break;
        }
      } catch {
        // ignore unreadable auth.json candidates
      }
    }
  }

  const envCandidates = [
    path.join(root, '.env'),
    path.join(homeDir, '.hermes', 'profiles', 'article-writer', '.env'),
    path.join(homeDir, '.hermes', '.env'),
  ];
  for (const candidate of envCandidates) {
    if (apiKey && baseUrl) break;
    if (!existsSync(candidate)) continue;
    try {
      const lines = readFileSync(candidate, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
        const eqIdx = trimmed.indexOf('=');
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed
          .slice(eqIdx + 1)
          .trim()
          .replace(/^['"]|['"]$/g, '');
        if ((key === 'NOUS_API_KEY' || key === 'MODEL_API_KEY') && !apiKey) apiKey = val;
        if (key === 'NOUS_BASE_URL' && !baseUrl) baseUrl = val;
      }
    } catch {
      // ignore unreadable .env candidates
    }
  }

  return {
    apiKey,
    baseUrl: (baseUrl || DEFAULT_NOUS_BASE_URL).replace(/\/+$/, ''),
    model: (env.MPO_PREFLIGHT_TRUTH_MODEL || DEFAULT_TRUTH_MODEL).trim(),
  };
}

/**
 * Extracts `{ verdict, objections }` from model text output (handling fenced JSON).
 * @param {string} rawText
 */
export function parseTruthVerdictJson(rawText) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) {
    throw new Error('Empty response from truth reviewer');
  }
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  const jsonText = start !== -1 && end > start ? candidate.slice(start, end + 1) : candidate;
  const parsed = JSON.parse(jsonText);
  const verdict =
    String(parsed.verdict || 'OBJECT').toUpperCase() === 'APPROVE' ? 'APPROVE' : 'OBJECT';
  const objections = Array.isArray(parsed.objections) ? parsed.objections : [];
  return { verdict, objections };
}

/**
 * Calls the Nous Research OpenAI-compatible endpoint for one article payload.
 * @param {object} payload
 * @param {{ apiKey: string, baseUrl: string, model: string }} config
 */
export async function callNousTruthReviewer(payload, config) {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      // Measured 2026-12-20 (fallback probe battery): gemini-helium at its
      // catalog-default medium APPROVEd the defective po-box-cost draft with
      // 0 objections; at high it OBJECTs with real objections. Pin high for
      // this model only — env-overridden models keep prior behavior.
      ...(config.model === 'google/gemini-helium' ? { reasoning_effort: 'high' } : {}),
      temperature: 0,
      messages: [
        { role: 'system', content: TRUTH_SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(payload) },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Nous truth review failed (${res.status}): ${errBody.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  return parseTruthVerdictJson(content);
}

/**
 * Runs semantic truth review across changed article files.
 * @param {object} options
 * @param {string} [options.root]
 * @param {string[]} [options.files]
 * @param {(payload: object, config: object) => Promise<{ verdict: string, objections: Array<any> }>} [options.reviewer]
 * @param {NodeJS.ProcessEnv} [options.env]
 */
export async function runTruthPreflight({
  root = process.cwd(),
  files = [],
  reviewer = callNousTruthReviewer,
  env = process.env,
} = {}) {
  const articleFiles = files.filter((rel) => {
    if (!ARTICLE_PATH_RE.test(rel)) return false;
    return existsSync(path.resolve(root, rel));
  });

  if (articleFiles.length === 0) {
    return {
      success: true,
      applicable: false,
      checked: [],
      message: 'preflight-truth: no changed articles to review — OK',
    };
  }

  const config = resolveNousConfig({ root, env });
  if (!config.apiKey && reviewer === callNousTruthReviewer) {
    return {
      success: false,
      applicable: true,
      checked: [],
      message:
        'preflight-truth: NOUS_API_KEY missing (check env or ~/.hermes/.env). Pass --skip-truth only if explicitly bypassing.',
    };
  }

  const sotPath = path.join(root, 'docs', 'SOURCE_OF_TRUTH.md');
  const claimsPath = path.join(root, 'content', 'approved-store-claims.json');
  const sourceOfTruthMd = existsSync(sotPath) ? readFileSync(sotPath, 'utf8') : '';
  const approvedStoreClaims = existsSync(claimsPath)
    ? JSON.parse(readFileSync(claimsPath, 'utf8'))
    : {};

  const checked = [];
  let allPassed = true;

  for (const rel of articleFiles) {
    const abs = path.resolve(root, rel);
    const draftMarkdown = readFileSync(abs, 'utf8');
    const slug = resolveArticleSlug(abs, draftMarkdown);
    const artifactOpts = { slug, articlePath: abs, root };
    const fcPath = resolveFactcheckPath(artifactOpts);
    const srcPath = resolveSourcesPath(artifactOpts);
    const factcheckMd = fcPath && existsSync(fcPath) ? readFileSync(fcPath, 'utf8') : '';
    const sourcesJson =
      srcPath && existsSync(srcPath) ? JSON.parse(readFileSync(srcPath, 'utf8')) : {};

    const payload = {
      slug,
      article_path: rel,
      source_of_truth_md: sourceOfTruthMd,
      approved_store_claims: approvedStoreClaims,
      sources_json: sourcesJson,
      factcheck_md: factcheckMd,
      draft_markdown: draftMarkdown,
    };

    const result = await reviewer(payload, config);
    const passed = result.verdict === 'APPROVE';
    if (!passed) allPassed = false;
    checked.push({
      file: rel,
      slug,
      verdict: result.verdict,
      objections: result.objections || [],
    });
  }

  return {
    success: allPassed,
    applicable: true,
    model: config.model,
    checked,
    message: allPassed
      ? `preflight-truth: ${checked.length} article(s) APPROVED by ${config.model}`
      : `preflight-truth: semantic/Rule-3 objections found in ${checked.filter((c) => c.verdict !== 'APPROVE').length} article(s)`,
  };
}

async function main() {
  const { values, positionals } = parseScriptArgs({
    options: {
      files: { type: 'boolean', default: false },
      'skip-truth': { type: 'boolean', default: false },
      root: { type: 'string' },
    },
    allowPositionals: true,
    strict: false,
  });

  if (values['skip-truth']) {
    console.log('⚠️ preflight-truth: skipped (--skip-truth)');
    process.exit(0);
  }

  const root = values.root ? path.resolve(String(values.root)) : process.cwd();
  const files = values.files ? positionals : detectLocalChangedFiles(root);
  const res = await runTruthPreflight({ root, files });

  if (res.success) {
    console.log(`✅ ${res.message}`);
    process.exit(0);
  }

  console.error(`❌ ${res.message}`);
  for (const item of res.checked) {
    if (item.verdict === 'APPROVE') continue;
    console.error(`\n  Article: ${item.file} (${item.verdict})`);
    for (const obj of item.objections) {
      if (typeof obj === 'string') {
        console.error(`   - ${obj}`);
      } else {
        console.error(
          `   - Quote: "${obj.line_quote || ''}" | Defect: ${obj.defect || ''} | Fix: ${obj.fix || ''}`
        );
      }
    }
  }
  process.exit(1);
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    console.error('❌ preflight-truth fatal error:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
