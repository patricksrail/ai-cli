import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureLocalBuild, recordBuild } from './local-build.mjs';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ai-checkout-'));
  for (const path of ['packages/ai-cli/src', 'packages/ai-cli/scripts', 'packages/ai-cli/dist', 'scripts', 'node_modules']) mkdirSync(join(root, path), { recursive: true });
  for (const path of ['bun.lock', 'package.json', 'packages/ai-cli/package.json', 'packages/ai-cli/src/index.ts', 'packages/ai-cli/scripts/build.mjs', 'scripts/local-build.mjs']) writeFileSync(join(root, path), '{}');
  return root;
}

test('changed source rebuilds; changed dependencies install before rebuild; unchanged checkout does neither', async () => {
  const root = fixture(), calls = [];
  const run = async args => {
    calls.push(args.join(' '));
    if (args.includes('build')) {
      writeFileSync(join(root, 'packages/ai-cli/dist/index.js'), '// built');
      recordBuild(root);
    }
  };
  try {
    await ensureLocalBuild(root, run);
    assert.deepEqual(calls, ['install --frozen-lockfile', 'run --cwd packages/ai-cli build']);
    calls.length = 0;
    await ensureLocalBuild(root, run);
    assert.deepEqual(calls, []);
    writeFileSync(join(root, 'packages/ai-cli/src/index.ts'), '// changed');
    await ensureLocalBuild(root, run);
    assert.deepEqual(calls, ['run --cwd packages/ai-cli build']);
    calls.length = 0;
    writeFileSync(join(root, 'bun.lock'), 'changed lock');
    await ensureLocalBuild(root, run);
    assert.deepEqual(calls, ['install --frozen-lockfile', 'run --cwd packages/ai-cli build']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('failed refresh rejects instead of accepting a stale executable', async () => {
  const root = fixture();
  try {
    writeFileSync(join(root, 'packages/ai-cli/dist/index.js'), '// stale');
    await assert.rejects(ensureLocalBuild(root, async () => { throw new Error('install failed'); }), /install failed/);
    // A failure releases the lock, permitting a subsequent repaired build.
    await ensureLocalBuild(root, async args => { if (args.includes('build')) recordBuild(root); });
  } finally { rmSync(root, { recursive: true, force: true }); }
});
