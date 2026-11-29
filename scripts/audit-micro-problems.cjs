#!/usr/bin/env node

/**
 * Compatibility CLI wrapper for `npm run audit:micro-problems` while root `package.json`
 * remains owner-only (`scripts/verify/check-supply-chain-actor.mjs`, PR #834).
 * Delegates execution directly to `tsx scripts/audit-micro-problems.ts`.
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { isMainModule } = require('./lib/cli-utils.ts');

if (isMainModule(__filename)) {
  const tsxCli = require.resolve('tsx/cli');
  const targetScript = path.join(__dirname, 'audit-micro-problems.ts');
  const result = spawnSync(process.execPath, [tsxCli, targetScript, ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}
