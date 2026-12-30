# ai-cli with Cloudflare BYOK

This fork of [Vercel’s ai-cli](https://github.com/vercel-labs/ai-cli) uses the AI SDK to generate text, images, audio and video from a terminal. It adds live voice, saved model choices and fallbacks through an authenticated Cloudflare AI Gateway. Provider keys stay in Cloudflare. You can still select Vercel with `--gateway vercel`.

## Start here

```sh
ai --version
ai doctor                                # check catalogs without generating
ai models --preferred --json              # offline aliases and full routes
ai text "Summarize the tradeoffs of SQLite"
ai image --cheapest --size 512x512 "a blue sailboat"
ai live --check                          # local microphone and speaker test
```

Generation can spend provider credits. `ai models` shows configured accounts and defaults. `ai providers --all --details` explains capabilities and billing. `--provider` selects the account, while `--gateway` selects the routing service.

[What this fork adds](https://github.com/patricksrail/ai-cli/blob/main/HANDOFF.md) · [Provider guide](https://github.com/patricksrail/ai-cli/blob/main/docs/providers.md) · [Sync a Mac](https://github.com/patricksrail/ai-cli/blob/main/docs/upstream-sync.md) · [Changelog](https://github.com/patricksrail/ai-cli/blob/main/CHANGELOG.md)

## Install this fork

Use Bun 1.3.5 and Node.js 24 or later for this workspace. The built CLI runs on Node.js 22 or later.

```bash
git clone https://github.com/patricksrail/ai-cli.git
cd ai-cli
bun install --frozen-lockfile
bun run --cwd packages/ai-cli build
bun link --cwd packages/ai-cli
export PATH="$HOME/.bun/bin:$PATH"
ai --version
```

For a one-off run without linking, use `bun run packages/ai-cli/src/index.ts text "hello"` from the repository root.

## Configure Cloudflare

[Authenticate the gateway](https://developers.cloudflare.com/ai-gateway/configuration/authentication/), add each upstream credential under **Provider Keys** with the `default` alias, and create a token with **AI Gateway Run** permission. Cloudflare and the `ai-cli` gateway are already the defaults in this fork:

```bash
export CLOUDFLARE_ACCOUNT_ID="your-account-id"
export CLOUDFLARE_AI_GATEWAY_TOKEN="your-ai-gateway-run-token"
```

Set `CLOUDFLARE_AI_GATEWAY_ID` to use another gateway. The CLI accepts `CLOUDFLARE_API_TOKEN` as a fallback with the same Run permission.

The CLI strips local provider credentials and requires Cloudflare’s stored key. Missing keys fail instead of using [Cloudflare Unified Billing](https://developers.cloudflare.com/ai-gateway/features/unified-billing/). A direct `anthropic/` route uses the Claude API workspace. For OpenRouter billing use `openrouter/anthropic/…`. Check the exact model spelling on each host.

### Supported commands by provider

| Provider | Text | Image | Video | Speech | Transcription | Live voice |
| --- | --- | --- | --- | --- | --- | --- |
| `anthropic/` | Yes | — | — | — | — | — |
| `openai/` | Yes | Yes | — | Yes | Yes | Yes |
| `google/` | Yes | Yes | Yes | Yes | Yes | — |
| `openrouter/` | Yes | Yes | Yes | — | — | — |
| `replicate/` | — | Yes | Yes | — | — | — |
| `fal/` (also `fal-ai/`) | — | Yes | Yes | Yes | Yes | — |

```sh
ai text -m "google/gemini-2.5-flash-lite" "hello"             # Google key stored in Cloudflare
ai text -m "openrouter/google/gemini-2.5-flash-lite" "hello"  # OpenRouter key stored in Cloudflare
ai text -m "anthropic/claude-haiku-5-5" "hello"
ai text -m "openrouter/anthropic/claude-haiku-5.5" "hello"
ai image -m "fal/fal-ai/flux/schnell" "a paper-cut fox"
ai video -m "replicate/prunaai/p-video" "a paper airplane"
ai video -m "fal-ai/minimax/h3-max" --duration 5 "a paper boat crosses a puddle"
ai audio speak -m "fal/fal-ai/minimax/speech-02-turbo" "hello"
ai audio transcribe -m "fal/fal-ai/wizper" recording.mp3
```

## Usage

```bash
ai image "a cute dog"
ai video "a spinning triangle"
ai text "explain quantum computing"
ai audio speak "Thanks for trying ai-cli"
ai audio transcribe recording.mp3
ai models                          # configured providers and defaults
ai models --free                   # OpenRouter free + Google free-tier models
ai models --provider openrouter --search gemini
ai decide --gateway vercel --boolean "refund=Refund requested?" < ticket.txt
```

### Piping and References

```bash
ai image "a dragon" | ai video "animate this"
ai video -i input.png "animate this"
ai image --images reference.png "make a sticker in this style"
ai image -i sketch.png -i palette.jpg "render this product concept"
ai text --image screenshot.png "what is broken in this UI?"
cat photo.png | ai text "describe this image"
cat notes.txt | ai text "summarize this"
git diff | ai text "explain these changes"
echo "Ship the changelog" | ai audio speak -o changelog.mp3
cat recording.mp3 | ai audio transcribe
```

### Common Options

Generation commands support:

```
-m, --model <id>         Full route ID; native provider ID when --provider is set
--gateway <name>        cloudflare (default) or vercel; overrides AI_CLI_GATEWAY
--provider <name>       Cloudflare host (see ai providers --all)
-o, --output <path>      Output file path or directory
-n, --count <n>          Outputs per model (default: 1). Image and video also accept --n
-p, --concurrency <n>    Max parallel generations (default: 4, video: 2)
--timeout <seconds>      Request timeout in seconds (default: text/audio 120, image 300, video 600)
-q, --quiet              Suppress progress output
--json                   Output metadata as JSON
```

When using `--json`, stdout contains only metadata. Generated text, image, video and audio outputs are written to files even when stdout is piped. Text results include standardized token usage and reasoning-token counts when the provider reports them.

Cloudflare resolves defaults, full IDs and saved aliases locally for every generation command. Run `ai models --preferred` to see the aliases and their routes. Other short names use the configured providers' catalogs. Use a full ID if a name is ambiguous.

```bash
ai text -m gpt-5.6-sol "hello"       # saved OpenRouter route
ai image -m sana "a sunset"          # saved Fal route
ai audio speak -m speech-turbo "hello"
```

The [provider table](#supported-commands-by-provider) lists explicit hosts. A creator ID without a recognized host prefix goes to OpenRouter for text and Replicate for images and video. Use full routes or saved aliases for speech and transcription. `fal-ai/…` is also accepted for Fal endpoints.

### decide

Use `--gateway vercel` or `AI_CLI_GATEWAY=vercel` for Jev. Supply a Vercel key through `AI_GATEWAY_API_KEY` or `ai login`. The `evaluate` alias still works.

Evaluate named Boolean, Choice, and Score questions using AI SDK evaluation models:

```bash
cat ticket.txt |
  ai decide --gateway vercel \
    --boolean "refund=Refund requested?" \
    --choice "team=Which team?" \
    --choices "team=billing,support" \
    --score "tone=How positive?" \
    --levels "tone=angry,neutral,happy"
```

All questions share one unchanged input. Text keeps its line breaks; JSON objects
and arrays keep their shape. Each question has an explicit type and a unique ID.
Choices and levels bind to that ID regardless of flag order. Repeat the flags to
ask more questions in the same request.

- Boolean returns `probability`: P(true) from 0 to 1, including strong no answers near zero.
- Choice returns one supplied option and its distribution when available.
- Score returns a fractional position on ordered levels, starting at zero, and
  a distribution when available. Jev uses the probability-weighted mean.

The command calls AI SDK's `experimental_decide`: stdin maps to `state`,
and typed flags build its named `questions`. `--choices` creates a Choice
`criteria` map; `--levels` creates a Score `criteria` array. The file form uses
the SDK question schema directly. Jev is the default evaluation model; other
supported evaluation models use the same interface.

For richer criteria, save a named question map to `triage.json`:

```json
{
  "refund": {
    "type": "boolean",
    "instructions": "Is the customer requesting money back?"
  },
  "team": {
    "type": "choice",
    "instructions": "Which team should handle this request?",
    "criteria": {
      "billing": "Payments, charges, and refunds",
      "support": "Other requests"
    }
  },
  "impact": {
    "type": "score",
    "instructions": "How much is the customer prevented from using the product?",
    "criteria": ["Cosmetic issue", "A workaround exists", "Unusable; no workaround"]
  }
}
```

```bash
ai decide --gateway vercel --questions triage.json < ticket.json
ai decide --gateway vercel --boolean "refund=Refund requested?" < ticket.txt |
  jq -e '.answers.refund.probability >= 0.9'
```

Question files support string, JSON object, or array instructions and descriptions;
descriptions may also be `null`. Boolean criteria optionally describe `true` and
`false`; Choice criteria are an option map; Score criteria are ordered levels.
There is no implicit rubric. Model-specific limits are enforced by the SDK and provider.
Inline comma-separated choices use each label as its name and description.
Use a file for labels containing commas or separate names and descriptions.
Files and inline questions can be combined; duplicate IDs are errors.

```text
--boolean <id=question>    P(true) question (repeatable)
--choice <id=question>     Categorical question (repeatable)
--choices <id=a,b,...>     Choices for the named question (repeatable)
--score <id=question>      Ordered-score question (repeatable)
--levels <id=low,...,high> Score levels for the named question (repeatable)
--questions <path>        JSON file of named typed questions
-i, --images <path-or-url> Add an image to the decision input (repeatable)
-m, --model <id>          One evaluation model (default: typesafe-ai/jev)
--input <format>          auto, text, or json (default: auto)
--provider-options <path> JSON object of provider names to option objects
--max-retries <n>         Transient-error retries, including 0 (default: 2)
--timeout <seconds>       Evaluation deadline including retries (default: 30)
```

Output is always JSON on stdout; no `--json` flag is needed and no files are
created. Output is the JSON-serialized SDK result: `answers`, `usage`, `warnings`,
`response`, and optional `rounding` and `providerMetadata`. Fields and values
are preserved; score indices refer to your supplied criteria.
Native confidence is distinct from option probability and stays in provider
metadata. Missing distributions or confidence are not synthesized.
Usage has `inputTokens`, `outputTokens`, and `totalTokens`; unknown values
are omitted, and known zeros remain zero. `response` retains model information,
provider headers and body when available, and an ISO timestamp. Use shell `time`
for elapsed command time.

Stdin is buffered through EOF. Auto mode tries one complete JSON value, then
text. Malformed JSON-looking input fails; use `--input text` for literal logs.
JSON state must be a string, object, or array. Empty stdin and binary input fail;
explicit empty JSON objects, arrays, and strings are valid. To read JSONL as a
shared array, use `jq -s . tickets.jsonl | ai decide --gateway vercel --questions triage.json`.
Provider context limits apply; input and questions are never silently split or truncated.

Valid evaluations exit `0`, including false and uncertain answers. Input errors,
provider failures, timeouts, and invalid answers exit `1` with no partial JSON.
Apply thresholds, sorting, and routing in your code; `jq -e` above owns its exit status.

Ask small, focused questions with complete instructions and meaningful criteria.
Question IDs are for your code and are not instructions to Jev. Questions in one
call are independent; use follow-up calls for dependencies. Use `ai text` when
you need prose, explanations, or code. Typed output does not guarantee correct judgments.

Supply the context each question needs, including a reference date for questions
about "today"; the CLI does not add the current date. Keep exact arithmetic,
counting, age cutoffs, and date comparisons in code. TypeSafe documents
[numeric and date limitations in Jev 1.13](https://docs.typesafe.ai/model-jaggedness/jev-1.13).
Adding context can clarify a question without making the model a reliable calculator.
Validate questions and probability thresholds against positive and negative examples,
including quotations and negations. A high probability can still be a wrong judgment.

Use a Vercel key with access to the evaluation provider. Override
the default with `AI_CLI_EVALUATION_MODEL` or `-m`; `-m jev` resolves to
`typesafe-ai/jev`. Discover models with `ai models --gateway vercel --type evaluation`.

See [Decide](https://ai-cli.dev/docs/decide) for the complete interface.

### image

```
-i, --images <path-or-url> Reference image path or URL (repeatable)
--mask <path-or-url>      Mask for an edit with a reference image
--size <WxH>             Image size (e.g. 1024x1024)
--aspect-ratio <W:H>     Aspect ratio (e.g. 16:9)
--provider-options <path> JSON with model-specific settings such as quality or style
--max-images-per-call <n> Maximum images per SDK request
--no-preview             Disable inline image preview
```

Reference images can be local paths, `file://` URLs, `http(s)://` URLs or data URLs. You can repeat `--images` to pass multiple references, and you can still pipe one image through stdin:

```bash
cat input.png | ai image -i style.png "combine the subject with this style"
```

Reference-image support is model-dependent; unsupported models may reject image inputs.

Gemini image models (e.g. `google/gemini-2.5-flash-image`) don't support `--size`; use `--aspect-ratio` instead.

Quiver Arrow image models generate SVG through the upstream Vercel route (`--gateway vercel`). Their output is saved as an `.svg` file; inline terminal previews are rasterized with a 512-pixel long edge on a white background.

### video

```
-i, --image <path-or-url> Image input path or URL
--aspect-ratio <W:H>     Aspect ratio (e.g. 16:9)
--resolution <WxH>       Video resolution (e.g. 1920x1080 for 1080p)
--duration <seconds>     Duration in seconds
--frame-images <path>    JSON specifying first_frame and/or last_frame images
--input-references <path> JSON array of model-supported reference inputs
--poll-interval-ms <ms>  Interval between status checks
--poll-timeout-ms <ms>   Polling deadline (defaults to --timeout in milliseconds)
--resume <job-file>      Resume an existing job without another submission
--no-preview             Disable inline video frame preview
```

Image inputs can be local paths, `file://` URLs, `http(s)://` URLs or data URLs. Use `--image` or piped stdin for a single image. Models that support multiple inputs can use [frame and reference files](https://github.com/patricksrail/ai-cli/blob/main/apps/web/content/docs/commands.mdx#video).

```bash
ai video -i input.png "animate this"
cat input.png | ai video "animate this"
ai video -m "fal-ai/minimax/h3-max" --duration 5 "a paper boat crosses a puddle"
ai video start -m h3-max -i input.png --resolution 854x480 --duration 0.92 --no-generate-audio -o job.json "slowly dolly toward the subject"
ai video status job.json --download -o video.mp4
ai video -m "fal/fal-ai/wan/v2.2-5b/image-to-video" -i input.png "animate this"
```

`h3-max` selects Fal's [text](https://fal.ai/models/minimax/h3-max/text-to-video/api), [image](https://fal.ai/models/minimax/h3-max/image-to-video/api) or [reference](https://fal.ai/models/minimax/h3-max/reference-to-video/api) endpoint from the inputs. A local first frame goes inline. Use `--frame-images` for an end frame or `--input-references` for reference images and clips. The short side of `--resolution` selects 480p, 768p or 1080p. Fal chooses the exact dimensions. You can also specify an endpoint such as `fal/minimax/h3-max/text-to-video`.

For OpenRouter video, use `-i` for a first frame. Adapter 3.1.0 omits the generic last frame, references and audio choice. Use [native provider options](https://github.com/patricksrail/ai-cli/blob/main/docs/providers.md#when-to-use-fal-or-openrouter) for supported models. OpenRouter jobs poll within the command and cannot resume.

`ai video start` prints the operation immediately. Repeat `ai video status` if it is pending. On Cloudflare, both `video` and `video start` can fall back after a confirmed quota or balance rejection. They never retry a video submission on an uncertain result, even with `--max-retries`. The saved operation follows the model that accepted the job.

Video jobs that support the SDK start/status interface save a private recovery file under `$XDG_STATE_HOME/ai-cli/video-jobs` (default: `~/.local/state/ai-cli/video-jobs`). This includes native Fal video models and publisher endpoints such as H3 Max. The CLI prints the exact resume command as soon as the operation is saved. Files contain the model, gateway and provider operation, without prompts, input images or auth headers. Keep them private; completed handles are retained so a failed download/output write can be recovered. Delete a handle when you no longer need it.

```bash
ai video --resume /path/from/the/printed/command.json --timeout 1800 -o video.mp4
```

Resume only polls/downloads that same job; it never starts a replacement or uses fallback models. It requires the original gateway and provider access, and does not need the original prompt/image. A client timeout or Ctrl-C stops waiting, without cancelling the provider job. The `--timeout` value covers the entire wait and download. Polling uses the same deadline unless you set `--poll-timeout-ms`. Fal's `COMPLETED` status can also mean failure: the CLI retrieves the result and reports its validation error. See [Fal queue lifecycle](https://fal.ai/docs/documentation/model-apis/inference/queue) and [AI SDK video polling](https://ai-sdk.dev/docs/ai-sdk-core/video-generation).

For Fal's [Wan 2.2 5B image-to-video endpoint](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api), omitting `--aspect-ratio` makes the CLI choose the nearest supported frame (16:9, 9:16 or 1:1), pad the image by repeating its edge pixels, and send that ratio explicitly. The entire input stays visible; for example, a 1024×768 image becomes a centered 1376×774 image at 16:9. This avoids a confirmed Fal failure where `auto` selected unsupported output dimensions from a 4:3 input. For URL inputs, the CLI downloads the image to prepare it. An explicit supported `--aspect-ratio` leaves the image unchanged; Fal may center-crop it to that ratio, as its schema documents. An unsupported explicit ratio fails before job submission. This behavior applies only to this Wan endpoint on Cloudflare.

### text

```
-f, --format <fmt>       Output format: md, txt (default: md)
-i, --image <path-or-url> Image input path or URL for vision (repeatable)
-s, --system <prompt>    System prompt
--max-tokens <n>         Maximum tokens to generate
-t, --temperature <n>    Temperature (0-2)
```

For vision-capable text models, `ai text` accepts images from `--image` or piped stdin:

```bash
ai text -i chart.png -i table.jpg "summarize the data"
cat screenshot.png | ai text "list the visible errors"
```

### Live voice

Use headphones. `ai live --check` records two seconds and plays them back locally. Plain `ai live` opens a paid voice session on OpenAI Realtime 2.1 mini through Cloudflare. Wait for the listening prompt. Speak over a reply to interrupt it. Ctrl+C ends the session.

```sh
ai live --check
ai live                                    # pause to end each turn
ai live --turn-detection semantic-vad       # let the model detect a complete thought
ai live --turn-detection disabled           # Enter to start, Enter to send
ai live -m openai/gpt-realtime-2.1
ai live --pcm < question.pcm > answer.pcm  # one turn without devices
```

`--pcm` expects raw 24 kHz mono signed 16-bit little-endian audio. Replies use the same format. Transcripts and status go to stderr. Only interactive use and `--check` load the mic and speaker packages. No automatic fallback, recording to disk or reconnect. This experimental command is terminal-only and stays out of MCP. See the [voice guide](https://github.com/patricksrail/ai-cli/blob/main/docs/live.md) for limits and tested routes.

### audio

`audio` has two subcommands:

```bash
ai audio speak "Hello from AI Gateway"
ai audio transcribe recording.mp3
```

#### audio speak

```
-f, --format <fmt>       Audio output format (default: mp3)
--voice <voice>          Voice to use for speech generation
--instructions <text>    Instructions for speech generation
--speed <n>              Speech speed
--language <code>        Language code (e.g. en, fr) or auto
--no-play                Disable audio playback after generation
--no-waveform            Disable accurate terminal waveform preview
```

`audio speak` accepts text from an argument or stdin and saves audio to `<id>.mp3` by default:

```bash
ai audio speak --voice alloy "Read this as a friendly update"
cat announcement.txt | ai audio speak --format wav -o announcement.wav
```

When using OpenAI speech models, `ai audio speak` defaults to the `alloy` voice unless `--voice` is provided.

When `-o` points to a file with a known audio extension and `--format` is omitted, the extension selects the audio format. If both are provided, `--format` must match the filename extension.

In interactive terminals, `audio speak` plays the generated audio after saving it and shows an accurate waveform derived from decoded audio samples. Use `--no-play` to skip playback and `--no-waveform` or `--quiet` to suppress the waveform. Playback and waveform previews are skipped for `--json` and binary stdout pipeline output. WAV output is decoded directly; MP3 and other encoded formats use a local decoder when available (`ffmpeg`, `mpg123`, `sox`, or `afconvert`).

#### audio transcribe

```
-f, --format <fmt>       Output format: md, txt (default: txt)
```

`audio transcribe` accepts a local path, `file://` URL, `http(s)://` URL or piped audio:

```bash
ai audio transcribe meeting.mp3
ai audio transcribe https://example.com/call.wav
cat voice-note.mp3 | ai audio transcribe -o transcript.txt
```

### models

Bare `ai models` shows configured Cloudflare providers and command defaults without dumping their catalogs. Browse with filters; filtered text output shows the first 20 matches, with full IDs you can copy into `-m`.

```bash
ai models --free                                    # OpenRouter free + Google free-tier models
ai models --provider openrouter --search gemini      # search a provider
ai models --provider openrouter --creator openai     # OpenAI models hosted by OpenRouter
ai models --type video                           # video models across providers
ai models --type image --limit 50                    # image models across configured providers
ai models --provider openrouter --all                # all OpenRouter matches
ai models --free --json                              # all free matches as a JSON array
ai models openrouter/google/gemini-2.5-flash-lite      # model details and pricing
ai models --provider replicate --search flux         # native Replicate catalog search
ai models --gateway vercel                           # explicit upstream discovery
```

| Option | Meaning |
| --- | --- |
| `[model]` | Full route ID or unambiguous short name; show details |
| `--provider <name>` | `openrouter`, `google`, `openai`, `anthropic`, `fal` or `replicate` |
| `--creator <name>` | Model author, such as `google` within OpenRouter |
| `--type <type>` | `text`, `image`, `video`, `audio`, `speech`, `transcription`, `evaluation` (Vercel only) |
| `--search <text>` | Search IDs, names, and descriptions |
| `--free` | OpenRouter zero-price models and Google free-tier eligible models |
| `--best` | Saved best choices; combine with `--free` for best-free choices |
| `--cheapest` | Show saved low-cost model choices |
| `--limit <n>` | Show at most this many matching models |
| `--all` | Display every match; also fetch all Replicate catalog pages |
| `--json` | JSON array, untruncated unless `--limit` is supplied |
| `--gateway <name>` | `cloudflare` (default) or `vercel` |

Discovery reads the gateway's Provider Keys with the `default` alias, then queries those providers through Cloudflare BYOK. OpenRouter uses its account-filtered catalog, including provider preferences, privacy settings, and guardrails. Free models still have rate limits. Google free-tier eligibility is distinct from project billing. Catalog access does not prove inference credit or quota. Fal and Replicate models can require inputs beyond the CLI's options; unknown types remain `unclassified`. Replicate types are inferred from example output, and its large public catalog starts with one page unless `--all` is supplied; stderr reports partial coverage, including with JSON. Use `--provider replicate --search <text>` for native search instead of scanning the entire catalog.

Automatic provider detection needs `CLOUDFLARE_API_TOKEN` with AI Gateway Read permission (or a suitably scoped `CLOUDFLARE_AI_GATEWAY_TOKEN`). With only a Run token, select `--provider openrouter` or explicitly declare your stored providers using `AI_CLI_PROVIDERS=openrouter,google,anthropic,openai,fal,replicate`. This declares inventory; it does not install keys or verify credit. Failed providers are reported on stderr; if every requested catalog fails, the command exits nonzero. Vercel's original listing/detail behavior remains available with `--gateway vercel`; provider, free, best, cheapest, search, and limit filters are Cloudflare-only.

### Gateway and provider selection

Every generation command (`text`, `image`, `video`, `audio speak`, `audio transcribe`) accepts `--gateway` and `--provider`. Put these options after the command. A gateway transports requests; a provider hosts the model or routes it onward.

```bash
ai text -m openrouter/google/gemini-2.5-flash-lite "hello"
ai text --provider openrouter -m google/gemini-2.5-flash-lite "hello"
ai text --provider google -m gemini-2.5-flash-lite "hello"
ai image --provider fal -m fal-ai/flux/schnell "a sunset"
ai video --provider replicate -m prunaai/p-video "a paper airplane"
ai audio speak --provider fal -m fal-ai/minimax/speech-02-turbo "hello"
ai audio transcribe --provider fal -m fal-ai/wizper recording.mp3
```

With `--provider`, `-m` is the provider's **native** ID: do not add the CLI host prefix again. OpenRouter's native free router is `openrouter/free`, so use `--provider openrouter -m openrouter/free` or the full CLI ID `-m openrouter/openrouter/free`. Without `--provider`, copy the full ID from `ai models`. Provider selection requires `-m` or a selection flag and is only used in Cloudflare mode. `--gateway` overrides `AI_CLI_GATEWAY`; explicit Vercel mode uses upstream defaults unless `-m` or `AI_CLI_*_MODEL` overrides them.

### Multi-Model Comparison

Generate with multiple models by comma-separating `-m`:

```bash
ai image "a sunset" -m "openai/gpt-image-1,xai/grok-imagine-image,bfl/flux-2-pro"
```

Combine with `-n` to generate multiple per model:

```bash
ai image "a sunset" -n 2 -m "openai/gpt-image-1,bfl/flux-2-pro"   # 4 images total
```

### Inline Preview

When running in a terminal that supports the [Kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/) (Kitty, Ghostty, WezTerm, Warp, iTerm2), generated images and videos are displayed inline automatically. Image formats returned by models are preserved on disk and converted to PNG for terminal previews when needed. SVG previews use a 512-pixel long edge and an opaque white background. Video previews decode an H.264 keyframe from the midpoint of the video using [openh264](https://github.com/cisco/openh264) compiled to WebAssembly — no native dependencies required. `audio speak` can also play generated speech and render a terminal waveform after saving. Use `--no-preview` for image/video previews, `--no-play` or `--no-waveform` for audio previews, or set `AI_CLI_PREVIEW=1` to force visual previews on in undetected terminals.

### Output Behavior

- **decide**: the SDK evaluation result as JSON on stdout, including typed answers, usage, provider metadata, and response information
- **text**: saves to `<id>.md` (interactive), stdout when piped
- **image/video**: saves to `<id>.<format>` / `<id>.mp4` (interactive), preserving the image format returned by the model, raw binary stdout when piped
- **audio speak**: saves to `<id>.mp3` (interactive), raw binary stdout when piped
- **audio transcribe**: saves to `<id>.txt` (interactive), stdout when piped
- **`-o <dir>`**: saves inside the directory with auto-generated names

When the CLI needs to choose a filename, it uses a response id when available and falls back to a random 8-character id.

### Environment Variables

| Variable                      | Description                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `AI_CLI_GATEWAY`              | Gateway backend: `cloudflare` (default) or `vercel`                                              |
| `AI_GATEWAY_API_KEY`          | Vercel AI Gateway key; used only with `AI_CLI_GATEWAY=vercel`                                    |
| `CLOUDFLARE_ACCOUNT_ID`       | Cloudflare account ID; required in Cloudflare mode                                               |
| `CLOUDFLARE_AI_GATEWAY_ID`    | Cloudflare AI Gateway name (default: `ai-cli`)                                                   |
| `CLOUDFLARE_AI_GATEWAY_TOKEN` | Preferred Cloudflare token; must grant AI Gateway Run                                            |
| `CLOUDFLARE_API_TOKEN`        | Fallback Cloudflare token when `CLOUDFLARE_AI_GATEWAY_TOKEN` is unset; must grant AI Gateway Run |
| `AI_CLI_MODEL_PREFERENCES` | Optional path to a JSON override for defaults, best, cheapest and bestFree preferences |
| `AI_CLI_PROVIDERS`          | Optional comma-separated stored provider inventory for Run-only tokens; otherwise detected from Cloudflare |
| `AI_CLI_TEXT_MODEL`           | Default text model (overrides `google/gemini-3.8-flash`)                         |
| `AI_CLI_IMAGE_MODEL`          | Default image model (overrides `fal/fal-ai/flux/schnell`)                                        |
| `AI_CLI_VIDEO_MODEL`          | Default video model (overrides `replicate/prunaai/p-video`)                                      |
| `AI_CLI_SPEECH_MODEL`         | Default speech model (overrides `fal/fal-ai/minimax/speech-02-turbo`)                            |
| `AI_CLI_TRANSCRIPTION_MODEL`  | Default transcription model (overrides `fal/fal-ai/wizper`)                                      |
| `AI_CLI_OUTPUT_DIR`           | Default output directory for generated files                                                     |
| `AI_CLI_PREVIEW`              | Set to `1` to force inline image preview, `0` to disable                                         |
| `NO_COLOR`                    | Disable ANSI color output                                                                        |
| `FORCE_COLOR`                 | Force color output even when not a TTY                                                           |
| `AI_CLI_EVALUATION_MODEL` | Evaluation model (default: `typesafe-ai/jev`; Vercel only) |

The `-m` flag always takes priority over `AI_CLI_*_MODEL` env vars. The `-o` flag always takes priority over `AI_CLI_OUTPUT_DIR`.

The default Cloudflare backend intentionally ignores local provider credentials. Configure each provider key in the gateway's **Provider Keys** page through BYOK. For Vercel, select `--gateway vercel` and supply `AI_GATEWAY_API_KEY` or a key saved by `ai login`.

### Timeouts

Requests that exceed the timeout are aborted automatically:

| Command | Timeout |
|---|---|
| `decide` | 30 seconds per evaluation request |
| `text` | 120 seconds |
| `image` | 300 seconds |
| `video` | 600 seconds |
| `audio speak` | 120 seconds |
| `audio transcribe` | 120 seconds |

Use `--timeout <seconds>` to override the default for `text`, `image`, `video`, `audio speak`, `audio transcribe`, or `decide`. The value must be a positive integer. For example, `ai image --timeout 600 "a detailed sprite atlas"` allows the request to run for up to 10 minutes.

### Exit Codes

| Code | Meaning |
|---|---|
| `0` | Success |
| `1` | Invalid input or request failure; all generations failed |
| `2` | Partial generation failure (some succeeded, some failed) |

### Setup checks and model preferences

```bash
ai gateways                         # gateway choices and override syntax
ai providers                        # configured hosts and supported commands
ai doctor                           # credentials/config + catalogs; no inference
ai doctor --probe                    # test default text model; may incur cost
ai doctor --probe -m google/gemini-3.8-flash
ai providers google/gemini-2.5-flash-lite   # alternative hosts / spelling suggestions
```

The default text model is `google/gemini-3.8-flash`. `--best` and `--cheapest` select saved choices. `--free` checks current OpenRouter zero-price text offers and exact Google free-tier model IDs. Your Google project’s [billing tier](https://ai.google.dev/gemini-api/docs/billing) still applies. `--best --free` checks the saved free list against the catalog.

```sh
ai models --best
ai models --cheapest
ai text --free "hello"
ai text --best --free "hello"
ai text --cheapest "hello"            # OpenRouter GPT-5.6 Luna
ai video --best "a boat on a lake"   # Fal H3 Max
```

To override one preference without editing the checkout, set `AI_CLI_MODEL_PREFERENCES` to a JSON path containing only the changes, such as `{"defaults":{"live":"openai/gpt-realtime-2.1"}}`. The `preferred` array replaces the full alias list. Explicit model or selection flags take precedence over normal defaults.

### Low-cost image generation

```sh
ai image --cheapest "a small sailboat"                 # Sana through Cloudflare/Fal
ai image --cheapest --size 512x512 "a small sailboat"  # small draft
ai models --cheapest --type image
ai models --free --type image
```

The saved image choice is Sana through Fal, [listed at $0.001 per megapixel](https://fal.ai/models/fal-ai/sana), checked 2026-09-06. A 512×512 image was generated successfully with the installed CLI. Size support and billing units vary by model: do not assume a 512×512 image costs one quarter of a 1024×1024 image. For example, [Fal Flux Schnell rounds up to a whole megapixel](https://fal.ai/docs/model-api-reference/image-generation-api/flux-schnell). Plain `ai image` retains its Flux Schnell default; `--cheapest` chooses Sana explicitly.

When no free image offer qualifies, `ai image --free` stops before spending. Workers AI is disabled. See the [allowance and spending checks](https://github.com/patricksrail/ai-cli/blob/main/LEARNINGS.md#workers-ai-and-spend-limits).

### Patrick's Mac launcher

The installed `~/.local/bin/ai` points to this checkout's `scripts/mac-ai.mjs`. It automatically loads only Cloudflare auth assignments from `~/Code/specialagent/.env.local`, preserves existing environment overrides, and runs the built CLI. No per-command `source`, provider keys, or working-directory setup is needed. This local launcher is separate from the portable npm CLI. The launcher rebuilds when the checkout changes. To restore the local link from the repository root:

```sh
bun run --cwd packages/ai-cli build
ln -sfn "$PWD/scripts/mac-ai.mjs" "$HOME/.local/bin/ai"
node --test scripts/mac-ai.test.mjs
```

Run `git pull --ff-only origin main` in a clean checkout to update from the fork. The launcher never fetches Git. `ai --version` reports the package version. Compare `git rev-parse --short HEAD` across Macs for fork changes.

The optional `bun run smoke:live` spends provider credits on two short text calls and a 512×512 Sana image. It disables search and fallback and checks the saved outputs.

## MCP

`ai mcp` exposes tools over stdio to an MCP client. `ai mcp --profile all` includes video and audio. See [MCP setup](https://github.com/patricksrail/ai-cli/blob/main/apps/web/content/docs/mcp.mdx).

## Preferred aliases and failure recovery

```sh
ai models --preferred --json
ai models --preferred --type text
ai text -m gpt-5.6-sol "hello"                        # OpenRouter by default
ai text --provider openai -m gpt-5.6-sol "hello"      # OpenAI account via Cloudflare
ai text -m gemini-3.8-flash --fallbacks gpt-5.6-sol "hello"
ai text -m gemini-3.8-flash --no-fallback "hello"
```

The CLI owns its preferred list, aliases and fallback order in [model-preferences.json](https://github.com/patricksrail/ai-cli/blob/main/packages/ai-cli/src/fork/model-preferences.json). It has no bricks dependency. `gpt-5.6-sol` expands to `openrouter/openai/gpt-5.6-sol`; the explicit OpenAI override expands to `openai/gpt-5.6-sol`. Fully qualified routes still work. With `--provider`, non-alias model arguments retain the provider’s native namespace. `models --preferred` is an offline editorial list and supports type/provider/search filters; it does not claim account access or replace the full catalog. Its JSON includes `alias`, `route`, `provider`, native `modelId`, `ckId` and supported provider overrides, so CK can consume the same choices.

Default text recovery tries Google Gemini 3.8 Flash, then that model on OpenRouter, then OpenRouter GPT-5.6 Luna. Other models use their own saved fallback list; an empty list means one attempt. Explicit `--fallbacks` replaces the list and duplicate routes run only once. Each attempt uses the command timeout. Cloudflare fallback execution disables SDK retries; Vercel keeps the upstream SDK retry defaults. Quota/credit (402/429), availability (404/500/502/503/504), network and timeout errors can recover for text. Authentication, invalid requests and cancellation stop. Normal recovery may incur provider charges; `--free` checks every recovery candidate and excludes unverified/paid routes. `--provider` filters saved fallbacks to that host and rejects conflicting explicit fallbacks.

For a single media output, the CLI can try another model after a confirmed HTTP 402 or 429 submission rejection or a Fal balance lock (`403 TOP_UP`). A failed poll, ambiguous timeout or server error does not prove that the original job was rejected, so it stops. Fallback models must accept the supplied media options. `--no-fallback` disables all saved route recovery.

The saved Sana and Flux Schnell routes both use Fal. If the [Fal account balance](https://fal.ai/dashboard/billing) is exhausted, both will fail. To try [Flux Schnell on Replicate](https://replicate.com/black-forest-labs/flux-schnell) after Fal rejects a submission, pass a one-time fallback. This can spend Replicate credit.

```bash
ai image --cheapest --fallbacks replicate/black-forest-labs/flux-schnell --json -o ./drafts/ "A small red sailboat on a blue lake"
```

Progress and failures go to stderr. JSON reports `requested_model`, the successful `model` (null on failure), and ordered `attempts`; failures include the provider error and exit nonzero. Every attempt retains its full provider route. `ai providers <route>` finds catalog alternatives; those are suggestions, not verified inference. See the [project call matrix](https://github.com/patricksrail/bricks/blob/main/ai/MATRIX.md) and the evolving bricks recipes for curl, AI SDK, Python, structured output and streaming. Bricks is separate and may lag; this CLI is the reference for current behavior.

## Web search

Hosted search defaults off. Use `--web-search` for [Google grounding](https://ai.google.dev/gemini-api/docs/google-search), [OpenAI Responses](https://developers.openai.com/api/docs/guides/tools-web-search), [Anthropic web search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) or [OpenRouter’s server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search). Each attempt uses its own provider’s tool. Search can cost extra. `--free` disables it. The model may skip the tool, so check the returned sources.

```sh
ai text -m gemini-2.5-flash-lite --web-search --no-fallback "Search today’s news and cite sources"
```

Image search is model-specific. The [search settings](https://github.com/patricksrail/ai-cli/blob/main/packages/ai-cli/src/fork/web-search.ts) cover selected Gemini and Nano Banana models. Passing the setting does not establish that an image used search. See the [test notes](https://github.com/patricksrail/ai-cli/blob/main/docs/providers.md#free-models-and-search).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
