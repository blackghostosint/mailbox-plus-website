import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('verify.mjs doctor', () => {
  it('runs doctor command and passes env:completeness check', () => {
    const stdout = execSync('node scripts/verify/verify.mjs doctor --json', {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, SKIP_GITLEAKS: '1' },
    });

    const parsed = JSON.parse(stdout);
    expect(parsed.ok).toBe(true);

    const envCheck = parsed.results.find((r: { name: string }) => r.name === 'env:completeness');
    expect(envCheck).toBeDefined();
    expect(envCheck.pass).toBe(true);
    expect(envCheck.detail).toContain('30 keys mapped');

    const placementCheck = parsed.results.find(
      (r: { name: string }) => r.name === 'env:section-placement'
    );
    expect(placementCheck).toBeDefined();
    expect(placementCheck.pass).toBe(true);

    const docsParityCheck = parsed.results.find(
      (r: { name: string }) => r.name === 'env:docs-parity'
    );
    expect(docsParityCheck).toBeDefined();
    expect(docsParityCheck.pass).toBe(true);

    const sourceScanCheck = parsed.results.find(
      (r: { name: string }) => r.name === 'env:source-scan'
    );
    expect(sourceScanCheck).toBeDefined();
    expect(sourceScanCheck.pass).toBe(true);

    const gitleaksCheck = parsed.results.find((r: { name: string }) => r.name === 'gitleaks');
    expect(gitleaksCheck).toBeDefined();
    expect(gitleaksCheck.pass).toBe(true);
    expect(gitleaksCheck.detail).toContain('SKIP_GITLEAKS=1');

    const gitHooksCheck = parsed.results.find((r: { name: string }) => r.name === 'git-hooks');
    expect(gitHooksCheck).toBeDefined();
    expect(gitHooksCheck.pass).toBe(true);
    expect(gitHooksCheck.detail).toContain('git core.hooksPath configured');
    expect(gitHooksCheck.detail).toContain('.husky/pre-commit');
    expect(gitHooksCheck.detail).toContain('.husky/pre-push');
  }, 15000);

  it('fails doctor command when gitleaks is missing and SKIP_GITLEAKS is not set', () => {
    const envWithoutSkip = { ...process.env };
    delete envWithoutSkip.SKIP_GITLEAKS;

    let stdout = '';
    try {
      stdout = execSync('node scripts/verify/verify.mjs doctor --json', {
        cwd: ROOT,
        encoding: 'utf8',
        env: envWithoutSkip,
      });
    } catch (err: any) {
      stdout = err.stdout;
    }

    const parsed = JSON.parse(stdout);
    const gitleaksCheck = parsed.results.find((r: { name: string }) => r.name === 'gitleaks');
    expect(gitleaksCheck).toBeDefined();

    // Check behavior depends on whether gitleaks is installed on system PATH
    if (!gitleaksCheck.pass) {
      expect(gitleaksCheck.detail).toContain('gitleaks binary missing from PATH');
      expect(gitleaksCheck.fix).toContain('https://github.com/gitleaks/gitleaks');
    }
  }, 15000);

  it('fails git-hooks check when core.hooksPath is not configured to .husky', () => {
    let stdout = '';
    try {
      stdout = execSync('node scripts/verify/verify.mjs doctor --json', {
        cwd: ROOT,
        encoding: 'utf8',
        env: {
          ...process.env,
          SKIP_GITLEAKS: '1',
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'core.hooksPath',
          GIT_CONFIG_VALUE_0: 'invalid_path',
        },
      });
    } catch (err: any) {
      stdout = err.stdout;
    }

    const parsed = JSON.parse(stdout);
    expect(parsed.ok).toBe(false);

    const gitHooksCheck = parsed.results.find((r: { name: string }) => r.name === 'git-hooks');
    expect(gitHooksCheck).toBeDefined();
    expect(gitHooksCheck.pass).toBe(false);
    expect(gitHooksCheck.detail).toContain(
      "core.hooksPath not configured to .husky or .husky/_ (got: 'invalid_path')"
    );
    expect(gitHooksCheck.fix).toContain('npm run prepare');
  }, 15000);

  it('fails doctor command when a manifest variable is removed from .env.example', () => {
    const fs = require('node:fs');
    const envExamplePath = path.join(ROOT, '.env.example');
    const original = fs.readFileSync(envExamplePath, 'utf8');

    try {
      const mutated = original.replace(/^CONTACT_EMAIL=.*$/m, '');
      fs.writeFileSync(envExamplePath, mutated, 'utf8');

      let stdout = '';
      try {
        stdout = execSync('node scripts/verify/verify.mjs doctor --json', {
          cwd: ROOT,
          encoding: 'utf8',
          env: { ...process.env, SKIP_GITLEAKS: '1' },
        });
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      expect(parsed.ok).toBe(false);

      const envCheck = parsed.results.find((r: { name: string }) => r.name === 'env:completeness');
      expect(envCheck).toBeDefined();
      expect(envCheck.pass).toBe(false);
      expect(envCheck.detail).toContain('CONTACT_EMAIL');
    } finally {
      fs.writeFileSync(envExamplePath, original, 'utf8');
    }
  }, 15000);

  it('fails doctor command when a manifest variable is removed from docs/ENVIRONMENT.md', () => {
    const fs = require('node:fs');
    const envDocPath = path.join(ROOT, 'docs', 'ENVIRONMENT.md');
    const original = fs.readFileSync(envDocPath, 'utf8');

    try {
      const mutated = original.replace(/^\| `RECAPTCHA_SA_JSON_B64`.*$/m, '');
      fs.writeFileSync(envDocPath, mutated, 'utf8');

      let stdout = '';
      try {
        stdout = execSync('node scripts/verify/verify.mjs doctor --json', {
          cwd: ROOT,
          encoding: 'utf8',
          env: { ...process.env, SKIP_GITLEAKS: '1' },
        });
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      expect(parsed.ok).toBe(false);

      const docsParityCheck = parsed.results.find(
        (r: { name: string }) => r.name === 'env:docs-parity'
      );
      expect(docsParityCheck).toBeDefined();
      expect(docsParityCheck.pass).toBe(false);
      expect(docsParityCheck.detail).toContain('RECAPTCHA_SA_JSON_B64');
    } finally {
      fs.writeFileSync(envDocPath, original, 'utf8');
    }
  }, 15000);
});

describe('verify.mjs docs', () => {
  it('runs docs command and passes security docs checks', () => {
    const stdout = execSync('node scripts/verify/verify.mjs docs --json', {
      cwd: ROOT,
      encoding: 'utf8',
    });

    const parsed = JSON.parse(stdout);
    expect(parsed.ok).toBe(true);

    const envVarsCheck = parsed.results.find(
      (r: { name: string }) => r.name === 'doc:security-env-vars'
    );
    expect(envVarsCheck).toBeDefined();
    expect(envVarsCheck.pass).toBe(true);
    expect(envVarsCheck.detail).toContain(
      'all 30 environment variable(s) from .env.example are documented'
    );

    const headersCheck = parsed.results.find(
      (r: { name: string }) => r.name === 'doc:security-headers'
    );
    expect(headersCheck).toBeDefined();
    expect(headersCheck.pass).toBe(true);
    expect(headersCheck.detail).toContain('header configurations');
  }, 15000);

  it('fails doc:security-headers check when table header line references are swapped', () => {
    const fs = require('node:fs');
    const secPath = path.join(ROOT, 'docs', 'SECURITY.md');
    const originalSec = fs.readFileSync(secPath, 'utf8');

    try {
      // Swap X-Frame-Options and Permissions-Policy line references in SECURITY.md
      const swappedSec = originalSec
        .replace('`netlify.toml:73`', '`TEMP_REF`')
        .replace('`netlify.toml:76`', '`netlify.toml:73`')
        .replace('`TEMP_REF`', '`netlify.toml:76`');

      fs.writeFileSync(secPath, swappedSec, 'utf8');

      let stdout: string;
      try {
        stdout = execSync('node scripts/verify/verify.mjs docs --json', {
          cwd: ROOT,
          encoding: 'utf8',
        });
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      expect(parsed.ok).toBe(false);

      const headersCheck = parsed.results.find(
        (r: { name: string }) => r.name === 'doc:security-headers'
      );
      expect(headersCheck).toBeDefined();
      expect(headersCheck.pass).toBe(false);
      expect(headersCheck.detail).toContain('mismatched netlify.toml reference');
    } finally {
      const fs = require('node:fs');
      fs.writeFileSync(secPath, originalSec, 'utf8');
    }
  }, 15000);
});

describe('verify.mjs content:no-jargon', () => {
  it('outputs detected terms and docs link on content with jargon', () => {
    const fs = require('node:fs');
    const testArticlePath = path.join(
      ROOT,
      'content',
      'articles',
      'pack-ship',
      'test-jargon-sample.md'
    );
    const testArticleContent = `---
title: Test Jargon Article
slug: test-jargon-sample
description: This is a test description that meets length requirements and has enough character content to pass the description length gate cleanly.
intentKey: test-jargon-sample
category: pack-ship
pubDate: 2026-01-01T10:00:00-05:00
status: published
image: articles/pack-ship/test-jargon-sample-featured.webp
imageAlt: Descriptive alt text for featured test image
keywords: [test, jargon]
relatedServices: [/services/shipping/]
author: Mailbox Plus Team
---

We leverage state-of-the-art tools and utilize cutting-edge solutions to empower your business.
`;

    fs.mkdirSync(path.dirname(testArticlePath), { recursive: true });
    fs.writeFileSync(testArticlePath, testArticleContent, 'utf8');

    try {
      let stdout = '';
      try {
        stdout = execSync(
          `node scripts/verify/verify.mjs article content/articles/pack-ship/test-jargon-sample.md --strict --json --offline`,
          {
            cwd: ROOT,
            encoding: 'utf8',
          }
        );
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      const jargonCheck = parsed.results.find(
        (r: { name: string }) => r.name === 'content:no-jargon'
      );
      expect(jargonCheck).toBeDefined();
      expect(jargonCheck.pass).toBe(false);
      expect(jargonCheck.detail).toContain('leverage');
      expect(jargonCheck.detail).toContain('utilize');
      expect(jargonCheck.fix).toContain('docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate');
    } finally {
      if (fs.existsSync(testArticlePath)) {
        fs.unlinkSync(testArticlePath);
      }
    }
  }, 15000);
});

describe('verify.mjs article store photo manifest gate', () => {
  it('flags unmanifested store photo reference and fails verification', () => {
    const fs = require('node:fs');
    const testArticlePath = path.join(
      ROOT,
      'content',
      'articles',
      'document-services',
      'temp-unmanifested-test.md'
    );
    const content = `---
title: Test Article
description: A test article description that satisfies the target character length requirement for metadata.
slug: temp-unmanifested-test
category: document-services
intentKey: temp-unmanifested-test-key
pubDate: 2026-10-19T00:00:00Z
status: published
image: articles/document-services/test-featured.webp
imageAlt: A test featured image alternative text description
keywords: test, article
relatedServices:
  - /home-business/document-scanning/
author: Reviewed by Frank Schwarz, COO
---

![Unmanifested Store Photo](/articles/store-library/counter/unmanifested-test-photo.webp)
`;

    try {
      fs.writeFileSync(testArticlePath, content, 'utf8');

      let stdout = '';
      try {
        stdout = execSync(
          `node scripts/verify/verify.mjs article content/articles/document-services/temp-unmanifested-test.md --strict --offline --json`,
          {
            cwd: ROOT,
            encoding: 'utf8',
          }
        );
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      expect(parsed.ok).toBe(false);

      const imageBodyCheck = parsed.results.find((r: { name: string }) => r.name === 'image:body');
      expect(imageBodyCheck).toBeDefined();
      expect(imageBodyCheck.pass).toBe(false);
      expect(imageBodyCheck.detail).toContain(
        'articles/store-library/counter/unmanifested-test-photo.webp not in content/store-photos.json'
      );
    } finally {
      if (fs.existsSync(testArticlePath)) {
        fs.unlinkSync(testArticlePath);
      }
    }
  });

  it('passes store photo manifest check for valid store photo present in store-photos.json', () => {
    const fs = require('node:fs');
    const testArticlePath = path.join(
      ROOT,
      'content',
      'articles',
      'document-services',
      'temp-manifested-test.md'
    );
    const content = `---
title: Test Article
description: A test article description that satisfies the target character length requirement for metadata.
slug: temp-manifested-test
category: document-services
intentKey: temp-manifested-test-key
pubDate: 2026-10-19T00:00:00Z
status: published
image: articles/document-services/test-featured.webp
imageAlt: A test featured image alternative text description
keywords: test, article
relatedServices:
  - /home-business/document-scanning/
author: Reviewed by Frank Schwarz, COO
---

![Valid Store Photo](https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev/articles/store-library/counter/counter-01.webp)
`;

    try {
      fs.writeFileSync(testArticlePath, content, 'utf8');

      let stdout = '';
      try {
        stdout = execSync(
          `node scripts/verify/verify.mjs article content/articles/document-services/temp-manifested-test.md --strict --offline --json`,
          {
            cwd: ROOT,
            encoding: 'utf8',
          }
        );
      } catch (err: any) {
        stdout = err.stdout;
      }

      const parsed = JSON.parse(stdout);
      const imageBodyCheck = parsed.results.find((r: { name: string }) => r.name === 'image:body');
      expect(imageBodyCheck).toBeDefined();
      expect(imageBodyCheck.pass).toBe(true);
      expect(imageBodyCheck.detail).toContain('articles/store-library/counter/counter-01.webp');
    } finally {
      if (fs.existsSync(testArticlePath)) {
        fs.unlinkSync(testArticlePath);
      }
    }
  });

  it('accepts Mailbox Plus Editorial Team — Verified Against Store Policy in content:reviewer-entity', () => {
    const fs = require('node:fs');
    const testArticlePath = path.join(
      ROOT,
      'content',
      'articles',
      'document-services',
      'temp-editorial-attribution-test.md'
    );
    const content = `---
title: Editorial Attribution Test Article
description: A test article description that satisfies the target character length requirement for metadata.
slug: temp-editorial-attribution-test
category: document-services
intentKey: temp-editorial-attribution-test-key
pubDate: 2026-12-19T00:00:00Z
status: published
image: articles/document-services/test-featured.webp
imageAlt: A test featured image alternative text description
keywords: test, article
relatedServices:
  - /home-business/document-scanning/
author: 'Mailbox Plus Editorial Team — Verified Against Store Policy'
---

Body copy.
`;
    try {
      fs.writeFileSync(testArticlePath, content, 'utf8');
      let stdout = '';
      try {
        stdout = execSync(
          `node scripts/verify/verify.mjs article content/articles/document-services/temp-editorial-attribution-test.md --strict --offline --json`,
          { cwd: ROOT, encoding: 'utf8' }
        );
      } catch (err: any) {
        stdout = err.stdout;
      }
      const parsed = JSON.parse(stdout);
      const revCheck = parsed.results.find(
        (r: { name: string }) => r.name === 'content:reviewer-entity'
      );
      expect(revCheck).toBeDefined();
      expect(revCheck.pass).toBe(true);
    } finally {
      if (fs.existsSync(testArticlePath)) {
        fs.unlinkSync(testArticlePath);
      }
    }
  });
});

describe('verify.mjs usage', () => {
  it('exits with code 2 and prints npx tsx usage string for an unknown subcommand', () => {
    let exitCode: number | undefined;
    let stdout = '';

    try {
      stdout = execSync('npx tsx scripts/verify/verify.mjs unknown-subcommand', {
        cwd: ROOT,
        encoding: 'utf8',
      });
      exitCode = 0;
    } catch (err: any) {
      exitCode = err.status;
      stdout = err.stdout || '';
    }

    expect(exitCode).toBe(2);
    expect(stdout).toContain('usage: npx tsx scripts/verify/verify.mjs');
  }, 15000);
});
