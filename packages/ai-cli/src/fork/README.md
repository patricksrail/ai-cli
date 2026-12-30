---
date_created: 2026-09-06
date_updated: 2026-12-29
summary: Which files own fork behavior and where they connect to upstream ai-cli.
related:
  - ../../../../HANDOFF.md
  - ../../../../SPEC.md
---

# Fork source map

Keep routing policy here. The upstream command files parse input and hand explicit options to the SDK and job runner. This package builds on its own. [Bricks](https://github.com/patricksrail/bricks/tree/main/ai) contains separate examples that may lag the CLI.

| If you want to change…                | Edit                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Aliases, defaults or recovery order   | [model-preferences.json](model-preferences.json). [model-preferences.ts](model-preferences.ts) validates overrides and builds the offline feed. |
| Provider support and catalog metadata | [providers.ts](providers.ts), [catalog.ts](catalog.ts), [google-pricing.ts](google-pricing.ts)                                                  |
| CLI flags, defaults and price filters | [options.ts](options.ts), [defaults.ts](defaults.ts), [selection.ts](selection.ts)                                                              |
| Discovery and account checks          | [models-command.ts](models-command.ts), [diagnostics.ts](diagnostics.ts), [alternatives.ts](alternatives.ts)                                    |
| Hosted search                         | [web-search.ts](web-search.ts)                                                                                                                  |
| Eligible recovery routes and errors   | [generation.ts](generation.ts) chooses candidates. [fallback.ts](fallback.ts) classifies errors and tries each route once.                      |
| Terminal voice                        | [command](live/command.ts), [session](live/session.ts), [audio](live/audio.ts)                                                                  |

## Connections to upstream

- [program.ts](../program.ts) registers commands. [models.ts](../lib/models.ts) keeps Vercel discovery and defaults separate.
- [gateway.ts](../lib/gateway.ts) creates SDK providers, strips provider credentials and maps authenticated polling and download URLs. [fal-video.ts](../lib/fal-video.ts) handles publisher endpoints. [wan-video.ts](../lib/wan-video.ts) handles the Wan canvas.
- [jobs.ts](../lib/jobs.ts) and [media-jobs.ts](../lib/media-jobs.ts) report requested and actual routes. [video-jobs.ts](../lib/video-jobs.ts) saves the accepted operation for [video.ts](../commands/video.ts).

Tests live beside each implementation. The [generation tests](generation.test.ts) exercise the source CLI. The [voice tests](live/live.test.ts) run the built Node command against a local server.
