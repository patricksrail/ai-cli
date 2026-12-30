# Changelog

## Unreleased

### Cloudflare fork — 2026-12-29

- Update the docs site to Next.js 16.4.6 and pin patched transitive dependencies so the production audit passes. Recheck the six overrides when upstream packages accept patched versions.
- Use Flux Schnell for `ai image --cheapest` and the live smoke test after Fal retired Sana. Remove Sana from preferred aliases and automatic retries.
- Add experimental `ai live` for OpenAI Realtime voice, a local `--check` and one piped `--pcm` turn.
- Use the stored Anthropic key for `anthropic/…`. Use `openrouter/anthropic/…` for OpenRouter. Catalog discovery and opt-in web search support direct Claude.
- Require provider credentials on Cloudflare requests to prevent Unified Billing fallback.
- Update AI SDK to 7.1.22. Use SDK polling for Replicate images. Aborting or exhausting its polling limit can request cancellation.
- Resolve saved image and video aliases before catalog lookup, including explicit provider overrides.
- Use the AI SDK for Fal publisher videos and keep old job files readable. H3 Max now handles end frames, reference inputs, 1080p, audio settings and webhooks.
- Honor fallbacks in `ai video start` after a confirmed quota or balance rejection. Both video commands stop after an uncertain submission to avoid duplicate charges.

### Cloudflare fork — 2026-12-28

- Recover the December merge through upstream `fcdf85b`, including concurrent MCP requests and automatic Mac checkout rebuilds.
- Keep `ai video --resume` on the saved route. Reject a conflicting fallback list before polling and skip saved fallback preferences.
- Update the AI SDK to 7.1.21, align the provider adapters, and use the shared SDK video type for all gateways. Update Sharp and Undici within their current release lines.
- Consolidate the fork and upstream command guides. Document the 600-second video timeout, image flag migration, preferred aliases over MCP and cross-provider image fallback.

### Cloudflare fork — 2026-12-03

- Merge upstream CLI 0.9.2 and advance AI SDK to 7.1.0 with current provider adapters; retain Cloudflare BYOK, cheap model selection, search opt-in, and saved video recovery.
- Add native video start/status and frame/reference inputs, current image batching and MCP support; keep `--count`, `--image`, and `evaluate` compatibility aliases.
- Restore the Mac launcher and rebuild changed checkout sources automatically; install changed lockfiles before rebuilding and fail rather than execute stale code.
- Add `bun run smoke:live` for two small text calls and one 512×512 Sana image, with provider credentials absent, search off, and fallback disabled.


### Improvements

- `ai mcp` serves MCP `2026-07-28` requests that carry the protocol version in `_meta`, including `server/discover`, result types, and cache hints, and still serves `2025-11-25` and older clients through `initialize`.
- `ai mcp` reports progress for tool calls that send a `progressToken`, honors `notifications/cancelled`, rejects duplicate in-flight request ids, and limits concurrent tool calls to eight.
- `ai mcp` answers `shutdown` immediately and then waits for in-flight calls before exiting. `AI_CLI_MCP_DRAIN_TIMEOUT_MS` sets that wait (default `30000`).

### Bug Fixes

- `ai mcp` sends `SIGTERM` to tool processes and escalates to `SIGKILL` after two seconds, so a cancelled or timed-out call can clean up.

## 0.9.2

<!-- release:start -->

### Improvements

- Update `sharp` and `undici` past recent security advisories. CI now audits the CLI's dependencies.

### Bug Fixes

- Always treat `AI_CLI_OUTPUT_DIR` as a directory, including when it does not exist yet. A path that names a file fails before any request is sent instead of writing a suffixed file beside it, and a directory that does not exist yet is created for the output.
- Keep `auth.json` private when it is rewritten. The key is written to a new file that only the owner can read and renamed into place, and an existing config directory with looser permissions is tightened to `0700`.
- `ai models` exits `1` with `Error: could not fetch models from AI Gateway` when the catalog cannot be fetched, so a script can tell a failed request from an empty list.

### Contributors

- @ctate

<!-- release:end -->

## 0.9.1

### Improvements

- Type-check the repository with `tsc-ts`. The published CLI is unchanged.

### Contributors

- @ctate

## 0.9.0

### New Features

- Add `ai login` and `ai logout`. `ai login` opens the AI Gateway API keys page, checks the key you paste, and saves it to `~/.config/ai-cli/auth.json`, so you no longer need to export `AI_GATEWAY_API_KEY` in every shell. `AI_GATEWAY_API_KEY` still takes priority. Authentication errors now say whether to run `ai login` or check your key.

### Contributors

- @Railly

## 0.8.1

### Bug Fixes

- Support `--n` for image models that use `generateText`, such as Gemini. ai-cli makes one call per requested image, with `--concurrency` limiting how many calls run at once.
- Give each image request its own `--timeout` window, so calls queued by `--concurrency` do not time out before they start.

### Contributors

- @lahfir

## 0.8.0

### New Features

- Add `ai mcp`, a stdio MCP server that exposes `ai` commands as typed tools (`text`, `image`, `decide`, `models`; `--profile media` or `all` adds video and audio). Tool inputs come from each command's own flags, and every call runs the same `ai` binary. The server reads `AI_GATEWAY_API_KEY` from its environment and rejects Gateway connection flags from agents.
- `--scope <team>` selects the Gateway team (ID or slug) on commands with Gateway connection options. `--team-id-or-slug` is still accepted and deprecated; `--scope` wins if both are passed.

### Bug Fixes

- `ai decide` now accepts `--base-url`, `--team-id-or-slug`, and `--headers`, and honors `AI_GATEWAY_BASE_URL` and `AI_GATEWAY_TEAM_ID_OR_SLUG`, so decision requests and short model name lookup use the selected Gateway team.
- `ai decide` requests now send the same `http-referer` and `x-title` headers as other commands.
- An empty `AI_GATEWAY_TEAM_ID_OR_SLUG` is treated as unset instead of sending an empty team header.

### Contributors

- @lahfir

## 0.7.0

### New Features

- Add `-i, --images` to `ai decide` so decision models such as Jev can judge images, alone or alongside stdin text or JSON. Upgrade to `ai` 7.0.139 and `@ai-sdk/gateway` 4.0.112, which add file parts to decision state. Requests now go to the gateway's `/decision-model` endpoint instead of `/evaluation-model`.

### Improvements

- Move repository development, builds, tests, and CI to Node.js and npm. Update installation requirements to Node.js 22+ and document the Node.js 24+ development workflow.

### Contributors

- @Railly

## 0.6.1

### Improvements

- Rename `ai evaluate` to `ai decide`, keeping `evaluate` as a backward-compatible alias. Help, documentation, and the bundled skill now use `decide`; existing evaluation documentation URLs redirect to `/docs/decide`.

### Contributors

- @ctate

## 0.6.0

### Breaking Changes

- Align image/video flags with AI SDK names: `--n`, image `--images` / `--mask`, video `--frame-images` / `--input-references`. Remove `--count`, image `--image`, `--quality`, `--style`, and the unreleased `--start-frame` / `--end-frame` aliases. Provider-specific settings now use `--provider-options` JSON.
- Image/video JSON now contains all artifacts and SDK diagnostics in per-model results with `elapsedMs`. Multiple media outputs always save to separate files. Image API discovery failures require an explicit API selection. Video defaults to SDK polling with a 600-second timeout.

### New Features

- Upgrade AI SDK to 7.0.123 and Gateway to 4.0.101. Expose native batching, seeds, retries, headers, Gateway routing/connection settings, masks, frame roles (including last-frame-only), references, FPS, audio and polling/download controls.
- Add `video start` / `video status` with persisted operations, webhook URLs and optional downloads. Expose language-image settings and provider tools, preserving all generated images and accompanying text.

### Improvements

- Restore “Generate anything from your terminal” as the headline in the landing page, social preview, CLI help, and package description.

### Bug Fixes

- Preserve native model capabilities, image call diagnostics, usage, warnings, provider metadata and all output media types. Report structured failures even in quiet mode; validate numeric inputs before requests and preserve zero seeds despite the current Gateway serialization bug.
- Reject malformed model catalogs during automatic image API selection and associate batched video outputs with their own call's response ID.
- Require an explicit image API when the catalog omits the selected model. Save successful image/video batches and status downloads after a sibling failure, and report short output counts as incomplete while keeping returned media.
- Keep successful video URL downloads when another URL in the same call fails, make URL downloads work in the published Node CLI, and sum reported Gateway cost fields across completed video batches.
- Resolve short language model names for explicit image `generateText` calls and infer saved video formats from generic status downloads. Clarify exit codes when a partial media result was saved.
- Keep automatic `generateText` routing for Quiver Arrow 2 SVG models when the Gateway image catalog omits them.

### Contributors

- @ctate

## 0.5.2

### Bug Fixes

- **Quiver Arrow SVG output** - `ai image` now extracts SVG markup returned by Arrow 2 and Arrow 2 Telos, saves SVG output from all Arrow image models with the `.svg` extension, and displays larger SVG previews on a white background

### Contributors

- @ctate

## 0.5.1

### New Features

- **AI SDK evaluation** - `ai evaluate` exposes AI SDK’s evaluation API with typed shell flags or a full JSON question map. Boolean, Choice, and Score questions share intact text or JSON state. Output preserves the SDK result, including probabilities, usage, provider metadata, and response information. Jev is the default evaluation model.
- **Evaluation model discovery** - `ai models --type evaluation` lists evaluation models; `AI_CLI_EVALUATION_MODEL` configures the evaluate default

### Contributors

- @ctate

## 0.5.0

### New Features

- **Semantic record commands** - `ai filter`, `ai rank`, and `ai pick` evaluate lines, JSON arrays, and JSONL with Jev through AI Gateway, preserving selected records and exposing probabilities, scores, usage, and timing with `--json`
- **Evaluation model discovery** - `ai models --type evaluation` lists evaluation models; `AI_CLI_EVALUATION_MODEL` configures the decision-command default

### Bug Fixes

- **Slow stdin pipelines** - commands wait for upstream output through EOF instead of discarding input if the first byte arrives after one second
- **Fail-fast record evaluation** - decision commands stop pending batches and cancel in-flight evaluation requests after the first batch failure

### Contributors

- @ctate

## 0.4.4

### New Features

- **Video resolution** - `ai video --resolution <WxH>` requests an explicit output resolution such as `1920x1080` from supported video models

### Bug Fixes

- **Non-PNG image previews** - image models that return JPEG or WebP data now display correctly in Kitty-compatible terminals while preserving the original format in saved files

### Contributors

- @Railly
- @ctate

## 0.4.3

### New Features

- **Configurable request timeouts** - `--timeout <seconds>` lets text, image, video and audio requests run longer than their per-command defaults, with validation for invalid or overflowing values (#79)

### Improvements

- **Leaner CLI runtime** - replaced the Commander dependency with a focused local argument parser while preserving existing CLI behavior (#77)

### Bug Fixes

- **Invalid model ID errors** - model IDs containing Unicode characters or spaces now fail immediately with an actionable validation error instead of being retried and reported as an invalid AI Gateway response (#80)

### Contributors

- @Railly
- @ctate

## 0.4.2

### New Features

- **Model info** - `ai models <model>` shows a detail card for any gateway model: context window, max output, pricing (input, output, cache read/write, web search), release date and per-provider latency, throughput and uptime; supports `--json` (#75)

### Contributors

- @ctate

## 0.4.1

### Bug Fixes

- **Aspect ratio for language-image models** - `--aspect-ratio` is now forwarded to Google language-image models like `google/gemini-2.5-flash-image`, which previously always generated 1:1 output; `--size` now warns when passed to these models instead of being silently ignored (#72)

### Contributors

- @ctate

## 0.4.0

### New Features

- **Audio commands** - `ai audio speak` generates speech from text and `ai audio transcribe` transcribes local files, URLs and piped audio (#66)
- **Audio playback previews** - generated speech plays automatically in interactive terminals with accurate waveform previews and opt-out flags (#68)

### Improvements

- **Longer image timeout** - image generation requests now use a 300-second timeout to better accommodate slower models (#64)

### Bug Fixes

- **Metadata-only JSON output** - `--json` keeps stdout parseable by forcing generated artifacts to files and disabling previews (#67)

### Contributors

- @atinux
- @piotrjoniec
- @ctate

## 0.3.1

### New Features

- **Video image inputs** — `ai video` now accepts `--image` / `-i` image inputs from local paths, `file://` URLs, `http(s)://` URLs and data URLs (#57)

### Improvements

- **Default output filenames** — generated text, image and video files now use response IDs when available and random 8-character IDs otherwise, replacing generic `output.*` filenames (#59)
- **Agent setup cleanup** — removed outdated opensrc references from local agent configuration (#58)

### Contributors

- @ctate

## 0.3.0

### New Features

- **Reference image inputs** — `ai image` and `ai text` now accept repeatable `--image` references from local paths, `file://` URLs, `http(s)://` URLs and data URLs
- **Vision stdin detection** — `ai text` can distinguish piped image bytes from piped text, enabling image prompts from stdin without treating binary data as prompt text

### Contributors

- @ctate

## 0.2.1

### Bug Fixes

- **Published CLI binary** — packages `ai` as a Node-targeted `dist/index.js` bundle and points npm's `bin`/`files` metadata at `dist`, fixing global installs that could not execute the TypeScript source (#52)

### Improvements

- **Node engine requirement** — declares and documents the Node.js 20+ runtime requirement for the CLI package (#52)

### Contributors

- @ctate

## 0.2.0

### New Features

- **Dynamic model discovery** — replaced hardcoded fallback model lists with live fetches from the AI Gateway API, so new models are available immediately without a CLI update (#48)
- **Model capabilities & metadata** — `ai models` now shows creator, capabilities, and pricing info for each model (#48)
- **Language-image model routing** — language models tagged with `image-generation` (e.g. Gemini) are automatically detected and routed through `generateText` instead of `generateImage` (#48)
- **Stdin image support for language-image models** — piping an image via stdin to a language-based image model now correctly passes the image data via the messages API (#48)

### Improvements

- **`--provider` renamed to `--creator`** — aligns with the AI Gateway's creator/model-name convention and reserves `--provider` for future multi-provider support (#48)
- **Deduplicated `--json` output** — `ai models --json` now returns a flat array where each model appears once with all its capabilities (#48)
- **Gateway fetch resilience** — failed gateway fetches are no longer permanently cached, so retries work correctly; requests time out after 5 seconds (#48)
- **Documentation overhaul** — filled gaps across README, web docs, and added a SKILL.md for agent integration (#42)
- **Favicon & OG images** — added favicon and Open Graph image generation to the web app (#40)
- **OG card refresh** — updated OG card to match the portless design and removed outdated tagline (#41)

### Bug Fixes

- **Mobile responsive overflow** — fixed layout overflow on the landing page for mobile viewports (#47)

### Breaking Changes

- **`ai completions` removed** — the shell completions command has been removed (#48)
- **`--provider` flag renamed to `--creator`** — update any scripts using `--provider` to use `--creator` instead (#48)

### Contributors

- @ctate
- @dancer

## 0.1.1

### Improvements

- **npm README** — replaced symlink with a real file so the README renders correctly on the npm registry (#38)

### Contributors

- @ctate

## 0.1.0

- Initial release of the new `ai-cli` — a lightweight, agent-native CLI for generating text, images, and video
- Commands: `ai text`, `ai image`, `ai video`, `ai models`, `ai completions`
- Multi-model comparison via comma-separated `-m` flag
- Inline terminal preview for images and video (Kitty graphics protocol)
- H.264 keyframe decoding via OpenH264 WASM — no native dependencies required
- Stdin piping support for chaining commands
- Shell completions for bash, zsh, and fish


## Earlier unreleased fork changes

- Pad Fal Wan 2.2 5B image-to-video inputs to a supported aspect ratio when none is requested, preserving the whole image; reject unsupported explicit ratios before submission.
- Save asynchronous video job handles and add `ai video --resume` without resubmission; preserve Fal queue validation errors and honor explicit waits beyond the SDK’s ten-minute polling cap. Fal publisher models now expose submission/status separately so they support recovery too.

- Leave hosted search off by default; retain explicit opt-in and add Gemini 2.5 Flash-Lite as the search test model.
- Align AI SDK/provider adapters with upstream CLI 0.5.2; preserve standalone Cloudflare routing. Upstream adds typed evaluation, model discovery, SVG handling, and stdin/cancellation fixes; evaluation requires explicit Vercel selection.

- **Standalone CLI restored** - Removed the unapproved bricks dependency and restored local preferences/authentication; kept aliases, preferred listings, fallbacks and attempt reporting
- **Readable recovery flow** - Commands pass routing options explicitly; `generation.ts` chooses routes, `fallback.ts` handles attempts, and `alternatives.ts` only suggests catalog matches. Added purpose comments, section headers and an ownership walkthrough
- **Vercel retry correction** - Preserve upstream SDK retries in Vercel mode; only Cloudflare uses the CLI fallback loop, with an end-to-end regression test


- **Local preferences and aliases** - Keep model choices and expansion self-contained in ai-cli; `ai models --preferred [--json]` lists curated aliases with explicit provider routes and CK IDs; `--provider` chooses an alias’s billing host
- **Failure recovery** - Saved or explicit `--fallbacks` recover eligible errors while preserving free/host restrictions; `--no-fallback` pins one attempt. JSON includes original request, actual route, attempts and failures. Media polling failures do not resubmit jobs
- **Integration examples** - README links the separate, evolving bricks recipes and project matrix; CLI installation needs no private library dependency


- **Upstream 0.4.4 sync** - Includes JPEG/WebP terminal previews while preserving fork routing and response IDs; fork pushes do not publish the upstream npm package

### New Features

- **Hosted web search** - Support opt-in provider-native search for text and documented image models; add `--no-web-search`, keep `--free` free of separate search charges, and preserve citations in text/JSON. Live text checks pass; Nano Banana 2 image search checks failed on Fal and Replicate (2026-09-21).

- **Central provider registry** - Routing capabilities and `ai providers --all` share provider auth, billing nuances and official sources
- **Workers AI evaluated, left off** - Verified Flux generation and daily usage, then disabled CLI integration by request because the daily free allowance is only $0.11 in usage value. Fixed and renamed the shared CLI token; retained the authorized Workers AI-only $20 rolling-month gateway cap

- **Mac launcher** - The installed local command loads Cloudflare auth defaults automatically, preserves environment overrides, and works outside the checkout without per-command setup

- **Low-cost images** - `ai image --cheapest` selects Fal Sana through Cloudflare; image help advertises 512×512 drafts, and missing free-image options point to explicit paid selection

- **Diagnostics and model choices** - Added `ai doctor`, `ai gateways`, `ai providers`, one editable file for defaults/best/cheapest/best-free provider routes, generation `--free`/`--best`/`--cheapest`, and actionable catalog alternatives after failures
- **Google 3.8 Flash default** - Plain text now uses direct Google Gemini 3.8 Flash, with published free-tier eligibility labeled separately from project billing; help and generation announce model selection

- **Provider-aware discovery** - `ai models` summarizes configured Cloudflare BYOK providers; live catalogs preserve full route IDs, with `--provider`, `--search`, `--limit`, `--all`, and an advertised `--free` filter for zero-priced OpenRouter text models
- **Explicit routing flags** - Every generation command accepts `--gateway` and `--provider`; Cloudflare image generation with full IDs no longer fetches Vercel metadata, and explicit Vercel mode uses upstream defaults

- **Cloudflare AI Gateway default** - This fork routes text, image, video, speech and transcription through the authenticated `ai-cli` Cloudflare gateway by default; set `AI_CLI_GATEWAY=vercel` for upstream Vercel routing
- **Fal media support** - Cloudflare mode supports Fal image, video, speech, and transcription models with full IDs such as `fal/fal-ai/flux/schnell`
- **MiniMax H3 Max through Fal** - `ai video -m fal-ai/minimax/h3-max` uses Fal's official queue client through Cloudflare and selects text-to-video or image-to-video from the input

### Improvements

- **Readable fork commands** - Fork output uses bold colored provider names, meaningful status colors and aligned next steps, without dot separators or capability lists in the overview. Plain pipes and NO_COLOR are supported. Provider overviews fit on one screen; `--details` exposes wrapped auth and billing notes, source links, canonical price lists and full provider catalogs. Doctor checks and model rows use separated, wrapped output; JSON remains complete

- **Fork customization map** - Added `src/fork/README.md` linking model preferences, provider policy, transport hooks, local launcher and upstream merge guidance

- **Cloudflare BYOK authentication** - Cloudflare mode requires an authenticated gateway and AI Gateway Run token, keeps provider keys in Cloudflare, and does not send local provider credentials
- **Working fork defaults** - Default text, image, video, speech, and transcription models now use live-tested OpenRouter, Fal, and Replicate BYOK routes
- **Fork documentation** - README, project instructions, and handoff notes document upstream tracking, account-side configuration, tested providers, and known billing limits
- **Upstream sync runbook** - Fork instructions link to a merge, verification, live smoke-test, and push procedure for future `vercel-labs/ai-cli` updates
- **Direct full-ID routing** - Text, video, and audio defaults and full provider model IDs no longer wait for the public discovery catalog; short aliases still use it

### Bug Fixes

- **Provider failure details** - Preserve safe provider `code`, `type`, `status`, and `param` fields, and classify missing Cloudflare gateway credentials as an authentication failure
- **Fal balance locks** - Report Fal `TOP_UP` responses as confirmed quota rejections instead of authentication failures
- **Text usage metadata** - Include standardized token and reasoning counts in successful `ai text --json` results
- **Google free-model metadata** - Recognize the stable Gemini 3.5 Flash, 2.5 Flash, and 2.5 Flash-Lite free-tier rows from Google's current model and pricing pages
- **Cloudflare media routing** - Fal queue requests, Replicate prediction polling, and provider-hosted Veo and OpenRouter video downloads stay on Cloudflare BYOK routes
- **Provider schema compatibility** - Fal transcription defaults to accepted segment chunks and Replicate Flux 2 reference images use the current `input_images` field
- **Fal publisher video paths** - Fal video endpoints outside the `fal-ai/` namespace retain their exact publisher path instead of receiving an invalid extra prefix
- **Provider error details** - Structured `detail`, validation, and nested provider errors are shown instead of blank error messages
- **Bundled video downloads** - The CLI declares the safe downloader's `undici` runtime dependency so provider-hosted MP4 downloads work from the built executable
