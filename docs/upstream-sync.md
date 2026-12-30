---
date_created: 2026-08-30
date_updated: 2026-12-29
summary: Update a local Mac from Patrick’s fork or merge new Vercel changes into the fork.
related:
  - ../HANDOFF.md
  - ../SPEC.md
  - ../packages/ai-cli/src/fork/README.md
---

# Updating ai-cli

## Get the fork’s latest version on a Mac

Start from a clean checkout. `origin` should be [Patrick’s fork](https://github.com/patricksrail/ai-cli). Check for uncommitted or unpushed work before switching branches.

```sh
git status --short --branch
git remote -v
git switch main
git pull --ff-only origin main
git rev-list --left-right --count main...origin/main
git rev-parse --short HEAD
command -v ai
ai --version
```

Two zeros mean this Mac matches the fork. A positive first count means local commits still need review. The [Mac launcher](../scripts/mac-ai.mjs) refreshes dependencies and builds changed source on invocation. It does not fetch Git. Compare commit IDs between Macs, since both may report the same CLI version.

## Bring in new Vercel changes

With `main` synced to `origin/main`, inspect [Vercel’s repository](https://github.com/vercel-labs/ai-cli) as `upstream`. Skip the merge if the second count is zero.

```sh
git fetch --prune upstream
git rev-list --left-right --count main...upstream/main
git log --oneline main..upstream/main
git diff --stat main...upstream/main
```

Use a fresh branch name, substituting today’s date. Preserve published fork history.

```sh
git switch -c sync/upstream-YYYY-MM-DD
git merge --no-ff --no-commit upstream/main
```

Resolve and stage individual paths. Review the [source map](../packages/ai-cli/src/fork/README.md), [requirements](../SPEC.md) and [provider lessons](../LEARNINGS.md). Pay particular attention to gateway-only credentials, model selection, media submission and recovery. Keep experimental voice in `src/fork/live/` with narrow registration hooks. Preserve both changelog entries, exactly one release marker pair and the matching upstream version heading. Keep the [release guard](../.github/workflows/release.yml) restricted to `vercel-labs/ai-cli`.

## Verify the result

```sh
test -z "$(git diff --name-only --diff-filter=U)"
test "$(readlink AGENTS.md)" = CLAUDE.md
test "$(readlink README.md)" = packages/ai-cli/README.md
git diff --cached --check
git diff --cached --stat
git diff --cached
bun install --frozen-lockfile
bun run format:check
bun run lint
bun run typecheck
bun run test
bun run build
ai --version
ai models --preferred --json
ai doctor
```

Review staged code for secrets, unrelated edits and auth changes. If a manifest conflict invalidated the lockfile, run `bun install`, inspect the lockfile diff and repeat the frozen install.

`bun run smoke:live` spends provider credits. It runs two short text calls and a 512×512 image from the saved low-cost preset with fallback and search off. It verifies the output and prints a temporary directory. For additional authorized media checks, inspect the decoded dimensions, duration and representative frames or transcript. For voice, see [local and piped checks](live.md).

## Publish to the fork

```sh
git diff --cached --check
git commit -m "chore: sync vercel-labs/ai-cli upstream"
git merge-base --is-ancestor upstream/main HEAD
git switch main
git merge --ff-only sync/upstream-YYYY-MM-DD
git push --dry-run origin main
git push origin main
test "$(git rev-parse HEAD)" = "$(git ls-remote origin refs/heads/main | cut -f1)"
git status --short --branch
```

Delete the temporary branch only after verifying the remote commit.
