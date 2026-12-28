// Local checkout freshness, shared by the launcher and build script. Published
// packages still run dist/index.js directly and never install or build on launch.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const checkout = fileURLToPath(new URL('../', import.meta.url));

function hashFiles(root, paths) {
  const hash = createHash('sha256');
  for (const path of paths.sort()) hash.update(path).update(readFileSync(join(root, path)));
  return hash.digest('hex');
}

function sourceFiles(root, path) {
  return readdirSync(join(root, path), { withFileTypes: true }).flatMap(entry => {
    const child = join(path, entry.name);
    return entry.isDirectory() ? sourceFiles(root, child) : [child];
  });
}

export function dependencyFingerprint(root = checkout) {
  return hashFiles(root, ['bun.lock', 'package.json', 'packages/ai-cli/package.json']);
}

export function sourceFingerprint(root = checkout) {
  return hashFiles(root, [
    'bun.lock', 'packages/ai-cli/package.json',
    'packages/ai-cli/scripts/build.mjs', 'scripts/local-build.mjs',
    ...sourceFiles(root, 'packages/ai-cli/src'),
  ]);
}

function matches(path, expected) {
  try { return readFileSync(path, 'utf8').trim() === expected; }
  catch { return false; }
}

export function recordBuild(root = checkout, fingerprint = sourceFingerprint(root)) {
  writeFileSync(join(root, 'packages/ai-cli/dist/.checkout-fingerprint'), fingerprint + '\n');
}

/** Never fall back to an old executable after an install/build failure. */
export async function ensureLocalBuild(root = checkout, run = (args) => {
  const result = spawnSync('bun', args, { cwd: root, stdio: ['ignore', 2, 2] });
  if (result.error || result.status !== 0) throw new Error(`bun ${args.join(' ')} failed; fix the checkout dependencies/build before running ai.`, { cause: result.error });
}) {
  const installStamp = join(root, 'node_modules/.ai-cli-install-fingerprint');
  const buildStamp = join(root, 'packages/ai-cli/dist/.checkout-fingerprint');
  const current = () => matches(installStamp, dependencyFingerprint(root)) &&
    existsSync(join(root, 'packages/ai-cli/dist/index.js')) && matches(buildStamp, sourceFingerprint(root));
  if (current()) return;

  // Simultaneous invocations must not remove dist underneath each other's build.
  const lock = join(root, '.scratchpad/ai-local-build.lock');
  mkdirSync(dirname(lock), { recursive: true });
  const deadline = Date.now() + 120_000;
  while (true) {
    try { mkdirSync(lock); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for checkout build. Inspect ${lock} for an interrupted build.`);
      await delay(100);
      if (current()) return;
    }
  }
  try {
    if (!matches(installStamp, dependencyFingerprint(root))) {
      process.stderr.write('[ai] Installing checkout dependencies from bun.lock…\n');
      await run(['install', '--frozen-lockfile']);
      writeFileSync(installStamp, dependencyFingerprint(root) + '\n');
    }
    if (!current()) {
      process.stderr.write('[ai] Rebuilding the current checkout…\n');
      const fingerprint = sourceFingerprint(root);
      await run(['run', '--cwd', 'packages/ai-cli', 'build']);
      if (!matches(buildStamp, fingerprint) || sourceFingerprint(root) !== fingerprint)
        throw new Error('Checkout changed during the build; rerun ai to build the current files.');
    }
  } finally { rmSync(lock, { recursive: true, force: true }); }
}
