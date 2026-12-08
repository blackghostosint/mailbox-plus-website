// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { getStorageItem, setStorageItem, resetMemoryStorage } from '../browser-storage';

describe('BrowserStorage Utility Module', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    resetMemoryStorage();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    resetMemoryStorage();
    vi.restoreAllMocks();
  });

  describe('Key Namespacing', () => {
    it('applies the default prefix when no prefix is specified', () => {
      setStorageItem('testKey', 'val');

      expect(sessionStorage.getItem('mbp:testKey')).toBe('"val"');
      expect(getStorageItem<string>('testKey')).toBe('val');
    });

    it('applies custom prefix when specified', () => {
      setStorageItem('testKey', 'val', { prefix: 'custom:' });

      expect(sessionStorage.getItem('custom:testKey')).toBe('"val"');
      expect(getStorageItem<string>('testKey', { prefix: 'custom:' })).toBe('val');
    });

    it('bypasses prefixing when prefix is an empty string', () => {
      setStorageItem('testKey', 'val', { prefix: '' });

      expect(sessionStorage.getItem('testKey')).toBe('"val"');
      expect(getStorageItem<string>('testKey', { prefix: '' })).toBe('val');
    });

    it('does not duplicate prefix if key is already prefixed', () => {
      setStorageItem('mbp:testKey', 'val');

      expect(sessionStorage.getItem('mbp:testKey')).toBe('"val"');
      expect(sessionStorage.getItem('mbp:mbp:testKey')).toBeNull();
      expect(getStorageItem<string>('mbp:testKey')).toBe('val');
    });
  });

  describe('Storage Wrapper Operations', () => {
    it('stores and retrieves primitive values (strings, numbers, booleans)', () => {
      setStorageItem('strKey', 'hello');
      setStorageItem('numKey', 42);
      setStorageItem('boolKey', true);

      expect(getStorageItem<string>('strKey')).toBe('hello');
      expect(getStorageItem<number>('numKey')).toBe(42);
      expect(getStorageItem<boolean>('boolKey')).toBe(true);
    });

    it('stores and retrieves complex objects and arrays', () => {
      const payload = { id: 123, items: ['a', 'b'] };
      setStorageItem('objKey', payload);

      expect(getStorageItem<typeof payload>('objKey')).toEqual(payload);
    });

    it('supports localStorage when storageType option is set', () => {
      setStorageItem('localItem', 'localVal', { storageType: 'local' });

      expect(getStorageItem('localItem', { storageType: 'local' })).toBe('localVal');
      expect(getStorageItem('localItem', { storageType: 'session' })).toBeNull();
    });
  });

  describe('JSON Parsing Resilience', () => {
    it('returns raw string when stored string is not valid JSON without throwing', () => {
      sessionStorage.setItem('mbp:rawString', 'unquoted raw text');

      expect(() => {
        const val = getStorageItem<string>('rawString');
        expect(val).toBe('unquoted raw text');
      }).not.toThrow();
    });

    it('returns null for non-existent items', () => {
      expect(getStorageItem('nonExistentKey')).toBeNull();
    });
  });

  describe('In-Memory Fallback Mode', () => {
    it('falls back seamlessly to in-memory store when sessionStorage.setItem throws SecurityError', () => {
      const spy = vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('Access denied in private mode', 'SecurityError');
      });

      expect(() => {
        setStorageItem('restrictedKey', 'fallbackValue');
      }).not.toThrow();

      expect(getStorageItem('restrictedKey')).toBe('fallbackValue');
      spy.mockRestore();
    });

    it('falls back seamlessly when sessionStorage.setItem throws QuotaExceededError', () => {
      const spy = vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      });

      setStorageItem('quotaKey', { large: 'data' });
      expect(getStorageItem<{ large: string }>('quotaKey')).toEqual({ large: 'data' });
      spy.mockRestore();
    });

    it('falls back seamlessly when native storage access throws SecurityError', () => {
      const spy = vi.spyOn(window.sessionStorage, 'getItem').mockImplementation(() => {
        throw new DOMException('Access denied', 'SecurityError');
      });

      setStorageItem('securityKey', 'secureVal');
      expect(getStorageItem('securityKey')).toBe('secureVal');
      spy.mockRestore();
    });

    it('isolates fallback storage in module memory without setting global properties', () => {
      const spy = vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('Denied', 'SecurityError');
      });

      setStorageItem('memOnlyKey', 'memVal');
      expect(getStorageItem('memOnlyKey')).toBe('memVal');
      expect((window as unknown as Record<string, unknown>).memOnlyKey).toBeUndefined();
      spy.mockRestore();
    });

    it('clears memory fallback store via resetMemoryStorage', () => {
      const spy = vi.spyOn(window.sessionStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('Denied', 'SecurityError');
      });

      setStorageItem('memKey', 'memVal');
      resetMemoryStorage();
      expect(getStorageItem('memKey')).toBeNull();
      spy.mockRestore();
    });
  });
});
