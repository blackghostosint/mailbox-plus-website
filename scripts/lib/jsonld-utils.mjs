const JSONLD_SCRIPT_REGEX =
  /<script\s+[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi;

/**
 * @typedef {{ ok: true, data: unknown } | { ok: false, error: unknown }} JsonLdBlockResult
 */

/**
 * Extracts and parses all `<script type="application/ld+json">` blocks from an HTML string.
 *
 * @param {string} html HTML content to scan.
 * @returns {JsonLdBlockResult[]} Parsed block results in document order.
 */
export function extractJsonLdBlocks(html) {
  /** @type {JsonLdBlockResult[]} */
  const blocks = [];

  for (const match of html.matchAll(JSONLD_SCRIPT_REGEX)) {
    const scriptContent = match[1].trim();
    try {
      blocks.push({ ok: true, data: JSON.parse(scriptContent) });
    } catch (error) {
      blocks.push({ ok: false, error });
    }
  }

  return blocks;
}

/**
 * Recursively traverses a parsed JSON-LD value (nested arrays and plain objects),
 * invoking `onMatch(value, key)` whenever an object property name is in `targetKeys`.
 *
 * @param {unknown} node Parsed JSON-LD value to traverse.
 * @param {Iterable<string>} targetKeys Property names to match.
 * @param {(value: unknown, key: string) => void} onMatch Callback invoked on each matched property.
 * @returns {void}
 */
export function traverseJsonLd(node, targetKeys, onMatch) {
  const keySet = targetKeys instanceof Set ? targetKeys : new Set(targetKeys);

  /**
   * @param {unknown} current
   */
  function walk(current) {
    if (!current || typeof current !== 'object') return;
    if (Array.isArray(current)) {
      for (const item of current) {
        walk(item);
      }
      return;
    }
    const record = /** @type {Record<string, unknown>} */ (current);
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (keySet.has(key)) {
        onMatch(value, key);
      }
      walk(value);
    }
  }

  walk(node);
}
