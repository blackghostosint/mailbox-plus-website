#!/usr/bin/env node

/**
 * Micro-Problem Governance Audit Script
 *
 * Purpose: Analyze micro-problem pages against governance signals
 * Authority: MICRO_PROBLEM_GOVERNANCE.md
 * Frequency: Quarterly (every 90 days)
 *
 * Usage:
 *   tsx scripts/audit-micro-problems.ts --search-console=path/to/search-console.csv
 *
 * Outputs:
 *   - Console report of all pages
 *   - Audit report markdown file
 *   - List of recommended actions (DELETE, MERGE, REWRITE, KEEP)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Service } from '../astro/src/types/services.ts';
import { isMainModule, parseScriptArgs } from './lib/cli-utils.ts';
import { loadMicroProblems } from './lib/micro-problems-loader.ts';

// ============================================================================
// TYPES
// ============================================================================

export type AuditableService = Pick<Service, 'id' | 'slug'> & Partial<Service>;

export interface SearchConsolePageData {
  url?: string;
  clicks: number;
  impressions: number;
  ctr?: number;
  position?: number;
  slug?: string;
}

export type SearchConsoleDataMap = Record<string, SearchConsolePageData>;

export interface StaffFeedbackEntry {
  pageId?: string;
  feedback?: string;
  confusion?: boolean;
  falseExpectations?: boolean;
  notes?: string;
}

export type StaffFeedbackMap = Record<string, StaffFeedbackEntry>;

export interface DuplicateTarget {
  id: string;
  slug: string;
  serviceName?: string;
}

export interface SignalEvaluation {
  signal: string;
  name?: string;
  pass: boolean;
  fail?: boolean;
  reason?: string;
  data?: SearchConsolePageData;
  hasFeedback?: boolean;
  feedback?: StaffFeedbackEntry;
  duplicates?: DuplicateTarget[];
}

export type DecisionAction = 'DELETE' | 'MERGE' | 'REWRITE' | 'KEEP';

export interface AuditDecision {
  action: DecisionAction;
  reason: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  signals: SignalEvaluation[];
  note?: string;
  mergeTargets?: DuplicateTarget[];
}

export interface AuditResult {
  service: AuditableService;
  signals?: SignalEvaluation[];
  decision: AuditDecision;
}

// ============================================================================
// CONFIGURATION
// ============================================================================

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const AUDIT_DIR = path.join(SCRIPT_DIR, 'audits');
const SEARCH_CONSOLE_DIR = path.join(AUDIT_DIR, 'search-console-data');
const REPORTS_DIR = path.join(AUDIT_DIR, 'reports');
const STAFF_FEEDBACK_DIR = path.join(AUDIT_DIR, 'staff-feedback');
const CONFIG_DIR = path.resolve(SCRIPT_DIR, '../astro/src/config/micro-problems');

function ensureAuditDirectories(): void {
  [AUDIT_DIR, SEARCH_CONSOLE_DIR, REPORTS_DIR, STAFF_FEEDBACK_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

ensureAuditDirectories();

// ============================================================================
// CSV PARSING FOR GOOGLE SEARCH CONSOLE
// ============================================================================

export function parseSearchConsoleCSV(filePath: string): SearchConsoleDataMap {
  console.log(`📊 Parsing Search Console data from: ${filePath}\n`);

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const lines = fileContent.split('\n').filter((line) => line.trim());

  if (lines.length < 2) {
    console.warn('⚠️  CSV file appears to be empty or has no data rows');
    return {};
  }

  // Parse header
  const header = parseCSVLine(lines[0]);
  const pageIdx = header.findIndex((h) => h.toLowerCase().includes('page'));
  const clicksIdx = header.findIndex((h) => h.toLowerCase().includes('click'));
  const impressionsIdx = header.findIndex((h) => h.toLowerCase().includes('impression'));
  const ctrIdx = header.findIndex(
    (h) => h.toLowerCase().includes('ctr') || h.toLowerCase().includes('click-through')
  );
  const positionIdx = header.findIndex(
    (h) => h.toLowerCase().includes('position') || h.toLowerCase().includes('rank')
  );

  if (pageIdx === -1 || clicksIdx === -1 || impressionsIdx === -1) {
    console.error('❌ Error: CSV must have Page, Clicks, and Impressions columns');
    process.exit(1);
  }

  const data: SearchConsoleDataMap = {};

  for (let i = 1; i < lines.length; i++) {
    const row = parseCSVLine(lines[i]);
    if (row.length < header.length) continue;

    const pageUrl = row[pageIdx].trim();
    const clicks = parseFloat(row[clicksIdx]) || 0;
    const impressions = parseFloat(row[impressionsIdx]) || 0;
    const ctr = ctrIdx !== -1 ? parseFloat(row[ctrIdx]) || 0 : 0;
    const position = positionIdx !== -1 ? parseFloat(row[positionIdx]) || 0 : 0;

    // Extract slug from URL (handle full URLs or just paths)
    let slug = pageUrl;
    if (slug.includes('://')) {
      const urlObj = new URL(pageUrl);
      slug = urlObj.pathname;
    }

    // Remove trailing slash
    slug = slug.replace(/\/$/, '');

    data[slug] = {
      url: pageUrl,
      clicks,
      impressions,
      ctr,
      position,
      slug,
    };
  }

  console.log(`  Loaded ${Object.keys(data).length} page records\n`);
  return data;
}

export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result.map((v) => v.replace(/^"(.*)"$/, '$1'));
}

// ============================================================================
// LOAD MICRO-PROBLEMS CONFIG FROM SHARED LOADER
// ============================================================================

export async function loadMicroProblemsConfig(configDir: string = CONFIG_DIR): Promise<Service[]> {
  console.log('📦 Loading micro-problems configuration from TypeScript files...\n');

  const microProblems = await loadMicroProblems(configDir);
  const slugSet = new Set<string>();
  const idSet = new Set<string>();

  // Validate uniqueness
  microProblems.forEach((mp) => {
    if (idSet.has(mp.id)) {
      console.warn(`  ⚠️  Duplicate ID found: ${mp.id}`);
    }
    if (slugSet.has(mp.slug)) {
      console.warn(`  ⚠️  Duplicate slug found: ${mp.slug}`);
    }
    idSet.add(mp.id);
    slugSet.add(mp.slug);
  });

  console.log(`  Found ${microProblems.length} micro-problem pages to audit\n`);
  return microProblems;
}

// ============================================================================
// LOAD STAFF FEEDBACK
// ============================================================================

export function loadStaffFeedback(feedbackDir: string = STAFF_FEEDBACK_DIR): StaffFeedbackMap {
  const feedback: StaffFeedbackMap = {};

  if (!fs.existsSync(feedbackDir)) {
    console.log('  ℹ️  No staff feedback directory found (optional)\n');
    return feedback;
  }

  const files = fs.readdirSync(feedbackDir).filter((f) => f.endsWith('.json'));

  files.forEach((file) => {
    try {
      const content = fs.readFileSync(path.join(feedbackDir, file), 'utf-8');
      const data = JSON.parse(content) as StaffFeedbackEntry;

      if (data.pageId && data.feedback) {
        feedback[data.pageId] = data;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.log(`  ⚠️  Error reading feedback file ${file}: ${message}`);
    }
  });

  console.log(`  Loaded ${Object.keys(feedback).length} staff feedback entries\n`);
  return feedback;
}

// ============================================================================
// SIGNAL EVALUATION
// ============================================================================

export function evaluateSignalA(
  service: AuditableService,
  searchData: SearchConsoleDataMap
): SignalEvaluation {
  // Signal A: Search Console Performance
  // FAIL: 0 impressions OR impressions > 0 but clicks = 0

  const slug = service.slug;
  const pageData: SearchConsolePageData = searchData[slug] || {
    url: '',
    clicks: 0,
    impressions: 0,
    ctr: 0,
    position: 0,
  };

  const hasImpressions = pageData.impressions > 0;
  const hasClicks = pageData.clicks > 0;

  const fail = !hasImpressions || (hasImpressions && !hasClicks);

  let reason = '';
  if (!hasImpressions) {
    reason = '0 impressions in last 90 days';
  } else if (!hasClicks) {
    reason = `Impressions exist (${pageData.impressions}) but 0 clicks`;
  } else {
    const position = pageData.position ?? 0;
    reason = `${pageData.impressions} impressions, ${pageData.clicks} clicks, position ${position.toFixed(1)}`;
  }

  return {
    signal: 'A',
    name: 'Search Console Performance',
    pass: !fail,
    fail,
    data: pageData,
    reason,
  };
}

export function evaluateSignalB(
  service: AuditableService,
  staffFeedback: StaffFeedbackMap
): SignalEvaluation {
  // Signal B: User Intent Reality
  // FAIL if staff reports confusion, false expectations, or increased friction

  const feedback = staffFeedback[service.id];

  if (!feedback) {
    return {
      signal: 'B',
      name: 'User Intent Reality',
      pass: true,
      fail: false,
      reason: 'No staff feedback recorded (assumed PASS)',
      hasFeedback: false,
    };
  }

  const hasNegativeFeedback =
    feedback.feedback === 'negative' ||
    feedback.confusion === true ||
    feedback.falseExpectations === true;

  return {
    signal: 'B',
    name: 'User Intent Reality',
    pass: !hasNegativeFeedback,
    fail: hasNegativeFeedback,
    reason: hasNegativeFeedback
      ? `Staff feedback: ${feedback.notes || 'Negative feedback reported'}`
      : `Staff feedback: ${feedback.notes || 'Positive feedback'}`,
    hasFeedback: true,
    feedback,
  };
}

export function evaluateSignalC(
  service: AuditableService,
  allServices: readonly AuditableService[]
): SignalEvaluation {
  // Signal C: Intent Overlap
  // FAIL: Two pages share the same intentKey

  if (!service.intentKey) {
    return {
      signal: 'C',
      name: 'Intent Overlap',
      pass: true,
      fail: false,
      reason: 'No intentKey defined (assumed unique)',
    };
  }

  const duplicates = allServices.filter(
    (s) => s.id !== service.id && s.intentKey && s.intentKey === service.intentKey
  );

  const hasDuplicates = duplicates.length > 0;

  return {
    signal: 'C',
    name: 'Intent Overlap',
    pass: !hasDuplicates,
    fail: hasDuplicates,
    reason: hasDuplicates
      ? `Duplicate intentKey "${service.intentKey}" found in: ${duplicates.map((d) => d.id).join(', ')}`
      : `Unique intentKey "${service.intentKey}"`,
    duplicates: duplicates.map((d) => ({
      id: d.id,
      slug: d.slug,
      serviceName: d.serviceName,
    })),
  };
}

// ============================================================================
// DECISION MATRIX
// ============================================================================

export function makeDecision(
  _service: AuditableService,
  signals: SignalEvaluation[],
  _allServices: readonly AuditableService[]
): AuditDecision {
  const signalA = signals.find((s) => s.signal === 'A');
  const signalB = signals.find((s) => s.signal === 'B');
  const signalC = signals.find((s) => s.signal === 'C');

  // DELETE IF: Signal A FAIL (0 impressions) AND Signal C FAIL (intent overlap)
  if (signalA?.fail && signalC?.fail) {
    return {
      action: 'DELETE',
      reason: 'No impressions + Intent overlap with better-performing page',
      confidence: 'HIGH',
      signals,
    };
  }

  // DELETE IF: Signal A FAIL (0 impressions) - no search visibility
  if (signalA?.fail && signalA.data?.impressions === 0) {
    return {
      action: 'DELETE',
      reason: '0 impressions in last 90 days - page has no search visibility',
      confidence: 'HIGH',
      signals,
    };
  }

  // DELETE IF: Signal A FAIL (0 clicks despite impressions) AND Signal B FAIL
  if (signalA?.fail && signalB?.fail) {
    return {
      action: 'DELETE',
      reason: 'No clicks despite impressions + Staff reports confusion/false expectations',
      confidence: 'HIGH',
      signals,
    };
  }

  // MERGE IF: Intent overlap exists (Signal C FAIL)
  if (signalC?.fail) {
    const duplicates = signalC.duplicates || [];
    return {
      action: 'MERGE',
      reason: `Intent overlap detected with ${duplicates.map((d) => d.id).join(', ')}`,
      confidence: 'MEDIUM',
      signals,
      note: 'Review which page performs better and merge weaker into stronger',
      mergeTargets: duplicates,
    };
  }

  // REWRITE IF: Has impressions but 0 clicks (Signal A FAIL but has impressions)
  if (signalA?.fail && (signalA.data?.impressions ?? 0) > 0 && signalA.data?.clicks === 0) {
    return {
      action: 'REWRITE',
      reason: `Impressions (${signalA.data.impressions}) but 0 clicks - title/meta may be misleading`,
      confidence: 'MEDIUM',
      signals,
      note: 'Review and rewrite heroTitle, heroSubtitle, metaDescription to better match user intent',
    };
  }

  // REWRITE IF: Traffic exists (Signal A PASS) but Signal B FAIL
  if (signalA?.pass && signalB?.fail) {
    return {
      action: 'REWRITE',
      reason: 'Has traffic but staff reports confusion or false expectations',
      confidence: 'MEDIUM',
      signals,
      note: 'Clarify heroTitle, heroSubtitle, metaDescription to set correct expectations',
    };
  }

  // KEEP: Default - passes all automated signals
  return {
    action: 'KEEP',
    reason: 'Passes all automated signals',
    confidence: 'HIGH',
    signals,
  };
}

// ============================================================================
// GENERATE AUDIT REPORT
// ============================================================================

export function generateAuditReport(
  auditResults: readonly AuditResult[],
  reportsDir: string = REPORTS_DIR
): string {
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().split('T')[0];
  const quarter = `Q${Math.ceil((new Date().getMonth() + 1) / 3)}`;
  const reportFileName = `${timestamp}-${quarter}-micro-problem-audit.md`;
  const reportPath = path.join(reportsDir, reportFileName);

  let report = `# Micro-Problem Page Governance Audit\n\n`;
  report += `**Date**: ${timestamp}\n`;
  report += `**Quarter**: ${quarter}\n`;
  report += `**Total Pages Audited**: ${auditResults.length}\n\n`;

  // Summary
  const summary = {
    DELETE: auditResults.filter((r) => r.decision.action === 'DELETE').length,
    MERGE: auditResults.filter((r) => r.decision.action === 'MERGE').length,
    REWRITE: auditResults.filter((r) => r.decision.action === 'REWRITE').length,
    KEEP: auditResults.filter((r) => r.decision.action === 'KEEP').length,
  };

  report += `## Summary\n\n`;
  report += `- ❌ **DELETE**: ${summary.DELETE}\n`;
  report += `- 🔀 **MERGE**: ${summary.MERGE}\n`;
  report += `- ✏️ **REWRITE**: ${summary.REWRITE}\n`;
  report += `- ✅ **KEEP**: ${summary.KEEP}\n\n`;

  report += `---\n\n`;

  // Detailed results
  report += `## Detailed Results\n\n`;

  auditResults.forEach((result) => {
    const { service, decision } = result;

    report += `### ${service.id}\n\n`;
    report += `**Service Name**: ${service.serviceName || 'N/A'}\n\n`;
    report += `**Slug**: \`${service.slug}\`\n\n`;
    report += `**Decision**: **${decision.action}**\n\n`;
    report += `**Confidence**: ${decision.confidence}\n\n`;

    report += `**Signals**:\n\n`;

    decision.signals.forEach((signal) => {
      const icon = signal.pass ? '✅' : '❌';
      report += `- ${icon} **Signal ${signal.signal}** (${signal.name}): ${signal.pass ? 'PASS' : 'FAIL'}\n`;
      report += `  - ${signal.reason}\n`;
    });

    report += `\n**Rationale**: ${decision.reason}\n\n`;

    if (decision.note) {
      report += `**Note**: ${decision.note}\n\n`;
    }

    if (decision.mergeTargets) {
      report += `**Merge Targets**:\n`;
      decision.mergeTargets.forEach((target) => {
        report += `- ${target.id} (${target.slug})\n`;
      });
      report += `\n`;
    }

    report += `**Action Taken**: [To be filled in after implementing changes]\n\n`;
    report += `---\n\n`;
  });

  fs.writeFileSync(reportPath, report);
  console.log(`\n📄 Audit report saved to: ${reportPath}\n`);

  return reportPath;
}

// ============================================================================
// CONSOLE SUMMARY
// ============================================================================

export function printConsoleSummary(auditResults: readonly AuditResult[]): void {
  console.log('\n' + '='.repeat(60));
  console.log('🎯 AUDIT SUMMARY');
  console.log('='.repeat(60) + '\n');

  const actions: Record<DecisionAction, AuditResult[]> = {
    DELETE: [],
    MERGE: [],
    REWRITE: [],
    KEEP: [],
  };

  auditResults.forEach((result) => {
    actions[result.decision.action].push(result);
  });

  // DELETE
  if (actions.DELETE.length > 0) {
    console.log('❌ DELETE (' + actions.DELETE.length + '):');
    actions.DELETE.forEach((r) => {
      console.log(`   - ${r.service.id} (${r.service.slug})`);
      console.log(`     Reason: ${r.decision.reason}`);
    });
    console.log('');
  }

  // MERGE
  if (actions.MERGE.length > 0) {
    console.log('🔀 MERGE (' + actions.MERGE.length + '):');
    actions.MERGE.forEach((r) => {
      console.log(`   - ${r.service.id} (${r.service.slug})`);
      console.log(`     Reason: ${r.decision.reason}`);
    });
    console.log('');
  }

  // REWRITE
  if (actions.REWRITE.length > 0) {
    console.log('✏️  REWRITE (' + actions.REWRITE.length + '):');
    actions.REWRITE.forEach((r) => {
      console.log(`   - ${r.service.id} (${r.service.slug})`);
      console.log(`     Reason: ${r.decision.reason}`);
    });
    console.log('');
  }

  // KEEP
  if (actions.KEEP.length > 0) {
    console.log('✅ KEEP (' + actions.KEEP.length + '):');
    actions.KEEP.forEach((r) => {
      console.log(`   - ${r.service.id} (${r.service.slug})`);
    });
    console.log('');
  }

  console.log('='.repeat(60));
  console.log(`Total: ${auditResults.length} pages audited`);
  console.log('='.repeat(60) + '\n');
}

// ============================================================================
// CREATE MOCK CSV FOR TESTING
// ============================================================================

function createMockCSV(): string {
  const mockFile = path.join(
    os.tmpdir(),
    `mock-search-console-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.csv`
  );

  console.log('📝 Creating temporary mock Search Console CSV for dry run...\n');

  let csv = 'Page,Clicks,Impressions,CTR,Position\n';

  // Add some mock data for testing
  const mockPages: Array<[string, number, number, number, number]> = [
    ['https://mailboxplus.com/return-without-original-box', 12, 150, 0.08, 15.2],
    ['https://mailboxplus.com/print-return-label-without-printer', 0, 80, 0, 22.1],
    [
      'https://mailboxplus.com/ship-a-fragile-item-safely-in-concord-township-glass-ceramics-electronics',
      45,
      600,
      0.075,
      8.5,
    ],
    [
      'https://mailboxplus.com/ship-an-odd-shaped-or-oversized-item-in-concord-township-guitars-lamps-sports-equipment',
      0,
      0,
      0,
      0,
    ],
  ];

  mockPages.forEach((row) => {
    csv += `"${row[0]}",${row[1]},${row[2]},${row[3]},${row[4]}\n`;
  });

  fs.writeFileSync(mockFile, csv);
  return mockFile;
}

// ============================================================================
// MAIN EXECUTION
// ============================================================================

export async function main(rawArgs: string[] = process.argv.slice(2)): Promise<void> {
  const { values } = parseScriptArgs(
    {
      options: {
        'search-console': { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      strict: false,
    },
    rawArgs
  );

  let searchConsoleFile = (values['search-console'] as string | undefined) || null;
  const dryRun = Boolean(values['dry-run']);
  const showHelp = Boolean(values.help);

  if (showHelp) {
    console.log(`
Micro-Problem Governance Audit Script

Usage:
  tsx scripts/audit-micro-problems.ts --search-console=path/to/search-console.csv
  tsx scripts/audit-micro-problems.ts --dry-run

Options:
  --search-console=<path>  Path to Google Search Console CSV export
  --dry-run                Run with mock data for testing
  --help, -h               Show this help message

CSV Format:
  The CSV must have the following columns: Page, Clicks, Impressions, CTR, Position
  (CTR and Position are optional but recommended)

Output:
  - Console summary with recommended actions
  - Markdown report in scripts/audits/reports/

Actions:
  DELETE  - Page has no search visibility or intent overlap
  MERGE   - Duplicate intentKey detected
  REWRITE - Has impressions but no clicks (title/meta mismatch)
  KEEP    - Passes all automated signals
`);
    process.exit(0);
  }

  if (!searchConsoleFile && !dryRun) {
    console.error('❌ Error: --search-console argument is required');
    console.error(
      'Usage: tsx scripts/audit-micro-problems.ts --search-console=path/to/search-console.csv'
    );
    console.error('   Or: tsx scripts/audit-micro-problems.ts --dry-run (for testing without CSV)');

    if (fs.existsSync(SEARCH_CONSOLE_DIR)) {
      const csvFiles = fs.readdirSync(SEARCH_CONSOLE_DIR).filter((f) => f.endsWith('.csv'));
      if (csvFiles.length > 0) {
        console.error('\nAvailable CSV datasets in scripts/audits/search-console-data/:');
        csvFiles.forEach((file) => {
          const relPath = path.join('scripts/audits/search-console-data', file);
          console.error(`  - ${relPath}`);
        });
      }
    }

    process.exit(1);
  }

  if (searchConsoleFile && !fs.existsSync(searchConsoleFile)) {
    console.error(`❌ Error: Search Console file not found: ${searchConsoleFile}`);
    process.exit(1);
  }

  let tempMockFile: string | null = null;

  try {
    console.log('🚀 Starting Micro-Problem Governance Audit\n');
    console.log('='.repeat(60) + '\n');

    // Use mock data for dry run
    if (dryRun) {
      console.log('🧪 DRY RUN MODE - Using mock data\n');
      tempMockFile = createMockCSV();
      searchConsoleFile = tempMockFile;
    }

    // Load Search Console data
    const searchData = parseSearchConsoleCSV(searchConsoleFile as string);

    // Load micro-problems config
    const microProblems = await loadMicroProblemsConfig();

    if (microProblems.length === 0) {
      console.error('❌ Error: No micro-problems found in config files');
      process.exit(1);
    }

    // Load staff feedback
    console.log('📋 Loading staff feedback...\n');
    const staffFeedback = loadStaffFeedback();

    // Evaluate all signals and make decisions
    console.log('🔍 Evaluating signals and making decisions...\n');

    const auditResults: AuditResult[] = microProblems.map((service) => {
      const signals = [
        evaluateSignalA(service, searchData),
        evaluateSignalB(service, staffFeedback),
        evaluateSignalC(service, microProblems),
      ];

      const decision = makeDecision(service, signals, microProblems);

      return { service, signals, decision };
    });

    // Generate report
    const reportPath = generateAuditReport(auditResults);

    // Print console summary
    printConsoleSummary(auditResults);

    console.log(`📄 Full report available at: ${reportPath}`);
    console.log('\n✅ Audit complete!\n');
  } finally {
    if (tempMockFile && fs.existsSync(tempMockFile)) {
      try {
        fs.unlinkSync(tempMockFile);
      } catch {
        // Ignored
      }
    }
  }
}

// Run if called directly
if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
