import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

describe('vault-sync sync.sh remote path execution', () => {
  it('passes raw quoted VAULT_REMOTE_PATH to scp without backslash escaping', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-test-'));
    try {
      const repoRoot = path.resolve(__dirname, '../..');
      const syncScript = path.join(repoRoot, 'scripts/vault-sync/sync.sh');

      // Create a mock scp binary that logs arguments to a file
      const mockBinDir = path.join(tmpDir, 'bin');
      fs.mkdirSync(mockBinDir, { recursive: true });
      const mockScpLog = path.join(tmpDir, 'scp_args.txt');

      const mockScpScript = `#!/usr/bin/env bash
echo "$@" >> "${mockScpLog}"
exit 0
`;
      const mockScpPath = path.join(mockBinDir, 'scp');
      fs.writeFileSync(mockScpPath, mockScpScript, { mode: 0o755 });

      // Run sync.sh with a custom PATH including our mock scp, and mock VAULT_REMOTE_PATH
      // DRY_RUN is 0 so it reaches the scp branch
      const testRemotePath = '/mnt/storage1/Obsidian/MainVault/Mailbox Plus/Knowledge/';
      const testHost = 'user@test-server';

      execFileSync('bash', [syncScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          PATH: `${mockBinDir}:${process.env.PATH}`,
          DRY_RUN: '0',
          DEST_DIR: '',
          SSH_HOST: testHost,
          VAULT_REMOTE_PATH: testRemotePath,
        },
        encoding: 'utf8',
      });

      expect(fs.existsSync(mockScpLog)).toBe(true);
      const logContent = fs.readFileSync(mockScpLog, 'utf8');
      // Verify scp was called with raw quoted path user@test-server:/mnt/storage1/Obsidian/MainVault/Mailbox Plus/Knowledge/
      expect(logContent).toContain(
        'user@test-server:/mnt/storage1/Obsidian/MainVault/Mailbox Plus/Knowledge/'
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);

  it('handles paths with multiple trailing slashes and special characters without backslash escaping', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-test-'));
    try {
      const repoRoot = path.resolve(__dirname, '../..');
      const syncScript = path.join(repoRoot, 'scripts/vault-sync/sync.sh');

      const mockBinDir = path.join(tmpDir, 'bin');
      fs.mkdirSync(mockBinDir, { recursive: true });
      const mockScpLog = path.join(tmpDir, 'scp_args.txt');

      const mockScpScript = `#!/usr/bin/env bash
echo "$@" >> "${mockScpLog}"
exit 0
`;
      const mockScpPath = path.join(mockBinDir, 'scp');
      fs.writeFileSync(mockScpPath, mockScpScript, { mode: 0o755 });

      const testRemotePath = '/mnt/storage1/Vault\'s "Special" Path ($1)///';
      const testHost = 'user@host';

      execFileSync('bash', [syncScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          PATH: `${mockBinDir}:${process.env.PATH}`,
          DRY_RUN: '0',
          DEST_DIR: '',
          SSH_HOST: testHost,
          VAULT_REMOTE_PATH: testRemotePath,
        },
        encoding: 'utf8',
      });

      expect(fs.existsSync(mockScpLog)).toBe(true);
      const logContent = fs.readFileSync(mockScpLog, 'utf8');
      expect(logContent).toContain('user@host:/mnt/storage1/Vault\'s "Special" Path ($1)/');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);

  it('completes dry-run execution when DRY_RUN=1 without invoking scp', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const syncScript = path.join(repoRoot, 'scripts/vault-sync/sync.sh');

    const output = execFileSync('bash', [syncScript], {
      cwd: repoRoot,
      env: {
        ...process.env,
        DRY_RUN: '1',
      },
      encoding: 'utf8',
    });

    expect(output).toContain(
      'DRY_RUN mode enabled. Dry run completed successfully without upload.'
    );
  });

  it('copies notes to local destination when DEST_DIR is specified', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-dest-test-'));
    try {
      const repoRoot = path.resolve(__dirname, '../..');
      const syncScript = path.join(repoRoot, 'scripts/vault-sync/sync.sh');
      const destDir = path.join(tmpDir, 'destination folder');

      const output = execFileSync('bash', [syncScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          DRY_RUN: '0',
          DEST_DIR: destDir,
        },
        encoding: 'utf8',
      });

      expect(output).toContain(`Copying synced notes to local destination: ${destDir}`);
      expect(fs.existsSync(destDir)).toBe(true);
      const files = fs.readdirSync(destDir);
      expect(files.length).toBeGreaterThan(0);
      expect(files.some((f) => f.endsWith('.md'))).toBe(true);
      expect(files).not.toContain('vault-manifest.json');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

interface VaultManifest {
  generatedAt: string;
  files: string[];
  counts: {
    faqs: number;
    articles: number;
    serviceCategories: number;
    serviceAreas: number;
    locations: number;
  };
}

describe('vault-sync manifest, generator, verify-links, and docs contract', () => {
  const repoRoot = path.resolve(__dirname, '../..');
  const syncScript = path.join(repoRoot, 'scripts/vault-sync/sync.sh');
  const genScript = path.join(repoRoot, 'scripts/vault-sync/vault-generate.py');
  const verifyLinksScript = path.join(repoRoot, 'scripts/vault-sync/verify-links.py');

  it('emits vault-manifest.json matching staged/upload files and live config counts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-manifest-'));
    try {
      const tmpData = path.join(tmpDir, 'vault-data.json');
      const stageDir = path.join(tmpDir, 'stage', 'Knowledge');
      const uploadDir = path.join(tmpDir, 'upload');
      const destDir = path.join(tmpDir, 'dest');

      execFileSync('bash', [syncScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          TMP_DATA: tmpData,
          STAGE: stageDir,
          UPLOAD: uploadDir,
          DRY_RUN: '0',
          DEST_DIR: destDir,
        },
        encoding: 'utf8',
      });

      const manifestPath = path.join(stageDir, 'vault-manifest.json');
      expect(fs.existsSync(manifestPath)).toBe(true);
      expect(fs.existsSync(path.join(uploadDir, 'vault-manifest.json'))).toBe(false);
      expect(fs.existsSync(path.join(destDir, 'vault-manifest.json'))).toBe(false);

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as VaultManifest;
      const extracted = JSON.parse(fs.readFileSync(tmpData, 'utf8')) as {
        services: Record<string, unknown[]>;
        serviceAreas: unknown[];
        locations: { primary: unknown[]; secondary: unknown[] };
      };

      expect(manifest.files.length).toBeGreaterThan(0);
      expect(manifest.files).not.toContain('Knowledge Hub.md');
      expect(manifest.files).not.toContain('vault-manifest.json');
      expect(manifest.files.every((f) => f.endsWith('.md'))).toBe(true);

      const expectedSorted = [...manifest.files].sort();
      const stageMdFiles = fs
        .readdirSync(stageDir)
        .filter((f) => f.endsWith('.md'))
        .sort();
      const uploadFiles = fs.readdirSync(uploadDir).sort();
      const destFiles = fs.readdirSync(destDir).sort();

      expect(stageMdFiles).toEqual(expectedSorted);
      expect(uploadFiles).toEqual(expectedSorted);
      expect(destFiles).toEqual(expectedSorted);

      expect(manifest.counts.serviceCategories).toBe(Object.keys(extracted.services).length);
      expect(manifest.counts.serviceAreas).toBe(extracted.serviceAreas.length);
      expect(manifest.counts.locations).toBe(
        extracted.locations.primary.length + extracted.locations.secondary.length
      );
      expect(manifest.counts.faqs).toBeGreaterThan(0);
      expect(manifest.counts.articles).toBeGreaterThan(0);

      const faqHub = fs.readFileSync(path.join(stageDir, 'FAQ Hub.md'), 'utf8');
      const headingMatch = faqHub.match(/^# FAQ Hub — (\d+) FAQs from the Website$/m);
      const footerMatch = faqHub.match(/^\*\*Total FAQs in this note: (\d+)\.\*\*$/m);
      expect(headingMatch).not.toBeNull();
      expect(footerMatch).not.toBeNull();
      expect(Number(headingMatch![1])).toBe(manifest.counts.faqs);
      expect(Number(footerMatch![1])).toBe(manifest.counts.faqs);
      expect(faqHub).not.toContain('## Specialty');

      const articlesIndex = fs.readFileSync(path.join(stageDir, 'Articles Index.md'), 'utf8');
      const articlesFooterMatch = articlesIndex.match(/^\*\*Total articles: (\d+)\.\*\*$/m);
      expect(articlesFooterMatch).not.toBeNull();
      expect(Number(articlesFooterMatch![1])).toBe(manifest.counts.articles);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);

  it('excludes draft and draft-noindex articles and computes deduplicated FAQ counts on fixture data', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-fixture-'));
    try {
      const fixtureRepo = path.join(tmpDir, 'repo');
      const articlesDir = path.join(fixtureRepo, 'content', 'articles', 'shipping');
      const outDir = path.join(tmpDir, 'out');
      const fixtureDataPath = path.join(tmpDir, 'vault-data.json');
      fs.mkdirSync(articlesDir, { recursive: true });

      const fixtureData = {
        siteConfig: {
          name: 'Mailbox Plus',
          legalName: 'Mailbox Plus LLC',
          tagline: 'Fast shipping',
          domain: 'mailboxplus.example',
          description: 'Local shipping store',
          contact: {
            phone: '555-0100',
            email: 'info@mailboxplus.example',
            address: {
              street: '100 Main St',
              city: 'Painesville',
              state: 'OH',
              zip: '44077',
            },
          },
          geo: { lat: 41.7, lng: -81.2 },
          hours: { monday: '9-5' },
          social: {
            facebook: 'https://facebook.com/example',
            instagram: 'https://instagram.com/example',
            nextdoor: 'https://nextdoor.com/example',
          },
          areaServed: ['Painesville'],
        },
        services: {
          core: [
            {
              id: 'pack-ship',
              serviceName: 'Pack & Ship',
              slug: 'pack-ship',
              heroTitle: 'Pack & Ship',
              heroSubtitle: 'Ship with confidence',
            },
          ],
        },
        serviceAreas: [
          {
            city: 'Painesville',
            serviceName: 'Painesville Shipping',
            slug: 'painesville',
            canonicalUrl: 'https://mailboxplus.example/areas/painesville/',
          },
        ],
        locations: {
          primary: [{ name: 'Painesville', county: 'Lake' }],
          secondary: [{ name: 'Mentor', county: 'Lake' }],
        },
        faqs: {
          generalShipping: [{ question: 'Gen Ship Q1?', answer: 'Answer 1' }],
          generalCopyPrint: [{ question: 'Gen Print Q1?', answer: 'Answer 2' }],
          generalHomeBusiness: [{ question: 'Gen Biz Q1?', answer: 'Answer 3' }],
          categories: {
            'pack-ship:boxes': [
              { question: 'Duplicate Q?', answer: 'First answer' },
              { question: 'Duplicate Q?', answer: 'Duplicate answer' },
            ],
            'notary:walkin': [{ question: 'Notary Q1?', answer: 'Walk-in notary' }],
          },
        },
      };
      fs.writeFileSync(fixtureDataPath, JSON.stringify(fixtureData, null, 2));

      fs.writeFileSync(
        path.join(articlesDir, 'published-guide.md'),
        `---\ntitle: Published Guide\nslug: published-guide\ncategory: shipping\nstatus: published\npubDate: 2026-01-10\n---\nBody\n`
      );
      fs.writeFileSync(
        path.join(articlesDir, 'implicit-published.md'),
        `---\ntitle: Implicit Published\nslug: implicit-published\ncategory: shipping\npubDate: 2026-01-11\n---\nBody\n`
      );
      fs.writeFileSync(
        path.join(articlesDir, 'wip-draft.md'),
        `---\ntitle: WIP Draft Article\nslug: wip-draft\ncategory: shipping\nstatus: draft\npubDate: 2026-01-12\n---\nBody\n`
      );
      fs.writeFileSync(
        path.join(articlesDir, 'hidden-draft.md'),
        `---\ntitle: Hidden Noindex Draft\nslug: hidden-draft\ncategory: shipping\nstatus: draft-noindex\npubDate: 2026-01-13\n---\nBody\n`
      );

      execFileSync('python3', [genScript, fixtureDataPath, outDir], {
        cwd: repoRoot,
        env: {
          ...process.env,
          REPO_ROOT: fixtureRepo,
        },
        encoding: 'utf8',
      });

      const manifest = JSON.parse(
        fs.readFileSync(path.join(outDir, 'vault-manifest.json'), 'utf8')
      ) as VaultManifest;

      expect(manifest.counts).toEqual({
        faqs: 5,
        articles: 2,
        serviceCategories: 1,
        serviceAreas: 1,
        locations: 2,
      });

      const generatedMdFiles = fs
        .readdirSync(outDir)
        .filter((f) => f.endsWith('.md'))
        .sort();
      expect(generatedMdFiles).toEqual([...manifest.files].sort());

      const faqHub = fs.readFileSync(path.join(outDir, 'FAQ Hub.md'), 'utf8');
      expect(faqHub).toContain('# FAQ Hub — 5 FAQs from the Website');
      expect(faqHub).toContain('**Total FAQs in this note: 5.**');

      const articlesIndex = fs.readFileSync(path.join(outDir, 'Articles Index.md'), 'utf8');
      expect(articlesIndex).toContain('Published Guide');
      expect(articlesIndex).toContain('Implicit Published');
      expect(articlesIndex).not.toContain('WIP Draft Article');
      expect(articlesIndex).not.toContain('wip-draft');
      expect(articlesIndex).not.toContain('Hidden Noindex Draft');
      expect(articlesIndex).not.toContain('hidden-draft');
      expect(articlesIndex).toContain('**Total articles: 2.**');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails sync.sh staging when a manifest-declared file is missing', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-missing-'));
    try {
      const mockRepo = path.join(tmpDir, 'repo');
      fs.mkdirSync(path.join(mockRepo, 'astro'), { recursive: true });
      fs.writeFileSync(
        path.join(mockRepo, 'astro/package.json'),
        JSON.stringify({
          name: 'mock-astro',
          scripts: {
            test: 'node -e "fs.writeFileSync(process.env.TMP_DATA, \'{}\')"',
          },
        })
      );

      const mockGenPath = path.join(tmpDir, 'mock-gen.py');
      fs.writeFileSync(
        mockGenPath,
        [
          'import json, os, sys',
          'os.makedirs(sys.argv[2], exist_ok=True)',
          'open(os.path.join(sys.argv[2], "Business Identity.md"), "w").write("ok")',
          'open(os.path.join(sys.argv[2], "vault-manifest.json"), "w").write(json.dumps({"files": ["Business Identity.md", "Missing Note.md"]}))',
        ].join('\n')
      );

      const res = spawnSync('bash', [syncScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          REPO: mockRepo,
          GEN: mockGenPath,
          TMP_DATA: path.join(tmpDir, 'vault-data.json'),
          STAGE: path.join(tmpDir, 'stage/Knowledge'),
          UPLOAD: path.join(tmpDir, 'upload'),
          DRY_RUN: '1',
        },
        encoding: 'utf8',
      });

      expect(res.status).not.toBe(0);
      expect(`${res.stdout}${res.stderr}`).toContain('Missing Note.md');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails verify-links.py on missing vault directory and passes on valid vault', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-verify-links-'));
    try {
      const missingVault = path.join(tmpDir, 'does-not-exist');

      const argRes = spawnSync('python3', [verifyLinksScript, missingVault], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      expect(argRes.status).not.toBe(0);
      expect(argRes.stderr).toContain('Vault directory not found');
      expect(argRes.stderr).toContain('Usage:');

      const envRes = spawnSync('python3', [verifyLinksScript], {
        cwd: repoRoot,
        env: { ...process.env, VAULT_PATH: missingVault },
        encoding: 'utf8',
      });
      expect(envRes.status).not.toBe(0);
      expect(envRes.stderr).toContain('Vault directory not found');

      const validVault = path.join(tmpDir, 'valid-vault');
      const knowledgeDir = path.join(validVault, 'Knowledge');
      fs.mkdirSync(knowledgeDir, { recursive: true });
      fs.writeFileSync(path.join(knowledgeDir, 'Alpha.md'), 'See [[Beta Note]] for details.\n');
      fs.writeFileSync(path.join(knowledgeDir, 'Beta Note.md'), 'Target note.\n');

      const okRes = spawnSync('python3', [verifyLinksScript, validVault], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      expect(okRes.status).toBe(0);
      expect(okRes.stdout).toContain('ALL LINKS RESOLVE');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps vault-sync README.md and vault-extract.test.ts aligned with outputs and CLI paths', () => {
    const readme = fs.readFileSync(path.join(repoRoot, 'scripts/vault-sync/README.md'), 'utf8');
    expect(readme).not.toContain('Knowledge Hub');
    expect(readme).not.toMatch(/116 articles|\(18\)|\(10\)|171 FAQs/);
    expect(readme).toContain('scripts/vault-sync/verify-links.py <vault-path>');
    expect(readme).toContain('VAULT_PATH=');
    expect(readme).toContain('vault-manifest.json');
    expect(fs.existsSync(path.join(repoRoot, 'astro/src/scripts/vault-extract.test.ts'))).toBe(
      true
    );
    expect(fs.existsSync(verifyLinksScript)).toBe(true);

    const extractFirstLine = fs
      .readFileSync(path.join(repoRoot, 'astro/src/scripts/vault-extract.test.ts'), 'utf8')
      .split('\n')[0];
    expect(extractFirstLine).toContain('npx vitest run src/scripts/vault-extract.test.ts');
  });
});
