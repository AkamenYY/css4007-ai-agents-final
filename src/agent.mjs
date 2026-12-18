// ShortsPilot agent: the LLM chooses a tool, my code validates and runs it,
// the result goes back to the LLM, and the LLM writes the final answer.
//   User request → LLM → tool selection → argument validation → tool execution → LLM → answer
import fs from 'node:fs';
import path from 'node:path';
import {complete} from './model-client.mjs';
import {getVideoStats, checkTitle, SORT_FIELDS, MAX_LIMIT} from './tools.mjs';

export const MAX_TOOL_ROUNDS = 3; // stop after 3 rounds of tool calls
export const DEFAULT_LOG_FILE = 'logs/tool-calls.jsonl';

export const AGENT_PROMPT = `You are ShortsPilot, an assistant for a Roblox YouTube Shorts creator.
You have tools:
- get_video_stats: the creator's real video data (views, likes, dates). Use it for ANY question about their videos.
- check_title: checks a video title for spam / clickbait rules. Use it when asked whether a title is OK.
Rules:
- Never invent numbers. Statistics must come only from get_video_stats results.
- If a tool returns an error, explain it to the user; do not make up a result.
- General questions (what is CTR, video tips) need no tool: answer directly.
- Only offer things your tools can actually do. The data has only titles, dates, views and likes:
  there is NO subscriber, comment, CTR or revenue data, so never offer to look those up.
- get_video_stats returns total_videos; never offer "more videos" than that, and say so if the user asked for more.
- Keep answers short. Answer in the same language as the user.`;

// 1. Tool definitions (JSON Schema) that are sent to the model.
export const TOOL_DEFINITIONS = [
  {
    name: 'get_video_stats',
    description: "Get the creator's top videos sorted by views, likes or date (newest first).",
    parameters: {
      type: 'object',
      properties: {
        sort_by: {type: 'string', enum: SORT_FIELDS, description: 'Metric to sort by'},
        limit: {type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'How many videos to return'},
      },
      required: ['sort_by', 'limit'],
      additionalProperties: false,
    },
  },
  {
    name: 'check_title',
    description: 'Check a YouTube Shorts title for spam rules: length, scam phrases, too many hashtags, all caps.',
    parameters: {
      type: 'object',
      properties: {title: {type: 'string', description: 'The title to check'}},
      required: ['title'],
      additionalProperties: false,
    },
  },
];

// 2. Argument validation — runs BEFORE any tool. Returns a list of errors (empty = OK).
export function validateArgs(name, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return ['Arguments must be a JSON object'];
  const errors = [];

  if (name === 'get_video_stats') {
    if (!SORT_FIELDS.includes(args.sort_by)) errors.push(`sort_by must be one of: ${SORT_FIELDS.join(', ')}`);
    if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > MAX_LIMIT) {
      errors.push(`limit must be a whole number from 1 to ${MAX_LIMIT}`);
    }
    const extra = Object.keys(args).filter(k => !['sort_by', 'limit'].includes(k));
    if (extra.length) errors.push('Unknown arguments: ' + extra.join(', '));
  } else if (name === 'check_title') {
    if (typeof args.title !== 'string' || args.title.trim() === '') errors.push('title must be a non-empty string');
    else if (args.title.length > 500) errors.push('title is too long to check (max 500 characters)');
    const extra = Object.keys(args).filter(k => k !== 'title');
    if (extra.length) errors.push('Unknown arguments: ' + extra.join(', '));
  } else {
    errors.push(`Unknown tool: ${name}`);
  }
  return errors;
}

// 3. Write one tool call to the log file (one JSON object per line). No API keys here.
export function logToolCall(entry, logFile = DEFAULT_LOG_FILE) {
  try {
    fs.mkdirSync(path.dirname(logFile), {recursive: true});
    fs.appendFileSync(logFile, JSON.stringify({time: new Date().toISOString(), ...entry}) + '\n');
  } catch {
    // Logging must never crash the agent.
  }
}

// 4. Validate + run one tool call. Always returns an object (never throws),
//    so the model can read errors and explain them.
export function executeToolCall(call, tools, log) {
  const started = Date.now();
  let result;

  if (call.argumentsError) {
    result = {error: call.argumentsError};
  } else {
    const errors = Object.hasOwn(tools, call.name) ? validateArgs(call.name, call.arguments) : [`Unknown tool: ${call.name}`];
    if (errors.length) {
      result = {error: 'Invalid arguments: ' + errors.join('; ')};
    } else {
      try {
        result = tools[call.name](call.arguments);
      } catch (err) {
        result = {error: 'Tool failed: ' + err.message};
      }
    }
  }

  log({tool: call.name, args: call.arguments, ok: !result.error, error: result.error ?? null, ms: Date.now() - started});
  return result;
}

const DEFAULT_TOOLS = {
  get_video_stats: args => getVideoStats(args),
  check_title: args => checkTitle(args),
};

// 5. The agent loop.
export async function runAgent(question, options = {}) {
  const model = options.model ?? complete;
  const tools = options.tools ?? DEFAULT_TOOLS;
  const maxRounds = options.maxRounds ?? MAX_TOOL_ROUNDS;
  const logFile = options.logFile ?? DEFAULT_LOG_FILE;
  const toolLog = [];
  const log = entry => { toolLog.push(entry); logToolCall(entry, logFile); };

  if (typeof question !== 'string' || question.trim() === '') throw new Error('Please enter a question');
  if (question.length > 2000) throw new Error('Question is too long (max 2000 characters)');

  const messages = [
    {role: 'system', content: AGENT_PROMPT},
    {role: 'user', content: question.trim()},
  ];

  // Each round = one model call. The model may call tools at most `maxRounds` times;
  // the extra round gives it a chance to answer using the last tool results.
  for (let round = 0; round <= maxRounds; round++) {
    const reply = await model(messages, TOOL_DEFINITIONS);
    if (reply.toolCalls?.length && round === maxRounds) break; // still wants tools → stop

    // No tool call → this is the final answer.
    if (!reply.toolCalls?.length) {
      const answer = (reply.text ?? '').trim();
      if (!answer) throw new Error('The model returned an empty answer. Please try again.');
      return {answer, toolLog, rounds: round};
    }

    // The model asked for tools: remember its request, run each tool, send results back.
    messages.push({
      role: 'assistant',
      content: reply.text || null,
      tool_calls: reply.toolCalls.map(c => ({
        id: c.id, type: 'function',
        function: {name: c.name, arguments: JSON.stringify(c.arguments ?? {})},
      })),
    });
    for (const call of reply.toolCalls) {
      const result = executeToolCall(call, tools, log);
      messages.push({role: 'tool', tool_call_id: call.id, content: JSON.stringify(result)});
    }
  }

  // Stopping condition: the model kept asking for tools after the round limit.
  return {answer: `Stopped: more than ${maxRounds} rounds of tool calls. Please ask a simpler question.`, toolLog, rounds: maxRounds, stopped: true};
}
