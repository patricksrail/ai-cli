---
date_created: 2026-08-30
date_updated: 2026-12-28
summary: Verified Cloudflare BYOK account state, provider tests, costs, limitations, and maintenance notes for the ai-cli fork.
related:
  - CLAUDE.md
  - docs/upstream-sync.md
  - LEARNINGS.md
  - https://developers.cloudflare.com/ai-gateway/configuration/bring-your-own-keys/
---

# Cloudflare BYOK Fork Handoff

## Latest checkout (2026-12-28)

This fork includes [CLI 0.9.2](https://github.com/vercel-labs/ai-cli/releases/tag/v0.9.2) and the [December MCP update](https://github.com/vercel-labs/ai-cli/pull/138). The Mac launcher installs changed dependencies and rebuilds changed sources. Git updates still require a pull. Use `ai --version` for the CLI and [package.json](packages/ai-cli/package.json) for SDK versions.

`ai doctor` reached all five configured catalogs. Live text passed with OpenRouter GPT-5.6 Luna and Google Gemini 2.5 Flash-Lite. Fal reported exhausted credit on both saved image routes. An explicit Replicate Flux Schnell fallback succeeded on a separate test. No model preferences changed. See [Learnings](LEARNINGS.md#video-adapter-types-and-provider-balances-2026-12-28).

## Original setup (2026-08-30)

This repository is a GitHub fork of `vercel-labs/ai-cli` at `patricksrail/ai-cli`. `origin` points to Patrick's fork and `upstream` points to Vercel Labs. Before this default-and-documentation batch, `main` was at `babf4fb`, two commits ahead of upstream `4300c94`; the Cloudflare-default feature baseline ends at `79bdc31`, three commits ahead of that upstream commit. The fork preserves the upstream command layer and makes Cloudflare AI Gateway the default backend; Vercel remains available with `AI_CLI_GATEWAY=vercel`. Follow `docs/upstream-sync.md` for future source updates.

The CLI was tested as a built command-line application, not only through unit tests. Live acceptance commands explicitly unset all known provider credential environment variables and supplied only Cloudflare account/gateway authentication.

The installed local command is `/Users/patricksrail/.local/bin/ai`, linked to `scripts/mac-ai.mjs`, which loads only Cloudflare auth defaults from the canonical local file and runs this checkout's `packages/ai-cli/dist/index.js`. The original 2026-08-30 no-override smoke test left `AI_CLI_GATEWAY`, `CLOUDFLARE_AI_GATEWAY_ID`, all model overrides and all provider keys unset; `ai text` selected `openrouter/google/gemini-2.5-flash-lite` and returned exactly `DEFAULT_OK`.

## Current update (2026-09-07)

Restoration validation: 302 CLI tests and 20 website tests pass, including a real CLI/SDK Vercel retry regression against simulated HTTP. Typecheck and production builds pass. A fresh copy of the standalone package installed with ordinary `bun install`, built, and ran its preferred feed under Node; its generated lockfile contains no bricks dependency. See the fork README for the explicit request flow and file ownership.

Before restoration, validation passed: 294 CLI tests, 20 website tests and 8 library tests; production CLI/web builds, TypeScript and formatting pass. Lint retains 25 existing warnings and no errors. The rebuilt installed CLI returned `CLI_SHARED_OK` via Google Gemini 2.5 Flash Lite; the library SDK returned `LIBRARY_SHARED_OK` through OpenRouter with gateway-only BYOK auth. Failure recovery itself was verified with deterministic subprocess HTTP fixtures, avoiding manufactured live quota failures.

Patrick requested reversal of the unapproved dependency. The CLI is self-contained again: preferences and aliases are in `src/fork/model-preferences.{json,ts}`, generation policy in `generation.ts`, and the attempt engine in `fallback.ts`. Gateway authentication remains in `lib/gateway.ts`. Commands pass routing options explicitly. Bricks is separate and evolving. See README for `--preferred`, `--fallbacks`, `--no-fallback`, provider overrides and structured failure output.

The gateway currently has authentication enabled and `spend_limits.enabled: false`; the prior Workers AI rule remains stored. This session changed no gateway settings. Two independent uncached Google/OpenRouter Gemini 2.5 Flash Lite probes returned HTTP 200/MISS/OK, run IDs `01M1XDCYATTFMQRJG9V5QK0NZ9` and `01M1XDCZ2G4EZKMWBVB3G6W3D8`. The historical cap-induced blockage below describes the September 6 state and is superseded by this check.

## Model selection

The default text route is now `google/gemini-3.8-flash`, even without `--free`. The stored Google key listed the model and a live request returned `GOOGLE_38_OK`. Google's pricing page lists free input/output on free-tier projects; the model catalog and successful inference do not verify current project billing. [CLI model preferences](https://github.com/patricksrail/ai-cli/blob/main/packages/ai-cli/src/fork/model-preferences.json) stores defaults, provisional best text (Gemini 3.1 Pro via OpenRouter), best video (H3 Max via Fal), best-free preferences, and cheapest text (OpenRouter Luna) and image (Fal Sana) choices. `AI_CLI_MODEL_PREFERENCES` supports a runtime JSON override. Diagnostics, provider alternatives, and selection flags are fork-owned; upstream `6a0ed5d` (0.5.2) also registers typed evaluation, which requires explicit Vercel routing.

## Cloudflare Account State

- Authenticated gateway: `ai-cli`; logging is enabled and the existing Secrets Store is attached.
- The account's original `default` gateway was left unchanged.
- Provider Keys with alias `default`: `openrouter`, `replicate`, `google-ai-studio`, `openai`, and `fal`.
- Secret names follow Cloudflare's required API-created convention: `ai-cli_{provider}_default`.
- The client sends `cf-aig-authorization`; provider authorization and `x-goog-api-key` are stripped before gateway requests.
- Credential precedence is provider key on request, then stored BYOK key, then Cloudflare Unified Billing. Because the CLI removes provider credentials and each provider has a stored `default` key, these requests use BYOK rather than Unified Billing.

Do not put provider keys in the repository or CLI environment. On Patrick's Mac, the installed launcher reads Cloudflare assignments from `/Users/patricksrail/Code/specialagent/.env.local` automatically, preserving explicit environment overrides. Prefer `CLOUDFLARE_AI_GATEWAY_TOKEN`; the existing `CLOUDFLARE_API_TOKEN` works as a fallback.

## Gemini and OpenRouter Clarification

The current Cloudflare-stored Google key is accepted; it is not expired. On 2026-08-30, both commands returned exactly `OK` with every local provider key unset:

```bash
ai text -m "google/gemini-2.5-flash-lite" "Reply only: OK"
ai text -m "openrouter/google/gemini-2.5-flash-lite" "Reply only: OK"
```

These are different provider paths. `google/...` uses the Google AI Studio BYOK key stored in Cloudflare. `openrouter/google/...` uses the stored OpenRouter key, then OpenRouter serves the Gemini model. The Google AI Studio key was observed on a free-tier project; OpenRouter, Replicate, and Fal use their own provider balances and are not implicitly free.

An earlier Google model-discovery request used query-string authentication, placing that Google key in Cloudflare request metadata. Google rejected two replacement-key creation attempts as suspicious, so rotation is still unverified and should be completed manually. Do not delete the working key until a replacement is created and installed in the Cloudflare `google-ai-studio` Provider Key.

## Live Acceptance Matrix

| Provider         | Verified through Cloudflare BYOK                                                    | Account limitation                                                |
| ---------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| OpenRouter       | Text, vision, text-to-image, image-to-image, text-to-video, image-to-video          | None during tests                                                 |
| Fal              | Text-to-image, image-to-image, speech, transcription, text-to-video, image-to-video | None during tests                                                 |
| Replicate        | Text-to-image, image-to-image, text-to-video, image-to-video                        | None after compatibility fixes                                    |
| Google AI Studio | Text, vision, speech, transcription                                                 | Image and Veo video reached Google but returned quota-zero errors |
| OpenAI           | BYOK selection and upstream account access                                          | Inference returned the provider account's zero-credit error       |

Evidence-safe model examples include:

- `google/gemini-2.5-flash-lite`
- `openrouter/google/gemini-2.5-flash-lite`
- `replicate/black-forest-labs/flux-2-pro`
- `replicate/prunaai/p-video`
- `fal/fal-ai/flux/schnell`
- `fal/fal-ai/wan/v2.2-5b/image-to-video`
- `fal-ai/minimax/h3-max` (official Fal queue client; text/image endpoint selected from input)
- `fal/fal-ai/minimax/speech-02-turbo`
- `fal/fal-ai/wizper`

Generated images and videos were checked for real MIME type, dimensions, duration and codecs; representative frames were visually inspected. The H3 Max CLI acceptance output was a 7,232,157-byte MP4 with 5.184 seconds of 1344x768 H.264 video at 24 fps and AAC audio. The OpenRouter image provider returned JPEG bytes for one requested `.png` output, which is provider behavior rather than a routing failure.

Video-file understanding is not implemented: `ai text` accepts still-image references but not video input. Text/image/video generation, still-image vision, image-to-image, image-to-video, speech and transcription were tested; video understanding was not.

## Provider-Specific Fixes

- Fal absolute `fal.run` and queue URLs are rewritten through Cloudflare `/fal` with `x-fal-target-url`; CDN downloads remain direct and uncredentialed.
- Fal publisher video endpoints outside the `fal-ai/` namespace use Fal's official queue client through Cloudflare's SDK proxy. `fal-ai/minimax/h3-max` selects text-to-video or image-to-video from the CLI input and handles polling internally.
- Fal transcription defaults `chunkLevel` to `segment`, matching the live endpoint while honoring explicit caller options.
- Replicate asynchronous predictions poll through Cloudflare. Flux 2 numbered reference fields are rewritten to the current `input_images` array.
- Google Veo and OpenRouter final video-content URLs are mapped back through their Cloudflare provider routes, and the Cloudflare token is removed before CDN redirects.
- Vercel behavior remains available explicitly. Cloudflare discovery now uses configured provider catalogs through BYOK; see `packages/ai-cli/src/fork/` and the README.
- All Cloudflare generation defaults and full provider IDs skip catalog discovery, including image classification. Short aliases use configured provider catalogs and reject ambiguity.
- Structured provider errors surface `detail` and validation fields, and `undici` is a direct runtime dependency for the AI SDK's safe bundled video downloader.

## Costs and Balances

- Replicate received the user-approved $10 prepaid credit; auto-reload was not enabled.
- OpenRouter needed no top-up. The full media run used about $0.18 and left ample existing balance.
- Fal already had about $19.68, so no Fal purchase was made.
- Google direct text can use the AI Studio project's available free-tier quota; Google image/video quota was zero during testing.
- OpenAI had no usable inference credit. No OpenAI or Google billing change was authorized.

## Verification Baseline

The Cloudflare-default fork passed 213 CLI tests with 537 assertions and 20 web tests, plus typecheck, build, format, lint, MDX serialization and diff checks. Re-run all checks after gateway or documentation changes:

```bash
bun run typecheck
bun run test
bun run build
bun run format:check
bun run lint
git diff --check
```

The core implementation and regression tests are `packages/ai-cli/src/lib/gateway.ts` and `packages/ai-cli/src/lib/gateway.test.ts`. `LEARNINGS.md` records researched SDK and provider edge cases.

## Workers AI decision (2026-09-06)

Workers AI integration is OFF by Patrick's choice after verifying the small free allowance. `src/fork/providers.ts` has `enabled: false`; discovery and CLI generation refuse that route before inference. The tested adapter stays as reference. Fal defaults and best-free text choices are unchanged. See `docs/providers.md` for the evidence and `src/fork/README.md` for all customization entrypoints.

Cloudflare provides 10,000 neurons/day, equivalent to $0.11 at $0.011/1,000 neurons, not a cash credit. The one 1024×1024 Flux test used 172.8 neurons, confirmed by both dashboard and account-wide GraphQL `aiInferenceAdaptiveGroups.sum.totalNeurons`. That fits inside the free allowance; gateway cost $0.0019008 is a list-price estimate, not proof of a charge. Roughly 57 such images fit a fresh daily allowance if nothing else consumes it.

The active token is now named `CLI - Wrangler, ai-cli, GitHub, Claude and Codex`. Workers AI Read (inference) and Workers AI Metadata Read (catalogs) were added without rotating the secret. `wrangler ai models` works. Patrick also authorized a $20 cap scoped only to Workers AI on gateway `ai-cli`; enabled rule `f300261b` uses a rolling 30-day window. The cap remains configured, but the CLI integration is disabled. No prepaid credits or plan changes were made.

Live Workers AI evidence: gateway log `01M1W75PCJA4VQ3WE03GYF2ER1` records the successful image at 2026-09-06T20:39:50.202Z. Before disabling the route, Wrangler 4.129.0 catalog listing and installed CLI generation passed; the output was an inspected 1024×1024 JPEG. Explicit `--free` refused inference on this Paid account. The [provider guide](docs/providers.md#schnell-image-cost-comparison) compares this usage with Fal pricing.

## Upstream 0.4.4 verification (2026-09-06)

Merged upstream through `bf0fd2a`, including JPEG/WebP Kitty previews; retained the fork provider SDK versions, response IDs, auth launcher and instruction symlinks. Full checks passed: 287 CLI tests and 20 web tests, format, typecheck, CLI/web builds; lint reports 25 existing warnings and no errors. The installed Fal Sana command produced a 512×512 JPEG after the merge.

The text blocker was reproduced independently of the CLI. On 2026-09-06, plain Google and OpenRouter requests failed with 403/code 2040 while the gateway had the Workers AI-only cap. A controlled temporary empty-rule configuration, with authentication preserved and 75 seconds allowed for propagation, made both requests succeed: Google run `01M1WNM33R1MTTW7WXTYGQPD26`, OpenRouter run `01M1WNM3KQ9ATN62R9NRC2QFB1`, both HTTP 200, cache MISS and `OK` with `cf-aig-skip-cache: true`. Original cap rule `f300261b` and `authentication: true` were restored and verified. Repeated requests initially appeared successful after restoration, but they were cached. The final controlled on/off/on test bypassed cache throughout; after restoring the identical rule and waiting 75 seconds, Google run `01M1WNPGJZD7CK4PP9KM1MQM5N` and OpenRouter run `01M1WNPGMZ24C6VRPAVM6ZT0E6` both returned 403/code 2040 again. The cap triggers the gateway error on these routes. Workers AI remains disabled in the CLI. See LEARNINGS.md for the reusable diagnosis and sources.

During the first comparison, an incomplete PUT reset gateway authentication to false; this was corrected before the conclusive test. The final comparison preserved all writable settings. At the end of that September 6 test, the original cap was enabled and uncached text was blocked. See the September 7 update above for the current disabled spend-limit state and successful uncached probes.

## Upstream 0.5.2 and search opt-in (2026-09-21)

Merged through `6a0ed5d`: typed SDK evaluation, evaluation discovery, Quiver SVG output/previews, slow stdin and cancellation fixes. Jev remains Vercel-only and requires explicit gateway selection. Search defaults off; `--web-search` enables it and `gemini-2.5-flash-lite` is the saved search-test alias. Bricks shares compatible SDK versions and this search policy; its evaluation example is deferred by request. Google 3.8 search-free inference can still return transient 503 high-demand errors; existing fallback remains enabled.

Validation: 392 CLI tests, 20 web tests, and 18 bricks tests passed; typechecks, format and CLI/web/bricks builds passed. Lint retains 25 pre-existing warnings and no errors. Built CLI reports 0.5.2. Live Google 3.8 text (search off), Google 2.5 Flash-Lite news/search in both projects, OpenRouter vision, Fal image/speech/transcription, Replicate image editing and 5-second video passed. Inspected generated image contents and video frame/codec/duration. Fal Wan 2.2 image-to-video hit the 300-second timeout; upstream completion is unknown and it was not resubmitted. Evaluation and SVG handling are covered by automated tests, not live provider calls. Scratch evidence: `.scratchpad/upstream-sync-2026-09-21/`.


## Fal video recovery (2026-09-22)

Recovered the original Wan operation `01a0c7cd-e23a-7953-afc7-3b24af895d72` from gateway log `01M33WVQXR217R47K7M460XRZG`. Fal reported 352.945 seconds of inference and a terminal HTTP 422: automatic output dimensions 1088x800 were unsupported; the endpoint required an explicit 16:9, 9:16 or 1:1 aspect ratio. The CLI's 300-second timeout hid the final error. No video exists for that failed job, and recovery did not submit a replacement. This resolves the previously unknown completion state.

The CLI now persists SDK video operations, including Fal publisher jobs, and supports `ai video --resume <job-file>`. It keeps SDK polling/download behavior, removes the SDK's independent ten-minute polling cap, preserves Fal validation errors, and prevents route fallback after an accepted operation. State files live in `$XDG_STATE_HOME/ai-cli/video-jobs`, defaulting to `~/.local/state/ai-cli/video-jobs`, with private permissions. The original job was resumed with the rebuilt CLI and correctly reported HTTP 422. Validation: 398 CLI tests and 20 website tests passed; CLI/web builds and CLI typecheck passed; lint retains 25 existing warnings, no errors. Timeout/resume end-to-end coverage verifies one POST total across two CLI processes.

Successful recovery was also verified without a new submission: resumed an older completed Fal Veo 3.1 operation `01a0bbff-3cee-7d10-ae1a-c5be755cb0b9`, downloaded its 5,725,814-byte MP4, and checked its frame plus 8-second duration, 1280x720 H.264 video and AAC audio. The original Wan job remains a confirmed terminal validation failure, not a successful video. The existing five-minute CLI default is unchanged pending Patrick’s choice; explicit longer waits now work without the separate SDK cap. No corrected paid job was submitted.

## Wan image padding (2026-09-23)

Fal's [Wan 2.2 5B image-to-video schema](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api) lists `auto` alongside 16:9, 9:16 and 1:1, yet the original 4:3 job's worker rejected the dimensions chosen by `auto`. The CLI now pads a reference image to the nearest supported frame when the caller omits `--aspect-ratio`, repeats edge pixels, and sends the chosen ratio explicitly. Patrick chose padding to preserve the whole image. A 1024×768 source becomes a centered 1376×774 PNG at 16:9. Explicit ratios leave the image unchanged and unsupported explicit values fail before any Fal POST. The policy is limited to this endpoint; other Fal video models publish different ratio sets.

The original source image was visually checked after padding. A mocked CLI-to-SDK-to-Fal submission verified the padded image dimensions and explicit ratio, and the timeout/resume test still verified only one POST. This checks the outgoing request, not live Wan generation: no corrected paid video job was submitted.

The package build marks Sharp external so its native binary resolves from the installed dependency. Bundling Sharp's JavaScript made the built CLI fail even for `ai --version`; the rebuilt installed command now serves as a packaging smoke check.
