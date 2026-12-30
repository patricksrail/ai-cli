---
date_created: 2026-09-06
date_updated: 2026-12-29
summary: What the Cloudflare fork of ai-cli must preserve and how to verify it.
related:
  - HANDOFF.md
  - docs/providers.md
  - docs/live.md
  - docs/upstream-sync.md
---

# ai-cli fork specification

This fork runs [Vercel’s ai-cli](https://github.com/vercel-labs/ai-cli) against provider accounts configured in one authenticated Cloudflare AI Gateway. People and scripts should be able to pick a model, see who runs it and recover from failures without guessing who pays or accidentally submitting a second job.

## Routing and credentials

- Default to the Cloudflare gateway `ai-cli` for discovery and generation. Preserve upstream defaults and SDK retries when the caller selects Vercel. Keep Vercel-only commands explicit.
- Use Cloudflare’s stored `default` key for each third-party provider. Send gateway credentials only to the gateway. Strip SDK credentials and refuse Cloudflare-funded inference when a key is missing. Never load, save or forward local provider keys.
- Accept `provider/model` or `--provider` with a native ID. Keep nested IDs intact. `anthropic/…` and `openrouter/anthropic/…` use different accounts. A full route, saved alias or default must work without catalog discovery.
- Keep the provider registry in [providers.ts](packages/ai-cli/src/fork/providers.ts). `ai providers --all` exposes the supported commands, auth and billing rules.

## Model selection and discovery

- Keep defaults, aliases, host overrides, best, cheapest, best-free and fallback order in [one editable file](packages/ai-cli/src/fork/model-preferences.json). Explicit selections take precedence. `ai models --preferred --json` must work offline.
- Default text to Google Gemini 3.8 Flash. Use OpenRouter GPT-5.6 Luna for `text --cheapest` and Fal Flux Schnell for `image --cheapest`, including 512×512 drafts. These are saved choices. Quote published billing units without assuming discounts for small images.
- Show configured providers and defaults in `ai models`. Filter by host, creator, type, search or free eligibility. Include copyable IDs, counts, display limits, `--all` and JSON. Start Replicate at one page and support its native search. Send partial coverage and failures to stderr.
- Distinguish configured keys, reachable catalogs and successful inference. Diagnostics and alternative suggestions must not generate content unless a probe is explicitly requested.
- Check OpenRouter’s live text prices for explicit zeros and use dated, exact Google free-tier IDs. A paid Google project may still pay. Never infer free media from token prices. Reject `--free` with guidance when no eligible route exists.
- Keep Workers AI disabled. Its retained adapter must reject prepaid billing and require a verified Free plan or an enabled cap of at most $20 over at least 30 days. `--free` requires the Free plan. No automatic plan or preference changes.

## Generation and recovery

- Announce the selected route on stderr unless quiet. Preserve the original error and ordered attempts. Report the route that succeeded.
- Keep hosted search off unless requested. Select the [native tool or image option](packages/ai-cli/src/fork/web-search.ts) per attempt, preserve citations and exclude paid search in free-only mode.
- On Cloudflare, try each permitted route once. Respect provider and free-only restrictions throughout. Recover from eligible text failures. For media, only a confirmed quota or balance rejection before acceptance permits another submission. Stop on cancellation, ambiguous submission or polling failure.
- Apply that rule to both `ai video` and `ai video start`. When the SDK exposes a job, save its actual route and operation before waiting. Keep recovery files private and omit prompts, images and credentials. Resume the same job. Respect the requested deadline and surface terminal provider errors.
- For [Fal Wan 2.2 5B image-to-video](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api) only, pad an unspecified ratio to the nearest 16:9, 9:16 or 1:1. Preserve orientation and every pixel. Break ties toward the original orientation. A supported explicit ratio passes the image through. Reject other ratios before submission.
- `ai live` starts OpenAI Realtime 2.1 mini hands-free. Support pause, semantic and manual turns, interruption, a local audio check and one piped PCM turn. Never replay audio or switch providers automatically. See [live behavior and limits](docs/live.md).

## Acceptance

- Keep fork policy and tests together under [src/fork](packages/ai-cli/src/fork/README.md). Keep upstream hooks small, name behavior clearly and explain non-obvious constraints. Build without a bricks checkout.
- The Mac launcher honors environment overrides, installs changed lockfiles, rebuilds changed source and stops on refresh failure. It runs the current checkout without manual credential setup.
- Run the [sync checks](docs/upstream-sync.md). Cover auth, inventory, pagination, pricing, ambiguity, aliases, fallbacks, media recovery, voice and MCP in tests. Check the installed command and provider catalogs. The optional `bun run smoke:live` verifies two text replies and a 512×512 image with fallback and search disabled and stores outputs outside the checkout.
