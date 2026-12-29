import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRecentChat, sortRecentChats } from './recent-chat-utils.js';

const chats = [
  {id:'older', title:'Board notes', updated_at:'2025-01-01T00:00:00Z', is_pinned:false},
  {id:'newer', title:'Refund changes', updated_at:'2025-03-01T00:00:00Z', is_pinned:false},
  {id:'pinned-late', title:'Zebra plan', updated_at:'2025-02-01T00:00:00Z', is_pinned:true},
  {id:'pinned-early', title:'Annual report', updated_at:'2024-12-01T00:00:00Z', is_pinned:true},
];

test('recent ordering keeps pinned chats first and sorts the rest by latest update', () => {
  assert.deepEqual(sortRecentChats(chats).map(chat => chat.id), ['pinned-late', 'pinned-early', 'newer', 'older']);
});

test('name ordering keeps pinned chats first and sorts each section alphabetically', () => {
  assert.deepEqual(sortRecentChats(chats, 'name').map(chat => chat.id), ['pinned-early', 'pinned-late', 'older', 'newer']);
});

test('opening a recent row passes its chat id to the existing chat opener', () => {
  let openedId = null;
  assert.equal(selectRecentChat('newer', id => { openedId = id; }), true);
  assert.equal(openedId, 'newer');
  assert.equal(selectRecentChat(null, () => assert.fail('missing id should not open a chat')), false);
});
