/**
 * Shared DOM utility functions.
 */

export type PageCleanup = () => void;
export type PageMount = () => void | PageCleanup | Promise<void | PageCleanup>;

const registeredMounts = new WeakMap<Document, Map<PageMount, PageCleanup>>();

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

/**
 * Registers a page lifecycle callback aligned with Astro View Transitions (`ClientRouter`).
 * Runs `mount` on every `astro:page-load` and disposes any returned sync/async cleanup
 * callback on `astro:before-swap` (or immediately if a swap occurs before an async mount resolves).
 * Deduplicates identical `mount` references per `Document`.
 */
export function onPageLifecycle(mount: PageMount, doc?: Document): PageCleanup {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc) {
    return () => {};
  }

  let docMounts = registeredMounts.get(targetDoc);
  if (!docMounts) {
    docMounts = new Map();
    registeredMounts.set(targetDoc, docMounts);
  }

  const existing = docMounts.get(mount);
  if (existing) {
    return existing;
  }

  let activeCleanup: PageCleanup | undefined;
  let generation = 0;

  const disposeCurrent = () => {
    generation += 1;
    const cleanup = activeCleanup;
    activeCleanup = undefined;
    if (cleanup) {
      cleanup();
    }
  };

  const handlePageLoad = () => {
    disposeCurrent();
    const currentGen = generation;
    const result = mount();

    if (typeof result === 'function') {
      if (currentGen === generation) {
        activeCleanup = result;
      } else {
        result();
      }
    } else if (isPromiseLike<void | PageCleanup>(result)) {
      Promise.resolve(result)
        .then((resolvedCleanup) => {
          if (typeof resolvedCleanup !== 'function') return;
          if (currentGen === generation) {
            activeCleanup = resolvedCleanup;
          } else {
            resolvedCleanup();
          }
        })
        .catch(() => {
          // Swallow async mount errors after lifecycle handoff
        });
    }
  };

  const handleBeforeSwap = () => {
    disposeCurrent();
  };

  targetDoc.addEventListener('astro:page-load', handlePageLoad);
  targetDoc.addEventListener('astro:before-swap', handleBeforeSwap);

  const unregister: PageCleanup = () => {
    targetDoc.removeEventListener('astro:page-load', handlePageLoad);
    targetDoc.removeEventListener('astro:before-swap', handleBeforeSwap);
    docMounts.delete(mount);
    disposeCurrent();
  };

  docMounts.set(mount, unregister);
  return unregister;
}

/**
 * Shared DOM ready helper to execute a callback when the DOM is interactive or complete.
 * If document is already loaded, executes callback immediately.
 * Otherwise, attaches a listener for DOMContentLoaded.
 *
 * @deprecated Prefer `onPageLifecycle` so scripts re-bind and clean up across Astro View Transitions.
 */
export function onDOMReady(callback: () => void): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (document.readyState !== 'loading') {
    callback();
  } else {
    document.addEventListener('DOMContentLoaded', callback, { once: true });
  }
}
