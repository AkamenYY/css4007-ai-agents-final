# Final Report

## Fork URL and Final Commit Hash

- Fork: https://github.com/AkamenYY/css4007-ai-agents-final
- Final commit hash: recorded in `reports/week-17.md` and submitted with the final submission (a commit cannot contain its own hash).
- Last functional code change: `645fb79` (fix found in live evaluation).

## Demonstrated Level and Functionality

**Level C — tool-using agent.**

ShortsPilot is a command-line agent for a Roblox YouTube Shorts creator. It answers questions about the creator's videos and checks video titles for spam patterns. The OpenAI model decides by itself whether a tool is needed and which one.

| Feature | How to see it |
|---|---|
| Model chooses `get_video_stats` | `npm start -- "Which 3 of my videos have the most views?"` |
| Model chooses `check_title` | `npm start -- "Is this title ok: FREE ROBUX GIVEAWAY #roblox #fyp #shorts #viral"` |
| No tool for general questions | `npm start -- "What is CTR on YouTube?"` |
| Structured JSON output with validation | `npm start -- titles "boss can't find his egg"` |
| Functions without the LLM | `npm start -- stats views 3`, `npm start -- check "..."` |
| Real channel data (optional) | `node scripts/sync-youtube.mjs`, then ask the agent as usual |

C-level requirements checklist:

| # | Requirement | Where |
|---|---|---|
| 1 | D-level foundations: real LLM, prompts, structured output, output validation, API failure handling, ≥5 tests, documentation | `model-client.mjs`, `titles.mjs`, README, 33 tests |
| 2 | ≥2 meaningful tools | `get_video_stats`, `check_title` (`src/tools.mjs`) |
| 3 | Tools registered with the LLM | `TOOL_DEFINITIONS` (JSON Schema) in `src/agent.mjs`, sent on every request |
| 4 | The LLM decides which tool to call | no keyword routing in code; live evidence below |
| 5 | Real tool execution | `executeToolCall` runs the real functions on `data/videos.json` |
| 6 | Tool results returned to the LLM | `role: "tool"` messages with matching `tool_call_id` |
| 7 | Answer based on tool results | live run: numbers match `videos.json` exactly |
| 8 | Requests without tools | "What is CTR?" answered with no tool call |
| 9 | Tool arguments validated | `validateArgs`: types, allowed values, ranges, unknown fields |
| 10 | Failed tools and missing data handled | unknown tool, broken JSON, exceptions → `{error}` back to the model; empty data returns a note |
| 11 | ≥8 test cases | 33 tests (adapter, tools, JSON output, agent, YouTube sync) |
| 12 | Tool execution logs | `logs/tool-calls.jsonl` (time, tool, args, ok/error, duration) |

## Setup and Execution

Requirements: Node.js 22+ and an OpenAI API key with balance. No npm packages are needed.

```bash
git clone https://github.com/AkamenYY/css4007-ai-agents-final.git
cd css4007-ai-agents-final
cp .env.example .env          # Windows: copy .env.example .env
# put into .env:
#   LLM_API_KEY=sk-...
#   LLM_MODEL=gpt-4.1-mini
npm start -- "Which 3 of my videos have the most views?"
npm test                      # 33 tests, no API key needed
# optional real data: add YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID to .env, then
node scripts/sync-youtube.mjs
```

## Architecture and Decisions

```text
User question (CLI)
      │
      ▼
  runAgent ──── messages + 2 tool definitions ────▶ OpenAI model (model-client.mjs)
      ▲                                                  │
      │                                text answer  or  tool call(s)
      │                                                  ▼
      │                                  validateArgs (bad args / unknown tool → error, tool NOT run)
      │                                                  │
      │                             get_video_stats      │      check_title
      │                           (data/videos.json)     │    (4 rules in code)
      │                                                  ▼
      └──────── tool result (role "tool") ◀──── logToolCall → logs/tool-calls.jsonl
      │
      ▼
Final answer  (stop: model answers without tools, or after 3 tool rounds)
```

| File | Responsibility |
|---|---|
| `src/model-client.mjs` | OpenAI adapter → `{text, toolCalls}`; timeout 30 s; retries 429/5xx/timeouts/network up to 2 times with backoff; no retry on 400/401; the key never appears in errors |
| `src/agent.mjs` | Tool definitions, `validateArgs`, `executeToolCall`, `logToolCall`, `runAgent` loop |
| `src/tools.mjs` | `loadVideos` (field validation), `getVideoStats`, `checkTitle` |
| `src/titles.mjs` | Structured output: `{"titles": [3]}` → `parseTitles` validation → rule check of each title |
| `src/cli.mjs` | Commands; prints `[tool]` lines as evidence of tool selection |
| `src/assistant.mjs` | Week 11 first request (no tools); kept for its tests |
| `scripts/sync-youtube.mjs` | Optional: real public stats of my channel from the YouTube Data API → `data/videos.json` |

Key decisions:

1. **Validation in code, not only in the prompt.** The JSON Schema tells the model what is allowed, but `validateArgs` still rejects bad arguments before any tool runs, because a model can ignore the schema.
2. **Errors as data.** `executeToolCall` never throws: invalid arguments, unknown tools (for example `delete_channel`), broken JSON and tool exceptions become `{error: "..."}`. The model reads the error and explains it instead of the program crashing.
3. **Bounded loop.** At most 3 rounds of tool calls, so a model that keeps calling tools cannot loop forever.
4. **Deterministic tools.** Statistics and title rules are plain code, so they are exact and testable. Only the wording of the answer comes from the model.
5. **JSON file as the single data source.** The tools always read `data/videos.json`. The repository contains synthetic demo data, so it runs anywhere and no private data is committed. The optional `scripts/sync-youtube.mjs` fills the same file with my channel's real public stats (YouTube Data API key, no OAuth), so the agent code did not change when real data was added.
6. **Model in `.env`.** When OpenAI shut down `gpt-5-mini` on 11 December 2026, switching to `gpt-4.1-mini` needed no code change.
7. **No dependencies.** Built-in `fetch`, `node:test` and `process.loadEnvFile` only.

## Evaluation Results and Limitations

Full details: [evaluation.md](evaluation.md).

- **Automated tests:** `npm test` gives 33 / 33 pass. They use a fake `fetch` or a scripted fake model, so they are free and repeatable. They cover: adapter parsing, retries, no key leak, data loading, sorting and limits, title rules, JSON output validation, tool selection → execution → result returned, no-tool answers, invalid arguments, unknown tool and broken JSON, failing tool, round limit.
- **Live evaluation** with `gpt-4.1-mini`, 10 requests (tool and no-tool, bad arguments, unsupported request, Russian, attempt to make it invent data): first run 8 pass, 2 partial, 0 fail; **10 / 10 after the fix**.
- **Failure found and fixed:** the agent offered data it does not have ("more" videos, "check your real subscriber count"). Fix: `get_video_stats` returns `total_videos`, and the prompt lists exactly which data exists.

Limitations:
- Only 4 fields per video. Real data covers the newest 50 videos and public stats only (no revenue or subscribers, which would need OAuth); it is refreshed by running the sync script, not live.
- `check_title` has 4 rules and does not cover the whole YouTube spam policy.
- Answer wording depends on the model; data and rule checks are deterministic.
- Command-line interface only.
- `gpt-4.1-mini` is reported to be retired in January 2027; changing `LLM_MODEL` in `.env` is enough.

## Tool Selection Evidence (C/A)

Tool definitions sent to the model (`TOOL_DEFINITIONS` in `src/agent.mjs`):

```json
[
  {"name": "get_video_stats",
   "description": "Get the creator's top videos sorted by views, likes or date (newest first).",
   "parameters": {"type": "object",
     "properties": {"sort_by": {"type": "string", "enum": ["views", "likes", "date"]},
                    "limit": {"type": "integer", "minimum": 1, "maximum": 10}},
     "required": ["sort_by", "limit"], "additionalProperties": false}},
  {"name": "check_title",
   "description": "Check a YouTube Shorts title for spam rules: length, scam phrases, too many hashtags, all caps.",
   "parameters": {"type": "object",
     "properties": {"title": {"type": "string"}},
     "required": ["title"], "additionalProperties": false}}
]
```

Real runs with `gpt-4.1-mini` on 19 December 2026. The `[tool]` lines come from the agent's tool log, so they show what the model chose:

```text
> npm start -- "Which video has the most likes?"
[tool] get_video_stats({"sort_by":"likes","limit":1}) → ok
The video with the most likes is "Penguin steals the golden egg" with 12,500 likes.

> npm start -- "What is my newest video?"
[tool] get_video_stats({"sort_by":"date","limit":1}) → ok
Your newest video is titled "Boss eggs: hardest hiding spot ever," published on 2026-11-07.

> npm start -- "Is this title ok: FREE ROBUX GIVEAWAY #roblox #fyp #shorts #viral"
[tool] check_title({"title":"FREE ROBUX GIVEAWAY #roblox #fyp #shorts #viral"}) → ok
The title is not OK. It has spam/clickbait phrases "free robux" and "giveaway," uses too many
hashtags (4, max is 3), and is written in all caps. Consider revising it.

> npm start -- "What is CTR on YouTube?"
CTR (Click-Through Rate) on YouTube is the percentage of people who click on your video after
seeing its thumbnail and title. ...

> npm start -- "Какое у меня самое популярное видео?"
[tool] get_video_stats({"sort_by":"views","limit":1}) → ok
Ваше самое популярное видео - "Penguin steals the golden egg" с 231000 просмотров.
```

The same kind of question gets different arguments (`views` / `likes` / `date`), and a general question gets no tool. The routing is done by the model, not by keyword matching in my code.

## State, Multi-step Trace, and Guardrails (A)

Not applicable — level C. The C-level safety behaviour is covered by tests: argument validation before execution, refusal of unknown tools, tool errors returned to the model, and the 3-round limit.

## Research Paper and Presentation (A)

Not applicable — level C.

## AI Assistance Disclosure

I used **Claude (Anthropic)** throughout the project:
- to read the course requirements and choose and simplify the topic;
- to draft the proposal and the weekly reports;
- to generate the code (OpenAI adapter, tools, agent loop, CLI) and the tests;
- to analyse the live evaluation and fix the problem it found.

Commits made with its help show "AkamenYY and claude" on GitHub. I ran the application myself with my own OpenAI key, ran the live evaluation, and reviewed the code. I am responsible for understanding and explaining every part of it.
