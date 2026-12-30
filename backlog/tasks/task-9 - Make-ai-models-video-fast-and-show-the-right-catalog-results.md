---
id: TASK-9
title: Make ai models video fast and show the right catalog results
status: To Do
assignee: []
created_date: '2026-12-28 22:16'
labels:
  - auto
dependencies: []
references:
  - packages/ai-cli/src/fork/models-command.ts
  - packages/ai-cli/src/fork/catalog.ts
  - 'https://fal.ai/docs/platform-apis/v1/models'
type: bug
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On c66fd90, `ai models video` interpreted video as a model suffix, printed a Replicate pagination note and failed with 20 unrelated Fal IDs. Patrick saw about 15 seconds. A timed reproduction on 2026-12-28 took 9.37 seconds, including 16 sequential Fal pages in 8.63 seconds. Patrick also reported missing Gemini models. The separate live `--provider google --json` and `--provider openrouter --json` listings included 61 and 58 IDs containing gemini, respectively. Both included Gemini 3.8 Flash and 2.5 Flash-Lite. Check which entries disappear in combined and filtered output. Keep the fix small.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A bare type such as `ai models video` lists the relevant models. Full model IDs and saved aliases still open details.
- [ ] #2 Show before and after timing and request counts for the built CLI. Basic browsing avoids an exhaustive scan and unnecessary warnings. Explicit full listings and JSON still work.
- [ ] #3 Compare Gemini visibility against provider results, distinguish video generation from video input, and make any truncation or real omissions clear. Do not label a configured provider as working without testing inference.
- [ ] #4 Cover the regression without adding dependencies or a second filtering path.
<!-- AC:END -->
