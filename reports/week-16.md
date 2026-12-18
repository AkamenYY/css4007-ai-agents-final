# Semester Week 16 Progress Report

## Completed Work

Built the **tool-using agent** (`src/agent.mjs`), the core C-level requirement:

- **Tool definitions.** `get_video_stats` and `check_title` are described with JSON Schema (`TOOL_DEFINITIONS`) and sent to the OpenAI model on every request.
- **The LLM chooses.** The model decides whether a tool is needed and which one, with which arguments. My code has no keyword routing.
- **Argument validation before execution.** `validateArgs` checks required fields, types, allowed values (`sort_by` ∈ views/likes/date), ranges (`limit` 1–10) and rejects unknown fields. Invalid arguments mean the tool is **not run**.
- **Error handling.** Unknown tools (for example `delete_channel`), arguments that are not valid JSON, and exceptions inside a tool are all turned into an `{error: ...}` result. The agent does not crash, and the model explains the problem to the user instead of inventing data.
- **Results go back to the model** as `role: "tool"` messages with the matching `tool_call_id`, and the model writes the final answer from them.
- **Stopping condition.** At most 3 rounds of tool calls. If the model keeps asking for tools, the agent stops with a clear message.
- **Tool log.** Every call is appended to `logs/tool-calls.jsonl` (time, tool, arguments, ok/error, duration). API keys are never logged, and the log folder is git-ignored.
- **CLI.** The default command now runs the agent and prints which tools were used, which serves as evidence of tool selection.
- **8 agent tests** (`tests/agent.test.mjs`) with a scripted fake model. The suite has **31 tests, all passing**.
- Checked the whole chain (real adapter → fake OpenAI server → agent): the tool-call message and tool result are in the correct OpenAI format.

## Important Commits

- Commit hash: `588b5aa`
- Description: Agent with LLM tool selection, argument validation and tool logs
- Link: https://github.com/AkamenYY/css4007-ai-agents-final/commit/588b5aa

## Current Functionality

```text
npm start -- "Which 3 of my videos have the most views?"
[tool] get_video_stats({"sort_by":"views","limit":3}) → ok
<answer based on the real data>

npm start -- "Is this title ok: FREE ROBUX GIVEAWAY"
[tool] check_title({"title":"FREE ROBUX GIVEAWAY"}) → ok
<explains the 3 problems>

npm start -- "What is CTR?"
<direct answer, no tool>
```

Also: `titles`, `stats` and `check` commands.

## Problems Encountered

- OpenAI requires the assistant's tool-call message to be sent back **before** the tool results, with matching ids. Otherwise the next request is rejected.
- If a tool throws an exception, the whole program would crash.
- A model could keep calling tools forever.
- Tests must not depend on what a real model decides.

## Solutions

- After a tool call, the agent appends the assistant message (with `tool_calls`), then one `tool` message per call with the same `tool_call_id`.
- `executeToolCall` never throws: validation errors and exceptions become `{error}` results that the model can read and explain.
- A round counter stops the loop after 3 tool rounds.
- A scripted fake model returns fixed replies, so each test controls exactly which tool is "chosen".

## What I Learned

- The full function-calling loop: tool schema → model returns name and arguments as a JSON string → validate → execute → send the result back → model answers.
- Why validation must be in code: the model can send wrong types, values outside the allowed range or even tools that do not exist, and the prompt cannot prevent that.
- Turning errors into data the model can read, instead of exceptions, keeps the agent stable and the answers honest.
- Designing stopping conditions for loops that depend on an LLM.

## Next Week

- Run the agent with the real OpenAI model on 10 questions (tool and no-tool, bad input, missing data) and record the results.
- Fix any problems found, write the final report, and prepare the demonstration and defense.
