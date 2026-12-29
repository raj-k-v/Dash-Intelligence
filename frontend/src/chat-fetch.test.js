import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchChatJson } from './chat-fetch.js';

const response = (status, data) => ({ok:status >= 200 && status < 300, status, json:async () => data});

test('retries a temporary database error and returns the recovered chat', async () => {
  let calls = 0;
  const fetcher = async () => ++calls === 1 ? response(503, {detail:'Unavailable'}) : response(200, {id:'chat-1'});
  assert.deepEqual(await fetchChatJson('/chat', {fetcher, retryDelay:0}), {id:'chat-1'});
  assert.equal(calls, 2);
});

test('retries a temporary network error', async () => {
  let calls = 0;
  const fetcher = async () => { if (++calls === 1) throw new TypeError('Failed to fetch'); return response(200, []); };
  assert.deepEqual(await fetchChatJson('/chats', {fetcher, retryDelay:0}), []);
  assert.equal(calls, 2);
});

test('does not retry a missing conversation', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return response(404, {detail:'Conversation not found'}); };
  await assert.rejects(fetchChatJson('/chat', {fetcher, retryDelay:0}), /Conversation not found/);
  assert.equal(calls, 1);
});

test('reports a persistent database error and stops after the retry limit', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return response(503, {detail:'Unavailable'}); };
  await assert.rejects(fetchChatJson('/chats', {fetcher, retryDelay:0}), /Supabase connection/);
  assert.equal(calls, 3);
});

test('cancels a pending retry when the request is aborted', async () => {
  const controller = new AbortController();
  let calls = 0;
  const fetcher = async () => { calls += 1; return response(503, {}); };
  const pending = fetchChatJson('/chat', {fetcher, signal:controller.signal, retryDelay:10000});
  controller.abort();
  await assert.rejects(pending, {name:'AbortError'});
  assert.equal(calls, 1);
});
