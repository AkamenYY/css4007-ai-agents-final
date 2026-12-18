# Semester Week 13 Progress Report

## Completed Work

The only work in this window was on 23 November: I finished the **Week 12 deliverables** (video data, `get_video_stats`, `check_title`, JSON title output and 6 tests). That work is described in `reports/week-12.md`.

The planned Week 13 work, registering the functions as LLM tools, was **not done this week**. It was done later, in Week 16.

## Important Commits

- Commit hash: `055894d`
- Description: Week 12: video data, get_video_stats, check_title, JSON titles (committed 23 Nov, inside this window)
- Link: https://github.com/AkamenYY/css4007-ai-agents-final/commit/055894d

## Current Functionality

The same as at the end of Week 12: the assistant answers questions through OpenAI, generates 3 validated titles, and the `stats` and `check` commands work without the LLM. The model cannot call tools yet.

## Problems Encountered

I was already behind schedule, so this week was spent catching up on Week 12 instead of starting tool integration.

## Solutions

I kept the original plan and moved tool integration to the following weeks. The reports record the real dates.

## What I Learned

Writing functions that take their data as a parameter (see the Week 12 report) made them ready to be wrapped as tools later without changes.

## Next Week

Register `get_video_stats` and `check_title` as OpenAI tools and build the agent loop.
