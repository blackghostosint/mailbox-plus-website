// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { onDOMReady, onPageLifecycle, type PageCleanup } from '../dom-utils';

describe('dom-utils module', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('onDOMReady', () => {
    it('executes callback immediately when document.readyState is interactive or complete', () => {
      const callback = vi.fn();
      Object.defineProperty(document, 'readyState', {
        value: 'complete',
        configurable: true,
      });

      onDOMReady(callback);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('attaches DOMContentLoaded listener when document.readyState is loading', () => {
      const callback = vi.fn();
      Object.defineProperty(document, 'readyState', {
        value: 'loading',
        configurable: true,
      });

      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');

      onDOMReady(callback);

      expect(callback).not.toHaveBeenCalled();
      expect(addEventListenerSpy).toHaveBeenCalledWith('DOMContentLoaded', callback, {
        once: true,
      });

      // Simulate DOMContentLoaded event
      document.dispatchEvent(new Event('DOMContentLoaded'));
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('onPageLifecycle', () => {
    it('runs mount on astro:page-load and synchronous cleanup on astro:before-swap', () => {
      const cleanup = vi.fn();
      const mount = vi.fn(() => cleanup);

      const unregister = onPageLifecycle(mount);
      expect(mount).not.toHaveBeenCalled();

      document.dispatchEvent(new Event('astro:page-load'));
      expect(mount).toHaveBeenCalledTimes(1);
      expect(cleanup).not.toHaveBeenCalled();

      document.dispatchEvent(new Event('astro:before-swap'));
      expect(cleanup).toHaveBeenCalledTimes(1);

      // Subsequent before-swap without page-load does not invoke cleanup twice
      document.dispatchEvent(new Event('astro:before-swap'));
      expect(cleanup).toHaveBeenCalledTimes(1);

      // Next swap mounts and cleans up cleanly
      document.dispatchEvent(new Event('astro:page-load'));
      expect(mount).toHaveBeenCalledTimes(2);

      unregister();
      expect(cleanup).toHaveBeenCalledTimes(2);
    });

    it('deduplicates identical mount callback registrations on the same document', () => {
      const cleanup = vi.fn();
      const mount = vi.fn(() => cleanup);

      const unregister1 = onPageLifecycle(mount);
      const unregister2 = onPageLifecycle(mount);

      expect(unregister1).toBe(unregister2);

      document.dispatchEvent(new Event('astro:page-load'));
      expect(mount).toHaveBeenCalledTimes(1);

      unregister1();

      document.dispatchEvent(new Event('astro:page-load'));
      expect(mount).toHaveBeenCalledTimes(1);
    });

    it('disposes asynchronous cleanup when astro:before-swap fires after resolution', async () => {
      const cleanup = vi.fn();
      const mount = vi.fn(async () => cleanup);

      const unregister = onPageLifecycle(mount);

      document.dispatchEvent(new Event('astro:page-load'));
      await Promise.resolve();
      await Promise.resolve();

      expect(cleanup).not.toHaveBeenCalled();

      document.dispatchEvent(new Event('astro:before-swap'));
      expect(cleanup).toHaveBeenCalledTimes(1);

      unregister();
    });

    it('immediately disposes late-resolving async cleanup across rapid swaps', async () => {
      // eslint-disable-next-line no-unused-vars
      let resolveFirst!: (fn: PageCleanup) => void;
      const firstCleanup = vi.fn();
      const secondCleanup = vi.fn();
      let callCount = 0;

      const mount = vi.fn(() => {
        callCount += 1;
        if (callCount === 1) {
          return new Promise<PageCleanup>((resolve) => {
            resolveFirst = resolve;
          });
        }
        return secondCleanup;
      });

      const unregister = onPageLifecycle(mount);

      // Swap #1 starts async mount
      document.dispatchEvent(new Event('astro:page-load'));
      // Rapid swap #2 occurs before Swap #1 async mount resolves
      document.dispatchEvent(new Event('astro:before-swap'));
      document.dispatchEvent(new Event('astro:page-load'));

      expect(firstCleanup).not.toHaveBeenCalled();
      expect(secondCleanup).not.toHaveBeenCalled();

      // Now Swap #1 promise resolves stale — must dispose immediately without touching Swap #2
      resolveFirst(firstCleanup);
      await Promise.resolve();
      await Promise.resolve();

      expect(firstCleanup).toHaveBeenCalledTimes(1);
      expect(secondCleanup).not.toHaveBeenCalled();

      // Tearing down Swap #2 disposes secondCleanup
      document.dispatchEvent(new Event('astro:before-swap'));
      expect(secondCleanup).toHaveBeenCalledTimes(1);

      unregister();
    });

    it('handles async mount rejections and SSR missing document gracefully', async () => {
      const rejectingMount = vi.fn(() => Promise.reject(new Error('chunk load failed')));
      const unregister = onPageLifecycle(rejectingMount);

      document.dispatchEvent(new Event('astro:page-load'));
      await Promise.resolve();
      await Promise.resolve();
      unregister();

      const originalDoc = globalThis.document;
      // @ts-expect-error simulating SSR
      delete globalThis.document;
      const ssrUnregister = onPageLifecycle(() => {});
      expect(() => ssrUnregister()).not.toThrow();
      globalThis.document = originalDoc;
    });
  });
});
