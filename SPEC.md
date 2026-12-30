---
date_created: 2026-09-06
date_updated: 2026-12-29
summary: Required behavior of the Cloudflare BYOK CLI fork and provider-aware model discovery.
related:
  - HANDOFF.md
  - docs/upstream-sync.md
  - packages/ai-cli/README.md
---

# Goal

Keep upstream ai-cli generation commands while using Patrick's stored Cloudflare BYOK providers by default. Discovery must match that routing and make large catalogs easy to browse.

# Requirements

- Hosted web search defaults off; explicit opt-in enables it for supported text/image routes, with provider choices centralized in `src/fork/web-search.ts`, explicit opt-in, citation preservation and per-provider live validation. Free-only generation excludes separately billed search.

- Cloudflare is the default gateway for text, image, video, speech, transcription, and discovery. Vercel remains an explicit option with its upstream defaults.
- Local provider credentials are never read, persisted, or forwarded in Cloudflare mode. Stored Provider Keys use the default alias.
- Bare model discovery shows configured providers and defaults. Filtered output has copyable full route IDs, a visible result count, and an explicit way to show all matches.
- Provider, creator, type, search, free-model, display-limit, and JSON filters are documented and tested. Free discovery means OpenRouter text models with explicitly zero listed prices; media token-price placeholders do not prove free generation.
- Catalog results distinguish provider hosts from model creators. Account discovery is not a claim that every model has credit, quota, or compatible model-specific inputs.
- Replicate browsing starts with a page, native search is available, and complete pagination is opt-in with --all. Partial coverage and failed providers are reported on stderr, including for JSON.
- Every generation command advertises gateway and provider selection. With --provider, --model is the provider's native ID; otherwise full route IDs select the host. Full Cloudflare IDs and defaults do not depend on catalogs.
- Changed source explains purpose and non-obvious behavior, uses descriptive names, and keeps tests beside the behavior they verify. Routing options are passed explicitly into generation; catalog suggestions remain separate from executing retries.
- Fork-specific discovery, defaults, and routing-option glue stay in packages/ai-cli/src/fork with small hooks in upstream files.

# Completion evidence

Unit and command integration tests cover provider inventory, authentication boundaries, pagination, pricing, filtering, ambiguity, and routing flags. Typecheck, tests, build, formatting, lint, and documentation checks run before handoff. Rebuild the locally linked executable and check live provider catalogs and representative text calls through Cloudflare.


# Model selection and diagnostics

Plain text defaults to Google 3.8 Flash, which has published free-tier eligibility. Announce the selected model on stderr, respecting quiet mode. Store defaults and separate best, cheapest, and best-free preferences as fully qualified provider/model routes in one editable JSON file; explicit model or selection flags override normal defaults. OpenRouter free prices are checked live; Google free-tier metadata is exact, dated, source-linked, and distinct from project billing. Cheapest selection uses the saved low-cost frontier preference (OpenRouter GPT-5.6 Luna for text) and is distinct from the explicit saved recovery order. Diagnostics expose gateway/provider choices, check configuration/catalogs without inference, and offer an explicit text probe. Failures retain original errors and ordered attempt metadata. Recoverable text failures use locally saved fallbacks, preserving explicit provider/free constraints; confirmed media submission rejection may recover, but ambiguous jobs stop. Preferred aliases expand deterministically with explicit host overrides. The CLI owns its preferences in `src/fork/model-preferences.json` and offers an offline preferred JSON feed. Installation and builds must not depend on bricks. Vercel retains upstream SDK retries; Cloudflare owns its explicit fallback loop.

Cheapest image selection uses the saved Fal Flux Schnell route, with explicit `--size 512x512` supported for drafts. Document published unit pricing without inventing sub-megapixel discounts. No verified free image offer must produce actionable guidance without paid inference. Existing Mac setup must run the installed command without per-command credential sourcing.

Provider identity, modality support, auth type, and billing nuances have one executable registry at `src/fork/providers.ts`, exposed by `ai providers --all`; architectural guidance lives in `docs/providers.md`. Workers AI is disabled by choice in the registry after evaluating the $0.11-equivalent daily allowance. Its tested FLUX.1 Schnell adapter is retained as reference; do not enable it automatically. It must refuse prepaid billing and verify either a free plan or the user-authorized Workers AI gateway cap ($20 over at least 30 days) before ordinary inference. Explicit `--free` must reject capped paid routes. Do not change account plans or promote the route into default/best-free preferences until an authorized live probe succeeds.

Asynchronous video operations must be persisted before polling so timeouts and interruptions can resume the same job without resubmission. Preserve provider terminal errors, including Fal validation details; a completed queue status alone is not success. The explicit CLI timeout must not be shortened by an independent SDK polling cap. Recovery files omit prompts, input images and auth headers and use private filesystem permissions.

For Fal Wan 2.2 5B image-to-video on Cloudflare, omitting an aspect ratio must pad the input image to the nearest supported 16:9, 9:16 or 1:1 frame and send that ratio explicitly. Preserve the whole source image, including orientation; prefer its landscape or portrait orientation on a distance tie. A caller's explicit supported ratio must leave the image unchanged, and an unsupported ratio must fail before submission. Do not apply Wan's ratio policy to other video models. See [Fal's input schema](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api).

## Checkout freshness and update acceptance

The Mac launcher must run the current checkout, rebuild changed sources, install changed lockfiles, and refuse a stale executable when refresh fails. It must preserve explicit auth overrides and keep provider keys in Cloudflare. Upstream image/video/MCP features must retain the fork's gateway defaults, cheap model choices, hosted-search opt-in, and no-resubmission recovery. `bun run smoke:live` makes two bounded text requests and one 512×512 image, with fallback and hosted search disabled, verifies saved outputs, and retains artifacts outside the repository.
