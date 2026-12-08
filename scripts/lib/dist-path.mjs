import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { walkFiles } from './fs-traversal.ts';
import { getWorkspaceRoot } from './workspace-paths.ts';

const ROOT_DIR = getWorkspaceRoot();

export const GetHtmlFilesInputSchema = z.string({
  invalid_type_error: 'Directory path must be a string',
});
export const GetHtmlFilesOutputSchema = z.array(z.string());

/**
 * Recursively walks directory to find all .html files.
 * Enforces Zod runtime validation schema for inputs and outputs.
 * Delegates traversal to `walkFiles`, preserving symlink-to-directory alias
 * traversal and ancestor cycle protection.
 *
 * @param {string} dir Directory path to scan.
 * @param {string[]} [fileList=[]] Optional array accumulator for html file paths.
 * @returns {string[]} Array of absolute html file paths.
 */
export function getHtmlFiles(dir, fileList = []) {
  GetHtmlFilesInputSchema.parse(dir);

  const htmlFiles = walkFiles(dir, {
    ignoreDirs: [],
    filter: (_filePath, entryName) => entryName.endsWith('.html'),
  });

  fileList.push(...htmlFiles);

  return GetHtmlFilesOutputSchema.parse(fileList);
}

/**
 * Resolves the build output directory (dist).
 *
 * Probe order:
 * 1. process.env.DIST_DIR (if set and valid on disk)
 * 2. Root dist directory (<ROOT>/dist)
 * 3. Package output directory (<ROOT>/astro/dist)
 *
 * If no valid candidate exists, emits a clear error message instructing
 * the user to run `npm run build` and returns the default root dist path.
 *
 * @returns {string} Absolute path to resolved dist directory.
 */
export function resolveDistDir() {
  if (process.env.DIST_DIR && process.env.DIST_DIR.trim() !== '') {
    const envDist = path.resolve(process.env.DIST_DIR.trim());
    if (fs.existsSync(envDist) && fs.statSync(envDist).isDirectory()) {
      return envDist;
    }
    console.error(
      `Error: dist directory "${envDist}" specified by DIST_DIR does not exist. Please run "npm run build" first.`
    );
    process.exit(1);
  }

  const candidates = [path.resolve(ROOT_DIR, 'dist'), path.resolve(ROOT_DIR, 'astro', 'dist')];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }

  const primaryDist = candidates[0];
  console.error('Error: dist directory does not exist. Please run "npm run build" first.');
  return primaryDist;
}

export { ROOT_DIR };
