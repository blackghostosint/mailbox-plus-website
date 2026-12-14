import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ENV_MANIFEST,
  IGNORED_SOURCE_ENV_VARS,
  checkEnvExampleSectionPlacement,
  extractEnvironmentDocTableKeys,
  extractSecurityDocTableKeys,
  findUndocumentedSourceEnvReads,
  getClientSafeViteVars,
  getExpectedEnvExampleKeys,
  getExpectedEnvironmentDocKeys,
  getExpectedSecurityDocKeys,
} from '../../lib/env-manifest.ts';

describe('scripts/lib/env-manifest.ts', () => {
  it('defines unique variable names with expected client-safe and manifest entries', () => {
    const names = ENV_MANIFEST.map((entry) => entry.name);
    expect(new Set(names).size).toBe(names.length);

    const clientSafeVite = getClientSafeViteVars();
    expect(clientSafeVite.has('VITE_R2_PUBLIC_BASE_URL')).toBe(true);
    expect(clientSafeVite.has('VITE_RECAPTCHA_SITE_KEY')).toBe(true);
    expect(clientSafeVite.has('VITE_SITE_URL')).toBe(true);
    expect(clientSafeVite.has('VITE_GOOGLE_MAPS_KEY')).toBe(false);
    expect(clientSafeVite.has('RECAPTCHA_SITE_KEY')).toBe(false);

    const envExampleKeys = getExpectedEnvExampleKeys();
    expect(envExampleKeys).toContain('RECAPTCHA_SA_JSON_B64');
    expect(envExampleKeys).toContain('VITE_SITE_URL');
    expect(envExampleKeys).not.toContain('VITE_GOOGLE_MAPS_KEY');

    const envDocKeys = getExpectedEnvironmentDocKeys();
    expect(envDocKeys).toContain('DEPLOY_PRIME_URL');
    expect(envDocKeys).toContain('URL');
    expect(envDocKeys).toContain('NETLIFY_DEV');
    expect(envDocKeys).toContain('CONTEXT');
    expect(envDocKeys).toContain('RECAPTCHA_ENTERPRISE_PROJECT');
    expect(envDocKeys).toContain('RECAPTCHA_ENTERPRISE_KEY_ID');
    expect(envDocKeys).toContain('RECAPTCHA_SA_JSON_B64');

    const secDocKeys = getExpectedSecurityDocKeys();
    expect(secDocKeys).toContain('VITE_SITE_URL');
    expect(secDocKeys).toContain('RECAPTCHA_SA_JSON_B64');
    expect(secDocKeys).not.toContain('VITE_GOOGLE_MAPS_KEY');
  });

  it('rejects non-client-safe server secrets placed under the Vite client section of .env.example', () => {
    const misfiled = `
# 1. Client Build & Frontend Assets (Vite)
VITE_R2_PUBLIC_BASE_URL=https://example.com
RECAPTCHA_ENTERPRISE_PROJECT=my_project
RECAPTCHA_SA_JSON_B64=abc123

# 2. Netlify Serverless Functions & Backend API
STRIPE_SECRET_KEY=sk_test_123
`;
    const result = checkEnvExampleSectionPlacement(misfiled);
    expect(result.pass).toBe(false);
    expect(result.misplaced).toEqual(['RECAPTCHA_ENTERPRISE_PROJECT', 'RECAPTCHA_SA_JSON_B64']);

    const valid = `
# 1. Client Build & Frontend Assets (Vite)
VITE_R2_PUBLIC_BASE_URL=https://example.com
VITE_RECAPTCHA_SITE_KEY=6Lc123
RECAPTCHA_SITE_KEY=6Lc123
# VITE_SITE_URL=https://mailboxplusohio.com

# 2. Netlify Serverless Functions & Backend API
RECAPTCHA_ENTERPRISE_PROJECT=my_project
RECAPTCHA_ENTERPRISE_KEY_ID=key_id
RECAPTCHA_SA_JSON_B64=abc123
STRIPE_SECRET_KEY=sk_test_123
`;
    const validResult = checkEnvExampleSectionPlacement(valid);
    expect(validResult.pass).toBe(true);
    expect(validResult.misplaced).toEqual([]);
  });

  it('extracts documented keys from ENVIRONMENT.md and SECURITY.md tables', () => {
    const envDoc = `
| Variable | Description | Default |
| --- | --- | --- |
| \`VITE_SITE_URL\` | Site URL | \`https://mailboxplusohio.com\` |
| \`VITE_GOOGLE_MAPS_KEY\` | Stale key | \`AIza...\` |
`;
    const envKeys = extractEnvironmentDocTableKeys(envDoc);
    expect(envKeys.has('VITE_SITE_URL')).toBe(true);
    expect(envKeys.has('VITE_GOOGLE_MAPS_KEY')).toBe(true);

    const secDoc = `
## 4. Secret Rotation Guide

| Secret / Variable | Where to update | Impact |
| --- | --- | --- |
| \`STRIPE_SECRET_KEY\` | Netlify | Checkout fails |
| Netlify deploy token | GitHub | CI breaks |

## 5. CSP Report Monitoring
| \`NOT_IN_SECTION_4\` | Ignored | Ignored |
`;
    const secKeys = extractSecurityDocTableKeys(secDoc);
    expect(secKeys.has('STRIPE_SECRET_KEY')).toBe(true);
    expect(secKeys.has('NOT_IN_SECTION_4')).toBe(false);
  });

  it('flags undocumented process.env and import.meta.env reads while ignoring allowlisted runtime vars and comments', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-manifest-scan-'));
    try {
      const srcDir = path.join(tmpDir, 'astro', 'src');
      const fnDir = path.join(tmpDir, 'netlify', 'functions');
      fs.mkdirSync(srcDir, { recursive: true });
      fs.mkdirSync(fnDir, { recursive: true });

      fs.writeFileSync(
        path.join(srcDir, 'sample.ts'),
        `
// process.env.COMMENTED_OUT_VAR
/* import.meta.env.BLOCK_COMMENT_VAR */
export const a = import.meta.env.VITE_SITE_URL;
export const b = import.meta.env.DEV;
export const c = import.meta.env.VITE_UNDOCUMENTED_CLIENT_KEY;
`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(fnDir, 'handler.ts'),
        `
export const x = process.env.NODE_ENV;
export const y = process.env.VITEST;
export const z = process.env.CI;
export const u = process.env.UNDOCUMENTED_SERVER_SECRET;
`,
        'utf8'
      );

      expect(IGNORED_SOURCE_ENV_VARS.has('NODE_ENV')).toBe(true);
      expect(IGNORED_SOURCE_ENV_VARS.has('VITEST')).toBe(true);
      expect(IGNORED_SOURCE_ENV_VARS.has('CI')).toBe(true);

      const findings = findUndocumentedSourceEnvReads(tmpDir);
      expect(findings).toEqual([
        { key: 'UNDOCUMENTED_SERVER_SECRET', files: ['netlify/functions/handler.ts'] },
        { key: 'VITE_UNDOCUMENTED_CLIENT_KEY', files: ['astro/src/sample.ts'] },
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
