import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import dotenv from 'dotenv';
import { getWorkspaceRoot, atomicWriteJsonSync } from './lib/workspace-paths.ts';
import { isMainModule, parseScriptArgs } from './lib/cli-utils.ts';
import {
  collectKbCorpusItems,
  EMBEDDING_MODEL,
  FALLBACK_RESPONSE,
  type KnowledgeBase,
} from '../knowledge/retrieval-core.js';
import { resolveEmbeddingModel, runEmbeddingBatch } from '../knowledge/embedding-pipeline.js';
import { retrievalTests } from '../knowledge/retrieval-test-suite.js';

const ROOT = getWorkspaceRoot();

// Load environment variables for local script execution
dotenv.config();
dotenv.config({ path: join(ROOT, '.env.local') });

const KB_PATH = join(ROOT, 'knowledge', 'kb.entries.json');
const OUTPUT_PATH = join(ROOT, 'knowledge', 'embeddings.json');
const CACHE_PATH = join(ROOT, 'knowledge', '.embedding-cache.json');
const META_PATH = join(ROOT, 'knowledge', 'kb.meta.json');

export interface EmbeddingResult {
  metadata: {
    model: string;
    generatedAt: string;
  };
  embeddings: {
    [cacheKey: string]: number[];
  };
}

export interface TaskItem {
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
  entryId?: string;
}

export function extractUniqueTexts(
  kbData: KnowledgeBase,
  testCases: Array<{ query: string }> = retrievalTests
): Map<string, TaskItem> {
  const taskMap = new Map<string, TaskItem>();

  for (const item of collectKbCorpusItems(kbData, testCases)) {
    if (item.field !== 'testQuery') {
      taskMap.set(item.text, { taskType: item.taskType, entryId: item.entryId });
    } else if (!taskMap.has(item.text)) {
      taskMap.set(item.text, { taskType: item.taskType });
    }
  }

  return taskMap;
}

export interface GenerateEmbeddingsOptions {
  kb?: KnowledgeBase;
  testCases?: Array<{ query: string }>;
  genAIClient?: any;
  apiKey?: string;
  outputPath?: string;
  cachePath?: string;
  metaPath?: string;
  writeToDisk?: boolean;
  delayMs?: number;
}

export async function generateEmbeddings(
  options: GenerateEmbeddingsOptions = {}
): Promise<EmbeddingResult> {
  const {
    kb,
    testCases = retrievalTests,
    genAIClient,
    apiKey = process.env.GEMINI_API_KEY,
    outputPath,
    cachePath,
    metaPath,
    writeToDisk = false,
    delayMs = 0,
  } = options;

  const model = resolveEmbeddingModel({ genAIClient, apiKey });

  const kbData: KnowledgeBase = kb || JSON.parse(readFileSync(KB_PATH, 'utf-8'));
  const taskMap = extractUniqueTexts(kbData, testCases);
  const generatedAt = new Date().toISOString();

  const tasks = Array.from(taskMap.entries()).map(([text, { taskType, entryId }]) => ({
    text,
    taskType,
    entryId,
  }));

  const embeddings = await runEmbeddingBatch({
    model,
    tasks,
    includeContentRole: true,
    validateVector: false,
    errorPolicy: 'log',
    delayMs,
  });

  const result: EmbeddingResult = {
    metadata: {
      model: EMBEDDING_MODEL,
      generatedAt,
    },
    embeddings,
  };

  if (writeToDisk) {
    const out = outputPath || OUTPUT_PATH;
    const cache = cachePath || CACHE_PATH;
    const meta = metaPath || META_PATH;
    atomicWriteJsonSync(out, result, 2);
    atomicWriteJsonSync(cache, result, 2);

    let existingMeta: Record<string, any> = {};
    if (existsSync(meta)) {
      try {
        existingMeta = JSON.parse(readFileSync(meta, 'utf-8'));
      } catch {
        // Fall back to empty object on JSON parse error
      }
    }

    let pkgVersion = '0.0.0';
    const pkgPath = join(ROOT, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
        if (pkg.version) {
          pkgVersion = pkg.version;
        }
      } catch {
        // Fall back to 0.0.0 on error
      }
    }

    const updatedMeta = {
      site: existingMeta.site || 'mailboxplusohio.com',
      lastBuiltAt: new Date().toISOString(),
      contentVersion: pkgVersion,
      embeddingModel: EMBEDDING_MODEL,
      allowedIntents: existingMeta.allowedIntents || [
        'faq',
        'service_info',
        'micro_problem',
        'hours_location',
        'policies',
      ],
      fallbackResponse: FALLBACK_RESPONSE,
    };

    atomicWriteJsonSync(meta, updatedMeta, 2);
  }

  return result;
}

if (isMainModule(import.meta.url)) {
  parseScriptArgs({ allowPositionals: true, strict: false });
  generateEmbeddings({ writeToDisk: true, delayMs: 100 })
    .then(() => {
      console.log('--- Done! ---');
    })
    .catch((err) => {
      console.error('Fatal Error:', err);
      process.exit(1);
    });
}
