---
id: TASK-8
title: Enable provider web search by default
status: Done
assignee:
  - '@codex'
created_date: '2026-09-21 07:56'
updated_date: '2026-12-29 07:24'
labels: []
dependencies: []
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Patrick requested default web search in ai-cli and the separate bricks recipes, with live news validation for every active provider. Keep the projects independent.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Text generation uses provider-native search by default with an explicit opt-out
- [x] #2 Supported media models receive their documented search flag without adding flags to unsupported models
- [x] #3 Deterministic tests and live current-news probes cover both integrations and record failures honestly
- [x] #4 Relevant docs explain defaults, sources, limitations and provider-specific settings
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Centralize SDK tools and media flags in one readable module per standalone repo; wire calls and examples; test actual HTTP serialization, fallback routing and opt-out; run live probes against independently researched news; document results.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The initial implementation enabled search. Patrick subsequently chose opt-in after Google quota errors. The dated tests and links are in docs/providers.md. Both repos passed citation checks on Gemini 2.5 Flash Lite and GPT-5.6 Sol. Image controls passed but did not prove grounding.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enabled provider-native search defaults with opt-outs and source preservation in ai-cli and separate bricks examples. Verified live text on all three active text hosts, actual media option serialization and image controls; explicitly recorded failed media news grounding. Model preferences and gateway settings are unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
