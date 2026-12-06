import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  delay,
  requestEmbeddingVector,
  resolveEmbeddingModel,
  runEmbeddingBatch,
  type EmbeddingModelLike,
} from '../embedding-pipeline.js';

describe('knowledge/embedding-pipeline', () => {
  const validVector = new Array(768).fill(0.02);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('resolveEmbeddingModel', () => {
    it('throws when neither genAIClient nor apiKey is provided', () => {
      expect(() => resolveEmbeddingModel({})).toThrow(
        'GEMINI_API_KEY environment variable is not set.'
      );
    });

    it('invokes getGenerativeModel on a client wrapper with EMBEDDING_MODEL', () => {
      const mockModel: EmbeddingModelLike = {
        embedContent: vi.fn(),
      };
      const mockClient = {
        getGenerativeModel: vi.fn().mockReturnValue(mockModel),
      };

      const resolved = resolveEmbeddingModel({ genAIClient: mockClient });
      expect(resolved).toBe(mockModel);
      expect(mockClient.getGenerativeModel).toHaveBeenCalledWith({
        model: 'text-embedding-004',
      });
    });

    it('returns model-like genAIClient directly when getGenerativeModel is absent', () => {
      const mockModel: EmbeddingModelLike = {
        embedContent: vi.fn(),
      };

      expect(resolveEmbeddingModel({ genAIClient: mockModel })).toBe(mockModel);
    });

    it('creates a GoogleGenerativeAI model instance lazily when apiKey is supplied', () => {
      const model = resolveEmbeddingModel({ apiKey: 'test-api-key-placeholder' });
      expect(typeof model.embedContent).toBe('function');
    });
  });

  describe('requestEmbeddingVector', () => {
    it('validates 768-dimension vectors and returns values when validateVector is true', async () => {
      const mockModel: EmbeddingModelLike = {
        embedContent: vi.fn().mockResolvedValue({
          embedding: { values: validVector },
        }),
      };

      const vec = await requestEmbeddingVector({
        model: mockModel,
        text: 'How do I rent a mailbox?',
        taskType: 'RETRIEVAL_QUERY',
        includeContentRole: false,
        validateVector: true,
        errorPolicy: 'rethrow',
      });

      expect(vec).toEqual(validVector);
      expect(mockModel.embedContent).toHaveBeenCalledWith({
        content: { parts: [{ text: 'How do I rent a mailbox?' }] },
        taskType: 'RETRIEVAL_QUERY',
      });
    });

    it('logs and rethrows when validateVector rejects wrong vector dimensions under rethrow policy', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const mockModel: EmbeddingModelLike = {
        embedContent: vi.fn().mockResolvedValue({
          embedding: { values: [0.1, 0.2, 0.3] },
        }),
      };

      await expect(
        requestEmbeddingVector({
          model: mockModel,
          text: 'Short dimension vector query',
          taskType: 'RETRIEVAL_QUERY',
          validateVector: true,
          errorPolicy: 'rethrow',
        })
      ).rejects.toThrow('Invalid embedding vector returned from Gemini API');

      expect(errorSpy).toHaveBeenCalledWith(
        'Failed to generate embedding for text: "Short dimension vector query..."'
      );
    });

    it('logs and rethrows when Gemini API returns empty response under rethrow policy', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const mockModel: EmbeddingModelLike = {
        embedContent: vi.fn().mockResolvedValue({}),
      };

      await expect(
        requestEmbeddingVector({
          model: mockModel,
          text: 'Malformed response query',
          taskType: 'RETRIEVAL_DOCUMENT',
          validateVector: true,
          errorPolicy: 'rethrow',
        })
      ).rejects.toThrow('Invalid embedding response from Gemini API');

      expect(errorSpy).toHaveBeenCalledWith(
        'Failed to generate embedding for text: "Malformed response query..."'
      );
    });

    it('skips dimension validation and logs without throwing under log policy', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const mockModel: EmbeddingModelLike = {
        embedContent: vi
          .fn()
          .mockResolvedValueOnce({ embedding: { values: [0.1, 0.2, 0.3, 0.4] } })
          .mockRejectedValueOnce(new Error('Quota exceeded')),
      };

      const okVec = await requestEmbeddingVector({
        model: mockModel,
        text: 'Doc title',
        taskType: 'RETRIEVAL_DOCUMENT',
        includeContentRole: true,
        validateVector: false,
        errorPolicy: 'log',
      });
      expect(okVec).toEqual([0.1, 0.2, 0.3, 0.4]);
      expect(mockModel.embedContent).toHaveBeenNthCalledWith(1, {
        content: { role: 'user', parts: [{ text: 'Doc title' }] },
        taskType: 'RETRIEVAL_DOCUMENT',
      });

      const failedVec = await requestEmbeddingVector({
        model: mockModel,
        text: 'Failing text',
        taskType: 'RETRIEVAL_DOCUMENT',
        includeContentRole: true,
        validateVector: false,
        errorPolicy: 'log',
      });
      expect(failedVec).toBeNull();
      expect(errorSpy).toHaveBeenCalledWith('Error embedding text: Quota exceeded');
    });
  });

  describe('runEmbeddingBatch & delay', () => {
    it('populates taskType, raw text, and optional entryId keys across batch items', async () => {
      const mockModel: EmbeddingModelLike = {
        embedContent: vi
          .fn()
          .mockResolvedValueOnce({ embedding: { values: [1, 2] } })
          .mockResolvedValueOnce({ embedding: { values: [3, 4] } })
          .mockResolvedValueOnce({}),
      };

      const embeddings = await runEmbeddingBatch({
        model: mockModel,
        tasks: [
          { text: 'Entry Title', taskType: 'RETRIEVAL_DOCUMENT', entryId: 'kb-1' },
          { text: 'Benchmark Query', taskType: 'RETRIEVAL_QUERY' },
          { text: 'Empty Response Item', taskType: 'RETRIEVAL_QUERY', entryId: 'kb-2' },
        ],
        validateVector: false,
        errorPolicy: 'log',
        delayMs: 1,
      });

      expect(embeddings).toEqual({
        'RETRIEVAL_DOCUMENT::Entry Title': [1, 2],
        'Entry Title': [1, 2],
        'kb-1::Entry Title': [1, 2],
        'RETRIEVAL_QUERY::Benchmark Query': [3, 4],
        'Benchmark Query': [3, 4],
      });
    });

    it('resolves delay immediately when ms <= 0', async () => {
      await expect(delay(0)).resolves.toBeUndefined();
      await expect(delay(-5)).resolves.toBeUndefined();
    });
  });
});
