---
date_created: 2026-12-29
date_updated: 2026-12-29
summary: Run and troubleshoot the experimental OpenAI Realtime terminal command through Cloudflare.
related:
  - ../packages/ai-cli/src/fork/live/command.ts
  - ../packages/ai-cli/src/fork/live/session.ts
  - ../packages/ai-cli/src/fork/live/live.test.ts
---

# Live voice

`ai live` starts a two-way voice session with `openai/gpt-realtime-2.1-mini`. Use headphones. OpenAI bills for the session. To check your audio devices first, run `ai live --check` and speak for two seconds. The command plays the recording back locally, without a model request or a file.

| Command | When the model replies |
| --- | --- |
| `ai live` | When you pause (`server-vad`). |
| `ai live --turn-detection semantic-vad` | When the model judges the thought complete. |
| `ai live --turn-detection disabled` | Press Enter to speak and Enter again to send. |

Wait for the listening prompt. Speak over the reply to interrupt it, or press Enter in manual mode. The CLI stops playback and estimates the part heard from completed audio writes, allowing for the device buffer. Hardware latency can vary. Ctrl+C ends the session. After a disconnect, start a new session. There is no automatic reconnect, replay or fallback.

## One turn without devices

```sh
ai live --pcm --turn-detection disabled < question.pcm > answer.pcm
```

Use at least 100 ms of raw 24 kHz mono signed 16-bit little-endian PCM in both directions. The CLI reads to EOF. A WAV header is not audio data. Status and the model’s transcript go to stderr. The command limits setup or a single piped reply to 30 seconds. A running interactive conversation has no CLI time limit.

## Troubleshooting

- **No playback.** Check your default input and output, terminal microphone permission and native packages. Run `bun install --frozen-lockfile` in the checkout, then `ai live --check`. Only interactive sessions load [mic](https://www.npmjs.com/package/@audio/mic) and [speaker](https://www.npmjs.com/package/@audio/speaker).
- **Authentication failed.** Check `ai doctor --provider openai` and the gateway’s stored OpenAI key. The CLI requests that Cloudflare omit payloads from logs. Gateway metadata and provider retention policies still apply.
- **Connection closed with 1011.** The [Cloudflare socket](https://developers.cloudflare.com/ai-gateway/usage/websockets-api/realtime-api/) can open before the provider is ready. Wait for the [AI SDK](https://ai-sdk.dev/docs/reference/ai-sdk-core/connect-realtime) session-created event before sending turn settings.

## What worked on 2026-12-29

On macOS with Node 26.5 and AI SDK 7.1.22, a synthetic spoken request returned audio through Cloudflare on Realtime 2.1 mini in both automatic modes and on `openai/gpt-realtime-2.1` in manual mode. Loopback tests covered interruption and shutdown with simulated devices. Physical microphone and speaker behavior still needs a human check.

The stored Google key worked for catalog requests, but the Gemini Live handshake failed on this gateway. [OpenRouter Realtime](https://openrouter.ai/docs/guides/overview/multimodal/realtime) also failed at the gateway. GPT Live uses a different protocol. The CLI rejects these routes before streaming. Recheck [supported connections](https://developers.cloudflare.com/ai-gateway/usage/websockets-api/realtime-api/) before expanding support.
