# Semester Week 17 Progress Report

## Completed Work

Final submission and defense preparation (21 December 2026):

- Final check of the repository: `npm test` gives **31 / 31 pass**, and `npm run validate` reports all reports complete.
- Confirmed the final documentation: README (setup, how the agent works, test results, AI statement), [final report](final-report.md) with the C-level requirement checklist and tool selection evidence, and [evaluation report](evaluation.md) with the live results (10 / 10 after the fix).
- Prepared the demonstration (4 commands: `get_video_stats`, `check_title`, no-tool answer, out-of-range limit) and the architecture explanation for the defense.
- Prepared answers for the defense questions: tool selection, API failure handling, why arguments are validated in code, stopping conditions, what the agent stores, and the hardest problems.

## Important Commits

- Commit hash: the commit that adds this report is the **final commit**. Its hash is submitted together with the fork link (a commit cannot contain its own hash).
- Description: Add Week 17 report — final submission
- Link: https://github.com/AkamenYY/css4007-ai-agents-final/commits/main

Last functional code change: `645fb79` (fix found in live evaluation). Final report: `33822eb`.

## Current Functionality

The project is complete at level C:

- The model chooses between `get_video_stats` and `check_title`, or answers without a tool.
- Arguments are validated before execution. Unknown tools, broken JSON and tool exceptions are returned to the model as errors.
- At most 3 tool rounds, and every tool call is logged in `logs/tool-calls.jsonl`.
- Structured JSON title generation with validation, plus `stats` and `check` commands without the LLM.
- 31 automated tests; live evaluation with `gpt-4.1-mini`: 10 / 10.

## Problems Encountered

- The final window is only two days, and the defense is on the morning of 21 December, so there was no time for new features.
- The project has to run live on my laptop during the defense, which depends on the internet and on the OpenAI key having balance.

## Solutions

- All features were finished and evaluated in Week 16; Week 17 is only final checks and defense preparation, with no risky last-minute changes.
- Before the defense I run `npm start -- "Which 3 of my videos have the most views?"` to confirm that the key, the balance and the model work. `npm test` and the `stats` / `check` commands also work offline as a fallback.

## What I Learned

- How to explain an agent's architecture briefly: the model *chooses*, my code *validates and executes*, errors are returned as data, and the loop has clear stopping conditions.
- The importance of continuous development: missing weeks 10, 12, 14 and 15 lowered my consistency coefficient, and that cannot be fixed at the end.
- Keeping configuration (the model name) out of the code saved the project when OpenAI retired `gpt-5-mini` right before the deadline.

## Next Week

Not applicable: this is the final week. Possible future improvements: read real YouTube Studio CSV exports, add more title rules, and add a tool that suggests titles based on the best-performing videos.
