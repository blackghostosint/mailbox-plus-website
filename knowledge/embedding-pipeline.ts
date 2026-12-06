/**
 * Shared Gemini Embedding Pipeline Module
 *
 * Centralizes Gemini embedContent model resolution, single-item vector requests,
 * and batch corpus embedding generation with explicit validation, error handling,
 * and rate-limit delay policies. Zero load-time side effects.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  EMBEDDING_MODEL,
  buildCacheKey,
  validateVector,
  type EmbeddingTaskType,
} from './retrieval-core.js';

export interface EmbeddingModelLike {
  embedContent(request: {
    content: { role?: string; parts: Array<{ text: string }> };
    taskType: any;
  }): Promise<{ embedding?: { values?: number[] } } | undefined>;
}

export interface GenerativeAIClientLike {
  getGenerativeModel(params: { model: string }): EmbeddingModelLike;
}

export type EmbeddingErrorPolicy = 'log' | 'rethrow';

export interface ResolveEmbeddingModelOptions {
  genAIClient?: GenerativeAIClientLike | EmbeddingModelLike;
  apiKey?: string;
  modelName?: string;
}

export interface RequestEmbeddingVectorOptions {
  model: EmbeddingModelLike;
  text: string;
  taskType: string;
  includeContentRole?: boolean;
  validateVector?: boolean;
  validationContext?: string;
  errorPolicy?: EmbeddingErrorPolicy;
  delayMs?: number;
}

export interface BatchEmbeddingTask {
  text: string;
  taskType: EmbeddingTaskType;
  entryId?: string;
}

export interface RunEmbeddingBatchOptions {
  model: EmbeddingModelLike;
  tasks: Iterable<BatchEmbeddingTask>;
  includeContentRole?: boolean;
  validateVector?: boolean;
  errorPolicy?: EmbeddingErrorPolicy;
  delayMs?: number;
}

export function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveEmbeddingModel(
  options: ResolveEmbeddingModelOptions = {}
): EmbeddingModelLike {
  const { genAIClient, apiKey, modelName = EMBEDDING_MODEL } = options;

  if (genAIClient) {
    if (
      'getGenerativeModel' in genAIClient &&
      typeof genAIClient.getGenerativeModel === 'function'
    ) {
      return genAIClient.getGenerativeModel({ model: modelName });
    }
    return genAIClient as EmbeddingModelLike;
  }

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set.');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({ model: modelName }) as unknown as EmbeddingModelLike;
}

export async function requestEmbeddingVector(
  options: RequestEmbeddingVectorOptions
): Promise<number[] | null> {
  const {
    model,
    text,
    taskType,
    includeContentRole = false,
    validateVector: shouldValidateVector = true,
    validationContext = 'Gemini API Response',
    errorPolicy = 'rethrow',
    delayMs = 0,
  } = options;

  let vector: number[] | null = null;

  try {
    const content = includeContentRole
      ? { role: 'user', parts: [{ text }] }
      : { parts: [{ text }] };

    const response = await model.embedContent({
      content,
      taskType: taskType as any,
    });

    const values = response?.embedding?.values;
    if (!values) {
      if (shouldValidateVector || errorPolicy === 'rethrow') {
        throw new Error('Invalid embedding response from Gemini API');
      }
    } else {
      if (shouldValidateVector) {
        const check = validateVector(values, buildCacheKey(taskType, text), validationContext);
        if (!check.valid) {
          throw new Error(`Invalid embedding vector returned from Gemini API: ${check.error}`);
        }
      }
      vector = values;
    }
  } catch (error) {
    if (errorPolicy === 'rethrow') {
      console.error(`Failed to generate embedding for text: "${text.substring(0, 50)}..."`);
      throw error;
    }
    console.error(`Error embedding text: ${(error as Error).message}`);
  }

  if (delayMs > 0) {
    await delay(delayMs);
  }

  return vector;
}

export async function runEmbeddingBatch(
  options: RunEmbeddingBatchOptions
): Promise<Record<string, number[]>> {
  const {
    model,
    tasks,
    includeContentRole = true,
    validateVector: shouldValidateVector = false,
    errorPolicy = 'log',
    delayMs = 0,
  } = options;

  const embeddings: Record<string, number[]> = {};

  for (const { text, taskType, entryId } of tasks) {
    const values = await requestEmbeddingVector({
      model,
      text,
      taskType,
      includeContentRole,
      validateVector: shouldValidateVector,
      errorPolicy,
      delayMs,
    });

    if (values) {
      embeddings[buildCacheKey(taskType, text)] = values;
      embeddings[text] = values;
      if (entryId) {
        embeddings[buildCacheKey(entryId, text)] = values;
      }
    }
  }

  return embeddings;
}
