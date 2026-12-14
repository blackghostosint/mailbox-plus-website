import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ConfidenceSchema,
  ConstraintsSchema,
  EscalationSchema,
  KBEntrySchema,
  KBMetaSchema,
  KBSchema,
  SourceSchema,
} from '../../validate-kb.ts';
import {
  checkKnowledgeSpecDrift,
  extractCanonicalSaturdayHours,
} from '../check-knowledge-spec-drift.ts';

const REPO_SCHEMAS = {
  SourceSchema,
  ConfidenceSchema,
  ConstraintsSchema,
  EscalationSchema,
  KBEntrySchema,
  KBSchema,
  KBMetaSchema,
};

describe('checkKnowledgeSpecDrift', () => {
  let tmpDir: string;
  let retrievalSpecPath: string;
  let knowledgeSpecPath: string;
  let mailbotSpecPath: string;
  let sotPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-spec-drift-'));
    retrievalSpecPath = path.join(tmpDir, 'RETRIEVAL_TEST_SPEC.md');
    knowledgeSpecPath = path.join(tmpDir, 'KNOWLEDGE_SPEC.md');
    mailbotSpecPath = path.join(tmpDir, 'MAILBOT_RESPONSE_TEMPLATE_SPEC.md');
    sotPath = path.join(tmpDir, 'SOURCE_OF_TRUTH.md');

    fs.copyFileSync(path.resolve('knowledge/RETRIEVAL_TEST_SPEC.md'), retrievalSpecPath);
    fs.copyFileSync(path.resolve('knowledge/KNOWLEDGE_SPEC.md'), knowledgeSpecPath);
    fs.copyFileSync(path.resolve('knowledge/MAILBOT_RESPONSE_TEMPLATE_SPEC.md'), mailbotSpecPath);
    fs.copyFileSync(path.resolve('docs/SOURCE_OF_TRUTH.md'), sotPath);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('passes on the reconciled repository specifications', () => {
    const result = checkKnowledgeSpecDrift({ schemas: REPO_SCHEMAS });
    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('extracts canonical Saturday hours from SOURCE_OF_TRUTH.md', () => {
    const sotContent = fs.readFileSync(sotPath, 'utf-8');
    expect(extractCanonicalSaturdayHours(sotContent)).toBe('9:00 AM - 2:00 PM');
  });

  it('fails when total test count in RETRIEVAL_TEST_SPEC.md drifts', () => {
    const drifted = fs
      .readFileSync(retrievalSpecPath, 'utf-8')
      .replace('The test suite contains 28 test cases', 'The test suite contains 24 test cases');
    fs.writeFileSync(retrievalSpecPath, drifted, 'utf-8');

    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('reports 24 test cases'))).toBe(true);
  });

  it('fails when per-category test count in RETRIEVAL_TEST_SPEC.md drifts', () => {
    const drifted = fs
      .readFileSync(retrievalSpecPath, 'utf-8')
      .replace('**Count:** 10 tests', '**Count:** 6 tests');
    fs.writeFileSync(retrievalSpecPath, drifted, 'utf-8');

    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('Paraphrase Tests') && e.includes('6 tests'))).toBe(
      true
    );
  });

  it('fails when MINIMUM_SIMILARITY or AMBIGUITY_GAP_THRESHOLD drifts', () => {
    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      minimumSimilarity: 0.85,
      ambiguityGapThreshold: 0.15,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('MINIMUM_SIMILARITY = 0.85'))).toBe(true);
    expect(result.errors.some((e) => e.includes('AMBIGUITY_GAP_THRESHOLD = 0.15'))).toBe(true);
  });

  it('fails when FALLBACK_RESPONSE drifts', () => {
    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      fallbackResponse: 'Different fallback response.',
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(
      result.errors.filter((e) => e.includes('FALLBACK_RESPONSE')).length
    ).toBeGreaterThanOrEqual(2);
  });

  it('fails when Test Report Location cites RETRIEVAL_TEST_SPEC.md', () => {
    const drifted = fs
      .readFileSync(retrievalSpecPath, 'utf-8')
      .replace('knowledge/RETRIEVAL_TEST_REPORT.md', 'knowledge/RETRIEVAL_TEST_SPEC.md');
    fs.writeFileSync(retrievalSpecPath, drifted, 'utf-8');

    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('RETRIEVAL_TEST_REPORT.md'))).toBe(true);
  });

  it('fails when KNOWLEDGE_SPEC.md omits a schema field or reintroduces Content Freeze Rule', () => {
    const drifted =
      fs.readFileSync(knowledgeSpecPath, 'utf-8').replace(/`disallowedFollowups`/g, 'removed') +
      '\nContent Freeze Rule\n';
    fs.writeFileSync(knowledgeSpecPath, drifted, 'utf-8');

    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('disallowedFollowups'))).toBe(true);
    expect(result.errors.some((e) => e.includes('Content Freeze Rule'))).toBe(true);
  });

  it('fails when MAILBOT_RESPONSE_TEMPLATE_SPEC.md drifts in status, hours, or stale references', () => {
    const drifted = fs
      .readFileSync(mailbotSpecPath, 'utf-8')
      .replace(/\*\*Status:\*\*.*$/m, '**Status:** Active')
      .replace('Saturday 9:00 AM - 2:00 PM', 'Saturday 10 AM to 3 PM')
      .concat('\nLogged in PROJECT_UPDATES.md via parseRawAnswer()\n');
    fs.writeFileSync(mailbotSpecPath, drifted, 'utf-8');

    const result = checkKnowledgeSpecDrift({
      retrievalTestSpecPath: retrievalSpecPath,
      knowledgeSpecPath,
      mailbotTemplateSpecPath: mailbotSpecPath,
      sourceOfTruthPath: sotPath,
      schemas: REPO_SCHEMAS,
    });

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('**Status:** Active'))).toBe(true);
    expect(result.errors.some((e) => e.includes('Saturday hours'))).toBe(true);
    expect(result.errors.some((e) => e.includes('PROJECT_UPDATES.md'))).toBe(true);
    expect(result.errors.some((e) => e.includes('parseRawAnswer'))).toBe(true);
  });
});
