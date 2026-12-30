#!/usr/bin/env node
// Explicit opt-in live check: two tiny text calls and one 512px draft image.
// Uses the checkout launcher and stored Cloudflare keys, never local provider keys.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(new URL('../packages/ai-cli/package.json', import.meta.url));
const sharp = require('sharp');
const launcher = fileURLToPath(new URL('./mac-ai.mjs', import.meta.url));
const output = await mkdtemp(join(tmpdir(), 'ai-cli-smoke-'));
const env = { ...process.env, AI_CLI_GATEWAY: 'cloudflare' };
for (const key of ['ANTHROPIC_API_KEY', 'AI_CLI_ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_API_KEY', 'FAL_KEY', 'FAL_API_KEY', 'REPLICATE_API_TOKEN']) delete env[key];

function run(args, timeout = 120_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [launcher, ...args], { cwd: output, env, stdio: ['ignore', 'pipe', 'pipe'], timeout });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; process.stderr.write(chunk); });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code !== 0) return reject(new Error(`Smoke command failed (${code ?? signal}): ai ${args.join(' ')}\n${stderr}`));
      try { resolve(JSON.parse(stdout)); } catch (error) { reject(new Error('CLI did not emit valid JSON', { cause: error })); }
    });
  });
}

console.error(`Live smoke artifacts: ${output}`);
const results = [];
for (const [name, selection] of [
  ['saved-cheapest-text', ['--cheapest']],
  ['google-flash-lite', ['-m', 'google/gemini-2.5-flash-lite']],
]) {
  const path = join(output, `${name}.txt`);
  const manifest = await run(['text', ...selection, '--no-fallback', '--no-web-search', '--max-tokens', '2048', '--timeout', '60', '--json', '-o', path,
    `Reply with exactly SMOKE_OK. Request ID (do not repeat): ${randomUUID()}`]);
  const result = manifest.results[0];
  const text = (await readFile(path, 'utf8')).trim();
  if (!result?.success || !/\bSMOKE_OK\b/.test(text)) throw new Error(`${name} did not include SMOKE_OK: ${text}`);
  results.push({ check: name, model: result.model, usage: result.usage, success: true });
}
// A directory lets the CLI choose the extension from the returned media type.
const manifest = await run(['image', '--cheapest', '--no-fallback', '--no-web-search', '--size', '512x512', '--timeout', '90', '--json', '--no-preview', '-o', output,
  `A solid red circle centered on plain white. No text. Variation ${randomUUID()}`]);
const result = manifest.results[0];
const file = result?.images?.[0]?.file;
if (!result?.success || !file) throw new Error('Image smoke did not save an image');
const metadata = await sharp(file).metadata();
if (metadata.width !== 512 || metadata.height !== 512) throw new Error(`Unexpected image size: ${metadata.width}x${metadata.height}`);
results.push({ check: 'saved-cheapest-image', model: result.model, file, width: metadata.width, height: metadata.height, success: true });
console.log(JSON.stringify({ success: true, output, results }, null, 2));
