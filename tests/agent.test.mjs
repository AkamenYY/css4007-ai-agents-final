// Agent tests: a scripted fake model plays the LLM, so the tests are free and repeatable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runAgent, validateArgs, TOOL_DEFINITIONS} from '../src/agent.mjs';

const tmpLog = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-')), 'tool-calls.jsonl');

// Fake model: returns the scripted replies in order and remembers what it was sent.
function scriptedModel(replies) {
  const calls = [];
  const model = async (messages, tools) => {
    calls.push({messages: structuredClone(messages), tools});
    const next = replies[calls.length - 1];
    if (!next) throw new Error('Fake model has no more replies');
    return next;
  };
  return {model, calls};
}
const toolCall = (name, args, id = 'call_1') => ({text: '', toolCalls: [{id, name, arguments: args, argumentsError: null}]});
const text = t => ({text: t, toolCalls: []});

test('the model chooses get_video_stats, the tool runs, the result goes back, final answer', async () => {
  let ran = null;
  const tools = {get_video_stats: args => { ran = args; return {videos: [{title: 'Penguin egg', views: 231000}]}; }, check_title: () => ({})};
  const {model, calls} = scriptedModel([
    toolCall('get_video_stats', {sort_by: 'views', limit: 1}),
    text('Your best video is "Penguin egg" with 231,000 views.'),
  ]);
  const logFile = tmpLog();
  const result = await runAgent('Which video has the most views?', {model, tools, logFile});

  assert.deepEqual(ran, {sort_by: 'views', limit: 1});
  assert.match(result.answer, /231,000/);
  assert.deepEqual(calls[0].tools, TOOL_DEFINITIONS); // tools were offered to the model
  const toolMsg = calls[1].messages.find(m => m.role === 'tool');
  assert.equal(toolMsg.tool_call_id, 'call_1');
  assert.match(toolMsg.content, /Penguin egg/); // the real tool result was sent back
  const logged = fs.readFileSync(logFile, 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(logged[0].tool, 'get_video_stats');
  assert.equal(logged[0].ok, true);
});

test('the real check_title tool is used when the model asks for it', async () => {
  const {model, calls} = scriptedModel([
    toolCall('check_title', {title: 'FREE ROBUX GIVEAWAY'}),
    text('This title breaks the rules.'),
  ]);
  const result = await runAgent('Is "FREE ROBUX GIVEAWAY" ok?', {model, logFile: tmpLog()});
  assert.equal(result.toolLog[0].ok, true);
  const toolMsg = JSON.parse(calls[1].messages.find(m => m.role === 'tool').content);
  assert.equal(toolMsg.ok, false);
  assert.ok(toolMsg.problems.some(p => p.includes('free robux')));
});

test('a question without tools gets a direct answer and no tool runs', async () => {
  const {model, calls} = scriptedModel([text('CTR is the click-through rate.')]);
  const result = await runAgent('What is CTR?', {model, logFile: tmpLog()});
  assert.equal(result.answer, 'CTR is the click-through rate.');
  assert.equal(result.toolLog.length, 0);
  assert.equal(calls.length, 1);
});

test('invalid arguments are rejected before the tool runs', async () => {
  let ran = false;
  const tools = {get_video_stats: () => { ran = true; return {}; }, check_title: () => ({})};
  const {model, calls} = scriptedModel([toolCall('get_video_stats', {sort_by: 'comments', limit: 50}), text('Sorry, I cannot sort by comments.')]);
  const result = await runAgent('top by comments', {model, tools, logFile: tmpLog()});
  assert.equal(ran, false);
  assert.equal(result.toolLog[0].ok, false);
  assert.match(calls[1].messages.at(-1).content, /sort_by must be one of.*limit must be/);
});

test('unknown tools and broken JSON arguments are refused without crashing', async () => {
  const {model} = scriptedModel([
    {text: '', toolCalls: [
      {id: 'a', name: 'delete_channel', arguments: {}, argumentsError: null},
      {id: 'b', name: 'check_title', arguments: null, argumentsError: 'Tool arguments are not valid JSON'},
    ]},
    text('I could not do that.'),
  ]);
  const result = await runAgent('delete my channel', {model, logFile: tmpLog()});
  assert.match(result.toolLog[0].error, /Unknown tool: delete_channel/);
  assert.match(result.toolLog[1].error, /not valid JSON/);
  assert.equal(result.answer, 'I could not do that.');
});

test('a failing tool returns an error to the model instead of crashing', async () => {
  const tools = {get_video_stats: () => { throw new Error('Cannot read video data'); }, check_title: () => ({})};
  const {model, calls} = scriptedModel([toolCall('get_video_stats', {sort_by: 'likes', limit: 3}), text('The video data is unavailable right now.')]);
  const result = await runAgent('top by likes', {model, tools, logFile: tmpLog()});
  assert.match(calls[1].messages.at(-1).content, /Tool failed: Cannot read video data/);
  assert.match(result.answer, /unavailable/);
});

test('the agent stops after the tool round limit', async () => {
  const loop = Array.from({length: 10}, (_, i) => toolCall('check_title', {title: 'again'}, 'c' + i));
  const {model, calls} = scriptedModel(loop);
  const result = await runAgent('keep checking', {model, maxRounds: 3, logFile: tmpLog()});
  assert.equal(result.stopped, true);
  assert.equal(result.toolLog.length, 3);
  assert.equal(calls.length, 4);
});

test('validateArgs checks types, ranges and extra fields; empty questions are rejected', async () => {
  assert.deepEqual(validateArgs('get_video_stats', {sort_by: 'views', limit: 3}), []);
  assert.ok(validateArgs('get_video_stats', {sort_by: 'views', limit: '3'}).length);
  assert.ok(validateArgs('get_video_stats', {sort_by: 'views', limit: 3, hack: 1}).length);
  assert.ok(validateArgs('check_title', {title: ''}).length);
  assert.ok(validateArgs('check_title', 'not an object').length);
  await assert.rejects(runAgent('   ', {model: async () => text('x')}), /Please enter a question/);
});
