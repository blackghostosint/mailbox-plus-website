import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  checkRateLimit,
  resetRateLimitMemory,
  getClientIp,
  getMemoryStoreSize,
} from './rate-limiter';
import { BlobCacheAdapter } from './cache';

describe('rate-limiter', () => {
  beforeEach(() => {
    resetRateLimitMemory();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('allows up to 10 requests within a 60 second window', async () => {
    const ip = '192.168.1.100';

    for (let i = 1; i <= 10; i++) {
      const res = await checkRateLimit(ip);
      expect(res.allowed).toBe(true);
      expect(res.count).toBe(i);
      expect(res.remaining).toBe(10 - i);
    }
  });

  it('blocks the 11th request within 60 seconds with 429 rate limit payload', async () => {
    const ip = '192.168.1.100';

    for (let i = 1; i <= 10; i++) {
      await checkRateLimit(ip);
    }

    const blocked = await checkRateLimit(ip);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it('resets allowed count after 60 seconds pass', async () => {
    const ip = '192.168.1.100';

    for (let i = 1; i <= 10; i++) {
      await checkRateLimit(ip);
    }

    const blocked = await checkRateLimit(ip);
    expect(blocked.allowed).toBe(false);

    // Advance time by 61 seconds
    vi.advanceTimersByTime(61 * 1000);

    const allowedAgain = await checkRateLimit(ip);
    expect(allowedAgain.allowed).toBe(true);
    expect(allowedAgain.count).toBe(1);
  });

  it('deletes entry from memoryStore when all timestamps fall outside windowMs', async () => {
    const ip = '192.168.1.100';
    await checkRateLimit(ip);
    expect(getMemoryStoreSize()).toBe(1);

    // Advance past windowMs without new requests
    vi.advanceTimersByTime(61 * 1000);

    // Prior to checkRateLimit, the key was in memoryStore.
    // Upon evaluation, expired timestamps are filtered out and the store size is re-evaluated.
    const res = await checkRateLimit(ip);
    expect(res.allowed).toBe(true);
    expect(res.count).toBe(1);
    expect(getMemoryStoreSize()).toBe(1);
  });

  it('strictly bounds memoryStore size at default max capacity (1,000 active keys)', async () => {
    expect(getMemoryStoreSize()).toBe(0);

    for (let i = 1; i <= 1200; i++) {
      await checkRateLimit(`10.0.${Math.floor(i / 256)}.${i % 256}`);
    }

    expect(getMemoryStoreSize()).toBe(1000);
  });

  it('evicts least recently used (LRU) key when maxMemoryEntries capacity is exceeded', async () => {
    const opts = { maxMemoryEntries: 3, windowMs: 60000 };

    await checkRateLimit('10.0.0.1', opts); // IP 1
    await checkRateLimit('10.0.0.2', opts); // IP 2
    await checkRateLimit('10.0.0.3', opts); // IP 3
    expect(getMemoryStoreSize()).toBe(3);

    // Access IP 1 again to refresh its LRU position (MRU)
    await checkRateLimit('10.0.0.1', opts);

    // Insert IP 4. Capacity 3 exceeded -> IP 2 (LRU) must be evicted.
    await checkRateLimit('10.0.0.4', opts);
    expect(getMemoryStoreSize()).toBe(3);

    // IP 2 was evicted, so a request from IP 2 starts clean with count 1
    const ip2Result = await checkRateLimit('10.0.0.2', opts);
    expect(ip2Result.count).toBe(1);
  });

  it('tracks distinct IP addresses independently', async () => {
    const ip1 = '10.0.0.1';
    const ip2 = '10.0.0.2';

    for (let i = 1; i <= 10; i++) {
      await checkRateLimit(ip1);
    }

    expect((await checkRateLimit(ip1)).allowed).toBe(false);
    expect((await checkRateLimit(ip2)).allowed).toBe(true);
  });

  it('respects custom RateLimitOptions (maxRequests and windowMs)', async () => {
    const ip = '192.168.1.200';
    const options = { maxRequests: 3, windowMs: 30000 };

    for (let i = 1; i <= 3; i++) {
      const res = await checkRateLimit(ip, options);
      expect(res.allowed).toBe(true);
    }

    const blocked = await checkRateLimit(ip, options);
    expect(blocked.allowed).toBe(false);

    vi.advanceTimersByTime(31000);

    const allowedAgain = await checkRateLimit(ip, options);
    expect(allowedAgain.allowed).toBe(true);
  });

  it('isolates rate limits by keyPrefix so endpoints do not interfere with each other', async () => {
    const ip = '192.168.1.200';
    const optsEndpointA = { maxRequests: 2, windowMs: 60000, keyPrefix: 'endpointA' };
    const optsEndpointB = { maxRequests: 2, windowMs: 60000, keyPrefix: 'endpointB' };

    // Exhaust endpoint A rate limit
    await checkRateLimit(ip, optsEndpointA);
    await checkRateLimit(ip, optsEndpointA);
    expect((await checkRateLimit(ip, optsEndpointA)).allowed).toBe(false);

    // Endpoint B should still be allowed for the same IP
    expect((await checkRateLimit(ip, optsEndpointB)).allowed).toBe(true);
  });

  describe('Production Fail-Closed & Persistence Strategy', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      resetRateLimitMemory();
      process.env = { ...originalEnv, NODE_ENV: 'production', CONTEXT: 'production' };
      delete (process.env as Record<string, string | undefined>).VITEST;
    });

    afterEach(() => {
      process.env = { ...originalEnv };
      vi.restoreAllMocks();
    });

    it('bypasses in-memory store completely in production execution', async () => {
      const mockBlobStorage = new Map<string, number[]>();
      vi.spyOn(BlobCacheAdapter.prototype, 'get').mockImplementation(
        async (key: string) => mockBlobStorage.get(key) ?? null
      );
      vi.spyOn(BlobCacheAdapter.prototype, 'set').mockImplementation(
        async (key: string, val: any) => {
          mockBlobStorage.set(key, val);
        }
      );

      const res = await checkRateLimit('203.0.113.1');
      expect(res.allowed).toBe(true);
      expect(getMemoryStoreSize()).toBe(0); // Memory store was not touched in production
    });

    it('persists rate limit counters across cold starts and container isolates in production', async () => {
      const mockBlobStorage = new Map<string, number[]>();
      vi.spyOn(BlobCacheAdapter.prototype, 'get').mockImplementation(
        async (key: string) => mockBlobStorage.get(key) ?? null
      );
      vi.spyOn(BlobCacheAdapter.prototype, 'set').mockImplementation(
        async (key: string, val: any) => {
          mockBlobStorage.set(key, val);
        }
      );

      const ip = '203.0.113.99';
      for (let i = 1; i <= 10; i++) {
        await checkRateLimit(ip);
      }

      // Simulate a serverless container cold start / container restart
      resetRateLimitMemory();

      // Request in a new container instance must read previous timestamps from Netlify Blobs and be blocked (429)
      const coldStartResult = await checkRateLimit(ip);
      expect(coldStartResult.allowed).toBe(false);
      expect(coldStartResult.count).toBe(10);
    });

    it('fails closed and flags storageError when Netlify Blobs operations fail in production', async () => {
      vi.spyOn(BlobCacheAdapter.prototype, 'get').mockRejectedValue(
        new Error('Netlify Blobs store unavailable')
      );

      const res = await checkRateLimit('203.0.113.5');
      expect(res.allowed).toBe(false);
      expect(res.storageError).toBe(true);
    });
  });

  describe('getClientIp', () => {
    it('extracts IP from plain record object prioritizing x-nf-client-connection-ip', () => {
      const headers = {
        'x-forwarded-for': '1.1.1.1, 2.2.2.2',
        'client-ip': '3.3.3.3',
        'x-nf-client-connection-ip': '4.4.4.4',
      };
      expect(getClientIp(headers)).toBe('4.4.4.4');
    });

    it('extracts IP from Fetch Headers object prioritizing x-nf-client-connection-ip', () => {
      const headers = new Headers({
        'x-forwarded-for': '1.1.1.1, 2.2.2.2',
        'client-ip': '3.3.3.3',
        'x-nf-client-connection-ip': '5.5.5.5',
      });
      expect(getClientIp(headers)).toBe('5.5.5.5');
    });

    it('extracts rightmost IP from x-forwarded-for when edge connection headers are missing', () => {
      const headers = {
        'x-forwarded-for': '10.0.0.1, 10.0.0.2, 203.0.113.50',
      };
      expect(getClientIp(headers)).toBe('203.0.113.50');
    });

    it('extracts rightmost IP from multi-hop x-forwarded-for with whitespace using Fetch Headers', () => {
      const headers = new Headers({
        'x-forwarded-for': ' 198.51.100.10 , 10.0.0.2, 10.0.0.3 ',
      });
      expect(getClientIp(headers)).toBe('10.0.0.3');
    });

    it('extracts rightmost IP from multi-hop x-forwarded-for with whitespace using plain record', () => {
      const headers = {
        'x-forwarded-for': ' 203.0.113.100 , 172.16.0.1, 192.168.1.1 ',
      };
      expect(getClientIp(headers)).toBe('192.168.1.1');
    });

    it('returns unknown when no IP headers are present', () => {
      expect(getClientIp({})).toBe('unknown');
      expect(getClientIp(new Headers())).toBe('unknown');
    });

    it('falls back to client-ip with identical trimming across plain records and Fetch Headers', () => {
      const recordHeaders = {
        'X-Forwarded-For': '1.1.1.1, 2.2.2.2',
        'Client-IP': '  198.51.100.77  ',
      };
      const fetchHeaders = new Headers({
        'X-Forwarded-For': '1.1.1.1, 2.2.2.2',
        'Client-IP': '  198.51.100.77  ',
      });

      expect(getClientIp(recordHeaders)).toBe('198.51.100.77');
      expect(getClientIp(fetchHeaders)).toBe('198.51.100.77');
    });

    it('matches mixed-case x-nf-client-connection-ip and trims whitespace across plain records and Fetch Headers', () => {
      const recordHeaders = {
        'X-NF-Client-Connection-IP': '  203.0.113.42  ',
        'Client-IP': '3.3.3.3',
      };
      const fetchHeaders = new Headers({
        'X-NF-Client-Connection-IP': '  203.0.113.42  ',
        'Client-IP': '3.3.3.3',
      });

      expect(getClientIp(recordHeaders)).toBe('203.0.113.42');
      expect(getClientIp(fetchHeaders)).toBe('203.0.113.42');
    });

    it('returns unknown when x-forwarded-for contains only whitespace or commas across plain records and Fetch Headers', () => {
      expect(getClientIp({ 'X-Forwarded-For': ' , , ' })).toBe('unknown');
      expect(getClientIp(new Headers({ 'X-Forwarded-For': ' , , ' }))).toBe('unknown');
    });
  });
});
