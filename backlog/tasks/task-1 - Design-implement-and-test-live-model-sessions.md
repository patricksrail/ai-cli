---
id: TASK-1
title: 'Design, implement, and test live model sessions'
status: In Progress
assignee: []
created_date: '2026-08-31 05:04'
updated_date: '2026-12-29 08:47'
labels:
  - needs-patrick
dependencies: []
references:
  - >-
    https://developers.cloudflare.com/ai-gateway/usage/websockets-api/realtime-api/
  - 'https://developers.openai.com/api/docs/guides/realtime-conversations/'
  - 'https://ai.google.dev/gemini-api/docs/live-api'
  - 'https://openrouter.ai/docs/guides/overview/multimodal/realtime'
  - >-
    https://github.com/patricksrail/ai-cli/tree/2ca77f98303c18bae4f2292528fd43f70713469e/research
  - 'https://chatgpt.com/c/6a950b86-8164-83e9-89c0-b18cfa75525e'
  - 'https://chatgpt.com/c/6a9ec974-f74c-83e9-b45d-de71e326e5b6'
documentation:
  - docs/live.md
  - docs/upstream-sync.md
  - packages/ai-cli/README.md
priority: medium
type: feature
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add an upstream-friendly live/realtime capability to ai-cli for full-duplex provider-native sessions through the default Cloudflare AI Gateway backend. Cover OpenAI Realtime and Google Gemini Live, establish the supported role of OpenRouter from current official capabilities, and decide whether installation packaging or a runtime preflight is needed. Keep provider credentials in Cloudflare BYOK and isolate fork-specific integration so upstream updates remain easy to merge.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The design documents the user-facing session workflow, model/provider selection, terminal audio behavior, cancellation, interruption handling, error recovery, and unsupported combinations. Selection follows the current gateway/provider vocabulary without finite-session defaults or automatic recovery; playback accounting distinguishes submitted audio from rendered audio.
- [ ] #2 OpenAI Realtime and Google Gemini Live sessions route through Cloudflare AI Gateway using stored provider keys; ai-cli does not read, persist, or forward local provider credentials in Cloudflare mode.
- [x] #3 OpenRouter support is implemented only for realtime capabilities documented by OpenRouter; unsupported full-duplex model routes fail before spending credits with an actionable explanation.
- [x] #4 A normal ai-cli install contains every required runtime client and media dependency, or the command performs a fast preflight that names the missing system capability and exact remedy; users do not discover missing clients after a paid session starts. Headless mode is exercised from the installed built artifact without system audio tools; `--check` performs no network request and does not claim remote authentication.
- [x] #5 Deterministic tests cover provider routing, WebSocket authentication, event translation, audio framing, interruption, cancellation, timeouts, disconnects, and provider error bodies without network access or paid inference. Network-free fixture coverage is supplemented by separately labelled loopback transport tests and subprocess normal-exit tests; fixture errors alone do not prove real rejected-upgrade diagnostics.
- [ ] #6 Opt-in Cloudflare smoke tests prove one OpenAI Realtime session and one Gemini Live session with bounded time and spend, explicit skip behavior, and documented evidence capture. A typed-output smoke is not full-duplex acceptance: audio input and supported-OS interruption require their own evidence. Model-appropriate bounds, terminal outcomes, and cleanup are recorded; account settings are never changed automatically.
- [x] #7 README, website command/model/troubleshooting docs, CHANGELOG, HANDOFF, and LEARNINGS explain live support, installation/preflight behavior, provider limitations, and the tested Cloudflare path.
- [x] #8 Fork-specific code is concentrated behind narrow interfaces and the upstream-sync documentation identifies the intended merge-conflict boundary. The intended boundary is `src/fork/live/`, the central provider registry, and a small entry-point registration hook; existing finite factories, CLI-owned preferences, and recovery policy are not refactored for this feature.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the AI SDK session and provider adapters. Start with OpenAI Realtime on Cloudflare, explicit turns and provider voice activity detection. Check audio locally before connecting. Keep device tests separate from synthetic traffic. Only advertise another provider once it works with a stored gateway key.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29. The built CLI returned spoken audio over Cloudflare on OpenAI Realtime 2.1 mini in both automatic modes and 2.1 in manual mode. Local WebSocket tests exercise real upgrades, audio, interruption, timeout, errors and shutdown with synthetic devices. No physical microphone or speakers were used. Gemini Live and OpenRouter Realtime handshakes failed through the gateway. Keep this task open for Gemini BYOK, repeatable provider smoke tests and a physical interruption check. See docs/live.md.
<!-- SECTION:NOTES:END -->
