import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const REL_SCRIPT = 'scripts/verify/scorer-ruler.mjs';

describe('scorer-ruler CLI migration', () => {
  it('does not execute main() when imported as a module under Vitest', async () => {
    const mod = await import('../scorer-ruler.mjs');
    expect(mod).toBeDefined();
  });

  it('does not execute main() when imported natively under Node 22 without tsx', () => {
    const res = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `await import('./${REL_SCRIPT}'); console.log('loaded');`],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe('loaded');
  });

  it('parses --runs, --model, and --json via parseScriptArgs under tsx and exits 1 when runs fail', () => {
    const res = spawnSync(
      process.execPath,
      ['--import', 'tsx', REL_SCRIPT, '--runs', '1', '--model', 'test/ruler-model', '--json'],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, NOUS_API_KEY: '', OPENROUTER_API_KEY: '' },
        encoding: 'utf8',
      }
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain('model=test/ruler-model');
    const jsonLine = res.stdout
      .trim()
      .split('\n')
      .find((line) => line.startsWith('{'));
    expect(jsonLine).toBeDefined();
    const payload = JSON.parse(jsonLine!) as {
      alarmed: boolean;
      mean_deviation: number | null;
      rows: Array<{ file: string; error?: string }>;
    };
    expect(payload.alarmed).toBe(true);
    expect(payload.rows.length).toBeGreaterThanOrEqual(3);
  });
});
