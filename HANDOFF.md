---
date_created: 2026-08-30
date_updated: 2026-12-29
summary: How to distinguish the Cloudflare fork from Vercel’s CLI and check the active checkout.
related:
  - SPEC.md
  - packages/ai-cli/src/fork/README.md
  - docs/upstream-sync.md
---

# What this fork adds

[Upstream](https://github.com/vercel-labs/ai-cli) supplies the generation commands, AI SDK, output handling, MCP server, evaluation and website. [This fork](https://github.com/patricksrail/ai-cli) selects Cloudflare by default and adds model preferences, provider discovery, diagnostics, failure recovery and experimental voice.

## Find the change

| Question | Start here |
| --- | --- |
| Which provider and model will run? | [Preferences](packages/ai-cli/src/fork/model-preferences.json) and [source map](packages/ai-cli/src/fork/README.md) |
| Which key pays? | [Provider guide](docs/providers.md) and [gateway transport](packages/ai-cli/src/lib/gateway.ts) |
| What happens after a timeout? | [Video recovery](packages/ai-cli/src/lib/video-jobs.ts) and [lessons from live tests](LEARNINGS.md) |
| What can the microphone send? | [Voice sessions](docs/live.md) |
| Which parts came from Vercel? | [Sync guide](docs/upstream-sync.md) and the comparison below |

`origin` is Patrick’s fork. `upstream` is Vercel. Compare the working checkout to the same upstream baseline, including local edits. Git lists untracked files separately.

```sh
git fetch --prune upstream
base=$(git merge-base HEAD upstream/main)
git diff --stat "$base" -- packages/ai-cli/src
git status --short
git log --oneline --no-merges "$base"..HEAD
```

## Check a Mac

```sh
command -v ai
ai --version
git rev-parse --short HEAD
ai models --preferred --json
ai doctor
```

`~/.local/bin/ai` should point to [scripts/mac-ai.mjs](scripts/mac-ai.mjs). It picks up changed dependencies and source after a pull. The Bun link bypasses this launcher. The version is upstream’s package version, so compare the Git commit on each Mac too.

On 2026-12-29 the built CLI reached all six configured provider catalogs. Direct Claude text, OpenAI Realtime and local-image video through Fal and OpenRouter returned usable output. A catalog check alone says nothing about a model’s remaining quota. For an intentional paid test, pin the route with `--no-fallback`.
