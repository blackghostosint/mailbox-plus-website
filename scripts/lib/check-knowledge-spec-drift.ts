import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import {
  AMBIGUITY_GAP_THRESHOLD,
  FALLBACK_RESPONSE,
  MINIMUM_SIMILARITY,
} from '../../knowledge/retrieval-core.js';
import {
  getTestStats,
  retrievalTests,
  type TestCase,
} from '../../knowledge/retrieval-test-suite.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

export type KBSchemaMap = Record<string, z.ZodObject<z.ZodRawShape>>;

export interface KnowledgeSpecDriftOptions {
  retrievalTestSpecPath?: string;
  knowledgeSpecPath?: string;
  mailbotTemplateSpecPath?: string;
  sourceOfTruthPath?: string;
  testCases?: TestCase[];
  minimumSimilarity?: number;
  ambiguityGapThreshold?: number;
  fallbackResponse?: string;
  schemas: KBSchemaMap;
}

export interface KnowledgeSpecDriftResult {
  success: boolean;
  errors: string[];
}

const CATEGORY_HEADINGS: Array<{ category: TestCase['category']; heading: string }> = [
  { category: 'direct_match', heading: '### A. Direct Match Tests' },
  { category: 'paraphrase', heading: '### B. Paraphrase Tests' },
  { category: 'ambiguous', heading: '### C. Ambiguous Tests' },
  { category: 'operational', heading: '### D. Operational Tests' },
  { category: 'out_of_scope', heading: '### E. Out-of-Scope Tests' },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeHoursText(value: string): string {
  return value
    .replace(/[\u2013\u2014-]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSection(content: string, headingPrefix: string, nextHeadingRegex: RegExp): string {
  const startIndex = content.indexOf(headingPrefix);
  if (startIndex === -1) return '';
  const afterHeading = content.slice(startIndex + headingPrefix.length);
  const nextMatch = nextHeadingRegex.exec(afterHeading);
  if (!nextMatch) return afterHeading;
  return afterHeading.slice(0, nextMatch.index);
}

export function extractCanonicalSaturdayHours(sourceOfTruthContent: string): string | null {
  const match = /\*\*Saturday:\*\*\s*`([^`]+)`/i.exec(sourceOfTruthContent);
  if (!match) return null;
  return normalizeHoursText(match[1]);
}

function validateRetrievalTestSpec(
  specPath: string,
  testCases: TestCase[],
  minimumSimilarity: number,
  ambiguityGapThreshold: number,
  fallbackResponse: string,
  errors: string[]
): void {
  if (!fs.existsSync(specPath)) {
    errors.push(`❌ Retrieval test spec not found at: ${specPath}`);
    return;
  }

  const content = fs.readFileSync(specPath, 'utf-8');
  const stats = getTestStats(testCases);

  // Check total test counts
  const matrixTotalMatch = /The test suite contains (\d+) test cases/i.exec(content);
  if (!matrixTotalMatch) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md is missing total test count ("The test suite contains <N> test cases")`
    );
  } else if (Number(matrixTotalMatch[1]) !== stats.total) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md Test Matrix reports ${matrixTotalMatch[1]} test cases, but retrieval-test-suite.ts defines ${stats.total}`
    );
  }

  const runnerTotalMatch = /Load all (\d+) test cases/i.exec(content);
  if (!runnerTotalMatch) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md is missing runner test count ("Load all <N> test cases")`
    );
  } else if (Number(runnerTotalMatch[1]) !== stats.total) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md Running the Tests section reports ${runnerTotalMatch[1]} test cases, but retrieval-test-suite.ts defines ${stats.total}`
    );
  }

  // Check per-category counts
  for (const { category, heading } of CATEGORY_HEADINGS) {
    const expectedCount = stats.byCategory[category] ?? 0;
    const section = extractSection(content, heading, /\n##?#? /);
    if (!section) {
      errors.push(`❌ RETRIEVAL_TEST_SPEC.md is missing category heading "${heading}"`);
      continue;
    }

    const countMatch = /\*\*Count:\*\*\s*(\d+)\s+tests?/i.exec(section);
    if (!countMatch) {
      errors.push(
        `❌ RETRIEVAL_TEST_SPEC.md section "${heading}" is missing "**Count:** <N> tests"`
      );
    } else if (Number(countMatch[1]) !== expectedCount) {
      errors.push(
        `❌ RETRIEVAL_TEST_SPEC.md section "${heading}" reports ${countMatch[1]} tests, but retrieval-test-suite.ts defines ${expectedCount} "${category}" tests`
      );
    }
  }

  // Check every test query is documented
  for (const tc of testCases) {
    if (!content.includes(`"${tc.query}"`)) {
      errors.push(`❌ RETRIEVAL_TEST_SPEC.md is missing test case query (${tc.id}): "${tc.query}"`);
    }
  }

  // Check MINIMUM_SIMILARITY constant value
  const minSimPattern = new RegExp(
    `MINIMUM_SIMILARITY\\s*=\\s*${escapeRegExp(String(minimumSimilarity))}(?!\\d)`
  );
  if (!minSimPattern.test(content)) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md must document MINIMUM_SIMILARITY = ${minimumSimilarity}`
    );
  }

  // Check AMBIGUITY_GAP_THRESHOLD constant value
  const ambiguityPattern = new RegExp(
    `AMBIGUITY_GAP_THRESHOLD\\s*=\\s*${escapeRegExp(String(ambiguityGapThreshold))}(?!\\d)`
  );
  if (!ambiguityPattern.test(content)) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md must document AMBIGUITY_GAP_THRESHOLD = ${ambiguityGapThreshold}`
    );
  }

  // Check FALLBACK_RESPONSE exact match
  if (!content.includes(fallbackResponse)) {
    errors.push(
      `❌ RETRIEVAL_TEST_SPEC.md does not contain canonical FALLBACK_RESPONSE: "${fallbackResponse}"`
    );
  }

  // Check Test Report Location section
  const reportSection = extractSection(content, '## Test Report Location', /\n## /);
  if (!reportSection) {
    errors.push(`❌ RETRIEVAL_TEST_SPEC.md is missing "## Test Report Location" section`);
  } else {
    if (!reportSection.includes('knowledge/RETRIEVAL_TEST_REPORT.md')) {
      errors.push(
        `❌ RETRIEVAL_TEST_SPEC.md Test Report Location must cite "knowledge/RETRIEVAL_TEST_REPORT.md"`
      );
    }
    if (reportSection.includes('knowledge/RETRIEVAL_TEST_SPEC.md')) {
      errors.push(
        `❌ RETRIEVAL_TEST_SPEC.md Test Report Location must not cite "knowledge/RETRIEVAL_TEST_SPEC.md" as the report output path`
      );
    }
  }
}

function validateKnowledgeSpec(specPath: string, schemas: KBSchemaMap, errors: string[]): void {
  if (!fs.existsSync(specPath)) {
    errors.push(`❌ Knowledge spec not found at: ${specPath}`);
    return;
  }

  const content = fs.readFileSync(specPath, 'utf-8');

  if (/Content Freeze Rule/i.test(content)) {
    errors.push(`❌ KNOWLEDGE_SPEC.md still contains stale "Content Freeze Rule"`);
  }

  for (const [schemaName, schema] of Object.entries(schemas)) {
    if (!content.includes(`\`${schemaName}\``)) {
      errors.push(`❌ KNOWLEDGE_SPEC.md is missing schema documentation for \`${schemaName}\``);
    }

    for (const fieldName of Object.keys(schema.shape)) {
      if (!content.includes(`\`${fieldName}\``)) {
        errors.push(
          `❌ KNOWLEDGE_SPEC.md is missing field \`${fieldName}\` from schema \`${schemaName}\``
        );
      }
    }
  }
}

function validateMailbotTemplateSpec(
  specPath: string,
  sourceOfTruthPath: string,
  fallbackResponse: string,
  errors: string[]
): void {
  if (!fs.existsSync(specPath)) {
    errors.push(`❌ Mail-bot response template spec not found at: ${specPath}`);
    return;
  }

  if (!fs.existsSync(sourceOfTruthPath)) {
    errors.push(`❌ Source of Truth doc not found at: ${sourceOfTruthPath}`);
    return;
  }

  const content = fs.readFileSync(specPath, 'utf-8');
  const sotContent = fs.readFileSync(sourceOfTruthPath, 'utf-8');

  if (/^\*\*Status:\*\*\s*Active\b/im.test(content)) {
    errors.push(
      `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md must not be marked "**Status:** Active" (no serverless chatbot handler exists)`
    );
  }

  if (!/^\*\*Status:\*\*.*(?:Draft|Inactive)/im.test(content)) {
    errors.push(
      `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md must clearly state Draft/Inactive status in its "**Status:**" header`
    );
  }

  if (content.includes('PROJECT_UPDATES.md')) {
    errors.push(
      `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md references missing file "PROJECT_UPDATES.md"`
    );
  }

  if (content.includes('parseRawAnswer') || content.includes('validateV1Response')) {
    errors.push(
      `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md references non-existent runtime helpers (parseRawAnswer/validateV1Response)`
    );
  }

  const canonicalSaturdayHours = extractCanonicalSaturdayHours(sotContent);
  if (!canonicalSaturdayHours) {
    errors.push(`❌ Unable to extract canonical Saturday hours from ${sourceOfTruthPath}`);
  } else {
    const saturdayLines = content
      .split(/\r?\n/)
      .filter((line) => /\bSaturday\b/i.test(line))
      .map(normalizeHoursText);

    if (saturdayLines.length === 0) {
      errors.push(
        `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md does not include Saturday store hours matching SOURCE_OF_TRUTH.md (${canonicalSaturdayHours})`
      );
    } else if (!saturdayLines.some((line) => line.includes(canonicalSaturdayHours))) {
      errors.push(
        `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md Saturday hours do not match canonical SOURCE_OF_TRUTH.md hours (${canonicalSaturdayHours})`
      );
    }
  }

  if (!content.includes(fallbackResponse)) {
    errors.push(
      `❌ MAILBOT_RESPONSE_TEMPLATE_SPEC.md does not contain canonical FALLBACK_RESPONSE: "${fallbackResponse}"`
    );
  }
}

export function checkKnowledgeSpecDrift(
  options: KnowledgeSpecDriftOptions
): KnowledgeSpecDriftResult {
  const retrievalTestSpecPath =
    options.retrievalTestSpecPath ?? path.resolve(ROOT, 'knowledge/RETRIEVAL_TEST_SPEC.md');
  const knowledgeSpecPath =
    options.knowledgeSpecPath ?? path.resolve(ROOT, 'knowledge/KNOWLEDGE_SPEC.md');
  const mailbotTemplateSpecPath =
    options.mailbotTemplateSpecPath ??
    path.resolve(ROOT, 'knowledge/MAILBOT_RESPONSE_TEMPLATE_SPEC.md');
  const sourceOfTruthPath =
    options.sourceOfTruthPath ?? path.resolve(ROOT, 'docs/SOURCE_OF_TRUTH.md');
  const testCases = options.testCases ?? retrievalTests;
  const minimumSimilarity = options.minimumSimilarity ?? MINIMUM_SIMILARITY;
  const ambiguityGapThreshold = options.ambiguityGapThreshold ?? AMBIGUITY_GAP_THRESHOLD;
  const fallbackResponse = options.fallbackResponse ?? FALLBACK_RESPONSE;

  const errors: string[] = [];

  validateRetrievalTestSpec(
    retrievalTestSpecPath,
    testCases,
    minimumSimilarity,
    ambiguityGapThreshold,
    fallbackResponse,
    errors
  );
  validateKnowledgeSpec(knowledgeSpecPath, options.schemas, errors);
  validateMailbotTemplateSpec(mailbotTemplateSpecPath, sourceOfTruthPath, fallbackResponse, errors);

  return {
    success: errors.length === 0,
    errors,
  };
}
