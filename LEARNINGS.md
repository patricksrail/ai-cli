---
date_created: 2026-08-29
date_updated: 2026-12-29
summary: Dated Cloudflare and SDK findings worth checking before changing routing or billing.
related:
  - docs/providers.md
  - docs/live.md
  - docs/upstream-sync.md
---

# Integration notes

These observations come from the macOS checkout using Cloudflare AI Gateway. Check the provider docs and repeat the smallest relevant test when upgrading.

## Stored keys and gateway settings

- **2026-12-29 · Anthropic.** A combined provider-config and secret request returned Cloudflare error 7001. Creating a [Secrets Store entry](https://developers.cloudflare.com/api/secrets-store/secrets/methods/create/) scoped to `ai_gateway`, then linking its ID to the [default provider key](https://developers.cloudflare.com/ai-gateway/configuration/bring-your-own-keys/), worked. The catalog and one Haiku reply succeeded with [Unified Billing fallback disabled](https://developers.cloudflare.com/ai-gateway/features/unified-billing/). A missing credential can produce 2044. Never put a provider secret in a URL. Gateway logs include paths.
- **2026-09-06 · Settings.** A minimal [gateway PUT](https://developers.cloudflare.com/api/resources/ai_gateway/methods/update/) reset omitted authentication to false. Stored Google and OpenRouter keys stopped working. For an authorized change, read current settings, preserve writable fields and verify authentication and billing afterward. Avoid printing the full configuration.

## Workers AI and spend limits

- **2026-09-06 · Workers AI.** Cloudflare’s [REST API](https://developers.cloudflare.com/ai-gateway/usage/rest-api/) runs `/accounts/{account}/ai/run/{model}` with bearer auth. `cf-aig-gateway-id` attaches the gateway without deploying a Worker. Workers AI Read permitted inference. The catalog also needed Workers AI Metadata Read. Check live token scopes on 403/10000.
- **2026-09-06 · Allowance.** [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) gave 10,000 neurons per UTC day, worth $0.11 at the overage rate. A four-step 1024×1024 FLUX.1 Schnell image used 172.8 neurons, about 57 images per otherwise unused day. The dashboard matched the GraphQL sum of `totalNeurons` in `viewer.accounts.aiInferenceAdaptiveGroups` since UTC midnight. Paid accounts can incur overage. The small allowance is why the [guarded adapter](packages/ai-cli/src/fork/workers-ai.ts) stays disabled.
- **2026-09-06 · Error 2040.** A [spend limit](https://developers.cloudflare.com/ai-gateway/features/spend-limits/) filtered to Workers AI also blocked uncached Google and OpenRouter requests. The same Gemini 2.5 Flash-Lite request returned 403, 200, then 403 when the rule was enabled, removed and restored. Use `cf-aig-skip-cache: true` and allow propagation. Cached results hid the problem. The test isolated the rule, not Cloudflare’s internal cause. A depleted budget normally returns 429.

## SDK upgrades and media

- **2026-12-29 · Fal presets.** Fal returned HTTP 410 for `fal-ai/sana` on the Mac mini. The same smoke test with fallback disabled returned a 512×512 JPEG from [Flux Schnell](https://fal.ai/models/fal-ai/flux/schnell). Check preferred aliases and fallback lists when retiring an endpoint. Pass a directory to `-o` so the CLI picks the extension from the response.
- **2026-12-29 · AI SDK 7.1.22.** Match adapter dependencies on `@ai-sdk/provider` and `provider-utils` to avoid duplicate schema types. Test the built Node package. The safe CDN downloader loads `undici` at runtime. Run `ai --version` from outside the checkout with only HOME and PATH to catch a stale Bun link.
- **2026-12-29 · Fal.** In a simulated 503, `@fal-ai/client` submitted twice despite CLI retries being off. The [native adapter](https://ai-sdk.dev/providers/ai-sdk-providers/fal) submitted once. A local [H3 Max](https://fal.ai/models/minimax/h3-max/image-to-video/api) PNG worked inline. The older operation format retrieved the same video byte for byte.
- **2026-12-29 · Replicate.** SDK polling worked when prediction URLs stayed on the gateway. Aborting or exhausting the SDK polling limit can request cancellation. Keep the [Flux 2](https://replicate.com/black-forest-labs/flux-2-pro/api/schema) input array mapping while the SDK emits numbered image fields.
- **2026-09-23 · Wan.** A [Fal Wan 2.2 5B](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api) job ran 353 seconds before rejecting an automatic 1088×800 canvas with 422. Pad the input and send a supported ratio. A client timeout alone says nothing about whether the provider accepted the job.

See [provider and search tests](docs/providers.md), [live voice checks](docs/live.md) and the [archived research](https://github.com/patricksrail/ai-cli/tree/2ca77f98303c18bae4f2292528fd43f70713469e/research).
