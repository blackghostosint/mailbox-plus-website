#!/usr/bin/env node
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule, parseScriptArgs } from './lib/cli-utils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export const INPUT_FILE = path.resolve(rootDir, 'public', 'logo.svg');
export const WEBP_OUTPUT = path.resolve(rootDir, 'public', 'logo.webp');
export const AVIF_OUTPUT = path.resolve(rootDir, 'public', 'logo.avif');

async function getSharp() {
  try {
    const mod = await import('sharp');
    return mod.default ?? mod;
  } catch (_err) {
    try {
      const astroPackagePath = path.resolve(rootDir, 'astro', 'package.json');
      const astroRequire = createRequire(astroPackagePath);
      return astroRequire('sharp');
    } catch (fallbackErr) {
      const message = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      throw new Error(`Failed to resolve 'sharp' module: ${message}`);
    }
  }
}

/**
 * Converts a source image into WebP and AVIF formats at quality 80.
 *
 * @param {{ input?: string, webpOutput?: string, avifOutput?: string }} [options]
 */
export async function convertImages(options = {}) {
  const input = options.input || INPUT_FILE;
  const webpOutput = options.webpOutput || WEBP_OUTPUT;
  const avifOutput = options.avifOutput || AVIF_OUTPUT;

  if (!fs.existsSync(input)) {
    const errorMsg = `Error: Source image '${input}' does not exist.`;
    console.error(errorMsg);
    process.exitCode = 1;
    throw new Error(errorMsg);
  }

  let sharp;
  try {
    sharp = await getSharp();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error loading sharp:', message);
    process.exitCode = 1;
    throw err;
  }

  try {
    const webpPromise = sharp(input).webp({ quality: 80 }).toFile(webpOutput);
    const avifPromise = sharp(input).avif({ quality: 80 }).toFile(avifOutput);

    const results = await Promise.all([webpPromise, avifPromise]);
    console.log(`Converted to WebP: ${webpOutput}`);
    console.log(`Converted to AVIF: ${avifOutput}`);
    return results;
  } catch (err) {
    console.error('Image conversion failed:', err);
    process.exitCode = 1;
    throw err;
  }
}

if (isMainModule(import.meta)) {
  parseScriptArgs();
  convertImages().catch(() => {
    // Error logged and process.exitCode set in convertImages
  });
}
