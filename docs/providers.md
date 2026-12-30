---
date_created: 2026-09-06
date_updated: 2026-12-29
summary: Choose the billing account, check which provider features work and diagnose a missing key.
related:
  - ../packages/ai-cli/src/fork/providers.ts
  - ../packages/ai-cli/src/fork/model-preferences.json
  - ../LEARNINGS.md
---

# Choosing a provider

A route names the provider whose account the gateway uses. The rest is the provider’s native model ID. The same model can have different IDs and billing accounts.

| Example | Key stored in Cloudflare | What to check |
| --- | --- | --- |
| `anthropic/claude-haiku-5-5` | Anthropic | Claude API workspace and credit |
| `openrouter/anthropic/claude-haiku-5.5` | OpenRouter | OpenRouter balance and [provider keys](https://openrouter.ai/docs/guides/overview/auth/byok) |
| `openai/gpt-5.6-sol` | OpenAI | API project and organization |
| `google/gemini-3.8-flash` | Google AI Studio | Project tier and separate search quota |
| `fal/minimax/h3-max` | Fal | [Endpoint inputs](https://fal.ai/models/minimax/h3-max/image-to-video/api) and balance |
| `replicate/prunaai/p-video` | Replicate | [Model schema](https://replicate.com/prunaai/p-video/api) and balance |

`--gateway vercel` selects the upstream path. With Cloudflare, add each provider’s key under the [default alias](https://developers.cloudflare.com/ai-gateway/configuration/bring-your-own-keys/) on an authenticated gateway. The CLI sends `cf-aig-no-wholesale: true` so a missing key cannot fall back to [Cloudflare Unified Billing](https://developers.cloudflare.com/ai-gateway/features/unified-billing/). This protects CLI requests. Other clients have their own settings.

## Check access before spending

```sh
ai providers --all --details       # supported commands, pricing and sources
ai providers                       # default keys on this gateway
ai doctor --provider anthropic     # check catalog access
ai models --provider anthropic     # copy the exact ID
ai models --preferred --json       # offline preferences
```

Use `ai doctor --probe -m anthropic/claude-haiku-5-5` for a **billable** text check. To test one generation route, add `--no-fallback`. An explicit `--provider` constrains every attempt. Model suggestions never trigger inference.

## Free models and search

- OpenRouter’s [account catalog](https://openrouter.ai/docs/api/api-reference/models/list-models-filtered-by-user-provider-preferences-privacy-settings-and-guardrails) reports prices. Zero text-token prices on a media model say nothing about its image or video charges. Use `ai models --provider openrouter --free` for eligible text routes.
- [Google](https://ai.google.dev/gemini-api/docs/pricing) publishes free-tier eligibility per model. The stored key’s project decides billing. On 2026-09-21, the same Gemini 3.8 Flash text request returned 429 with search and 200 without. Gemini 2.5 Flash-Lite, OpenAI Sol and OpenRouter Sol returned citations. News prompts failed on both Nano Banana 2 hosts while control images succeeded. Image grounding remains unverified.
- Search defaults off. `--web-search` supplies a hosted tool or image setting for the selected provider. The model can decline to search. Inspect `sources` in JSON. [Search options and primary sources](../packages/ai-cli/src/fork/web-search.ts) are kept together.

## When to use Fal or OpenRouter

Both accepted inline PNGs on 2026-12-29. For Fal H3 Max, the CLI chooses [text](https://fal.ai/models/minimax/h3-max/text-to-video/api), [image](https://fal.ai/models/minimax/h3-max/image-to-video/api) or [reference](https://fal.ai/models/minimax/h3-max/reference-to-video/api) inputs and saves the operation. Use Fal when recovery matters.

OpenRouter’s [3.1.0 adapter](https://github.com/OpenRouterTeam/ai-sdk-provider/blob/89cf032d1bc4ffc3ad68e273aea32741f6738361/src/video/index.ts#L68-L108) polls internally. Use `ai video` with `-i` for one first frame. There is no resumable start/status operation. In captured requests on 2026-12-29 the adapter omitted the SDK’s last frame, references and audio choice before the request reached OpenRouter.

[Seedance](https://openrouter.ai/bytedance/seedance-2.6) accepts those inputs through the [video API](https://openrouter.ai/docs/guides/overview/multimodal/video-generation). Pass native fields in `--provider-options`. For example, save this as `clip.json` and replace both URLs with reachable images or data URLs.

```json
{
  "openrouter": {
    "resolution": "480p",
    "generate_audio": false,
    "frame_images": [
      { "type": "image_url", "frame_type": "first_frame", "image_url": { "url": "https://example.org/start.jpg" } },
      { "type": "image_url", "frame_type": "last_frame", "image_url": { "url": "https://example.org/end.jpg" } }
    ]
  }
}
```

```sh
ai video -m openrouter/bytedance/seedance-2.0-mini --duration 5 --no-fallback --provider-options clip.json "A slow camera move"
```

For reference images, replace `frame_images` with `input_references` and omit `frame_type`. Check each model first. [H3 Max](https://openrouter.ai/minimax/hailuo-3-max) lists either frame role and no audio toggle. We verified both native payloads offline. The paid tests used a single first frame.

## Extending the CLI

Update the [registry](../packages/ai-cli/src/fork/providers.ts), gateway adapter and catalog mapping together. Verify auth stripping, pricing, pagination and supported inputs with tests. Add a preference only after checking the actual output. [Workers AI remains disabled](../LEARNINGS.md#workers-ai-and-spend-limits).
