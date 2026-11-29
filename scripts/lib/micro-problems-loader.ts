import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CANONICAL_R2_BASE_URL } from '../../astro/src/lib/media.ts';
import type { Service } from '../../astro/src/types/services.ts';
import { getWorkspaceRoot } from './workspace-paths.ts';

export const DEFAULT_R2_PUBLIC_BASE_URL = CANONICAL_R2_BASE_URL;

export const MICRO_PROBLEMS_KNOWN_ORDER = [
  'returns.ts',
  'shipping.ts',
  'packaging.ts',
  'misc.ts',
  'regulated.ts',
] as const;

/**
 * Ensures `process.env.VITE_R2_PUBLIC_BASE_URL` is populated with a valid fallback
 * URL when unset or blank so micro-problem shard modules resolve media URLs consistently.
 */
export function ensureR2PublicBaseUrl(fallbackUrl: string = DEFAULT_R2_PUBLIC_BASE_URL): string {
  if (!process.env.VITE_R2_PUBLIC_BASE_URL || !process.env.VITE_R2_PUBLIC_BASE_URL.trim()) {
    process.env.VITE_R2_PUBLIC_BASE_URL = fallbackUrl;
  }
  return process.env.VITE_R2_PUBLIC_BASE_URL;
}

ensureR2PublicBaseUrl();

/**
 * Sorts micro-problem shard filenames using the canonical `MICRO_PROBLEMS_KNOWN_ORDER`
 * first, followed by any additional shard files in lexicographical order.
 */
export function sortMicroProblemFiles(
  files: readonly string[],
  knownOrder: readonly string[] = MICRO_PROBLEMS_KNOWN_ORDER
): string[] {
  return [...files].sort((a, b) => {
    const idxA = knownOrder.indexOf(a);
    const idxB = knownOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Discovers and sorts micro-problem TypeScript configuration shard files in a directory,
 * excluding `index.ts` and declaration files.
 */
export function getMicroProblemShardFiles(
  microProblemsDir: string = path.join(getWorkspaceRoot(), 'astro/src/config/micro-problems')
): string[] {
  if (!fs.existsSync(microProblemsDir)) {
    return [];
  }

  const candidateFiles = fs
    .readdirSync(microProblemsDir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts') && file !== 'index.ts');

  return sortMicroProblemFiles(candidateFiles);
}

/**
 * Loads all micro-problem `Service` configurations from the shard directory in canonical
 * order using native dynamic module evaluation.
 */
export async function loadMicroProblems(
  microProblemsDir: string = path.join(getWorkspaceRoot(), 'astro/src/config/micro-problems')
): Promise<Service[]> {
  ensureR2PublicBaseUrl();

  const files = getMicroProblemShardFiles(microProblemsDir);
  if (files.length === 0) {
    return [];
  }

  const microProblemsList: Service[] = [];
  for (const file of files) {
    const filePath = path.resolve(microProblemsDir, file);
    const moduleSpecifier = process.platform === 'win32' ? pathToFileURL(filePath).href : filePath;
    const mod = (await import(moduleSpecifier)) as Record<string, unknown>;
    for (const val of Object.values(mod)) {
      if (Array.isArray(val)) {
        microProblemsList.push(...(val as Service[]));
      }
    }
  }

  return microProblemsList;
}
